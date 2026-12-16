// Family chores: who does which chore when. Shared by the parent Chores tab and the private
// chore-link page, so both always agree. All dates are local calendar days (never toISOString).
import { supabase } from '../../lib/supabase';
import { t, dayShort } from '../../lib/i18n';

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
// "Every other week" chores run in weeks with this parity (0 or 1); week_parity null = every week.
export const weekParity = d => ((weekIndex(d) % 2) + 2) % 2;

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
  if (c.week_parity != null && c.schedule !== 'months' && weekParity(d) !== c.week_parity) return null;
  const list = candidates(c, d, active);
  if (!list.length) return null;
  const off = c.rotate_offset || 0;
  if (c.schedule === 'months') {
    const k = turnsIndex(c, d);
    return k >= 0 && k < list.length ? list[(k + off) % list.length] : null;
  }
  if (c.assign === 'fixed') return list[0];
  // rotate / weekday: take turns week by week (every other week: turn by turn on its own weeks)
  const wk = c.week_parity != null ? Math.floor(weekIndex(d) / 2) : weekIndex(d);
  return pick(list, wk + off);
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
    bits.push(t('Covering because they have "{chore}" today', { chore: o?.title || t('another chore') }));
  } else if (c.schedule === 'months') bits.push(c.every_months === 1 ? t('Every month, one person at a time') : t('Every {n} months, one person at a time', { n: c.every_months }));
  else if (c.assign === 'rotate' && candidates(c, d, ctx.active).length > 1) bits.push(t('Swaps every week'));
  if (c.week_parity != null && c.schedule !== 'months') bits.push(t('Every other week'));
  if (c.twice_daily) bits.push(t('Morning and night'));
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
  let when = c.schedule === 'daily' ? t('Every day')
    : c.schedule === 'days' ? WEEK_ORDER.filter(x => (c.days || []).includes(x)).map(x => dayShort(x)).join(', ') || t('No days picked')
    : c.schedule === 'weekly' ? t('Once a week')
    : c.every_months === 1 ? t('Turns every month') : t('Turns every {n} months', { n: c.every_months });
  if (c.week_parity != null && c.schedule !== 'months') when += ', ' + (weekParity(today()) === c.week_parity ? t('every other week (this week)') : t('every other week (next week)'));
  if (c.twice_daily) when += ', ' + t('morning and night');
  if ((c.seasons || []).length && c.seasons.length < 4) when += ' · ' + t('{seasons} only', { seasons: c.seasons.map(s => t(SEASONS.find(x => x.id === s)?.label || '')).join(', ') });
  let who;
  if (c.assign === 'weekday') {
    who = WEEK_ORDER.filter(x => ((c.weekday_people || {})[x] || []).length)
      .map(x => `${dayShort(x)} ${(c.weekday_people[x]).map(name).join('/')}`).join(' · ') || t('Nobody yet');
  } else if (!(c.people || []).length) who = t('Nobody yet');
  else if (c.assign === 'fixed') who = name(c.people[0]);
  else who = c.people.map(name).join(c.schedule === 'months' ? ' → ' : ' / ') + (c.schedule === 'months' ? '' : ', ' + t('taking turns'));
  return { when, who };
}

// ── Stars & prizes ─────────────────────────────────────────────────────────
// A season runs Dec–Feb, Mar–May, Jun–Aug or Sep–Nov. A week belongs to the season its Monday is in.
export function seasonRange(d) {
  const m = d.getMonth();
  const sm = m === 11 ? 11 : m < 2 ? -1 : m < 5 ? 2 : m < 8 ? 5 : 8;
  const start = new Date(d.getFullYear(), sm, 1, 12);
  const end = new Date(start.getFullYear(), start.getMonth() + 3, 0, 12);
  return { id: seasonOf(start), start, end };
}
export const prevSeason = d => seasonRange(addDays(seasonRange(d).start, -1));
export const seasonLabel = id => t(SEASONS.find(s => s.id === id)?.label || '');

// Stars each person could earn and did earn between two days (inclusive). Daily chores count on
// each day; weekly and "turns" chores count once, in the week whose Monday falls in the range.
// Only chores still on the chart count, so removing a chore never leaves stray stars behind.
export function scoreRange(chores, people, from, to, done) {
  const out = new Map(people.map(p => [p.id, { possible: 0, earned: 0 }]));
  const add = it => {
    const s = Number(it.chore.stars) || 0; const r = out.get(it.who);
    if (!s || !r) return;
    for (const sl of it.slots) { r.possible += s; if (done.has(checkKey(it.chore.id, it.period, sl))) r.earned += s; }
  };
  for (let d = noon(from); d <= to; d = addDays(d, 1)) {
    const b = board(chores, people, d);
    b.day.forEach(add);
    if (d.getDay() === 1) b.week.forEach(add);
  }
  return out;
}
export const weekScores = (chores, people, d, done) => { const m = monday(d); return scoreRange(chores, people, m, addDays(m, 6), done); };
export const pctOf = r => (r && r.possible ? Math.min(1, r.earned / r.possible) : 0);

