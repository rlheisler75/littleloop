import { supabase } from '../../lib/supabase';
import { t, tc } from '../../lib/i18n';

export const STAFF_ROLES = [
  { id: 'director', label: 'Director', desc: 'Everything, including the center\'s details and other directors' },
  { id: 'office',   label: 'Office',   desc: 'Families, classrooms and staff' },
  { id: 'teacher',  label: 'Teacher',  desc: 'Check-ins, classroom board and updates' },
  { id: 'cook',     label: 'Cook',     desc: "Kitchen: menus, the allergy check at each meal, meal counts, food orders, fridge temperatures. Sees children's names, rooms and allergies only." },
  { id: 'housekeeper', label: 'Housekeeper', desc: "Time clock and cleaning. No children's records." },
];
export const roleLabel = r => { const l = STAFF_ROLES.find(x => x.id === r)?.label; return l ? tc('role', l) : r; };
export const isManagerRole = r => r === 'director' || r === 'office';
// Childcare staff see children's records; a cook or housekeeper doesn't (is_facility_staff in SQL)
export const isChildcareRole = r => ['director', 'office', 'teacher'].includes(r);
// Who uses the Kitchen (is_kitchen_staff in SQL)
export const isKitchenRole = r => ['director', 'office', 'teacher', 'cook'].includes(r);

export const ROOM_COLORS = ['#E8845C', '#F5B83D', '#5DBB8A', '#4AA3DF', '#8B78D4', '#E06C9F', '#3FB6B2', '#8A9BB0'];

export const STARTER_ROOMS = [
  { name: 'Infants',   age_group: '6 wks – 12 mos', ratio: 4,  capacity: 8,  color: '#E06C9F' },
  { name: 'Toddlers',  age_group: '1 – 2 yrs',      ratio: 6,  capacity: 12, color: '#F5B83D' },
  { name: 'Preschool', age_group: '3 – 5 yrs',      ratio: 10, capacity: 20, color: '#4AA3DF' },
];

// "8 mo" under two, "3 yr" after.
export function ageText(dob) {
  if (!dob) return '';
  const d = new Date(dob + 'T12:00:00');
  const now = new Date();
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months -= 1;
  if (months < 0) return '';
  if (months < 24) return t('{n} mo', { n: months });
  return t('{n} yr', { n: Math.floor(months / 12) });
}

// Staff needed for this many children at 1:ratio, and whether the room is covered.
// maxGroup (optional): more children than this in the group is over the group size.
export function ratioCheck(kidsIn, staffIn, ratio, maxGroup = null) {
  const needed = kidsIn > 0 ? Math.ceil(kidsIn / Math.max(1, ratio || 1)) : 0;
  const overGroup = maxGroup ? Math.max(0, kidsIn - maxGroup) : 0;
  return { needed, ok: staffIn >= needed && !overGroup, short: Math.max(0, needed - staffIn), overGroup };
}

// Whole months old on a date (null without a birth date).
export function ageMonths(dob, on = new Date()) {
  if (!dob) return null;
  const d = new Date(dob + 'T12:00:00');
  let m = (on.getFullYear() - d.getFullYear()) * 12 + (on.getMonth() - d.getMonth());
  if (on.getDate() < d.getDate()) m -= 1;
  return Math.max(0, m);
}

// Missouri 5 CSR 25-500.112 (effective Jan 30, 2024): staff/child ratio and maximum group size.
export const MO_CHART = [
  { id: 'birth_36', label: 'Birth to 36 months',                  ratio: 4,  group: 8 },
  { id: 'twos',     label: '2-year-olds only (24–36 months)',     ratio: 8,  group: 16 },
  { id: 'three_4',  label: '3- and 4-year-olds only',             ratio: 10, group: 20 },
  { id: 'five_up',  label: '5 and older only',                    ratio: 16, group: 32 },
  { id: 'mixed_1',  label: 'Mixed ages, no more than four 2-year-olds', ratio: 10, group: 20 },
  { id: 'mixed_2',  label: 'Mixed ages, more than four 2-year-olds',    ratio: 8,  group: 16 },
];
const chartRow = id => MO_CHART.find(r => r.id === id);

// Which Missouri row applies to a group of children, from their ages in months.
// Under 24 months mixed with older children isn't in the chart: the strictest row (1:4, 8) is used.
// 3–4-year-olds mixed with 5+ (no 2-year-olds) isn't either: the 3–4 row (1:10, 20) is used.
export function moRule(months) {
  const m = months.filter(x => x != null);
  if (!m.length) return null;
  const under2 = m.filter(x => x < 24).length, twos = m.filter(x => x >= 24 && x < 36).length;
  const threeFour = m.filter(x => x >= 36 && x < 60).length, fivePlus = m.filter(x => x >= 60).length;
  if (under2) return { ...chartRow('birth_36'), note: threeFour + fivePlus ? 'children under 2 with older children' : null };
  if (twos === m.length) return chartRow('twos');
  if (twos) return chartRow(twos <= 4 ? 'mixed_1' : 'mixed_2');
  if (threeFour === m.length) return chartRow('three_4');
  if (fivePlus === m.length) return chartRow('five_up');
  return { ...chartRow('three_4'), label: 'Mixed 3 and older', note: 'using the 3–4-year-old numbers' };
}

// The ratio and group size a room must meet for these children (the ones checked in, or enrolled).
// { ratio, group, label, auto, missingDob }
export function roomRule(room, kids, on = new Date()) {
  const own = { ratio: room.ratio || 1, group: room.max_group || null, label: null, auto: false, missingDob: 0 };
  if (room.ratio_mode !== 'mo_chart' || !kids.length) return own;
  const months = kids.map(k => ageMonths(k.dob, on));
  const missing = months.filter(x => x == null).length;
  if (missing) return { ...own, missingDob: missing };
  const r = moRule(months);
  return { ratio: r.ratio, group: r.group, label: t(r.label) + (r.note ? ` (${t(r.note)})` : ''), auto: true, missingDob: 0 };
}

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export function timeText(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function dayText(iso) {
  return new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

// Supabase/PostgREST errors carry the RAISE message we wrote in SQL; show that.
export function errText(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  const m = err.message || String(err);
  if (/row-level security|permission denied/i.test(m)) return 'You don\'t have permission to do that.';
  if (/duplicate key.*facility_staff_email/i.test(m)) return 'That email is already on your staff list.';
  // Plan limits from the database carry a code in front of the message
  return m.replace(/^(PLAN_CHILD_LIMIT|TRIAL_ENDED|FREE_FAMILY_LIMIT):\s*/, '') || fallback;
}

// Email an invite (staff), a "your daycare is on littleloop" note (family), or an
// enrollment-packet reminder (reminder).
export async function sendFacilityInvite(body) {
  const { data, error } = await supabase.functions.invoke('send-facility-invite', { body });
  if (error) {
    let msg = 'Could not send the email.';
    try { msg = (await error.context?.json())?.error || msg; } catch {}
    return { ok: false, error: msg };
  }
  return { ok: true, hasAccount: !!data?.has_account };
}

// Latest check-in per child among rows sorted newest first.
export function latestByChild(rows) {
  const m = {};
  for (const r of rows || []) if (!m[r.child_id]) m[r.child_id] = r;
  return m;
}
