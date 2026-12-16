// Home emergency plan (disaster preparedness for households and sitters).
// Parents fill it in on Home; it travels with the family's emergency card, sitters
// confirm they've read it, and sitters keep their own CPR / first aid / emergency training.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { esc } from '../../services/format';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import Collapsible from '../../components/ui/Collapsible';
import { useT, t, locale } from '../../lib/i18n';

export const HAZARDS = [
  { id: 'fire',     label: 'House fire',       icon: '🔥', tip: 'Get everyone out, stay out, and call 911 from outside. Crawl low under smoke. Feel doors before opening; use another way out if hot.' },
  { id: 'tornado',  label: 'Tornado',          icon: '🌪️', tip: 'Go to the shelter spot: lowest floor, interior room, away from windows. Cover heads and necks. Stay until the warning ends.' },
  { id: 'winter',   label: 'Winter storm',     icon: '❄️', tip: 'Stay inside, keep warm in one room, never use a grill or generator indoors. Check that children are dressed in layers.' },
  { id: 'power',    label: 'Power outage',     icon: '🔦', tip: 'Use flashlights, not candles. Keep the fridge closed. Unplug electronics. Call a parent if it lasts more than an hour.' },
  { id: 'flood',    label: 'Flooding',         icon: '🌊', tip: 'Move to higher ground. Never walk or drive through flood water: six inches can knock a child down.' },
  { id: 'heat',     label: 'Extreme heat',     icon: '🌡️', tip: 'Stay inside and cool, give water often, never leave a child in a car. Watch for dizziness or a hot, dry face.' },
  { id: 'earthquake', label: 'Earthquake',     icon: '🏚️', tip: 'Drop, cover and hold on under sturdy furniture. Stay away from windows. After shaking stops, check for gas smells.' },
  { id: 'hurricane',label: 'Hurricane',        icon: '🌀', tip: 'Follow evacuation orders. If staying, shelter in an interior room away from windows.' },
  { id: 'wildfire', label: 'Wildfire / smoke', icon: '🌲', tip: 'Keep windows closed, run air on recirculate, and be ready to leave with the go-bag when told.' },
  { id: 'lost',     label: 'Lost child',       icon: '🔎', tip: 'Search quickly nearby (pools and water first), then call 911 within minutes, then the parents.' },
  { id: 'poison',   label: 'Poisoning',        icon: '☠️', tip: 'Call Poison Control at 1-800-222-1222 (or 911 if not breathing or unconscious). Keep the container.' },
];

export const CHECKS = [
  { id: 'smoke',      group: 'Home safety', label: 'Smoke alarms tested this month' },
  { id: 'co',         group: 'Home safety', label: 'Carbon monoxide alarm working' },
  { id: 'extinguisher', group: 'Home safety', label: 'Fire extinguisher, and adults know how to use it' },
  { id: 'firstaid',   group: 'Home safety', label: 'First aid kit stocked' },
  { id: 'numbers',    group: 'Home safety', label: 'Emergency numbers posted (fridge or by the phone)' },
  { id: 'water',      group: 'Go-bag',      label: 'Water, a gallon per person per day, for 3 days' },
  { id: 'food',       group: 'Go-bag',      label: 'Food that keeps, for 3 days' },
  { id: 'meds',       group: 'Go-bag',      label: 'Medications (a week) and copies of prescriptions' },
  { id: 'baby',       group: 'Go-bag',      label: 'Diapers, wipes, formula or bottles if needed' },
  { id: 'light',      group: 'Go-bag',      label: 'Flashlight, radio and spare batteries' },
  { id: 'charger',    group: 'Go-bag',      label: 'Phone chargers and a battery pack' },
  { id: 'docs',       group: 'Go-bag',      label: 'Copies of IDs, insurance cards and birth certificates' },
  { id: 'cash',       group: 'Go-bag',      label: 'Some cash' },
  { id: 'clothes',    group: 'Go-bag',      label: 'A change of clothes for each person' },
  { id: 'comfort',    group: 'Go-bag',      label: 'A comfort item or small toy for each child' },
];

