import { supabase } from '../../lib/supabase';
import { t, dateLocale } from '../../lib/i18n';

// Check-in rules (migration 20261211_daycare_checkin_kiosk.sql)
export const SETTINGS_DEFAULTS = {
  opens_at: '07:00', closes_at: '18:00', require_signature: false, require_pickup: true,
  kiosk_on: false, parent_checkin: false, corrections_need_ok: true,
};

export async function loadCheckinSettings(facilityId) {
  const { data, error } = await supabase.from('daycare_checkin_settings').select('*').eq('facility_id', facilityId).maybeSingle();
  if (error) throw error;
  const s = { ...SETTINGS_DEFAULTS, ...(data || {}), facility_id: facilityId };
  s.opens_at = String(s.opens_at).slice(0, 5); s.closes_at = String(s.closes_at).slice(0, 5);
  return s;
}

export async function saveCheckinSettings(s) {
  const row = { ...s, updated_at: new Date().toISOString() };
  const { error } = await supabase.from('daycare_checkin_settings').upsert(row);
  if (error) throw error;
}

// A short description of this device, saved with each check-in
export function deviceText() {
  const ua = navigator.userAgent || '';
  const os = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : 'Device';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return `${os}${br ? ' · ' + br : ''}`.slice(0, 200);
}

export const METHOD_LABEL = { staff: 'Staff', kiosk: 'Kiosk', parent: 'Parent app', correction: 'Correction' };
export const PICKUP_LABEL = { parent: 'Parent', approved: 'Approved pickup', other: 'Not on the list' };

// Local "YYYY-MM-DD" and helpers
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayIso = () => iso(new Date());
export const addDaysIso = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };

// Load check-ins for a date range (local days, inclusive) with the children and rooms.
export async function loadAttendance(facilityId, from, to) {
  const start = new Date(from + 'T00:00:00').toISOString();
  const lookback = new Date(addDaysIso(from, -3) + 'T00:00:00').toISOString();   // to know who was already in
  const end   = new Date(addDaysIso(to, 1) + 'T00:00:00').toISOString();
  const { data: en } = await supabase.from('facility_enrollments').select('child_id, classroom_id, status').eq('facility_id', facilityId);
  const ids = [...new Set((en || []).map(e => e.child_id))];
  if (!ids.length) return { kids: [], rows: [], corrections: [] };
  const [{ data: ch }, { data: rows, error }, { data: cor }, { data: rooms }] = await Promise.all([
    supabase.from('children').select('id, name, preferred_name, family_id, avatar, color').in('id', ids).order('name'),
    supabase.from('checkins').select('id, child_id, family_id, status, checked_at, checked_by_name, method, pickup_name, pickup_kind, id_checked, signature, device, distance_m, edited, edited_by_name, edit_note')
      .eq('facility_id', facilityId).in('child_id', ids).gte('checked_at', lookback).lt('checked_at', end).order('checked_at'),
    supabase.from('daycare_checkin_corrections').select('*').eq('facility_id', facilityId).order('requested_at', { ascending: false }).limit(300),
    supabase.from('classrooms').select('id, name').eq('facility_id', facilityId),
  ]);
  if (error) throw error;
  const roomName = Object.fromEntries((rooms || []).map(r => [r.id, r.name]));
  const roomOf = Object.fromEntries((en || []).map(e => [e.child_id, roomName[e.classroom_id] || '']));
  const all = rows || [];
  return { kids: (ch || []).map(c => ({ ...c, room: roomOf[c.id] })), rows: all.filter(r => r.checked_at >= start), prior: all.filter(r => r.checked_at < start), corrections: cor || [] };
}

// Things to fix, following each child in time order (so overnight care isn't flagged): never
// checked out, out with no check-in, two check-ins in a row, late pickups, pickups by someone not
// on the list, and records that were changed.
export function auditIssues({ kids, rows, prior = [] }, settings, now = new Date()) {
  const name = Object.fromEntries(kids.map(k => [k.id, k.preferred_name || k.name]));
  const closes = settings.closes_at || '18:00';
  const closeOf = day => new Date(`${day}T${closes}:00`);
  const tm = s => new Date(s).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
  const byChild = {};
  for (const r of [...prior.map(r => ({ ...r, _prior: true })), ...rows]) (byChild[r.child_id] ||= []).push(r);
  const issues = [];
  for (const [childId, list] of Object.entries(byChild)) {
    list.sort((x, y) => x.checked_at.localeCompare(y.checked_at));
    const kid = name[childId] || 'Child';
    let open = null;
    for (const r of list) {
      const day = iso(new Date(r.checked_at));
      const push = (kind, text, row = r) => { if (!row._prior) issues.push({ kind, day: iso(new Date(row.checked_at)), childId, kid, row, text }); };
      if (r.status === 'in') {
        if (open) push('double_in', t('Checked in again at {time} without a check-out since {since}', { time: tm(r.checked_at), since: tm(open.checked_at) }));
        open = r;
      } else {
        if (!open) push('out_no_in', t('Checked out with no check-in before it'));
        else if (iso(new Date(open.checked_at)) !== day && closeOf(iso(new Date(open.checked_at))) < new Date(r.checked_at))
          push('open', t('Stayed checked in overnight: checked in {time}, out {day}', { time: tm(open.checked_at), day: new Date(r.checked_at).toLocaleDateString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) }), open);
        open = null;
        if (new Date(r.checked_at) > closeOf(day)) push('late', t('Picked up after closing ({time})', { time: tm(r.checked_at) }));
        if (r.pickup_kind === 'other') push('other_pickup', t("Picked up by {name}, who isn't on the family's list", { name: r.pickup_name }));
      }
      if (r.edited) push('edited', t('Changed by {name}: {note}', { name: r.edited_by_name || t('staff'), note: r.edit_note || '' }));
    }
    if (open && closeOf(iso(new Date(open.checked_at))) < now && !open._prior)
      issues.push({ kind: 'open', never: true, day: iso(new Date(open.checked_at)), childId, kid, row: open, text: t('Never checked out') });
  }
  const order = { open: 0, out_no_in: 1, double_in: 2, other_pickup: 3, late: 4, edited: 5 };
  return issues.sort((a, b) => b.day.localeCompare(a.day) || order[a.kind] - order[b.kind] || a.kid.localeCompare(b.kid));
}

export function attendanceCsv({ kids, rows }) {
  const kid = Object.fromEntries(kids.map(k => [k.id, k]));
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Date', 'Time', 'Child', 'Room', 'In/Out', 'By', 'How', 'Picked up by', 'Pickup on list', 'ID checked', 'Signed', 'Device', 'Changed', 'Change note'];
  const lines = rows.map(r => {
    const d = new Date(r.checked_at);
    return [iso(d), d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), kid[r.child_id]?.name, kid[r.child_id]?.room,
      r.status, r.checked_by_name, METHOD_LABEL[r.method] || r.method, r.status === 'out' ? r.pickup_name : '',
      r.status === 'out' ? PICKUP_LABEL[r.pickup_kind] || '' : '', r.id_checked ? 'Yes' : '', r.signature ? 'Yes' : '',
      r.device, r.edited ? 'Yes' : '', r.edit_note].map(q).join(',');
  });
  return [head.map(q).join(','), ...lines].join('\n');
}

export function downloadText(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
