-- Daycare part E: vehicles, trips with a child headcount and walk-through, mileage and
-- payback for staff who drive their own car.
--
-- Who sees what
--   daycare_vehicles         : childcare staff (director/office/teacher) read; director/office edit.
--   daycare_vehicle_service  : oil changes, repairs, inspections. Childcare staff read; director/office edit.
--   daycare_transport_settings: the mileage payback rate. Childcare staff read; director/office edit.
--   daycare_trips            : childcare staff start their own trips and end them; director/office
--                              see and fix all. A trip can't end until the driver confirms every
--                              child got off and they walked the vehicle. Ending a trip in a
--                              daycare vehicle moves that vehicle's odometer forward.
--   daycare_approve_mileage(): director/office turn own-car trips into one Office expense each.

-- ── Vehicles ─────────────────────────────────────────────────────────────────
create table public.daycare_vehicles (
  id                uuid primary key default gen_random_uuid(),
  facility_id       uuid not null references public.facilities(id) on delete cascade,
  name              text not null check (char_length(trim(name)) between 1 and 80),   -- e.g. "Big van"
  kind              text not null default 'van' check (kind in ('van','bus','car','suv','other')),
  make_model        text check (char_length(make_model) <= 80),
  year              integer check (year between 1980 and 2100),
  plate             text check (char_length(plate) <= 20),
  vin               text check (char_length(vin) <= 20),
  seats             integer check (seats between 1 and 90),          -- child seats
  odometer          integer check (odometer between 0 and 2000000),
  registration_due  date,
  insurance_due     date,
  inspection_due    date,
  next_service_miles integer check (next_service_miles between 0 and 2000000),
  notes             text check (char_length(notes) <= 1000),
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index daycare_vehicles_facility on public.daycare_vehicles (facility_id, active);

create table public.daycare_vehicle_service (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  vehicle_id      uuid not null references public.daycare_vehicles(id) on delete cascade,
  service_date    date not null default daycare_today(),
  kind            text not null check (kind in ('oil','tires','brakes','inspection','repair','cleaning','other')),
  description     text check (char_length(description) <= 300),
  odometer        integer check (odometer between 0 and 2000000),
  cost            numeric(10,2) check (cost >= 0),
  vendor          text check (char_length(vendor) <= 120),
  created_by      uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at      timestamptz not null default now()
);
create index daycare_vehicle_service_vehicle on public.daycare_vehicle_service (vehicle_id, service_date desc);

create table public.daycare_transport_settings (
  facility_id  uuid primary key references public.facilities(id) on delete cascade,
  mileage_rate numeric(5,3) check (mileage_rate between 0 and 5),   -- dollars per mile for own-car trips
  updated_at   timestamptz not null default now()
);

create or replace function public.daycare_vehicles_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' then
    if pg_trigger_depth() > 1 then return new; end if;
    new.facility_id := old.facility_id; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_daycare_vehicles_stamp before insert or update on public.daycare_vehicles
  for each row execute function public.daycare_vehicles_stamp();

create or replace function public.daycare_vehicle_service_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_name := facility_staff_name(new.facility_id);
    new.created_at := now();
  else
    if pg_trigger_depth() > 1 then return new; end if;
    new.facility_id := old.facility_id; new.vehicle_id := old.vehicle_id;
    new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
  end if;
  if not exists (select 1 from daycare_vehicles where id = new.vehicle_id and facility_id = new.facility_id) then
    raise exception 'That vehicle belongs to another daycare.' using errcode = '42501';
  end if;
  if new.service_date > daycare_today() + 1 then raise exception 'The date is in the future.' using errcode = '22023'; end if;
  -- A service with an odometer reading moves the vehicle's odometer forward
  if new.odometer is not null then
    update daycare_vehicles set odometer = new.odometer where id = new.vehicle_id and coalesce(odometer, 0) < new.odometer;
  end if;
  return new;
end $$;
create trigger trg_daycare_vehicle_service_stamp before insert or update on public.daycare_vehicle_service
  for each row execute function public.daycare_vehicle_service_stamp();

-- ── Trips ────────────────────────────────────────────────────────────────────
create table public.daycare_trips (
  id                 uuid primary key default gen_random_uuid(),
  facility_id        uuid not null references public.facilities(id) on delete cascade,
  vehicle_id         uuid references public.daycare_vehicles(id) on delete set null,   -- null = driver's own car
  own_car            boolean not null default false,
  driver_id          uuid references auth.users(id) on delete set null,
  driver_name        text,
  purpose            text not null check (purpose in ('field_trip','pickup','dropoff','errand','other')),
  destination        text check (char_length(destination) <= 150),
  started_at         timestamptz not null default now(),
  start_odometer     integer check (start_odometer between 0 and 2000000),
  ended_at           timestamptz,
  end_odometer       integer check (end_odometer between 0 and 2000000),
  miles              numeric(7,1) check (miles between 0 and 5000),
  children           uuid[] not null default '{}' check (cardinality(children) <= 90),
  children_count     integer not null default 0 check (children_count between 0 and 90),
  unloaded_count     integer check (unloaded_count between 0 and 90),
  walkthrough_at     timestamptz,
  walkthrough_name   text,
  status             text not null default 'open' check (status in ('open','done')),
  notes              text check (char_length(notes) <= 500),
  -- Own-car payback
  reimburse_status   text not null default 'none' check (reimburse_status in ('none','pending','approved')),
  reimburse_rate     numeric(5,3),
  reimburse_amount   numeric(10,2),
  expense_id         uuid references public.daycare_expenses(id) on delete set null,
  approved_by_name   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- An own-car trip has no vehicle. A daycare-vehicle trip loses its vehicle only if the vehicle is deleted later.
  constraint daycare_trips_vehicle_or_own check (not (own_car and vehicle_id is not null))
);
create index daycare_trips_facility on public.daycare_trips (facility_id, started_at desc);
create index daycare_trips_open on public.daycare_trips (facility_id) where status = 'open';

create or replace function public.daycare_trips_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k uuid;
begin
  if tg_op = 'INSERT' then
    new.driver_id := auth.uid();
    new.driver_name := facility_staff_name(new.facility_id);
    new.created_at := now();
    new.status := 'open'; new.ended_at := null; new.end_odometer := null; new.unloaded_count := null;
    new.walkthrough_at := null; new.walkthrough_name := null;
    new.reimburse_status := 'none'; new.reimburse_rate := null; new.reimburse_amount := null;
    new.expense_id := null; new.approved_by_name := null;
    if new.vehicle_id is not null and not exists (select 1 from daycare_vehicles where id = new.vehicle_id and facility_id = new.facility_id and active) then
      raise exception 'That vehicle isn''t one of this daycare''s.' using errcode = '42501';
    end if;
    if new.vehicle_id is not null and exists (select 1 from daycare_trips where vehicle_id = new.vehicle_id and status = 'open') then
      raise exception 'That vehicle is already out on a trip. End that trip first.' using errcode = '22023';
    end if;
    if new.started_at > now() + interval '5 minutes' or new.started_at < now() - interval '7 days' then
      raise exception 'The start time is off.' using errcode = '22023';
    end if;
  else
    if pg_trigger_depth() > 1 then return new; end if;
    -- Payback changes come only through daycare_approve_mileage
    if current_setting('littleloop.mileage_rpc', true) = 'on' then return new; end if;
    new.facility_id := old.facility_id; new.driver_id := old.driver_id; new.driver_name := old.driver_name;
    new.created_at := old.created_at; new.vehicle_id := old.vehicle_id; new.own_car := old.own_car;
    new.reimburse_rate := old.reimburse_rate; new.reimburse_amount := old.reimburse_amount;
    new.expense_id := old.expense_id; new.approved_by_name := old.approved_by_name;
    if old.reimburse_status = 'approved' then
      raise exception 'This trip''s mileage was already paid back, so it can''t change.' using errcode = '22023';
    end if;
    if old.status = 'done' and new.status = 'open' then
      raise exception 'A finished trip can''t be reopened.' using errcode = '22023';
    end if;
  end if;

  foreach k in array new.children loop
    if not facility_has_child(new.facility_id, k) then
      raise exception 'A child on this trip isn''t enrolled here.' using errcode = '42501';
    end if;
  end loop;
  new.children := array(select distinct unnest(new.children));
  new.children_count := greatest(new.children_count, coalesce(cardinality(new.children), 0));

  if new.status = 'done' then
    if tg_op = 'INSERT' then raise exception 'Start the trip first.' using errcode = '22023'; end if;
    if old.status = 'open' then
      new.ended_at := coalesce(new.ended_at, now());
      -- The safety check: everyone off, and someone walked the vehicle
      if new.walkthrough_at is null then
        raise exception 'Walk the whole vehicle and check every seat before ending the trip.' using errcode = '22023';
      end if;
      new.walkthrough_at := now();
      new.walkthrough_name := facility_staff_name(new.facility_id);
      if coalesce(new.unloaded_count, -1) <> new.children_count then
        raise exception 'The number of children off the vehicle (%) doesn''t match the number who got on (%).',
          coalesce(new.unloaded_count, 0), new.children_count using errcode = '22023';
      end if;
    end if;
    if new.ended_at < new.started_at then raise exception 'The trip ends before it starts.' using errcode = '22023'; end if;
    if not new.own_car then
      if new.end_odometer is null or new.start_odometer is null then
        raise exception 'Enter the odometer at the start and end.' using errcode = '22023';
      end if;
      if new.end_odometer < new.start_odometer then
        raise exception 'The end odometer is lower than the start.' using errcode = '22023';
      end if;
      new.miles := new.end_odometer - new.start_odometer;
      update daycare_vehicles set odometer = new.end_odometer where id = new.vehicle_id and coalesce(odometer, 0) < new.end_odometer;
    else
      if new.miles is null then raise exception 'Enter the miles driven.' using errcode = '22023'; end if;
      if new.reimburse_status = 'none' and new.miles > 0 then new.reimburse_status := 'pending'; end if;
    end if;
  else
    new.ended_at := null; new.walkthrough_at := null; new.walkthrough_name := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_daycare_trips_stamp before insert or update on public.daycare_trips
  for each row execute function public.daycare_trips_stamp();

-- Director/office: pay back own-car trips. One expense per trip (Transportation), so each shows
-- in the P&L and QuickBooks export with the driver and date.
create or replace function public.daycare_approve_mileage(p_trip_ids uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $$
declare t daycare_trips; v_rate numeric; v_amount numeric; v_exp uuid; n integer := 0; v_fac uuid;
begin
  select facility_id into v_fac from daycare_trips where id = any(p_trip_ids) limit 1;
  if v_fac is null or not is_facility_manager(v_fac) then
    raise exception 'Only the director or office can approve mileage.' using errcode = '42501';
  end if;
  select mileage_rate into v_rate from daycare_transport_settings where facility_id = v_fac;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Set your mileage rate first.' using errcode = '22023';
  end if;
  perform set_config('littleloop.mileage_rpc', 'on', true);
  for t in select * from daycare_trips where id = any(p_trip_ids) and facility_id = v_fac
             and own_car and status = 'done' and reimburse_status = 'pending' for update loop
    v_amount := round(t.miles * v_rate, 2);
    if v_amount <= 0 then continue; end if;
    insert into daycare_expenses (facility_id, expense_date, vendor, category, description, amount)
    values (v_fac, daycare_today(), left(coalesce(t.driver_name, 'Staff'), 120), 'transportation',
            left(format('Mileage %s mi x $%s, %s%s', t.miles, v_rate, to_char(t.started_at at time zone 'America/Chicago', 'Mon DD'),
                        coalesce(': ' || t.destination, '')), 300), v_amount)
    returning id into v_exp;
    update daycare_trips set reimburse_status = 'approved', reimburse_rate = v_rate, reimburse_amount = v_amount,
           expense_id = v_exp, approved_by_name = facility_staff_name(v_fac), updated_at = now()
     where id = t.id;
    n := n + 1;
  end loop;
  perform set_config('littleloop.mileage_rpc', 'off', true);
  return n;
end $$;

-- ── Row security ─────────────────────────────────────────────────────────────
alter table public.daycare_vehicles enable row level security;
create policy "daycare_vehicles: read" on public.daycare_vehicles for select
  using (is_facility_childcare_staff(facility_id) or is_admin());
create policy "daycare_vehicles: managers add" on public.daycare_vehicles for insert with check (is_facility_manager(facility_id));
create policy "daycare_vehicles: managers change" on public.daycare_vehicles for update
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));
create policy "daycare_vehicles: managers remove" on public.daycare_vehicles for delete using (is_facility_manager(facility_id));

