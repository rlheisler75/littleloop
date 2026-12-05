-- Daycare compliance center (Robert, 2026-12-02: "yes build it").
-- Staff files (Missouri 5 CSR 25-500.102/.122/.052 defaults, editable per daycare), training hours,
-- building/license items with history, and one status function the app and the Monday email share.
--   facility_compliance_settings  license anniversary, licensed capacity, infants?, training hours/yr, weekly email
--   staff_req_types               what each staff member needs and when (seeded with Missouri defaults)
--   staff_records                 a staff member's record for a requirement (dates, private file, orientation checklist)
--   staff_training                training hours (date, title, hours, approval code, trainer)
--   facility_compliance_items     building/license items (Annual Declaration, fire inspection...)
--   facility_compliance_logs      each time one was done (history kept for inspectors)
-- Who: director/office see and edit everything; each staff member sees and adds their own records
-- and training (a manager verifies them); nobody else. Files live in the private bucket compliance-files.

alter table public.facility_staff add column if not exists hire_date date;

-- ── Settings ──────────────────────────────────────────────────────────────────
create table public.facility_compliance_settings (
  facility_id          uuid primary key references public.facilities(id) on delete cascade,
  license_anniversary  date,
  licensed_capacity    integer check (licensed_capacity is null or licensed_capacity between 1 and 1000),
  infants              boolean not null default true,
  training_hours       numeric(4, 1) not null default 12 check (training_hours between 0 and 100),
  weekly_email         boolean not null default true,
  last_email_on        date,
  updated_at           timestamptz not null default now()
);

-- ── Staff requirements ────────────────────────────────────────────────────────
create table public.staff_req_types (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  key             text check (key is null or key ~ '^[a-z_]{2,30}$'),
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  help            text check (help is null or char_length(help) <= 300),
  kind            text not null default 'record' check (kind in ('record', 'checklist')),
  due_rule        text not null default 'before_start'
                  check (due_rule in ('before_start', 'days_after_hire', 'yearly_anniversary', 'none')),
  due_days        smallint check (due_days is null or due_days between 0 and 365),
  renew_months    smallint check (renew_months is null or renew_months between 1 and 120),
  only_if_infants boolean not null default false,
  confidential    boolean not null default false,
  active          boolean not null default true,
  sort            integer not null default 0,
  created_at      timestamptz not null default now()
);
create unique index staff_req_types_key on public.staff_req_types (facility_id, key) where key is not null;

create table public.staff_records (
  id                uuid primary key default gen_random_uuid(),
  facility_id       uuid not null references public.facilities(id) on delete cascade,
  staff_id          uuid not null references public.facility_staff(id) on delete cascade,
  type_id           uuid not null references public.staff_req_types(id) on delete cascade,
  completed_on      date,
  expires_on        date,
  checklist         text[] not null default '{}',
  file_path         text,
  file_name         text check (file_name is null or char_length(file_name) <= 200),
  notes             text check (notes is null or char_length(notes) <= 500),
  staff_signed_at   timestamptz,
  staff_signed_name text,
  verified_at       timestamptz,
  verified_by       uuid,
  verified_by_name  text,
  created_by        uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint staff_records_file_ck check (file_path is null or file_path like facility_id::text || '/' || staff_id::text || '/%')
);
create index staff_records_staff on public.staff_records (staff_id, type_id, completed_on desc);

create table public.staff_training (
  id               uuid primary key default gen_random_uuid(),
  facility_id      uuid not null references public.facilities(id) on delete cascade,
  staff_id         uuid not null references public.facility_staff(id) on delete cascade,
  taken_on         date not null,
  title            text not null check (char_length(btrim(title)) between 1 and 150),
  hours            numeric(4, 1) not null check (hours > 0 and hours <= 40),
  approval_code    text check (approval_code is null or char_length(approval_code) <= 40),
  trainer          text check (trainer is null or char_length(trainer) <= 100),
  file_path        text,
  file_name        text check (file_name is null or char_length(file_name) <= 200),
  verified_at      timestamptz,
  verified_by      uuid,
  verified_by_name text,
  created_by       uuid,
  created_at       timestamptz not null default now(),
  constraint staff_training_file_ck check (file_path is null or file_path like facility_id::text || '/' || staff_id::text || '/%')
);
create index staff_training_staff on public.staff_training (staff_id, taken_on desc);

