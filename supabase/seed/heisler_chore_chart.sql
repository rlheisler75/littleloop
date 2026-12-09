-- One-time import: Robert's family chore chart (built first as a Claude page, 2026-12-09) into
-- The Heisler Family on Littleloop. Safe to run once; it stops if the family already has a chart.
-- Rotating chores list "week A" person first; rotate_offset 1 makes week A = the week of Dec 7, 2026.
do $$
declare
  fam uuid := 'de7ca5ee-7955-4029-b0f7-8afa27a406df';
  r uuid; l uuid; e uuid; s uuid; o uuid;
  cook uuid;
begin
  if exists (select 1 from family_chore_people where family_id = fam) then
    raise exception 'The Heisler Family already has a chore chart; nothing imported.';
  end if;

  insert into family_chore_people (family_id, name, color, member_id, sort) values (fam, 'Robert', '#2563C9', '5a29b9f9-a24d-4e85-b44e-22f53c52f698', 0) returning id into r;
  insert into family_chore_people (family_id, name, color, member_id, sort) values (fam, 'Liz', '#0C9A86', '53cbbc20-cc43-4a69-b305-e92ed95992c5', 1) returning id into l;
  insert into family_chore_people (family_id, name, color, member_id, sort) values (fam, 'Emma', '#7A4FD8', 'f2eb9cc4-c785-411d-923d-84ea55bc6653', 2) returning id into e;
  insert into family_chore_people (family_id, name, color, sort) values (fam, 'Scarlett', '#E0314B', 3) returning id into s;
  insert into family_chore_people (family_id, name, color, child_id, sort, sticker_chart) values (fam, 'Oliver', '#F07A1F', 'a88f3060-97db-423a-9b3d-27eb4f952003', 4, true) returning id into o;
  update family_chore_people set in_prize = false where id = o;   -- Oliver gets a treat instead

  insert into family_chore_settings (family_id, stars_on, tiers, season_prize_on, season_prize, stickers_on) values (fam, true,
    '[{"pct":70,"reward":"Pick the Saturday movie or game"},{"pct":90,"reward":"Extra hour of screen time on the weekend"},{"pct":100,"reward":"A treat or $5"}]',
    true, 'Pick the family outing', true);

  -- Cook dinner first, so the cleanup chores can point at it ("the cook skips cleanup").
  insert into family_chores (family_id, title, note, stars, schedule, assign, weekday_people, rotate_offset, sort)
  values (fam, 'Cook dinner', 'Menu planned together on Sunday', 1, 'daily', 'weekday',
    jsonb_build_object('0', jsonb_build_array(l), '1', jsonb_build_array(r), '2', jsonb_build_array(s, e), '3', jsonb_build_array(r),
                       '4', jsonb_build_array(e, s), '5', jsonb_build_array(r), '6', jsonb_build_array(l)), 1, 0)
  returning id into cook;

  insert into family_chores (family_id, title, note, stars, schedule, assign, people, rotate_offset, not_same_as, twice_daily, seasons, days, every_months, icon, sort) values
  -- Daily
  (fam, 'Toys in the bin before bed', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{}', '{}', 2, '🧸', 1),
  (fam, 'Dirty clothes in the hamper', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{}', '{}', 2, '🧺', 2),
  (fam, 'Brush teeth', 'With a grown-up', 1, 'daily', 'fixed', array[o], 0, null, true, '{}', '{}', 2, '🦷', 3),
  (fam, 'Boots and mittens by the door', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{winter}', '{}', 2, '👢', 4),
  (fam, 'Bring yard toys in', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{spring}', '{}', 2, '🧩', 5),
  (fam, 'Water the flowers', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{summer}', '{}', 2, '💧', 6),
  (fam, 'Help rake leaves', 'With a grown-up helping', 1, 'daily', 'fixed', array[o], 0, null, false, '{fall}', '{}', 2, '🍂', 7),
  (fam, 'Make bed', null, 1, 'daily', 'fixed', array[s], 0, null, false, '{}', '{}', 2, '🛏️', 8),
  (fam, 'Brush teeth', null, 1, 'daily', 'fixed', array[s], 0, null, true, '{}', '{}', 2, '🦷', 9),
  (fam, 'Make bed', null, 1, 'daily', 'fixed', array[e], 0, null, false, '{}', '{}', 2, '🛏️', 10),
  (fam, 'Wipe counters after dinner', null, 1, 'daily', 'rotate', array[s, e], 1, cook, false, '{}', '{}', 2, '🧽', 11),
  (fam, 'Clear table and load dishwasher', null, 1, 'daily', 'rotate', array[e, s], 1, cook, false, '{}', '{}', 2, '🍽️', 12),
  (fam, 'Unload the dishwasher', 'Morning', 1, 'daily', 'fixed', array[r], 0, null, false, '{}', '{}', 2, '🍽️', 13),
  (fam, 'Kitchen trash out when full', null, 1, 'daily', 'fixed', array[r], 0, null, false, '{}', '{}', 2, '🗑️', 14),
  -- Sunday family time (everyone)
  (fam, 'Sunday family time: 20-minute tidy + pick a dinner for the menu', null, 1, 'days', 'fixed', array[r], 0, null, false, '{}', '{0}', 2, '🧹', 15),
  (fam, 'Sunday family time: 20-minute tidy + pick a dinner for the menu', null, 1, 'days', 'fixed', array[l], 0, null, false, '{}', '{0}', 2, '🧹', 16),
  (fam, 'Sunday family time: 20-minute tidy + pick a dinner for the menu', null, 1, 'days', 'fixed', array[e], 0, null, false, '{}', '{0}', 2, '🧹', 17),
  (fam, 'Sunday family time: 20-minute tidy + pick a dinner for the menu', null, 1, 'days', 'fixed', array[s], 0, null, false, '{}', '{0}', 2, '🧹', 18),
  (fam, 'Sunday family tidy', 'With a grown-up helping', 1, 'days', 'fixed', array[o], 0, null, false, '{}', '{0}', 2, '🧹', 19),
  -- Weekly: the girls' 6 shared chores, 3 each, swapping every Monday
  (fam, 'Sweep and mop den and office', null, 2, 'weekly', 'rotate', array[s, e], 1, null, false, '{}', '{}', 2, '🧹', 20),
  (fam, 'Dust the common rooms', null, 2, 'weekly', 'rotate', array[s, e], 1, null, false, '{}', '{}', 2, '✨', 21),
  (fam, 'Clean living room windows', null, 2, 'weekly', 'rotate', array[s, e], 1, null, false, '{}', '{}', 2, '✨', 22),
  (fam, 'Sweep and mop living room and hallways', null, 2, 'weekly', 'rotate', array[e, s], 1, null, false, '{}', '{}', 2, '🧹', 23),
  (fam, 'Trash and recycling to the curb', 'Goes out Tuesday morning', 2, 'weekly', 'rotate', array[e, s], 1, null, false, '{}', '{}', 2, '🗑️', 24),
  (fam, 'Clean den doors', null, 2, 'weekly', 'rotate', array[e, s], 1, null, false, '{}', '{}', 2, '🚪', 25),
  -- Weekly: own jobs
  (fam, 'Clean own bathroom', null, 2, 'weekly', 'fixed', array[s], 0, null, false, '{}', '{}', 2, '🚽', 26),
  (fam, 'Clean own room', null, 2, 'weekly', 'fixed', array[s], 0, null, false, '{}', '{}', 2, '🧸', 27),
  (fam, 'Do own laundry', null, 2, 'weekly', 'fixed', array[s], 0, null, false, '{}', '{}', 2, '👕', 28),
  (fam, 'Clean own bathroom', null, 2, 'weekly', 'fixed', array[e], 0, null, false, '{}', '{}', 2, '🚽', 29),
  (fam, 'Clean own room', null, 2, 'weekly', 'fixed', array[e], 0, null, false, '{}', '{}', 2, '🧸', 30),
  (fam, 'Do own laundry', null, 2, 'weekly', 'fixed', array[e], 0, null, false, '{}', '{}', 2, '👕', 31),
  (fam, 'Grocery list and shopping', null, 2, 'weekly', 'fixed', array[l], 0, null, false, '{}', '{}', 2, '🛒', 32),
  (fam, 'Oliver''s laundry', null, 2, 'weekly', 'fixed', array[l], 0, null, false, '{}', '{}', 2, '🧺', 33),
  (fam, 'Clean the master bathroom', null, 2, 'weekly', 'rotate', array[l, r], 1, null, false, '{}', '{}', 2, '🛁', 34),
  (fam, 'Sweep and mop the kitchen floor', null, 2, 'weekly', 'fixed', array[r], 0, null, false, '{}', '{}', 2, '🧹', 35),
  (fam, 'Towels and sheets laundry', null, 2, 'weekly', 'fixed', array[r], 0, null, false, '{}', '{}', 2, '🧺', 36),
  (fam, 'Bills and errands', null, 2, 'weekly', 'fixed', array[r], 0, null, false, '{}', '{}', 2, '🚗', 37),
  -- Every 2 months, one person per week
  (fam, 'Clean and organize bedroom closet', null, 5, 'months', 'turns', array[r, l, e, s, o], 0, null, false, '{}', '{}', 2, '👕', 38),
  -- Outside, by season
  (fam, 'Shovel driveway and walks', 'After each snowfall', 3, 'weekly', 'rotate', array[r, e], 1, null, false, '{winter}', '{}', 2, '❄️', 40),
  (fam, 'Brush snow off the cars', 'Before school and work', 3, 'weekly', 'rotate', array[e, r], 1, null, false, '{winter}', '{}', 2, '🚗', 41),
  (fam, 'Salt the front steps', null, 3, 'weekly', 'fixed', array[s], 0, null, false, '{winter}', '{}', 2, '⛄', 42),
  (fam, 'Rake and clean the flower beds', null, 3, 'weekly', 'fixed', array[r], 0, null, false, '{spring}', '{}', 2, '🌱', 43),
  (fam, 'Pick up sticks before mowing', null, 3, 'weekly', 'fixed', array[s], 0, null, false, '{spring}', '{}', 2, '🌱', 44),
  (fam, 'Mow the yard', null, 3, 'weekly', 'rotate', array[e, r], 1, null, false, '{spring,summer}', '{}', 2, '🌱', 45),
  (fam, 'Trim edges and weed-eat', null, 3, 'weekly', 'rotate', array[r, e], 1, null, false, '{summer}', '{}', 2, '🌱', 46),
  (fam, 'Weed and water the garden', null, 3, 'weekly', 'rotate', array[l, s], 1, null, false, '{summer}', '{}', 2, '🌻', 47),
  (fam, 'Rake leaves', null, 3, 'weekly', 'rotate', array[s, e], 1, null, false, '{fall}', '{}', 2, '🍂', 48),
  (fam, 'Mow the yard', null, 3, 'weekly', 'rotate', array[r, e], 1, null, false, '{fall}', '{}', 2, '🌱', 49),
  (fam, 'Clear the gutters', null, 3, 'weekly', 'fixed', array[r], 0, null, false, '{fall}', '{}', 2, '🍂', 50);
end $$;
