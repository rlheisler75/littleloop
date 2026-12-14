-- Family home screen (part 3): a TV/tablet page at a private address (?screen=<token>) showing the
-- clock, weather, today's chores (tick off with the person's PIN when allowed), events, dinner and
-- the week ahead. No sign-in on the TV: the token is the key, so parents can make a new one any time.
--   family_screens            : parents/members manage them (row security).
--   family_screen_board(token): everything the screen shows (never PINs or calendar addresses).
--   family_screen_toggle(...) : tick/untick a chore from the screen, with the person's PIN if set.
-- Google events for the screen come from the family-calendar-feed Edge Function (screenToken mode).
create table if not exists public.family_screens (
  id             uuid primary key default gen_random_uuid(),
  family_id      uuid not null references public.families(id) on delete cascade,
  name           text not null default 'Home screen' check (char_length(trim(name)) between 1 and 60),
  token          uuid not null unique default gen_random_uuid(),
  zip            text check (zip ~ '^[0-9]{5}$'),
  allow_checkoff boolean not null default true,
  dim_from       time default '21:30',
  dim_to         time default '06:30',
  active         boolean not null default true,
  last_seen_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists family_screens_family on public.family_screens (family_id);

create or replace function public.family_screens_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.family_id := old.family_id; new.created_at := old.created_at;
    if new.last_seen_at is distinct from old.last_seen_at and current_setting('littleloop.screen_rpc', true) is distinct from 'on' then
      new.last_seen_at := old.last_seen_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_family_screens_guard on public.family_screens;
create trigger trg_family_screens_guard before insert or update on public.family_screens
  for each row execute function public.family_screens_guard();

alter table public.family_screens enable row level security;
drop policy if exists family_screens_parents on public.family_screens;
create policy family_screens_parents on public.family_screens for all to authenticated
  using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
revoke all on public.family_screens from anon;
grant select, insert, update, delete on public.family_screens to authenticated;

-- Everything the screen needs, for about a week back and two weeks ahead (the screen works out
-- "today" in its own time zone, so the server's date only needs to be close).
create or replace function public.family_screen_board(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s family_screens; fam uuid; d date := current_date;
begin
  select * into s from family_screens where token = p_token and active;
  if s.id is null then return jsonb_build_object('error', 'screen_not_found'); end if;
  fam := s.family_id;
  if s.last_seen_at is null or s.last_seen_at < now() - interval '5 minutes' then
    perform set_config('littleloop.screen_rpc', 'on', true);
    update family_screens set last_seen_at = now() where id = s.id;
    perform set_config('littleloop.screen_rpc', 'off', true);
  end if;
  return jsonb_build_object(
    'screen', jsonb_build_object('id', s.id, 'name', s.name, 'zip', s.zip, 'allow_checkoff', s.allow_checkoff,
                                 'dim_from', s.dim_from, 'dim_to', s.dim_to),
    'family', (select name from families where id = fam),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'sort', sort, 'active', active,
                                                            'has_pin', pin_hash is not null) order by sort, created_at), '[]')
                 from family_chore_people where family_id = fam),
    'chores', (select coalesce(jsonb_agg(to_jsonb(c) - 'family_id' - 'created_at' order by c.sort, c.title), '[]')
                 from family_chores c where c.family_id = fam and c.active),
    'checks', (select coalesce(jsonb_agg(jsonb_build_object('chore_id', chore_id, 'person_id', person_id, 'period_key', period_key, 'slot', slot)), '[]')
                 from family_chore_checks where family_id = fam and period_key between d - 9 and d + 9),
    'settings', (select jsonb_build_object('meal_week_start', meal_week_start, 'cook_chore_id', cook_chore_id, 'stars_on', stars_on)
                   from family_chore_settings where family_id = fam),
    'meals', (select coalesce(jsonb_agg(jsonb_build_object('meal_date', meal_date, 'slot', slot, 'title', title, 'notes', notes) order by meal_date), '[]')
                from family_meals where family_id = fam and meal_date between d - 2 and d + 15),
    'events', (select coalesce(jsonb_agg(to_jsonb(e) - 'family_id' - 'created_by' - 'created_at' - 'updated_at'), '[]')
                 from family_events e where e.family_id = fam and e.start_date <= d + 16
                  and (e.repeat <> 'none' or coalesce(e.end_date, e.start_date) >= d - 2)),
    'sitter_slots', (select coalesce(jsonb_agg(jsonb_build_object('id', sc.id, 'sitter_id', sc.sitter_id, 'day_of_week', sc.day_of_week,
                                                                  'start_time', sc.start_time, 'end_time', sc.end_time, 'label', sc.label, 'active', sc.active)), '[]')
                       from schedules sc where sc.family_id = fam and sc.active),
    'sitters', (select coalesce(jsonb_agg(jsonb_build_object('id', si.id, 'name', si.name)), '[]')
                  from sitters si where si.id in (select sitter_id from schedules where family_id = fam and active)),
    'feeds', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'person_id', person_id, 'active', active)), '[]')
                from family_calendar_feeds where family_id = fam and active)
  );
