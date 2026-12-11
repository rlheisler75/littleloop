-- Disaster preparedness, step 4: households and sitters.
-- A family's home emergency plan (meeting places, shelter spot, shutoffs, go-bag checklist),
-- a household practice log, sitters' "I've read the plan" sign-offs, and sitters' own
-- safety training (CPR, first aid, emergency preparedness) with expiry dates.
-- Adds only; changes nothing that exists.

-- ─── Home emergency plan (one per family) ────────────────────────────────────
create table if not exists public.family_ep_plans (
  family_id         uuid primary key references public.families(id) on delete cascade,
  hazards           text[] not null default '{}',
  meet_near         text,          -- just outside the home
  meet_far          text,          -- outside the neighborhood
  out_of_area_name  text,
  out_of_area_phone text,
  shelter_spot      text,          -- tornado / severe weather
  fire_exits        text,
  shutoffs          text,          -- water, gas, electric
  supplies_where    text,          -- first aid kit, extinguisher, flashlights, go-bag
  sitter_notes      text,          -- anything else a sitter must know
  checks            jsonb not null default '{}'::jsonb,   -- go-bag / home safety checklist: key -> true
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  updated_by_name   text
);

-- ─── Household practice log ─────────────────────────────────────────────────
create table if not exists public.family_ep_drills (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  held_on         date not null default current_date,
  kind            text not null check (kind in ('fire','tornado','shelter','evacuation','earthquake','other')),
  notes           text check (char_length(notes) <= 1000),
  created_by      uuid default auth.uid(),
  created_by_name text,
  created_at      timestamptz not null default now()
);
create index if not exists family_ep_drills_family on public.family_ep_drills(family_id, held_on desc);

-- ─── Sitter sign-offs ───────────────────────────────────────────────────────
create table if not exists public.family_ep_acks (
  family_id       uuid not null references public.families(id) on delete cascade,
  user_id         uuid not null default auth.uid(),
  acked_at        timestamptz not null default now(),
  plan_updated_at timestamptz,     -- the plan version that was read
  primary key (family_id, user_id)
);

-- ─── Sitters' own safety training ───────────────────────────────────────────
create table if not exists public.sitter_trainings (
  id           uuid primary key default gen_random_uuid(),
  sitter_id    uuid not null default auth.uid() references public.sitters(id) on delete cascade,
  kind         text not null check (kind in ('cpr','first_aid','emergency','other')),
  title        text check (char_length(title) <= 200),
  provider     text check (char_length(provider) <= 200),
  completed_on date not null,
  expires_on   date,
  created_at   timestamptz not null default now(),
  check (expires_on is null or expires_on >= completed_on)
);
create index if not exists sitter_trainings_sitter on public.sitter_trainings(sitter_id, kind, completed_on desc);

-- ─── Stamps ─────────────────────────────────────────────────────────────────
create or replace function public.family_ep_member_name(p_family uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select name from members where family_id = p_family and user_id = auth.uid() limit 1),
    (select name from sitters where id = auth.uid()),
    'Someone')
$$;

create or replace function public.family_ep_plan_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  new.updated_by_name := public.family_ep_member_name(new.family_id);
  return new;
end $$;
drop trigger if exists trg_family_ep_plan_stamp on public.family_ep_plans;
create trigger trg_family_ep_plan_stamp before insert or update on public.family_ep_plans
  for each row execute function public.family_ep_plan_stamp();

create or replace function public.family_ep_drill_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.created_by := auth.uid();
  new.created_by_name := public.family_ep_member_name(new.family_id);
  return new;
end $$;
drop trigger if exists trg_family_ep_drill_stamp on public.family_ep_drills;
create trigger trg_family_ep_drill_stamp before insert on public.family_ep_drills
  for each row execute function public.family_ep_drill_stamp();

-- A sign-off always records the plan version that exists right now.
create or replace function public.family_ep_ack_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  new.acked_at := now();
  new.plan_updated_at := (select updated_at from family_ep_plans where family_id = new.family_id);
  return new;
end $$;
drop trigger if exists trg_family_ep_ack_stamp on public.family_ep_acks;
create trigger trg_family_ep_ack_stamp before insert or update on public.family_ep_acks
  for each row execute function public.family_ep_ack_stamp();

