-- Family dinner menu (part 1 of the home screen): one row per family, day and meal.
-- Parents and members (is_family_parent) plan it; the home screen (part 3) will read it by token.
create table if not exists public.family_meals (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  meal_date   date not null,
  slot        text not null default 'dinner' check (slot in ('breakfast', 'lunch', 'dinner')),
  title       text not null check (char_length(trim(title)) between 1 and 120),
  notes       text check (char_length(notes) <= 300),
  recipe_url  text check (recipe_url is null or (char_length(recipe_url) <= 500 and recipe_url ~* '^https?://')),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (family_id, meal_date, slot)
);
create index if not exists family_meals_family_date on public.family_meals (family_id, meal_date);

create or replace function public.family_meals_stamp()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    new.family_id := old.family_id; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  new.title := trim(new.title);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_family_meals_stamp on public.family_meals;
create trigger trg_family_meals_stamp before insert or update on public.family_meals
  for each row execute function public.family_meals_stamp();

alter table public.family_meals enable row level security;
drop policy if exists family_meals_parents on public.family_meals;
create policy family_meals_parents on public.family_meals for all to authenticated
  using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
revoke all on public.family_meals from anon;
grant select, insert, update, delete on public.family_meals to authenticated;

-- Menu settings: which day the menu week starts (0 = Sunday ... 6 = Saturday) and which chore
-- says who cooks each night (shown on each day of the menu).
alter table public.family_chore_settings
  add column if not exists meal_week_start smallint not null default 6 check (meal_week_start between 0 and 6),
  add column if not exists cook_chore_id uuid references public.family_chores(id) on delete set null;
