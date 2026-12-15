-- Daycare medications (Robert, 2026-12-15: Missouri licensing items).
-- Missouri requires written, dated permission from a parent before staff give any medicine, and a
-- record of every dose. This adds:
--   daycare_med_permissions  one medicine for one child: what, how much, when, from/to dates, and the
--                            parent's signature (signed in the app, or copied from a signed paper form)
--   daycare_med_doses        each time staff gave it (or the child refused / it wasn't given)
-- Flow: a parent fills in and signs the form in the app → status "pending" until a staff member checks
-- the medicine in (original container, labeled with the child's name) → "active" → staff log doses →
-- either side can stop it. Once a form is in use its details can't change: stop it and add a new one.
-- Who: childcare staff (director/office/teacher) and the child's parents. Cooks, housekeepers and
-- other families see none of it. Parents get a bell for each dose; staff get a bell for a new form.

create table public.daycare_med_permissions (
  id                 uuid primary key default gen_random_uuid(),
  facility_id        uuid not null references public.facilities(id) on delete cascade,
  child_id           uuid not null references public.children(id) on delete cascade,
  med_name           text not null check (char_length(btrim(med_name)) between 1 and 120),
  reason             text check (reason is null or char_length(reason) <= 300),
  dose               text not null check (char_length(btrim(dose)) between 1 and 80),     -- "5 mL", "1 puff"
  route              text not null default 'mouth'
                     check (route in ('mouth', 'inhaler', 'nebulizer', 'skin', 'eye', 'ear', 'nose', 'injection', 'other')),
  kind               text not null default 'scheduled' check (kind in ('scheduled', 'as_needed')),
  times              time[] not null default '{}' check (cardinality(times) <= 6),           -- scheduled: when to give it
  as_needed_when     text check (as_needed_when is null or char_length(as_needed_when) <= 300),
  min_hours          numeric(4, 1) check (min_hours is null or min_hours between 0.5 and 72),
  prescription       boolean not null default false,
  prescriber         text check (prescriber is null or char_length(prescriber) <= 120),
  rx_number          text check (rx_number is null or char_length(rx_number) <= 40),
  start_on           date not null,
  end_on             date not null,
  storage            text not null default 'room' check (storage in ('room', 'fridge')),
  instructions       text check (instructions is null or char_length(instructions) <= 1000),
  source             text not null default 'parent' check (source in ('parent', 'paper')),
  parent_signed_name text check (parent_signed_name is null or char_length(btrim(parent_signed_name)) between 2 and 100),
  parent_signed_by   uuid,
  parent_signed_at   timestamptz,
  status             text not null default 'pending' check (status in ('pending', 'active', 'stopped')),
  received_at        timestamptz,
  received_by_name   text,
  stopped_at         timestamptz,
  stopped_by_name    text,
  stop_reason        text check (stop_reason is null or char_length(stop_reason) <= 300),
  created_by         uuid,
  created_by_name    text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint daycare_med_permissions_dates check (end_on >= start_on and end_on <= start_on + 366)
);
create index daycare_med_permissions_fac on public.daycare_med_permissions (facility_id, status, end_on);
create index daycare_med_permissions_child on public.daycare_med_permissions (child_id, created_at desc);

create table public.daycare_med_doses (
  id             uuid primary key default gen_random_uuid(),
  facility_id    uuid not null references public.facilities(id) on delete cascade,
  permission_id  uuid not null references public.daycare_med_permissions(id) on delete cascade,
  child_id       uuid not null references public.children(id) on delete cascade,
  given_at       timestamptz not null default now(),
  outcome        text not null default 'given' check (outcome in ('given', 'refused', 'not_given')),
  amount         text check (amount is null or char_length(amount) <= 80),
  notes          text check (notes is null or char_length(notes) <= 500),
  given_by       uuid,
  given_by_name  text,
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by_name text,
  void_reason    text check (void_reason is null or char_length(void_reason) <= 300)
);
create index daycare_med_doses_perm on public.daycare_med_doses (permission_id, given_at desc);
create index daycare_med_doses_fac on public.daycare_med_doses (facility_id, given_at desc);

-- ── Guards ───────────────────────────────────────────────────────────────────
create or replace function public.daycare_med_user_name()
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(btrim(raw_user_meta_data->>'name'), ''), split_part(email, '@', 1), 'Parent')
    from auth.users where id = auth.uid()
$$;

create or replace function public.daycare_med_permissions_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_staff boolean; v_parent boolean; v_admin boolean; v_details_changed boolean;
begin
  if tg_op = 'UPDATE' then
    if pg_trigger_depth() > 1 then return new; end if;   -- foreign-key clean-up
    new.facility_id := old.facility_id; new.child_id := old.child_id;
  end if;
  v_staff  := coalesce(is_facility_childcare_staff(new.facility_id), false);
  v_parent := coalesce(is_child_parent(new.child_id), false);
  v_admin  := coalesce(is_admin(), false);
  if not (v_staff or v_parent or v_admin) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  -- Tidy the "when" fields for the kind of schedule
  if new.kind = 'scheduled' then
    if cardinality(new.times) = 0 then raise exception 'Add at least one time to give it.' using errcode = '22023'; end if;
    select coalesce(array_agg(distinct x order by x), '{}') into new.times from unnest(new.times) x;
    new.as_needed_when := null; new.min_hours := null;
  else
    if coalesce(btrim(new.as_needed_when), '') = '' then
      raise exception 'Say when to give it (for example: a temperature over 101°F).' using errcode = '22023';
    end if;
    new.times := '{}';
  end if;
  if not new.prescription then new.prescriber := null; new.rx_number := null; end if;

  if tg_op = 'INSERT' then
    if not facility_has_child(new.facility_id, new.child_id) then
      raise exception 'That child isn''t enrolled at this daycare.' using errcode = '42501';
    end if;
    if new.end_on < daycare_today() then raise exception 'The end date has already passed.' using errcode = '22023'; end if;
    if coalesce(btrim(new.parent_signed_name), '') = '' then
      raise exception 'The parent''s name is needed as the signature.' using errcode = '22023';
    end if;
    new.parent_signed_name := btrim(new.parent_signed_name);
    new.created_by := auth.uid(); new.created_at := now();
    new.stopped_at := null; new.stopped_by_name := null; new.stop_reason := null;
    if v_parent and not v_staff then
      -- A parent signs it right here
      new.source := 'parent';
      new.parent_signed_by := auth.uid(); new.parent_signed_at := now();
      new.created_by_name := new.parent_signed_name;
      new.status := 'pending'; new.received_at := null; new.received_by_name := null;
    else
      -- Staff copying a form the parent signed on paper
      new.source := 'paper';
      new.parent_signed_by := null; new.parent_signed_at := null;
      new.created_by_name := coalesce(facility_staff_name(new.facility_id), 'Staff');
      if new.received_at is not null or new.status = 'active' then
        new.status := 'active'; new.received_at := now(); new.received_by_name := new.created_by_name;
      else
        new.status := 'pending'; new.received_at := null; new.received_by_name := null;
      end if;
    end if;
  else
    v_details_changed := (new.med_name, new.reason, new.dose, new.route, new.kind, new.times, new.as_needed_when, new.min_hours,
                          new.prescription, new.prescriber, new.rx_number, new.start_on, new.end_on, new.storage, new.instructions,
                          new.parent_signed_name)
                is distinct from (old.med_name, old.reason, old.dose, old.route, old.kind, old.times, old.as_needed_when, old.min_hours,
                          old.prescription, old.prescriber, old.rx_number, old.start_on, old.end_on, old.storage, old.instructions,
                          old.parent_signed_name);
    if v_details_changed then
      if old.status <> 'pending' then
        raise exception 'This form is in use and can''t be changed. Stop it and add a new one.' using errcode = '22023';
      end if;
      if old.source = 'parent' and not (v_parent or v_admin) then
        raise exception 'Only the family can change a form they signed.' using errcode = '42501';
      end if;
      if old.source = 'paper' and not (v_staff or v_admin) then
        raise exception 'Only daycare staff can change this form.' using errcode = '42501';
      end if;
      if old.source = 'parent' then            -- the parent re-signs their changed form
        new.parent_signed_by := auth.uid(); new.parent_signed_at := now();
        if coalesce(btrim(new.parent_signed_name), '') = '' then new.parent_signed_name := old.parent_signed_name; end if;
      end if;
    end if;
    new.source := old.source; new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
    if not (v_details_changed and old.source = 'parent') then
      new.parent_signed_by := old.parent_signed_by; new.parent_signed_at := old.parent_signed_at;
    end if;

    if new.status is distinct from old.status then
      if old.status = 'pending' and new.status = 'active' then
        if not (v_staff or v_admin) then
          raise exception 'Daycare staff check the medicine in when it arrives.' using errcode = '42501';
        end if;
        new.received_at := now(); new.received_by_name := coalesce(facility_staff_name(new.facility_id), 'Staff');
        new.stopped_at := null; new.stopped_by_name := null; new.stop_reason := null;
      elsif new.status = 'stopped' and old.status in ('pending', 'active') then
        new.received_at := old.received_at; new.received_by_name := old.received_by_name;
        new.stopped_at := now();
        new.stopped_by_name := case when v_staff then coalesce(facility_staff_name(new.facility_id), 'Staff')
                                    else coalesce(daycare_med_user_name(), 'Parent') end;
        new.stop_reason := nullif(btrim(coalesce(new.stop_reason, '')), '');
      else
        raise exception 'That change isn''t allowed.' using errcode = '22023';
      end if;
    else
      new.received_at := old.received_at; new.received_by_name := old.received_by_name;
      new.stopped_at := old.stopped_at; new.stopped_by_name := old.stopped_by_name; new.stop_reason := old.stop_reason;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger trg_daycare_med_permissions_guard before insert or update on public.daycare_med_permissions
  for each row execute function public.daycare_med_permissions_guard();

create or replace function public.daycare_med_doses_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p daycare_med_permissions; v_day date; v_last timestamptz; v_reason text;
begin
  if tg_op = 'INSERT' then
    select * into p from daycare_med_permissions where id = new.permission_id;
    if p.id is null or not (coalesce(is_facility_childcare_staff(p.facility_id), false) or coalesce(is_admin(), false)) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    if p.status = 'pending' then raise exception 'Check the medicine in before giving it.' using errcode = '22023'; end if;
    if p.status = 'stopped' then raise exception 'This medicine was stopped.' using errcode = '22023'; end if;
    new.facility_id := p.facility_id; new.child_id := p.child_id;
    new.given_at := coalesce(new.given_at, now());
    if new.given_at > now() + interval '5 minutes' then raise exception 'That time is in the future.' using errcode = '22023'; end if;
    if new.given_at < now() - interval '24 hours' and not coalesce(is_facility_manager(p.facility_id), false) then
      raise exception 'Doses older than a day can only be added by the director or office.' using errcode = '42501';
    end if;
    v_day := (new.given_at at time zone 'America/Chicago')::date;
    if v_day < p.start_on or v_day > p.end_on then
      raise exception 'The family''s permission covers % to %.', to_char(p.start_on, 'Mon DD'), to_char(p.end_on, 'Mon DD') using errcode = '22023';
    end if;
    if new.outcome = 'given' and p.min_hours is not null then
      select max(d.given_at) into v_last from daycare_med_doses d
       where d.permission_id = p.id and d.outcome = 'given' and d.voided_at is null
         and d.given_at > new.given_at - make_interval(mins => (p.min_hours * 60)::int)
         and d.given_at < new.given_at + make_interval(mins => (p.min_hours * 60)::int);
      if v_last is not null then
        raise exception 'Too soon: it was given at %, and the form says at least % hours apart.',
          to_char(v_last at time zone 'America/Chicago', 'FMHH12:MI AM'), rtrim(rtrim(p.min_hours::text, '0'), '.') using errcode = '22023';
      end if;
    end if;
    new.amount := coalesce(nullif(btrim(coalesce(new.amount, '')), ''), p.dose);
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
    new.given_by := auth.uid(); new.given_by_name := coalesce(facility_staff_name(p.facility_id), 'Staff');
    new.created_at := now(); new.voided_at := null; new.voided_by_name := null; new.void_reason := null;
    return new;
  end if;

  -- UPDATE: a dose is never edited, only removed (kept on record with the reason)
  if pg_trigger_depth() > 1 then return new; end if;
  if old.voided_at is not null then raise exception 'This dose was already removed.' using errcode = '22023'; end if;
  if new.voided_at is null then raise exception 'A logged dose can''t be changed. Remove it and log it again.' using errcode = '22023'; end if;
  if not (coalesce(is_facility_manager(old.facility_id), false) or coalesce(is_admin(), false)
          or (old.given_by = auth.uid() and old.created_at > now() - interval '30 minutes')) then
    raise exception 'Only the person who logged it (within 30 minutes) or the director or office can remove a dose.' using errcode = '42501';
  end if;
  v_reason := nullif(btrim(coalesce(new.void_reason, '')), '');
  if v_reason is null then raise exception 'Say why the dose is being removed.' using errcode = '22023'; end if;
  new := old;
  new.voided_at := now(); new.void_reason := v_reason;
  new.voided_by_name := coalesce(facility_staff_name(old.facility_id), 'Staff');
  return new;
end $$;
create trigger trg_daycare_med_doses_guard before insert or update on public.daycare_med_doses
  for each row execute function public.daycare_med_doses_guard();

-- ── Bells ────────────────────────────────────────────────────────────────────
-- Parents: each dose (in their own language). Staff: a new form from a family, or a family stopping one.
create or replace function public.daycare_med_child_name(p_child uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce(nullif(btrim(preferred_name), ''), name) from children where id = p_child
$$;

create or replace function public.daycare_med_doses_notify()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_child text := daycare_med_child_name(new.child_id); v_med text; v_time text; u record; v_es boolean;
begin
  select med_name into v_med from daycare_med_permissions where id = new.permission_id;
  v_time := to_char(new.given_at at time zone 'America/Chicago', 'FMHH12:MI AM');
  for u in select distinct m.user_id, coalesce(au.raw_user_meta_data->>'lang', 'en') as lang
             from children c
             join members m on m.family_id = c.family_id and m.status = 'active' and m.role in ('admin', 'member') and m.user_id is not null
             join auth.users au on au.id = m.user_id
            where c.id = new.child_id loop
    v_es := u.lang = 'es';
    insert into notifications (user_id, type, title, body, data) values (
      u.user_id, 'daycare_medication',
      case new.outcome
        when 'given'   then case when v_es then format('💊 %s recibió %s', v_child, v_med) else format('💊 %s was given %s', v_child, v_med) end
        when 'refused' then case when v_es then format('💊 %s no quiso tomar %s', v_child, v_med) else format('💊 %s refused %s', v_child, v_med) end
        else                case when v_es then format('💊 %s no recibió %s', v_child, v_med) else format('💊 %s was not given %s', v_child, v_med) end
      end,
      case when v_es then format('%s · %s · %s', new.amount, v_time, new.given_by_name)
           else format('%s at %s by %s', new.amount, v_time, new.given_by_name) end || coalesce(' · ' || new.notes, ''),
      jsonb_build_object('facility_id', new.facility_id, 'child_id', new.child_id, 'permission_id', new.permission_id));
  end loop;
  return null;
end $$;
create trigger trg_daycare_med_doses_notify after insert on public.daycare_med_doses
  for each row execute function public.daycare_med_doses_notify();

create or replace function public.daycare_med_permissions_notify()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_child text := daycare_med_child_name(new.child_id); v_room uuid; v_title text; v_body text; u record;
begin
  if tg_op = 'INSERT' and new.source = 'parent' then
    v_title := format('💊 New medication form: %s', v_child);
    v_body  := format('%s, %s. Check it in when the medicine arrives.', new.med_name, new.dose);
  elsif tg_op = 'UPDATE' and new.status = 'stopped' and old.status <> 'stopped' and new.source = 'parent'
        and not coalesce(is_facility_childcare_staff(new.facility_id), false) then
    v_title := format('💊 %s stopped: %s', new.med_name, v_child);
    v_body  := format('%s stopped this medication.', new.stopped_by_name) || coalesce(' ' || new.stop_reason, '');
  else
    return null;
  end if;
  select classroom_id into v_room from facility_enrollments where facility_id = new.facility_id and child_id = new.child_id and status = 'active' limit 1;
  for u in select distinct fs.user_id from facility_staff fs
            where fs.facility_id = new.facility_id and fs.status = 'active' and fs.user_id is not null
              and (fs.role in ('director', 'office') or (fs.role = 'teacher' and v_room is not null and fs.classroom_id = v_room)) loop
    insert into notifications (user_id, type, title, body, data)
    values (u.user_id, 'daycare_med_form', v_title, v_body,
            jsonb_build_object('facility_id', new.facility_id, 'child_id', new.child_id, 'permission_id', new.id));
  end loop;
  return null;
end $$;
create trigger trg_daycare_med_permissions_notify after insert or update on public.daycare_med_permissions
  for each row execute function public.daycare_med_permissions_notify();

-- ── Row security ─────────────────────────────────────────────────────────────
alter table public.daycare_med_permissions enable row level security;
alter table public.daycare_med_doses       enable row level security;

create policy "med_permissions: staff and parents read" on public.daycare_med_permissions for select
  using (is_facility_childcare_staff(facility_id) or is_child_parent(child_id) or is_admin());
create policy "med_permissions: staff and parents add" on public.daycare_med_permissions for insert
  with check ((is_facility_childcare_staff(facility_id) or is_child_parent(child_id)) and facility_has_child(facility_id, child_id));
create policy "med_permissions: staff and parents change" on public.daycare_med_permissions for update
  using (is_facility_childcare_staff(facility_id) or is_child_parent(child_id) or is_admin())
  with check (is_facility_childcare_staff(facility_id) or is_child_parent(child_id) or is_admin());
create policy "med_permissions: remove an unused pending form" on public.daycare_med_permissions for delete
  using (status = 'pending' and created_by = auth.uid()
         and not exists (select 1 from daycare_med_doses d where d.permission_id = daycare_med_permissions.id));

create policy "med_doses: staff and parents read" on public.daycare_med_doses for select
  using (is_facility_childcare_staff(facility_id) or is_child_parent(child_id) or is_admin());
create policy "med_doses: staff add" on public.daycare_med_doses for insert
  with check (is_facility_childcare_staff(facility_id) or is_admin());
create policy "med_doses: staff remove (kept on record)" on public.daycare_med_doses for update
  using (is_facility_childcare_staff(facility_id) or is_admin())
  with check (is_facility_childcare_staff(facility_id) or is_admin());

revoke all on public.daycare_med_permissions, public.daycare_med_doses from anon;
grant select, insert, update, delete on public.daycare_med_permissions to authenticated;
grant select, insert, update on public.daycare_med_doses to authenticated;
revoke execute on function public.daycare_med_user_name(), public.daycare_med_child_name(uuid) from anon, public;
grant execute on function public.daycare_med_user_name(), public.daycare_med_child_name(uuid) to authenticated;