export const DRILL_KINDS = [
  { id: 'fire', label: 'Fire escape' }, { id: 'tornado', label: 'Tornado / shelter' }, { id: 'evacuation', label: 'Leave home with the go-bag' },
  { id: 'shelter', label: 'Shelter in place' }, { id: 'earthquake', label: 'Earthquake' }, { id: 'other', label: 'Other' },
];

export const RESOURCES = [
  { label: 'Ready.gov: make a family plan', href: 'https://www.ready.gov/plan' },
  { label: 'Ready.gov: build a kit', href: 'https://www.ready.gov/kit' },
  { label: 'Ready Kids (games and activities)', href: 'https://www.ready.gov/kids' },
  { label: 'Red Cross: home fire escape plan', href: 'https://www.redcross.org/get-help/how-to-prepare-for-emergencies/types-of-emergencies/fire/fire-escape-planning.html' },
  { label: 'Red Cross: CPR and first aid classes', href: 'https://www.redcross.org/take-a-class' },
];

const FIELDS = [
  { k: 'meet_near',      label: 'Meeting place near home',       ph: 'e.g. The mailbox at the end of the driveway' },
  { k: 'meet_far',       label: 'Meeting place away from home',  ph: 'e.g. Grandma’s house, 412 Oak St' },
  { k: 'shelter_spot',   label: 'Tornado / storm shelter spot',  ph: 'e.g. Basement bathroom; bike helmets are on the shelf' },
  { k: 'fire_exits',     label: 'Ways out in a fire',            ph: 'e.g. Front door, back door; kids’ rooms have a ladder under the bed' },
  { k: 'shutoffs',       label: 'Water, gas and electric shutoffs', ph: 'e.g. Breaker box in the garage; water valve under the kitchen sink' },
  { k: 'supplies_where', label: 'Where supplies are',            ph: 'e.g. First aid kit in the hall closet, extinguisher under the sink, go-bag by the back door' },
  { k: 'sitter_notes',   label: 'Anything else a sitter should know', ph: 'e.g. Neighbor Pam (next door, blue house) has a key and can help' },
];

const fmtD = d => d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysUntil = d => d ? Math.round((new Date(d + 'T12:00:00') - new Date(todayISO() + 'T12:00:00')) / 86400000) : null;

export async function loadHomePlan(familyId) {
  const { data } = await supabase.from('family_ep_plans').select('*').eq('family_id', familyId).maybeSingle();
  return data || null;
}

export function planFilled(plan) {
  if (!plan) return 0;
  return FIELDS.filter(f => (plan[f.k] || '').trim()).length + ((plan.out_of_area_name || plan.out_of_area_phone) ? 1 : 0);
}
export const PLAN_PARTS = FIELDS.length + 1;

// ─── Parent Home card ────────────────────────────────────────────────────────

