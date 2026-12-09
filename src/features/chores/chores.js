// Family chores: who does which chore when. Shared by the parent Chores tab and the private
// chore-link page, so both always agree. All dates are local calendar days (never toISOString).
import { supabase } from '../../lib/supabase';

export const SEASONS = [
  { id: 'winter', label: 'Winter', months: 'Dec–Feb' },
  { id: 'spring', label: 'Spring', months: 'Mar–May' },
  { id: 'summer', label: 'Summer', months: 'Jun–Aug' },
  { id: 'fall',   label: 'Fall',   months: 'Sep–Nov' },
];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first
export const COLORS = ['#F07A1F', '#E0314B', '#7A4FD8', '#0C9A86', '#2563C9', '#D6337F', '#5A9A1F', '#B07800', '#0E7490', '#6B7280'];
export const SCHEDULES = [
  { id: 'daily',  label: 'Every day' },
  { id: 'days',   label: 'Certain days' },
  { id: 'weekly', label: 'Once a week' },
  { id: 'months', label: 'Turns every few months' },
];

const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const noon = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); return x; };
export const today = () => noon(new Date());
export const addDays = (d, n) => { const x = noon(d); x.setDate(x.getDate() + n); return x; };
export const monday = d => addDays(d, -((d.getDay() + 6) % 7));
export const seasonOf = d => { const m = d.getMonth(); return m === 11 || m < 2 ? 'winter' : m < 5 ? 'spring' : m < 8 ? 'summer' : 'fall'; };

// Weeks counted from a fixed Monday, so "take turns week by week" is the same on every device.
const ANCHOR = new Date(2024, 0, 1, 12);
export const weekIndex = d => Math.round((monday(d) - ANCHOR) / (7 * 864e5));

export const isDaily = c => c.schedule === 'daily' || c.schedule === 'days';
export const periodOf = (c, d) => dayKey(isDaily(c) ? d : monday(d));
export const slotsOf = c => (isDaily(c) && c.twice_daily ? [0, 1] : [0]);
const pick = (list, i) => (list.length ? list[((i % list.length) + list.length) % list.length] : null);

// The people a chore can go to on this date, in turn order (only people still on the chart).
function candidates(c, d, active) {
  if (c.assign === 'weekday') return ((c.weekday_people || {})[d.getDay()] || []).filter(id => active.has(id));
  return (c.people || []).filter(id => active.has(id));
}

// "Turns every few months": the cycle starts on the first Monday of every Nth month (counted from
// Jan 2024); the first person has week 1 of the cycle, the next week 2, and so on. Nobody overlaps.
function turnsIndex(c, d) {
  const mon = monday(d);
  const n = Math.max(1, c.every_months || 1);
  const abs = (mon.getFullYear() - 2024) * 12 + mon.getMonth();
  const start = new Date(2024, abs - (((abs % n) + n) % n), 1, 12);
  const first = addDays(start, (8 - start.getDay()) % 7);
  return weekIndex(mon) - weekIndex(first);
}

// Who does chore c on date d, before the "not the same person as" rule. null = nobody / not that day.
function baseAssignee(c, d, active) {
  if (!c.active) return null;
  if ((c.seasons || []).length && !c.seasons.includes(seasonOf(d))) return null;
  if (c.schedule === 'days' && !(c.days || []).includes(d.getDay())) return null;
  const list = candidates(c, d, active);
  if (!list.length) return null;
  const off = c.rotate_offset || 0;
  if (c.schedule === 'months') {
    const k = turnsIndex(c, d);
    return k >= 0 && k < list.length ? list[(k + off) % list.length] : null;
  }
  if (c.assign === 'fixed') return list[0];
  return pick(list, weekIndex(d) + off);   // rotate / weekday: take turns week by week
}

export function assignee(c, d, ctx) {
  const a = baseAssignee(c, d, ctx.active);
  if (!a || !c.not_same_as) return a;
  const other = ctx.byId.get(c.not_same_as);
  if (!other || baseAssignee(other, d, ctx.active) !== a) return a;
  // The linked chore already has this person today: the next one in turn takes this chore.
  const list = candidates(c, d, ctx.active);
  const i = list.indexOf(a);
  for (let s = 1; s < list.length; s++) {
    const b = list[(i + s) % list.length];
    if (b !== a) return b;
  }
  return a;
}

export const makeCtx = (chores, people) => ({
  active: new Set(people.filter(p => p.active).map(p => p.id)),
  byId: new Map(chores.map(c => [c.id, c])),
});

