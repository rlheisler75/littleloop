import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal, Confirm } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { localDate } from './enrollment';
import { errText } from './api';
import { childName } from './learning';
import {
  VEHICLE_KINDS, vehicleKind, PURPOSES, purposeOf, SERVICE_KINDS, serviceKind, vehicleAlerts,
  money, miles, elapsed, loadVehicles, loadSettings, loadRoster,
  monthRange, thisMonth, shiftMonth, tripsCsv, download,
} from './transport';
import { useT, dateLocale } from '../../lib/i18n';

const VIEWS = [
  { id: 'trips',    icon: '🛣️', label: 'Trips' },
  { id: 'vehicles', icon: '🚐', label: 'Vehicles' },
  { id: 'mileage',  icon: '📏', label: 'Mileage' },
];

// Screen dates and times follow the language (the CSV keeps its own English format)
const timeOf = ts => new Date(ts).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' });
const dateTime = ts => `${new Date(ts).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' })}, ${timeOf(ts)}`;
const fmtDate = d => d ? new Date(d + 'T12:00:00').toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 15).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' }); };
const num = n => Number(n).toLocaleString(dateLocale());
function alertText(t, a) {
  if (a.label === 'Service') return a.state === 'overdue' ? t('Service was due at {n} mi', { n: num(a.at) }) : t('Service due in {n} mi', { n: num(a.left) });
  return a.state === 'overdue' ? t('{what} expired {date}', { what: t(a.label), date: fmtDate(a.date) }) : t('{what} due {date}', { what: t(a.label), date: fmtDate(a.date) });
}
const kidsOn = (t, n) => n === 1 ? t('1 child') : t('{n} children', { n });

// Transport: trips with a headcount and walk-through, the daycare's vehicles, and mileage.
export default function TransportTab({ facility, facilityId, manager, userId }) {
  const t = useT();
  const [view, setView] = useState(() => { try { return localStorage.getItem('ll_transport_view') || 'trips'; } catch { return 'trips'; } });
  const [vehicles, setVehicles] = useState(null);
  const [settings, setSettings] = useState(null);
  const reload = useCallback(async () => {
    const [v, s] = await Promise.all([loadVehicles(facilityId), loadSettings(facilityId)]);
    setVehicles(v); setSettings(s);
  }, [facilityId]);
  useEffect(() => { reload(); }, [reload]);
  const pick = id => { setView(id); try { localStorage.setItem('ll_transport_view', id); } catch {} };

  if (!vehicles) return <div style={{ textAlign: 'center', padding: '60px 0' }}><Spinner size={24}/></div>;
  const alerts = vehicles.filter(v => v.active).reduce((n, v) => n + vehicleAlerts(v).length, 0);
  const props = { facility, facilityId, manager, userId, vehicles, settings, reload };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Transport')}</div>
        <div style={{ display: 'inline-flex', padding: 3, borderRadius: 12, background: 'var(--input-bg)', border: '1px solid var(--border)' }}>
          {VIEWS.map(v => (
            <button key={v.id} type="button" onClick={() => pick(v.id)} aria-pressed={view === v.id}
              style={{ padding: '6px 11px', borderRadius: 9, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                background: view === v.id ? 'var(--accent)' : 'transparent', color: view === v.id ? '#fff' : 'var(--text-dim)' }}>
              {v.icon} {t(v.label)}{v.id === 'vehicles' && alerts > 0 ? ` (${alerts})` : ''}
            </button>
          ))}
        </div>
      </div>
      {view === 'trips'    && <Trips {...props}/>}
      {view === 'vehicles' && <Vehicles {...props}/>}
      {view === 'mileage'  && <Mileage {...props}/>}
    </div>
  );
}