alter table public.daycare_vehicle_service enable row level security;
create policy "daycare_vehicle_service: read" on public.daycare_vehicle_service for select
  using (is_facility_childcare_staff(facility_id) or is_admin());
create policy "daycare_vehicle_service: managers add" on public.daycare_vehicle_service for insert with check (is_facility_manager(facility_id));
create policy "daycare_vehicle_service: managers change" on public.daycare_vehicle_service for update
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));
create policy "daycare_vehicle_service: managers remove" on public.daycare_vehicle_service for delete using (is_facility_manager(facility_id));

alter table public.daycare_transport_settings enable row level security;
create policy "daycare_transport_settings: read" on public.daycare_transport_settings for select
  using (is_facility_childcare_staff(facility_id) or is_admin());
create policy "daycare_transport_settings: managers add" on public.daycare_transport_settings for insert with check (is_facility_manager(facility_id));
create policy "daycare_transport_settings: managers change" on public.daycare_transport_settings for update
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));

alter table public.daycare_trips enable row level security;
create policy "daycare_trips: read" on public.daycare_trips for select
  using (is_facility_childcare_staff(facility_id) or is_admin());
create policy "daycare_trips: staff start" on public.daycare_trips for insert
  with check (is_facility_childcare_staff(facility_id));
create policy "daycare_trips: driver or office change" on public.daycare_trips for update
  using (is_facility_childcare_staff(facility_id) and (driver_id = auth.uid() or is_facility_manager(facility_id)))
  with check (is_facility_childcare_staff(facility_id));
create policy "daycare_trips: office removes" on public.daycare_trips for delete
  using (is_facility_manager(facility_id) and reimburse_status <> 'approved');

-- ── Grants ───────────────────────────────────────────────────────────────────
revoke all on public.daycare_vehicles, public.daycare_vehicle_service, public.daycare_transport_settings, public.daycare_trips from anon;
grant select, insert, update, delete on public.daycare_vehicles, public.daycare_vehicle_service, public.daycare_transport_settings, public.daycare_trips to authenticated;
revoke execute on function public.daycare_approve_mileage(uuid[]) from anon, public;
grant execute on function public.daycare_approve_mileage(uuid[]) to authenticated;
