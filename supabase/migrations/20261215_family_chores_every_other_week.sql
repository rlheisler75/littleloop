-- Family chores: "every other week". week_parity null = every week; 0 or 1 = only in weeks whose
-- week number (Monday-based, counted from Monday 2024-01-01, same as chores.js weekIndex) is even / odd.
alter table public.family_chores
  add column if not exists week_parity smallint check (week_parity in (0, 1));