// ── Trips ────────────────────────────────────────────────────────────────────
function Trips({ facilityId, manager, userId, vehicles, reload }) {
  const t = useT();
  const [trips,  setTrips]  = useState(null);
  const [roster, setRoster] = useState(null);
  const [start,  setStart]  = useState(false);
  const [ending, setEnding] = useState(null);
  const [msg,    setMsg]    = useState(null);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('daycare_trips').select('*').eq('facility_id', facilityId)
      .order('started_at', { ascending: false }).limit(60);
    if (error) console.error('load trips:', error);
    setTrips(data || []);
  }, [facilityId]);
  useEffect(() => { load(); loadRoster(facilityId).then(setRoster); }, [load, facilityId]);
  useEffect(() => { const iv = setInterval(() => tick(x => x + 1), 60000); return () => clearInterval(iv); }, []);

  const vName = id => vehicles.find(v => v.id === id)?.name || t('Vehicle');
  const kidName = id => { const k = roster?.kids.find(x => x.id === id); return k ? childName(k) : t('Child'); };
  const carOf = tr => tr.own_car ? t("{name}'s car", { name: tr.driver_name }) : vName(tr.vehicle_id);
  if (!trips || !roster) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;
  const open = trips.filter(tr => tr.status === 'open');
  const done = trips.filter(tr => tr.status === 'done');

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', flex: 1 }}>
          {t('Start a trip when the vehicle leaves. To end it, everyone must be off and someone must walk the whole vehicle.')}
        </div>
        <button className="bp" style={{ padding: '8px 14px' }} onClick={() => setStart(true)}>+ {t('Start a trip')}</button>
      </div>
      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}

      {open.map(tr => {
        const long = Date.now() - new Date(tr.started_at).getTime() > 3 * 3600e3;
        const mine = tr.driver_id === userId;
        return (
          <div key={tr.id} className="card" style={{ padding: '12px 14px', marginBottom: 10, border: `2px solid ${long ? 'var(--danger, #D8513C)' : 'var(--accent)'}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 26 }}>{tr.own_car ? '🚗' : vehicleKind(vehicles.find(v => v.id === tr.vehicle_id)?.kind).icon}</span>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>
                  {t('On the road:')} {carOf(tr)} · {t(purposeOf(tr.purpose).label)}{tr.destination ? ` ${t('to {place}', { place: tr.destination })}` : ''}
                </div>
                <div style={{ fontSize: 12, color: long ? 'var(--danger-text, #B4372A)' : 'var(--text-dim)' }}>
                  {tr.driver_name} · {t('left {time} ({ago} ago)', { time: timeOf(tr.started_at), ago: elapsed(tr.started_at) })} · <b>{tr.children_count}</b> {tr.children_count === 1 ? t('child on board') : t('children on board')}
                  {long && ` · ${t('Still out after 3 hours. Check in with the driver.')}`}
                </div>
                {tr.children.length > 0 && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>{tr.children.map(kidName).join(', ')}</div>}
              </div>
              {(mine || manager) && <button className="bp" style={{ padding: '8px 14px' }} onClick={() => setEnding(tr)}>{t('End trip')}</button>}
            </div>
          </div>
        );
      })}

      <div className="card" style={{ padding: 0 }}>
        <div style={{ padding: '10px 14px', fontSize: 13, fontWeight: 800, borderBottom: '1px solid var(--border)' }}>{t('Recent trips')}</div>
        {!done.length && <div style={{ padding: '14px', fontSize: 13, color: 'var(--text-faint)' }}>{t('No finished trips yet.')}</div>}
        {done.map(tr => (
          <div key={tr.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 12 }}>
            <span style={{ fontSize: 18 }}>{purposeOf(tr.purpose).icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>{t(purposeOf(tr.purpose).label)}{tr.destination ? `: ${tr.destination}` : ''}</div>
              <div style={{ color: 'var(--text-faint)' }}>
                {dateTime(tr.started_at)}–{timeOf(tr.ended_at)} · {carOf(tr)} · {tr.driver_name}
                {' '}· {kidsOn(t, tr.children_count)} · ✓ {t('walked by {name}', { name: tr.walkthrough_name })}
              </div>
            </div>
            <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{miles(tr.miles)}</span>
          </div>
        ))}
      </div>

      {start && <StartTrip facilityId={facilityId} vehicles={vehicles} openTrips={open} roster={roster}
        onClose={() => setStart(false)} onStarted={() => { setStart(false); setMsg({ ok: t('Trip started. End it when everyone is back and off the vehicle.') }); load(); }}/>}
      {ending && <EndTrip trip={ending} vehicle={vehicles.find(v => v.id === ending.vehicle_id)} kidName={kidName}
        onClose={() => setEnding(null)} onEnded={m => { setEnding(null); setMsg({ ok: m }); load(); reload(); }}/>}
    </div>
  );
}

function StartTrip({ facilityId, vehicles, openTrips, roster, onClose, onStarted }) {
  const t = useT();
  const out = new Set(openTrips.map(tr => tr.vehicle_id).filter(Boolean));
  const usable = vehicles.filter(v => v.active && !out.has(v.id));
  const [vehicleId, setVehicleId] = useState(usable[0]?.id || 'own');
  const [purpose, setPurpose] = useState('field_trip');
  const [dest, setDest] = useState('');
  const [odo, setOdo] = useState(() => usable[0]?.odometer != null ? String(usable[0].odometer) : '');
  const [kids, setKids] = useState([]);
  const [extra, setExtra] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const vehicle = vehicles.find(v => v.id === vehicleId) || null;
  const count = kids.length + Number(extra || 0);
  const pickVehicle = id => { setVehicleId(id); const v = vehicles.find(x => x.id === id); setOdo(v?.odometer != null ? String(v.odometer) : ''); };
  const toggle = id => setKids(k => k.includes(id) ? k.filter(x => x !== id) : [...k, id]);
  const room = id => roster.kids.filter(k => (k.classroom_id || null) === id);

  async function go() {
    if (vehicle && odo === '') { setErr(t('Enter the odometer reading.')); return; }
    setBusy(true); setErr(null);
    const { error } = await supabase.from('daycare_trips').insert({
      facility_id: facilityId, vehicle_id: vehicle ? vehicle.id : null, own_car: !vehicle, purpose,
      destination: dest.trim().slice(0, 150) || null, start_odometer: vehicle ? Number(odo) : null,
      children: kids, children_count: count,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onStarted();
  }

  const groups = [...roster.rooms.map(r => ({ id: r.id, name: r.name })), { id: null, name: t('No room') }].filter(g => room(g.id).length);
  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 10 }}>{t('Start a trip')}</div>
      <label className="fl">{t('Vehicle')}</label>
      <select className="fi" value={vehicleId} onChange={e => pickVehicle(e.target.value)}>
        {usable.map(v => <option key={v.id} value={v.id}>{vehicleKind(v.kind).icon} {v.name}{v.seats ? ` (${t('{n} seats', { n: v.seats })})` : ''}</option>)}
        <option value="own">🚗 {t('My own car')}</option>
      </select>
      {vehicles.some(v => v.active && out.has(v.id)) && (
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: -6, marginBottom: 8 }}>
          {t('Out right now:')} {vehicles.filter(v => out.has(v.id)).map(v => v.name).join(', ')}
        </div>
      )}
      <label className="fl">{t('What for')}</label>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
        {PURPOSES.map(p => (
          <button key={p.id} type="button" onClick={() => setPurpose(p.id)} aria-pressed={purpose === p.id}
            style={{ padding: '5px 10px', borderRadius: 16, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${purpose === p.id ? 'var(--accent)' : 'var(--border)'}`, background: purpose === p.id ? 'var(--accent)' : 'var(--input-bg)', color: purpose === p.id ? '#fff' : 'var(--text-dim)' }}>
            {p.icon} {t(p.label)}
          </button>
        ))}
      </div>
      <label className="fl">{t('Where to')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input className="fi" value={dest} onChange={e => setDest(e.target.value)} maxLength={150} placeholder={t('e.g. Dickerson Park Zoo')}/>
      {vehicle && (
        <>
          <label className="fl">{t('Odometer now')}</label>
          <input className="fi" type="number" inputMode="numeric" min={0} value={odo} onChange={e => setOdo(e.target.value)} style={{ width: 160 }}/>
        </>
      )}
      <label className="fl">{t('Children on board')} <span style={{ fontWeight: 400 }}>({count})</span></label>
      <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px', marginBottom: 8 }}>
        {groups.map(g => {
          const list = room(g.id), all = list.every(k => kids.includes(k.id));
          return (
            <div key={g.id || 'none'} style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, marginBottom: 2 }}>
                {g.name}
                <button type="button" className="bg" style={{ padding: '1px 8px', fontSize: 11 }}
                  onClick={() => setKids(k => all ? k.filter(x => !list.some(c => c.id === x)) : [...new Set([...k, ...list.map(c => c.id)])])}>
                  {all ? t('None') : t('All')}
                </button>
              </div>
              {list.map(k => (
                <label key={k.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '3px 0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={kids.includes(k.id)} onChange={() => toggle(k.id)}/> {k.avatar || '🧒'} {childName(k)}
                </label>
              ))}
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 10 }}>
        {t('Other children not on the roster:')}
        <input className="fi" type="number" min={0} max={30} value={extra} onChange={e => setExtra(Math.max(0, Math.min(30, Number(e.target.value) || 0)))} style={{ width: 70, marginBottom: 0 }}/>
      </div>
      {vehicle?.seats && count > vehicle.seats && <div className="al al-w">{t("That's {n} children and {name} has {seats} seats.", { n: count, name: vehicle.name, seats: vehicle.seats })}</div>}
      {vehicle && vehicleAlerts(vehicle).filter(a => a.state === 'overdue').map(a => <div key={a.label} className="al al-w">{alertText(t, a)}.</div>)}
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={go} disabled={busy}>{busy ? <Spinner/> : count ? t('Start trip with {n}', { n: count }) : t('Start trip')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function EndTrip({ trip, vehicle, kidName, onClose, onEnded }) {
  const t = useT();
  const [off, setOff] = useState([]);                  // named children checked off
  const [extraOff, setExtraOff] = useState(0);
  const [odo, setOdo] = useState('');
  const [mi, setMi] = useState('');
  const [walked, setWalked] = useState(false);
  const [notes, setNotes] = useState(trip.notes || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const extraOn = trip.children_count - trip.children.length;
  const unloaded = off.length + Number(extraOff || 0);
  const allOff = unloaded === trip.children_count;
  const driven = trip.own_car ? Number(mi || 0) : (odo !== '' && trip.start_odometer != null ? Number(odo) - trip.start_odometer : null);

  async function end() {
    setErr(null);
    if (!allOff) { setErr(t('Only {n} of {total} children are checked off. Find everyone before ending the trip.', { n: unloaded, total: trip.children_count })); return; }
    if (!walked) { setErr(t('Walk the whole vehicle and check every seat first.')); return; }
    if (!trip.own_car && odo === '') { setErr(t('Enter the odometer reading.')); return; }
    if (trip.own_car && mi === '') { setErr(t('Enter the miles you drove.')); return; }
    setBusy(true);
    const row = { status: 'done', unloaded_count: unloaded, walkthrough_at: new Date().toISOString(), notes: notes.trim().slice(0, 500) || null };
    if (trip.own_car) row.miles = Number(mi); else row.end_odometer = Number(odo);
    const { error } = await supabase.from('daycare_trips').update(row).eq('id', trip.id);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const parts = [];
    if (trip.children_count) parts.push(trip.children_count === 1 ? t('1 child off') : t('{n} children off', { n: trip.children_count }));
    parts.push(t('vehicle checked'));
    if (driven != null) parts.push(miles(driven));
    onEnded(t('Trip ended: {what}.', { what: parts.join(', ') }));
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('End trip')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>
        {trip.own_car ? t("{name}'s car", { name: trip.driver_name }) : vehicle?.name} · {t('left {time}', { time: timeOf(trip.started_at) })} · {t('{n} on board', { n: trip.children_count })}
      </div>
      {trip.children_count > 0 && (
        <>
          <label className="fl">{t('Check off each child as they get off')}</label>
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px', marginBottom: 8 }}>
            {trip.children.map(id => (
              <label key={id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, padding: '5px 0', cursor: 'pointer' }}>
                <input type="checkbox" checked={off.includes(id)} onChange={() => setOff(o => o.includes(id) ? o.filter(x => x !== id) : [...o, id])} style={{ width: 18, height: 18 }}/>
                {kidName(id)}
              </label>
            ))}
            {extraOn > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '5px 0' }}>
                {t('Other children off ({n} got on):', { n: extraOn })}
                <input className="fi" type="number" min={0} max={extraOn} value={extraOff} onChange={e => setExtraOff(Math.max(0, Math.min(extraOn, Number(e.target.value) || 0)))} style={{ width: 70, marginBottom: 0 }}/>
              </div>
            )}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 10, color: allOff ? 'var(--ok-text)' : 'var(--warn-text)' }}>
            {t('{n} of {total} off', { n: unloaded, total: trip.children_count })}{allOff ? ' ✓' : ''}
          </div>
        </>
      )}
      {trip.own_car ? (
        <>
          <label className="fl">{t('Miles driven')}</label>
          <input className="fi" type="number" inputMode="decimal" min={0} step="0.1" value={mi} onChange={e => setMi(e.target.value)} style={{ width: 160 }}/>
        </>
      ) : (
        <>
          <label className="fl">{t('Odometer now')} <span style={{ fontWeight: 400 }}>({t('started at {n}', { n: trip.start_odometer != null ? num(trip.start_odometer) : '' })})</span></label>
          <input className="fi" type="number" inputMode="numeric" min={trip.start_odometer || 0} value={odo} onChange={e => setOdo(e.target.value)} style={{ width: 160 }}/>
          {driven != null && driven >= 0 && <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: -6, marginBottom: 8 }}>{t('{miles} this trip', { miles: miles(driven) })}</div>}
        </>
      )}
      <label className="fl">{t('Notes')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input className="fi" value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder={t('e.g. Took the long way around road work')}/>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', margin: '4px 0 12px',
        border: `2px solid ${walked ? 'var(--ok-text)' : 'var(--warn-text)'}`, background: walked ? 'rgba(58,158,122,.08)' : 'rgba(224,160,60,.08)' }}>
        <input type="checkbox" checked={walked} onChange={e => setWalked(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1 }}/>
        <span style={{ fontSize: 13, lineHeight: 1.5 }}><b>{t('I walked the whole vehicle')}</b> {t('front to back, checked every seat, under the seats and the floor. No child is left inside.')}</span>
      </label>
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={end} disabled={busy}>{busy ? <Spinner/> : t('End trip')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Not yet')}</button>
      </div>
    </Modal>
  );
}

