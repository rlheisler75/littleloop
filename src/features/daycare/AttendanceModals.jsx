import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import SignaturePad from '../../components/ui/SignaturePad';
import { errText } from './api';
import { deviceText } from './attendance';
import { useT, t, locale } from '../../lib/i18n';

const OTHER = '__other__';

// Staff check-in / check-out with the daycare's rules: who's picking up (from the family's list),
// "ID checked", and a drawn signature when the director requires one.
export function CheckModal({ open, child, status, facilityId, settings, userId, myName, onClose, onDone }) {
  useT();
  const [people, setPeople] = useState(null);
  const [who,    setWho]    = useState('');
  const [other,  setOther]  = useState('');
  const [idOk,   setIdOk]   = useState(false);
  const [sig,    setSig]    = useState('');
  const [busy,   setBusy]   = useState(false);
  const [err,    setErr]    = useState(null);
  const out = status === 'out';
  const needPickup = out && settings.require_pickup;
  const needSig = settings.require_signature;

  useEffect(() => {
    if (!open || !child) return;
    setWho(''); setOther(''); setIdOk(false); setSig(''); setErr(null); setPeople(null);
    supabase.rpc('daycare_pickup_people', { p_facility: facilityId, p_family: child.family_id })
      .then(({ data }) => setPeople(data || []));
  }, [open, child, facilityId]);

  if (!open || !child) return null;
  const chosen = who === OTHER ? other.trim() : (people || []).find(p => `${p.kind}:${p.ref}` === who)?.name || '';
  const isOther = who === OTHER;
  const ready = (!needPickup || (chosen && (!isOther || idOk))) && (!needSig || sig);

  async function save() {
    setBusy(true); setErr(null);
    const row = {
      child_id: child.id, family_id: child.family_id, status, facility_id: facilityId,
      checked_by: userId, checked_by_name: myName, checked_by_role: 'staff', checked_at: new Date().toISOString(),
      method: 'staff', device: deviceText(),
      ...(out && chosen ? { pickup_name: chosen, id_checked: idOk } : {}),
      ...(!out && chosen ? { pickup_name: chosen } : {}),
      ...(sig ? { signature: sig } : {}),
    };
    const { data, error } = await supabase.from('checkins').insert(row).select('id, child_id, status, checked_at, checked_by_name').single();
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(data);
  }

  const name = child.preferred_name || child.name;
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>{out ? t('Check out {name}', { name }) : t('Check in {name}', { name })}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14 }}>{new Date().toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}</div>
      {err && <div className="al al-e">{err}</div>}

      <label className="fl">{out ? t('Who is picking up?') : t('Who dropped off? (optional)')}</label>
      {people === null ? <Spinner size={14}/> : (
        <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
          {people.map(p => {
            const k = `${p.kind}:${p.ref}`;
            return (
              <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: `1px solid ${who === k ? 'var(--accent)' : 'var(--border)'}`, cursor: 'pointer', fontSize: 13 }}>
                <input type="radio" name="who" checked={who === k} onChange={() => setWho(k)}/>
                <strong>{p.name}</strong><span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{p.relation}</span>
              </label>
            );
          })}
          {!people.length && <div style={{ fontSize: 12, color: 'var(--warn-text)' }}>{t("This family hasn't listed anyone yet.")}</div>}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10, border: `1px solid ${isOther ? '#D8513C' : 'var(--border)'}`, cursor: 'pointer', fontSize: 13 }}>
            <input type="radio" name="who" checked={isOther} onChange={() => setWho(OTHER)}/>
            {t('Someone else')}
          </label>
          {isOther && <>
            <input className="fi" placeholder={t('Their full name')} value={other} onChange={e => setOther(e.target.value)} style={{ marginBottom: 0 }}/>
            {out && <div className="al al-w" style={{ marginBottom: 0 }}>{t("They aren't on the family's pickup list. Check their ID and confirm with a parent before releasing {name}.", { name })}</div>}
          </>}
        </div>
      )}
      {out && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12, cursor: 'pointer' }}>
          <input type="checkbox" checked={idOk} onChange={e => setIdOk(e.target.checked)}/> {t('I checked their photo ID')}{isOther ? ' ' + t('(required)') : ''}
        </label>
      )}
      {needSig && <>
        <label className="fl">{out ? t('Signature of the person picking up') : t('Signature of the person dropping off')}</label>
        <SignaturePad onChange={setSig}/>
      </>}
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button className="bp full" disabled={!ready || busy} onClick={save}>{busy ? <Spinner size={12}/> : out ? t('Check out') : t('Check in')}</button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

