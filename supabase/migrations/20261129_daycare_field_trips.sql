-- Field trips for daycares (Robert 2026-11-29: "add the field trip to the daycare side").
-- Reuses the sitter field-trip tables. A daycare trip has facility_id set and sitter_id null.
-- Daycare trips are started and ended only through the two functions below, which check
-- the caller is childcare staff and that every child is enrolled and checked in here.

alter table public.field_trip_sessions
  add column if not exists facility_id     uuid references public.facilities(id) on delete cascade,
  add column if not exists classroom_id    uuid references public.classrooms(id) on delete set null,
  add column if not exists created_by_name text;

-- A trip belongs to a sitter or to a daycare.
alter table public.field_trip_sessions alter column sitter_id drop not null;
alter table public.field_trip_sessions drop constraint if exists field_trip_sessions_owner;
alter table public.field_trip_sessions add constraint field_trip_sessions_owner
  check (sitter_id is not null or facility_id is not null);

create index if not exists field_trip_sessions_facility_active
  on public.field_trip_sessions (facility_id) where is_active;

-- A child may join a daycare trip only if enrolled at that daycare (sitter trips unchanged).
create or replace function public.field_trip_child_ok(p_session uuid, p_child uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from field_trip_sessions s
     where s.id = p_session and s.created_by = auth.uid()
       and (s.facility_id is null or exists (
             select 1 from facility_enrollments e
              where e.facility_id = s.facility_id and e.child_id = p_child and e.status = 'active')))
$$;
revoke all on function public.field_trip_child_ok(uuid, uuid) from public, anon;
grant execute on function public.field_trip_child_ok(uuid, uuid) to authenticated;

-- Own sessions as before, but a facility_id only for that daycare's childcare staff.
drop policy if exists sitters_manage_own_sessions on public.field_trip_sessions;
create policy sitters_manage_own_sessions on public.field_trip_sessions for all
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and (facility_id is null or public.is_facility_staff(facility_id)));

drop policy if exists sitters_manage_trip_children on public.field_trip_children;
create policy sitters_manage_trip_children on public.field_trip_children for all
  using (exists (select 1 from public.field_trip_sessions s where s.id = field_trip_children.session_id and s.created_by = auth.uid()))
  with check (public.field_trip_child_ok(session_id, child_id));

-- Directors, office and teachers see every trip their daycare has out, with its map.
drop policy if exists facility_staff_view_trips on public.field_trip_sessions;
create policy facility_staff_view_trips on public.field_trip_sessions for select
  using (facility_id is not null and public.is_facility_staff(facility_id));

drop policy if exists facility_staff_view_trip_children on public.field_trip_children;
create policy facility_staff_view_trip_children on public.field_trip_children for select
  using (exists (select 1 from public.field_trip_sessions s where s.id = field_trip_children.session_id
                  and s.facility_id is not null and public.is_facility_staff(s.facility_id)));

drop policy if exists facility_staff_view_trip_locations on public.field_trip_locations;
create policy facility_staff_view_trip_locations on public.field_trip_locations for select
  using (exists (select 1 from public.field_trip_sessions s where s.id = field_trip_locations.session_id
                  and s.facility_id is not null and public.is_facility_staff(s.facility_id)));

-- Start a daycare trip. Children must be enrolled here and checked in right now.
-- One trip per person at a time: the caller's other open trips end first.
create or replace function public.daycare_start_field_trip(
  p_facility uuid, p_classroom uuid, p_children uuid[], p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id   uuid;
  v_name text;
  v_kids uuid[];
begin
  if auth.uid() is null or not is_facility_staff(p_facility) then
    raise exception 'Only this daycare''s staff can start a field trip';
  end if;
  if p_classroom is not null and not exists (select 1 from classrooms where id = p_classroom and facility_id = p_facility) then
    raise exception 'That classroom is not at this daycare';
  end if;
  select array_agg(distinct c) into v_kids from unnest(coalesce(p_children, '{}')) c;
  if v_kids is null or cardinality(v_kids) = 0 then
    raise exception 'Choose at least one child for the trip';
  end if;
  if cardinality(v_kids) > 200 then raise exception 'Too many children'; end if;
  if exists (
    select 1 from unnest(v_kids) k
     where not exists (select 1 from facility_enrollments e
                        where e.facility_id = p_facility and e.child_id = k and e.status = 'active')
        or coalesce((select ci.status::text from checkins ci
                      where ci.facility_id = p_facility and ci.child_id = k
                        and ci.checked_at > now() - interval '48 hours'
                      order by ci.checked_at desc limit 1), 'out') <> 'in'
  ) then
    raise exception 'Every child on the trip must be enrolled here and checked in';
  end if;

  update field_trip_sessions set is_active = false, ended_at = now()
   where created_by = auth.uid() and is_active;

  select coalesce(nullif(trim(name), ''), split_part(email, '@', 1)) into v_name
    from facility_staff where facility_id = p_facility and user_id = auth.uid() and status = 'active' limit 1;

  insert into field_trip_sessions (created_by, sitter_id, facility_id, classroom_id, note, created_by_name)
  values (auth.uid(), null, p_facility, p_classroom, nullif(left(trim(coalesce(p_note, '')), 120), ''), v_name)
  returning id into v_id;

  insert into field_trip_children (session_id, child_id) select v_id, k from unnest(v_kids) k;
  return v_id;
end $$;

-- End a daycare trip: the person who started it, or a director/office.
create or replace function public.daycare_end_field_trip(p_session uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare s field_trip_sessions;
begin
  select * into s from field_trip_sessions where id = p_session;
  if s.id is null or s.facility_id is null then raise exception 'Trip not found'; end if;
  if not (s.created_by = auth.uid() or coalesce(facility_role(s.facility_id) in ('director', 'office'), false)) then
    raise exception 'Only the person on the trip or a director can end it';
  end if;
  if not s.is_active then return false; end if;
  update field_trip_sessions set is_active = false, ended_at = now() where id = p_session;
  return true;
end $$;

revoke all on function public.daycare_start_field_trip(uuid, uuid, uuid[], text) from public, anon;
revoke all on function public.daycare_end_field_trip(uuid) from public, anon;
grant execute on function public.daycare_start_field_trip(uuid, uuid, uuid[], text) to authenticated;
grant execute on function public.daycare_end_field_trip(uuid) to authenticated;
