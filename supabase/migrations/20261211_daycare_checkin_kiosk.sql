-- Daycare check-in, kiosk and pickup (Totter comparison, part A).
--   checkins (daycare rows)       : now record how (staff / kiosk / parent app / correction), who picked up
--                                    (and whether they're on the family's list), "ID checked", an optional
--                                    drawn signature and the device. Staff add check-ins directly (only "now");
--                                    every later change goes through a correction, never a silent edit.
--   daycare_checkin_settings      : opening hours, signature/pickup rules, kiosk on, parent check-in on,
--                                    whether a teacher's correction needs the director's OK.
--   daycare_kiosk_pins            : 4-6 digit PINs for parents (members) and approved pickup people
--                                    (family_contacts). Stored hashed; nobody can read them back.
--   daycare_kiosk_attempts        : wrong-PIN lockout (5 wrong in 10 minutes locks the kiosk 10 minutes).
--   daycare_checkin_corrections   : add a missed check-in/out, fix a time, or remove a wrong one, always with a
--                                    reason; teachers' requests wait for the director/office when the setting
--                                    says so. Keeps the before and after, so this is the audit trail.
-- Parents check in from their phone only at the daycare (the time clock's spot and radius).

-- 1. New columns on checkins ---------------------------------------------------------------
alter table public.checkins
  add column if not exists method        text check (method in ('staff', 'kiosk', 'parent', 'correction')),
  add column if not exists pickup_name   text check (char_length(pickup_name) <= 120),
  add column if not exists pickup_kind   text check (pickup_kind in ('parent', 'approved', 'other')),
  add column if not exists id_checked    boolean,
  add column if not exists signature     text check (char_length(signature) <= 30000),
  add column if not exists device        text check (char_length(device) <= 200),
  add column if not exists distance_m    numeric(10,1);

-- 2. Settings ------------------------------------------------------------------------------
create table if not exists public.daycare_checkin_settings (
  facility_id          uuid primary key references public.facilities(id) on delete cascade,
  opens_at             time not null default '07:00',
  closes_at            time not null default '18:00',
  require_signature    boolean not null default false,   -- a drawn signature at drop-off and pickup
  require_pickup       boolean not null default true,    -- staff pick who's taking the child at check-out
  kiosk_on             boolean not null default false,
  parent_checkin       boolean not null default false,   -- parents check in/out from their phone at the door
  corrections_need_ok  boolean not null default true,    -- teachers' corrections wait for the director/office
  updated_at           timestamptz not null default now()
);
alter table public.daycare_checkin_settings enable row level security;
drop policy if exists "checkin settings: staff read" on public.daycare_checkin_settings;
create policy "checkin settings: staff read" on public.daycare_checkin_settings for select
  using (is_facility_staff(facility_id) or is_admin());
drop policy if exists "checkin settings: managers write" on public.daycare_checkin_settings;
create policy "checkin settings: managers write" on public.daycare_checkin_settings for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());

-- Kiosk exit code lives apart so nobody can read it (only checked through a function)
create table if not exists public.daycare_kiosk_secrets (
  facility_id uuid primary key references public.facilities(id) on delete cascade,
  exit_hash   text not null,
  updated_at  timestamptz not null default now()
);
alter table public.daycare_kiosk_secrets enable row level security;   -- no policies: functions only

-- 3. Kiosk PINs ----------------------------------------------------------------------------
create table if not exists public.daycare_kiosk_pins (
  id             uuid primary key default gen_random_uuid(),
  facility_id    uuid not null references public.facilities(id) on delete cascade,
  family_id      uuid not null references public.families(id) on delete cascade,
  member_user_id uuid,
  contact_id     uuid references public.family_contacts(id) on delete cascade,
  holder_name    text not null check (char_length(holder_name) between 1 and 120),
  pin_hash       text not null,
  set_by_name    text,
  created_at     timestamptz not null default now(),
  last_used_at   timestamptz,
  check ((member_user_id is null) <> (contact_id is null))
);
create unique index if not exists daycare_kiosk_pins_member on public.daycare_kiosk_pins (facility_id, member_user_id) where member_user_id is not null;
create unique index if not exists daycare_kiosk_pins_contact on public.daycare_kiosk_pins (facility_id, contact_id) where contact_id is not null;
alter table public.daycare_kiosk_pins enable row level security;
drop policy if exists "kiosk pins: managers and own family read" on public.daycare_kiosk_pins;
create policy "kiosk pins: managers and own family read" on public.daycare_kiosk_pins for select
  using (is_facility_manager(facility_id) or is_admin() or is_family_parent(family_id));