// The chart for one day: daily chores for that day, and the week's weekly/turns chores.
export function board(chores, people, d) {
  const ctx = makeCtx(chores, people);
  const day = [], week = [];
  for (const c of chores) {
    if (!c.active) continue;
    const who = assignee(c, d, ctx);
    if (!who) continue;
    const item = { chore: c, who, period: periodOf(c, d), slots: slotsOf(c), why: whyText(c, d, ctx, who) };
    (isDaily(c) ? day : week).push(item);
  }
  return { day, week };
}

// Small explanation under a chore: "Swaps every week", "Covering for the cook today", ...
function whyText(c, d, ctx, who) {
  const bits = [];
  if (c.note) bits.push(c.note);
  if (c.not_same_as && baseAssignee(c, d, ctx.active) !== who) {
    const o = ctx.byId.get(c.not_same_as);
    bits.push(`Covering because they have "${o?.title || 'another chore'}" today`);
  } else if (c.schedule === 'months') bits.push(`Every ${c.every_months === 1 ? 'month' : `${c.every_months} months`}, one person at a time`);
  else if (c.assign === 'rotate' && candidates(c, d, ctx.active).length > 1) bits.push('Swaps every week');
  if (c.twice_daily) bits.push('Morning and night');
  return bits.join(' · ');
}

export const checkKey = (choreId, period, slot = 0) => `${choreId}|${period}|${slot}`;
export const checkSet = rows => new Set((rows || []).map(r => checkKey(r.chore_id, String(r.period_key).slice(0, 10), r.slot || 0)));

// How many boxes a list of board items has, and how many are ticked.
export function tally(items, done) {
  let total = 0, got = 0;
  for (const it of items) for (const s of it.slots) { total++; if (done.has(checkKey(it.chore.id, it.period, s))) got++; }
  return { total, got };
}

// Plain-English summary of a chore's schedule and who does it (Setup list).
export function scheduleText(c, people) {
  const name = id => people.find(p => p.id === id)?.name || '?';
  let when = c.schedule === 'daily' ? 'Every day'
    : c.schedule === 'days' ? WEEK_ORDER.filter(x => (c.days || []).includes(x)).map(x => WEEKDAYS[x]).join(', ') || 'No days picked'
    : c.schedule === 'weekly' ? 'Once a week'
    : `Turns every ${c.every_months === 1 ? 'month' : `${c.every_months} months`}`;
  if (c.twice_daily) when += ', morning and night';
  if ((c.seasons || []).length && c.seasons.length < 4) when += ` · ${c.seasons.map(s => SEASONS.find(x => x.id === s)?.label).join(', ')} only`;
  let who;
  if (c.assign === 'weekday') {
    who = WEEK_ORDER.filter(x => ((c.weekday_people || {})[x] || []).length)
      .map(x => `${WEEKDAYS[x]} ${(c.weekday_people[x]).map(name).join('/')}`).join(' · ') || 'Nobody yet';
  } else if (!(c.people || []).length) who = 'Nobody yet';
  else if (c.assign === 'fixed') who = name(c.people[0]);
  else who = c.people.map(name).join(c.schedule === 'months' ? ' → ' : ' / ') + (c.schedule === 'months' ? '' : ', taking turns');
  return { when, who };
}

// ── Data ──────────────────────────────────────────────────────────────────
export async function loadChores(familyId, around = today()) {
  const from = dayKey(addDays(monday(around), -21)), to = dayKey(addDays(monday(around), 13));
  const [p, c, k, pins] = await Promise.all([
    supabase.from('family_chore_people').select('id, family_id, name, color, child_id, member_id, sort, active, link_token, created_at').eq('family_id', familyId).order('sort').order('created_at'),
    supabase.from('family_chores').select('*').eq('family_id', familyId).order('sort').order('created_at'),
    supabase.from('family_chore_checks').select('chore_id, person_id, period_key, slot, via_link, done_at').eq('family_id', familyId).gte('period_key', from).lte('period_key', to),
    supabase.rpc('chore_pins_set', { p_family: familyId }),
  ]);
  const error = p.error || c.error || k.error || pins.error;
  return { error, people: p.data || [], chores: c.data || [], checks: k.data || [], pins: new Set((pins.data || []).map(r => (typeof r === 'string' ? r : Object.values(r)[0]))) };
}

export const errText = e => (e?.message || String(e || 'Something went wrong')).replace(/^.*?ERROR:\s*/, '');
export const linkUrl = token => `${window.location.origin}/?chores=${token}`;
