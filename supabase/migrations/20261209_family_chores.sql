-- Family chores (step 1): people, chores with rotations, check-offs, and private chore links.
-- Parents (family admin/member) manage everything. Kids have no accounts: each person can get a
-- private link (?chores=<token>), optionally with a 4-digit PIN, that only reads the family's chore
-- list and checks off that person's own chores through the two security-definer RPCs at the end.

-- ── People on the chore chart ──────────────────────────────────────────────
create table public.family_chore_people (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  name            text not null check (length(trim(name)) between 1 and 40),
  color           text not null default '#8B78D4' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  child_id        uuid references public.children(id) on delete set null,
  member_id       uuid references public.members(id) on delete set null,
  sort            int not null default 0,
  active          boolean not null default true,
  link_token      uuid unique,                  -- null = no private link
  pin_hash        text,                         -- bcrypt of the 4-digit PIN; null = no PIN
  pin_fails       int not null default 0,
  pin_locked_until timestamptz,
  created_at      timestamptz not null default now()
);
create index on public.family_chore_people (family_id);

-- ── Chores ─────────────────────────────────────────────────────────────────
--  schedule: daily | days (daily, only on `days` weekdays 0=Sun..6=Sat) | weekly | months (turns:
--            one person per week, everyone once every `every_months` months)
--  assign:   fixed (people[1]) | rotate (people take turns week by week) |
--            weekday (weekday_people {"0":[ids],..}; several on one day take turns week by week) |
--            turns (schedule = months)
--  not_same_as: if this chore's person is also doing that chore that day, the next person takes it.
create table public.family_chores (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  title           text not null check (length(trim(title)) between 1 and 80),
  note            text check (length(note) <= 200),
  stars           int not null default 1 check (stars between 0 and 20),
  schedule        text not null default 'daily' check (schedule in ('daily', 'days', 'weekly', 'months')),
  days            int[] not null default '{}',
  every_months    int not null default 2 check (every_months between 1 and 12),
  seasons         text[] not null default '{}' check (seasons <@ array['winter', 'spring', 'summer', 'fall']),
  assign          text not null default 'fixed' check (assign in ('fixed', 'rotate', 'weekday', 'turns')),
  people          uuid[] not null default '{}',
  weekday_people  jsonb not null default '{}'::jsonb,
  rotate_offset   int not null default 0,
  not_same_as     uuid references public.family_chores(id) on delete set null,
  twice_daily     boolean not null default false,
  sort            int not null default 0,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on public.family_chores (family_id);

-- ── Check-offs ─────────────────────────────────────────────────────────────
-- period_key: the day (YYYY-MM-DD) for daily chores, that week's Monday for weekly/turns chores.
-- slot: 0, or 1 for the second (PM) box of a twice-a-day chore.
create table public.family_chore_checks (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families(id) on delete cascade,
  chore_id        uuid not null references public.family_chores(id) on delete cascade,
  person_id       uuid not null references public.family_chore_people(id) on delete cascade,
  period_key      date not null,
  slot            smallint not null default 0 check (slot in (0, 1)),
  done_at         timestamptz not null default now(),
  done_by         uuid default auth.uid(),      -- null when checked through a private link
  via_link        boolean not null default false,
  unique (chore_id, period_key, slot)
);
create index on public.family_chore_checks (family_id, period_key);

-- A check's chore and person must belong to the check's family.
create or replace function public.family_chore_check_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from family_chores where id = new.chore_id and family_id = new.family_id)
     or not exists (select 1 from family_chore_people where id = new.person_id and family_id = new.family_id) then
    raise exception 'chore and person must belong to this family';
  end if;
  return new;
end $$;
create trigger family_chore_check_guard before insert or update on public.family_chore_checks
  for each row execute function public.family_chore_check_guard();

-- people[] / weekday_people / not_same_as must point inside the same family.
create or replace function public.family_chore_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare ids uuid[];
begin
  select coalesce(array_agg(distinct v::uuid), '{}') into ids
    from jsonb_each(new.weekday_people) e, jsonb_array_elements_text(e.value) v;
  ids := ids || new.people;
  if exists (select 1 from unnest(ids) p where not exists
              (select 1 from family_chore_people where id = p and family_id = new.family_id)) then
    raise exception 'chore people must belong to this family';
  end if;
  if new.not_same_as is not null and (new.not_same_as = new.id or not exists
       (select 1 from family_chores where id = new.not_same_as and family_id = new.family_id)) then
    raise exception 'linked chore must belong to this family';
  end if;
  return new;
end $$;
create trigger family_chore_guard before insert or update on public.family_chores
  for each row execute function public.family_chore_guard();

-- ── RLS: family parents (admin/member) only ────────────────────────────────
alter table public.family_chore_people enable row level security;
alter table public.family_chores enable row level security;
alter table public.family_chore_checks enable row level security;

create policy chore_people_parents on public.family_chore_people for all to authenticated
  using (is_family_parent(family_id)) with check (is_family_parent(family_id));
create policy chores_parents on public.family_chores for all to authenticated
  using (is_family_parent(family_id)) with check (is_family_parent(family_id));
create policy chore_checks_parents on public.family_chore_checks for all to authenticated
  using (is_family_parent(family_id)) with check (is_family_parent(family_id));

revoke all on public.family_chore_people, public.family_chores, public.family_chore_checks from anon;
-- The PIN hash and lockout fields are never sent to the browser.
revoke select on public.family_chore_people from authenticated;
grant select (id, family_id, name, color, child_id, member_id, sort, active, link_token, created_at)
  on public.family_chore_people to authenticated;