-- Never hand out the hash, even to managers
revoke select on public.daycare_kiosk_pins from anon, authenticated;
grant select (id, facility_id, family_id, member_user_id, contact_id, holder_name, set_by_name, created_at, last_used_at)
  on public.daycare_kiosk_pins to authenticated;

create table if not exists public.daycare_kiosk_attempts (
  id          bigserial primary key,
  facility_id uuid not null references public.facilities(id) on delete cascade,
  ok          boolean not null,
  at          timestamptz not null default now()
);
create index if not exists daycare_kiosk_attempts_recent on public.daycare_kiosk_attempts (facility_id, at desc);
alter table public.daycare_kiosk_attempts enable row level security;   -- functions only

-- 4. Corrections (the audit trail) ---------------------------------------------------------
create table if not exists public.daycare_checkin_corrections (
  id                 uuid primary key default gen_random_uuid(),
  facility_id        uuid not null references public.facilities(id) on delete cascade,
  child_id           uuid not null references public.children(id) on delete cascade,
  family_id          uuid not null references public.families(id) on delete cascade,
  checkin_id         uuid,                                   -- the row changed (null for "add")
  kind               text not null check (kind in ('add', 'edit', 'remove')),
  new_status         text check (new_status in ('in', 'out')),
  new_time           timestamptz,
  before_row         jsonb,                                  -- the check-in as it was
  reason             text not null check (char_length(trim(reason)) between 3 and 500),
  requested_by       uuid not null default auth.uid(),
  requested_by_name  text,
  requested_at       timestamptz not null default now(),
  status             text not null default 'pending' check (status in ('pending', 'applied', 'denied')),
  decided_by_name    text,
  decided_at         timestamptz,
  decision_note      text check (char_length(decision_note) <= 500)
);
create index if not exists daycare_checkin_corrections_fac on public.daycare_checkin_corrections (facility_id, requested_at desc);
alter table public.daycare_checkin_corrections enable row level security;
drop policy if exists "checkin corrections: staff read" on public.daycare_checkin_corrections;
create policy "checkin corrections: staff read" on public.daycare_checkin_corrections for select
  using (is_facility_staff(facility_id) or is_admin());
-- No write policies: functions only.

-- 5. Staff write check-ins only as "now"; changes go through corrections -----------------------
drop policy if exists "checkins: daycare staff" on public.checkins;
drop policy if exists "checkins: daycare staff read" on public.checkins;
create policy "checkins: daycare staff read" on public.checkins for select
  using (is_facility_staff_for_family(facility_id, family_id));
drop policy if exists "checkins: daycare staff insert" on public.checkins;
create policy "checkins: daycare staff insert" on public.checkins for insert
  with check (is_facility_staff_for_family(facility_id, family_id)
              and coalesce(method, 'staff') = 'staff'
              and checked_at between now() - interval '10 minutes' and now() + interval '2 minutes'
              and checked_by = auth.uid());