-- ── Building and license ──────────────────────────────────────────────────────
create table public.facility_compliance_items (
  id           uuid primary key default gen_random_uuid(),
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  key          text check (key is null or key ~ '^[a-z_]{2,30}$'),
  name         text not null check (char_length(btrim(name)) between 1 and 80),
  help         text check (help is null or char_length(help) <= 300),
  renew_months smallint not null default 12 check (renew_months between 1 and 120),
  active       boolean not null default true,
  sort         integer not null default 0,
  created_at   timestamptz not null default now()
);
create unique index facility_compliance_items_key on public.facility_compliance_items (facility_id, key) where key is not null;

create table public.facility_compliance_logs (
  id          uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete cascade,
  item_id     uuid not null references public.facility_compliance_items(id) on delete cascade,
  done_on     date not null,
  notes       text check (notes is null or char_length(notes) <= 500),
  file_path   text,
  file_name   text check (file_name is null or char_length(file_name) <= 200),
  logged_by   uuid,
  logged_by_name text,
  created_at  timestamptz not null default now(),
  constraint facility_compliance_logs_file_ck check (file_path is null or file_path like facility_id::text || '/facility/%')
);
create index facility_compliance_logs_item on public.facility_compliance_logs (item_id, done_on desc);

-- ── Guards: the right daycare, and only managers verify ───────────────────────
-- Is the signed-in user this staff row?
create or replace function public.is_own_staff_row(p_staff_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from facility_staff where id = p_staff_id and user_id = auth.uid() and status = 'active')
$$;

create or replace function public.staff_records_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_fac uuid; v_tfac uuid; v_mgr boolean;
begin
  select facility_id into v_fac from facility_staff where id = new.staff_id;
  select facility_id into v_tfac from staff_req_types where id = new.type_id;
  if v_fac is null or v_tfac is distinct from v_fac then raise exception 'That requirement belongs to another daycare.' using errcode = '22023'; end if;
  new.facility_id := v_fac;
  new.updated_at := now();
  v_mgr := coalesce(is_facility_manager(v_fac), false) or coalesce(is_admin(), false);
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.staff_signed_at := null; new.staff_signed_name := null;
    if v_mgr and new.verified_at is not null then   -- entered by the director/office: verified as they enter it
      new.verified_at := now(); new.verified_by := auth.uid(); new.verified_by_name := coalesce(facility_staff_name(v_fac), 'Director');
    else new.verified_at := null; new.verified_by := null; new.verified_by_name := null; end if;
  else
    if not v_mgr and old.verified_at is not null then
      raise exception 'A verified record can only be changed by the director or office.' using errcode = '42501';
    end if;
    new.created_by := old.created_by;
    -- signature: only the staff member themself, and it stamps itself
    if new.staff_signed_at is distinct from old.staff_signed_at then
      if not is_own_staff_row(new.staff_id) then raise exception 'Only that staff member can sign.' using errcode = '42501'; end if;
      if new.staff_signed_at is not null then
        new.staff_signed_at := now();
        new.staff_signed_name := coalesce(facility_staff_name(v_fac), 'Staff');
      else new.staff_signed_name := null; end if;
    else
      new.staff_signed_name := old.staff_signed_name;
    end if;
    -- verification: managers only; stamped here
    if new.verified_at is distinct from old.verified_at then
      if not v_mgr then raise exception 'Only the director or office can verify.' using errcode = '42501'; end if;
      if new.verified_at is not null then
        new.verified_at := now(); new.verified_by := auth.uid(); new.verified_by_name := coalesce(facility_staff_name(v_fac), 'Director');
      else new.verified_by := null; new.verified_by_name := null; end if;
    else
      new.verified_by := old.verified_by; new.verified_by_name := old.verified_by_name;
    end if;
  end if;
  return new;
end $$;
create trigger staff_records_guard before insert or update on public.staff_records
  for each row execute function public.staff_records_guard();

