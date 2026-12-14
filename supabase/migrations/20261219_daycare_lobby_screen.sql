-- Totter gap G (part 1): a lobby TV for the daycare at a private address (?lobby=<token>), no sign-in.
-- Shows the daycare's name, clock, weather, today's menu (only from weeks the kitchen shared with
-- families), whole-daycare announcements and a welcome message. Never children's names, photos,
-- rooms' headcounts or anything from a room-only announcement: visitors see the lobby.
create table if not exists public.facility_lobby_screens (
  id                 uuid primary key default gen_random_uuid(),
  facility_id        uuid not null references public.facilities(id) on delete cascade,
  name               text not null default 'Lobby' check (char_length(btrim(name)) between 1 and 60),
  token              uuid not null unique default gen_random_uuid(),
  zip                text check (zip ~ '^[0-9]{5}$'),
  welcome            text check (welcome is null or char_length(welcome) <= 200),
  show_menu          boolean not null default true,
  show_announcements boolean not null default true,
  announcement_days  smallint not null default 14 check (announcement_days between 1 and 60),
  dim_from           time default '19:00',
  dim_to             time default '06:00',
  active             boolean not null default true,
  last_seen_at       timestamptz,
  created_at         timestamptz not null default now()
);
create index if not exists facility_lobby_screens_facility on public.facility_lobby_screens (facility_id);

create or replace function public.facility_lobby_screens_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.facility_id := old.facility_id; new.created_at := old.created_at;
    if new.last_seen_at is distinct from old.last_seen_at and current_setting('littleloop.lobby_rpc', true) is distinct from 'on' then
      new.last_seen_at := old.last_seen_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_facility_lobby_screens_guard on public.facility_lobby_screens;
create trigger trg_facility_lobby_screens_guard before insert or update on public.facility_lobby_screens
  for each row execute function public.facility_lobby_screens_guard();

alter table public.facility_lobby_screens enable row level security;
drop policy if exists "lobby screens: managers" on public.facility_lobby_screens;
create policy "lobby screens: managers" on public.facility_lobby_screens for all to authenticated
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));
revoke all on public.facility_lobby_screens from anon;
grant select, insert, update, delete on public.facility_lobby_screens to authenticated;

-- Everything the lobby shows. Menus: a day back to a week ahead (the screen picks "today" in its own
-- time zone), from shared weeks only.
create or replace function public.facility_lobby_board(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s facility_lobby_screens; f facilities; d date := current_date;
begin
  select * into s from facility_lobby_screens where token = p_token and active;
  if s.id is null then return jsonb_build_object('error', 'screen_not_found'); end if;
  select * into f from facilities where id = s.facility_id;
  if s.last_seen_at is null or s.last_seen_at < now() - interval '5 minutes' then
    perform set_config('littleloop.lobby_rpc', 'on', true);
    update facility_lobby_screens set last_seen_at = now() where id = s.id;
    perform set_config('littleloop.lobby_rpc', 'off', true);
  end if;
  return jsonb_build_object(
    'screen', jsonb_build_object('name', s.name, 'zip', coalesce(s.zip, case when f.zip ~ '^[0-9]{5}' then left(f.zip, 5) end),
                                 'welcome', s.welcome, 'dim_from', s.dim_from, 'dim_to', s.dim_to),
    'facility', jsonb_build_object('name', f.name, 'phone', f.phone),
    'menus', case when s.show_menu then (
      select coalesce(jsonb_agg(jsonb_build_object('day', m.day, 'meal', m.meal,
                                  'foods', (select coalesce(jsonb_agg(x->>'name'), '[]') from jsonb_array_elements(m.foods) x),
                                  'note', m.note) order by m.day, m.meal), '[]')
        from daycare_menus m
       where m.facility_id = s.facility_id and m.day between d - 1 and d + 7
         and exists (select 1 from daycare_menu_weeks w where w.facility_id = m.facility_id
                        and w.week_start = daycare_week_start(m.day) and w.shared_at is not null))
      else '[]'::jsonb end,
    'announcements', case when s.show_announcements then (
      select coalesce(jsonb_agg(jsonb_build_object('title', a.title, 'body', left(a.body, 400), 'important', a.important, 'at', a.created_at)
                                order by a.important desc, a.created_at desc), '[]')
        from (select * from daycare_announcements
               where facility_id = s.facility_id and (classroom_ids is null or cardinality(classroom_ids) = 0)
                 and created_at > now() - make_interval(days => s.announcement_days)
               order by created_at desc limit 8) a)
      else '[]'::jsonb end
  );
end $$;
revoke execute on function public.facility_lobby_board(uuid) from public;
grant execute on function public.facility_lobby_board(uuid) to anon, authenticated;
