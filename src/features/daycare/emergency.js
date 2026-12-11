// Emergency Preparedness reference data and status (20261210_daycare_emergency_prep.sql).
//
// Federal baseline: 45 CFR 98.41(a)(1)(vii), the CCDF rule that every state's child care
// standards must include emergency preparedness and response planning. Paraphrased from the
// LII copy (https://www.law.cornell.edu/cfr/text/45/98.41), checked 2026-12-09.
// Missouri: 5 CSR 25-500.087 and .090 (child care centers), 5 CSR 25-400.086 and .090
// (family child care homes), paraphrased from the LII copies checked 2026-12-09. Re-check the
// Missouri Code of State Regulations for later amendments.
//
// Each requirement says what proves it (`proof`), checked against the daycare's own records:
//   section:<key>    that plan section has been written
//   contacts:<cats>  each listed contact category has an entry
//   drill:<kinds>    a drill of one of those kinds within `frequency` months
//   alarm            every fire drill in the last 3 months had the alarm sounded
//   staffdrill       every childcare staff member took part in a drill in the last `frequency` months
//   training         every childcare staff member has emergency training within `frequency` months
//   attest           a "done on" entry (proof kept outside littleloop)
//   info             a rule to follow; nothing to record
// Any requirement can also be marked done with a "done on" entry. frequency = months.
import { supabase } from '../../lib/supabase';

export const DRILL_KINDS = [
  ['fire', 'Fire'], ['tornado', 'Tornado'], ['lockdown', 'Lockdown / intruder'], ['shelter', 'Shelter in place'],
  ['evacuation', 'Evacuation'], ['relocation', 'Relocation off site'], ['vehicle', 'Vehicle evacuation'],
  ['medical', 'Medical / CPR'], ['co', 'Carbon monoxide'], ['power', 'Power failure'], ['bomb', 'Bomb threat'],
  ['chemical', 'Chemical spill'], ['missing_child', 'Missing child'], ['flood', 'Flood'], ['earthquake', 'Earthquake'],
  ['other', 'Other'],
];
export const drillLabel = k => (DRILL_KINDS.find(d => d[0] === k) || [k, k])[1];
const DISASTER = 'tornado,lockdown,shelter,evacuation,relocation,vehicle,medical,co,power,bomb,chemical,missing_child,flood,earthquake,other';

export const EVENT_KINDS = [
  ['evacuation', 'Evacuation'], ['relocation', 'Relocation off site'], ['shelter', 'Shelter in place'],
  ['lockdown', 'Lockdown'], ['closure', 'Closure / early pickup'], ['other', 'Other emergency'],
];
export const CHILD_STATUS = [
  ['with_group', 'With their group', '#8A9BB0'], ['at_meeting', 'At the meeting place', '#4AA3DF'],
  ['picked_up', 'Picked up', '#3E9E6E'], ['hospital', 'At the hospital', '#E8962E'], ['missing', 'Missing', '#D8513C'],
];

export const CONTACT_CATS = [
  ['fire', 'Fire department'], ['police', 'Police'], ['ems', 'Ambulance / EMS'], ['poison', 'Poison control'],
  ['licensing', 'Child care licensing'], ['fire_marshal', 'State fire marshal'], ['emergency_mgmt', 'Emergency management'],
  ['utility', 'Utilities (gas, power, water)'], ['hospital', 'Hospital'], ['relocation', 'Relocation site'],
  ['transport', 'Transportation'], ['owner', 'Owner / director after hours'], ['other', 'Other'],
];
export const catLabel = c => (CONTACT_CATS.find(x => x[0] === c) || [c, c])[1];

