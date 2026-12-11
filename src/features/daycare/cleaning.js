// Cleaning checklists (phase 5B): starter lists, and when a task is due, done or overdue.
// Tables: daycare_clean_areas / daycare_clean_tasks / daycare_clean_logs (20261202_daycare_cleaning_5b.sql).
import { supabase } from '../../lib/supabase';
import { localDate, addDays } from './enrollment';

export const AREA_KINDS = [
  { id: 'infants',    label: 'Infant room',      icon: '🍼' },
  { id: 'toddlers',   label: 'Toddler room',     icon: '🧸' },
  { id: 'preschool',  label: 'Preschool room',   icon: '🎨' },
  { id: 'school_age', label: 'School-age room',  icon: '🎒' },
  { id: 'bathroom',   label: 'Bathrooms',        icon: '🚽' },
  { id: 'kitchen',    label: 'Kitchen',          icon: '🍎' },
  { id: 'nap',        label: 'Nap room',         icon: '😴' },
  { id: 'playground', label: 'Playground',       icon: '🛝' },
  { id: 'office',     label: 'Entry & office',   icon: '🚪' },
  { id: 'other',      label: 'Other',            icon: '🧽' },
];
export const kindOf = id => AREA_KINDS.find(k => k.id === id) || AREA_KINDS[AREA_KINDS.length - 1];

export const FREQUENCIES = [
  { id: 'each_use', label: 'After each use' },
  { id: 'meals',    label: 'Before & after meals' },
  { id: 'daily',    label: 'Daily' },
  { id: 'weekly',   label: 'Weekly' },
  { id: 'monthly',  label: 'Monthly' },
];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const isTally = t => t.frequency === 'each_use' || t.frequency === 'meals';
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
export function freqText(t) {
  if (t.frequency === 'weekly')  return `Weekly · ${WEEKDAYS[t.weekday ?? 5].slice(0, 3)}`;
  if (t.frequency === 'monthly') return `Monthly · ${ord(t.month_day ?? 1)}`;
  return FREQUENCIES.find(f => f.id === t.frequency)?.label || t.frequency;
}

// Common licensing items. Every state's rules differ, so these are only a starting point.
// [name, frequency, extra]
const FRI = 5;
const SANITIZER = ['Sanitizer solution mixed and tested', 'daily', { needs_reading: true, reading_unit: 'ppm' }];
export const STARTERS = {
  infants: [
    ['Diaper-changing table cleaned and sanitized', 'each_use'],
    ['High chairs cleaned and sanitized', 'each_use'],
    ['Tables cleaned and sanitized', 'meals'],
    ['Mouthed toys sanitized', 'daily'],
    ['Bottle prep area and sink cleaned', 'daily'],
    ['Floors swept and mopped', 'daily'],
    ['Trash and diaper pail emptied', 'daily'],
    SANITIZER,
    ['Crib sheets changed and washed', 'weekly', { weekday: FRI }],
    ['Cribs and mattresses sanitized', 'weekly', { weekday: FRI }],
    ['All toys sanitized', 'weekly', { weekday: FRI }],
  ],
  toddlers: [
    ['Diaper-changing table cleaned and sanitized', 'each_use'],
    ['Tables cleaned and sanitized', 'meals'],
    ['Mouthed toys sanitized', 'daily'],
    ['Sinks and faucets cleaned', 'daily'],
    ['Floors swept and mopped', 'daily'],
    ['Trash emptied', 'daily'],
    SANITIZER,
    ['Cots and mats sanitized', 'weekly', { weekday: FRI }],
    ['Nap linens washed', 'weekly', { weekday: FRI }],
    ['All toys sanitized', 'weekly', { weekday: FRI }],
  ],
  preschool: [
    ['Tables cleaned and sanitized', 'meals'],
    ['Sinks and faucets cleaned', 'daily'],
    ['Floors swept and mopped', 'daily'],
    ['Trash emptied', 'daily'],
    SANITIZER,
    ['Cots and mats sanitized', 'weekly', { weekday: FRI }],
    ['Nap linens washed', 'weekly', { weekday: FRI }],
    ['Toys and manipulatives sanitized', 'weekly', { weekday: FRI }],
    ['Dress-up clothes and soft toys washed', 'monthly', { month_day: 1 }],
  ],
  school_age: [
    ['Tables cleaned and sanitized', 'meals'],
    ['Floors swept and mopped', 'daily'],
    ['Trash emptied', 'daily'],
    ['Games and supplies wiped down', 'weekly', { weekday: FRI }],
  ],
  bathroom: [
    ['Potty chairs cleaned and sanitized', 'each_use'],
    ['Toilets and seats cleaned and disinfected', 'daily'],
    ['Sinks and faucets cleaned and disinfected', 'daily'],
    ['Floors mopped', 'daily'],
    ['Soap and paper towels restocked', 'daily'],
    ['Trash emptied', 'daily'],
  ],
  kitchen: [
    ['Counters and food prep surfaces cleaned and sanitized', 'meals'],
    ['Sinks cleaned', 'daily'],
    ['Floors swept and mopped', 'daily'],
    ['Trash emptied', 'daily'],
    SANITIZER,
    ['Fridge cleaned out and wiped', 'weekly', { weekday: FRI }],
  ],
  nap: [
    ['Floors swept and mopped', 'daily'],
    ['Cots and mats sanitized', 'weekly', { weekday: FRI }],
    ['Nap linens washed', 'weekly', { weekday: FRI }],
  ],
  playground: [
    ['Walk-through for hazards and trash', 'daily'],
    ['Sand and surfacing raked', 'weekly', { weekday: 1 }],
    ['Equipment wiped down and checked', 'monthly', { month_day: 1 }],
  ],
  office: [
    ['Door handles and light switches disinfected', 'daily'],
    ['Floors swept and mopped', 'daily'],
    ['Trash emptied', 'daily'],
  ],
  other: [],
};