// ── Vehicles ─────────────────────────────────────────────────────────────────
function Vehicles({ facilityId, manager, vehicles, reload }) {
  const t = useT();
  const [editing, setEditing] = useState(null);
  const [service, setService] = useState(null);
  const [msg, setMsg] = useState(null);
  const shown = vehicles.filter(v => v.active || manager);

  if (!vehicles.length) return (
    <div className="es"><div className="ic">🚐</div><h3>{t('No vehicles yet')}</h3>
      <p>{manager ? t("Add the vans and cars that carry children. You'll get a heads-up before registration, insurance, inspection or service is due.") : t("Your director hasn't added any vehicles. You can still log trips in your own car.")}</p>
      {manager && <button className="bp" onClick={() => setEditing({})}>{t('Add a vehicle')}</button>}
      {editing && <VehicleModal facilityId={facilityId} vehicle={null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }}/>}
    </div>
  );

  return (
    <div>
      {manager && <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}><button className="bp" style={{ padding: '7px 14px' }} onClick={() => setEditing({})}>+ {t('Add a vehicle')}</button></div>}
      {msg && <div className="al al-s">{msg}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
        {shown.map(v => {
          const a = vehicleAlerts(v);
          return (
            <div key={v.id} className="card" style={{ padding: '12px 14px', opacity: v.active ? 1 : .55 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 28 }}>{vehicleKind(v.kind).icon}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{v.name}{!v.active && ` (${t('retired')})`}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{[v.year, v.make_model].filter(Boolean).join(' ')}{v.plate ? ` · ${v.plate}` : ''}</div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', margin: '8px 0 6px', lineHeight: 1.6 }}>
                {v.seats ? `${t('{n} child seats', { n: v.seats })} · ` : ''}{v.odometer != null ? `${num(v.odometer)} mi` : t('Odometer not set')}
                {v.next_service_miles ? ` · ${t('service at {n}', { n: num(v.next_service_miles) })}` : ''}
                <br/>
                {t('Registration')} {v.registration_due ? fmtDate(v.registration_due) : '—'} · {t('Insurance')} {v.insurance_due ? fmtDate(v.insurance_due) : '—'} · {t('Inspection')} {v.inspection_due ? fmtDate(v.inspection_due) : '—'}
              </div>
              {a.map(x => (
                <div key={x.label} style={{ fontSize: 12, fontWeight: 700, padding: '4px 8px', borderRadius: 8, marginBottom: 4,
                  background: x.state === 'overdue' ? 'rgba(216,81,60,.12)' : 'rgba(224,160,60,.14)', color: x.state === 'overdue' ? 'var(--danger-text, #B4372A)' : 'var(--warn-text)' }}>
                  {x.state === 'overdue' ? '⚠️' : '⏰'} {alertText(t, x)}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setService(v)}>🔧 {t('Service log')}</button>
                {manager && <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setEditing(v)}>{t('Edit')}</button>}
              </div>
            </div>
          );
        })}
      </div>
      {editing && <VehicleModal facilityId={facilityId} vehicle={editing.id ? editing : null}
        onClose={() => setEditing(null)} onSaved={m => { setEditing(null); setMsg(m); reload(); }}/>}
      {service && <ServiceModal facilityId={facilityId} vehicle={service} manager={manager} onClose={() => { setService(null); reload(); }}/>}
    </div>
  );
}