// Plan sections, with what to write. Every daycare can rename, add or remove sections.
export const PLAN_SECTIONS = [
  { key: 'hazards', title: 'Emergencies this plan covers',
    guide: 'List the emergencies you plan for: fire, tornado, flood, chemical spill, carbon monoxide, power failure, bomb threat, intruder, a missing or kidnapped child, medical emergencies, and anything likely where you are.' },
  { key: 'evacuation', title: 'Evacuation',
    guide: 'Who sounds the alarm and calls 911, exit routes from each room, who carries the attendance sheet and emergency bag, the outside gathering spot, and how staff count children there.' },
  { key: 'meeting', title: 'Off-site meeting places',
    guide: 'Two places away from the building where you will take the children if you can\'t go back in: names, addresses, how you get there and who to call there.' },
  { key: 'relocation', title: 'Relocation',
    guide: 'Where children go if the building can\'t be used for a while, how they get there (walking, vehicles), and what goes with them.' },
  { key: 'shelter', title: 'Shelter in place',
    guide: 'The safe spot inside for tornadoes and outside hazards, how children get there, what is kept there, and who decides when it\'s safe.' },
  { key: 'lockdown', title: 'Lockdown',
    guide: 'How a lockdown is announced (you may use a code word), keeping children in rooms away from danger, accounting for every child until the all-clear, and who calls 911.' },
  { key: 'vehicle', title: 'Evacuating a vehicle',
    guide: 'How staff get children out of a vehicle during field trips or transport, and where they go.' },
  { key: 'special_needs', title: 'Infants, toddlers and children with special needs',
    guide: 'How you move infants (evacuation cribs, carriers), children who can\'t walk, children who sleep overnight, and children with disabilities or chronic medical conditions, including medicines that go with them.' },
  { key: 'supplies', title: 'Records and supplies',
    guide: 'Where attendance records, children\'s emergency information and the emergency supplies are kept, and who grabs them.' },
  { key: 'reunification', title: 'Contacting families and reunification',
    guide: 'How you tell families what happened and where to come (littleloop sends updates from the Emergency board), how you check ID and approved pickups, and how you record who took each child.' },
  { key: 'continuity', title: 'Continuity of operations',
    guide: 'Who is in charge if the director is away, keeping records safe, reopening, and caring for children if you\'re closed for a while.' },
  { key: 'medical', title: 'Medical emergencies',
    guide: 'CPR and first aid, who calls 911 and the family, who goes with the child, and what information goes with them.' },
];

// Federal baseline for every daycare.
const F = '45 CFR 98.41(a)(1)(vii)';
export const FEDERAL = [
  { key: 'f_evac', citation: F, proof: 'section:evacuation', title: 'Evacuation procedures',
    summary: 'Written procedures for evacuating the children for natural disasters and man-caused events.' },
  { key: 'f_reloc', citation: F, proof: 'section:relocation', title: 'Relocation procedures',
    summary: 'Written procedures for relocating children when the building can\'t be used.' },
  { key: 'f_shelter', citation: F, proof: 'section:shelter', title: 'Shelter-in-place procedures',
    summary: 'Written procedures for sheltering in place.' },
  { key: 'f_lock', citation: F, proof: 'section:lockdown', title: 'Lockdown procedures',
    summary: 'Written lockdown procedures, including for violence at the daycare.' },
  { key: 'f_train', citation: `${F}; 98.41(a)(2)`, proof: 'training', frequency: 12, title: 'Staff and volunteer emergency training',
    summary: 'Staff and volunteers are trained in emergency preparedness and response. Mark training as "Emergency preparedness" in Compliance → Staff. Default: every 12 months; your state may set more.' },
  { key: 'f_drills', citation: F, proof: `drill:fire,${DISASTER}`, frequency: 12, title: 'Practice drills',
    summary: 'Staff and children practice the plan with drills. The federal rule leaves how often to the state.' },
  { key: 'f_reunify', citation: F, proof: 'section:reunification', title: 'Communication and reunification with families',
    summary: 'A way to tell families what is happening and to reunite children with them.' },
  { key: 'f_coop', citation: F, proof: 'section:continuity', title: 'Continuity of operations',
    summary: 'A plan for keeping care going, or getting it back, after an emergency.' },
  { key: 'f_special', citation: F, proof: 'section:special_needs', title: 'Infants, toddlers and children with special needs',
    summary: 'The plan accommodates infants and toddlers, children with disabilities, and children with chronic medical conditions.' },
];

