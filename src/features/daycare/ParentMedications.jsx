// Parent, under a connected daycare: sign a medication permission form, see whether the daycare has
// checked the medicine in, every dose given, and stop a medicine.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { useT } from '../../lib/i18n';
import { localDate } from './enrollment';
import { errText } from './api';
import { childName } from './learning';
import MedForm from './MedForm';
import { loadMeds, permState, STATE, whenText, routeLabel, stampText, dayText, outcomeLabel } from './meds';

const small = { fontSize: 12, padding: '5px 10px' };

export default function ParentMedications({ facility, kids, onClose }) {
  const t = useT();
  const [d,    setD]    = useState(null);
  const [err,  setErr]  = useState('');
  const [form, setForm] = useState(null);   // null | {} | perm
  const [stop, setStop] = useState(null);
  const [reason, setReason] = useState('');
  const [signer, setSigner] = useState('');
  const ids = kids.map(k => k.id);

  const load = useCallback(async () => {
    try { setD(await loadMeds(facility.id, { childIds: ids, days: 120 })); }
    catch (e) { setErr(errText(e)); }
  }, [facility.id, ids.join(',')]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setSigner(data.user?.user_metadata?.name || ''));
  }, []);

  async function doStop() {
    setErr('');
    const { error } = await supabase.from('daycare_med_permissions').update({ status: 'stopped', stop_reason: reason.trim() || null }).eq('id', stop.id);
    if (error) return setErr(errText(error));
    setStop(null); setReason(''); load();
  }

  const today = localDate();
  const kid = id => kids.find(k => k.id === id);
  const label = s => t(STATE[s].label);
  return (
    <Modal open onClose={onClose}>
      <div style={{ maxWidth: 600 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>💊 {t('Medications')}</div>
          <button className="bg" style={small} onClick={onClose}>{t('Close')}</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
          {t('Fill in and sign a form for each medicine you want {daycare} to give. You\'ll get a notice every time a dose is given.', { daycare: facility.name })}
        </div>
        {err && <div className="al al-e">{err}</div>}
        <button className="bp" style={{ marginBottom: 12 }} onClick={() => setForm({})}>{t('+ New medication form')}</button>
        {!d ? <div style={{ textAlign: 'center', padding: 20 }}><Spinner/></div>
          : !d.perms.length ? <div className="al al-i">{t('No medication forms yet.')}</div>
          : d.perms.map(p => {
              const s = permState(p, today);
              const doses = d.doses.filter(x => x.permission_id === p.id && !x.voided_at);
              return (
                <div key={p.id} className="card" style={{ padding: '12px 14px', marginBottom: 10, opacity: ['ended', 'stopped'].includes(s) ? .75 : 1 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{kids.length > 1 ? `${childName(kid(p.child_id))} · ` : ''}{p.med_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{p.dose} · {routeLabel(p.route, t)} · {whenText(p, t)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{dayText(p.start_on)} – {dayText(p.end_on)} · {t('signed by {name}', { name: p.parent_signed_name })}</div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 700, color: STATE[s].color, whiteSpace: 'nowrap' }}>{label(s)}</span>
                  </div>
                  {s === 'pending' && <div style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 6 }}>{t('Bring the medicine in its original container, labeled with your child\'s name. Staff will check it in.')}</div>}
                  {p.received_at && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t('Checked in by {name}, {when}', { name: p.received_by_name, when: stampText(p.received_at) })}</div>}
                  {p.stopped_at && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t('Stopped by {name}, {when}', { name: p.stopped_by_name, when: stampText(p.stopped_at) })}{p.stop_reason ? `: ${p.stop_reason}` : ''}</div>}
                  {doses.length > 0 && (
                    <div style={{ marginTop: 6, borderTop: '1px solid var(--border)', paddingTop: 4 }}>
                      {doses.slice(0, 6).map(x => (
                        <div key={x.id} style={{ fontSize: 12, padding: '3px 0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ color: 'var(--text-faint)', minWidth: 110 }}>{stampText(x.given_at)}</span>
                          <span>{x.outcome === 'given' ? '✅' : x.outcome === 'refused' ? '🙅' : '⏭️'} {outcomeLabel(x.outcome, t)} · {x.amount} · {x.given_by_name}{x.notes ? ` · “${x.notes}”` : ''}</span>
                        </div>
                      ))}
                      {doses.length > 6 && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('{n} doses in all', { n: doses.length })}</div>}
                    </div>
                  )}
                  {['pending', 'active', 'upcoming'].includes(s) && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      {s === 'pending' && p.source === 'parent' && <button className="bg" style={small} onClick={() => setForm(p)}>{t('Change')}</button>}
                      <button className="bg" style={small} onClick={() => setStop(p)}>{t('Stop this medicine')}</button>
                    </div>
                  )}
                </div>
              );
            })}
      </div>
      {form && <MedForm facility={facility} kids={form.id ? kids.filter(k => k.id === form.child_id) : kids} edit={form.id ? form : null}
        signerName={signer} t={t} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }}/>}
      {stop && (
        <Modal open onClose={() => setStop(null)}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t('Stop {med}?', { med: stop.med_name })}</div>
          <p style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 10 }}>{t('The daycare will stop giving it and gets a notice. Pick up any medicine that\'s left.')}</p>
          <input className="fi" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder={t('Why (optional)')}/>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="bd" style={{ padding: '10px 18px' }} onClick={doStop}>{t('Stop it')}</button>
            <button className="bg" onClick={() => setStop(null)}>{t('Cancel')}</button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
