-- Daycare part D: learning standards, child portfolios and weekly overviews for families.
--
-- Who sees what
--   facility_standards : the daycare's standards list (state early learning standards, Head Start
--                        ELOF, or its own). Staff and connected families read it; the director/
--                        office edit it. skill_ids links each standard to checklist skills.
--   portfolio_entries  : photos, work samples and learning stories for one child. Any childcare
--                        staff add them; the author or the director/office change them. Parents
--                        see an entry once it's shared with the family.
--   portfolio-photos   : private bucket, <facility_id>/<child_id>/<uuid>.<ext>. Childcare staff
--                        (director/office/teacher) read and add; parents read only photos on a
--                        shared entry about their own child.
--   weekly_overviews   : one per child per week, written by staff, sent to the child's parents.
--                        After sending it can't be changed or deleted (only a parent's "seen").

-- Director, office or teacher (not a cook or housekeeper)
create or replace function public.is_facility_childcare_staff(p_facility_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from facility_staff
                  where facility_id = p_facility_id and user_id = auth.uid() and status = 'active'
                    and role in ('director', 'office', 'teacher'))
$$;

-- ── Standards ────────────────────────────────────────────────────────────────
create table public.facility_standards (
  id           uuid primary key default gen_random_uuid(),
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  framework    text not null check (char_length(trim(framework)) between 1 and 120),   -- e.g. "Missouri Early Learning Standards"
  code         text check (char_length(code) <= 40),                                    -- e.g. "P-ATL 3"
  area         text not null check (char_length(trim(area)) between 1 and 120),         -- domain / sub-domain
  statement    text not null check (char_length(trim(statement)) between 1 and 600),
  band         text not null default 'all' check (band in ('infant','toddler','infant_toddler','preschool','all')),
  skill_ids    uuid[] not null default '{}' check (cardinality(skill_ids) <= 100),
  sort         integer not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create index facility_standards_facility on public.facility_standards (facility_id, framework, sort);

alter table public.facility_standards enable row level security;
create policy "facility_standards: read" on public.facility_standards for select
  using (is_facility_staff(facility_id) or is_facility_family_member(facility_id) or is_admin());
create policy "facility_standards: managers add" on public.facility_standards for insert
  with check (is_facility_manager(facility_id));
create policy "facility_standards: managers change" on public.facility_standards for update
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));
create policy "facility_standards: managers remove" on public.facility_standards for delete
  using (is_facility_manager(facility_id));

