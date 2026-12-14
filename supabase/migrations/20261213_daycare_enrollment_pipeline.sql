-- Part C: enrollment pipeline, waitlist by room, online applications.
-- Tour requests (facility_inquiries) become the one list of prospective families:
--   new -> contacted -> toured -> applied -> waitlist -> offered -> enrolled (or closed).
-- Online applications come in through the same daycare-inquiry edge function (kind = 'application').
-- Roster import needs nothing new here: it calls enroll_family once per family.
-- Optional application fee: the director turns it on and sets the amount; each application keeps the
-- amount it was sent with and a fee status (due / paid / waived) that staff can change case by case.

-- ── Inquiry → lead ───────────────────────────────────────────────────────────
alter table public.facility_inquiries
  add column if not exists kind               text not null default 'tour',
  add column if not exists children           jsonb not null default '[]'::jsonb,
  add column if not exists desired_start      date,
  add column if not exists days_needed        text,
  add column if not exists second_parent_name  text,
  add column if not exists second_parent_email text,
  add column if not exists second_parent_phone text,
  add column if not exists how_heard          text,
  add column if not exists waitlist_room_id   uuid references public.classrooms(id) on delete set null,
  add column if not exists waitlisted_at      timestamptz,
  add column if not exists priority           boolean not null default false,
  add column if not exists offered_at         timestamptz,
  add column if not exists offer_expires      date,
  add column if not exists family_id          uuid references public.families(id) on delete set null,
  add column if not exists added_by           uuid,
  add column if not exists fee_amount         numeric(8,2),
  add column if not exists fee_status         text not null default 'none',
  add column if not exists fee_note           text,
  add column if not exists fee_changed_by     uuid,
  add column if not exists fee_changed_by_name text,
  add column if not exists fee_changed_at     timestamptz;

alter table public.facility_inquiries drop constraint if exists facility_inquiries_status_check;
alter table public.facility_inquiries add constraint facility_inquiries_status_check
  check (status in ('new','contacted','toured','applied','waitlist','offered','enrolled','closed'));
alter table public.facility_inquiries drop constraint if exists facility_inquiries_kind_check;
alter table public.facility_inquiries add constraint facility_inquiries_kind_check
  check (kind in ('tour','application','manual'));
alter table public.facility_inquiries drop constraint if exists facility_inquiries_fee_ck;
alter table public.facility_inquiries add constraint facility_inquiries_fee_ck check (
  fee_status in ('none','due','paid','waived')
  and (fee_status = 'none' or (fee_amount is not null and fee_amount > 0))
  and (fee_note is null or char_length(fee_note) <= 200));
alter table public.facility_inquiries drop constraint if exists facility_inquiries_lengths_ck;
alter table public.facility_inquiries add constraint facility_inquiries_lengths_ck check (
  jsonb_typeof(children) = 'array' and jsonb_array_length(children) <= 8 and pg_column_size(children) <= 8000
  and (days_needed is null or char_length(days_needed) <= 120)
  and (second_parent_name is null or char_length(second_parent_name) <= 100)
  and (second_parent_email is null or char_length(second_parent_email) <= 200)
  and (second_parent_phone is null or char_length(second_parent_phone) <= 40)
  and (how_heard is null or char_length(how_heard) <= 200));

create index if not exists facility_inquiries_waitlist_idx
  on public.facility_inquiries (facility_id, waitlist_room_id, priority desc, waitlisted_at)
  where status = 'waitlist';

