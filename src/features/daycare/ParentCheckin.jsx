import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import SignaturePad from '../../components/ui/SignaturePad';
import { errText } from './api';
import { deviceText } from './attendance';

// Parent side of check-in: check children in/out from the phone at the door (when the daycare
// allows it) and set the PINs used on the daycare's kiosk.
export function useParentCheckinInfo(facilityId, enabled) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    supabase.rpc('daycare_parent_checkin_info', { p_facility: facilityId }).then(({ data }) => setInfo(data || null));
  }, [facilityId, enabled]);
  return info;
}

function here() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This device can\'t share its location.')); return; }
    navigator.geolocation.getCurrentPosition(
      p => resolve(p.coords),
      e => reject(new Error(e.code === 1 ? 'Allow location for littleloop so the daycare can see you\'re at the door.' : 'Couldn\'t get your location. Try again.')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}

export default function ParentCheckin({ facility, kids, info, isAdmin, onClose }) {
  const [status, setStatus] = useState({});       // child_id -> 'in' | 'out'
  const [picked, setPicked] = useState({});
  const [sig,    setSig]    = useState('');
  const [busy,   setBusy]   = useState(null);
  const [note,   setNote]   = useState(null);

  const load = useCallback(async () => {
    const ids = kids.map(k => k.id);
    if (!ids.length) return;
    const since = new Date(Date.now() - 48 * 3600000).toISOString();
    const { data } = await supabase.from('checkins').select('child_id, status, checked_at').eq('facility_id', facility.id)
      .in('child_id', ids).gte('checked_at', since).order('checked_at', { ascending: false });
    const s = {};
    for (const r of data || []) if (!s[r.child_id]) s[r.child_id] = r.status;
    setStatus(s);
    setPicked(Object.fromEntries(ids.map(id => [id, true])));
  }, [facility.id, kids]);
  useEffect(() => { load(); }, [load]);

  const chosen = kids.filter(k => picked[k.id]);
  const toIn = chosen.filter(k => status[k.id] !== 'in');
  const toOut = chosen.filter(k => status[k.id] === 'in');

  async function go(a) {
    setBusy(a); setNote(null);
    try {
      const c = await here();
      const { error } = await supabase.rpc('daycare_parent_check', {
        p_facility: facility.id, p_children: (a === 'in' ? toIn : toOut).map(k => k.id), p_status: a,
        p_lat: c.latitude, p_lng: c.longitude, p_accuracy: c.accuracy, p_signature: sig || null, p_device: deviceText(),
      });
      if (error) throw error;
      setNote({ t: 's', m: a === 'in' ? 'Checked in. Have a great day!' : 'Checked out. See you next time!' });
      setSig(''); load();
    } catch (e) { setNote({ t: 'e', m: errText(e, e.message) }); }
    setBusy(null);
  }

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>Check in / out</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{facility.name}</div>
      {note && <div className={`al al-${note.t}`}>{note.m}</div>}
      {info?.enabled ? <>
        <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
          {kids.map(k => (
            <label key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 12, border: `1px solid ${picked[k.id] ? 'var(--accent)' : 'var(--border)'}`, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!picked[k.id]} onChange={e => setPicked(p => ({ ...p, [k.id]: e.target.checked }))}/>
              <span style={{ fontSize: 18 }}>{k.avatar || '🌟'}</span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{k.preferred_name || k.name}</span>
              <span style={{ fontSize: 12, color: status[k.id] === 'in' ? 'var(--ok-text)' : 'var(--text-faint)' }}>{status[k.id] === 'in' ? 'Here now' : 'Not here'}</span>
            </label>
          ))}
        </div>
        {info.require_signature && <><label className="fl">Your signature</label><SignaturePad onChange={setSig}/></>}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
          <button className="bp" disabled={!toIn.length || !!busy || (info.require_signature && !sig)} onClick={() => go('in')}>{busy === 'in' ? <Spinner size={12}/> : `Check in${toIn.length ? ` (${toIn.length})` : ''}`}</button>
          <button className="bd" disabled={!toOut.length || !!busy || (info.require_signature && !sig)} onClick={() => go('out')}>{busy === 'out' ? <Spinner size={12}/> : `Check out${toOut.length ? ` (${toOut.length})` : ''}`}</button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8 }}>Works only at the daycare: your phone shares its location once, when you tap.</div>
      </> : <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 10 }}>Staff check your children in and out at the door{info?.kiosk_on ? ', or use the kiosk with your PIN' : ''}.</div>}

      {info?.kiosk_on && <KioskPins facility={facility} familyId={kids[0]?.family_id} isAdmin={isAdmin}/>}
      <button className="bg" style={{ marginTop: 14, width: '100%' }} onClick={onClose}>Close</button>
    </Modal>
  );
}

function KioskPins({ facility, familyId, isAdmin }) {
  const [people, setPeople] = useState(null);
  const [me,     setMe]     = useState(null);
  const [edit,   setEdit]   = useState(null);
  const [pin,    setPin]    = useState('');
  const [busy,   setBusy]   = useState(false);
  const [note,   setNote]   = useState(null);
  const load = useCallback(async () => {
    const [{ data }, { data: u }] = await Promise.all([
      supabase.rpc('daycare_pickup_people', { p_facility: facility.id, p_family: familyId }),
      supabase.auth.getUser(),
    ]);
    setPeople(data || []); setMe(u?.user?.id || null);
  }, [facility.id, familyId]);
  useEffect(() => { if (familyId) load(); }, [load, familyId]);
  if (!people) return null;
  const mine = p => p.kind === 'member' && p.ref === me;
  const canSet = p => p.kind !== 'invited' && (mine(p) || isAdmin);

  async function save(clear) {
    setBusy(true); setNote(null);
    const p = edit;
    const { error } = await supabase.rpc('daycare_set_kiosk_pin', {
      p_facility: facility.id, p_family: familyId, p_member: p.kind === 'member' ? p.ref : null, p_contact: p.kind === 'contact' ? p.ref : null, p_pin: clear ? null : pin,
    });
    setBusy(false);
    if (error) { setNote({ t: 'e', m: errText(error) }); return; }
    setNote({ t: 's', m: clear ? 'PIN removed.' : mine(p) ? 'Your PIN is saved. Use it on the kiosk by the door.' : `Saved. Tell ${p.name} their PIN in person.` });
    setEdit(null); setPin(''); load();
  }
  return (
    <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>Kiosk PINs</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 8 }}>Type a PIN on the tablet by the door to check in or out. Nobody can look a PIN up later, so pick one you'll remember.</div>
      {note && <div className={`al al-${note.t}`}>{note.m}</div>}
      {people.filter(canSet).map(p => (
        <div key={`${p.kind}:${p.ref}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 13, flexWrap: 'wrap' }}>
          <span style={{ flex: 1 }}>{mine(p) ? 'You' : p.name} <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>{p.has_pin ? '✓ PIN set' : 'No PIN'}</span></span>
          {edit === p ? <>
            <input className="fi" inputMode="numeric" maxLength={6} placeholder="4–6 digits" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} style={{ width: 110, marginBottom: 0 }}/>
            <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy || pin.length < 4} onClick={() => save(false)}>Save</button>
            {p.has_pin && <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy} onClick={() => save(true)}>Remove</button>}
          </> : <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => { setEdit(p); setPin(''); }}>{p.has_pin ? 'Change' : 'Set PIN'}</button>}
        </div>
      ))}
    </div>
  );
}
