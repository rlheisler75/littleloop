-- Part B: daycare ↔ parent communication.
--   1. Message threads: one conversation per family per daycare, between the family's parents
--      and the daycare's childcare staff (director, office, teachers). "Seen" times give read receipts.
--   2. Announcements to the whole center or chosen rooms, with who has read them.
--   3. Daily report read receipts, a reaction and a short reply from the parent.
--   4. A reminder to staff when children are still checked in after closing.
-- All writes from the app go through the functions below; tables are read-only to clients.

-- ── 1. Message threads ────────────────────────────────────────────────────────
create table if not exists public.daycare_threads (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  family_id       uuid not null references public.families(id) on delete cascade,
  last_message_at timestamptz,
  last_from       text check (last_from in ('staff', 'family')),
  last_preview    text,
  created_at      timestamptz not null default now(),
  unique (facility_id, family_id)
);

create table if not exists public.daycare_thread_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.daycare_threads(id) on delete cascade,
  sender_id   uuid not null,
  sender_name text not null,
  from_side   text not null check (from_side in ('staff', 'family')),
  body        text not null check (length(trim(body)) between 1 and 4000),
  created_at  timestamptz not null default now()
);
create index if not exists daycare_thread_messages_thread on public.daycare_thread_messages (thread_id, created_at);

create table if not exists public.daycare_thread_seen (
  thread_id    uuid not null references public.daycare_threads(id) on delete cascade,
  user_id      uuid not null,
  side         text not null check (side in ('staff', 'family')),
  last_seen_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);

-- A family can talk to a daycare it's (being) enrolled with
create or replace function public.daycare_family_linked(p_facility uuid, p_family uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from facility_families ff where ff.facility_id = p_facility and ff.family_id = p_family
                  and (ff.status = 'active' or (ff.status = 'pending' and ff.created_family)))
$$;
revoke all on function public.daycare_family_linked(uuid, uuid) from public, anon;