-- Keep the waitlist clock and the linked family honest, whoever makes the change
create or replace function public.facility_inquiries_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'waitlist' and (tg_op = 'INSERT' or old.status is distinct from 'waitlist') and new.waitlisted_at is null then
    new.waitlisted_at := now();
  end if;
  if tg_op = 'UPDATE' and new.status = 'offered' and old.status is distinct from 'offered' and new.offered_at is null then
    new.offered_at := now();
  end if;
  -- A lead can only point at a family this daycare actually has
  if new.family_id is not null and (tg_op = 'INSERT' or new.family_id is distinct from old.family_id) then
    if not exists (select 1 from facility_families ff where ff.facility_id = new.facility_id and ff.family_id = new.family_id) then
      raise exception 'That family is not connected to this daycare.';
    end if;
  end if;
  -- Fee: only due <-> paid / waived once there is a fee; record who changed it and when
  if tg_op = 'UPDATE' and new.fee_status is distinct from old.fee_status then
    if old.fee_status = 'none' or new.fee_status = 'none' then
      raise exception 'This family had no application fee.';
    end if;
    new.fee_changed_by := auth.uid();
    new.fee_changed_at := now();
    new.fee_changed_by_name := coalesce((select fs.name from facility_staff fs
       where fs.facility_id = new.facility_id and fs.user_id = auth.uid() limit 1), 'Staff');
  end if;
  if tg_op = 'UPDATE' and new.fee_amount is distinct from old.fee_amount and auth.uid() is not null then
    raise exception 'The fee amount can''t be changed here.';
  end if;
  -- The room must belong to this daycare
  if new.waitlist_room_id is not null and not exists (
      select 1 from classrooms c where c.id = new.waitlist_room_id and c.facility_id = new.facility_id) then
    raise exception 'That room is not part of this daycare.';
  end if;
  return new;
end $$;
drop trigger if exists facility_inquiries_guard on public.facility_inquiries;
create trigger facility_inquiries_guard before insert or update on public.facility_inquiries
  for each row execute function public.facility_inquiries_guard();

-- Directors and office can also add a family who called or walked in
drop policy if exists "facility_inquiries: managers insert" on public.facility_inquiries;
create policy "facility_inquiries: managers insert" on public.facility_inquiries for insert
  with check ((is_facility_manager(facility_id) or is_admin()) and kind = 'manual' and added_by = auth.uid() and ip_hash is null);
drop policy if exists "facility_inquiries: managers delete" on public.facility_inquiries;
create policy "facility_inquiries: managers delete" on public.facility_inquiries for delete
  using ((is_facility_manager(facility_id) or is_admin()) and kind = 'manual');

grant insert (facility_id, kind, added_by, parent_name, email, phone, child_age, start_when, message, status, staff_note,
              children, desired_start, days_needed, second_parent_name, second_parent_email, second_parent_phone,
              how_heard, waitlist_room_id, priority)
  on public.facility_inquiries to authenticated;
grant update (status, staff_note, parent_name, email, phone, children, desired_start, days_needed,
              waitlist_room_id, waitlisted_at, priority, offered_at, offer_expires, family_id, fee_status, fee_note)
  on public.facility_inquiries to authenticated;
grant delete on public.facility_inquiries to authenticated;

-- ── Applications switch on the public page ──────────────────────────────────
alter table public.facility_profiles add column if not exists applications_on boolean not null default false;
alter table public.facility_profiles add column if not exists app_fee_on      boolean not null default false;
alter table public.facility_profiles add column if not exists app_fee_amount  numeric(8,2);
alter table public.facility_profiles drop constraint if exists facility_profiles_app_fee_ck;
alter table public.facility_profiles add constraint facility_profiles_app_fee_ck check (
  app_fee_amount is null or (app_fee_amount > 0 and app_fee_amount <= 1000));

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
    'tours_on', p.tours_on, 'applications_on', p.applications_on,
    'app_fee', case when p.app_fee_on and p.app_fee_amount > 0 then p.app_fee_amount end, 'headline_photo_path', p.headline_photo_path,
    'photo_paths', p.photo_paths, 'flyer_path', p.flyer_path,
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('name', c.name, 'age_group', c.age_group) order by c.sort, c.name)
                         from classrooms c where c.facility_id = f.id and c.active), '[]'::jsonb),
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
