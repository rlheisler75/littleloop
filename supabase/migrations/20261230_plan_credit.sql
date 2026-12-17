-- Plan credit (roadmap #5, due Dec 30): littleloop's 0.25% fee on a daycare's online payments
-- counts toward that daycare's littleloop plan.
-- When Stripe drafts a daycare's renewal invoice (invoice.created, billing_reason subscription_cycle),
-- the billing edge function calls daycare_plan_credit_take: it adds up the platform fees on that
-- daycare's online payments since the last credit, caps it at the invoice amount, records it here,
-- and the function puts it on the invoice as a negative line. Any amount over the plan price
-- doesn't carry over. Test-mode (demo) payments and fully refunded payments don't count.

create table if not exists public.daycare_plan_credits (
  id                uuid primary key default gen_random_uuid(),
  facility_id       uuid not null references public.facilities(id) on delete cascade,
  stripe_invoice_id text not null unique,
  fees_from         timestamptz not null,
  fees_through      timestamptz not null,
  fees_total        numeric(10,2) not null default 0,
  credit            numeric(10,2) not null default 0,
  applied           boolean not null default false,
  created_at        timestamptz not null default now()
);
create index if not exists daycare_plan_credits_facility_idx on public.daycare_plan_credits (facility_id, fees_through desc);
alter table public.daycare_plan_credits enable row level security;
drop policy if exists "daycare_plan_credits: managers read" on public.daycare_plan_credits;
create policy "daycare_plan_credits: managers read" on public.daycare_plan_credits for select
  using (is_facility_manager(facility_id) or is_admin());
grant select on public.daycare_plan_credits to authenticated;

-- Fees that count: paid (or partly refunded) live payments, tuition and application fees alike
create or replace function public.daycare_plan_fees(p_facility uuid, p_from timestamptz, p_through timestamptz)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(p.fee), 0)::numeric(10,2) from daycare_online_payments p
   where p.facility_id = p_facility and not p.test_mode
     and p.status in ('paid', 'partially_refunded')
     and p.paid_at > p_from and p.paid_at <= p_through;
$$;
revoke all on function public.daycare_plan_fees(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Service only (the billing webhook): work out and record the credit for one invoice, once.
-- p_period_start is the invoice's period start, used when the daycare has no earlier credit.
create or replace function public.daycare_plan_credit_take(p_facility uuid, p_invoice text, p_period_start timestamptz, p_cap numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_from timestamptz; v_now timestamptz := now(); v_fees numeric; v_credit numeric; v_existing daycare_plan_credits;
begin
  if is_client_request() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('plan_credit:' || p_facility::text));
  select * into v_existing from daycare_plan_credits where stripe_invoice_id = p_invoice;
  if v_existing.id is not null then return v_existing.credit; end if;
  select max(fees_through) into v_from from daycare_plan_credits where facility_id = p_facility;
  v_from := coalesce(v_from, p_period_start, v_now - interval '1 month');
  v_fees := daycare_plan_fees(p_facility, v_from, v_now);
  v_credit := greatest(0, least(v_fees, coalesce(p_cap, 0)));
  insert into daycare_plan_credits (facility_id, stripe_invoice_id, fees_from, fees_through, fees_total, credit)
  values (p_facility, p_invoice, v_from, v_now, v_fees, v_credit);
  return v_credit;
end $$;
revoke all on function public.daycare_plan_credit_take(uuid, text, timestamptz, numeric) from public, anon, authenticated;

-- Directors and office: the credit building up toward the next bill, and the last few credits
create or replace function public.daycare_plan_credit_status(p_facility uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz; v_b facility_billing;
begin
  if not (is_facility_manager(p_facility) or is_admin()) then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into v_b from facility_billing where facility_id = p_facility;
  select max(fees_through) into v_from from daycare_plan_credits where facility_id = p_facility;
  v_from := coalesce(v_from,
    case when v_b.current_period_end is not null
         then v_b.current_period_end - case when v_b.plan_interval = 'year' then interval '1 year' else interval '1 month' end end,
    now() - interval '1 month');
  return jsonb_build_object(
    'so_far', daycare_plan_fees(p_facility, v_from, now()),
    'since', v_from,
    'next_bill', v_b.current_period_end,
    'recent', coalesce((select jsonb_agg(jsonb_build_object('credit', c.credit, 'fees', c.fees_total, 'date', c.created_at) order by c.created_at desc)
                          from (select * from daycare_plan_credits where facility_id = p_facility and applied order by created_at desc limit 3) c), '[]'::jsonb));
end $$;
revoke all on function public.daycare_plan_credit_status(uuid) from public, anon;
grant execute on function public.daycare_plan_credit_status(uuid) to authenticated;
