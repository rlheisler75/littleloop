-- Daycare public profile + "Request a tour" (Robert, 2026-12-02).
--   facility_profiles   one row per daycare: the public page's content and what to show.
--                       Only the director edits it; staff can read it. Visitors never read
--                       the table: they call get_public_daycare(slug), which returns only
--                       what the director chose to show.
--   facility_inquiries  tour requests from the public page. Inserted only by the
--                       daycare-inquiry edge function (service role, rate limited). The
--                       director and office read them and update status / note only.
--   facility-public     public storage bucket for the page's photos and flyer, written by
--                       the director under <facility_id>/<file>.

-- ── Profile ──────────────────────────────────────────────────────────────────
-- (check constraints can't hold a subquery, so the photo-list check lives here)
create or replace function public.all_paths_under(p_paths text[], p_prefix text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(bool_and(x like p_prefix || '%' and x not like '%..%'), true) from unnest(p_paths) x
$$;

create table if not exists public.facility_profiles (
  facility_id         uuid primary key references public.facilities(id) on delete cascade,
  is_public           boolean not null default false,
  slug                text unique,
  tagline             text,
  about               text,
  age_groups          text[] not null default '{}',
  programs            text[] not null default '{}',
  hours_text          text,
  meals_included      boolean not null default false,
  subsidy_accepted    boolean not null default false,
  show_license        boolean not null default true,
  show_address        boolean not null default false,
  show_phone          boolean not null default false,
  show_email          boolean not null default false,
  show_openings       boolean not null default true,
  tours_on            boolean not null default true,
  headline_photo_path text,
  photo_paths         text[] not null default '{}',
  flyer_path          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint facility_profiles_slug_ck  check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  constraint facility_profiles_public_needs_slug check (not is_public or slug is not null),
  constraint facility_profiles_tagline_ck check (tagline is null or char_length(tagline) <= 120),
  constraint facility_profiles_about_ck   check (about is null or char_length(about) <= 3000),
  constraint facility_profiles_hours_ck   check (hours_text is null or char_length(hours_text) <= 120),
  constraint facility_profiles_ages_ck    check (age_groups <@ array['infants','toddlers','preschool','school_age']),
  constraint facility_profiles_programs_ck check (programs <@ array['full_time','part_time','before_after_school','drop_in','summer','evenings','weekends','overnight']),
  constraint facility_profiles_photos_ck  check (cardinality(photo_paths) <= 8),
  -- Paths must be this daycare's own files in facility-public (no outside links on the page)
  constraint facility_profiles_paths_ck check (
        (headline_photo_path is null or headline_photo_path like facility_id::text || '/%')
    and (flyer_path is null or flyer_path like facility_id::text || '/%')
    and all_paths_under(photo_paths, facility_id::text || '/'))
);

drop trigger if exists facility_profiles_updated_at on public.facility_profiles;
create trigger facility_profiles_updated_at before update on public.facility_profiles
  for each row execute function set_updated_at();

alter table public.facility_profiles enable row level security;
drop policy if exists "facility_profiles: staff read" on public.facility_profiles;
create policy "facility_profiles: staff read" on public.facility_profiles for select
  using (is_facility_member(facility_id) or is_admin());
drop policy if exists "facility_profiles: director insert" on public.facility_profiles;
create policy "facility_profiles: director insert" on public.facility_profiles for insert
  with check (facility_role(facility_id) = 'director' or is_admin());
drop policy if exists "facility_profiles: director update" on public.facility_profiles;
create policy "facility_profiles: director update" on public.facility_profiles for update
  using (facility_role(facility_id) = 'director' or is_admin())
  with check (facility_role(facility_id) = 'director' or is_admin());
revoke all on public.facility_profiles from anon;
grant select, insert, update on public.facility_profiles to authenticated;

-- ── What visitors see ────────────────────────────────────────────────────────
-- Only public profiles; contact details and openings only when the director turned them on.
create or replace function public.get_public_daycare(p_slug text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', f.name, 'city', f.city, 'state', f.state,
    'address', case when p.show_address then f.address_line1 end,
    'zip',     case when p.show_address then f.zip end,
    'phone',   case when p.show_phone   then f.phone end,
    'email',   case when p.show_email   then f.email end,
    'license_number', case when p.show_license then f.license_number end,
    'tagline', p.tagline, 'about', p.about, 'age_groups', p.age_groups, 'programs', p.programs,
    'hours_text', p.hours_text, 'meals_included', p.meals_included, 'subsidy_accepted', p.subsidy_accepted,
    'tours_on', p.tours_on, 'headline_photo_path', p.headline_photo_path,
    'photo_paths', p.photo_paths, 'flyer_path', p.flyer_path,
    'openings', case when p.show_openings then coalesce((
        select jsonb_agg(jsonb_build_object('name', c.name, 'age_group', c.age_group,
                 'open', greatest(c.capacity - (select count(*) from facility_enrollments e
                                                where e.classroom_id = c.id and e.status = 'active'), 0))
               order by c.sort, c.name)
          from classrooms c
         where c.facility_id = f.id and c.active and c.capacity is not null), '[]'::jsonb) end)
  from facility_profiles p join facilities f on f.id = p.facility_id
  where p.slug = lower(trim(p_slug)) and p.is_public
$$;
revoke all on function public.get_public_daycare(text) from public;
grant execute on function public.get_public_daycare(text) to anon, authenticated;

-- ── Tour requests ────────────────────────────────────────────────────────────
create table if not exists public.facility_inquiries (
  id          uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete cascade,
  parent_name text not null check (char_length(btrim(parent_name)) between 1 and 100),
  email       text check (email is null or char_length(email) <= 200),
  phone       text check (phone is null or char_length(phone) <= 40),
  child_age   text check (child_age is null or char_length(child_age) <= 60),
  start_when  text check (start_when is null or char_length(start_when) <= 60),
  message     text check (message is null or char_length(message) <= 1000),
  status      text not null default 'new' check (status in ('new','contacted','toured','enrolled','closed')),
  staff_note  text check (staff_note is null or char_length(staff_note) <= 1000),
  ip_hash     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint facility_inquiries_contact_ck check (email is not null or phone is not null)
);
create index if not exists facility_inquiries_fac_idx on public.facility_inquiries (facility_id, created_at desc);
create index if not exists facility_inquiries_ip_idx  on public.facility_inquiries (ip_hash, created_at desc);

drop trigger if exists facility_inquiries_updated_at on public.facility_inquiries;
create trigger facility_inquiries_updated_at before update on public.facility_inquiries
  for each row execute function set_updated_at();

alter table public.facility_inquiries enable row level security;
drop policy if exists "facility_inquiries: managers read" on public.facility_inquiries;
create policy "facility_inquiries: managers read" on public.facility_inquiries for select
  using (is_facility_manager(facility_id) or is_admin());
drop policy if exists "facility_inquiries: managers update" on public.facility_inquiries;
create policy "facility_inquiries: managers update" on public.facility_inquiries for update
  using (is_facility_manager(facility_id) or is_admin())
  with check (is_facility_manager(facility_id) or is_admin());
revoke all on public.facility_inquiries from anon, authenticated;
grant select on public.facility_inquiries to authenticated;
grant update (status, staff_note) on public.facility_inquiries to authenticated;

-- ── Photos bucket ────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('facility-public', 'facility-public', true, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

create or replace function public.facility_public_storage_ok(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_fac text := split_part(p_name, '/', 1);
begin
  if v_fac !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or split_part(p_name, '/', 2) = '' or split_part(p_name, '/', 3) <> '' or p_name like '%..%' then
    return false;
  end if;
  return coalesce(facility_role(v_fac::uuid) = 'director', false) or coalesce(is_admin(), false);
end $$;
revoke all on function public.facility_public_storage_ok(text) from anon, public;
grant execute on function public.facility_public_storage_ok(text) to authenticated;

drop policy if exists "facility-public: upload" on storage.objects;
create policy "facility-public: upload" on storage.objects for insert
  with check (bucket_id = 'facility-public' and facility_public_storage_ok(name));
drop policy if exists "facility-public: delete" on storage.objects;
create policy "facility-public: delete" on storage.objects for delete
  using (bucket_id = 'facility-public' and facility_public_storage_ok(name));
