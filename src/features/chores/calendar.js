// Family calendar: the family's own events (with repeats), sitter visits from the recurring sitter
// schedule, and linked Google calendars (read by the family-calendar-feed Edge Function).
// Everything becomes "items" on local calendar days, so the Calendar tab and the home screen agree.
import { supabase } from '../../lib/supabase';
import { dayKey, parseKey, addDays } from './chores';
import { t, getLang } from '../../lib/i18n';

export const REPEATS = [
  { id: 'none', label: 'Does not repeat' },
  { id: 'weekly', label: 'Every week' },
  { id: 'monthly', label: 'Every month' },
  { id: 'yearly', label: 'Every year' },
];

export const timeLabel = tm => {
  if (!tm) return '';
  const [h, m] = String(tm).split(':').map(Number);
  const es = getLang() === 'es';
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${es ? (h < 12 ? ' a.m.' : ' p.m.') : (h < 12 ? 'am' : 'pm')}`;
};
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// The dates a family event happens on, between from and to (both Date at noon).
function occurrences(ev, from, to) {
  const start = parseKey(ev.start_date);
  const len = ev.end_date ? Math.round((parseKey(ev.end_date) - start) / 864e5) : 0;
  const until = ev.repeat_until ? parseKey(ev.repeat_until) : null;
  const out = [];
  const add = d => { if (addDays(d, len) >= from && d <= to && (!until || d <= until)) out.push(d); };
  if (ev.repeat === 'none') { add(start); return { out, len }; }
  if (ev.repeat === 'weekly') {
    let d = start;
    if (d < addDays(from, -len)) d = addDays(start, Math.floor((addDays(from, -len) - start) / (7 * 864e5)) * 7);
    for (let i = 0; d <= to && i < 600; i++, d = addDays(d, 7)) add(d);
    return { out, len };
  }
  const step = ev.repeat === 'monthly' ? 1 : 12;
  for (let i = 0; i < 1200; i += step) {
    const d = new Date(start.getFullYear(), start.getMonth() + i, start.getDate(), 12);
    if (d.getDate() !== start.getDate()) continue;          // no Feb 31: skip that month
    if (d > to) break;
    add(d);
  }
  return { out, len };
}

// One item per day it touches (multi-day events show on each day).
function spread(base, first, len, from, to, list) {
  for (let i = 0; i <= len; i++) {
    const d = addDays(first, i);
    if (d < from || d > to) continue;
    list.push({ ...base, date: dayKey(d), key: `${base.key}|${dayKey(d)}`, day: i, days: len + 1 });
  }
}

export function familyItems(events, people, from, to) {
  const P = Object.fromEntries(people.map(p => [p.id, p]));
  const list = [];
  for (const ev of events) {
    const { out, len } = occurrences(ev, from, to);
    const who = (ev.people || []).map(id => P[id]).filter(Boolean);
    for (const d of out) {
      spread({ key: `e|${ev.id}|${dayKey(d)}`, source: 'family', event: ev, title: ev.title, all_day: ev.all_day,
        start: ev.start_time ? String(ev.start_time).slice(0, 5) : null, end: ev.end_time ? String(ev.end_time).slice(0, 5) : null,
        who, color: who.length === 1 ? who[0].color : null, location: ev.location, notes: ev.notes }, d, len, from, to, list);
    }
  }
  return list;
}

export function sitterItems(slots, sitters, from, to) {
  const name = id => sitters.find(s => s.id === id)?.name || t('Sitter');
  const list = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const s of slots) if (s.active !== false && s.day_of_week === d.getDay()) {
      list.push({ key: `s|${s.id}|${dayKey(d)}`, source: 'sitter', date: dayKey(d), title: `${name(s.sitter_id)}${s.label ? `: ${s.label}` : ''}`,
        all_day: false, start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5), who: [], color: '#0C9A86', icon: '🧑‍🍼' });
    }
  }
  return list;
}

export function feedItems(rows, feeds, people, from, to) {
  const F = Object.fromEntries(feeds.map(f => [f.id, f]));
  const P = Object.fromEntries(people.map(p => [p.id, p]));
  const list = [];
  for (const r of rows) {
    const f = F[r.feed_id]; if (!f) continue;
    const base = { source: 'google', title: r.title, location: r.location, feed: f.name, color: f.color,
      who: f.person_id && P[f.person_id] ? [P[f.person_id]] : [] };
    if (r.all_day) {
      const a = parseKey(r.start), b = parseKey(r.end);
      spread({ ...base, key: `g|${r.feed_id}|${r.start}|${r.title}`, all_day: true, start: null, end: null }, a, Math.max(0, Math.round((b - a) / 864e5)), from, to, list);
    } else {
      const s = new Date(r.start), e = new Date(r.end);
      const a = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 12), b = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 12);
      const len = Math.max(0, Math.round((b - a) / 864e5) - (e.getHours() === 0 && e.getMinutes() === 0 && e > s ? 1 : 0));
      spread({ ...base, key: `g|${r.feed_id}|${r.start}|${r.title}`, all_day: false, start: hhmm(s), end: hhmm(e) }, a, len, from, to, list);
    }
  }
  return list;
}

export const sortItems = list => list.sort((a, b) =>
  a.date.localeCompare(b.date) || (b.all_day - a.all_day) || String(a.start || '').localeCompare(String(b.start || '')) || a.title.localeCompare(b.title));

// Everything for a range. Google errors come back per feed so the screen can say which one failed.
export async function loadCalendar(familyId, from, to, { people = [], sitters = [] } = {}) {
  const [ev, fd, sc] = await Promise.all([
    supabase.from('family_events').select('*').eq('family_id', familyId).lte('start_date', dayKey(to))
      .or(`repeat.neq.none,end_date.gte.${dayKey(from)},start_date.gte.${dayKey(from)}`),
    supabase.from('family_calendar_feeds').select('id, name, color, person_id, active').eq('family_id', familyId).order('created_at'),
    supabase.from('schedules').select('id, sitter_id, day_of_week, start_time, end_time, label, active').eq('family_id', familyId).eq('active', true),
  ]);
  const feeds = fd.data || [];
  let rows = [], feedErrors = [];
  if (feeds.some(f => f.active)) {
    const { data, error } = await supabase.functions.invoke('family-calendar-feed', { body: { familyId, from: dayKey(from), to: dayKey(to) } });
    if (error) feedErrors = feeds.filter(f => f.active).map(f => ({ feed_id: f.id, error: 'unavailable' }));
    else { rows = data?.events || []; feedErrors = data?.errors || []; }
  }
  const items = sortItems([
    ...familyItems(ev.data || [], people, from, to),
    ...sitterItems(sc.data || [], sitters, from, to),
    ...feedItems(rows, feeds, people, from, to),
  ]);
  return { items, events: ev.data || [], feeds, feedErrors, error: ev.error || fd.error };
}

export const FEED_ERRORS = {
  bad_address: 'That link isn\'t a Google, Outlook or iCloud calendar address.',
  not_found: 'Google says that link doesn\'t work any more. Copy the secret address again.',
  not_a_calendar: 'That link didn\'t return a calendar.',
  too_big: 'That calendar is too big to read.',
  unavailable: 'The calendar reader isn\'t set up yet.',
};