const localInput = iso => {
  const d = iso ? new Date(iso) : new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Fix attendance: add a missed check-in/out, change a time, or remove a wrong record. Always with a
// reason. Teachers' changes wait for the director/office when the daycare says so.
export function CorrectionModal({ open, facilityId, kids = [], row = null, childId = null, startStatus = null, startTime = null, manager, needsOk, onClose, onDone }) {
  useT();
  const [kind,   setKind]   = useState('add');
  const [child,  setChild]  = useState('');
  const [status, setStatus] = useState('in');
  const [time,   setTime]   = useState('');
  const [reason, setReason] = useState('');
  const [busy,   setBusy]   = useState(false);
  const [err,    setErr]    = useState(null);

  useEffect(() => {
    if (!open) return;
    setKind(row ? 'edit' : 'add'); setChild(row?.child_id || childId || ''); setStatus(row?.status || startStatus || 'in');
    setTime(startTime || localInput(row?.checked_at)); setReason(''); setErr(null);
  }, [open, row, childId, startStatus, startTime]);

  if (!open) return null;
  async function save() {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc('daycare_request_correction', {
      p_facility: facilityId, p_kind: kind, p_checkin: row?.id || null, p_child: row ? null : child,
      p_status: kind === 'remove' ? null : status, p_time: kind === 'remove' ? null : new Date(time).toISOString(), p_reason: reason,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onDone(data);
  }
  const kidName = id => { const k = kids.find(x => x.id === id); return k ? (k.preferred_name || k.name) : ''; };
  const waits = !manager && needsOk;
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>{row ? t('Fix this record') : t('Add a missed check-in or out')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14 }}>
        {row ? t('{child} · {status} at {when} by {who}', { child: kidName(row.child_id), status: row.status === 'in' ? t('In') : t('Out'), when: new Date(row.checked_at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), who: row.checked_by_name || t('staff') }) : t('The original stays on record with your reason.')}
      </div>
      {err && <div className="al al-e">{err}</div>}
      {row && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {[['edit', 'Change the time'], ['remove', 'Remove it']].map(([id, label]) => (
            <button key={id} className={kind === id ? 'bp' : 'bg'} style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setKind(id)}>{t(label)}</button>
          ))}
        </div>
      )}
      {!row && <>
        <label className="fl">{t('Child')}</label>
        <select className="fi" value={child} onChange={e => setChild(e.target.value)}>
          <option value="">{t('Choose…')}</option>
          {kids.map(k => <option key={k.id} value={k.id}>{k.preferred_name || k.name}</option>)}
        </select>
      </>}
      {kind !== 'remove' && <>
        {!row && <>
          <label className="fl">{t('In or out')}</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            {['in', 'out'].map(s => <button key={s} className={status === s ? 'bp' : 'bg'} style={{ fontSize: 12, padding: '6px 14px' }} onClick={() => setStatus(s)}>{s === 'in' ? t('Checked in') : t('Checked out')}</button>)}
          </div>
        </>}
        <label className="fl">{t('Time')}</label>
        <input className="fi" type="datetime-local" value={time} max={localInput()} onChange={e => setTime(e.target.value)}/>
      </>}
      <label className="fl">{t('Reason')}</label>
      <textarea className="fi" rows={2} maxLength={500} placeholder={kind === 'remove' ? t('e.g. Checked in the wrong child') : t('e.g. Forgot to check out at 5:30; Dad picked up')} value={reason} onChange={e => setReason(e.target.value)}/>
      {waits && <div className="al al-i" style={{ fontSize: 12 }}>{t('The director or office approves this before it changes the record.')}</div>}
      <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
        <button className="bp full" disabled={busy || reason.trim().length < 3 || (!row && !child) || (kind !== 'remove' && !time)} onClick={save}>
          {busy ? <Spinner size={12}/> : waits ? t('Send for approval') : t('Save correction')}
        </button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}