create or replace function public.daycare_thread_side(p_thread uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when is_facility_staff_for_family(t.facility_id, t.family_id) then 'staff'
    when is_family_parent(t.family_id) and daycare_family_linked(t.facility_id, t.family_id) then 'family'
  end from daycare_threads t where t.id = p_thread
$$;
revoke all on function public.daycare_thread_side(uuid) from public, anon;
grant execute on function public.daycare_thread_side(uuid) to authenticated;

alter table public.daycare_threads enable row level security;
alter table public.daycare_thread_messages enable row level security;
alter table public.daycare_thread_seen enable row level security;

drop policy if exists "daycare_threads: read" on public.daycare_threads;
create policy "daycare_threads: read" on public.daycare_threads for select to authenticated
  using (is_facility_staff_for_family(facility_id, family_id)
         or (is_family_parent(family_id) and daycare_family_linked(facility_id, family_id)));

drop policy if exists "daycare_thread_messages: read" on public.daycare_thread_messages;
create policy "daycare_thread_messages: read" on public.daycare_thread_messages for select to authenticated
  using (daycare_thread_side(thread_id) is not null);

drop policy if exists "daycare_thread_seen: read" on public.daycare_thread_seen;
create policy "daycare_thread_seen: read" on public.daycare_thread_seen for select to authenticated
  using (daycare_thread_side(thread_id) is not null);

revoke insert, update, delete on public.daycare_threads, public.daycare_thread_messages, public.daycare_thread_seen from anon, authenticated;
grant select on public.daycare_threads, public.daycare_thread_messages, public.daycare_thread_seen to authenticated;

-- Send a message. Staff name a family; a parent names the daycare (and family if they have several).
create or replace function public.daycare_send_message(p_facility uuid, p_family uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_side text; v_thread uuid; v_name text; v_id uuid; v_body text := trim(coalesce(p_body, ''));
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if length(v_body) = 0 then raise exception 'Type a message first.'; end if;
  if length(v_body) > 4000 then raise exception 'That message is too long (4,000 characters at most).'; end if;
  if is_facility_staff_for_family(p_facility, p_family) then
    v_side := 'staff';
    select coalesce(nullif(trim(s.name), ''), 'Staff') into v_name from facility_staff s
     where s.facility_id = p_facility and s.user_id = auth.uid() and s.status = 'active' limit 1;
  elsif is_family_parent(p_family) and daycare_family_linked(p_facility, p_family) then
    v_side := 'family';
    select coalesce(nullif(trim(m.name), ''), 'Parent') into v_name from members m
     where m.family_id = p_family and m.user_id = auth.uid() limit 1;
  else
    raise exception 'You can''t message this family.' using errcode = '42501';
  end if;
  -- simple flood guard: 30 messages a minute per person
  if (select count(*) from daycare_thread_messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Slow down a little and try again in a minute.';
  end if;
  insert into daycare_threads (facility_id, family_id) values (p_facility, p_family)
    on conflict (facility_id, family_id) do nothing;
  select id into v_thread from daycare_threads where facility_id = p_facility and family_id = p_family;
  insert into daycare_thread_messages (thread_id, sender_id, sender_name, from_side, body)
    values (v_thread, auth.uid(), left(v_name, 80), v_side, v_body) returning id into v_id;
  update daycare_threads set last_message_at = now(), last_from = v_side, last_preview = left(v_body, 140) where id = v_thread;
  insert into daycare_thread_seen (thread_id, user_id, side, last_seen_at) values (v_thread, auth.uid(), v_side, now())
    on conflict (thread_id, user_id) do update set last_seen_at = now();
  return v_id;
end $$;
revoke all on function public.daycare_send_message(uuid, uuid, text) from public, anon;
grant execute on function public.daycare_send_message(uuid, uuid, text) to authenticated;

create or replace function public.daycare_mark_thread_seen(p_thread uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_side text := daycare_thread_side(p_thread);
begin
  if v_side is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into daycare_thread_seen (thread_id, user_id, side, last_seen_at) values (p_thread, auth.uid(), v_side, now())
    on conflict (thread_id, user_id) do update set last_seen_at = now(), side = excluded.side;
end $$;
revoke all on function public.daycare_mark_thread_seen(uuid) from public, anon;
grant execute on function public.daycare_mark_thread_seen(uuid) to authenticated;

-- ── 2. Announcements ──────────────────────────────────────────────────────────
create table if not exists public.daycare_announcements (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  classroom_ids   uuid[],                       -- null = everyone at the daycare
  title           text not null check (length(trim(title)) between 1 and 120),
  body            text not null check (length(trim(body)) between 1 and 5000),
  important       boolean not null default false,
  created_by      uuid not null,
  created_by_name text not null,
  created_at      timestamptz not null default now()
);
create index if not exists daycare_announcements_facility on public.daycare_announcements (facility_id, created_at desc);

create table if not exists public.daycare_announcement_reads (
  announcement_id uuid not null references public.daycare_announcements(id) on delete cascade,
  user_id         uuid not null,
  family_id       uuid not null,
  read_at         timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

-- Families an announcement goes to: parents of children actively enrolled (in those rooms)
create or replace function public.daycare_announcement_families(p_announcement uuid)
returns table (family_id uuid) language sql stable security definer set search_path = public as $$
  select distinct c.family_id
    from daycare_announcements a
    join facility_enrollments e on e.facility_id = a.facility_id and e.status = 'active'
    join children c on c.id = e.child_id
   where a.id = p_announcement and (a.classroom_ids is null or e.classroom_id = any (a.classroom_ids))
$$;
revoke all on function public.daycare_announcement_families(uuid) from public, anon;

create or replace function public.daycare_can_read_announcement(p_announcement uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from daycare_announcements a where a.id = p_announcement and is_facility_staff(a.facility_id))
      or exists (select 1 from daycare_announcement_families(p_announcement) f where is_family_parent(f.family_id))
$$;
revoke all on function public.daycare_can_read_announcement(uuid) from public, anon;
grant execute on function public.daycare_can_read_announcement(uuid) to authenticated;

alter table public.daycare_announcements enable row level security;
alter table public.daycare_announcement_reads enable row level security;
drop policy if exists "daycare_announcements: read" on public.daycare_announcements;
create policy "daycare_announcements: read" on public.daycare_announcements for select to authenticated
  using (daycare_can_read_announcement(id));
drop policy if exists "daycare_announcement_reads: read" on public.daycare_announcement_reads;
create policy "daycare_announcement_reads: read" on public.daycare_announcement_reads for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from daycare_announcements a where a.id = announcement_id and is_facility_staff(a.facility_id)));
revoke insert, update, delete on public.daycare_announcements, public.daycare_announcement_reads from anon, authenticated;
grant select on public.daycare_announcements, public.daycare_announcement_reads to authenticated;

create or replace function public.daycare_post_announcement(p_facility uuid, p_title text, p_body text, p_rooms uuid[], p_important boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_role text; v_name text; v_id uuid; v_rooms uuid[] := nullif(p_rooms, '{}');
begin
  select s.role, coalesce(nullif(trim(s.name), ''), 'Staff') into v_role, v_name from facility_staff s
   where s.facility_id = p_facility and s.user_id = auth.uid() and s.status = 'active' limit 1;
  if v_role is null or v_role not in ('director', 'office', 'teacher') then
    raise exception 'Only the daycare''s staff can post announcements.' using errcode = '42501';
  end if;
  -- teachers post to rooms; the whole center is for the director and office
  if v_rooms is null and v_role = 'teacher' then
    raise exception 'Pick the room(s) this is for. Center-wide announcements come from the director or office.';
  end if;
  if v_rooms is not null and exists (select 1 from unnest(v_rooms) r where not exists
       (select 1 from classrooms c where c.id = r and c.facility_id = p_facility)) then
    raise exception 'One of those rooms isn''t at this daycare.';
  end if;
  if (select count(*) from daycare_announcements where created_by = auth.uid() and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'That''s a lot of announcements at once. Try again in a few minutes.';
  end if;
  insert into daycare_announcements (facility_id, classroom_ids, title, body, important, created_by, created_by_name)
    values (p_facility, v_rooms, trim(p_title), trim(p_body), coalesce(p_important, false), auth.uid(), left(v_name, 80))
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.daycare_post_announcement(uuid, text, text, uuid[], boolean) from public, anon;
grant execute on function public.daycare_post_announcement(uuid, text, text, uuid[], boolean) to authenticated;

create or replace function public.daycare_delete_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from daycare_announcements a where a.id = p_id
     and (a.created_by = auth.uid() or is_facility_manager(a.facility_id));
  if not found then raise exception 'Not allowed' using errcode = '42501'; end if;
end $$;
revoke all on function public.daycare_delete_announcement(uuid) from public, anon;
grant execute on function public.daycare_delete_announcement(uuid) to authenticated;

create or replace function public.daycare_mark_announcement_read(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_fam uuid;
begin
  select f.family_id into v_fam from daycare_announcement_families(p_id) f where is_family_parent(f.family_id) limit 1;
  if v_fam is null then return; end if;   -- staff opening it isn't a "read"
  insert into daycare_announcement_reads (announcement_id, user_id, family_id) values (p_id, auth.uid(), v_fam)
    on conflict do nothing;
end $$;
revoke all on function public.daycare_mark_announcement_read(uuid) from public, anon;
grant execute on function public.daycare_mark_announcement_read(uuid) to authenticated;

-- How many of the families have read it (for staff)
create or replace function public.daycare_announcement_stats(p_facility uuid)
returns table (announcement_id uuid, families int, families_read int)
language sql stable security definer set search_path = public as $$
  select a.id,
         (select count(*)::int from daycare_announcement_families(a.id)),
         (select count(distinct r.family_id)::int from daycare_announcement_reads r where r.announcement_id = a.id)
    from daycare_announcements a
   where a.facility_id = p_facility and is_facility_staff(p_facility)
$$;
revoke all on function public.daycare_announcement_stats(uuid) from public, anon;
grant execute on function public.daycare_announcement_stats(uuid) to authenticated;

-- ── 3. Daily report reads, reactions and replies ─────────────────────────────
create table if not exists public.daily_report_reads (
  report_id  uuid not null references public.daily_reports(id) on delete cascade,
  user_id    uuid not null,
  user_name  text not null,
  read_at    timestamptz not null default now(),
  reaction   text check (reaction in ('❤️', '😊', '👍', '🙏', '😂')),
  comment    text check (length(comment) <= 1000),
  commented_at timestamptz,
  primary key (report_id, user_id)
);
alter table public.daily_report_reads enable row level security;
drop policy if exists "daily_report_reads: read" on public.daily_report_reads;
create policy "daily_report_reads: read" on public.daily_report_reads for select to authenticated
  using (user_id = auth.uid()
         or exists (select 1 from daily_reports r where r.id = report_id and (is_facility_staff(r.facility_id) or is_child_parent(r.child_id))));
revoke insert, update, delete on public.daily_report_reads from anon, authenticated;
grant select on public.daily_report_reads to authenticated;

-- p_reaction / p_comment: null = leave as is, '' = clear
create or replace function public.daily_report_respond(p_report uuid, p_reaction text, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_name text;
begin
  select * into r from daily_reports where id = p_report;
  if r.id is null or r.sent_at is null or not is_child_parent(r.child_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_reaction is not null and p_reaction <> '' and p_reaction not in ('❤️', '😊', '👍', '🙏', '😂') then
    raise exception 'Pick one of the reactions.';
  end if;
  if length(coalesce(p_comment, '')) > 1000 then raise exception 'Keep the reply under 1,000 characters.'; end if;
  select coalesce(nullif(trim(m.name), ''), 'Parent') into v_name from members m join children c on c.family_id = m.family_id
   where c.id = r.child_id and m.user_id = auth.uid() limit 1;
  insert into daily_report_reads (report_id, user_id, user_name, reaction, comment, commented_at)
    values (p_report, auth.uid(), left(coalesce(v_name, 'Parent'), 80), nullif(p_reaction, ''), nullif(trim(p_comment), ''),
            case when nullif(trim(p_comment), '') is not null then now() end)
  on conflict (report_id, user_id) do update set
    reaction     = case when p_reaction is null then daily_report_reads.reaction else nullif(p_reaction, '') end,
    comment      = case when p_comment is null then daily_report_reads.comment else nullif(trim(p_comment), '') end,
    commented_at = case when p_comment is null then daily_report_reads.commented_at
                        when nullif(trim(p_comment), '') is null then null else now() end;
end $$;
revoke all on function public.daily_report_respond(uuid, text, text) from public, anon;
grant execute on function public.daily_report_respond(uuid, text, text) to authenticated;

-- ── 4. Still checked in after closing ─────────────────────────────────────────
create table if not exists public.daycare_closing_alerts (
  facility_id uuid not null references public.facilities(id) on delete cascade,
  day         date not null,
  children    int not null,
  sent_at     timestamptz not null default now(),
  primary key (facility_id, day)
);
alter table public.daycare_closing_alerts enable row level security;
drop policy if exists "daycare_closing_alerts: staff read" on public.daycare_closing_alerts;
create policy "daycare_closing_alerts: staff read" on public.daycare_closing_alerts for select to authenticated
  using (is_facility_staff(facility_id));
revoke insert, update, delete on public.daycare_closing_alerts from anon, authenticated;
grant select on public.daycare_closing_alerts to authenticated;

-- Runs every 15 minutes. From 15 minutes after closing (up to 4 hours after), once a day per
-- daycare: an in-app alert to the director, office and teachers naming how many are still in.
create or replace function public.daycare_closing_check()
returns int language plpgsql security definer set search_path = public as $$
declare f record; v_day date := daycare_today(); v_now time := (now() at time zone 'America/Chicago')::time;
        v_kids text[]; n int := 0;
begin
  for f in select s.facility_id, s.closes_at, fac.name from daycare_checkin_settings s join facilities fac on fac.id = s.facility_id
            where s.closes_at is not null
              and v_now >= s.closes_at + interval '15 minutes' and v_now < s.closes_at + interval '4 hours'
              and not exists (select 1 from daycare_closing_alerts a where a.facility_id = s.facility_id and a.day = v_day)
  loop
    select array_agg(coalesce(c.preferred_name, c.name) order by c.name) into v_kids
      from (select distinct on (k.child_id) k.child_id, k.status from checkins k
             where k.facility_id = f.facility_id and k.checked_at >= (v_day::timestamp at time zone 'America/Chicago')
             order by k.child_id, k.checked_at desc) last
      join children c on c.id = last.child_id
     where last.status = 'in';
    if coalesce(array_length(v_kids, 1), 0) = 0 then continue; end if;
    insert into daycare_closing_alerts (facility_id, day, children) values (f.facility_id, v_day, array_length(v_kids, 1));
    insert into notifications (user_id, type, title, body, read, data)
    select distinct s.user_id, 'daycare_closing',
           array_length(v_kids, 1) || case when array_length(v_kids, 1) = 1 then ' child is' else ' children are' end || ' still checked in',
           'Past closing at ' || f.name || ': ' || array_to_string(v_kids[1:6], ', ')
             || case when array_length(v_kids, 1) > 6 then ' and ' || (array_length(v_kids, 1) - 6) || ' more' else '' end
             || '. Check them out or fix the record in Attendance.',
           false, jsonb_build_object('facility_id', f.facility_id)
      from facility_staff s
     where s.facility_id = f.facility_id and s.status = 'active' and s.user_id is not null
       and s.role in ('director', 'office', 'teacher');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.daycare_closing_check() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('daycare-closing-check') where exists (select 1 from cron.job where jobname = 'daycare-closing-check');
  perform cron.schedule('daycare-closing-check', '*/15 * * * *', 'select public.daycare_closing_check()');
end $$;