// Missouri: same items for centers and family homes, with each one's citation.
const MO = (center, home) => ({ center, home });
const MO_ITEMS = [
  { key: 'mo_plan', cite: MO('5 CSR 25-500.090(1)(A)-(B)', '5 CSR 25-400.090(1)(A)-(B)'), proof: 'section:hazards',
    title: 'Written plan for medical and non-medical emergencies',
    summary: 'Covers fire, tornado, flood, chemical spill, carbon monoxide, power failure, bomb threat, kidnapping or a missing child, evacuating the building, lockdown and evacuating a vehicle; takes into account children\'s ages and abilities, children who can\'t walk or sleep overnight, and the disasters likely in your area.' },
  { key: 'mo_vehicle', cite: MO('5 CSR 25-500.090(1)(A)4', '5 CSR 25-400.090(1)(A)'), proof: 'section:vehicle',
    title: 'Evacuating a vehicle', summary: 'The plan says how children are evacuated from a transport vehicle.' },
  { key: 'mo_records', cite: MO('5 CSR 25-500.090(1)(C)1', '5 CSR 25-400.090(1)(C)1'), proof: 'section:supplies',
    title: 'Where records and supplies are kept', summary: 'Where attendance records, emergency information and emergency supplies are.' },
  { key: 'mo_routes', cite: MO('5 CSR 25-500.090(1)(C)2', '5 CSR 25-400.090(1)(C)2'), proof: 'attest', frequency: 12,
    title: 'Exit-route diagrams', summary: 'Diagrams of the exit routes to a safe place outside and a safe place inside. Mark done when they are current.' },
  { key: 'mo_contacts', cite: MO('5 CSR 25-500.090(1)(C)3, (2)(B)1', '5 CSR 25-400.090(1)(C)3, (2)(B)1'), proof: 'contacts:fire,police,ems,poison,licensing',
    title: 'Emergency contact list', summary: 'Emergency phone numbers and the daycare\'s contacts, posted in each child-care room and by each phone.' },
  { key: 'mo_meeting', cite: MO('5 CSR 25-500.090(1)(C)4.F', '5 CSR 25-400.090(1)(C)4.F'), proof: 'section:meeting',
    title: 'Two off-site meeting places', summary: 'Two places away from the building where children are taken.' },
  { key: 'mo_relocate', cite: MO('5 CSR 25-500.090(1)(C)4.G', '5 CSR 25-400.090(1)(C)4.G'), proof: 'section:special_needs',
    title: 'Relocating children with special needs', summary: 'How everyone is relocated, including children who can\'t walk and children who sleep overnight.' },
  { key: 'mo_parents', cite: MO('5 CSR 25-500.090(1)(C)4.H', '5 CSR 25-400.090(1)(C)4.H'), proof: 'section:reunification',
    title: 'Contacting parents for reunification', summary: 'A system to contact and notify parents to help reunite them with their children.' },
  { key: 'mo_lockdown', cite: MO('5 CSR 25-500.090(1)(C)5', '5 CSR 25-400.090(1)(C)5'), proof: 'section:lockdown',
    title: 'Lockdown procedure', summary: 'How a lockdown is announced (a code word may be used), children kept in rooms away from danger, and accounted for until the all-clear.' },
  { key: 'mo_copies', cite: MO('5 CSR 25-500.090(2)(A)', '5 CSR 25-400.090(2)(A)'), proof: 'attest', frequency: 12,
    title: 'Copies of the plan', summary: 'A copy of the plan is always in the office and in each child-care room. Print it from the Plan view.' },
  { key: 'mo_posted', cite: MO('5 CSR 25-500.090(2)(B); 500.087(2)(E), (2)(F)3', '5 CSR 25-400.090(2)(B); 400.086(2)(C)3'), proof: 'attest', frequency: 12,
    title: 'Posted in each room', summary: 'The fire and tornado evacuation plan, the room\'s evacuation route, the emergency numbers, and special instructions for infants and children who can\'t walk are posted (centers: in each room; homes: in a central place).' },
  { key: 'mo_fire', cite: MO('5 CSR 25-500.087(2)(F)', '5 CSR 25-400.086(2)(C)'), proof: 'drill:fire', frequency: 1,
    title: 'Monthly fire drill', summary: 'At least one fire drill a month, recorded with the date, type of drill, time to evacuate and number of children present. Drills simulate a real fire: no collecting belongings, go to the set outside spot, stay there until recalled.' },
  { key: 'mo_disaster', cite: MO('5 CSR 25-500.087(2)(F); 500.090(3)(A)', '5 CSR 25-400.086(2)(C); 400.090(3)(A)'), proof: `drill:${DISASTER}`, frequency: 3,
    title: 'Disaster drill every 3 months', summary: 'A disaster or emergency drill at least every three months; disaster drills include tornado drills.' },
  { key: 'mo_tornado', cite: MO('5 CSR 25-500.087(2)(F)', '5 CSR 25-400.086(2)(C)'), proof: 'drill:tornado', frequency: 12,
    title: 'Tornado drills', summary: 'Disaster drills must include tornado drills. Default: at least one a year; change it to match your fire inspector.' },
  { key: 'mo_all', cite: MO('5 CSR 25-500.090(3)(A)', '5 CSR 25-400.090(3)(A)'), proof: 'staffdrill', frequency: 3,
    title: 'Every staff member in a drill', summary: 'Records show all staff and children took part in a drill at least every three months. Tick who took part when you log a drill.' },
  { key: 'mo_alarm', cite: MO('5 CSR 25-500.087(2)(F)4', null), proof: 'alarm', frequency: 3, centerOnly: true,
    title: 'Fire alarm used in fire drills', summary: 'The building\'s fire alarm is activated in every fire drill.' },
  { key: 'mo_review', cite: MO('5 CSR 25-500.090(3)(B)', '5 CSR 25-400.090(3)(B)'), proof: 'attest', frequency: 12,
    title: 'Review with staff and children', summary: 'Staff and children review staff duties, drill procedures (fire, tornado, carbon monoxide, power failure, bomb threat, chemical spill, intruder, CPR and medical), how to respond to alarms, and using the fire extinguisher. The rule sets no schedule; default every 12 months.' },
  { key: 'mo_report', cite: MO('5 CSR 25-500.087(2)(L)', null), proof: 'info', centerOnly: true,
    title: 'Report fires right away', summary: 'Any fire is reported immediately to the State Fire Marshal and to state child care licensing.' },
];

