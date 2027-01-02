import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import ChildInfoModal from './ChildInfoModal';
import CareLogModal from './CareLogModal';
import { loadCareLogs, summarize, clock } from './care';
import { ageText, ratioCheck, roomRule, startOfToday, timeText, dayText, latestByChild, errText } from './api';
import { loadPhotoConsent, localDate } from './enrollment';
import { useFieldTripDaycare } from '../../hooks/useFieldTrip';
import { FieldTripBanner, StartTripModal } from './FieldTrips';
import { loadCleaning, summarize as cleaningSummary } from './cleaning';
import { loadStatus as loadCompliance, tally as complianceTally } from './compliance';
import { loadCheckinSettings, SETTINGS_DEFAULTS, deviceText } from './attendance';
import { CheckModal } from './AttendanceModals';
import { loadMeds, todaysSlots, permState } from './meds';
import { useT, t, locale } from '../../lib/i18n';

// Today: each classroom's children (checked in or not), who's in the room, and whether
// the room is within its staff ratio. Counts only this daycare's own check-ins.
export default function TodayBoard({ facilityId, me, myName, manager, userId, onGoTo, onSample }) {
  useT();
  const [loading,  setLoading]  = useState(true);
  const [rooms,    setRooms]    = useState([]);
  const [kids,     setKids]     = useState([]);      // children with classroom_id from their enrollment
  const [latest,   setLatest]   = useState({});      // child_id -> latest check-in here
  const [staff,    setStaff]    = useState([]);
  const [shifts,   setShifts]   = useState([]);      // open room shifts
  const [busy,     setBusy]     = useState({});      // child_id / shift key -> true
  const [alert,    setAlert]    = useState(null);
  const [info,     setInfo]     = useState(null);    // child for the info modal
  const [photoOk,  setPhotoOk]  = useState({});      // family_id -> 'yes' | 'no'
  const [logs,     setLogs]     = useState({});      // child_id -> today's care log entries
  const [logFor,   setLogFor]   = useState(null);    // { kids, editing, startKind } for the log modal
  const firstLoad = useRef(true);
  const [tripRoom, setTripRoom] = useState(null);  // room the field-trip dialog is open for
  const ft = useFieldTripDaycare(facilityId, userId);
  const [rules,    setRules]    = useState(SETTINGS_DEFAULTS);
  const [checking, setChecking] = useState(null);    // { child, status } for the check-in/out dialog

  useEffect(() => { loadCheckinSettings(facilityId).then(setRules).catch(() => {}); }, [facilityId]);

  const load = useCallback(async () => {
    if (firstLoad.current) setLoading(true);
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [{ data: rm }, { data: en }, { data: st }, { data: sh }] = await Promise.all([
      supabase.from('classrooms').select('*').eq('facility_id', facilityId).eq('active', true).order('sort').order('name'),
      supabase.from('facility_enrollments').select('child_id, classroom_id').eq('facility_id', facilityId).eq('status', 'active'),
      supabase.from('facility_staff').select('id, name, email, user_id, role').eq('facility_id', facilityId).eq('status', 'active'),
      supabase.from('classroom_shifts').select('id, classroom_id, staff_id, started_at').eq('facility_id', facilityId).is('ended_at', null),
    ]);
    const ids = (en || []).map(e => e.child_id);
    const roomOf = Object.fromEntries((en || []).map(e => [e.child_id, e.classroom_id]));
    const [{ data: ch }, { data: ci }, consent, care] = ids.length ? await Promise.all([
      supabase.from('children').select('id, name, preferred_name, avatar, color, dob, allergies, allergy_severe, allergy_reaction, diet_types, dietary_restrictions, feeding_notes, family_id').in('id', ids).order('name'),
      supabase.from('checkins').select('id, child_id, status, checked_at, checked_by_name').eq('facility_id', facilityId)
        .in('child_id', ids).gte('checked_at', since).order('checked_at', { ascending: false }),
      loadPhotoConsent(facilityId),
      loadCareLogs(facilityId, localDate(), ids),
    ]) : [{ data: [] }, { data: [] }, {}, {}];
    setPhotoOk(consent || {});
    setLogs(care || {});
    setRooms(rm || []);
    setKids((ch || []).map(c => ({ ...c, classroom_id: roomOf[c.id] || null })));
    setLatest(latestByChild(ci));
    setStaff(st || []);
    setShifts(sh || []);
    setLoading(false);
    firstLoad.current = false;
  }, [facilityId]);

  useEffect(() => { firstLoad.current = true; load(); }, [load]);

  // Other teachers check children in too: refresh every 30 seconds while the page is open.
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);

  async function toggleChild(child) {
    const cur = latest[child.id];
    const status = cur?.status === 'in' ? 'out' : 'in';
    // The daycare's rules: who's picking up, and a signature, go through the dialog
    if ((status === 'out' && rules.require_pickup) || rules.require_signature) { setChecking({ child, status }); return; }
    setBusy(b => ({ ...b, [child.id]: true })); setAlert(null);
    const row = {
      child_id: child.id, family_id: child.family_id, status, facility_id: facilityId,
      checked_by: userId, checked_by_name: myName, checked_by_role: 'staff', checked_at: new Date().toISOString(),
      method: 'staff', device: deviceText(),
    };
    const { data, error } = await supabase.from('checkins').insert(row).select('id, child_id, status, checked_at, checked_by_name').single();
    if (error) setAlert(errText(error));
    else setLatest(l => ({ ...l, [child.id]: data }));
    setBusy(b => ({ ...b, [child.id]: false }));
  }

  async function wake(log) {
    setBusy(b => ({ ...b, [log.id]: true })); setAlert(null);
    const { error } = await supabase.from('care_logs').update({ ended_at: new Date().toISOString() }).eq('id', log.id);
    if (error) setAlert(errText(error));
    await load();
    setBusy(b => ({ ...b, [log.id]: false }));
  }

  async function enterRoom(roomId, staffId = null) {
    const key = `room-${roomId}`;
    setBusy(b => ({ ...b, [key]: true })); setAlert(null);
    const { error } = await supabase.rpc('start_room_shift', { p_classroom_id: roomId, p_staff_id: staffId });
    if (error) setAlert(errText(error));
    await load();
    setBusy(b => ({ ...b, [key]: false }));
  }

  async function leaveRoom(shiftId) {
    setBusy(b => ({ ...b, [shiftId]: true })); setAlert(null);
    const { error } = await supabase.rpc('end_room_shift', { p_shift_id: shiftId });
    if (error) setAlert(errText(error));
    await load();
    setBusy(b => ({ ...b, [shiftId]: false }));
  }

  if (loading) return <div style={{ textAlign: 'center', padding: '60px 0' }}><Spinner size={24}/></div>;

  const today      = startOfToday();
  const isIn       = c => latest[c.id]?.status === 'in';
  // A trip can only take children checked in within 48 hours (the server checks the same)
  const recentIn   = c => isIn(c) && Date.now() - new Date(latest[c.id].checked_at).getTime() < 48 * 3600000;
  const staffById  = Object.fromEntries(staff.map(s => [s.id, s]));
  const myStaffId  = me.id;
  const myShift    = shifts.find(s => s.staff_id === myStaffId);
  const myRoom     = myShift && rooms.find(r => r.id === myShift.classroom_id);
  const kidsIn     = kids.filter(isIn).length;
  const unassigned = kids.filter(k => !k.classroom_id || !rooms.some(r => r.id === k.classroom_id));
  const roomStats  = rooms.map(r => {
    const roomKids  = kids.filter(k => k.classroom_id === r.id);
    const inCount   = roomKids.filter(isIn).length;
    const roomShift = shifts.filter(s => s.classroom_id === r.id);
    const rule      = roomRule(r, roomKids.filter(isIn));
    return { room: r, roomKids, inCount, roomShift, rule, check: ratioCheck(inCount, roomShift.length, rule.ratio, rule.group) };
  });
  const shortRooms = roomStats.filter(s => !s.check.ok).length;
  const freeStaff  = staff.filter(s => !shifts.some(sh => sh.staff_id === s.id));

  if (!rooms.length) return (
    <div className="es"><div className="ic">🧸</div><h3>{t('No classrooms yet')}</h3>
      <p>{manager ? t('Add your classrooms with their age groups and ratios to start the day board.') : t("Your director hasn't added classrooms yet.")}</p>
      {manager && <button className="bp" onClick={() => onGoTo('classrooms')}>{t('+ Add a classroom')}</button>}
    </div>
  );

  return (
    <div>
      {alert && <div className="al al-e">{alert}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10, marginBottom: 14 }}>
        <Stat value={`${kidsIn}`} sub={t('of {n} here', { n: kids.length })} label={t('Children')}/>
        <Stat value={`${shifts.length}`} sub={t('of {n} staff', { n: staff.length })} label={t('In rooms')}/>
        <Stat value={shortRooms ? `${shortRooms}` : '✓'} sub={shortRooms ? (shortRooms === 1 ? t('room out of ratio') : t('rooms out of ratio')) : t('all in ratio')}
          label={t('Ratio')} tone={shortRooms ? 'bad' : 'ok'}/>
      </div>

      <div className="card" style={{ padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, color: 'var(--text-dim)', flex: 1, minWidth: 180 }}>
          {myRoom ? <>{t("You're in")} <strong style={{ color: 'var(--text)' }}>{myRoom.name}</strong> {t('since {time}', { time: timeText(myShift.started_at) })}</>
                  : t('You\'re not in a classroom. Tap "I\'m in this room" on yours so the ratio counts you.')}
        </span>
        {myShift && <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy[myShift.id]} onClick={() => leaveRoom(myShift.id)}>{t('Leave room')}</button>}
      </div>

      <FieldTripBanner ft={ft} kids={kids} rooms={rooms} userId={userId} manager={manager}/>

      <MedsLine facilityId={facilityId} onGoTo={onGoTo}/>
      {manager && <CleaningLine facilityId={facilityId} onGoTo={onGoTo}/>}
      {manager && <ComplianceLine facilityId={facilityId} onGoTo={onGoTo}/>}

      {!kids.length && manager && onSample && (
        <div className="card" style={{ padding: 18, marginBottom: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
          <div style={{ flex: '1 1 220px' }}>
            <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 19, fontWeight: 600, marginBottom: 4 }}>{t('See a full day first')}</div>
            <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.5 }}>{t('Tap through a sample day as the daycare and as a parent. Nothing you do there is saved.')}</div>
          </div>
          <button className="bp" onClick={onSample}>{t('See a sample day')}</button>
        </div>
      )}
      {!kids.length && (
        <div className="al al-i">{t('No children enrolled yet.')} {manager && <button className="bg" style={{ marginLeft: 8, fontSize: 12, padding: '4px 10px' }} onClick={() => onGoTo('families')}>{t('Enroll a family')}</button>}</div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
        {roomStats.map(({ room, roomKids, inCount, roomShift, rule, check }) => {
          const color = room.color || '#8B78D4';
          const amIn  = roomShift.some(s => s.staff_id === myStaffId);
          const tone  = !inCount ? 'idle' : check.ok ? 'ok' : 'bad';
          return (
            <div key={room.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ height: 5, background: color }}/>
              <div style={{ padding: '12px 14px 10px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600 }}>{room.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                      {[room.age_group, `1:${rule.ratio}`, rule.group ? t('max {n}', { n: rule.group }) : null, room.capacity ? t('{n}/{cap} enrolled', { n: roomKids.length, cap: room.capacity }) : t('{n} enrolled', { n: roomKids.length })].filter(Boolean).join(' · ')}
                    </div>
                    {rule.auto && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Missouri chart: {label}', { label: rule.label })}</div>}
                    {rule.missingDob > 0 && <div style={{ fontSize: 11, color: 'var(--warn-text)' }}>{rule.missingDob === 1
                      ? t("1 here has no birth date, so the room's own 1:{ratio} is used", { ratio: room.ratio })
                      : t("{n} here have no birth date, so the room's own 1:{ratio} is used", { n: rule.missingDob, ratio: room.ratio })}</div>}
                  </div>
                  <RatioPill tone={tone} inCount={inCount} staffCount={roomShift.length} short={check.short} overGroup={check.overGroup}/>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 10 }}>
                  {roomShift.map(s => {
                    const person = staffById[s.staff_id];
                    const canEnd = manager || s.staff_id === myStaffId;
                    return (
                      <span key={s.id} className="chip" style={{ fontSize: 11, padding: '3px 8px' }}>
                        👤 {person?.name || person?.email || t('Staff')}
                        {canEnd && <button onClick={() => leaveRoom(s.id)} disabled={busy[s.id]} aria-label={t('Take {name} out of {room}', { name: person?.name || t('staff'), room: room.name })}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-faint)', fontSize: 12, padding: 0, marginLeft: 2 }}>✕</button>}
                      </span>
                    );
                  })}
                  {!amIn && (
                    <button className="bg" style={{ fontSize: 11, padding: '4px 10px' }} disabled={busy[`room-${room.id}`]} onClick={() => enterRoom(room.id)}>
                      {busy[`room-${room.id}`] ? <Spinner size={10}/> : t("+ I'm in this room")}
                    </button>
                  )}
                  {manager && freeStaff.filter(s => s.id !== myStaffId).length > 0 && (
                    <select className="fi" value="" onChange={e => e.target.value && enterRoom(room.id, e.target.value)}
                      style={{ width: 'auto', marginBottom: 0, padding: '4px 8px', fontSize: 11, borderRadius: 10 }} aria-label={t('Put staff in {room}', { room: room.name })}>
                      <option value="">{t('+ Staff…')}</option>
                      {freeStaff.filter(s => s.id !== myStaffId).map(s => <option key={s.id} value={s.id}>{s.name || s.email}</option>)}
                    </select>
                  )}
                </div>
              </div>

              <div style={{ padding: '6px 8px 10px' }}>
                {roomKids.length === 0
                  ? <div style={{ fontSize: 12, color: 'var(--text-faint)', padding: '10px 6px', fontStyle: 'italic' }}>{t('No children in this room.')}</div>
                  : roomKids.map(c => <ChildRow key={c.id} child={c} noPhoto={photoOk[c.family_id] === 'no'} last={latest[c.id]} today={today} busy={busy[c.id]} onToggle={() => toggleChild(c)} onInfo={() => setInfo(c)}
                      logs={logs[c.id] || []} onLog={() => setLogFor({ kids: [c] })} onWake={wake} busyMap={busy} trip={ft.onTrip[c.id]}/>)}
                {roomKids.length > 0 && (
                  <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', padding: '6px 6px 0' }}>
                    <button onClick={() => setLogFor({ kids: roomKids.filter(isIn).length ? roomKids.filter(isIn) : roomKids })}
                      style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
                      📝 {t('Log for the room')}
                    </button>
                    <button onClick={() => printDietSheet(room, roomKids, photoOk)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                      🖨 {t('Allergy & diet sheet')}
                    </button>
                    <button onClick={() => setTripRoom(room)}
                      style={{ background: 'none', border: 'none', color: 'var(--accent)', fontSize: 11, fontWeight: 800, cursor: 'pointer', padding: 0 }}>
                      🚌 {t('Field trip')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {unassigned.length > 0 && (
        <div className="card" style={{ padding: '14px 16px', marginTop: 16 }}>
          <SectionLabel>{t('Not in a classroom yet')}</SectionLabel>
          {unassigned.map(c => <ChildRow key={c.id} child={c} noPhoto={photoOk[c.family_id] === 'no'} last={latest[c.id]} today={today} busy={busy[c.id]} onToggle={() => toggleChild(c)} onInfo={() => setInfo(c)}
            logs={logs[c.id] || []} onLog={() => setLogFor({ kids: [c] })} onWake={wake} busyMap={busy} trip={ft.onTrip[c.id]}/>)}
          {manager && <button className="bg" style={{ fontSize: 12, padding: '5px 12px', marginTop: 6 }} onClick={() => onGoTo('families')}>{t('Place them in a classroom')}</button>}
        </div>
      )}

      <ChildInfoModal child={info} facilityId={facilityId} onClose={() => setInfo(null)}/>
      <CheckModal open={!!checking} child={checking?.child} status={checking?.status} facilityId={facilityId} settings={rules}
        userId={userId} myName={myName} onClose={() => setChecking(null)}
        onDone={row => { setLatest(l => ({ ...l, [row.child_id]: row })); setChecking(null); }}/>
      <CareLogModal open={!!logFor} facilityId={facilityId} day={localDate()} kids={logFor?.kids || []} editing={logFor?.editing || null}
        startKind={logFor?.startKind || null} onClose={() => setLogFor(null)} onSaved={load}/>
      <StartTripModal open={!!tripRoom} room={tripRoom} ft={ft} onClose={() => setTripRoom(null)}
        kids={tripRoom ? kids.filter(k => k.classroom_id === tripRoom.id && isIn(k) && !ft.onTrip[k.id] && recentIn(k)) : []}
        stale={tripRoom ? kids.filter(k => k.classroom_id === tripRoom.id && isIn(k) && !ft.onTrip[k.id] && !recentIn(k)) : []}/>
    </div>
  );
}

function Stat({ value, sub, label, tone }) {
  const color = tone === 'bad' ? 'var(--err-text)' : tone === 'ok' ? 'var(--ok-text)' : 'var(--text)';
  return (
    <div className="card" style={{ padding: '12px 14px' }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.8px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>{label}</div>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 26, fontWeight: 600, color, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{sub}</div>
    </div>
  );
}

function RatioPill({ tone, inCount, staffCount, short, overGroup = 0 }) {
  const styles = {
    ok:   { bg: 'rgba(58,158,122,.14)', fg: 'var(--ok-text)',  bd: 'rgba(58,158,122,.3)' },
    bad:  { bg: 'rgba(192,80,80,.14)',  fg: 'var(--err-text)', bd: 'rgba(192,80,80,.3)' },
    idle: { bg: 'var(--input-bg)',      fg: 'var(--text-faint)', bd: 'var(--border)' },
  }[tone];
  const text = tone === 'bad'
    ? [short ? t('Needs {n} more staff', { n: short }) : null, overGroup ? t('{n} over group size', { n: overGroup }) : null].filter(Boolean).join(' · ')
    : tone === 'ok' ? t('In ratio') : t('Empty');
  return (
    <div style={{ textAlign: 'right', flexShrink: 0 }}>
      <div style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 800, background: styles.bg, color: styles.fg, border: `1px solid ${styles.bd}` }}>{text}</div>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 3 }}>{inCount === 1 ? t('1 kid') : t('{n} kids', { n: inCount })} · {t('{n} staff', { n: staffCount })}</div>
    </div>
  );
}

// Printable sheet to post in the room or kitchen: allergies (severe first), diet, feeding.
function printDietSheet(room, kids, photoOk) {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const rows = [...kids].sort((a, b) => (b.allergy_severe - a.allergy_severe) || ((b.allergies || []).length - (a.allergies || []).length) || a.name.localeCompare(b.name));
  const body = rows.map(c => {
    const allergies = (c.allergies || []).filter(Boolean);
    const diet = [...(c.diet_types || []), c.dietary_restrictions].filter(Boolean).join('; ');
    return `<tr class="${c.allergy_severe ? 'sev' : ''}">
      <td><b>${esc(c.preferred_name || c.name)}</b>${photoOk[c.family_id] === 'no' ? `<div class="np">${esc(t('No photos'))}</div>` : ''}</td>
      <td>${allergies.length ? `${c.allergy_severe ? `<span class="tag">${esc(t('SEVERE'))}</span> ` : ''}${esc(allergies.join(', '))}${c.allergy_reaction ? `<div class="sm">${esc(c.allergy_reaction)}</div>` : ''}` : `<span class="none">${esc(t('None'))}</span>`}</td>
      <td>${diet ? esc(diet) : `<span class="none">${esc(t('None'))}</span>`}</td>
      <td>${c.feeding_notes ? esc(c.feeding_notes) : ''}</td></tr>`;
  }).join('');
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html lang="${locale().slice(0, 2)}"><head><meta charset="utf-8"><title>${esc(t('{room} allergy & diet sheet', { room: room.name }))}</title><style>
    body{font-family:Arial,Helvetica,sans-serif;color:#1e293b;margin:28px}
    h1{font-size:22px;margin:0 0 2px}.sub{color:#64748b;font-size:12px;margin-bottom:16px}
    table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;background:#f1f5f9;padding:8px;font-size:11px;text-transform:uppercase;color:#475569}
    td{padding:8px;border-bottom:1px solid #e2e8f0;vertical-align:top}tr.sev td{background:#fef2f2}
    .tag{background:#dc2626;color:#fff;font-size:10px;font-weight:bold;padding:1px 6px;border-radius:4px}
    .sm{font-size:11px;color:#7f1d1d;margin-top:3px}.none{color:#94a3b8}.np{font-size:10px;color:#b45309;margin-top:2px}
  </style></head><body><h1>${esc(t('{room}: allergies & diets', { room: room.name }))}</h1>
  <div class="sub">${esc(t('Printed {date}. Check littleloop for changes.', { date: new Date().toLocaleDateString(locale()) }))}</div>
  <table><thead><tr><th>${esc(t('Child'))}</th><th>${esc(t('Allergies'))}</th><th>${esc(t('Diet'))}</th><th>${esc(t('Feeding'))}</th></tr></thead><tbody>${body}</tbody></table></body></html>`);
  w.document.close();
  w.onload = () => w.print();
}

function ChildRow({ child, noPhoto, last, today, busy, onToggle, onInfo, logs = [], onLog, onWake, busyMap = {}, trip }) {
  const isIn  = last?.status === 'in';
  const { chips, napping } = summarize(logs);
  const stale = isIn && new Date(last.checked_at) < today;
  const allergies = (child.allergies || []).filter(Boolean);
  const status = !last ? t('Not here yet')
    : isIn ? (stale ? t('In since {day}', { day: dayText(last.checked_at) }) : t('In {time}', { time: timeText(last.checked_at) }))
    : new Date(last.checked_at) >= today ? t('Out {time}', { time: timeText(last.checked_at) }) : t('Not here yet');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 6px', borderRadius: 12 }}>
      <button onClick={onInfo} style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left', color: 'var(--text)' }}>
        <span style={{ width: 34, height: 34, borderRadius: 12, background: `${child.color || '#8B78D4'}22`, border: `1px solid ${child.color || '#8B78D4'}44`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0, opacity: isIn ? 1 : .55 }}>{child.avatar || '🌟'}</span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {child.preferred_name || child.name}
            {child.dob && <span style={{ fontWeight: 500, color: 'var(--text-faint)', fontSize: 11 }}> · {ageText(child.dob)}</span>}
          </span>
          <span style={{ display: 'block', fontSize: 11, color: stale ? 'var(--warn-text)' : 'var(--text-faint)' }}>
            {status}{stale && ' · ' + t('not checked out')}
            {trip && <span style={{ color: 'var(--ok-text)', fontWeight: 800 }}> · 🚌 {t('On field trip')}</span>}
            {allergies.length > 0 && <span style={{ color: 'var(--err-text)', fontWeight: child.allergy_severe ? 800 : 700 }}> · {child.allergy_severe ? '🚨 ' + t('SEVERE') + ' ' : '⚠️ '}{allergies.join(', ')}</span>}
            {(child.diet_types || []).length > 0 && <span> · 🍽 {child.diet_types.map(d => t(d)).join(', ')}</span>}
            {noPhoto && <span title={t('Family said no to photos')}> · 📵 {t('no photos')}</span>}
          </span>
          {(chips.length > 0 || napping) && (
            <span style={{ display: 'block', fontSize: 11, color: 'var(--text-dim)', marginTop: 1 }}>
              {napping && <span style={{ fontWeight: 700 }}>😴 {t('Asleep since {time}', { time: clock(napping.started_at) })}{chips.length ? ' · ' : ''}</span>}
              {chips.join('  ')}
            </span>
          )}
        </span>
      </button>
      {napping ? (
        <button onClick={() => onWake(napping)} disabled={busyMap[napping.id]} title={t('Mark awake')} aria-label={t('{name} woke up', { name: child.preferred_name || child.name })}
          style={{ flexShrink: 0, width: 32, height: 30, padding: 0, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--input-bg)', cursor: 'pointer', fontSize: 14, color: 'var(--text)' }}>
          {busyMap[napping.id] ? <Spinner size={10}/> : '☀️'}
        </button>
      ) : (
        <button onClick={onLog} title={t('Log a meal, nap, diaper…')} aria-label={t('Log for {name}', { name: child.preferred_name || child.name })}
          style={{ flexShrink: 0, width: 32, height: 30, padding: 0, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--input-bg)', cursor: 'pointer', fontSize: 14, color: 'var(--text)' }}>
          📝
        </button>
      )}
      <button onClick={onToggle} disabled={busy}
        style={{ flexShrink: 0, padding: '6px 11px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff', minWidth: 84,
          background: isIn ? 'linear-gradient(135deg,#E05A5A,#B03030)' : 'linear-gradient(135deg,#3A9E7A,#2A7A5A)', opacity: busy ? .6 : 1 }}>
        {busy ? <Spinner size={10}/> : isIn ? t('Check out') : t('Check in')}
      </button>
    </div>
  );
}

// Childcare staff: medicine due now or late, and forms waiting for the medicine to be checked in.
function MedsLine({ facilityId, onGoTo }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    const run = () => loadMeds(facilityId, { days: 2 }).then(d => {
      if (!live) return;
      const slots = todaysSlots(d.perms, d.doses);
      setS({ due: slots.filter(x => x.state === 'due').length, late: slots.filter(x => x.state === 'late').length,
             pending: d.perms.filter(p => permState(p) === 'pending').length });
    }).catch(e => console.error('meds summary:', e));
    run();
    const id = setInterval(run, 5 * 60000);
    return () => { live = false; clearInterval(id); };
  }, [facilityId]);
  if (!s || (!s.due && !s.late && !s.pending)) return null;
  return (
    <div className="card" style={{ padding: '10px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
      border: s.late ? '1px solid #D8513C' : s.due ? '1px solid rgba(224,160,60,.6)' : undefined }}>
      <span style={{ fontSize: 16 }}>💊</span>
      <span style={{ fontSize: 13, flex: 1, minWidth: 180, color: 'var(--text-dim)' }}>
        {s.late > 0 && <strong style={{ color: '#D8513C' }}>{t('{n} late', { n: s.late })} · </strong>}
        {s.due > 0 && <strong style={{ color: 'var(--text)' }}>{t('{n} due now', { n: s.due })} · </strong>}
        {s.pending > 0 && <span>{s.pending === 1 ? t('1 form waiting for the medicine') : t('{n} forms waiting for the medicine', { n: s.pending })}</span>}
        {!s.pending && t('Medications')}
      </span>
      <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => onGoTo('meds')}>{t('Open')}</button>
    </div>
  );
}

// Director/office: how today's cleaning checklist is going (phase 5B).
function CleaningLine({ facilityId, onGoTo }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    loadCleaning(facilityId).then(d => {
      if (!live || !d.tasks.length) return;
      setS(cleaningSummary(d.tasks, d.todayLogs, d.cycleLogs, d.weekends));
    }).catch(e => console.error('cleaning summary:', e));
    return () => { live = false; };
  }, [facilityId]);
  if (!s || (!s.due && !s.overdue)) return null;
  const allDone = s.due > 0 && s.done === s.due;
  return (
    <div className="card" style={{ padding: '10px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 16 }}>🧽</span>
      <span style={{ fontSize: 13, flex: 1, minWidth: 180, color: 'var(--text-dim)' }}>
        {t('Cleaning:')} {s.due > 0 && <strong style={{ color: allDone ? 'var(--ok-text)' : 'var(--text)' }}>{t('{done} of {due} done today', { done: s.done, due: s.due })}</strong>}
        {s.overdue > 0 && <span style={{ color: 'var(--pend-text)' }}>{s.due > 0 ? ' · ' : ''}{t('{n} overdue', { n: s.overdue })}</span>}
      </span>
      <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => onGoTo('cleaning')}>{t('Open checklist')}</button>
    </div>
  );
}

// Director/office: compliance items that need attention, and whether anyone clocked in holds current CPR.
function ComplianceLine({ facilityId, onGoTo }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.all([
      loadCompliance(facilityId),
      supabase.rpc('daycare_cpr_on_site', { p_facility: facilityId }).then(r => r.data || null),
    ]).then(([rows, cpr]) => { if (live) setS({ t: complianceTally(rows), cpr, any: rows.length > 0 }); })
      .catch(e => console.error('compliance summary:', e));
    return () => { live = false; };
  }, [facilityId]);
  if (!s || !s.any) return null;
  const noCpr = s.cpr?.tracking && s.cpr.on_site > 0 && s.cpr.certified === 0;
  if (!s.t.issues && !s.t.due && !noCpr) return null;
  return (
    <div className="card" style={{ padding: '10px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
      border: noCpr ? '1px solid #D8513C' : undefined }}>
      <span style={{ fontSize: 16 }}>🛡️</span>
      <span style={{ fontSize: 13, flex: 1, minWidth: 180, color: 'var(--text-dim)' }}>
        {noCpr && <strong style={{ color: '#D8513C' }}>{t('No one clocked in has current CPR and first aid.')} </strong>}
        {t('Compliance:')} {s.t.issues > 0 && <strong style={{ color: '#D8513C' }}>{t('{n} need attention', { n: s.t.issues })}</strong>}
        {s.t.issues > 0 && s.t.due > 0 && ' · '}
        {s.t.due > 0 && <span>{t('{n} due in 60 days', { n: s.t.due })}</span>}
        {!s.t.issues && !s.t.due && t('all current')}
      </span>
      <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => onGoTo('compliance')}>{t('Open')}</button>
    </div>
  );
}