-- ─── RLS ────────────────────────────────────────────────────────────────────
alter table public.family_ep_plans  enable row level security;
alter table public.family_ep_drills enable row level security;
alter table public.family_ep_acks   enable row level security;
alter table public.sitter_trainings enable row level security;

drop policy if exists "plan read" on public.family_ep_plans;
create policy "plan read" on public.family_ep_plans for select to authenticated
  using (is_family_member(family_id) or is_family_sitter(family_id) or is_admin());
drop policy if exists "plan parents write" on public.family_ep_plans;
create policy "plan parents write" on public.family_ep_plans for all to authenticated
  using (is_family_parent(family_id)) with check (is_family_parent(family_id));

drop policy if exists "drills read" on public.family_ep_drills;
create policy "drills read" on public.family_ep_drills for select to authenticated
  using (is_family_member(family_id) or is_family_sitter(family_id) or is_admin());
drop policy if exists "drills parents write" on public.family_ep_drills;
create policy "drills parents write" on public.family_ep_drills for all to authenticated
  using (is_family_parent(family_id)) with check (is_family_parent(family_id));

drop policy if exists "acks read" on public.family_ep_acks;
create policy "acks read" on public.family_ep_acks for select to authenticated
  using (user_id = auth.uid() or is_family_parent(family_id) or is_admin());
drop policy if exists "acks own insert" on public.family_ep_acks;
create policy "acks own insert" on public.family_ep_acks for insert to authenticated
  with check (user_id = auth.uid() and (is_family_sitter(family_id) or is_family_member(family_id)));
drop policy if exists "acks own update" on public.family_ep_acks;
create policy "acks own update" on public.family_ep_acks for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and (is_family_sitter(family_id) or is_family_member(family_id)));

drop policy if exists "trainings own" on public.sitter_trainings;
create policy "trainings own" on public.sitter_trainings for all to authenticated
  using (sitter_id = auth.uid()) with check (sitter_id = auth.uid());
drop policy if exists "trainings admin" on public.sitter_trainings;
create policy "trainings admin" on public.sitter_trainings for all to authenticated
  using (is_admin()) with check (is_admin());

revoke all on public.family_ep_plans, public.family_ep_drills, public.family_ep_acks, public.sitter_trainings from anon;
grant select, insert, update, delete on public.family_ep_plans, public.family_ep_drills, public.sitter_trainings to authenticated;
grant select, insert, update on public.family_ep_acks to authenticated;

-- ─── What parents see about their sitters ───────────────────────────────────
-- Each active sitter: name, whether they've read the current plan, and their latest
-- CPR / first aid / emergency training. Parents of the family only.
create or replace function public.family_sitter_readiness(p_family uuid)
returns table (sitter_id uuid, name text, acked_at timestamptz, ack_current boolean,
               cpr_until date, cpr_on date, first_aid_until date, first_aid_on date, emergency_on date)
language plpgsql stable security definer set search_path = public as $$
declare v_plan timestamptz;
begin
  if not (is_family_parent(p_family) or is_admin()) then return; end if;
  select updated_at into v_plan from family_ep_plans where family_id = p_family;
  return query
  select s.id, s.name, a.acked_at,
         (a.acked_at is not null and (v_plan is null or a.plan_updated_at >= v_plan)),
         (select t.expires_on   from sitter_trainings t where t.sitter_id = s.id and t.kind = 'cpr'       order by t.completed_on desc limit 1),
         (select t.completed_on from sitter_trainings t where t.sitter_id = s.id and t.kind = 'cpr'       order by t.completed_on desc limit 1),
         (select t.expires_on   from sitter_trainings t where t.sitter_id = s.id and t.kind = 'first_aid' order by t.completed_on desc limit 1),
         (select t.completed_on from sitter_trainings t where t.sitter_id = s.id and t.kind = 'first_aid' order by t.completed_on desc limit 1),
         (select max(t.completed_on) from sitter_trainings t where t.sitter_id = s.id and t.kind = 'emergency')
  from family_sitters fs
  join sitters s on s.id = fs.sitter_id
  left join family_ep_acks a on a.family_id = p_family and a.user_id = s.id
  where fs.family_id = p_family and fs.status = 'active'
  order by s.name;
end $$;
revoke all on function public.family_sitter_readiness(uuid) from public, anon;
grant execute on function public.family_sitter_readiness(uuid) to authenticated;
