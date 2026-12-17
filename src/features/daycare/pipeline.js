// Enrollment pipeline (part C): prospective families from tour requests, applications and staff.
import { supabase } from '../../lib/supabase';
import { t } from '../../lib/i18n';

export const STAGES = [
  { id: 'new',       label: 'New',          color: '#E8845C' },
  { id: 'contacted', label: 'Contacted',    color: '#4AA3DF' },
  { id: 'toured',    label: 'Toured',       color: '#8B78D4' },
  { id: 'applied',   label: 'Applied',      color: '#D4A23A' },
  { id: 'waitlist',  label: 'Waitlist',     color: '#7A8BA0' },
  { id: 'offered',   label: 'Spot offered', color: '#2FA58E' },
  { id: 'enrolled',  label: 'Enrolled',     color: '#5DBB8A' },
  { id: 'closed',    label: 'Closed',       color: '#8A9BB0' },
];
export const stageOf = id => STAGES.find(s => s.id === id) || STAGES[0];
export const OPEN_STAGES = ['new', 'contacted', 'toured', 'applied', 'waitlist', 'offered'];
export const KIND_LABEL = { tour: 'Tour request', application: 'Application', manual: 'Added by staff' };

export const LEAD_COLS = 'id, kind, parent_name, email, phone, child_age, start_when, message, status, staff_note, created_at, children, desired_start, days_needed, '
  + 'second_parent_name, second_parent_email, second_parent_phone, how_heard, waitlist_room_id, waitlisted_at, priority, offered_at, offer_expires, '
  + 'family_id, fee_amount, fee_status, fee_note, fee_changed_by_name, fee_changed_at';

export async function loadLeads(facilityId) {
  const { data, error } = await supabase.from('facility_inquiries').select(LEAD_COLS)
    .eq('facility_id', facilityId).order('created_at', { ascending: false }).limit(500);
  if (error) console.error('load leads:', error);
  return data || [];
}

export async function loadRoomFill(facilityId) {
  const [{ data: rooms }, { data: en }] = await Promise.all([
    supabase.from('classrooms').select('id, name, color, capacity, age_group, active').eq('facility_id', facilityId).order('sort').order('name'),
    supabase.from('facility_enrollments').select('classroom_id').eq('facility_id', facilityId).eq('status', 'active'),
  ]);
  const filled = {};
  for (const e of en || []) if (e.classroom_id) filled[e.classroom_id] = (filled[e.classroom_id] || 0) + 1;
  return (rooms || []).map(r => ({ ...r, enrolled: filled[r.id] || 0, open: r.capacity == null ? null : Math.max(r.capacity - (filled[r.id] || 0), 0) }));
}

export const updateLead = (id, patch) =>
  supabase.from('facility_inquiries').update(patch).eq('id', id).select(LEAD_COLS).single();

export async function emailSpotOffer(inquiryId) {
  const { error } = await supabase.functions.invoke('daycare-notify', { body: { kind: 'spot_offer', inquiryId } });
  if (!error) return { ok: true };
  let msg = 'The email did not send.';
  try { msg = (await error.context?.json())?.error || msg; } catch {}
  return { ok: false, error: msg };
}

// Waitlist order inside a room: priority first, then who joined first
export const waitlistOrder = (a, b) =>
  (b.priority === true) - (a.priority === true) || new Date(a.waitlisted_at || a.created_at) - new Date(b.waitlisted_at || b.created_at);

// "1 yr 4 mo" on a given date (start date), from a YYYY-MM-DD birthday
export function ageOn(dob, onDate) {
  if (!dob) return '';
  const d = new Date(dob + 'T12:00:00'), on = onDate ? new Date(onDate + 'T12:00:00') : new Date();
  let m = (on.getFullYear() - d.getFullYear()) * 12 + (on.getMonth() - d.getMonth());
  if (on.getDate() < d.getDate()) m -= 1;
  if (m < 0) return t('not born yet');
  if (m < 24) return t('{n} mo', { n: m });
  return m % 12 ? t('{y} yr {m} mo', { y: Math.floor(m / 12), m: m % 12 }) : t('{n} yr', { n: Math.floor(m / 12) });
}

export const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);
export const daysSince = iso => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
export const addDaysIso = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
