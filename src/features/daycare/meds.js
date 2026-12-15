// Medications: a parent's signed permission for one medicine, and the log of every dose.
// Shared by the staff 💊 Medications tab, the Today board line and the parent's Medications window.
// Labels take an optional `t` (parents pass the real one; staff screens stay English).
import { supabase } from '../../lib/supabase';
import { plain, dateLocale } from '../../lib/i18n';
import { localDate } from './enrollment';
import { esc, printWindow, childName } from './learning';

export const ROUTES = [
  ['mouth', 'By mouth'], ['inhaler', 'Inhaler'], ['nebulizer', 'Nebulizer'], ['skin', 'On the skin'],
  ['eye', 'Eye drops'], ['ear', 'Ear drops'], ['nose', 'Nose spray'], ['injection', 'Injection (e.g. EpiPen)'], ['other', 'Other'],
];
export const routeLabel = (r, t = plain) => t((ROUTES.find(x => x[0] === r) || ROUTES[ROUTES.length - 1])[1]);

export const OUTCOMES = { given: 'Given', refused: 'Refused', not_given: 'Not given' };
export const outcomeLabel = (o, t = plain) => t(OUTCOMES[o] || o);

// "9:00 AM" from "09:00:00"
export function timeText(hms) {
  if (!hms) return '';
  const [h, m] = hms.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
}
export const stampText = iso => new Date(iso).toLocaleString(dateLocale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const clockText = iso => new Date(iso).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
export const dayText = d => d ? new Date(d + 'T12:00:00').toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

// What a permission looks like right now: pending | active | ended | stopped | upcoming
export function permState(p, today = localDate()) {
  if (p.status === 'stopped') return 'stopped';
  if (p.end_on < today) return 'ended';
  if (p.status === 'pending') return 'pending';
  if (p.start_on > today) return 'upcoming';
  return 'active';
}
export const STATE = {
  pending:  { label: 'Waiting for check-in', color: '#E0A03C' },
  active:   { label: 'Active',               color: '#3A9E7A' },
  upcoming: { label: 'Starts later',         color: '#4AA3DF' },
  ended:    { label: 'Ended',                color: '#94A3B8' },
  stopped:  { label: 'Stopped',              color: '#94A3B8' },
};

export function whenText(p, t = plain) {
  if (p.kind === 'as_needed') {
    return t('As needed: {when}', { when: p.as_needed_when || '' }) + (p.min_hours ? ` · ${t('at least {h} hours apart', { h: Number(p.min_hours) })}` : '');
  }
  return (p.times || []).map(timeText).join(', ');
}

// Today's scheduled doses for active permissions. A time counts as done when a dose (any outcome) was
// logged from 90 minutes before it. state: later | due (from 30 min before) | late (over 60 min after) | done
export function todaysSlots(perms, doses, now = new Date()) {
  const today = localDate(now);
  const out = [];
  for (const p of perms) {
    if (p.kind !== 'scheduled' || permState(p, today) !== 'active') continue;
    const mine = doses.filter(d => d.permission_id === p.id && !d.voided_at && localDate(new Date(d.given_at)) === today)
      .map(d => ({ ...d, ts: new Date(d.given_at).getTime() })).sort((a, b) => a.ts - b.ts);
    const used = new Set();
    for (const hms of p.times || []) {
      const [h, m] = hms.split(':').map(Number);
      const at = new Date(now); at.setHours(h, m, 0, 0);
      const t0 = at.getTime();
      const dose = mine.find(d => !used.has(d.id) && d.ts >= t0 - 90 * 60000);
      if (dose) used.add(dose.id);
      const mins = (now.getTime() - t0) / 60000;
      out.push({ perm: p, time: hms, at, dose: dose || null,
        state: dose ? 'done' : mins > 60 ? 'late' : mins >= -30 ? 'due' : 'later' });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export async function loadMeds(facilityId, { childIds = null, days = 60 } = {}) {
  const since = new Date(); since.setDate(since.getDate() - days);
  let pq = supabase.from('daycare_med_permissions').select('*').eq('facility_id', facilityId)
    .or(`status.neq.stopped,stopped_at.gte.${since.toISOString()}`).gte('end_on', localDate(since)).order('created_at', { ascending: false });
  let dq = supabase.from('daycare_med_doses').select('*').eq('facility_id', facilityId).gte('given_at', since.toISOString()).order('given_at', { ascending: false }).limit(2000);
  if (childIds) { pq = pq.in('child_id', childIds); dq = dq.in('child_id', childIds); }
  const [p, d] = await Promise.all([pq, dq]);
  if (p.error) throw p.error;
  if (d.error) throw d.error;
  return { perms: p.data || [], doses: d.data || [] };
}

// For the inspector: every dose in a month, by child, with the permission details.
export async function printMedLog(facility, month /* 'YYYY-MM' */, kids) {
  const start = new Date(month + '-01T00:00:00'), end = new Date(start); end.setMonth(end.getMonth() + 1);
  const [{ data: doses }, { data: perms }] = await Promise.all([
    supabase.from('daycare_med_doses').select('*').eq('facility_id', facility.id)
      .gte('given_at', start.toISOString()).lt('given_at', end.toISOString()).order('given_at'),
    supabase.from('daycare_med_permissions').select('*').eq('facility_id', facility.id)
      .lte('start_on', localDate(new Date(end.getTime() - 86400000))).gte('end_on', localDate(start)),
  ]);
  const permOf = id => (perms || []).find(p => p.id === id);
  const kidOf = id => kids.find(k => k.id === id);
  const byKid = {};
  for (const p of perms || []) (byKid[p.child_id] ||= { perms: [], doses: [] }).perms.push(p);
  for (const d of doses || []) (byKid[d.child_id] ||= { perms: [], doses: [] }).doses.push(d);
  const label = start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const sections = Object.entries(byKid).sort((a, b) => childName(kidOf(a[0])).localeCompare(childName(kidOf(b[0])))).map(([kid, v]) => `
    <h2>${esc(childName(kidOf(kid)))}</h2>
    <table><tr><th>Medicine</th><th>Dose</th><th>When</th><th>Dates</th><th>Parent permission</th><th>Checked in</th></tr>
    ${v.perms.map(p => `<tr><td><b>${esc(p.med_name)}</b>${p.prescription ? ` <span class="st">Rx${p.rx_number ? ' #' + esc(p.rx_number) : ''}${p.prescriber ? ' · ' + esc(p.prescriber) : ''}</span>` : ''}${p.reason ? `<div class="st">${esc(p.reason)}</div>` : ''}</td>
      <td>${esc(p.dose)}<div class="st">${esc(routeLabel(p.route))}</div></td><td>${esc(whenText(p))}</td>
      <td>${esc(dayText(p.start_on))} – ${esc(dayText(p.end_on))}${p.stopped_at ? `<div class="st">Stopped ${esc(stampText(p.stopped_at))} by ${esc(p.stopped_by_name || '')}</div>` : ''}</td>
      <td>${esc(p.parent_signed_name || '')}<div class="st">${p.source === 'paper' ? 'Signed paper form, entered by ' + esc(p.created_by_name || '') : 'Signed in the app ' + esc(p.parent_signed_at ? stampText(p.parent_signed_at) : '')}</div></td>
      <td>${p.received_at ? `${esc(stampText(p.received_at))}<div class="st">${esc(p.received_by_name || '')}</div>` : '—'}</td></tr>`).join('')}</table>
    ${v.doses.length ? `<table><tr><th>Date and time</th><th>Medicine</th><th>Amount</th><th>Result</th><th>Staff</th><th>Notes</th></tr>
    ${v.doses.map(d => `<tr class="${d.voided_at ? 'void' : ''}"><td>${esc(stampText(d.given_at))}</td><td>${esc(permOf(d.permission_id)?.med_name || '')}</td><td>${esc(d.amount || '')}</td>
      <td>${esc(outcomeLabel(d.outcome))}</td><td>${esc(d.given_by_name || '')}</td>
      <td>${esc(d.notes || '')}${d.voided_at ? `<div class="st">Removed ${esc(stampText(d.voided_at))} by ${esc(d.voided_by_name || '')}: ${esc(d.void_reason || '')}</div>` : ''}</td></tr>`).join('')}</table>`
      : '<div class="sub">No doses this month.</div>'}`).join('');
  printWindow(`Medication log ${label}`, `
    table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}
    th{background:#f1f5f9}.st{color:#64748b;font-size:10px}h2{font-size:15px;margin:18px 0 6px}.void td{color:#94a3b8;text-decoration:line-through}.void .st{text-decoration:none}`,
    `<h1>Medication log: ${esc(facility.name || '')}</h1><div class="sub">${esc(label)} · printed ${esc(dayText(localDate()))}</div>
     ${sections || '<p>No medications this month.</p>'}`);
}