-- Who picked up: a parent on the family, someone on the approved pickup list, or someone else
create or replace function public.daycare_pickup_kind(p_family uuid, p_name text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when p_name is null or trim(p_name) = '' then null
    when exists (select 1 from members m where m.family_id = p_family and m.status = 'active'
                  and m.role in ('admin', 'member', 'pickup') and lower(trim(m.name)) = lower(trim(p_name))) then 'parent'
    when exists (select 1 from family_contacts c where c.family_id = p_family and c.kind in ('guardian', 'pickup')
                  and lower(trim(c.name)) = lower(trim(p_name))) then 'approved'
    else 'other' end
$$;
revoke all on function public.daycare_pickup_kind(uuid, text) from public, anon;

create or replace function public.daycare_checkin_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.facility_id is null then return new; end if;
  if new.method is null then new.method := 'staff'; end if;
  if new.pickup_name is not null then new.pickup_name := nullif(trim(new.pickup_name), ''); end if;
  new.pickup_kind := daycare_pickup_kind(new.family_id, new.pickup_name);
  return new;
end $$;
drop trigger if exists trg_daycare_checkin_stamp on public.checkins;
create trigger trg_daycare_checkin_stamp before insert or update on public.checkins
  for each row execute function public.daycare_checkin_stamp();

-- People who may drop off / pick up a family's children (parents + guardians + approved pickups)
create or replace function public.daycare_pickup_people(p_facility uuid, p_family uuid)
returns table (kind text, ref uuid, name text, relation text, phone text, has_pin boolean)
language sql stable security definer set search_path = public as $$
  select 'member', m.user_id, m.name, initcap(m.role::text), null::text,
         exists (select 1 from daycare_kiosk_pins k where k.facility_id = p_facility and k.member_user_id = m.user_id)
    from members m
   where m.family_id = p_family and m.status = 'active' and m.role in ('admin', 'member', 'pickup') and m.user_id is not null
     and (is_facility_staff_for_family(p_facility, p_family) or is_family_parent(p_family))
  union all
  select 'contact', c.id, c.name, coalesce(nullif(c.relation, ''), initcap(c.kind)), c.phone,
         exists (select 1 from daycare_kiosk_pins k where k.facility_id = p_facility and k.contact_id = c.id)
    from family_contacts c
   where c.family_id = p_family and c.kind in ('guardian', 'pickup') and trim(coalesce(c.name, '')) <> ''
     and (is_facility_staff_for_family(p_facility, p_family) or is_family_parent(p_family))
$$;
revoke all on function public.daycare_pickup_people(uuid, uuid) from public, anon;
grant execute on function public.daycare_pickup_people(uuid, uuid) to authenticated;

-- 6. PINs and kiosk ------------------------------------------------------------------------
-- Set (or clear, with p_pin null) a PIN. Director/office for anyone; a parent for themselves or
-- their family's guardians/pickup people.
create or replace function public.daycare_set_kiosk_pin(p_facility uuid, p_family uuid, p_member uuid, p_contact uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_name text; v_setter text; v_other record;
begin
  if (p_member is null) = (p_contact is null) then raise exception 'Choose one person.' using errcode = '22023'; end if;
  if not exists (select 1 from facility_families where facility_id = p_facility and family_id = p_family and status = 'active') then
    raise exception 'That family isn''t enrolled here.' using errcode = '42501';
  end if;
  if not (is_facility_manager(p_facility) or is_family_parent(p_family)) then
    raise exception 'You can''t set PINs for this family.' using errcode = '42501';
  end if;
  if p_member is not null then
    select name into v_name from members where family_id = p_family and user_id = p_member and status = 'active' and role in ('admin', 'member', 'pickup');
    if not is_facility_manager(p_facility) and p_member <> auth.uid() and not is_family_admin(p_family) then
      raise exception 'Only the family admin can set another member''s PIN.' using errcode = '42501';
    end if;
  else
    select name into v_name from family_contacts where id = p_contact and family_id = p_family and kind in ('guardian', 'pickup');
  end if;
  if v_name is null then raise exception 'That person isn''t on this family''s pickup list.' using errcode = '22023'; end if;

  if p_pin is null then
    delete from daycare_kiosk_pins where facility_id = p_facility
       and (member_user_id = p_member or contact_id = p_contact);
    return;
  end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'A PIN is 4 to 6 digits.' using errcode = '22023'; end if;
  if p_pin ~ '^(.)\1+$' or p_pin in ('1234', '12345', '123456', '4321', '0123') then
    raise exception 'Pick a PIN that''s harder to guess.' using errcode = '22023';
  end if;
  -- PINs must be unique within the daycare
  for v_other in select id from daycare_kiosk_pins
                  where facility_id = p_facility and pin_hash = crypt(p_pin, pin_hash)
                    and not (member_user_id is not distinct from p_member and contact_id is not distinct from p_contact) loop
    raise exception 'That PIN is taken. Please choose another.' using errcode = '23505';
  end loop;
  v_setter := coalesce(facility_staff_name(p_facility), (select name from members where family_id = p_family and user_id = auth.uid() limit 1), 'Parent');
  delete from daycare_kiosk_pins where facility_id = p_facility and (member_user_id = p_member or contact_id = p_contact);
  insert into daycare_kiosk_pins (facility_id, family_id, member_user_id, contact_id, holder_name, pin_hash, set_by_name)
  values (p_facility, p_family, p_member, p_contact, trim(v_name), crypt(p_pin, gen_salt('bf', 8)), v_setter);
end $$;
revoke all on function public.daycare_set_kiosk_pin(uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.daycare_set_kiosk_pin(uuid, uuid, uuid, uuid, text) to authenticated;

create or replace function public.daycare_set_kiosk_exit(p_facility uuid, p_code text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not is_facility_manager(p_facility) then raise exception 'Only the director or office can do that.' using errcode = '42501'; end if;
  if p_code !~ '^[0-9]{4,8}$' then raise exception 'The exit code is 4 to 8 digits.' using errcode = '22023'; end if;
  insert into daycare_kiosk_secrets (facility_id, exit_hash) values (p_facility, crypt(p_code, gen_salt('bf', 8)))
  on conflict (facility_id) do update set exit_hash = excluded.exit_hash, updated_at = now();
end $$;
revoke all on function public.daycare_set_kiosk_exit(uuid, text) from public, anon;
grant execute on function public.daycare_set_kiosk_exit(uuid, text) to authenticated;

create or replace function public.daycare_kiosk_has_exit(p_facility uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select is_facility_staff(p_facility) and exists (select 1 from daycare_kiosk_secrets where facility_id = p_facility)
$$;
revoke all on function public.daycare_kiosk_has_exit(uuid) from public, anon;
grant execute on function public.daycare_kiosk_has_exit(uuid) to authenticated;

create or replace function public.daycare_kiosk_exit(p_facility uuid, p_code text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare v_ok boolean;
begin
  if not is_facility_staff(p_facility) then return false; end if;
  if (select count(*) from daycare_kiosk_attempts where facility_id = p_facility and not ok and at > now() - interval '10 minutes') >= 5 then
    raise exception 'Too many wrong codes. Wait 10 minutes.' using errcode = '42501';
  end if;
  select exit_hash = crypt(coalesce(p_code, ''), exit_hash) into v_ok from daycare_kiosk_secrets where facility_id = p_facility;
  insert into daycare_kiosk_attempts (facility_id, ok) values (p_facility, coalesce(v_ok, false));
  return coalesce(v_ok, false);
end $$;
revoke all on function public.daycare_kiosk_exit(uuid, text) from public, anon;
grant execute on function public.daycare_kiosk_exit(uuid, text) to authenticated;

-- Internal: find the PIN holder, with lockout. Raises on a locked kiosk or a wrong PIN.
create or replace function public.daycare_kiosk_holder(p_facility uuid, p_pin text)
returns daycare_kiosk_pins language plpgsql security definer set search_path = public, extensions as $$
declare v daycare_kiosk_pins;
begin
  if not is_facility_staff(p_facility) then raise exception 'Sign this tablet in as staff to use the kiosk.' using errcode = '42501'; end if;
  if not coalesce((select kiosk_on from daycare_checkin_settings where facility_id = p_facility), false) then
    raise exception 'The kiosk is turned off.' using errcode = '42501';
  end if;
  if (select count(*) from daycare_kiosk_attempts where facility_id = p_facility and not ok and at > now() - interval '10 minutes') >= 5 then
    raise exception 'Too many wrong PINs. Please ask a staff member.' using errcode = '42501';
  end if;
  select * into v from daycare_kiosk_pins
   where facility_id = p_facility and coalesce(p_pin, '') ~ '^[0-9]{4,6}$' and pin_hash = crypt(p_pin, pin_hash) limit 1;
  if v.id is null then
    insert into daycare_kiosk_attempts (facility_id, ok) values (p_facility, false);
    raise exception 'That PIN didn''t match. Try again.' using errcode = '28000';
  end if;
  -- Still on the family's list?
  if daycare_pickup_kind(v.family_id, v.holder_name) not in ('parent', 'approved') then
    raise exception 'This PIN is no longer active. Please see the front desk.' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function public.daycare_kiosk_holder(uuid, text) from public, anon, authenticated;

-- Kiosk step 1: PIN -> the family's children here and whether each is in
create or replace function public.daycare_kiosk_lookup(p_facility uuid, p_pin text)
returns json language plpgsql security definer set search_path = public as $$
declare v daycare_kiosk_pins; s daycare_checkin_settings;
begin
  v := daycare_kiosk_holder(p_facility, p_pin);
  select * into s from daycare_checkin_settings where facility_id = p_facility;
  return json_build_object(
    'holder', v.holder_name,
    'require_signature', coalesce(s.require_signature, false),
    'children', coalesce((select json_agg(json_build_object(
        'id', c.id, 'name', coalesce(nullif(c.preferred_name, ''), c.name), 'avatar', c.avatar, 'color', c.color,
        'room', r.name,
        'status', (select k.status::text from checkins k where k.child_id = c.id and k.facility_id = p_facility
                    and k.checked_at > now() - interval '48 hours' order by k.checked_at desc limit 1))
        order by c.name)
      from facility_enrollments e join children c on c.id = e.child_id
      left join classrooms r on r.id = e.classroom_id
     where e.facility_id = p_facility and e.status = 'active' and c.family_id = v.family_id), '[]'::json));
end $$;
revoke all on function public.daycare_kiosk_lookup(uuid, text) from public, anon;
grant execute on function public.daycare_kiosk_lookup(uuid, text) to authenticated;

-- Kiosk step 2: check the chosen children in or out
create or replace function public.daycare_kiosk_check(p_facility uuid, p_pin text, p_children uuid[], p_status text, p_signature text, p_device text)
returns int language plpgsql security definer set search_path = public as $$
declare v daycare_kiosk_pins; v_child uuid; n int := 0; v_need_sig boolean;
begin
  v := daycare_kiosk_holder(p_facility, p_pin);
  if p_status not in ('in', 'out') then raise exception 'Choose in or out.' using errcode = '22023'; end if;
  if coalesce(array_length(p_children, 1), 0) = 0 then raise exception 'Choose at least one child.' using errcode = '22023'; end if;
  select require_signature into v_need_sig from daycare_checkin_settings where facility_id = p_facility;
  if coalesce(v_need_sig, false) and coalesce(length(p_signature), 0) < 20 then
    raise exception 'Please sign before you finish.' using errcode = '22023';
  end if;
  foreach v_child in array p_children loop
    if not exists (select 1 from facility_enrollments e join children c on c.id = e.child_id
                    where e.facility_id = p_facility and e.status = 'active' and e.child_id = v_child and c.family_id = v.family_id) then
      raise exception 'One of those children isn''t enrolled with this family.' using errcode = '42501';
    end if;
    insert into checkins (child_id, family_id, facility_id, status, checked_at, checked_by, checked_by_name, checked_by_role,
                          method, pickup_name, signature, device)
    values (v_child, v.family_id, p_facility, p_status::checkin_status, now(), auth.uid(), v.holder_name, 'kiosk',
            'kiosk', v.holder_name, nullif(p_signature, ''), left(p_device, 200));
    n := n + 1;
  end loop;
  update daycare_kiosk_pins set last_used_at = now() where id = v.id;
  insert into daycare_kiosk_attempts (facility_id, ok) values (p_facility, true);
  return n;
end $$;
revoke all on function public.daycare_kiosk_check(uuid, text, uuid[], text, text, text) from public, anon;
grant execute on function public.daycare_kiosk_check(uuid, text, uuid[], text, text, text) to authenticated;

-- 7. Parent check-in from the phone, only at the daycare ------------------------------------
create or replace function public.daycare_parent_checkin_info(p_facility uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'enabled', coalesce(s.parent_checkin, false) and t.lat is not null,
    'require_signature', coalesce(s.require_signature, false),
    'kiosk_on', coalesce(s.kiosk_on, false),
    'opens_at', s.opens_at, 'closes_at', s.closes_at)
  from (select 1) x
  left join daycare_checkin_settings s on s.facility_id = p_facility
  left join daycare_timeclock_settings t on t.facility_id = p_facility
  where is_facility_family_member(p_facility) or is_facility_staff(p_facility)
$$;
revoke all on function public.daycare_parent_checkin_info(uuid) from public, anon;
grant execute on function public.daycare_parent_checkin_info(uuid) to authenticated;

create or replace function public.daycare_parent_check(p_facility uuid, p_children uuid[], p_status text,
  p_lat double precision, p_lng double precision, p_accuracy double precision, p_signature text, p_device text)
returns int language plpgsql security definer set search_path = public as $$
declare s daycare_checkin_settings; t daycare_timeclock_settings; v_dist double precision; v_child uuid; v_fam uuid;
        v_name text; n int := 0;
begin
  select * into s from daycare_checkin_settings where facility_id = p_facility;
  select * into t from daycare_timeclock_settings where facility_id = p_facility;
  if not coalesce(s.parent_checkin, false) or t.lat is null then
    raise exception 'This daycare doesn''t use phone check-in.' using errcode = '42501';
  end if;
  if p_status not in ('in', 'out') then raise exception 'Choose in or out.' using errcode = '22023'; end if;
  if coalesce(array_length(p_children, 1), 0) = 0 then raise exception 'Choose at least one child.' using errcode = '22023'; end if;
  if p_lat is null or p_lng is null then raise exception 'Turn on location so we can see you''re at the daycare.' using errcode = '22023'; end if;
  v_dist := geo_distance_m(t.lat, t.lng, p_lat, p_lng);
  if v_dist - least(coalesce(p_accuracy, 0), 100) > t.radius_m then
    raise exception 'You need to be at the daycare to check in or out (you look about % m away).', round(v_dist) using errcode = '42501';
  end if;
  if coalesce(s.require_signature, false) and coalesce(length(p_signature), 0) < 20 then
    raise exception 'Please sign before you finish.' using errcode = '22023';
  end if;
  foreach v_child in array p_children loop
    select c.family_id into v_fam from facility_enrollments e join children c on c.id = e.child_id
     where e.facility_id = p_facility and e.status = 'active' and e.child_id = v_child;
    if v_fam is null or not exists (select 1 from members m where m.family_id = v_fam and m.user_id = auth.uid()
                                     and m.status = 'active' and m.role in ('admin', 'member', 'pickup')) then
      raise exception 'You can only check in your own children.' using errcode = '42501';
    end if;
    select name into v_name from members where family_id = v_fam and user_id = auth.uid() limit 1;
    insert into checkins (child_id, family_id, facility_id, status, checked_at, checked_by, checked_by_name, checked_by_role,
                          method, pickup_name, signature, device, distance_m)
    values (v_child, v_fam, p_facility, p_status::checkin_status, now(), auth.uid(), coalesce(v_name, 'Parent'), 'parent',
            'parent', coalesce(v_name, 'Parent'), nullif(p_signature, ''), left(p_device, 200), round(v_dist::numeric, 1));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.daycare_parent_check(uuid, uuid[], text, double precision, double precision, double precision, text, text) from public, anon;
grant execute on function public.daycare_parent_check(uuid, uuid[], text, double precision, double precision, double precision, text, text) to authenticated;

-- 8. Corrections ---------------------------------------------------------------------------
create or replace function public.daycare_apply_correction(p_id uuid, p_decider text)
returns void language plpgsql security definer set search_path = public as $$
declare c daycare_checkin_corrections;
begin
  select * into c from daycare_checkin_corrections where id = p_id for update;
  if c.kind = 'add' then
    insert into checkins (child_id, family_id, facility_id, status, checked_at, checked_by, checked_by_name, checked_by_role,
                          method, edited, edited_by, edited_by_name, edit_note)
    values (c.child_id, c.family_id, c.facility_id, c.new_status::checkin_status, c.new_time, c.requested_by, c.requested_by_name,
            'staff', 'correction', true, c.requested_by, coalesce(p_decider, c.requested_by_name), c.reason);
  elsif c.kind = 'edit' then
    update checkins set checked_at = coalesce(c.new_time, checked_at),
                        status = coalesce(c.new_status::checkin_status, status),
                        edited = true, edited_by = c.requested_by, edited_by_name = coalesce(p_decider, c.requested_by_name), edit_note = c.reason
     where id = c.checkin_id and facility_id = c.facility_id;
    if not found then raise exception 'That check-in is gone.' using errcode = '22023'; end if;
  elsif c.kind = 'remove' then
    delete from checkins where id = c.checkin_id and facility_id = c.facility_id;
  end if;
  update daycare_checkin_corrections set status = 'applied', decided_by_name = coalesce(p_decider, decided_by_name),
         decided_at = coalesce(decided_at, now()) where id = p_id;
end $$;
revoke all on function public.daycare_apply_correction(uuid, text) from public, anon, authenticated;

-- Ask for (or, for the director/office, make) a correction. Returns 'applied' or 'pending'.
create or replace function public.daycare_request_correction(p_facility uuid, p_kind text, p_checkin uuid, p_child uuid,
  p_status text, p_time timestamptz, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare v_row checkins; v_fam uuid; v_name text; v_id uuid; v_mgr boolean; v_need boolean;
begin
  if not is_facility_staff(p_facility) then raise exception 'Only staff can correct attendance.' using errcode = '42501'; end if;
  if p_kind not in ('add', 'edit', 'remove') then raise exception 'Unknown correction.' using errcode = '22023'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Please give a reason.' using errcode = '22023'; end if;
  if p_time is not null and (p_time > now() + interval '5 minutes' or p_time < now() - interval '400 days') then
    raise exception 'That time doesn''t look right.' using errcode = '22023';
  end if;
  if p_kind = 'add' then
    if p_status not in ('in', 'out') or p_time is null or p_child is null then raise exception 'Choose the child, in or out, and the time.' using errcode = '22023'; end if;
    select c.family_id into v_fam from facility_enrollments e join children c on c.id = e.child_id
     where e.facility_id = p_facility and e.child_id = p_child;
    if v_fam is null then raise exception 'That child isn''t enrolled here.' using errcode = '22023'; end if;
  else
    select * into v_row from checkins where id = p_checkin and facility_id = p_facility;
    if v_row.id is null then raise exception 'That check-in isn''t here.' using errcode = '22023'; end if;
    if p_kind = 'edit' and p_time is null and p_status is null then raise exception 'Nothing to change.' using errcode = '22023'; end if;
    v_fam := v_row.family_id; p_child := v_row.child_id;
    if exists (select 1 from daycare_checkin_corrections where checkin_id = p_checkin and status = 'pending') then
      raise exception 'There''s already a correction waiting for this check-in.' using errcode = '22023';
    end if;
  end if;
  v_name := facility_staff_name(p_facility);
  insert into daycare_checkin_corrections (facility_id, child_id, family_id, checkin_id, kind, new_status, new_time, before_row,
                                           reason, requested_by_name)
  values (p_facility, p_child, v_fam, case when p_kind = 'add' then null else p_checkin end, p_kind, p_status, p_time,
          case when p_kind = 'add' then null else to_jsonb(v_row) - 'signature' end, trim(p_reason), v_name)
  returning id into v_id;
  v_mgr := is_facility_manager(p_facility);
  select coalesce(corrections_need_ok, true) into v_need from daycare_checkin_settings where facility_id = p_facility;
  if v_mgr or not coalesce(v_need, true) then
    perform daycare_apply_correction(v_id, v_name);
    return 'applied';
  end if;
  return 'pending';
end $$;
revoke all on function public.daycare_request_correction(uuid, text, uuid, uuid, text, timestamptz, text) from public, anon;
grant execute on function public.daycare_request_correction(uuid, text, uuid, uuid, text, timestamptz, text) to authenticated;

create or replace function public.daycare_decide_correction(p_id uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare c daycare_checkin_corrections; v_name text;
begin
  select * into c from daycare_checkin_corrections where id = p_id;
  if c.id is null or not is_facility_manager(c.facility_id) then raise exception 'Only the director or office can decide.' using errcode = '42501'; end if;
  if c.status <> 'pending' then raise exception 'This correction was already decided.' using errcode = '22023'; end if;
  v_name := facility_staff_name(c.facility_id);
  update daycare_checkin_corrections set decided_by_name = v_name, decided_at = now(), decision_note = nullif(trim(p_note), '') where id = p_id;
  if p_approve then
    perform daycare_apply_correction(p_id, v_name);
  else
    update daycare_checkin_corrections set status = 'denied' where id = p_id;
  end if;
end $$;
revoke all on function public.daycare_decide_correction(uuid, boolean, text) from public, anon;
grant execute on function public.daycare_decide_correction(uuid, boolean, text) to authenticated;
