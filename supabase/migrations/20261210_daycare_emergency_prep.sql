-- Daycare Emergency Preparedness (disaster prep step 3: centers and family homes).
--
-- Federal baseline: 45 CFR 98.41(a)(1)(vii) (CCDF emergency preparedness and response
-- planning). State rules (Missouri first: 5 CSR 25-500.087/.090 for centers, 5 CSR
-- 25-400.086/.090 for family homes) come from the daycare's state. The requirement text
-- and citations live in src/features/daycare/emergency.js; this file stores each
-- daycare's own choices and records.
--
--   daycare_ep_settings       rule set (center / family home)
--   daycare_ep_reqs           per-daycare changes to built-in requirements + their own items
--   daycare_ep_attests        "done on" entries for a requirement
--   daycare_ep_sections       the written plan, section by section
--   daycare_ep_contacts       emergency contact list
--   daycare_ep_drills         drill log (date, type, time to evacuate, children, who took part)
--   daycare_ep_events         a real emergency (or a practice run) in progress
--   daycare_ep_event_children reunification board: where each child is, who picked them up
--   daycare_ep_messages       updates sent to families during an event
--   staff_training.emergency  marks a training entry as emergency-preparedness training
--
-- Who: childcare staff (director, office, teacher) read everything and log drills; during an
-- event any of them can start it, update children and send family updates. The director and
-- office edit the plan, requirements, contacts and settings, and change or delete drills.
-- Cooks, housekeepers and families see none of it. Only adds things.

alter table public.staff_training add column if not exists emergency boolean not null default false;

create table if not exists public.daycare_ep_settings (
  facility_id uuid primary key references public.facilities(id) on delete cascade,
  rule_set    text not null default 'center' check (rule_set in ('center', 'home')),
  updated_at  timestamptz not null default now()
);

create table if not exists public.daycare_ep_reqs (
  id               uuid primary key default gen_random_uuid(),
  facility_id      uuid not null references public.facilities(id) on delete cascade,
  key              text not null check (char_length(key) between 1 and 40),
  custom           boolean not null default false,
  title            text check (title is null or char_length(btrim(title)) between 1 and 150),
  citation         text check (citation is null or char_length(citation) <= 100),
  summary          text check (summary is null or char_length(summary) <= 1000),
  frequency_months integer check (frequency_months is null or frequency_months between 1 and 60),
  off              boolean not null default false,
  note             text check (note is null or char_length(note) <= 500),
  sort             integer not null default 0,
  updated_at       timestamptz not null default now(),
  unique (facility_id, key),
  constraint daycare_ep_reqs_custom_title check (not custom or title is not null)
);

create table if not exists public.daycare_ep_attests (
  id             uuid primary key default gen_random_uuid(),
  facility_id    uuid not null references public.facilities(id) on delete cascade,
  req_key        text not null check (char_length(req_key) between 1 and 40),
  done_on        date not null,
  note           text check (note is null or char_length(note) <= 500),
  logged_by      uuid,
  logged_by_name text,
  created_at     timestamptz not null default now()
);
create index if not exists daycare_ep_attests_fac on public.daycare_ep_attests (facility_id, req_key, done_on desc);

create table if not exists public.daycare_ep_sections (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  key             text not null check (char_length(key) between 1 and 40),
  title           text not null check (char_length(btrim(title)) between 1 and 150),
  body            text check (body is null or char_length(body) <= 20000),
  sort            integer not null default 0,
  updated_at      timestamptz not null default now(),
  updated_by_name text,
  unique (facility_id, key)
);

