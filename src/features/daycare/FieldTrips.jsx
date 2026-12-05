import { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import TripMap from '../../components/FieldTrip/TripMap';
import { errText, timeText } from './api';

const nameOf = c => c?.preferred_name || c?.name || 'Child';

// Trips this daycare has out right now. The person on the trip sees their GPS status and
// "We're back"; directors and office can also end a trip (e.g. a teacher's phone died).
export function FieldTripBanner({ ft, kids, rooms, userId, manager }) {
  const [openMap, setOpenMap] = useState(null);
  const [busy,    setBusy]    = useState(null);
  const [error,   setError]   = useState(null);
  if (!ft.trips.length) return null;
  const kidById  = Object.fromEntries(kids.map(k => [k.id, k]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));

  async function end(t) {
    setBusy(t.id); setError(null);
    try { await ft.endTrip(t.id); } catch (e) { setError(errText(e)); }
    setBusy(null);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
      {error && <div className="al al-e">{error}</div>}
      {ft.trips.map(t => {
        const mine  = t.created_by === userId;
        const room  = roomById[t.classroom_id];
        const names = t.childIds.map(id => nameOf(kidById[id]));
        return (
          <div key={t.id} className="card" style={{ padding: 0, overflow: 'hidden', border: '1.5px solid rgba(58,158,122,.45)' }}>
            <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 26, lineHeight: 1 }}>🚌</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 17, fontWeight: 600 }}>
                    Field trip{room ? `: ${room.name}` : ''}
                  </span>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.6px', color: 'var(--ok-text)', background: 'rgba(58,158,122,.14)', border: '1px solid rgba(58,158,122,.3)', borderRadius: 20, padding: '2px 8px' }}>● LIVE</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>
                  {mine ? 'You' : (t.created_by_name || 'Staff')} left {timeText(t.started_at)} with {names.length} {names.length === 1 ? 'child' : 'children'}
                  {t.note ? ` · "${t.note}"` : ''}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }}>{names.join(', ')}</div>
                {mine && (
                  <div style={{ fontSize: 11, marginTop: 5, color: ft.locationError ? 'var(--err-text)' : 'var(--ok-text)', fontWeight: 700 }}>
                    {ft.locationError ? `⚠️ ${ft.locationError}`
                      : ft.lastPing ? `📍 Sharing your location with their families · last sent ${timeText(ft.lastPing)}`
                      : '📍 Finding your location… keep this screen open on the trip.'}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setOpenMap(m => m === t.id ? null : t.id)}>
                  {openMap === t.id ? 'Hide map' : '🗺️ Map'}
                </button>
                {(mine || manager) && (
                  <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy === t.id} onClick={() => end(t)}>
                    {busy === t.id ? <Spinner size={10}/> : mine ? '🏫 We\'re back' : 'End trip'}
                  </button>
                )}
              </div>
            </div>
            {openMap === t.id && <div style={{ borderTop: '1px solid var(--border)' }}><TripMap sessionId={t.id}/></div>}
          </div>
        );
      })}
    </div>
  );
}

// Choose who's going (children checked in, not already out), add a note, and go.
export function StartTripModal({ open, room, kids, stale = [], ft, onClose, onStarted }) {
  const [picked, setPicked] = useState({});
  const [note,   setNote]   = useState('');
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState(null);
  const kidKey = kids.map(k => k.id).join(',');

  useEffect(() => {
    if (!open) return;
    setPicked(Object.fromEntries(kids.map(k => [k.id, true])));
    setNote(''); setError(null); setSaving(false);
  }, [open, kidKey]);

  const chosen = kids.filter(k => picked[k.id]);

  async function go() {
    if (!chosen.length) { setError('Choose at least one child.'); return; }
    setSaving(true); setError(null);
    try {
      await ft.startTrip({ classroomId: room?.id, childIds: chosen.map(k => k.id), note: note.trim() });
      onStarted?.(); onClose();
    } catch (e) { setError(errText(e)); setSaving(false); }
  }

  return (
    <Modal open={open} onClose={() => !saving && onClose()}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 2 }}>
        🚌 Field trip{room ? `: ${room.name}` : ''}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-dim)', margin: '0 0 14px', lineHeight: 1.5 }}>
        Each family gets an alert with their own children's names and can follow along on a live map.
        Your phone shares its location until you tap <b>We're back</b>, and families hear when you're back.
      </p>
      {error && <div className="al al-e">{error}</div>}
      {stale.length > 0 && (
        <div className="al al-w" style={{ fontSize: 12 }}>
          {stale.map(nameOf).join(', ')} {stale.length === 1 ? 'was' : 'were'} checked in more than 2 days ago and never checked out.
          Check them out and back in to bring them along.
        </div>
      )}
      {kids.length === 0 ? (
        stale.length ? null : <div className="al al-i">No children in this room are checked in. Check them in first.</div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>Who's going · {chosen.length} of {kids.length}</span>
            <button onClick={() => setPicked(Object.fromEntries(kids.map(k => [k.id, chosen.length !== kids.length])))}
              style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
              {chosen.length === kids.length ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {kids.map(k => (
              <button key={k.id} onClick={() => setPicked(p => ({ ...p, [k.id]: !p[k.id] }))} className="chip"
                style={{ cursor: 'pointer', fontSize: 12, padding: '5px 10px', opacity: picked[k.id] ? 1 : .45,
                  border: picked[k.id] ? '1.5px solid var(--accent)' : '1px solid var(--border)' }}>
                {picked[k.id] ? '✓ ' : ''}{k.avatar || '🌟'} {nameOf(k)}
              </button>
            ))}
          </div>
          <label style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>Where to? (optional)</label>
          <input className="fi" value={note} maxLength={120} onChange={e => setNote(e.target.value)} placeholder="e.g. Walking to the library" style={{ marginTop: 6 }}/>
        </>
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
        <button className="bp full" disabled={saving || !chosen.length} onClick={go}>
          {saving ? <Spinner size={12}/> : `📍 Start trip with ${chosen.length} ${chosen.length === 1 ? 'child' : 'children'}`}
        </button>
        <button className="bg" disabled={saving} onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