create or replace function public.staff_training_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_fac uuid; v_mgr boolean;
begin
  select facility_id into v_fac from facility_staff where id = new.staff_id;
  if v_fac is null then raise exception 'Unknown staff member.' using errcode = '22023'; end if;
  new.facility_id := v_fac;
  v_mgr := coalesce(is_facility_manager(v_fac), false) or coalesce(is_admin(), false);
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    if v_mgr and new.verified_at is not null then   -- entered by a manager: verified as they enter it
      new.verified_at := now(); new.verified_by := auth.uid(); new.verified_by_name := coalesce(facility_staff_name(v_fac), 'Director');
    else new.verified_at := null; new.verified_by := null; new.verified_by_name := null; end if;
  else
    if not v_mgr and old.verified_at is not null then
      raise exception 'Verified training can only be changed by the director or office.' using errcode = '42501';
    end if;
    new.created_by := old.created_by;
    if new.verified_at is distinct from old.verified_at then
      if not v_mgr then raise exception 'Only the director or office can verify.' using errcode = '42501'; end if;
      if new.verified_at is not null then
        new.verified_at := now(); new.verified_by := auth.uid(); new.verified_by_name := coalesce(facility_staff_name(v_fac), 'Director');
      else new.verified_by := null; new.verified_by_name := null; end if;
    else new.verified_by := old.verified_by; new.verified_by_name := old.verified_by_name; end if;
  end if;
  return new;
end $$;
create trigger staff_training_guard before insert or update on public.staff_training
  for each row execute function public.staff_training_guard();

create or replace function public.facility_compliance_logs_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_fac uuid;
begin
  select facility_id into v_fac from facility_compliance_items where id = new.item_id;
  if v_fac is null then raise exception 'Unknown item.' using errcode = '22023'; end if;
  new.facility_id := v_fac;
  new.logged_by := auth.uid();
  new.logged_by_name := coalesce(facility_staff_name(v_fac), 'Staff');
  return new;
end $$;
create trigger facility_compliance_logs_stamp before insert on public.facility_compliance_logs
  for each row execute function public.facility_compliance_logs_stamp();

-- ── Row security ──────────────────────────────────────────────────────────────
alter table public.facility_compliance_settings enable row level security;
alter table public.staff_req_types             enable row level security;
alter table public.staff_records               enable row level security;
alter table public.staff_training              enable row level security;
alter table public.facility_compliance_items   enable row level security;
alter table public.facility_compliance_logs    enable row level security;

create policy "compliance_settings: staff read" on public.facility_compliance_settings for select
  using (is_facility_member(facility_id) or is_admin());
create policy "compliance_settings: managers write" on public.facility_compliance_settings for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());

create policy "staff_req_types: staff read" on public.staff_req_types for select
  using (is_facility_member(facility_id) or is_admin());
create policy "staff_req_types: managers write" on public.staff_req_types for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());