export const STATES_BUILT_IN = { MO: 'Missouri' };
const stateCode = s => {
  const v = String(s || '').trim().toUpperCase();
  return v === 'MISSOURI' ? 'MO' : v;
};

// Built-in requirements for this daycare: federal + its state's pack.
export function builtIns(facilityState, ruleSet) {
  const out = FEDERAL.map(r => ({ ...r, group: 'Federal' }));
  if (stateCode(facilityState) === 'MO') {
    for (const r of MO_ITEMS) {
      if (r.centerOnly && ruleSet === 'home') continue;
      out.push({ ...r, citation: r.cite[ruleSet === 'home' ? 'home' : 'center'] || r.cite.center, group: 'Missouri' });
    }
  }
  return out;
}

// Merge the daycare's own changes and custom items.
export function requirements(d, facilityState) {
  const own = Object.fromEntries((d.reqs || []).map(r => [r.key, r]));
  const list = builtIns(facilityState, d.settings?.rule_set || 'center').map(b => {
    const o = own[b.key];
    return { ...b, builtIn: true, off: !!o?.off, note: o?.note || null, rowId: o?.id || null,
      frequency: o?.frequency_months ?? b.frequency ?? null, defaultFrequency: b.frequency ?? null };
  });
  for (const r of d.reqs || []) {
    if (!r.custom) continue;
    list.push({ key: r.key, title: r.title, citation: r.citation, summary: r.summary, proof: 'attest', group: 'Your own',
      frequency: r.frequency_months, off: r.off, note: r.note, rowId: r.id, custom: true });
  }
  return list;
}


// Local calendar dates (YYYY-MM-DD), not UTC, so evening entries don't land on tomorrow
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const monthsAgo = n => { const d = new Date(); d.setMonth(d.getMonth() - n); return iso(d); };
const addMonths = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setMonth(d.getMonth() + n); return iso(d); };
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };

// { state: 'ok'|'due'|'overdue'|'missing'|'off'|'info', detail, due_on }
export function evaluate(r, d) {
  if (r.off) return { state: 'off', detail: 'Doesn\'t apply here' };
  if (r.proof === 'info') return { state: 'info', detail: 'A rule to follow' };
  const freq = r.frequency;
  const attests = (d.attests || []).filter(a => a.req_key === r.key).sort((a, b) => b.done_on.localeCompare(a.done_on));
  const lastAttest = attests[0]?.done_on || null;
  const timed = (last, label) => {
    if (!last) return { state: 'missing', detail: label || 'Nothing recorded yet' };
    if (!freq) return { state: 'ok', detail: `Done ${fmtD(last)}`, last };
    const due = addMonths(last, freq);
    // "Due soon" window: a week for monthly items, a month for anything longer
    const soonFrom = freq >= 3 ? addMonths(due, -1) : addDays(due, -7);
    if (due < today()) return { state: 'overdue', detail: `Last done ${fmtD(last)}`, due_on: due, last };
    return { state: today() >= soonFrom ? 'due' : 'ok', detail: `Last done ${fmtD(last)}`, due_on: due, last };
  };
  const [kind, arg] = String(r.proof).split(':');
  if (kind === 'attest') return timed(lastAttest, 'Mark it done when it is');
  if (kind === 'section') {
    const s = (d.sections || []).find(x => x.key === arg);
    if (s && (s.body || '').trim().length >= 20) return { state: 'ok', detail: `Plan section written ${fmtD(s.updated_at)}` };
    if (lastAttest) return timed(lastAttest);
    return { state: 'missing', detail: `Write the "${(PLAN_SECTIONS.find(p => p.key === arg) || {}).title || arg}" section` };
  }
  if (kind === 'contacts') {
    const need = arg.split(',');
    const missing = need.filter(c => !(d.contacts || []).some(x => x.category === c));
    if (!missing.length) return { state: 'ok', detail: 'All listed' };
    return { state: 'missing', detail: `Add: ${missing.map(catLabel).join(', ')}` };
  }
  if (kind === 'drill') {
    const kinds = arg.split(',');
    const last = (d.drills || []).filter(x => kinds.includes(x.kind)).map(x => x.drill_on).sort().pop() || null;
    const best = [last, lastAttest].filter(Boolean).sort().pop() || null;
    return timed(best, 'No drill logged yet');
  }
  if (kind === 'alarm') {
    const since = monthsAgo(freq || 3);
    const fire = (d.drills || []).filter(x => x.kind === 'fire' && !x.actual && x.drill_on >= since);
    if (!fire.length) return { state: 'missing', detail: 'No fire drills in this period' };
    const bad = fire.filter(x => !x.alarm_used).length;
    return bad ? { state: 'overdue', detail: `${bad} fire drill${bad > 1 ? 's' : ''} without the alarm` } : { state: 'ok', detail: `${fire.length} fire drill${fire.length > 1 ? 's' : ''}, alarm used` };
  }
  if (kind === 'staffdrill' || kind === 'training') {
    const since = monthsAgo(freq || 12);
    const staff = (d.staff || []).filter(s => ['director', 'office', 'teacher'].includes(s.role));
    if (!staff.length) return { state: 'missing', detail: 'No staff yet' };
    const has = kind === 'staffdrill'
      ? s => (d.drills || []).some(x => x.drill_on >= since && (x.staff_ids || []).includes(s.id))
      : s => (d.training || []).some(t => t.staff_id === s.id && t.emergency && t.taken_on >= since);
    const missing = staff.filter(s => !has(s));
    if (!missing.length) return { state: 'ok', detail: `All ${staff.length} staff` };
    return { state: missing.length === staff.length ? 'missing' : 'overdue',
      detail: `Missing: ${missing.slice(0, 4).map(s => (s.name || s.email || 'Staff').split(' ')[0]).join(', ')}${missing.length > 4 ? ` +${missing.length - 4}` : ''}` };
  }
  return { state: 'missing', detail: '' };
}