-- ── Portfolios ───────────────────────────────────────────────────────────────
create table public.portfolio_entries (
  id               uuid primary key default gen_random_uuid(),
  facility_id      uuid not null references public.facilities(id) on delete cascade,
  child_id         uuid not null references public.children(id) on delete cascade,
  classroom_id     uuid references public.classrooms(id) on delete set null,
  kind             text not null default 'moment' check (kind in ('moment','work','milestone','note')),
  title            text not null check (char_length(trim(title)) between 1 and 150),
  story            text check (char_length(story) <= 3000),          -- the learning story
  photo_paths      text[] not null default '{}' check (cardinality(photo_paths) <= 6),
  domains          text[] not null default '{}' check (cardinality(domains) <= 8),
  skill_ids        uuid[] not null default '{}' check (cardinality(skill_ids) <= 30),
  standard_ids     uuid[] not null default '{}' check (cardinality(standard_ids) <= 30),
  observed_on      date not null default current_date,
  shared           boolean not null default false,
  shared_at        timestamptz,
  created_by       uuid references auth.users(id) on delete set null,
  created_by_name  text,
  updated_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index portfolio_entries_child on public.portfolio_entries (child_id, observed_on desc);
create index portfolio_entries_facility on public.portfolio_entries (facility_id, observed_on desc);

create or replace function public.portfolio_entries_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p text;
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_name := facility_staff_name(new.facility_id);
    new.created_at := now();
  else
    if pg_trigger_depth() > 1 then return new; end if;   -- foreign-key clean-up
    new.facility_id := old.facility_id; new.child_id := old.child_id;
    new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
  end if;
  if new.classroom_id is not null and not exists (select 1 from classrooms where id = new.classroom_id and facility_id = new.facility_id) then
    raise exception 'That classroom belongs to another daycare.' using errcode = '42501';
  end if;
  -- Photos must sit in this daycare's folder for this child
  foreach p in array new.photo_paths loop
    if split_part(p, '/', 1) <> new.facility_id::text or split_part(p, '/', 2) <> new.child_id::text or p like '%..%' then
      raise exception 'A photo is in the wrong folder.' using errcode = '42501';
    end if;
  end loop;
  if new.observed_on > current_date + 1 then
    raise exception 'The date is in the future.' using errcode = '22023';
  end if;
  if new.shared and (tg_op = 'INSERT' or not old.shared) then new.shared_at := now();
  elsif not new.shared then new.shared_at := null;
  else new.shared_at := old.shared_at;
  end if;
  new.updated_by_name := facility_staff_name(new.facility_id);
  new.updated_at := now();
  return new;
end $$;
create trigger trg_portfolio_entries_stamp before insert or update on public.portfolio_entries
  for each row execute function public.portfolio_entries_stamp();

alter table public.portfolio_entries enable row level security;
create policy "portfolio_entries: read" on public.portfolio_entries for select
  using (is_facility_childcare_staff(facility_id) or (shared and is_child_parent(child_id)) or is_admin());
create policy "portfolio_entries: staff add" on public.portfolio_entries for insert
  with check (is_facility_childcare_staff(facility_id) and facility_has_child(facility_id, child_id));
create policy "portfolio_entries: author or office change" on public.portfolio_entries for update
  using (is_facility_childcare_staff(facility_id) and (created_by = auth.uid() or is_facility_manager(facility_id)))
  with check (is_facility_childcare_staff(facility_id));
create policy "portfolio_entries: author or office remove" on public.portfolio_entries for delete
  using (is_facility_childcare_staff(facility_id) and (created_by = auth.uid() or is_facility_manager(facility_id)));

-- Photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio-photos', 'portfolio-photos', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

create or replace function public.portfolio_storage_ok(p_name text, p_mode text)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
declare v_fac text := split_part(p_name, '/', 1);
        v_kid text := split_part(p_name, '/', 2);
        v_re  text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_fac !~ v_re or v_kid !~ v_re or split_part(p_name, '/', 3) = '' or split_part(p_name, '/', 4) <> '' or p_name like '%..%' then
    return false;
  end if;
  if p_mode = 'read' then
    return is_facility_childcare_staff(v_fac::uuid)
        or (is_child_parent(v_kid::uuid)
            and exists (select 1 from portfolio_entries
                         where facility_id = v_fac::uuid and child_id = v_kid::uuid and shared and p_name = any(photo_paths)));
  end if;
  if p_mode in ('upload', 'delete') then
    return is_facility_childcare_staff(v_fac::uuid) and facility_has_child(v_fac::uuid, v_kid::uuid);
  end if;
  return false;
end $$;

create policy "portfolio-photos: read" on storage.objects for select
  using (bucket_id = 'portfolio-photos' and portfolio_storage_ok(name, 'read'));
create policy "portfolio-photos: upload" on storage.objects for insert
  with check (bucket_id = 'portfolio-photos' and portfolio_storage_ok(name, 'upload'));
create policy "portfolio-photos: delete" on storage.objects for delete
  using (bucket_id = 'portfolio-photos' and portfolio_storage_ok(name, 'delete'));

-- ── Weekly overviews ─────────────────────────────────────────────────────────
create table public.weekly_overviews (
  id               uuid primary key default gen_random_uuid(),
  facility_id      uuid not null references public.facilities(id) on delete cascade,
  child_id         uuid not null references public.children(id) on delete cascade,
  classroom_id     uuid references public.classrooms(id) on delete set null,
  week_start       date not null check (extract(isodow from week_start) = 1),   -- a Monday
  note             text check (char_length(note) <= 2000),                      -- from the teacher
  -- Built when sent: { days_in, theme, activities:[{day,area,title}], skills:[{name,domain,level}],
  --                    entry_ids:[uuid], counts:{meals,naps,diapers,...} }
  snapshot         jsonb not null default '{}'::jsonb
                   check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 60000),
  status           text not null default 'draft' check (status in ('draft','sent')),
  sent_at          timestamptz,
  sent_by_name     text,
  parent_seen_at   timestamptz,
  created_by       uuid references auth.users(id) on delete set null,
  created_by_name  text,
  updated_by_name  text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (child_id, week_start)
);
create index weekly_overviews_facility on public.weekly_overviews (facility_id, week_start);

