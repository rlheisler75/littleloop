-- Pay the application fee by card (roadmap #5, due Dec 30).
-- An applicant has no littleloop account, so each application with a fee gets a private pay link
-- (littleloop.xyz/?appfee=<fee_pay_token>). The daycare-payments edge function opens Stripe Checkout on
-- the daycare's own Stripe account (card only), with the same 0.25% platform fee as tuition.
-- When Stripe says it's paid, the application's fee turns Paid ("Paid online"); a full refund turns it
-- back to Due. Nothing goes on a family ledger: the applicant isn't a family yet.

-- ── Each application with a fee gets an unguessable pay token ───────────────
alter table public.facility_inquiries
  add column if not exists fee_pay_token uuid not null default gen_random_uuid();
create unique index if not exists facility_inquiries_fee_pay_token_idx on public.facility_inquiries (fee_pay_token);

-- ── Online payments can be for an application fee instead of a family balance ──
alter table public.daycare_online_payments
  add column if not exists kind       text not null default 'balance',
  add column if not exists inquiry_id uuid references public.facility_inquiries(id) on delete set null,
  add column if not exists payer_name text;
alter table public.daycare_online_payments alter column family_id drop not null;
alter table public.daycare_online_payments drop constraint if exists daycare_online_payments_kind_ck;
alter table public.daycare_online_payments add constraint daycare_online_payments_kind_ck check (
  (kind = 'balance' and family_id is not null)
  or (kind = 'app_fee' and family_id is null));
create index if not exists daycare_online_payments_inquiry_idx on public.daycare_online_payments (inquiry_id) where inquiry_id is not null;

-- A tuition payment still needs a family before it goes on the ledger
create or replace function public.daycare_record_online_payment(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p daycare_online_payments; v_ledger uuid;
begin
  if is_client_request() then raise exception 'Not allowed.' using errcode = '42501'; end if;
  select * into p from daycare_online_payments where id = p_id for update;
  if p.id is null or p.status <> 'paid' or p.kind <> 'balance' then return null; end if;
  if p.ledger_id is not null then return p.ledger_id; end if;
  perform set_config('littleloop.entry_by', 'Online payment', true);
  insert into daycare_ledger (facility_id, family_id, payer, kind, category, description, amount, method, reference, entry_date)
  values (p.facility_id, p.family_id, 'family', 'payment', 'payment',
          case when p.method = 'bank' then 'Paid online from a bank account' else 'Paid online by card' end,
          p.amount, case when p.method = 'bank' then 'ach' else 'card' end,
          left(coalesce(p.payment_intent_id, p.checkout_session_id), 60),
          coalesce((p.paid_at at time zone 'America/Chicago')::date, daycare_today()))
  returning id into v_ledger;
  perform set_config('littleloop.entry_by', '', true);
  update daycare_online_payments set ledger_id = v_ledger, updated_at = now() where id = p_id;
  return v_ledger;
end $$;

-- The edge function (service key) marks the fee: no signed-in person, so name it "Paid online"
create or replace function public.facility_inquiries_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'waitlist' and (tg_op = 'INSERT' or old.status is distinct from 'waitlist') and new.waitlisted_at is null then
    new.waitlisted_at := now();
  end if;
  if tg_op = 'UPDATE' and new.status = 'offered' and old.status is distinct from 'offered' and new.offered_at is null then
    new.offered_at := now();
  end if;
  -- A lead can only point at a family this daycare actually has
  if new.family_id is not null and (tg_op = 'INSERT' or new.family_id is distinct from old.family_id) then
    if not exists (select 1 from facility_families ff where ff.facility_id = new.facility_id and ff.family_id = new.family_id) then
      raise exception 'That family is not connected to this daycare.';
    end if;
  end if;
  -- Fee: only due <-> paid / waived once there is a fee; record who changed it and when
  if tg_op = 'UPDATE' and new.fee_status is distinct from old.fee_status then
    if old.fee_status = 'none' or new.fee_status = 'none' then
      raise exception 'This family had no application fee.';
    end if;
    new.fee_changed_by := auth.uid();
    new.fee_changed_at := now();
    new.fee_changed_by_name := case when auth.uid() is null then 'Online payment'
      else coalesce((select fs.name from facility_staff fs
         where fs.facility_id = new.facility_id and fs.user_id = auth.uid() limit 1), 'Staff') end;
  end if;
  if tg_op = 'UPDATE' and new.fee_amount is distinct from old.fee_amount and auth.uid() is not null then
    raise exception 'The fee amount can''t be changed here.';
  end if;
  if tg_op = 'UPDATE' and new.fee_pay_token is distinct from old.fee_pay_token and auth.uid() is not null then
    raise exception 'The pay link can''t be changed here.';
  end if;
  -- The room must belong to this daycare
  if new.waitlist_room_id is not null and not exists (
      select 1 from classrooms c where c.id = new.waitlist_room_id and c.facility_id = new.facility_id) then
    raise exception 'That room is not part of this daycare.';
  end if;
  return new;
end $$;

-- Staff see whether a daycare can take the fee online (for the "Copy pay link" button)
create or replace function public.daycare_takes_card(p_facility uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select a.charges_enabled and a.card_enabled from daycare_payment_accounts a
                    where a.facility_id = p_facility), false)
     and (is_facility_manager(p_facility) or is_admin());
$$;
revoke all on function public.daycare_takes_card(uuid) from public, anon;
grant execute on function public.daycare_takes_card(uuid) to authenticated;