export function HomePlanCard({ familyId, familyName, isParent }) {
  useT();
  const [plan,    setPlan]    = useState(undefined);
  const [drills,  setDrills]  = useState([]);
  const [sitters, setSitters] = useState([]);
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);

  const load = useCallback(async () => {
    const [p, { data: d }, { data: s }] = await Promise.all([
      loadHomePlan(familyId),
      supabase.from('family_ep_drills').select('*').eq('family_id', familyId).order('held_on', { ascending: false }).limit(20),
      isParent ? supabase.rpc('family_sitter_readiness', { p_family: familyId }) : Promise.resolve({ data: [] }),
    ]);
    setPlan(p); setDrills(d || []); setSitters(s || []);
  }, [familyId, isParent]);
  useEffect(() => { load(); }, [load]);
  if (plan === undefined) return null;

  const filled = planFilled(plan);
  const checked = CHECKS.filter(c => plan?.checks?.[c.id]).length;
  const last = drills[0];
  const practiceDue = !last || daysUntil(last.held_on) < -183;
  const removeDrill = async id => { await supabase.from('family_ep_drills').delete().eq('id', id); load(); };

  return (
    <>
      <Collapsible id="parent-home-plan" title={t('Home Emergency Plan')}
        summary={isParent && (filled < PLAN_PARTS || practiceDue) ? (filled < PLAN_PARTS ? t('{n}/{m} filled in', { n: filled, m: PLAN_PARTS }) : t('time to practice')) : null}
        actions={isParent && <button className="bp" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setEditing(true)}>{plan ? t('Edit') : t('Start')}</button>}>
        <div style={{ padding: '12px 14px', background: 'var(--card-bg)', borderRadius: 12, border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!plan ? (
            <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
              {t('Where to meet, where to shelter, and where the shutoffs and supplies are, so you and your sitters know what to do. It shows on your emergency card.')}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-dim)' }}>
              <span>📋 {t('{n}/{m} plan parts', { n: filled, m: PLAN_PARTS })}</span>
              <span>🎒 {t('{n}/{m} checklist', { n: checked, m: CHECKS.length })}</span>
              <span>{practiceDue ? '⚠️' : '✅'} {last ? t('Last practice {date}', { date: fmtD(last.held_on) }) : t('No practice logged')}</span>
            </div>
          )}
          {isParent && practiceDue && <div style={{ fontSize: 12, color: 'var(--warn-text,#B7791F)' }}>{t('Practice your fire escape and shelter plan with the kids at least twice a year.')}</div>}

          {isParent && sitters.length > 0 && (
            <div>
              <SectionLabel>{t('Your sitters')}</SectionLabel>
              {sitters.map(s => <SitterReadyRow key={s.sitter_id} s={s} hasPlan={!!plan}/>)}
            </div>
          )}

          {drills.length > 0 && (
            <div>
              <SectionLabel>{t('Practice log')}</SectionLabel>
              {drills.slice(0, 5).map(d => (
                <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                  <span style={{ flex: 1 }}><strong>{fmtD(d.held_on)}</strong> · {t(DRILL_KINDS.find(k => k.id === d.kind)?.label || d.kind)}{d.notes && <span style={{ color: 'var(--text-faint)' }}> · {d.notes}</span>}</span>
                  {isParent && <button className="bg" style={{ fontSize: 10, padding: '2px 7px' }} aria-label={t('Remove practice')} onClick={() => removeDrill(d.id)}>✕</button>}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {isParent && <button className="bg" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => setLogging(true)}>{t('+ Log a practice')}</button>}
            {plan && <button className="bg" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => printHomePlan(familyName, plan)}>🖨️ {t('Print plan')}</button>}
          </div>
          <Resources/>
        </div>
      </Collapsible>
      <HomePlanModal open={editing} onClose={() => setEditing(false)} familyId={familyId} plan={plan} onSaved={() => { setEditing(false); load(); }}/>
      <LogPracticeModal open={logging} onClose={() => setLogging(false)} familyId={familyId} onSaved={() => { setLogging(false); load(); }}/>
    </>
  );
}

function SitterReadyRow({ s, hasPlan }) {
  const cert = (until, on, label) => {
    if (!on) return <span style={{ color: 'var(--text-faint)' }}>{t('{label}: not added', { label })}</span>;
    const left = daysUntil(until);
    if (until && left < 0) return <span style={{ color: 'var(--err-text)' }}>{t('{label}: expired {date}', { label, date: fmtD(until) })}</span>;
    return <span style={{ color: left !== null && left <= 60 ? 'var(--warn-text,#B7791F)' : 'var(--ok-text,#2F855A)' }}>{until ? t('{label}: until {date}', { label, date: fmtD(until) }) : t('{label}: done {date}', { label, date: fmtD(on) })}</span>;
  };
  return (
    <div style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <strong style={{ flex: 1 }}>{s.name}</strong>
        {hasPlan && (s.ack_current
          ? <span className="sb sb-a" style={{ fontSize: 10 }}>{t('Read plan {date}', { date: fmtD(s.acked_at) })}</span>
          : <span className="sb sb-i" style={{ fontSize: 10 }}>{s.acked_at ? t('Plan changed since read') : t('Hasn’t read plan')}</span>)}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 3 }}>
        {cert(s.cpr_until, s.cpr_on, t('CPR'))}
        {cert(s.first_aid_until, s.first_aid_on, t('First aid'))}
        {s.emergency_on && <span style={{ color: 'var(--text-dim)' }}>{t('Emergency training {date}', { date: fmtD(s.emergency_on) })}</span>}
      </div>
    </div>
  );
}

