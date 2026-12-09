-- Family chores, steps 2–3: optional stars & prizes, optional printable sticker charts.
-- One settings row per family; per-person switches (in the season prize race, has a sticker chart);
-- an optional picture (emoji) per chore for the sticker chart.

create table if not exists public.family_chore_settings (
  family_id uuid primary key references public.families(id) on delete cascade,
  stars_on boolean not null default false,
  tiers jsonb not null default '[{"pct":70,"reward":"Pick the Saturday movie or game"},{"pct":90,"reward":"Extra hour of screen time"},{"pct":100,"reward":"A treat"}]'::jsonb,
  season_prize_on boolean not null default false,
  season_prize text not null default 'Pick the family outing',
  stickers_on boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint fcs_tiers_array check (jsonb_typeof(tiers) = 'array' and jsonb_array_length(tiers) <= 6),
  constraint fcs_prize_len check (char_length(season_prize) <= 120)
);

alter table public.family_chore_settings enable row level security;
drop policy if exists fcs_parents on public.family_chore_settings;
create policy fcs_parents on public.family_chore_settings for all to authenticated
  using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
revoke all on public.family_chore_settings from anon;
grant select, insert, update, delete on public.family_chore_settings to authenticated;

alter table public.family_chore_people
  add column if not exists in_prize boolean not null default true,
  add column if not exists sticker_chart boolean not null default false;
grant select (in_prize, sticker_chart) on public.family_chore_people to authenticated;
grant update (in_prize, sticker_chart) on public.family_chore_people to authenticated;

alter table public.family_chores
  add column if not exists icon text;
alter table public.family_chores drop constraint if exists fc_icon_len;
alter table public.family_chores add constraint fc_icon_len check (icon is null or char_length(icon) <= 16);

-- The private-link board now also carries the family's star/prize settings, who is in the prize
-- race, and check-offs back to the start of the previous season (for the season standings).
create or replace function public.chore_link_board(p_token uuid, p_pin text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r record; p family_chore_people; e text; fam_name text; s family_chore_settings;
begin
  select * into r from chore_link_person(p_token, p_pin); p := r.person; e := r.err;
  if e is not null then return jsonb_build_object('error', e); end if;
  select name into fam_name from families where id = p.family_id;
  select * into s from family_chore_settings where family_id = p.family_id;
  return jsonb_build_object(
    'me', jsonb_build_object('id', p.id, 'name', p.name, 'color', p.color),
    'family', fam_name,
    'settings', case when s.family_id is null then null
                else jsonb_build_object('stars_on', s.stars_on, 'tiers', s.tiers, 'season_prize_on', s.season_prize_on, 'season_prize', s.season_prize) end,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'sort', sort, 'active', active, 'in_prize', in_prize) order by sort, name), '[]')
                 from family_chore_people where family_id = p.family_id),
    'chores', (select coalesce(jsonb_agg(to_jsonb(c) - 'family_id' - 'created_at' order by c.sort, c.title), '[]')
                 from family_chores c where c.family_id = p.family_id and c.active),
    'checks', (select coalesce(jsonb_agg(jsonb_build_object('chore_id', chore_id, 'person_id', person_id, 'period_key', period_key, 'slot', slot)), '[]')
                 from family_chore_checks where family_id = p.family_id
                  and period_key between current_date - 200 and current_date + 7)
  );
end $$;