function VehicleModal({ facilityId, vehicle, onClose, onSaved }) {
  const t = useT();
  const [f, setF] = useState(() => ({
    name: vehicle?.name || '', kind: vehicle?.kind || 'van', make_model: vehicle?.make_model || '', year: vehicle?.year || '',
    plate: vehicle?.plate || '', vin: vehicle?.vin || '', seats: vehicle?.seats || '', odometer: vehicle?.odometer ?? '',
    registration_due: vehicle?.registration_due || '', insurance_due: vehicle?.insurance_due || '', inspection_due: vehicle?.inspection_due || '',
    next_service_miles: vehicle?.next_service_miles || '', notes: vehicle?.notes || '', active: vehicle?.active ?? true,
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [del, setDel] = useState(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const nOrNull = v => v === '' || v == null ? null : Number(v);

  async function save() {
    if (!f.name.trim()) { setErr(t('Give the vehicle a name, like "Big van".')); return; }
    setBusy(true); setErr(null);
    const row = { name: f.name.trim().slice(0, 80), kind: f.kind, make_model: f.make_model.trim() || null, year: nOrNull(f.year),
      plate: f.plate.trim().toUpperCase() || null, vin: f.vin.trim().toUpperCase() || null, seats: nOrNull(f.seats), odometer: nOrNull(f.odometer),
      registration_due: f.registration_due || null, insurance_due: f.insurance_due || null, inspection_due: f.inspection_due || null,
      next_service_miles: nOrNull(f.next_service_miles), notes: f.notes.trim() || null, active: f.active };
    const { error } = vehicle
      ? await supabase.from('daycare_vehicles').update(row).eq('id', vehicle.id)
      : await supabase.from('daycare_vehicles').insert({ ...row, facility_id: facilityId });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved(vehicle ? t('Vehicle saved.') : t('{name} added.', { name: row.name }));
  }
  async function remove() {
    setDel(false); setBusy(true);
    const { error } = await supabase.from('daycare_vehicles').delete().eq('id', vehicle.id);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved(t('Vehicle deleted. Its past trips stay in the mileage log.'));
  }

  const field = (k, label, props = {}) => (
    <div style={{ flex: props.flex || 1, minWidth: props.min || 120 }}>
      <label className="fl">{label}</label>
      <input className="fi" value={f[k]} onChange={e => set(k, e.target.value)} {...props.input}/>
    </div>
  );
  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 10 }}>{vehicle ? t('Edit {name}', { name: vehicle.name }) : t('Add a vehicle')}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {field('name', t('Name'), { flex: 2, input: { maxLength: 80, placeholder: t('e.g. Big van') } })}
        <div style={{ flex: 1, minWidth: 110 }}>
          <label className="fl">{t('Type')}</label>
          <select className="fi" value={f.kind} onChange={e => set('kind', e.target.value)}>
            {VEHICLE_KINDS.map(k => <option key={k.id} value={k.id}>{k.icon} {t(k.label)}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {field('make_model', t('Make and model'), { flex: 2, input: { maxLength: 80, placeholder: t('e.g. Ford Transit') } })}
        {field('year', t('Year'), { min: 80, input: { type: 'number', min: 1980, max: 2100 } })}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {field('plate', t('Plate'), { input: { maxLength: 20 } })}
        {field('vin', 'VIN', { flex: 2, input: { maxLength: 20 } })}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {field('seats', t('Child seats'), { input: { type: 'number', min: 1, max: 90 } })}
        {field('odometer', t('Odometer'), { input: { type: 'number', min: 0 } })}
        {field('next_service_miles', t('Next service at (mi)'), { input: { type: 'number', min: 0 } })}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {field('registration_due', t('Registration due'), { input: { type: 'date' } })}
        {field('insurance_due', t('Insurance due'), { input: { type: 'date' } })}
        {field('inspection_due', t('Inspection due'), { input: { type: 'date' } })}
      </div>
      <label className="fl">{t('Notes')}</label>
      <textarea className="fi" rows={2} value={f.notes} onChange={e => set('notes', e.target.value)} maxLength={1000} placeholder={t('e.g. Car seats for 4 toddlers in the back row')}/>
      {vehicle && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginBottom: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)}/> {t('In use (uncheck to retire it)')}
        </label>
      )}
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
        {vehicle && <button className="bd" style={{ padding: '8px 14px' }} onClick={() => setDel(true)} disabled={busy}>{t('Delete')}</button>}
      </div>
      <Confirm open={del} danger title={t('Delete {name}?', { name: vehicle?.name })} message={t('Its service log is removed. Past trips stay in the mileage log without a vehicle name. Retiring keeps everything.')}
        onConfirm={remove} onCancel={() => setDel(false)}/>
    </Modal>
  );
}