create table if not exists public.daycare_ep_contacts (
  id          uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete cascade,
  category    text not null check (category in ('fire', 'police', 'ems', 'poison', 'licensing', 'fire_marshal',
                'emergency_mgmt', 'utility', 'hospital', 'relocation', 'transport', 'owner', 'other')),
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  phone       text check (phone is null or char_length(phone) <= 40),
  notes       text check (notes is null or char_length(notes) <= 300),
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.daycare_ep_drills (
  id               uuid primary key default gen_random_uuid(),
  facility_id      uuid not null references public.facilities(id) on delete cascade,
  drill_on         date not null,
  drill_time       time,
  kind             text not null check (kind in ('fire', 'tornado', 'lockdown', 'shelter', 'evacuation', 'relocation',
                     'vehicle', 'medical', 'co', 'power', 'bomb', 'chemical', 'missing_child', 'flood', 'earthquake', 'other')),
  actual           boolean not null default false,   -- a real emergency, logged like a drill
  unannounced      boolean not null default false,
  alarm_used       boolean not null default false,
  evac_seconds     integer check (evac_seconds is null or evac_seconds between 0 and 7200),
  children_present integer check (children_present is null or children_present between 0 and 1000),
  staff_ids        uuid[] not null default '{}',
  notes            text check (notes is null or char_length(notes) <= 2000),
  went_well        text check (went_well is null or char_length(went_well) <= 2000),
  improve          text check (improve is null or char_length(improve) <= 2000),
  logged_by        uuid,
  logged_by_name   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists daycare_ep_drills_fac on public.daycare_ep_drills (facility_id, drill_on desc);

create table if not exists public.daycare_ep_events (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  kind            text not null check (kind in ('evacuation', 'relocation', 'shelter', 'lockdown', 'closure', 'other')),
  is_drill        boolean not null default false,
  meet_place      text check (meet_place is null or char_length(meet_place) <= 200),
  started_at      timestamptz not null default now(),
  started_by_name text,
  ended_at        timestamptz,
  ended_by_name   text,
  drill_id        uuid references public.daycare_ep_drills(id) on delete set null
);
create unique index if not exists daycare_ep_events_one_open on public.daycare_ep_events (facility_id) where ended_at is null;

create table if not exists public.daycare_ep_event_children (
  event_id        uuid not null references public.daycare_ep_events(id) on delete cascade,
  child_id        uuid not null references public.children(id) on delete cascade,
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  child_name      text not null,
  classroom_id    uuid,
  status          text not null default 'with_group' check (status in ('with_group', 'at_meeting', 'picked_up', 'hospital', 'missing')),
  picked_up_by    text check (picked_up_by is null or char_length(picked_up_by) <= 120),
  note            text check (note is null or char_length(note) <= 300),
  updated_at      timestamptz not null default now(),
  updated_by_name text,
  primary key (event_id, child_id)
);

create table if not exists public.daycare_ep_messages (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.daycare_ep_events(id) on delete cascade,
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  body         text not null check (char_length(btrim(body)) between 1 and 600),
  sent_by_name text,
  created_at   timestamptz not null default now()
);

-- ── Stamps and guards ─────────────────────────────────────────────────────────
create or replace function public.daycare_ep_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name in ('daycare_ep_attests', 'daycare_ep_drills') then
    if tg_op = 'INSERT' then
      new.logged_by := auth.uid();
      new.logged_by_name := coalesce(facility_staff_name(new.facility_id), 'Staff');
    else
      new.logged_by := old.logged_by; new.logged_by_name := old.logged_by_name; new.facility_id := old.facility_id;
    end if;
  end if;
  if tg_table_name = 'daycare_ep_drills' then new.updated_at := now(); end if;
  if tg_table_name = 'daycare_ep_sections' then
    new.updated_at := now();
    new.updated_by_name := coalesce(facility_staff_name(new.facility_id), 'Director');
  end if;
  if tg_table_name in ('daycare_ep_reqs', 'daycare_ep_settings') then new.updated_at := now(); end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['daycare_ep_attests', 'daycare_ep_drills', 'daycare_ep_sections', 'daycare_ep_reqs', 'daycare_ep_settings'] loop
    execute format('drop trigger if exists trg_daycare_ep_stamp on public.%I', t);
    execute format('create trigger trg_daycare_ep_stamp before insert or update on public.%I for each row execute function daycare_ep_stamp()', t);
  end loop;
end $$;

-- Drill participants must be this daycare's staff.
create or replace function public.daycare_ep_drills_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from unnest(new.staff_ids) s
             where not exists (select 1 from facility_staff f where f.id = s and f.facility_id = new.facility_id)) then
    raise exception 'Someone in that list isn''t on this daycare''s staff.' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists trg_daycare_ep_drills_guard on public.daycare_ep_drills;
create trigger trg_daycare_ep_drills_guard before insert or update on public.daycare_ep_drills
  for each row execute function public.daycare_ep_drills_guard();

-- Reunification board: staff change only status / picked-up-by / note; the rest stays.
create or replace function public.daycare_ep_child_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from daycare_ep_events where id = old.event_id and ended_at is not null) then
    raise exception 'This event has ended.' using errcode = '42501';
  end if;
  new.event_id := old.event_id; new.child_id := old.child_id; new.facility_id := old.facility_id;
  new.child_name := old.child_name; new.classroom_id := old.classroom_id;
  if new.status <> 'picked_up' then new.picked_up_by := null; end if;
  if new.status = 'picked_up' and coalesce(btrim(new.picked_up_by), '') = '' then
    raise exception 'Write who picked the child up.' using errcode = '22023';
  end if;
  new.updated_at := now();
  new.updated_by_name := coalesce(facility_staff_name(old.facility_id), 'Staff');
  return new;