revoke update on public.family_chore_people from authenticated;
grant update (name, color, child_id, member_id, sort, active, link_token) on public.family_chore_people to authenticated;

-- ── PIN: parents set or clear it (stored as a bcrypt hash) ─────────────────
create or replace function public.set_chore_pin(p_person uuid, p_pin text)
returns void language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare fam uuid;
begin
  select family_id into fam from family_chore_people where id = p_person;
  if fam is null or not is_family_parent(fam) then raise exception 'not allowed'; end if;
  if p_pin is not null and p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be 4 digits'; end if;
  update family_chore_people
     set pin_hash = case when p_pin is null then null else crypt(p_pin, gen_salt('bf')) end,
         pin_fails = 0, pin_locked_until = null
   where id = p_person;
end $$;

-- Which people have a PIN (without exposing the hash).
create or replace function public.chore_pins_set(p_family uuid)
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select id from family_chore_people where family_id = p_family and pin_hash is not null and is_family_parent(p_family)
$$;

-- ── Private links (no account) ─────────────────────────────────────────────
-- Checks the token and PIN. Returns an error code instead of raising, so a wrong PIN's failed-attempt
-- count is saved (a raise would roll it back). 5 wrong PINs lock the link for 15 minutes.
create or replace function public.chore_link_person(p_token uuid, p_pin text, out person public.family_chore_people, out err text)
language plpgsql security definer set search_path to 'public', 'extensions' as $$
begin
  select * into person from family_chore_people where link_token = p_token and active;
  if person.id is null then err := 'link_not_found'; person := null; return; end if;
  if person.pin_hash is not null then
    if person.pin_locked_until is not null and person.pin_locked_until > now() then err := 'pin_locked'; person := null; return; end if;
    if p_pin is null or p_pin = '' then err := 'pin_required'; person := null; return; end if;
    if crypt(p_pin, person.pin_hash) <> person.pin_hash then
      update family_chore_people
         set pin_fails = case when pin_locked_until is not null then 1 else pin_fails + 1 end,
             pin_locked_until = case when pin_locked_until is null and pin_fails + 1 >= 5 then now() + interval '15 minutes' end
       where id = person.id;
      err := 'pin_wrong'; person := null; return;
    end if;
    if person.pin_fails > 0 then update family_chore_people set pin_fails = 0, pin_locked_until = null where id = person.id; end if;
  end if;
end $$;

-- Everything a link page needs: who it is, the family's people (names/colours), active chores,
-- and check-offs from three weeks back to one week ahead. {error: code} when the link/PIN fails.
create or replace function public.chore_link_board(p_token uuid, p_pin text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record; p family_chore_people; e text; fam_name text;
begin
  select * into r from chore_link_person(p_token, p_pin); p := r.person; e := r.err;
  if e is not null then return jsonb_build_object('error', e); end if;
  select name into fam_name from families where id = p.family_id;
  return jsonb_build_object(
    'me', jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color),
    'family', fam_name,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'sort', sort, 'active', active) order by sort, name), '[]')
                 from family_chore_people where family_id = p.family_id),
    'chores', (select coalesce(jsonb_agg(to_jsonb(c) - 'family_id' - 'created_at' order by c.sort, c.title), '[]')
                 from family_chores c where c.family_id = p.family_id and c.active),
    'checks', (select coalesce(jsonb_agg(jsonb_build_object('chore_id', chore_id, 'person_id', person_id, 'period_key', period_key, 'slot', slot)), '[]')
                 from family_chore_checks where family_id = p.family_id
                  and period_key between current_date - 21 and current_date + 7)
  );
end $$;

-- Check or uncheck one of the link person's own chores: the person must be one of the chore's
-- people and the date close to today. Returns null when done, else an error code.
create or replace function public.chore_link_toggle(p_token uuid, p_pin text, p_chore uuid, p_period date, p_slot int, p_done boolean)
returns text language plpgsql security definer set search_path to 'public' as $$
declare r record; p family_chore_people; e text; c family_chores; cands uuid[];
begin
  select * into r from chore_link_person(p_token, p_pin); p := r.person; e := r.err;
  if e is not null then return e; end if;
  select * into c from family_chores where id = p_chore and family_id = p.family_id and active;
  if c.id is null then return 'chore_not_found'; end if;
  select coalesce(array_agg(distinct v::uuid), '{}') into cands
    from jsonb_each(c.weekday_people) x, jsonb_array_elements_text(x.value) v;
  cands := cands || c.people;
  if not (p.id = any(cands)) then return 'not_your_chore'; end if;
  if p_period not between current_date - 8 and current_date + 2 then return 'date_out_of_range'; end if;
  if p_slot not in (0, 1) then return 'bad_slot'; end if;
  if p_done then
    insert into family_chore_checks (family_id, chore_id, person_id, period_key, slot, done_by, via_link)
    values (p.family_id, p_chore, p.id, p_period, p_slot, null, true)
    on conflict (chore_id, period_key, slot) do nothing;
  else
    delete from family_chore_checks where chore_id = p_chore and period_key = p_period and slot = p_slot and person_id = p.id;
  end if;
  return null;
end $$;

revoke execute on function public.chore_link_person(uuid, text), public.family_chore_guard(), public.family_chore_check_guard() from anon, authenticated, public;
revoke execute on function public.set_chore_pin(uuid, text), public.chore_pins_set(uuid) from anon, public;
grant execute on function public.set_chore_pin(uuid, text), public.chore_pins_set(uuid) to authenticated;
grant execute on function public.chore_link_board(uuid, text), public.chore_link_toggle(uuid, text, uuid, date, int, boolean) to anon, authenticated;
