// Compliance center: Missouri defaults, status labels, and file helpers.
// Tables + the status function live in supabase/migrations/20261202_daycare_compliance.sql.
import { supabase } from '../../lib/supabase';

export const FILE_BUCKET = 'compliance-files';
export const FILE_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf,.jpg,.jpeg,.png,.heic,.webp';
export const FILE_MAX = 15 * 1024 * 1024;

// Missouri licensing rules for centers (5 CSR 25-500); family homes (5 CSR 25-400) are similar.
// Every daycare can rename, retime, turn off or add to these under Settings.
export const MO_STAFF_REQS = [
  { key: 'background', name: 'Background screening', due_rule: 'before_start', confidential: true,
    help: 'State background screening results on file before the person works with children (5 CSR 25-500.102). Kept private.' },
  { key: 'fcsr', name: 'Family Care Safety Registry check', due_rule: 'yearly_anniversary',
    help: 'Every staff member, every year, in the 30 days before the license anniversary (5 CSR 25-500.052).' },
  { key: 'medical', name: 'Medical exam', due_rule: 'days_after_hire', due_days: 30, confidential: true,
    help: 'Signed by a physician or nurse, on file within 30 days of hire (5 CSR 25-500.122).' },
  { key: 'tb', name: 'TB screening', due_rule: 'before_start', confidential: true,
    help: 'Risk assessment or a negative TB test within the 12 months before starting work (5 CSR 25-500.122).' },
  { key: 'orientation', name: 'Orientation', kind: 'checklist', due_rule: 'days_after_hire', due_days: 7,
    help: 'Within 7 days of hire and before being alone with children (5 CSR 25-500.102). The staff member signs, then the director or office signs off.' },
  { key: 'cpr', name: 'CPR and first aid', due_rule: 'none', renew_months: 24,
    help: 'One certified caregiver per 20 licensed children, and one on site whenever children are present (5 CSR 25-500.102).' },
  { key: 'safe_sleep', name: 'Safe sleep training', due_rule: 'days_after_hire', due_days: 30, renew_months: 36, only_if_infants: true,
    help: 'Within 30 days of hire and every 3 years, for daycares licensed for infants (5 CSR 25-500.102).' },
];

export const ORIENTATION_TOPICS = [
  ['tour', 'Tour of the building'],
  ['rules', 'Licensing rules'],
  ['license', 'The license and what it allows'],
  ['policies', 'Written policies'],
  ['schedule', 'Daily schedule'],
  ['duties', 'Job duties'],
  ['children', 'The children in their care and their needs'],
  ['records', 'Where records are kept'],
  ['safe_sleep', 'Safe sleep policy'],
  ['emergency', 'Emergency plan and drills'],
  ['abuse', 'Reporting suspected abuse or neglect'],
];

export const MO_FACILITY_ITEMS = [
  { key: 'annual_declaration', name: 'Annual Declaration', renew_months: 12,
    help: 'Annual Declaration form with the equipment list and staff sheet, due 30 days before the license anniversary (5 CSR 25-500.052).' },
  { key: 'fire_inspection', name: 'Fire inspection', renew_months: 12,
    help: 'Yearly inspection by the Division of Fire Safety (5 CSR 25-500.087).' },
  { key: 'extinguisher', name: 'Fire extinguisher inspection', renew_months: 12,
    help: 'Inspected and approved yearly by an extinguisher company, paperwork on file (5 CSR 25-500.087).' },
  { key: 'sanitation', name: 'Sanitation inspection', renew_months: 12,
    help: 'Local or state sanitation inspection, evidence on file each year (5 CSR 25-500.052).' },
];

export const DUE_RULES = [
  { id: 'before_start',       label: 'Before starting work' },
  { id: 'days_after_hire',    label: 'Within some days of hire' },
  { id: 'yearly_anniversary', label: 'Yearly, before the license anniversary' },
  { id: 'none',               label: 'Not required for everyone' },
];

export const STATUS = {
  overdue:  { label: 'Overdue',   color: '#D8513C', rank: 0 },
  expired:  { label: 'Expired',   color: '#D8513C', rank: 0 },
  missing:  { label: 'Missing',   color: '#D8513C', rank: 0 },
  due:      { label: 'Due soon',  color: '#E8962E', rank: 1 },
  verify:   { label: 'To verify', color: '#4AA3DF', rank: 2 },
  setup:    { label: 'Set up',    color: '#8A9BB0', rank: 3 },
  progress: { label: 'On track',  color: '#8A9BB0', rank: 4 },
  optional: { label: 'Optional',  color: '#8A9BB0', rank: 5 },
  ok:       { label: 'OK',        color: '#3E9E6E', rank: 6 },
};
export const isIssue = s => s === 'overdue' || s === 'expired' || s === 'missing';

// Count what needs a manager's eye.
export function tally(rows) {
  const t = { issues: 0, due: 0, verify: 0, setup: 0 };
  for (const r of rows || []) {
    if (isIssue(r.status)) t.issues++;
    else if (r.status === 'due') t.due++;
    else if (r.status === 'verify') t.verify++;
    else if (r.status === 'setup') t.setup++;
  }
  return t;
}

export async function loadStatus(facilityId) {
  const { data, error } = await supabase.rpc('daycare_compliance_status', { p_facility: facilityId });
  if (error) console.error('compliance status:', error);
  return data || [];
}

// First visit by a director/office: settings row, Missouri staff requirements and building items.
// Every row carries every key: a bulk insert sends a key missing from one row as null.
export async function seedCompliance(facilityId) {
  const { error: sErr } = await supabase.from('facility_compliance_settings').upsert({ facility_id: facilityId }, { onConflict: 'facility_id', ignoreDuplicates: true });
  if (sErr) return { error: sErr };
  const reqs = MO_STAFF_REQS.map((r, i) => ({
    facility_id: facilityId, key: r.key, name: r.name, help: r.help || null, kind: r.kind || 'record', due_rule: r.due_rule,
    due_days: r.due_days ?? null, renew_months: r.renew_months ?? null, only_if_infants: !!r.only_if_infants,
    confidential: !!r.confidential, sort: i + 1,
  }));
  const { error: rErr } = await supabase.from('staff_req_types').insert(reqs);
  if (rErr) return { error: rErr };
  const items = MO_FACILITY_ITEMS.map((x, i) => ({ facility_id: facilityId, key: x.key, name: x.name, help: x.help, renew_months: x.renew_months, sort: i + 1 }));
  const { error: iErr } = await supabase.from('facility_compliance_items').insert(items);
  if (iErr) return { error: iErr };
  return {};
}

// <facility>/<staff id or "facility">/<random>.<ext>
export async function uploadFile(facilityId, folder, file) {
  if (file.size > FILE_MAX) return { error: { message: 'Files must be under 15 MB.' } };
  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'pdf';
  const path = `${facilityId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(FILE_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) return { error };
  return { path, name: file.name.slice(0, 200) };
}

export async function openFile(path) {
  const w = window.open('', '_blank');
  const { data, error } = await supabase.storage.from(FILE_BUCKET).createSignedUrl(path, 120);
  if (error || !data?.signedUrl) { if (w) w.close(); return false; }
  if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  return true;
}

export const fmtDay = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
export const staffName = s => (s?.name || '').trim() || (s?.email || '').split('@')[0] || 'Staff';
