-- Daycare phase 5B: cleaning checklists (Robert, 2026-12-02: "yes build it").
--   daycare_clean_areas  a classroom or a shared area (bathrooms, kitchen, nap room...)
--   daycare_clean_tasks  what gets cleaned there and how often
--   daycare_clean_logs   each check-off: who, when, an optional reading (e.g. sanitizer ppm) and note
-- Every staff role at the daycare (incl. cook and housekeeper) can see the lists and check tasks
-- off; only the director and office edit the lists. No children's data is involved.
-- Check-offs are stamped here (person, time, daycare-local date) and can't be edited; the person
-- can delete their own within 15 minutes to fix a mistake, a manager any time.

create table public.daycare_clean_areas (
  id           uuid primary key default gen_random_uuid(),
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  kind         text not null default 'other'
               check (kind in ('infants','toddlers','preschool','school_age','bathroom','kitchen','nap','playground','office','other')),
  classroom_id uuid references public.classrooms(id) on delete set null,
  active       boolean not null default true,
  sort         integer not null default 0,
  created_at   timestamptz not null default now()
);
create unique index daycare_clean_areas_room on public.daycare_clean_areas (classroom_id) where classroom_id is not null and active;
create index daycare_clean_areas_fac on public.daycare_clean_areas (facility_id);

create table public.daycare_clean_tasks (
  id            uuid primary key default gen_random_uuid(),
  facility_id   uuid not null references public.facilities(id) on delete cascade,
  area_id       uuid not null references public.daycare_clean_areas(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 120),
  frequency     text not null check (frequency in ('each_use','meals','daily','weekly','monthly')),
  weekday       smallint check (weekday between 0 and 6),        -- weekly: 0 = Sunday
  month_day     smallint check (month_day between 1 and 28),     -- monthly
  needs_reading boolean not null default false,
  reading_unit  text check (reading_unit is null or char_length(reading_unit) <= 12),
  active        boolean not null default true,
  sort          integer not null default 0,
  created_at    timestamptz not null default now(),
  constraint daycare_clean_tasks_when_ck check (
        (frequency <> 'weekly'  or weekday   is not null)
    and (frequency <> 'monthly' or month_day is not null))
);
create index daycare_clean_tasks_area on public.daycare_clean_tasks (area_id);

create table public.daycare_clean_logs (
  id           uuid primary key default gen_random_uuid(),
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  task_id      uuid not null references public.daycare_clean_tasks(id) on delete cascade,
  done_on      date not null,
  done_at      timestamptz not null default now(),
  done_by      uuid,
  done_by_name text,
  reading      numeric(8, 2),
  note         text check (note is null or char_length(note) <= 300)
);
create index daycare_clean_logs_fac_day on public.daycare_clean_logs (facility_id, done_on);
create index daycare_clean_logs_task on public.daycare_clean_logs (task_id, done_at desc);

-- Tasks belong to the area's daycare
create or replace function public.daycare_clean_tasks_fac()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_fac uuid;
begin
  select facility_id into v_fac from daycare_clean_areas where id = new.area_id;
  if v_fac is null then raise exception 'Unknown cleaning area.' using errcode = '22023'; end if;
  new.facility_id := v_fac;
  if new.frequency <> 'weekly'  then new.weekday   := null; end if;
  if new.frequency <> 'monthly' then new.month_day := null; end if;
  if not new.needs_reading then new.reading_unit := null; end if;
  return new;
end $$;
create trigger daycare_clean_tasks_fac before insert or update on public.daycare_clean_tasks
  for each row execute function public.daycare_clean_tasks_fac();

-- A classroom area must be one of this daycare's rooms
create or replace function public.daycare_clean_areas_check()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.classroom_id is not null and not exists (
       select 1 from classrooms where id = new.classroom_id and facility_id = new.facility_id) then
    raise exception 'That classroom belongs to another daycare.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger daycare_clean_areas_check before insert or update on public.daycare_clean_areas
  for each row execute function public.daycare_clean_areas_check();

-- Check-offs: stamped now, by the person checking, on the daycare's date
create or replace function public.daycare_clean_logs_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare t daycare_clean_tasks;
begin
  select * into t from daycare_clean_tasks where id = new.task_id;
  if t.id is null or not t.active then raise exception 'Unknown cleaning task.' using errcode = '22023'; end if;
  if t.needs_reading and new.reading is null then
    raise exception 'Enter the reading for this task.' using errcode = '22023';
  end if;
  new.facility_id  := t.facility_id;
  new.done_on      := daycare_today();
  new.done_at      := now();
  new.done_by      := auth.uid();
  new.done_by_name := coalesce(facility_staff_name(t.facility_id), 'Staff');
  new.note         := nullif(btrim(new.note), '');
  return new;
end $$;
create trigger daycare_clean_logs_stamp before insert on public.daycare_clean_logs
  for each row execute function public.daycare_clean_logs_stamp();

alter table public.daycare_clean_areas enable row level security;
alter table public.daycare_clean_tasks enable row level security;
alter table public.daycare_clean_logs  enable row level security;

create policy "daycare_clean_areas: staff read" on public.daycare_clean_areas for select
  using (is_facility_member(facility_id) or is_admin());
create policy "daycare_clean_areas: managers write" on public.daycare_clean_areas for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());

create policy "daycare_clean_tasks: staff read" on public.daycare_clean_tasks for select
  using (is_facility_member(facility_id) or is_admin());
create policy "daycare_clean_tasks: managers write" on public.daycare_clean_tasks for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());

create policy "daycare_clean_logs: staff read" on public.daycare_clean_logs for select
  using (is_facility_member(facility_id) or is_admin());
-- facility_id is overwritten from the task by the trigger, so this checks the real daycare
create policy "daycare_clean_logs: staff check off" on public.daycare_clean_logs for insert
  with check (is_facility_member(facility_id));
create policy "daycare_clean_logs: fix a mistake" on public.daycare_clean_logs for delete
  using ((done_by = auth.uid() and done_at > now() - interval '15 minutes') or is_facility_manager(facility_id));

revoke all on public.daycare_clean_areas, public.daycare_clean_tasks, public.daycare_clean_logs from anon;
grant select, insert, update, delete on public.daycare_clean_areas, public.daycare_clean_tasks to authenticated;
grant select, insert, delete on public.daycare_clean_logs to authenticated;
revoke update on public.daycare_clean_logs from authenticated;
