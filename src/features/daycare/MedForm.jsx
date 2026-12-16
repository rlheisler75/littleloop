// The medication permission form. A parent fills it in and signs it in the app; staff use the same
// form to copy a paper form a parent signed. Once the daycare checks the medicine in, it can't change.
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { plain } from '../../lib/i18n';
import { localDate, addDays } from './enrollment';
import { errText } from './api';
import { childName } from './learning';
import { ROUTES } from './meds';

const small = { fontSize: 12, padding: '5px 10px' };

export default function MedForm({ facility, kids, edit = null, staff = false, signerName = '', onClose, onSaved, t = plain }) {
  const [f, setF] = useState(() => edit ? {
    ...edit, times: (edit.times || []).map(x => x.slice(0, 5)), min_hours: edit.min_hours ?? '', reason: edit.reason || '',
    prescriber: edit.prescriber || '', rx_number: edit.rx_number || '', instructions: edit.instructions || '', as_needed_when: edit.as_needed_when || '',
  } : {
    child_id: kids.length === 1 ? kids[0].id : '', med_name: '', reason: '', dose: '', route: 'mouth', kind: 'scheduled', times: ['12:00'],
    as_needed_when: '', min_hours: '', prescription: false, prescriber: '', rx_number: '', start_on: localDate(), end_on: addDays(localDate(), 9),
    storage: 'room', instructions: '', parent_signed_name: staff ? '' : signerName, received: false, agree: false,
  });
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState('');
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.child_id) return setErr(t('Choose the child.'));
    if (!f.med_name.trim() || !f.dose.trim()) return setErr(t('Add the medicine and the amount to give.'));
    if (f.kind === 'scheduled' && !f.times.filter(Boolean).length) return setErr(t('Add at least one time to give it.'));
    if (f.kind === 'as_needed' && !f.as_needed_when.trim()) return setErr(t('Say when to give it (for example: a temperature over 101°F).'));
    if (f.end_on < f.start_on) return setErr(t('The last day is before the first day.'));
    if (!f.parent_signed_name.trim()) return setErr(staff ? t('Type the name of the parent who signed the paper form.') : t('Type your full name to sign.'));
    if (!staff && !edit && !f.agree) return setErr(t('Tick the box to give permission.'));
    setBusy(true);
    const row = {
      med_name: f.med_name.trim(), reason: f.reason.trim() || null, dose: f.dose.trim(), route: f.route, kind: f.kind,
      times: f.kind === 'scheduled' ? f.times.filter(Boolean).map(x => x.length === 5 ? x + ':00' : x) : [],
      as_needed_when: f.kind === 'as_needed' ? f.as_needed_when.trim() : null,
      min_hours: f.kind === 'as_needed' && f.min_hours !== '' ? Number(f.min_hours) : null,
      prescription: f.prescription, prescriber: f.prescription ? f.prescriber.trim() || null : null, rx_number: f.prescription ? f.rx_number.trim() || null : null,
      start_on: f.start_on, end_on: f.end_on, storage: f.storage, instructions: f.instructions.trim() || null,
      parent_signed_name: f.parent_signed_name.trim(),
    };
    const { error } = edit
      ? await supabase.from('daycare_med_permissions').update(row).eq('id', edit.id)
      : await supabase.from('daycare_med_permissions').insert({ ...row, facility_id: facility.id, child_id: f.child_id,
          ...(staff && f.received ? { status: 'active', received_at: new Date().toISOString() } : {}) });
    setBusy(false);
    if (error) return setErr(errText(error));
    onSaved();
  }

  const lab = (txt, el) => <div><label className="fl">{txt}</label>{el}</div>;
  return (
    <Modal open onClose={onClose}>
      <form onSubmit={save} style={{ maxWidth: 560 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 4 }}>
          {edit ? t('Change medication form') : staff ? t('Add a signed paper form') : t('Medication permission')}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
          {staff ? t("Copy what the parent wrote on the signed form, and keep the paper in the child's file.")
                 : t('{daycare} can only give medicine with your dated, signed permission. Bring it in its original container, labeled with your child\'s name.', { daycare: facility.name })}
        </div>
        {err && <div className="al al-e">{err}</div>}
        {!edit && kids.length > 1 && lab(t('Child'),
          <select className="fi" value={f.child_id} onChange={e => set('child_id', e.target.value)}>
            <option value="">{t('Choose…')}</option>
            {kids.map(k => <option key={k.id} value={k.id}>{childName(k)}</option>)}
          </select>)}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 10px' }}>
          {lab(t('Medicine'), <input className="fi" value={f.med_name} maxLength={120} onChange={e => set('med_name', e.target.value)} placeholder={t('e.g. Amoxicillin 250 mg/5 mL')}/>)}
          {lab(t('Amount each time'), <input className="fi" value={f.dose} maxLength={80} onChange={e => set('dose', e.target.value)} placeholder={t('e.g. 5 mL')}/>)}
          {lab(t('How it\'s given'), <select className="fi" value={f.route} onChange={e => set('route', e.target.value)}>
            {ROUTES.map(([id, l]) => <option key={id} value={id}>{t(l)}</option>)}</select>)}
          {lab(t('What it\'s for'), <input className="fi" value={f.reason} maxLength={300} onChange={e => set('reason', e.target.value)} placeholder={t('e.g. Ear infection')}/>)}
        </div>

        <label className="fl">{t('When to give it')}</label>
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {[['scheduled', t('At set times')], ['as_needed', t('Only when needed')]].map(([id, l]) => (
            <button key={id} type="button" className="chip" onClick={() => set('kind', id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: f.kind === id ? 'var(--accent)' : undefined, color: f.kind === id ? '#fff' : undefined }}>{l}</button>
          ))}
        </div>
        {f.kind === 'scheduled' ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            {f.times.map((x, i) => (
              <span key={i} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                <input className="fi" type="time" value={x} onChange={e => set('times', f.times.map((y, j) => j === i ? e.target.value : y))} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/>
                {f.times.length > 1 && <button type="button" className="bg" style={small} onClick={() => set('times', f.times.filter((_, j) => j !== i))}>✕</button>}
              </span>
            ))}
            {f.times.length < 6 && <button type="button" className="bg" style={small} onClick={() => set('times', [...f.times, '15:00'])}>{t('+ Another time')}</button>}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0 10px' }}>
            {lab(t('Give it when'), <input className="fi" value={f.as_needed_when} maxLength={300} onChange={e => set('as_needed_when', e.target.value)} placeholder={t('e.g. Temperature over 101°F, or wheezing')}/>)}
            {lab(t('Hours apart (at least)'), <input className="fi" type="number" min="0.5" max="72" step="0.5" value={f.min_hours} onChange={e => set('min_hours', e.target.value)} placeholder="6"/>)}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0 10px' }}>
          {lab(t('First day'), <input className="fi" type="date" value={f.start_on} onChange={e => set('start_on', e.target.value)}/>)}
          {lab(t('Last day'), <input className="fi" type="date" value={f.end_on} onChange={e => set('end_on', e.target.value)}/>)}
          {lab(t('Keep it'), <select className="fi" value={f.storage} onChange={e => set('storage', e.target.value)}>
            <option value="room">{t('At room temperature')}</option><option value="fridge">{t('In the refrigerator')}</option></select>)}
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '2px 0 8px' }}>
          <input type="checkbox" checked={f.prescription} onChange={e => set('prescription', e.target.checked)}/> {t('Prescription medicine')}
        </label>
        {f.prescription && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0 10px' }}>
            {lab(t('Doctor'), <input className="fi" value={f.prescriber} maxLength={120} onChange={e => set('prescriber', e.target.value)}/>)}
            {lab(t('Rx number'), <input className="fi" value={f.rx_number} maxLength={40} onChange={e => set('rx_number', e.target.value)}/>)}
          </div>
        )}
        {lab(t('Anything else staff should know'), <textarea className="fi" rows={2} value={f.instructions} maxLength={1000} onChange={e => set('instructions', e.target.value)}
          placeholder={t('e.g. Give with food. Watch for a rash.')}/>)}

        {lab(staff ? t('Parent who signed the paper form') : t('Your full name (your signature)'),
          <input className="fi" value={f.parent_signed_name} maxLength={100} onChange={e => set('parent_signed_name', e.target.value)}/>)}
        {!staff && !edit && (
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, marginBottom: 12, lineHeight: 1.5 }}>
            <input type="checkbox" checked={f.agree} onChange={e => set('agree', e.target.checked)} style={{ marginTop: 3 }}/>
            {t('I give {daycare} permission to give my child this medicine as written above, between these dates.', { daycare: facility.name })}
          </label>
        )}
        {staff && !edit && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12 }}>
            <input type="checkbox" checked={f.received} onChange={e => set('received', e.target.checked)}/>
            {t("The medicine is here, in its original container, labeled with the child's name")}
          </label>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="bp" type="submit" disabled={busy}>{busy ? <Spinner/> : edit ? t('Save changes') : staff ? t('Save') : t('Sign and send')}</button>
          <button className="bg" type="button" onClick={onClose}>{t('Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}
