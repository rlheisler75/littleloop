import { supabase } from '../../lib/supabase';
import { localDate, addDays, fmtDate } from './enrollment';

// Vehicles, trips and mileage (part E).

export const VEHICLE_KINDS = [
  { id: 'van',   icon: '🚐', label: 'Van' },
  { id: 'bus',   icon: '🚌', label: 'Bus' },
  { id: 'car',   icon: '🚗', label: 'Car' },
  { id: 'suv',   icon: '🚙', label: 'SUV' },
  { id: 'other', icon: '🚘', label: 'Other' },
];
export const vehicleKind = id => VEHICLE_KINDS.find(k => k.id === id) || VEHICLE_KINDS[0];

export const PURPOSES = [
  { id: 'field_trip', icon: '🦒', label: 'Field trip' },
  { id: 'pickup',     icon: '🏫', label: 'School pickup' },
  { id: 'dropoff',    icon: '🎒', label: 'School drop-off' },
  { id: 'errand',     icon: '🛒', label: 'Errand' },
  { id: 'other',      icon: '✨', label: 'Other' },
];
export const purposeOf = id => PURPOSES.find(p => p.id === id) || PURPOSES[PURPOSES.length - 1];

export const SERVICE_KINDS = [
  { id: 'oil',        label: 'Oil change' },
  { id: 'tires',      label: 'Tires' },
  { id: 'brakes',     label: 'Brakes' },
  { id: 'inspection', label: 'Inspection' },
  { id: 'repair',     label: 'Repair' },
  { id: 'cleaning',   label: 'Cleaning' },
  { id: 'other',      label: 'Other' },
];
export const serviceKind = id => SERVICE_KINDS.find(k => k.id === id)?.label || 'Other';

// What's due on a vehicle: [{ label, state: 'overdue'|'soon', text }]
export function vehicleAlerts(v, today = localDate()) {
  const out = [];
  const soon = addDays(today, 30);
  for (const [key, label] of [['registration_due', 'Registration'], ['insurance_due', 'Insurance'], ['inspection_due', 'Inspection']]) {
    const d = v[key];
    if (!d) continue;
    if (d < today) out.push({ label, state: 'overdue', date: d, text: `${label} expired ${fmtDate(d)}` });
    else if (d <= soon) out.push({ label, state: 'soon', date: d, text: `${label} due ${fmtDate(d)}` });
  }
  if (v.next_service_miles && v.odometer != null) {
    const left = v.next_service_miles - v.odometer;
    if (left <= 0) out.push({ label: 'Service', state: 'overdue', at: v.next_service_miles, text: `Service was due at ${v.next_service_miles.toLocaleString()} mi` });
    else if (left <= 500) out.push({ label: 'Service', state: 'soon', left, text: `Service due in ${left.toLocaleString()} mi` });
  }
  return out;
}

export const money = n => `$${Number(n || 0).toFixed(2)}`;
export const miles = n => `${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 1 })} mi`;
export const timeOf = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const dateTime = ts => `${new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeOf(ts)}`;
export function elapsed(ts) {
  const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

// ── Data ─────────────────────────────────────────────────────────────────────
export async function loadVehicles(facilityId) {
  const { data, error } = await supabase.from('daycare_vehicles').select('*').eq('facility_id', facilityId).order('active', { ascending: false }).order('name');
  if (error) console.error('loadVehicles:', error);
  return data || [];
}

export async function loadSettings(facilityId) {
  const { data } = await supabase.from('daycare_transport_settings').select('*').eq('facility_id', facilityId).maybeSingle();
  return data || { facility_id: facilityId, mileage_rate: null };
}

// Enrolled children with their room, for picking who's on board
export async function loadRoster(facilityId) {
  const [{ data: en }, { data: rooms }] = await Promise.all([
    supabase.from('facility_enrollments').select('child_id, classroom_id').eq('facility_id', facilityId).eq('status', 'active'),
    supabase.from('classrooms').select('id, name').eq('facility_id', facilityId).eq('active', true).order('sort').order('name'),
  ]);
  const ids = (en || []).map(e => e.child_id);
  const { data: kids } = ids.length
    ? await supabase.from('children').select('id, name, preferred_name, avatar').in('id', ids).order('name')
    : { data: [] };
  const roomOf = Object.fromEntries((en || []).map(e => [e.child_id, e.classroom_id]));
  return { rooms: rooms || [], kids: (kids || []).map(k => ({ ...k, classroom_id: roomOf[k.id] || null })) };
}

// Month as YYYY-MM -> [first day, first day of next month]
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const pad = n => String(n).padStart(2, '0');
  return [`${y}-${pad(m)}-01`, m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`];
}
export const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 15).toLocaleDateString([], { month: 'long', year: 'numeric' }); };
export const thisMonth = () => localDate().slice(0, 7);
export const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 15); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

export function tripsCsv(trips, vehicleName) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Date', 'Start', 'End', 'Driver', 'Vehicle', 'Purpose', 'Destination', 'Children', 'Start odometer', 'End odometer', 'Miles', 'Walk-through by', 'Payback'].map(q).join(',')];
  for (const t of trips) rows.push([
    localDate(new Date(t.started_at)), timeOf(t.started_at), t.ended_at ? timeOf(t.ended_at) : '', t.driver_name,
    t.own_car ? 'Own car' : vehicleName(t.vehicle_id), purposeOf(t.purpose).label, t.destination, t.children_count,
    t.start_odometer, t.end_odometer, t.miles, t.walkthrough_name,
    t.reimburse_status === 'approved' ? money(t.reimburse_amount) : t.reimburse_status === 'pending' ? 'Pending' : '',
  ].map(q).join(','));
  return rows.join('\r\n');
}

export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
