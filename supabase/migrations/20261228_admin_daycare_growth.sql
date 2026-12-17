-- Admin → Overview growth dashboard.
-- 1) admin_daycare_growth: demo requests → daycare trials → set up → in use → paying, plus who is
--    paying on which plan (the page turns that into monthly revenue from src/lib/plan.js prices),
--    trials ending soon, and weekly starts. Complimentary daycares (demo + staff freebies) are
--    counted separately, never as trials or customers.
-- 2) admin_growth_funnel: sitter "over the free limit" now means more than 3 children (the current
--    free plan), and sitter check-ins no longer count daycare check-ins done by staff.

create or replace function public.admin_daycare_growth(p_days integer default null)
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end;
  v_out jsonb;
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;

  with fac as (
    select f.id, f.name, f.created_at, b.plan_tier, b.plan_interval, b.subscription_status,
           b.trial_ends_at, b.stripe_subscription_id, coalesce(b.complimentary, false) comp
      from facilities f left join facility_billing b on b.facility_id = f.id
  ),
  real as (select * from fac where not comp),
  win  as (select * from real where created_at >= v_since),
  active7 as (
    select facility_id from checkins  where facility_id is not null and checked_at > now() - interval '7 days'
    union select facility_id from care_logs where created_at > now() - interval '7 days'
  ),
  paying as (
    select * from real where subscription_status = 'active' and stripe_subscription_id is not null
  ),
  sitter_paying as (
    select plan_tier, subscription_plan from sitters
     where subscription_status = 'active' and subscription_plan in ('monthly','yearly') and stripe_customer_id is not null
  )
  select jsonb_build_object(
    'days', p_days,
    'demos', jsonb_build_object(
      'requested', (select count(*) from demo_requests where created_at >= v_since),
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                      from (select status, count(*) n from demo_requests where created_at >= v_since group by status) x)
    ),
    'daycares', jsonb_build_object(
      'started',          (select count(*) from win),
      'set_up',           (select count(*) from win w where exists (select 1 from classrooms c where c.facility_id = w.id)),
      'families',         (select count(*) from win w where exists (select 1 from facility_enrollments e where e.facility_id = w.id and e.status = 'active')),
      'checked_in',       (select count(*) from win w where exists (select 1 from checkins c where c.facility_id = w.id)),
      'active_this_week', (select count(*) from win w where w.id in (select facility_id from active7)),
      'paying',           (select count(*) from win w where w.id in (select id from paying))
    ),
    'now', jsonb_build_object(
      'trials_started_total', (select count(*) from real),
      'trialing',      (select count(*) from real where id not in (select id from paying)
                          and coalesce(subscription_status, '') not in ('canceled','past_due','unpaid')
                          and coalesce(trial_ends_at, created_at + interval '30 days') > now()),
      'paying',        (select count(*) from paying),
      'past_due',      (select count(*) from real where subscription_status in ('past_due','unpaid')),
      'complimentary', (select count(*) from fac where comp),
      'sitters_paying',(select count(*) from sitter_paying)
    ),
    'plans', jsonb_build_object(
      'daycares', (select coalesce(jsonb_agg(jsonb_build_object('tier', plan_tier, 'interval', plan_interval, 'n', n)), '[]'::jsonb)
                     from (select plan_tier, plan_interval, count(*) n from paying group by 1, 2) x),
      'sitters',  (select coalesce(jsonb_agg(jsonb_build_object('tier', plan_tier, 'interval', subscription_plan, 'n', n)), '[]'::jsonb)
                     from (select plan_tier, subscription_plan, count(*) n from sitter_paying group by 1, 2) x)
    ),
    'trials_ending', (
      select coalesce(jsonb_agg(jsonb_build_object('name', name, 'ends', ends,
               'active', id in (select facility_id from active7)) order by ends), '[]'::jsonb)
        from (select id, name, coalesce(trial_ends_at, created_at + interval '30 days') ends from real
               where id not in (select id from paying)
                 and coalesce(trial_ends_at, created_at + interval '30 days') between now() and now() + interval '10 days') t
    ),
    'weekly', (
      select coalesce(jsonb_agg(jsonb_build_object('week', wk, 'daycares', dc, 'demos', dm) order by wk), '[]'::jsonb) from (
        select g.wk::date wk,
               (select count(*) from real where date_trunc('week', created_at) = g.wk) dc,
               (select count(*) from demo_requests where date_trunc('week', created_at) = g.wk) dm
          from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') g(wk)
      ) w)
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.admin_daycare_growth(integer) from public, anon;
grant execute on function public.admin_daycare_growth(integer) to authenticated;

create or replace function public.admin_growth_funnel(p_days integer default null)
returns jsonb
language plpgsql stable security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end;
  v_out jsonb;
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;

  with s as (
    select id, created_at, referred_by, subscription_status, subscription_plan, stripe_customer_id
      from sitters where created_at >= v_since
  ),
  links as (
    select sitter_id, count(*) filter (where status = 'active') active_fams, count(*) total_fams
      from family_sitters where status <> 'inactive' group by sitter_id
  ),
  kids as (
    select fs.sitter_id, count(c.id) n
      from family_sitters fs join children c on c.family_id = fs.family_id
     where fs.status = 'active' group by fs.sitter_id
  ),
  first_ci as (
    select coalesce(sitter_id, checked_by) sid, min(checked_at) first_at
      from checkins where facility_id is null group by 1
  ),
  recent as (
    select sid from (
      select coalesce(sitter_id, checked_by) sid from checkins where facility_id is null and checked_at > now() - interval '7 days'
      union select author_id from posts where author_role = 'sitter' and created_at > now() - interval '7 days'
      union select sitter_id from invoices where created_at > now() - interval '7 days'
    ) x where sid is not null
  ),
  f as (select id, created_at from families where created_at >= v_since)
  select jsonb_build_object(
    'days', p_days,
    'sitters', jsonb_build_object(
      'signed_up',        (select count(*) from s),
      'referred',         (select count(*) from s where referred_by is not null),
      'connected_family', (select count(*) from s join links l on l.sitter_id = s.id where l.active_fams > 0),
      'first_checkin',    (select count(*) from s join first_ci c on c.sid = s.id),
      'activated_7d',     (select count(*) from s join first_ci c on c.sid = s.id where c.first_at <= s.created_at + interval '7 days'),
      'active_this_week', (select count(*) from s where id in (select sid from recent)),
      'over_free_limit',  (select count(*) from s join kids k on k.sitter_id = s.id where k.n > 3),
      'paying',           (select count(*) from s where subscription_status = 'active' and subscription_plan in ('monthly','yearly') and stripe_customer_id is not null)
    ),
    'families', jsonb_build_object(
      'signed_up',      (select count(*) from f),
      'added_child',    (select count(*) from f where exists (select 1 from children c where c.family_id = f.id)),
      'has_sitter',     (select count(*) from f where exists (select 1 from family_sitters fs where fs.family_id = f.id and fs.status = 'active')),
      'emergency_info', (select count(*) from f where exists (select 1 from family_contacts fc where fc.family_id = f.id and fc.kind = 'emergency'))
    ),
    'weekly', (
      select coalesce(jsonb_agg(jsonb_build_object('week', wk, 'sitters', sc, 'families', fc) order by wk), '[]'::jsonb) from (
        select g.wk::date wk,
               (select count(*) from sitters where date_trunc('week', created_at) = g.wk) sc,
               (select count(*) from families where date_trunc('week', created_at) = g.wk) fc
          from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') g(wk)
      ) w)
  ) into v_out;
  return v_out;
end $$;