function ServiceModal({ facilityId, vehicle, manager, onClose }) {
  const t = useT();
  const [rows, setRows] = useState(null);
  const [f, setF] = useState({ service_date: localDate(), kind: 'oil', description: '', odometer: vehicle.odometer ?? '', cost: '', vendor: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const load = useCallback(async () => {
    const { data } = await supabase.from('daycare_vehicle_service').select('*').eq('vehicle_id', vehicle.id).order('service_date', { ascending: false }).limit(100);
    setRows(data || []);
  }, [vehicle.id]);
  useEffect(() => { load(); }, [load]);

  async function add() {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('daycare_vehicle_service').insert({
      facility_id: facilityId, vehicle_id: vehicle.id, service_date: f.service_date, kind: f.kind,
      description: f.description.trim() || null, odometer: f.odometer === '' ? null : Number(f.odometer),
      cost: f.cost === '' ? null : Number(f.cost), vendor: f.vendor.trim() || null,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setF(x => ({ ...x, description: '', cost: '', vendor: '' }));
    load();
  }

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 10 }}>🔧 {t('{name}: service log', { name: vehicle.name })}</div>
      {manager && (
        <div className="card" style={{ padding: '10px 12px', marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 120 }}><label className="fl">{t('Date')}</label><input className="fi" type="date" max={localDate()} value={f.service_date} onChange={e => set('service_date', e.target.value)}/></div>
            <div style={{ flex: 1, minWidth: 120 }}><label className="fl">{t('What')}</label>
              <select className="fi" value={f.kind} onChange={e => set('kind', e.target.value)}>{SERVICE_KINDS.map(k => <option key={k.id} value={k.id}>{t(k.label)}</option>)}</select></div>
            <div style={{ flex: 1, minWidth: 100 }}><label className="fl">{t('Odometer')}</label><input className="fi" type="number" min={0} value={f.odometer} onChange={e => set('odometer', e.target.value)}/></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ flex: 2, minWidth: 160 }}><label className="fl">{t('Details')}</label><input className="fi" maxLength={300} value={f.description} onChange={e => set('description', e.target.value)} placeholder={t('e.g. Oil + filter, rotated tires')}/></div>
            <div style={{ flex: 1, minWidth: 100 }}><label className="fl">{t('Cost')}</label><input className="fi" type="number" min={0} step="0.01" value={f.cost} onChange={e => set('cost', e.target.value)}/></div>
            <div style={{ flex: 1, minWidth: 120 }}><label className="fl">{t('Shop')}</label><input className="fi" maxLength={120} value={f.vendor} onChange={e => set('vendor', e.target.value)}/></div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>{t("Paid for it? Add the bill under Office → Expenses too, so it's in your books.")}</div>
          {err && <div className="al al-e">{err}</div>}
          <button className="bp" onClick={add} disabled={busy}>{busy ? <Spinner/> : t('Add to log')}</button>
        </div>
      )}
      <div style={{ maxHeight: '40vh', overflowY: 'auto' }}>
        {!rows ? <Spinner/> : !rows.length ? <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('Nothing logged yet.')}</div>
          : rows.map(r => (
            <div key={r.id} style={{ padding: '7px 0', borderTop: '1px solid var(--border)', fontSize: 12 }}>
              <b>{fmtDate(r.service_date)} · {t(serviceKind(r.kind))}</b>{r.cost != null ? ` · ${money(r.cost)}` : ''}{r.odometer != null ? ` · ${num(r.odometer)} mi` : ''}
              <div style={{ color: 'var(--text-dim)' }}>{[r.description, r.vendor].filter(Boolean).join(' · ')}{r.created_by_name ? ` (${t('logged by {name}', { name: r.created_by_name })})` : ''}</div>
            </div>
          ))}
      </div>
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// ── Mileage ──────────────────────────────────────────────────────────────────
function Mileage({ facilityId, manager, userId, vehicles, settings, reload }) {
  const t = useT();
  const [month, setMonth] = useState(thisMonth());
  const [trips, setTrips] = useState(null);
  const [pending, setPending] = useState([]);
  const [sel, setSel] = useState([]);
  const [rate, setRate] = useState(settings?.mileage_rate ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    const [from, to] = monthRange(month);
    const startTs = new Date(from + 'T00:00:00').toISOString(), endTs = new Date(to + 'T00:00:00').toISOString();
    const [{ data }, { data: pend }] = await Promise.all([
      supabase.from('daycare_trips').select('*').eq('facility_id', facilityId).eq('status', 'done').gte('started_at', startTs).lt('started_at', endTs).order('started_at'),
      supabase.from('daycare_trips').select('*').eq('facility_id', facilityId).eq('reimburse_status', 'pending').order('started_at'),
    ]);
    setTrips(data || []); setPending(pend || []);
  }, [facilityId, month]);
  useEffect(() => { setTrips(null); load(); }, [load]);

  // English names for the CSV; screen names below
  const vNameEn = id => vehicles.find(v => v.id === id)?.name || 'Vehicle (deleted)';
  const vName = id => vehicles.find(v => v.id === id)?.name || t('Vehicle (deleted)');
  const mine = manager ? trips || [] : (trips || []).filter(tr => tr.driver_id === userId);
  const byVehicle = useMemo(() => {
    const m = {};
    for (const tr of mine) { const k = tr.own_car ? t('Own cars') : vName(tr.vehicle_id); m[k] = (m[k] || { miles: 0, trips: 0 }); m[k].miles += Number(tr.miles || 0); m[k].trips++; }
    return Object.entries(m).sort((a, b) => b[1].miles - a[1].miles);
  }, [mine, t]);   // eslint-disable-line react-hooks/exhaustive-deps
  const byDriver = useMemo(() => {
    const m = {};
    for (const tr of mine) { const k = tr.driver_name || t('Staff'); m[k] = (m[k] || { miles: 0, trips: 0 }); m[k].miles += Number(tr.miles || 0); m[k].trips++; }
    return Object.entries(m).sort((a, b) => b[1].miles - a[1].miles);
  }, [mine, t]);
  const total = mine.reduce((s, tr) => s + Number(tr.miles || 0), 0);
  const curRate = Number(settings?.mileage_rate || 0);
  const myPending = manager ? pending : pending.filter(tr => tr.driver_id === userId);

  async function saveRate() {
    setBusy(true); setMsg(null);
    const val = rate === '' ? null : Number(rate);
    const { error } = await supabase.from('daycare_transport_settings').upsert({ facility_id: facilityId, mileage_rate: val, updated_at: new Date().toISOString() });
    setBusy(false);
    if (error) { setMsg({ err: errText(error) }); return; }
    setMsg({ ok: val ? t('Own-car trips are paid back at ${rate} a mile.', { rate: val.toFixed(3) }) : t('Mileage rate cleared.') });
    reload();
  }

  async function approve() {
    setBusy(true); setMsg(null);
    const { data, error } = await supabase.rpc('daycare_approve_mileage', { p_trip_ids: sel });
    setBusy(false);
    if (error) { setMsg({ err: errText(error) }); return; }
    setSel([]);
    setMsg({ ok: `${data === 1 ? t('Approved 1 trip.') : t('Approved {n} trips.', { n: data })} ${t('Each one is now an expense under Office → Expenses (Transportation). Pay the driver as you normally would.')}` });
    load();
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        <button className="bg" style={{ padding: '5px 11px' }} onClick={() => setMonth(m => shiftMonth(m, -1))} aria-label={t('Previous month')}>‹</button>
        <span style={{ fontSize: 14, fontWeight: 800, minWidth: 140, textAlign: 'center' }}>{monthLabel(month)}</span>
        <button className="bg" style={{ padding: '5px 11px' }} onClick={() => setMonth(m => shiftMonth(m, 1))} disabled={month >= thisMonth()} aria-label={t('Next month')}>›</button>
        {trips?.length > 0 && <button className="bg" style={{ marginLeft: 'auto', padding: '5px 12px', fontSize: 12 }}
          onClick={() => download(`mileage-${month}.csv`, tripsCsv(mine, vNameEn))}>⬇ CSV</button>}
      </div>
      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}

      {trips === null ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10, marginBottom: 10 }}>
            <div className="card" style={{ padding: '12px 14px' }}>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{manager ? t('All trips') : t('Your trips')}</div>
              <div style={{ fontSize: 24, fontWeight: 800 }}>{miles(total)}</div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{mine.length === 1 ? t('1 trip in {month}', { month: monthLabel(month) }) : t('{n} trips in {month}', { n: mine.length, month: monthLabel(month) })}</div>
            </div>
            <Breakdown title={t('By vehicle')} rows={byVehicle}/>
            {manager && <Breakdown title={t('By driver')} rows={byDriver}/>}
          </div>

          {(manager || myPending.length > 0) && (
            <div className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>🚗 {t('Own-car payback')}</div>
              {manager && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <span style={{ fontSize: 12 }}>{t('Rate per mile:')} $</span>
                  <input className="fi" type="number" min={0} max={5} step="0.001" value={rate} onChange={e => setRate(e.target.value)} style={{ width: 100, marginBottom: 0 }} placeholder="0.000"/>
                  <button className="bg" style={{ padding: '5px 11px', fontSize: 12 }} onClick={saveRate} disabled={busy}>{t('Save rate')}</button>
                  <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Many daycares use the IRS standard mileage rate. Check the current one at irs.gov.')}</span>
                </div>
              )}
              {!myPending.length ? <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('Nothing waiting to be paid back.')}</div> : (
                <>
                  {myPending.map(tr => (
                    <label key={tr.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '5px 0', borderTop: '1px dashed var(--border)', cursor: manager ? 'pointer' : 'default' }}>
                      {manager && <input type="checkbox" checked={sel.includes(tr.id)} onChange={() => setSel(s => s.includes(tr.id) ? s.filter(x => x !== tr.id) : [...s, tr.id])}/>}
                      <span style={{ flex: 1 }}><b>{tr.driver_name}</b> · {dateTime(tr.started_at)} · {t(purposeOf(tr.purpose).label)}{tr.destination ? `: ${tr.destination}` : ''}</span>
                      <span style={{ whiteSpace: 'nowrap' }}>{miles(tr.miles)}{curRate ? ` · ${money(tr.miles * curRate)}` : ''}</span>
                    </label>
                  ))}
                  {manager && (
                    <button className="bp" style={{ marginTop: 8 }} onClick={approve} disabled={busy || !sel.length || !curRate}>
                      {busy ? <Spinner/> : !curRate ? t('Set a rate first') : sel.length ? t('Approve {n} and add to expenses', { n: sel.length }) : t('Approve and add to expenses')}
                    </button>
                  )}
                  {!manager && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t('Your director or office approves these.')}</div>}
                </>
              )}
            </div>
          )}

          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ background: 'var(--input-bg)' }}>
                {['Date', 'Driver', 'Vehicle', 'Purpose', 'Children', 'Miles', 'Payback'].map(h => <th key={h} style={{ textAlign: 'left', padding: '7px 10px', fontSize: 11 }}>{t(h)}</th>)}
              </tr></thead>
              <tbody>
                {mine.map(tr => (
                  <tr key={tr.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={td}>{dateTime(tr.started_at)}</td>
                    <td style={td}>{tr.driver_name}</td>
                    <td style={td}>{tr.own_car ? t('Own car') : vName(tr.vehicle_id)}</td>
                    <td style={td}>{t(purposeOf(tr.purpose).label)}{tr.destination ? `: ${tr.destination}` : ''}</td>
                    <td style={td}>{tr.children_count}</td>
                    <td style={td}>{miles(tr.miles)}</td>
                    <td style={td}>{tr.reimburse_status === 'approved' ? `✓ ${money(tr.reimburse_amount)}` : tr.reimburse_status === 'pending' ? t('Pending') : '—'}</td>
                  </tr>
                ))}
                {!mine.length && <tr><td colSpan={7} style={{ ...td, textAlign: 'center', color: 'var(--text-faint)' }}>{t('No trips in {month}.', { month: monthLabel(month) })}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

const td = { padding: '7px 10px', verticalAlign: 'top' };

function Breakdown({ title, rows }) {
  return (
    <div className="card" style={{ padding: '12px 14px' }}>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 4 }}>{title}</div>
      {!rows.length && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>—</div>}
      {rows.slice(0, 6).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '2px 0' }}>
          <span>{k} <span style={{ color: 'var(--text-faint)' }}>({v.trips})</span></span><b>{miles(v.miles)}</b>
        </div>
      ))}
    </div>
  );
}
