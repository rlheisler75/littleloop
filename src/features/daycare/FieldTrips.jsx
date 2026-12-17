import { useState, useEffect } from 'react';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import TripMap from '../../components/FieldTrip/TripMap';
import { useT } from '../../lib/i18n';
import { errText, timeText } from './api';

const nameOf = (c, t) => c?.preferred_name || c?.name || t('Child');

// Trips this daycare has out right now. The person on the trip sees their GPS status and
// "We're back"; directors and office can also end a trip (e.g. a teacher's phone died).
export function FieldTripBanner({ ft, kids, rooms, userId, manager }) {
  const t = useT();
  const [openMap, setOpenMap] = useState(null);
  const [busy,    setBusy]    = useState(null);
  const [error,   setError]   = useState(null);
  if (!ft.trips.length) return null;
  const kidById  = Object.fromEntries(kids.map(k => [k.id, k]));
  const roomById = Object.fromEntries(rooms.map(r => [r.id, r]));

  async function end(trip) {
    setBusy(trip.id); setError(null);
    try { await ft.endTrip(trip.id); } catch (e) { setError(errText(e)); }
    setBusy(null);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
      {error && <div className="al al-e">{error}</div>}
      {ft.trips.map(trip => {
        const mine  = trip.created_by === userId;
        const room  = roomById[trip.classroom_id];
        const names = trip.childIds.map(id => nameOf(kidById[id], t));
        const who   = mine ? t('You') : (trip.created_by_name || t('Staff'));
        return (
          <div key={trip.id} className="card" style={{ padding: 0, overflow: 'hidden', border: '1.5px solid rgba(58,158,122,.45)' }}>
            <div style={{ padding: '12px 14px', display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 26, lineHeight: 1 }}>🚌</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 17, fontWeight: 600 }}>
                    {room ? t('Field trip: {room}', { room: room.name }) : t('Field trip')}
                  </span>
                  <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.6px', color: 'var(--ok-text)', background: 'rgba(58,158,122,.14)', border: '1px solid rgba(58,158,122,.3)', borderRadius: 20, padding: '2px 8px' }}>● {t('LIVE')}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>
                  {t(names.length === 1 ? '{who} left {time} with 1 child' : '{who} left {time} with {n} children', { who, time: timeText(trip.started_at), n: names.length })}
                  {trip.note ? ` · "${trip.note}"` : ''}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }}>{names.join(', ')}</div>
                {mine && (
                  <div style={{ fontSize: 11, marginTop: 5, color: ft.locationError ? 'var(--err-text)' : 'var(--ok-text)', fontWeight: 700 }}>
                    {ft.locationError ? `⚠️ ${t(ft.locationError)}`
                      : ft.lastPing ? `📍 ${t('Sharing your location with their families · last sent {time}', { time: timeText(ft.lastPing) })}`
                      : `📍 ${t('Finding your location… keep this screen open on the trip.')}`}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setOpenMap(m => m === trip.id ? null : trip.id)}>
                  {openMap === trip.id ? t('Hide map') : `🗺️ ${t('Map')}`}
                </button>
                {(mine || manager) && (
                  <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy === trip.id} onClick={() => end(trip)}>
                    {busy === trip.id ? <Spinner size={10}/> : mine ? `🏫 ${t('We\'re back')}` : t('End trip')}
                  </button>
                )}
              </div>
            </div>
            {openMap === trip.id && <div style={{ borderTop: '1px solid var(--border)' }}><TripMap sessionId={trip.id}/></div>}
          </div>
        );
      })}
    </div>
  );
}

// Choose who's going (children checked in, not already out), add a note, and go.
export function StartTripModal({ open, room, kids, stale = [], ft, onClose, onStarted }) {
  const t = useT();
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
    if (!chosen.length) { setError(t('Choose at least one child.')); return; }
    setSaving(true); setError(null);
    try {
      await ft.startTrip({ classroomId: room?.id, childIds: chosen.map(k => k.id), note: note.trim() });
      onStarted?.(); onClose();
    } catch (e) { setError(errText(e)); setSaving(false); }
  }

  const staleNames = stale.map(k => nameOf(k, t)).join(', ');
  return (
    <Modal open={open} onClose={() => !saving && onClose()}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 2 }}>
        🚌 {room ? t('Field trip: {room}', { room: room.name }) : t('Field trip')}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-dim)', margin: '0 0 14px', lineHeight: 1.5 }}>
        {t('Each family gets an alert with their own children\'s names and can follow along on a live map. Your phone shares its location until you tap We\'re back, and families hear when you\'re back.')}
      </p>
      {error && <div className="al al-e">{error}</div>}
      {stale.length > 0 && (
        <div className="al al-w" style={{ fontSize: 12 }}>
          {t(stale.length === 1
            ? '{names} was checked in more than 2 days ago and never checked out. Check them out and back in to bring them along.'
            : '{names} were checked in more than 2 days ago and never checked out. Check them out and back in to bring them along.', { names: staleNames })}
        </div>
      )}
      {kids.length === 0 ? (
        stale.length ? null : <div className="al al-i">{t('No children in this room are checked in. Check them in first.')}</div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>{t('Who\'s going · {n} of {total}', { n: chosen.length, total: kids.length })}</span>
            <button onClick={() => setPicked(Object.fromEntries(kids.map(k => [k.id, chosen.length !== kids.length])))}
              style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
              {chosen.length === kids.length ? t('Clear all') : t('Select all')}
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {kids.map(k => (
              <button key={k.id} onClick={() => setPicked(p => ({ ...p, [k.id]: !p[k.id] }))} className="chip"
                style={{ cursor: 'pointer', fontSize: 12, padding: '5px 10px', opacity: picked[k.id] ? 1 : .45,
                  border: picked[k.id] ? '1.5px solid var(--accent)' : '1px solid var(--border)' }}>
                {picked[k.id] ? '✓ ' : ''}{k.avatar || '🌟'} {nameOf(k, t)}
              </button>
            ))}
          </div>
          <label style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>{t('Where to? (optional)')}</label>
          <input className="fi" value={note} maxLength={120} onChange={e => setNote(e.target.value)} placeholder={t('e.g. Walking to the library')} style={{ marginTop: 6 }}/>
        </>
      )}
      <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
        <button className="bp full" disabled={saving || !chosen.length} onClick={go}>
          {saving ? <Spinner size={12}/> : `📍 ${t(chosen.length === 1 ? 'Start trip with 1 child' : 'Start trip with {n} children', { n: chosen.length })}`}
        </button>
        <button className="bg" disabled={saving} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}