// Which reward tiers a share of stars has reached, and the next one to aim for.
export function tierStatus(pct, tiers) {
  const list = (tiers || []).filter(t => t && t.reward).map(t => ({ pct: Number(t.pct) || 0, reward: String(t.reward) })).sort((a, b) => a.pct - b.pct);
  const p = Math.round(pct * 100);
  return { reached: list.filter(t => p >= t.pct), next: list.find(t => p < t.pct) || null };
}

// Season standings for the people in the prize race (best share of their own stars wins).
export function seasonStandings(chores, people, d, done) {
  const r = seasonRange(d);
  const t = today();
  const to = r.end < t ? r.end : t;
  const racers = people.filter(p => p.active && p.in_prize !== false);
  const s = scoreRange(chores, people, r.start, to, done);
  const rows = racers.map(p => ({ person: p, ...s.get(p.id), pct: pctOf(s.get(p.id)) })).filter(x => x.possible > 0).sort((a, b) => b.pct - a.pct || b.earned - a.earned);
  const top = rows.length ? rows[0].pct : 0;
  return { range: r, rows, leaders: rows.filter(x => x.pct === top && top > 0).map(x => x.person), daysLeft: Math.max(0, Math.round((r.end - t) / 864e5)) };
}

// ── Data ──────────────────────────────────────────────────────────────────
export async function loadChores(familyId, around = today()) {
  const early = prevSeason(around < today() ? around : today()).start;
  const from = dayKey(addDays(monday(around), -21) < early ? addDays(monday(around), -21) : early), to = dayKey(addDays(monday(around), 13));
  const [p, c, k, pins, st] = await Promise.all([
    supabase.from('family_chore_people').select('id, family_id, name, color, child_id, member_id, sort, active, link_token, created_at, in_prize, sticker_chart').eq('family_id', familyId).order('sort').order('created_at'),
    supabase.from('family_chores').select('*').eq('family_id', familyId).order('sort').order('created_at'),
    allChecks(familyId, from, to),
    supabase.rpc('chore_pins_set', { p_family: familyId }),
    supabase.from('family_chore_settings').select('*').eq('family_id', familyId).maybeSingle(),
  ]);
  const error = p.error || c.error || k.error || pins.error || st.error;
  return { error, people: p.data || [], chores: c.data || [], checks: k.data || [], settings: st.data || null, pins: new Set((pins.data || []).map(r => (typeof r === 'string' ? r : Object.values(r)[0]))) };
}

export const errText = e => (e?.message || String(e || 'Something went wrong')).replace(/^.*?ERROR:\s*/, '');
export const linkUrl = token => `${window.location.origin}/?chores=${token}`;

// Check-offs for a date range, a page at a time (a busy family passes the 1,000-row page size in a season).
async function allChecks(familyId, from, to) {
  const rows = [];
  for (let i = 0; i < 20; i++) {
    const { data, error } = await supabase.from('family_chore_checks').select('chore_id, person_id, period_key, slot, via_link, done_at')
      .eq('family_id', familyId).gte('period_key', from).lte('period_key', to).order('period_key').order('chore_id').order('slot').range(i * 1000, i * 1000 + 999);
    if (error) return { error, data: rows };
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { error: null, data: rows };
}

export const DEFAULT_SETTINGS = {
  stars_on: false, season_prize_on: false, season_prize: 'Pick the family outing', stickers_on: false,
  tiers: [{ pct: 70, reward: 'Pick the Saturday movie or game' }, { pct: 90, reward: 'Extra hour of screen time' }, { pct: 100, reward: 'A treat' }],
};

// Pictures for sticker charts (a 2-year-old can't read the chore name).
export const ICONS = ['🧸','🧺','🦷','🛏️','👕','🧦','👢','🧤','🍽️','🥣','🧽','🧹','🗑️','♻️','🚽','🛁','✨','🚪','🧼','🐟','🐶','🐱','🌱','🌻','💧','🍂','❄️','⛄','🚗','📚','🎒','🧩','🥕','🛒','🍳','🧴'];