create policy "staff_records: managers and self read" on public.staff_records for select
  using (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_records: managers and self add" on public.staff_records for insert
  with check (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_records: managers and self change" on public.staff_records for update
  using (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin())
  with check (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_records: managers or self unverified delete" on public.staff_records for delete
  using (is_facility_manager(facility_id) or is_admin() or (is_own_staff_row(staff_id) and verified_at is null));

create policy "staff_training: managers and self read" on public.staff_training for select
  using (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_training: managers and self add" on public.staff_training for insert
  with check (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_training: managers and self change" on public.staff_training for update
  using (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin())
  with check (is_facility_manager(facility_id) or is_own_staff_row(staff_id) or is_admin());
create policy "staff_training: managers or self unverified delete" on public.staff_training for delete
  using (is_facility_manager(facility_id) or is_admin() or (is_own_staff_row(staff_id) and verified_at is null));

create policy "compliance_items: managers" on public.facility_compliance_items for all
  using (is_facility_manager(facility_id) or is_admin()) with check (is_facility_manager(facility_id) or is_admin());
create policy "compliance_logs: managers read" on public.facility_compliance_logs for select
  using (is_facility_manager(facility_id) or is_admin());
create policy "compliance_logs: managers add" on public.facility_compliance_logs for insert
  with check (is_facility_manager(facility_id) or is_admin());
create policy "compliance_logs: managers delete" on public.facility_compliance_logs for delete
  using (is_facility_manager(facility_id) or is_admin());

revoke all on public.facility_compliance_settings, public.staff_req_types, public.staff_records, public.staff_training,
              public.facility_compliance_items, public.facility_compliance_logs from anon;
grant select, insert, update, delete on public.facility_compliance_settings, public.staff_req_types, public.staff_records,
      public.staff_training, public.facility_compliance_items to authenticated;
grant select, insert, delete on public.facility_compliance_logs to authenticated;

-- ── Private files ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compliance-files', 'compliance-files', false, 15728640,
        array['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

-- <facility>/<staff id>/<file>: managers and that staff member; <facility>/facility/<file>: managers only
create or replace function public.compliance_storage_ok(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_fac text := split_part(p_name, '/', 1); v_who text := split_part(p_name, '/', 2);
        v_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_fac !~ v_re or split_part(p_name, '/', 3) = '' or split_part(p_name, '/', 4) <> '' or p_name like '%..%' then return false; end if;
  if coalesce(is_facility_manager(v_fac::uuid), false) or coalesce(is_admin(), false) then
    return v_who = 'facility' or (v_who ~ v_re and exists (select 1 from facility_staff where id = v_who::uuid and facility_id = v_fac::uuid));
  end if;
  return v_who ~ v_re and exists (select 1 from facility_staff where id = v_who::uuid and facility_id = v_fac::uuid and user_id = auth.uid() and status = 'active');
end $$;
revoke all on function public.compliance_storage_ok(text) from anon, public;
grant execute on function public.compliance_storage_ok(text) to authenticated;

create policy "compliance-files: read" on storage.objects for select
  using (bucket_id = 'compliance-files' and compliance_storage_ok(name));
create policy "compliance-files: upload" on storage.objects for insert
  with check (bucket_id = 'compliance-files' and compliance_storage_ok(name));
create policy "compliance-files: delete" on storage.objects for delete
  using (bucket_id = 'compliance-files' and compliance_storage_ok(name));

-- ── Status: one list of what's due, used by the app and the Monday email ──────
-- status: overdue | expired | missing | due (within 60 days) | verify (added by staff, not yet checked)
--         | setup (needs a setting) | progress (training on track) | optional (not required for everyone) | ok
create or replace function public.daycare_compliance_items(p_facility uuid)
returns table (scope text, subject_id uuid, subject_name text, item_key text, item_name text,
               status text, due_on date, detail text, sort_key integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_today date := daycare_today();
  s facility_compliance_settings;
  v_next date; v_prev date; v_win date;
  st record; t record; r record; it record; ch record; dt record; d record;
  v_done boolean; v_exp date; v_due date; v_last date; v_hours numeric; v_need numeric; v_cert int; v_req int;
begin
  select * into s from facility_compliance_settings where facility_id = p_facility;
  if s.license_anniversary is not null then
    v_next := s.license_anniversary;
    while v_next < v_today loop v_next := (v_next + interval '1 year')::date; end loop;
    v_prev := (v_next - interval '1 year')::date;
  end if;

  -- Staff
  for st in select fs.id, coalesce(nullif(btrim(fs.name), ''), split_part(fs.email, '@', 1)) as nm,
                   coalesce(fs.hire_date, fs.created_at::date) as hired
              from facility_staff fs where fs.facility_id = p_facility and fs.status in ('active', 'invited') order by 2 loop
    for t in select * from staff_req_types rt where rt.facility_id = p_facility and rt.active
               and (not rt.only_if_infants or coalesce(s.infants, true)) order by rt.sort, rt.created_at loop
      select * into r from staff_records sr where sr.staff_id = st.id and sr.type_id = t.id
        order by sr.completed_on desc nulls last, sr.created_at desc limit 1;
      scope := 'staff'; subject_id := st.id; subject_name := st.nm; item_key := coalesce(t.key, t.id::text); item_name := t.name;
      due_on := null; detail := null; sort_key := t.sort;
      if t.kind = 'checklist' then
        v_done := r.id is not null and r.staff_signed_at is not null and r.verified_at is not null;
      else
        v_done := r.id is not null and r.completed_on is not null;
      end if;
      v_exp := case when r.id is null then null
                    else coalesce(r.expires_on, case when t.renew_months is not null and r.completed_on is not null
                                                     then (r.completed_on + make_interval(months => t.renew_months))::date end) end;

      if t.due_rule = 'yearly_anniversary' then
        if v_next is null then
          status := 'setup'; detail := 'Add the license anniversary date in Settings';
        else
          v_win := v_next - 30;
          if exists (select 1 from staff_records x where x.staff_id = st.id and x.type_id = t.id and x.completed_on between v_win and v_next) then
            status := 'ok'; due_on := v_next; detail := 'Done for this year''s license anniversary';
          elsif st.hired < v_prev - 30 and v_today < v_win
                and not exists (select 1 from staff_records x where x.staff_id = st.id and x.type_id = t.id and x.completed_on between v_prev - 30 and v_prev) then
            status := 'overdue'; due_on := v_prev; detail := 'Missed in the 30 days before the last license anniversary';
          elsif v_today >= v_win then
            status := 'due'; due_on := v_next; detail := format('Do it by %s (window opened %s)', to_char(v_next, 'Mon DD'), to_char(v_win, 'Mon DD'));
          elsif v_today >= v_next - 60 then
            status := 'due'; due_on := v_next; detail := format('Do it between %s and %s', to_char(v_win, 'Mon DD'), to_char(v_next, 'Mon DD'));
          else
            status := 'ok'; due_on := v_next; detail := format('Next one between %s and %s', to_char(v_win, 'Mon DD'), to_char(v_next, 'Mon DD'));
          end if;
        end if;
      elsif not v_done then
        if t.due_rule = 'none' then
          status := 'optional';
        else
          v_due := case t.due_rule when 'before_start' then st.hired else st.hired + coalesce(t.due_days, 0) end;
          due_on := v_due;
          if t.due_rule = 'before_start' then
            status := case when v_today >= v_due then 'missing' else 'due' end;
            detail := 'Needed before working with children';
          else
            status := case when v_today > v_due then 'overdue' else 'due' end;
            detail := format('Due within %s days of hire', coalesce(t.due_days, 0));
          end if;
          if t.kind = 'checklist' and r.id is not null then
            detail := case when r.staff_signed_at is null then 'Waiting for the staff member to sign'
                           else 'Waiting for the director or office to sign off' end;
          end if;
        end if;
      elsif v_exp is not null and v_exp < v_today then
        status := 'expired'; due_on := v_exp; detail := 'Expired';
      elsif v_exp is not null and v_exp <= v_today + 60 then
        status := 'due'; due_on := v_exp; detail := 'Expires soon';
      elsif t.kind <> 'checklist' and r.verified_at is null then
        status := 'verify'; due_on := v_exp; detail := 'Added by the staff member; check and verify';
      else
        status := 'ok'; due_on := v_exp;
      end if;
      return next;
    end loop;

    -- Training hours this calendar year (later hires: a pro-rated share per month employed)
    v_hours := coalesce((select sum(tr.hours) from staff_training tr where tr.staff_id = st.id
                           and tr.taken_on >= date_trunc('year', v_today)::date and tr.taken_on <= v_today), 0);
    v_need := case when st.hired <= date_trunc('year', v_today)::date then coalesce(s.training_hours, 12)
                   else round(coalesce(s.training_hours, 12) * (13 - extract(month from st.hired)) / 12.0, 1) end;
    scope := 'staff'; subject_id := st.id; subject_name := st.nm; item_key := 'training_hours'; item_name := 'Training hours';
    due_on := (date_trunc('year', v_today) + interval '1 year - 1 day')::date; sort_key := 900;
    detail := format('%s of %s hours this year', trim(to_char(v_hours, 'FM990.0')), trim(to_char(v_need, 'FM990.0')));
    status := case when v_hours >= v_need then 'ok' when v_today >= due_on - 60 then 'due' else 'progress' end;
    return next;
  end loop;

  -- CPR / first aid coverage: one certified per 20 licensed children
  if exists (select 1 from staff_req_types where facility_id = p_facility and key = 'cpr' and active) then
    v_cert := (select count(distinct sr.staff_id) from staff_records sr
                 join staff_req_types rt on rt.id = sr.type_id and rt.key = 'cpr'
                 join facility_staff fs on fs.id = sr.staff_id and fs.status = 'active'
                where sr.facility_id = p_facility and sr.completed_on is not null
                  and coalesce(sr.expires_on, (sr.completed_on + make_interval(months => coalesce(rt.renew_months, 24)))::date) >= v_today);
    scope := 'facility'; subject_id := null; subject_name := 'Staffing'; item_key := 'cpr_coverage';
    item_name := 'CPR and first aid coverage'; due_on := null; sort_key := 5;
    if s.licensed_capacity is null then
      status := 'setup'; detail := format('%s certified now. Add your licensed capacity in Settings to check the 1-per-20 rule.', v_cert);
    else
      v_req := ceil(s.licensed_capacity / 20.0);
      status := case when v_cert >= v_req then 'ok' else 'overdue' end;
      detail := format('%s certified, %s needed for %s licensed children', v_cert, v_req, s.licensed_capacity);
    end if;
    return next;
  end if;

  -- Building and license
  for it in select * from facility_compliance_items ci where ci.facility_id = p_facility and ci.active order by ci.sort, ci.created_at loop
    select max(l.done_on) into v_last from facility_compliance_logs l where l.item_id = it.id;
    scope := 'facility'; subject_id := it.id; subject_name := 'Building and license'; item_key := coalesce(it.key, it.id::text);
    item_name := it.name; detail := null; due_on := null; sort_key := 10 + it.sort;
    if it.key = 'annual_declaration' then
      if v_next is null then
        status := 'setup'; detail := 'Add the license anniversary date in Settings';
      else
        v_due := v_next - 30; due_on := v_due;
        if v_last is not null and v_last >= v_due - 90 then status := 'ok'; detail := format('Sent %s', to_char(v_last, 'Mon DD, YYYY'));
        elsif v_today > v_due then status := 'overdue'; detail := 'Due 30 days before the license anniversary';
        elsif v_today >= v_due - 60 then status := 'due'; detail := 'Due 30 days before the license anniversary';
        else status := 'ok'; detail := 'Due 30 days before the license anniversary'; end if;
      end if;
    elsif v_last is null then
      status := 'missing'; detail := 'No record yet';
    else
      v_due := (v_last + make_interval(months => it.renew_months))::date; due_on := v_due;
      status := case when v_due < v_today then 'overdue' when v_due <= v_today + 60 then 'due' else 'ok' end;
      detail := format('Last done %s', to_char(v_last, 'Mon DD, YYYY'));
    end if;
    return next;
  end loop;

  -- Children: required documents (Missouri: medical exam on file within 30 days of admission)
  for ch in select c.id, coalesce(nullif(btrim(c.preferred_name), ''), c.name) as nm, c.allergies,
                   coalesce(e.start_date, e.created_at::date) as started
              from facility_enrollments e join children c on c.id = e.child_id
             where e.facility_id = p_facility and e.status = 'active' order by 2 loop
    for dt in select * from facility_doc_types x where x.facility_id = p_facility and x.active and x.required
                and (not x.only_with_allergies or coalesce(array_length(ch.allergies, 1), 0) > 0) order by x.sort loop
      select * into d from child_documents cd where cd.child_id = ch.id and cd.doc_type_id = dt.id
        order by coalesce(cd.effective_date, cd.created_at::date) desc limit 1;
      scope := 'child'; subject_id := ch.id; subject_name := ch.nm; item_key := dt.id::text; item_name := dt.name;
      detail := null; due_on := null; sort_key := 500 + dt.sort;
      if d.id is null then
        due_on := ch.started + 30;
        status := case when v_today > due_on then 'overdue' else 'due' end; detail := 'Not on file (due 30 days after starting)';
      else
        v_exp := coalesce(d.expires_on, case when dt.renew_months is not null and d.effective_date is not null
                                             then (d.effective_date + make_interval(months => dt.renew_months))::date end);
        due_on := v_exp;
        status := case when v_exp is null then 'ok' when v_exp < v_today then 'expired' when v_exp <= v_today + 30 then 'due' else 'ok' end;
      end if;
      return next;
    end loop;
  end loop;
end $$;
revoke all on function public.daycare_compliance_items(uuid) from public, anon, authenticated;
grant execute on function public.daycare_compliance_items(uuid) to service_role;

-- What the app calls: managers get everything; other staff only their own rows.
create or replace function public.daycare_compliance_status(p_facility uuid)
returns table (scope text, subject_id uuid, subject_name text, item_key text, item_name text,
               status text, due_on date, detail text, sort_key integer)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if coalesce(is_facility_manager(p_facility), false) or coalesce(is_admin(), false) then
    return query select * from daycare_compliance_items(p_facility);
  elsif coalesce(is_facility_member(p_facility), false) then
    return query select i.* from daycare_compliance_items(p_facility) i
      where i.scope = 'staff' and i.subject_id in (select fs.id from facility_staff fs where fs.facility_id = p_facility and fs.user_id = auth.uid());
  else
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;
revoke all on function public.daycare_compliance_status(uuid) from public, anon;
grant execute on function public.daycare_compliance_status(uuid) to authenticated;

-- Today board: who's clocked in now, and how many of them hold current CPR / first aid
create or replace function public.daycare_cpr_on_site(p_facility uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_on int; v_cert int;
begin
  if not (coalesce(is_facility_member(p_facility), false) or coalesce(is_admin(), false)) then raise exception 'Not allowed' using errcode = '42501'; end if;
  with last_punch as (
    select distinct on (p.staff_id) p.staff_id, p.punch_type, p.punched_at
      from daycare_time_punches p where p.facility_id = p_facility and p.punched_at > now() - interval '16 hours'
     order by p.staff_id, p.punched_at desc
  ), here as (select staff_id from last_punch where punch_type = 'in')
  select count(*),
         count(*) filter (where exists (
           select 1 from staff_records sr join staff_req_types rt on rt.id = sr.type_id and rt.key = 'cpr'
            where sr.staff_id = here.staff_id and sr.completed_on is not null
              and coalesce(sr.expires_on, (sr.completed_on + make_interval(months => coalesce(rt.renew_months, 24)))::date) >= daycare_today()))
    into v_on, v_cert from here;
  return jsonb_build_object('on_site', v_on, 'certified', v_cert,
    'tracking', exists (select 1 from staff_req_types where facility_id = p_facility and key = 'cpr' and active));
end $$;
revoke all on function public.daycare_cpr_on_site(uuid) from public, anon;
grant execute on function public.daycare_cpr_on_site(uuid) to authenticated;

-- Monday email: daycares that use the compliance center and want the email
create or replace function public.daycare_compliance_digest_targets()
returns table (facility_id uuid, facility_name text, emails text[])
language sql stable security definer set search_path = public as $$
  select f.id, f.name,
         array(select distinct lower(btrim(fs.email)) from facility_staff fs
                where fs.facility_id = f.id and fs.status = 'active' and fs.role in ('director', 'office') and coalesce(btrim(fs.email), '') <> '')
    from facilities f
    join facility_compliance_settings cs on cs.facility_id = f.id and cs.weekly_email
   where exists (select 1 from staff_req_types rt where rt.facility_id = f.id)
     and (cs.last_email_on is null or cs.last_email_on < daycare_today())
$$;
revoke all on function public.daycare_compliance_digest_targets() from public, anon, authenticated;
grant execute on function public.daycare_compliance_digest_targets() to service_role;

-- ── Monday email (applied as daycare_compliance_digest_cron) ──────────────────
-- 13:10 UTC = 7:10 AM CST / 8:10 AM CDT; edge function compliance-digest (verify_jwt false, checks the cron secret)
select cron.schedule('daycare-compliance-digest-monday', '10 13 * * 1', $cron$
  select net.http_post(
    url     := 'https://ukcxammnzhirxjdlqelr.supabase.co/functions/v1/compliance-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'recurring_cron_secret')
    ),
    body    := '{"action":"run"}'::jsonb,
    timeout_milliseconds := 120000
  );
$cron$);
