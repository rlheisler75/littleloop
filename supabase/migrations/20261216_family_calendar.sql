-- Family calendar (part 2 of the home screen).
--   family_events          : the family's own events (all-day or timed, optional repeat, who's in it).
--   family_calendar_feeds  : linked outside calendars (Google Calendar's private iCal address).
--                            The address is a secret: only parents/members read it, and the
--                            family-calendar-feed Edge Function fetches it server-side and returns
--                            only event titles, times and places.
create table if not exists public.family_events (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  title        text not null check (char_length(trim(title)) between 1 and 120),
  all_day      boolean not null default false,
  start_date   date not null,
  start_time   time,
  end_date     date,
  end_time     time,
  repeat       text not null default 'none' check (repeat in ('none', 'weekly', 'monthly', 'yearly')),
  repeat_until date,
  people       uuid[] not null default '{}' check (cardinality(people) <= 20),   -- family_chore_people ids
  location     text check (char_length(location) <= 200),
  notes        text check (char_length(notes) <= 500),
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint family_events_time check (all_day or start_time is not null),
  constraint family_events_order check (end_date is null or end_date >= start_date),
  constraint family_events_until check (repeat_until is null or repeat_until >= start_date)
);
create index if not exists family_events_family_date on public.family_events (family_id, start_date);

create table if not exists public.family_calendar_feeds (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families(id) on delete cascade,
  name       text not null check (char_length(trim(name)) between 1 and 60),
  url        text not null check (char_length(url) <= 1000 and url ~* '^(https|webcal)://'),
  color      text not null default '#2563C9' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  person_id  uuid references public.family_chore_people(id) on delete set null,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists family_calendar_feeds_family on public.family_calendar_feeds (family_id);

-- People on an event or feed must be on this family's chart.
create or replace function public.family_events_stamp()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' then
    new.family_id := old.family_id; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  if exists (select 1 from unnest(new.people) p where not exists
               (select 1 from family_chore_people where id = p and family_id = new.family_id)) then
    raise exception 'Everyone on an event must be on this family''s chart.' using errcode = '42501';
  end if;
  new.people := array(select distinct unnest(new.people));
  new.title := trim(new.title);
  if new.all_day then new.start_time := null; new.end_time := null; end if;
  if new.repeat = 'none' then new.repeat_until := null; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_family_events_stamp on public.family_events;
create trigger trg_family_events_stamp before insert or update on public.family_events
  for each row execute function public.family_events_stamp();

create or replace function public.family_calendar_feeds_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' then new.family_id := old.family_id; new.created_at := old.created_at; end if;
  if new.person_id is not null and not exists (select 1 from family_chore_people where id = new.person_id and family_id = new.family_id) then
    raise exception 'That person isn''t on this family''s chart.' using errcode = '42501';
  end if;
  new.url := trim(new.url);
  return new;
end $$;
drop trigger if exists trg_family_calendar_feeds_guard on public.family_calendar_feeds;
create trigger trg_family_calendar_feeds_guard before insert or update on public.family_calendar_feeds
  for each row execute function public.family_calendar_feeds_guard();

alter table public.family_events enable row level security;
alter table public.family_calendar_feeds enable row level security;
drop policy if exists family_events_parents on public.family_events;
create policy family_events_parents on public.family_events for all to authenticated
  using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
drop policy if exists family_calendar_feeds_parents on public.family_calendar_feeds;
create policy family_calendar_feeds_parents on public.family_calendar_feeds for all to authenticated
  using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
revoke all on public.family_events, public.family_calendar_feeds from anon;
grant select, insert, update, delete on public.family_events, public.family_calendar_feeds to authenticated;