const SHARED = [['Bathrooms', 'bathroom'], ['Kitchen', 'kitchen'], ['Playground', 'playground'], ['Entry & office', 'office']];

// A classroom's kind from its name / age group ("Infants", "6 wks – 12 mos", "Pre-K"...)
export function roomKind(room) {
  const s = `${room.name || ''} ${room.age_group || ''}`.toLowerCase();
  if (/infant|baby|babies|wks|weeks|mos\b|months/.test(s)) return 'infants';
  if (/toddler|twos|1\s*[-–]\s*2|18\s*m/.test(s)) return 'toddlers';
  if (/pre-?\s?school|pre-?k\b|threes|fours/.test(s)) return 'preschool';           // before "school" below
  if (/school|after|before|kinder|\b5\s*[-–]\s*12|\b6\b/.test(s)) return 'school_age';
  return 'preschool';
}

// Insert an area and its starter tasks (managers only; RLS checks).
export async function addArea(facilityId, { name, kind, classroom_id = null, starters = true, sort = 0 }) {
  const { data: area, error } = await supabase.from('daycare_clean_areas')
    .insert({ facility_id: facilityId, name, kind, classroom_id, sort }).select().single();
  if (error) return { error };
  if (starters && STARTERS[kind]?.length) {
    // Every row needs the same keys: in a bulk insert, a key missing from one row is sent as null, not the default
    const rows = STARTERS[kind].map(([n, frequency, extra = {}], i) => ({
      area_id: area.id, facility_id: facilityId, name: n, frequency, sort: i,
      weekday: null, month_day: null, needs_reading: false, reading_unit: null, ...extra,
    }));
    const { error: tErr } = await supabase.from('daycare_clean_tasks').insert(rows);
    if (tErr) {   // don't leave an empty area behind
      await supabase.from('daycare_clean_areas').delete().eq('id', area.id);
      return { error: tErr };
    }
  }
  return { area };
}

// First visit by a director/office: one area per classroom plus the shared areas, with starter tasks.
export async function seedCleaning(facilityId, rooms) {
  let sort = 0;
  for (const r of rooms) {
    const { error } = await addArea(facilityId, { name: r.name, kind: roomKind(r), classroom_id: r.id, sort: sort++ });
    if (error) return { error };
  }
  for (const [name, kind] of SHARED) {
    const { error } = await addArea(facilityId, { name, kind, sort: sort++ });
    if (error) return { error };
  }
  return {};
}