end $$;

-- Tick or untick a chore from the screen. Same rules as a private chore link: the person must be one
-- of the chore's people, the day close to today, and their PIN right (5 wrong = 15-minute lock).
-- Returns null when done, else an error code.
create or replace function public.family_screen_toggle(p_token uuid, p_person uuid, p_pin text, p_chore uuid, p_period date, p_slot int, p_done boolean)
returns text language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare s family_screens; p family_chore_people; c family_chores; cands uuid[];
begin
  select * into s from family_screens where token = p_token and active;
  if s.id is null then return 'screen_not_found'; end if;
  if not s.allow_checkoff then return 'checkoff_off'; end if;
  select * into p from family_chore_people where id = p_person and family_id = s.family_id and active;
  if p.id is null then return 'person_not_found'; end if;
  if p.pin_hash is not null then
    if p.pin_locked_until is not null and p.pin_locked_until > now() then return 'pin_locked'; end if;
    if p_pin is null or p_pin = '' then return 'pin_required'; end if;
    if crypt(p_pin, p.pin_hash) <> p.pin_hash then
      update family_chore_people
         set pin_fails = case when pin_locked_until is not null then 1 else pin_fails + 1 end,
             pin_locked_until = case when pin_locked_until is null and pin_fails + 1 >= 5 then now() + interval '15 minutes' end
       where id = p.id;
      return 'pin_wrong';
    end if;
    if p.pin_fails > 0 then update family_chore_people set pin_fails = 0, pin_locked_until = null where id = p.id; end if;
  end if;
  select * into c from family_chores where id = p_chore and family_id = s.family_id and active;
  if c.id is null then return 'chore_not_found'; end if;
  select coalesce(array_agg(distinct v::uuid), '{}') into cands
    from jsonb_each(c.weekday_people) x, jsonb_array_elements_text(x.value) v;
  cands := cands || c.people;
  if not (p.id = any(cands)) then return 'not_your_chore'; end if;
  if p_period not between current_date - 8 and current_date + 2 then return 'date_out_of_range'; end if;
  if p_slot not in (0, 1) then return 'bad_slot'; end if;
  if p_done then
    insert into family_chore_checks (family_id, chore_id, person_id, period_key, slot, done_by, via_link)
    values (s.family_id, p_chore, p.id, p_period, p_slot, null, true)
    on conflict (chore_id, period_key, slot) do nothing;
  else
    delete from family_chore_checks where chore_id = p_chore and period_key = p_period and slot = p_slot and person_id = p.id;
  end if;
  return null;
end $$;

revoke execute on function public.family_screen_board(uuid), public.family_screen_toggle(uuid, uuid, text, uuid, date, int, boolean) from public;
grant execute on function public.family_screen_board(uuid), public.family_screen_toggle(uuid, uuid, text, uuid, date, int, boolean) to anon, authenticated;