end $$;
drop trigger if exists trg_daycare_ep_child_guard on public.daycare_ep_event_children;
create trigger trg_daycare_ep_child_guard before update on public.daycare_ep_event_children
  for each row execute function public.daycare_ep_child_guard();

-- ── Event functions ───────────────────────────────────────────────────────────
-- Start an event: loads every child checked in right now (latest check-in in the last
-- 2 days is "in"). One open event per daycare.
create or replace function public.daycare_ep_start(p_facility uuid, p_kind text, p_is_drill boolean, p_meet_place text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text;
begin
  if not (coalesce(is_facility_staff(p_facility), false) or coalesce(is_admin(), false)) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  if exists (select 1 from daycare_ep_events where facility_id = p_facility and ended_at is null) then
    raise exception 'An event is already open. End it first.' using errcode = '23505';
  end if;
  v_name := coalesce(facility_staff_name(p_facility), 'Staff');
  insert into daycare_ep_events (facility_id, kind, is_drill, meet_place, started_by_name)
  values (p_facility, p_kind, coalesce(p_is_drill, false), nullif(btrim(coalesce(p_meet_place, '')), ''), v_name)
  returning id into v_id;

  insert into daycare_ep_event_children (event_id, child_id, facility_id, child_name, classroom_id, updated_by_name)
  select v_id, c.id, p_facility, coalesce(nullif(btrim(c.preferred_name), ''), c.name), e.classroom_id, v_name
  from facility_enrollments e
  join children c on c.id = e.child_id
  join lateral (select status from checkins k where k.child_id = e.child_id and k.facility_id = p_facility
                  and k.checked_at > now() - interval '2 days' order by k.checked_at desc limit 1) last on true
  where e.facility_id = p_facility and e.status = 'active' and last.status = 'in';
  return v_id;
end $$;

-- End it. A drill is logged in the drill log for the after-action review.
create or replace function public.daycare_ep_end(p_event uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v daycare_ep_events; v_drill uuid; v_kind text; v_staff uuid[];
begin
  select * into v from daycare_ep_events where id = p_event;
  if v.id is null or v.ended_at is not null then raise exception 'No open event.' using errcode = '22023'; end if;
  if not (coalesce(is_facility_staff(v.facility_id), false) or coalesce(is_admin(), false)) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  v_kind := case v.kind when 'closure' then 'other' else v.kind end;
  select coalesce(array_agg(distinct s.staff_id), '{}') into v_staff
    from classroom_shifts s where s.facility_id = v.facility_id and s.ended_at is null;
  insert into daycare_ep_drills (facility_id, drill_on, drill_time, kind, actual, children_present, staff_ids, notes)
  values (v.facility_id, (v.started_at at time zone 'America/Chicago')::date, (v.started_at at time zone 'America/Chicago')::time,
          v_kind, not v.is_drill,
          (select count(*) from daycare_ep_event_children where event_id = v.id), v_staff,
          'Logged from the ' || case when v.is_drill then 'practice' else 'emergency' end || ' board. Ended '
            || to_char(now() at time zone 'America/Chicago', 'FMHH12:MI AM') || '.')
  returning id into v_drill;
  update daycare_ep_events set ended_at = now(), ended_by_name = coalesce(facility_staff_name(v.facility_id), 'Staff'),
    drill_id = v_drill where id = v.id;
  return v_drill;
end $$;

-- Family update during an event (the app then calls daycare-notify to deliver it).
create or replace function public.daycare_ep_message(p_event uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v daycare_ep_events; v_id uuid;
begin
  select * into v from daycare_ep_events where id = p_event;
  if v.id is null or v.ended_at is not null then raise exception 'No open event.' using errcode = '22023'; end if;
  if v.is_drill then raise exception 'Practice runs don''t send anything to families.' using errcode = '22023'; end if;
  if not (coalesce(is_facility_staff(v.facility_id), false) or coalesce(is_admin(), false)) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  insert into daycare_ep_messages (event_id, facility_id, body, sent_by_name)
  values (v.id, v.facility_id, btrim(p_body), coalesce(facility_staff_name(v.facility_id), 'Staff'))
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.daycare_ep_start(uuid, text, boolean, text) from public, anon;
revoke all on function public.daycare_ep_end(uuid) from public, anon;
revoke all on function public.daycare_ep_message(uuid, text) from public, anon;
grant execute on function public.daycare_ep_start(uuid, text, boolean, text) to authenticated;
grant execute on function public.daycare_ep_end(uuid) to authenticated;
grant execute on function public.daycare_ep_message(uuid, text) to authenticated;

-- ── Row security ──────────────────────────────────────────────────────────────
alter table public.daycare_ep_settings       enable row level security;
alter table public.daycare_ep_reqs           enable row level security;
alter table public.daycare_ep_attests        enable row level security;
alter table public.daycare_ep_sections       enable row level security;
alter table public.daycare_ep_contacts       enable row level security;
alter table public.daycare_ep_drills         enable row level security;
alter table public.daycare_ep_events         enable row level security;
alter table public.daycare_ep_event_children enable row level security;
alter table public.daycare_ep_messages       enable row level security;

do $$
declare t text;
begin
  -- read: childcare staff; write: director/office
  foreach t in array array['daycare_ep_settings', 'daycare_ep_reqs', 'daycare_ep_attests', 'daycare_ep_sections', 'daycare_ep_contacts'] loop
    execute format('drop policy if exists "%1$s: staff read" on public.%1$I', t);
    execute format('drop policy if exists "%1$s: managers write" on public.%1$I', t);
    execute format('create policy "%1$s: staff read" on public.%1$I for select using (is_facility_staff(facility_id) or is_admin())', t);
    execute format('create policy "%1$s: managers write" on public.%1$I for all using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin())', t);
  end loop;
  -- read only from the app; changes go through the functions above
  foreach t in array array['daycare_ep_events', 'daycare_ep_messages'] loop
    execute format('drop policy if exists "%1$s: staff read" on public.%1$I', t);
    execute format('create policy "%1$s: staff read" on public.%1$I for select using (is_facility_staff(facility_id) or is_admin())', t);
  end loop;
end $$;

drop policy if exists "daycare_ep_drills: staff read" on public.daycare_ep_drills;
drop policy if exists "daycare_ep_drills: staff add" on public.daycare_ep_drills;
drop policy if exists "daycare_ep_drills: managers change" on public.daycare_ep_drills;
drop policy if exists "daycare_ep_drills: managers delete" on public.daycare_ep_drills;
create policy "daycare_ep_drills: staff read" on public.daycare_ep_drills for select
  using (is_facility_staff(facility_id) or is_admin());
create policy "daycare_ep_drills: staff add" on public.daycare_ep_drills for insert
  with check (is_facility_staff(facility_id) or is_admin());
create policy "daycare_ep_drills: managers change" on public.daycare_ep_drills for update
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());
create policy "daycare_ep_drills: managers delete" on public.daycare_ep_drills for delete
  using (is_facility_manager(facility_id) or is_admin());

drop policy if exists "daycare_ep_event_children: staff read" on public.daycare_ep_event_children;
drop policy if exists "daycare_ep_event_children: staff update" on public.daycare_ep_event_children;
create policy "daycare_ep_event_children: staff read" on public.daycare_ep_event_children for select
  using (is_facility_staff(facility_id) or is_admin());
create policy "daycare_ep_event_children: staff update" on public.daycare_ep_event_children for update
  using (is_facility_staff(facility_id) or is_admin()) with check (is_facility_staff(facility_id) or is_admin());

grant select, insert, update, delete on public.daycare_ep_settings, public.daycare_ep_reqs, public.daycare_ep_attests,
  public.daycare_ep_sections, public.daycare_ep_contacts, public.daycare_ep_drills to authenticated;
grant select on public.daycare_ep_events, public.daycare_ep_messages to authenticated;
grant select, update on public.daycare_ep_event_children to authenticated;
revoke all on public.daycare_ep_settings, public.daycare_ep_reqs, public.daycare_ep_attests, public.daycare_ep_sections,
  public.daycare_ep_contacts, public.daycare_ep_drills, public.daycare_ep_events, public.daycare_ep_event_children,
  public.daycare_ep_messages from anon;