// ── Due / done / overdue ──────────────────────────────────────────────────────
const dow = iso => new Date(iso + 'T12:00:00').getDay();
export const isOpenDay = (iso, weekends) => weekends || ![0, 6].includes(dow(iso));

// The due date on or after `iso` (weekly: that weekday; monthly: that day of the month).
function nextDue(t, iso) {
  if (t.frequency === 'weekly') return addDays(iso, ((t.weekday ?? FRI) - dow(iso) + 7) % 7);
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10));
  const md = t.month_day ?? 1;
  if (d <= md) return `${iso.slice(0, 8)}${String(md).padStart(2, '0')}`;
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-${String(md).padStart(2, '0')}`;
}
function prevDue(t, due) {
  if (t.frequency === 'weekly') return addDays(due, -7);
  const y = Number(due.slice(0, 4)), m = Number(due.slice(5, 7));
  const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
  return `${py}-${String(pm).padStart(2, '0')}-${due.slice(8, 10)}`;
}

// For a weekly/monthly task: its current cycle (the days up to its next due date), whether it
// was done in that cycle, whether it's due today, and whether the last cycle was missed.
export function cycleStatus(t, logs, today = localDate()) {
  const due  = nextDue(t, today);
  const prev = prevDue(t, due);                 // last cycle ended here
  const start = addDays(prev, 1);               // this cycle: (prev, due]
  const mine = logs.filter(l => l.task_id === t.id).sort((a, b) => b.done_at.localeCompare(a.done_at));
  const doneLog = mine.find(l => l.done_on >= start && l.done_on <= today) || null;
  const prevStart = addDays(prevDue(t, prev), 1);
  const created = localDate(new Date(t.created_at));
  const missedLast = !doneLog && created <= prev && !mine.some(l => l.done_on >= prevStart && l.done_on <= prev);
  return { due, dueToday: due === today, doneLog, overdue: missedLast, lastDue: prev };
}

// Today's checklist numbers for a daycare: what's due today and how much is done, plus overdue.
export function summarize(tasks, todayLogs, cycleLogs, weekends, today = localDate()) {
  const open = isOpenDay(today, weekends);
  let due = 0, done = 0, overdue = 0;
  for (const t of tasks) {
    if (isTally(t)) continue;
    if (t.frequency === 'daily') {
      if (!open) continue;
      due++; if (todayLogs.some(l => l.task_id === t.id)) done++;
    } else {
      const s = cycleStatus(t, cycleLogs, today);
      if (s.overdue) overdue++;
      if (s.dueToday || (s.doneLog && s.doneLog.done_on === today)) { due++; if (s.doneLog) done++; }
    }
  }
  return { due, done, overdue, open };
}

// Everything the tab and the Today board need, in one go.
export async function loadCleaning(facilityId, today = localDate()) {
  const since = addDays(today, -70);                        // two monthly cycles back
  const [{ data: areas }, { data: tasks }, { data: logs }, { data: ks }] = await Promise.all([
    supabase.from('daycare_clean_areas').select('*').eq('facility_id', facilityId).eq('active', true).order('sort').order('created_at'),
    supabase.from('daycare_clean_tasks').select('*').eq('facility_id', facilityId).eq('active', true).order('sort').order('created_at'),
    supabase.from('daycare_clean_logs').select('id, task_id, done_on, done_at, done_by, done_by_name, reading, note')
      .eq('facility_id', facilityId).gte('done_on', since).order('done_at', { ascending: false }).limit(5000),
    supabase.from('daycare_kitchen_settings').select('weekends').eq('facility_id', facilityId).maybeSingle(),
  ]);
  const all = logs || [];
  const areaIds = new Set((areas || []).map(a => a.id));
  const t = (tasks || []).filter(x => areaIds.has(x.area_id));     // tasks of a removed area don't count
  const cycleIds = new Set(t.filter(x => x.frequency === 'weekly' || x.frequency === 'monthly').map(x => x.id));
  return {
    areas: areas || [], tasks: t, weekends: !!ks?.weekends,
    todayLogs: all.filter(l => l.done_on === today),
    yesterdayLogs: all.filter(l => l.done_on === addDays(today, -1)),
    cycleLogs: all.filter(l => cycleIds.has(l.task_id)),
  };
}

export const timeText = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const initials = name => String(name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 3).toUpperCase();
