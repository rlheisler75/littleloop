-- Classroom ratios and group size (Robert, 2026-12-15: Missouri licensing items).
-- Missouri 5 CSR 25-500.112 (eff. Jan 30, 2024) sets both a staff/child ratio and a maximum group size,
-- and which row applies depends on the ages of the children in the group. Each room can now:
--   max_group   the most children allowed in the group (null = not checked)
--   ratio_mode  'fixed'    use the room's own ratio and max_group
--               'mo_chart' work both out from the ages of the children checked in (the app applies
--                          Missouri's chart; children without a birth date fall back to the room's own numbers)
alter table public.classrooms
  add column if not exists max_group  integer check (max_group is null or max_group between 1 and 200),
  add column if not exists ratio_mode text not null default 'fixed' check (ratio_mode in ('fixed', 'mo_chart'));