create or replace function public.weekly_overviews_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_by_name := facility_staff_name(new.facility_id);
    new.created_at := now();
    new.parent_seen_at := null;
  else
    if pg_trigger_depth() > 1 then return new; end if;   -- foreign-key clean-up
    if current_setting('littleloop.weekly_rpc', true) = 'on' then return new; end if;
    if old.status = 'sent' then
      raise exception 'This weekly overview was already sent.' using errcode = '22023';
    end if;
    new.facility_id := old.facility_id; new.child_id := old.child_id; new.week_start := old.week_start;
    new.created_by := old.created_by; new.created_by_name := old.created_by_name; new.created_at := old.created_at;
    new.parent_seen_at := old.parent_seen_at;
  end if;
  if new.classroom_id is not null and not exists (select 1 from classrooms where id = new.classroom_id and facility_id = new.facility_id) then
    raise exception 'That classroom belongs to another daycare.' using errcode = '42501';
  end if;
  if new.status = 'sent' and (tg_op = 'INSERT' or old.status <> 'sent') then
    new.sent_at := now(); new.sent_by_name := facility_staff_name(new.facility_id);
  elsif new.status = 'draft' then
    new.sent_at := null; new.sent_by_name := null;
  end if;
  new.updated_by_name := facility_staff_name(new.facility_id);
  new.updated_at := now();
  return new;
end $$;
create trigger trg_weekly_overviews_stamp before insert or update on public.weekly_overviews
  for each row execute function public.weekly_overviews_stamp();

alter table public.weekly_overviews enable row level security;
create policy "weekly_overviews: read" on public.weekly_overviews for select
  using (is_facility_childcare_staff(facility_id) or (status = 'sent' and is_child_parent(child_id)) or is_admin());
create policy "weekly_overviews: staff add" on public.weekly_overviews for insert
  with check (is_facility_childcare_staff(facility_id) and facility_has_child(facility_id, child_id));
create policy "weekly_overviews: staff change drafts" on public.weekly_overviews for update
  using (status = 'draft' and is_facility_childcare_staff(facility_id))
  with check (is_facility_childcare_staff(facility_id));
create policy "weekly_overviews: remove drafts" on public.weekly_overviews for delete
  using (status = 'draft' and is_facility_childcare_staff(facility_id));

-- A parent opens it
create or replace function public.mark_weekly_overview_seen(p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare r weekly_overviews;
begin
  select * into r from weekly_overviews where id = p_id;
  if r.id is null or r.status <> 'sent' or not is_child_parent(r.child_id) then
    raise exception 'Only the child''s parent can do that.' using errcode = '42501';
  end if;
  if r.parent_seen_at is not null then return; end if;
  perform set_config('littleloop.weekly_rpc', 'on', true);
  update weekly_overviews set parent_seen_at = now() where id = p_id;
  perform set_config('littleloop.weekly_rpc', 'off', true);
end $$;

-- ── Grants: signed-in users only (RLS decides the rows) ──────────────────────
revoke all on public.facility_standards, public.portfolio_entries, public.weekly_overviews from anon;
grant select, insert, update, delete on public.facility_standards, public.portfolio_entries, public.weekly_overviews to authenticated;
revoke execute on function public.mark_weekly_overview_seen(uuid), public.portfolio_storage_ok(text, text),
  public.is_facility_childcare_staff(uuid) from anon, public;
grant execute on function public.mark_weekly_overview_seen(uuid), public.portfolio_storage_ok(text, text),
  public.is_facility_childcare_staff(uuid) to authenticated;