export const STATE_META = {
  overdue: { label: 'Overdue', color: '#D8513C', rank: 0 },
  missing: { label: 'Missing', color: '#D8513C', rank: 0 },
  due:     { label: 'Due soon', color: '#E8962E', rank: 1 },
  ok:      { label: 'Current', color: '#3E9E6E', rank: 3 },
  info:    { label: 'Rule', color: '#8A9BB0', rank: 4 },
  off:     { label: 'Off', color: '#8A9BB0', rank: 5 },
};

export async function loadEP(facilityId) {
  const q = t => supabase.from(t).select('*').eq('facility_id', facilityId);
  const [settings, reqs, attests, sections, contacts, drills, staff, training, events] = await Promise.all([
    supabase.from('daycare_ep_settings').select('*').eq('facility_id', facilityId).maybeSingle(),
    q('daycare_ep_reqs').order('sort').order('updated_at'),
    q('daycare_ep_attests').order('done_on', { ascending: false }),
    q('daycare_ep_sections').order('sort').order('title'),
    q('daycare_ep_contacts').order('sort').order('created_at'),
    q('daycare_ep_drills').order('drill_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('facility_staff').select('id, name, email, role, user_id').eq('facility_id', facilityId).eq('status', 'active').order('name'),
    supabase.from('staff_training').select('id, staff_id, taken_on, title, hours, emergency').eq('facility_id', facilityId).order('taken_on', { ascending: false }),
    q('daycare_ep_events').order('started_at', { ascending: false }).limit(20),
  ]);
  const err = [settings, reqs, attests, sections, contacts, drills, staff, events].find(r => r.error)?.error;
  return {
    error: err || null,
    settings: settings.data || null, reqs: reqs.data || [], attests: attests.data || [], sections: sections.data || [],
    contacts: contacts.data || [], drills: drills.data || [], staff: staff.data || [], training: training.data || [],
    events: events.data || [],
  };
}

// First visit by the director/office: settings + the starter plan sections (empty).
export async function seedEP(facilityId) {
  const { error } = await supabase.from('daycare_ep_settings').upsert({ facility_id: facilityId }, { onConflict: 'facility_id', ignoreDuplicates: true });
  if (error) return { error };
  const rows = PLAN_SECTIONS.map((s, i) => ({ facility_id: facilityId, key: s.key, title: s.title, body: null, sort: i + 1 }));
  const { error: e2 } = await supabase.from('daycare_ep_sections').upsert(rows, { onConflict: 'facility_id,key', ignoreDuplicates: true });
  return { error: e2 || null };
}

export const fmtD = iso => iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
export const fmtT = iso => iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