function Resources() {
  return (
    <details style={{ fontSize: 12 }}>
      <summary style={{ cursor: 'pointer', color: 'var(--text-dim)' }}>{t('Planning resources')}</summary>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
        {RESOURCES.map(r => <li key={r.href}><a href={r.href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>{t(r.label)}</a></li>)}
      </ul>
    </details>
  );
}

// ─── Editor ─────────────────────────────────────────────────────────────────

function HomePlanModal({ open, onClose, familyId, plan, onSaved }) {
  useT();
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!open) return;
    setErr(null);
    setF({ hazards: plan?.hazards || ['fire', 'tornado', 'winter', 'power'], checks: plan?.checks || {},
      out_of_area_name: plan?.out_of_area_name || '', out_of_area_phone: plan?.out_of_area_phone || '',
      ...Object.fromEntries(FIELDS.map(x => [x.k, plan?.[x.k] || ''])) });
  }, [open, plan]);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const toggleHazard = id => set('hazards', f.hazards.includes(id) ? f.hazards.filter(h => h !== id) : [...f.hazards, id]);
  const toggleCheck = id => set('checks', { ...f.checks, [id]: !f.checks[id] });

  const save = async () => {
    setBusy(true); setErr(null);
    const row = { family_id: familyId, hazards: f.hazards, checks: Object.fromEntries(Object.entries(f.checks).filter(([, v]) => v)),
      out_of_area_name: f.out_of_area_name.trim() || null, out_of_area_phone: f.out_of_area_phone.trim() || null,
      ...Object.fromEntries(FIELDS.map(x => [x.k, (f[x.k] || '').trim() || null])) };
    const { error } = await supabase.from('family_ep_plans').upsert(row, { onConflict: 'family_id' });
    setBusy(false);
    if (error) setErr(t('Couldn’t save the plan. Please try again.')); else onSaved();
  };

  if (!open || !f.hazards) return null;
  const groups = [...new Set(CHECKS.map(c => c.group))];
  return (
    <Modal open={open} onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>{t('Home Emergency Plan')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 14 }}>{t('Your sitters see this on your emergency card. Fill in what you can; you can come back anytime.')}</div>
      {err && <div className="al al-e">{err}</div>}

      <SectionLabel>{t('What could happen where you live')}</SectionLabel>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
        {HAZARDS.map(h => (
          <button key={h.id} type="button" className={f.hazards.includes(h.id) ? 'bp' : 'bg'} style={{ fontSize: 11, padding: '5px 10px' }}
            aria-pressed={f.hazards.includes(h.id)} onClick={() => toggleHazard(h.id)}>{h.icon} {t(h.label)}</button>
        ))}
      </div>

      {FIELDS.map(x => (
        <label key={x.k} style={{ display: 'block', marginBottom: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>{t(x.label)}</span>
          <textarea className="fi" rows={2} maxLength={600} value={f[x.k]} placeholder={t(x.ph)} onChange={e => set(x.k, e.target.value)}/>
        </label>
      ))}
      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{t('Out-of-area contact')} <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>{t('(someone far away everyone checks in with when local lines are busy)')}</span></div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <input className="fi" style={{ flex: 2, minWidth: 140 }} maxLength={120} placeholder={t('Name')} value={f.out_of_area_name} onChange={e => set('out_of_area_name', e.target.value)}/>
        <input className="fi" style={{ flex: 1, minWidth: 120 }} maxLength={40} placeholder={t('Phone')} inputMode="tel" value={f.out_of_area_phone} onChange={e => set('out_of_area_phone', e.target.value)}/>
      </div>

      {groups.map(g => (
        <div key={g} style={{ marginBottom: 12 }}>
          <SectionLabel>{t(g)}</SectionLabel>
          {CHECKS.filter(c => c.group === g).map(c => (
            <label key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '3px 0' }}>
              <input type="checkbox" checked={!!f.checks[c.id]} onChange={() => toggleCheck(c.id)}/> {t(c.label)}
            </label>
          ))}
        </div>
      ))}

      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="bp" disabled={busy} onClick={save}>{busy ? <Spinner size={12}/> : t('Save plan')}</button>
        <button className="bg" style={{ flex: 1, justifyContent: 'center' }} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function LogPracticeModal({ open, onClose, familyId, onSaved }) {
  useT();
  const [f, setF] = useState({ held_on: todayISO(), kind: 'fire', notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  useEffect(() => { if (open) { setF({ held_on: todayISO(), kind: 'fire', notes: '' }); setErr(null); } }, [open]);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from('family_ep_drills').insert({ family_id: familyId, held_on: f.held_on, kind: f.kind, notes: f.notes.trim() || null });
    setBusy(false);
    if (error) setErr(t('Couldn’t save. Please try again.')); else onSaved();
  };
  return (
    <Modal open={open} onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 12 }}>{t('Log a practice')}</div>
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <input type="date" className="fi" style={{ flex: 1, minWidth: 140 }} value={f.held_on} max={todayISO()} onChange={e => setF(p => ({ ...p, held_on: e.target.value }))}/>
        <select className="fi" style={{ flex: 1, minWidth: 160 }} value={f.kind} onChange={e => setF(p => ({ ...p, kind: e.target.value }))}>
          {DRILL_KINDS.map(k => <option key={k.id} value={k.id}>{t(k.label)}</option>)}
        </select>
      </div>
      <textarea className="fi" rows={2} maxLength={1000} placeholder={t('How did it go? (optional)')} value={f.notes} onChange={e => setF(p => ({ ...p, notes: e.target.value }))}/>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button className="bp" disabled={busy || !f.held_on} onClick={save}>{busy ? <Spinner size={12}/> : t('Save')}</button>
        <button className="bg" style={{ flex: 1, justifyContent: 'center' }} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

// ─── On the emergency card (parents and sitters) ────────────────────────────

export function HomePlanSection({ familyId, plan, sitterView }) {
  useT();
  const [ack, setAck] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const loadAck = useCallback(async () => {
    if (!sitterView) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { data } = await supabase.from('family_ep_acks').select('*').eq('family_id', familyId).eq('user_id', user?.id).maybeSingle();
    setAck(data || null);
  }, [familyId, sitterView]);
  useEffect(() => { loadAck(); }, [loadAck]);

  if (!plan) return (
    <div>
      <SectionLabel>🏠 {t('Home emergency plan')}</SectionLabel>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', fontStyle: 'italic' }}>{t('The family hasn’t filled in a home plan yet.')}</div>
    </div>
  );
  const current = ack && ack.plan_updated_at && new Date(ack.plan_updated_at) >= new Date(plan.updated_at);
  const confirm = async () => {
    setBusy(true);
    await supabase.from('family_ep_acks').upsert({ family_id: familyId }, { onConflict: 'family_id,user_id' });
    setBusy(false); loadAck();
  };
  const Row = ({ label, value }) => !value ? null : (
    <div style={{ fontSize: 12, marginTop: 5 }}><span style={{ color: 'var(--text-faint)', fontWeight: 600 }}>{label}: </span>{value}</div>
  );
  const hz = HAZARDS.filter(h => plan.hazards?.includes(h.id));
  return (
    <div>
      <SectionLabel>🏠 {t('Home emergency plan')}</SectionLabel>
      {FIELDS.map(x => <Row key={x.k} label={t(x.label)} value={plan[x.k]}/>)}
      <Row label={t('Out-of-area contact')} value={[plan.out_of_area_name, plan.out_of_area_phone].filter(Boolean).join(' · ')}/>
      {hz.length > 0 && (
        <details style={{ marginTop: 8, fontSize: 12 }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('What to do:')} {hz.map(h => h.icon).join(' ')}</summary>
          {hz.map(h => <div key={h.id} style={{ marginTop: 6 }}><strong>{h.icon} {t(h.label)}.</strong> {t(h.tip)}</div>)}
        </details>
      )}
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>{plan.updated_by_name ? t('Updated {date} by {name}', { date: fmtD(plan.updated_at), name: plan.updated_by_name }) : t('Updated {date}', { date: fmtD(plan.updated_at) })}</div>
      {sitterView && ack !== undefined && (
        current
          ? <div className="al al-s" style={{ marginTop: 10 }}>{t('You confirmed you read this plan on {date}.', { date: fmtD(ack.acked_at) })}</div>
          : <button className="bp" style={{ marginTop: 10, width: '100%', justifyContent: 'center' }} disabled={busy} onClick={confirm}>
              {busy ? <Spinner size={12}/> : ack ? t('The plan changed: I’ve read the new version') : t('I’ve read this plan')}
            </button>
      )}
    </div>
  );
}

export function homePlanPrintHtml(plan) {
  if (!plan) return '';
  const row = (k, v) => v ? `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>` : '';
  const hz = HAZARDS.filter(h => plan.hazards?.includes(h.id));
  return `<h3>${esc(t('Home emergency plan'))}</h3><table>${FIELDS.map(x => row(t(x.label), plan[x.k])).join('')}${row(t('Out-of-area contact'), [plan.out_of_area_name, plan.out_of_area_phone].filter(Boolean).join(' · '))}</table>
${hz.length ? `<h3>${esc(t('What to do'))}</h3><table>${hz.map(h => row(t(h.label), t(h.tip))).join('')}</table>` : ''}`;
}

function printHomePlan(familyName, plan) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(t('Home emergency plan'))} · ${esc(familyName)}</title>
<style>body{font-family:'Helvetica Neue',Arial,sans-serif;color:#22244D;max-width:720px;margin:28px auto;padding:0 22px;font-size:13px}
h1{font-size:22px;margin:0 0 4px}h3{font-size:14px;margin:16px 0 4px}table{width:100%;border-collapse:collapse}
td{border-bottom:1px solid #ddd;padding:6px;vertical-align:top}td:first-child{width:36%;font-weight:600}
.box{border:1px solid #ccc;border-radius:8px;padding:8px 10px;margin-top:10px}@media print{.no-print{display:none}}</style></head><body>
<h1>${esc(t('Home emergency plan'))} · ${esc(familyName)}</h1>
<div style="font-weight:700;color:#C0392B">${esc(t('In a life-threatening emergency, call 911 first. Poison Control: 1-800-222-1222.'))}</div>
${homePlanPrintHtml(plan)}
<h3>${esc(t('Checklist'))}</h3><table>${CHECKS.map(c => `<tr><td>${plan.checks?.[c.id] ? '☑' : '☐'} ${esc(t(c.label))}</td><td>${esc(t(c.group))}</td></tr>`).join('')}</table>
<div style="font-size:11px;color:#666;margin-top:16px">${esc(t('Updated {date}. Printed {today}.', { date: fmtD(plan.updated_at), today: new Date().toLocaleDateString(locale()) }))}</div>
<div class="no-print" style="text-align:center;margin:22px 0"><button onclick="window.print()" style="padding:12px 28px;background:#E8553F;color:#fff;border:none;border-radius:999px;font-size:14px;font-weight:600;cursor:pointer">${esc(t('Print'))}</button></div>
</body></html>`;
  window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank');
}

// ─── Sitter's own training (Profile) ────────────────────────────────────────

const TRAIN_KINDS = [
  { id: 'cpr', label: 'CPR', icon: '❤️', years: 2 },
  { id: 'first_aid', label: 'First aid', icon: '🩹', years: 2 },
  { id: 'emergency', label: 'Emergency preparedness', icon: '🚨', years: null },
  { id: 'other', label: 'Other safety training', icon: '📘', years: null },
];

export function SitterTrainingCard({ sitterId }) {
  useT();
  const [rows, setRows] = useState(null);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('sitter_trainings').select('*').eq('sitter_id', sitterId).order('completed_on', { ascending: false });
    setRows(data || []);
  }, [sitterId]);
  useEffect(() => { load(); }, [load]);

  const start = kind => {
    const k = TRAIN_KINDS.find(x => x.id === kind);
    const exp = k.years ? (() => { const d = new Date(); d.setFullYear(d.getFullYear() + k.years); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : '';
    setErr(null); setF({ kind, title: '', provider: '', completed_on: todayISO(), expires_on: exp });
  };
  const save = async () => {
    if (f.expires_on && f.expires_on < f.completed_on) { setErr(t('The expiry date is before the completed date.')); return; }
    setBusy(true);
    const { error } = await supabase.from('sitter_trainings').insert({ kind: f.kind, title: f.title.trim() || null, provider: f.provider.trim() || null,
      completed_on: f.completed_on, expires_on: f.expires_on || null });
    setBusy(false);
    if (error) setErr(t('Couldn’t save. Please try again.')); else { setF(null); load(); }
  };
  const remove = async id => { await supabase.from('sitter_trainings').delete().eq('id', id); load(); };

  return (
    <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 6 }}>❤️ {t('Safety Training')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 12 }}>{t('Your CPR, first aid and emergency training. Families you work with see what’s current and when it expires.')}</div>
      {rows === null ? <Spinner size={14}/> : rows.length === 0
        ? <div style={{ fontSize: 12, color: 'var(--text-faint)', fontStyle: 'italic', marginBottom: 10 }}>{t('Nothing added yet.')}</div>
        : rows.map(r => {
            const k = TRAIN_KINDS.find(x => x.id === r.kind);
            const left = daysUntil(r.expires_on);
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                <span style={{ flex: 1 }}>{k?.icon} <strong>{r.title || (k && t(k.label))}</strong>{r.provider && <span style={{ color: 'var(--text-faint)' }}> · {r.provider}</span>}
                  <span style={{ display: 'block', fontSize: 11, color: r.expires_on && left < 0 ? 'var(--err-text)' : r.expires_on && left <= 60 ? 'var(--warn-text,#B7791F)' : 'var(--text-faint)' }}>
                    {t('Completed {date}', { date: fmtD(r.completed_on) })}{r.expires_on && (' · ' + (left < 0 ? t('expired {date}', { date: fmtD(r.expires_on) }) : t('good until {date}', { date: fmtD(r.expires_on) })))}
                  </span>
                </span>
                <button className="bg" style={{ fontSize: 10, padding: '2px 7px' }} aria-label={t('Remove training')} onClick={() => remove(r.id)}>✕</button>
              </div>
            );
          })}
      {!f ? (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {TRAIN_KINDS.map(k => <button key={k.id} className="bg" style={{ fontSize: 11, padding: '5px 10px' }} onClick={() => start(k.id)}>+ {t(k.label)}</button>)}
        </div>
      ) : (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {err && <div className="al al-e">{err}</div>}
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t(TRAIN_KINDS.find(k => k.id === f.kind)?.label || '')}</div>
          <input className="fi" maxLength={200} placeholder={t('Course name (optional)')} value={f.title} onChange={e => setF(p => ({ ...p, title: e.target.value }))}/>
          <input className="fi" maxLength={200} placeholder={t('Given by, e.g. American Red Cross (optional)')} value={f.provider} onChange={e => setF(p => ({ ...p, provider: e.target.value }))}/>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ flex: 1, minWidth: 140, fontSize: 12 }}>{t('Completed')}<input type="date" className="fi" value={f.completed_on} max={todayISO()} onChange={e => setF(p => ({ ...p, completed_on: e.target.value }))}/></label>
            <label style={{ flex: 1, minWidth: 140, fontSize: 12 }}>{t('Expires (if it does)')}<input type="date" className="fi" value={f.expires_on} onChange={e => setF(p => ({ ...p, expires_on: e.target.value }))}/></label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="bp" disabled={busy || !f.completed_on} onClick={save}>{busy ? <Spinner size={12}/> : t('Save')}</button>
            <button className="bg" onClick={() => setF(null)}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
