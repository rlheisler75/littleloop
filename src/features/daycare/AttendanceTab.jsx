import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import { SignatureView } from '../../components/ui/SignaturePad';
import { errText } from './api';
import {
  loadCheckinSettings, saveCheckinSettings, loadAttendance, auditIssues, attendanceCsv, downloadText,
  todayIso, addDaysIso, METHOD_LABEL, PICKUP_LABEL,
} from './attendance';
import { CorrectionModal } from './AttendanceModals';
import KioskMode from './KioskMode';
import { useT, t, locale } from '../../lib/i18n';

const fmtDay = s => new Date(s + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' });
const fmtTime = iso => new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });
const fmtWhen = iso => new Date(iso).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dayOf = iso => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Attendance: every check-in/out with who, how and who picked up; things that need a look
// (never checked out, late pickups, pickups by someone not on the list, changes); corrections
// with the director's OK; kiosk PINs; and the check-in rules.
export default function AttendanceTab({ facility, manager }) {
  useT();
  const [view,  setView]  = useState('needs');
  const [rules, setRules] = useState(null);
  const [kiosk, setKiosk] = useState(false);
  const [err,   setErr]   = useState(null);

  const reload = useCallback(() => loadCheckinSettings(facility.id).then(setRules).catch(e => setErr(errText(e))), [facility.id]);
  useEffect(() => { reload(); }, [reload]);

  if (!rules) return <div style={{ textAlign: 'center', padding: 40 }}>{err ? <div className="al al-e">{err}</div> : <Spinner size={20}/>}</div>;
  if (kiosk) return <KioskMode facility={facility} onExit={() => setKiosk(false)}/>;

  const views = [
    { id: 'needs', label: 'Needs a look' },
    { id: 'records', label: 'Records' },
    ...(manager ? [{ id: 'pins', label: 'Kiosk & PINs' }, { id: 'settings', label: 'Rules' }] : []),
  ];
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {views.map(v => <button key={v.id} className="chip" onClick={() => setView(v.id)}
          style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: view === v.id ? 'var(--accent)' : undefined, color: view === v.id ? '#fff' : undefined }}>{t(v.label)}</button>)}
        <span style={{ flex: 1 }}/>
        {rules.kiosk_on && <KioskButton facility={facility} onOpen={() => setKiosk(true)}/>}
      </div>
      {view === 'needs'    && <NeedsView facility={facility} rules={rules} manager={manager}/>}
      {view === 'records'  && <RecordsView facility={facility} rules={rules} manager={manager}/>}
      {view === 'pins'     && <PinsView facility={facility}/>}
      {view === 'settings' && <RulesView facility={facility} rules={rules} onSaved={reload}/>}
    </div>
  );
}

function KioskButton({ facility, onOpen }) {
  const [hasExit, setHasExit] = useState(null);
  useEffect(() => { supabase.rpc('daycare_kiosk_has_exit', { p_facility: facility.id }).then(({ data }) => setHasExit(!!data)); }, [facility.id]);
  if (hasExit === null) return null;
  if (!hasExit) return <span style={{ fontSize: 12, color: 'var(--warn-text)' }}>{t('Set a kiosk exit code under Rules to open the kiosk.')}</span>;
  return <button className="bp" style={{ fontSize: 13, padding: '8px 14px' }} onClick={onOpen}>📱 {t('Open kiosk on this device')}</button>;
}

function useAttendance(facilityId, from, to) {
  const [data, setData] = useState(null);
  const [err,  setErr]  = useState(null);
  const load = useCallback(() => {
    setErr(null);
    return loadAttendance(facilityId, from, to).then(setData).catch(e => setErr(errText(e)));
  }, [facilityId, from, to]);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}

function NeedsView({ facility, rules, manager }) {
  const [from] = useState(addDaysIso(todayIso(), -13));
  const { data, err, load } = useAttendance(facility.id, from, todayIso());
  const [fix,  setFix]  = useState(null);     // { row } or { childId }
  const [busy, setBusy] = useState({});
  const [note, setNote] = useState(null);

  if (err) return <div className="al al-e">{err}</div>;
  if (!data) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={20}/></div>;
  const issues = auditIssues(data, rules).filter(i => i.kind !== 'edited');
  const pending = data.corrections.filter(c => c.status === 'pending');
  const kidName = id => { const k = data.kids.find(x => x.id === id); return k ? (k.preferred_name || k.name) : t('Child'); };

  async function decide(c, ok) {
    setBusy(b => ({ ...b, [c.id]: true })); setNote(null);
    const { error } = await supabase.rpc('daycare_decide_correction', { p_id: c.id, p_approve: ok, p_note: null });
    setBusy(b => ({ ...b, [c.id]: false }));
    if (error) setNote({ t: 'e', m: errText(error) }); else { setNote({ t: 's', m: ok ? t('Approved and applied.') : t('Declined.') }); load(); }
  }

  return (
    <div>
      {note && <div className={`al al-${note.t}`}>{note.m}</div>}
      {pending.length > 0 && (
        <div className="card" style={{ padding: '14px 16px', marginBottom: 14 }}>
          <SectionLabel>{t('Corrections waiting for approval')}</SectionLabel>
          {pending.map(c => (
            <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ flex: 1, minWidth: 200, fontSize: 13 }}>
                <strong>{kidName(c.child_id)}</strong>: {correctionText(c)}
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>"{c.reason}" · {c.requested_by_name} · {fmtWhen(c.requested_at)}</div>
              </div>
              {manager ? <>
                <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy[c.id]} onClick={() => decide(c, true)}>{t('Approve')}</button>
                <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy[c.id]} onClick={() => decide(c, false)}>{t('Decline')}</button>
              </> : <span className="chip" style={{ fontSize: 11 }}>{t('Waiting')}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="card" style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <SectionLabel>{t('Last two weeks')}</SectionLabel><span style={{ flex: 1 }}/>
          <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setFix({})}>{t('+ Add a missed check-in/out')}</button>
        </div>
        {!issues.length && <div style={{ fontSize: 13, color: 'var(--ok-text)', padding: '8px 0' }}>✓ {t('Nothing to fix: every child was checked out, no late or unlisted pickups.')}</div>}
        {issues.map((i, n) => (
          <div key={n} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 16 }}>{{ open: '🔴', out_no_in: '🟠', double_in: '🟠', other_pickup: '⚠️', late: '🕔' }[i.kind]}</span>
            <div style={{ flex: 1, minWidth: 200, fontSize: 13 }}><strong>{i.kid}</strong> · {fmtDay(i.day)}<div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{i.text}</div></div>
            {['open', 'out_no_in', 'double_in'].includes(i.kind) && (
              <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }}
                onClick={() => setFix(i.never ? { childId: i.childId, status: 'out', time: suggestOut(i.day, rules.closes_at, i.row.checked_at) } : { row: i.row })}>{i.never ? t('Add check-out') : t('Fix')}</button>
            )}
          </div>
        ))}
      </div>
      <CorrectionModal open={!!fix} facilityId={facility.id} kids={data.kids} row={fix?.row || null} childId={fix?.childId || null} startStatus={fix?.status || null} startTime={fix?.time || null}
        manager={manager} needsOk={rules.corrections_need_ok} onClose={() => setFix(null)}
        onDone={r => { setFix(null); setNote({ t: 's', m: r === 'pending' ? t('Sent to the director for approval.') : t('Saved. The original stays on record.') }); load(); }}/>
    </div>
  );
}

// Suggested check-out time: closing, or a few minutes after a check-in that came later
function suggestOut(day, closes, inAt) {
  const close = new Date(`${day}T${closes}:00`);
  const t = new Date(Math.max(close.getTime(), new Date(inAt).getTime() + 5 * 60000));
  const p = n => String(n).padStart(2, '0');
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}T${p(t.getHours())}:${p(t.getMinutes())}`;
}

function correctionText(c) {
  const when = c.new_time ? fmtWhen(c.new_time) : '';
  const was = c.before_row?.checked_at ? fmtWhen(c.before_row.checked_at) : '';
  if (c.kind === 'add') return c.new_status === 'in' ? t('add check-in at {time}', { time: when }) : t('add check-out at {time}', { time: when });
  if (c.kind === 'remove') return c.before_row?.status === 'in' ? t('remove the check-in at {time}', { time: was }) : t('remove the check-out at {time}', { time: was });
  return c.before_row?.status === 'in' ? t('change check-in from {was} to {time}', { was, time: when }) : t('change check-out from {was} to {time}', { was, time: when });
}

function RecordsView({ facility, rules, manager }) {
  const [from, setFrom] = useState(addDaysIso(todayIso(), -6));
  const [to,   setTo]   = useState(todayIso());
  const { data, err, load } = useAttendance(facility.id, from, to);
  const [fix,  setFix]  = useState(null);
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState(null);
  const [hist, setHist] = useState(false);

  if (err) return <div className="al al-e">{err}</div>;
  const days = {};
  for (const r of data?.rows || []) (days[dayOf(r.checked_at)] ||= []).push(r);
  const kidName = id => { const k = (data?.kids || []).find(x => x.id === id); return k ? (k.preferred_name || k.name) : t('Child'); };

  return (
    <div>
      {note && <div className="al al-s">{note}</div>}
      <div className="card" style={{ padding: '12px 16px', marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <div><label className="fl">{t('From')}</label><input className="fi" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} style={{ marginBottom: 0 }}/></div>
        <div><label className="fl">{t('To')}</label><input className="fi" type="date" value={to} min={from} max={todayIso()} onChange={e => setTo(e.target.value)} style={{ marginBottom: 0 }}/></div>
        <span style={{ flex: 1 }}/>
        <button className="bg" style={{ fontSize: 12, padding: '8px 12px' }} disabled={!data} onClick={() => downloadText(`attendance-${from}-to-${to}.csv`, attendanceCsv(data))}>⬇ CSV</button>
        <button className="bg" style={{ fontSize: 12, padding: '8px 12px' }} disabled={!data} onClick={() => downloadText(`attendance-${from}-to-${to}.json`, JSON.stringify({ facility: facility.name, from, to, records: data.rows.map(r => ({ ...r, child: kidName(r.child_id) })), corrections: data.corrections }, null, 2), 'application/json')}>⬇ JSON</button>
        <button className="bg" style={{ fontSize: 12, padding: '8px 12px' }} onClick={() => setHist(h => !h)}>{hist ? t('Hide change history') : t('Show change history')}</button>
      </div>

      {hist && data && (
        <div className="card" style={{ padding: '14px 16px', marginBottom: 14 }}>
          <SectionLabel>{t('Change history')}</SectionLabel>
          {!data.corrections.length && <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('No corrections yet.')}</div>}
          {data.corrections.map(c => (
            <div key={c.id} style={{ fontSize: 12, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <strong>{kidName(c.child_id)}</strong>: {correctionText(c)} · <em>"{c.reason}"</em>
              <div style={{ color: 'var(--text-faint)' }}>{t('Asked by {name} {when}', { name: c.requested_by_name, when: fmtWhen(c.requested_at) })}
                {c.status === 'applied' && ' · ' + (c.decided_by_name ? t('applied by {name}', { name: c.decided_by_name }) : t('applied'))}{c.status === 'denied' && ' · ' + t('declined by {name}', { name: c.decided_by_name })}{c.status === 'pending' && ' · ' + t('waiting')}</div>
            </div>
          ))}
        </div>
      )}

      {!data ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={20}/></div>
        : !Object.keys(days).length ? <div className="es"><div className="ic">🕒</div><h3>{t('No check-ins')}</h3><p>{t('Nothing recorded between these dates.')}</p></div>
        : Object.keys(days).sort().reverse().map(day => (
          <div key={day} className="card" style={{ padding: '12px 16px', marginBottom: 12 }}>
            <SectionLabel>{fmtDay(day)} · {t('{n} check-ins', { n: days[day].filter(r => r.status === 'in').length })}</SectionLabel>
            {days[day].map(r => (
              <div key={r.id}>
                <button onClick={() => setOpen(open === r.id ? null : r.id)} style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', background: 'none', border: 'none', padding: '6px 0', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', fontSize: 13 }}>
                  <span style={{ width: 62, color: 'var(--text-faint)' }}>{fmtTime(r.checked_at)}</span>
                  <span style={{ fontWeight: 700, color: r.status === 'in' ? 'var(--ok-text)' : 'var(--err-text)', width: 30 }}>{r.status === 'in' ? t('IN') : t('OUT')}</span>
                  <span style={{ flex: 1 }}><strong>{kidName(r.child_id)}</strong>
                    <span style={{ color: 'var(--text-faint)' }}> · {r.status === 'out' && r.pickup_name ? t('picked up by {name}', { name: r.pickup_name }) : r.checked_by_name}</span>
                    {r.status === 'out' && r.pickup_kind === 'other' && <span style={{ color: 'var(--err-text)', fontWeight: 700 }}> · {t('not on list')}</span>}
                    {r.edited && <span style={{ color: 'var(--warn-text)' }}> · {t('changed')}</span>}
                  </span>
                  <span className="chip" style={{ fontSize: 10, padding: '2px 7px' }}>{t(METHOD_LABEL[r.method] || 'Staff')}</span>
                </button>
                {open === r.id && (
                  <div style={{ fontSize: 12, color: 'var(--text-dim)', padding: '4px 0 10px 72px', display: 'grid', gap: 4 }}>
                    <div>{t('Recorded by {name}', { name: r.checked_by_name || t('staff') })} · {t(METHOD_LABEL[r.method] || 'Staff')}{r.device ? ` · ${r.device}` : ''}{r.distance_m != null ? ' · ' + t('{n} m from the door', { n: Math.round(r.distance_m) }) : ''}</div>
                    {r.pickup_name && <div>{r.status === 'out' ? t('Picked up by {name}', { name: r.pickup_name }) : t('Dropped off by {name}', { name: r.pickup_name })}{r.pickup_kind ? ` (${t(PICKUP_LABEL[r.pickup_kind])})` : ''}{r.id_checked ? ' · ' + t('ID checked') : ''}</div>}
                    {r.signature && <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{t('Signed:')} <SignatureView path={r.signature}/></div>}
                    {r.edited && <div style={{ color: 'var(--warn-text)' }}>{t('Changed by {name}: {note}', { name: r.edited_by_name, note: r.edit_note })}</div>}
                    <div><button className="bg" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setFix({ row: r })}>{t('Fix this record')}</button></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}
      <CorrectionModal open={!!fix} facilityId={facility.id} kids={data?.kids || []} row={fix?.row || null}
        manager={manager} needsOk={rules.corrections_need_ok} onClose={() => setFix(null)}
        onDone={r => { setFix(null); setNote(r === 'pending' ? t('Sent to the director for approval.') : t('Saved. The original stays in the change history.')); load(); }}/>
    </div>
  );
}

function PinsView({ facility }) {
  const [fams, setFams] = useState(null);
  const [edit, setEdit] = useState(null);   // { family, person }
  const [pin,  setPin]  = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const load = useCallback(async () => {
    const { data: ff } = await supabase.from('facility_families').select('family_id, families(name)').eq('facility_id', facility.id).eq('status', 'active');
    const list = await Promise.all((ff || []).map(async f => {
      const { data } = await supabase.rpc('daycare_pickup_people', { p_facility: facility.id, p_family: f.family_id });
      return { id: f.family_id, name: f.families?.name || t('Family'), people: data || [] };
    }));
    setFams(list.sort((a, b) => a.name.localeCompare(b.name)));
  }, [facility.id]);
  useEffect(() => { load(); }, [load]);

  async function save(clear = false) {
    setBusy(true); setNote(null);
    const p = edit.person;
    const { error } = await supabase.rpc('daycare_set_kiosk_pin', {
      p_facility: facility.id, p_family: edit.family.id, p_member: p.kind === 'member' ? p.ref : null, p_contact: p.kind === 'contact' ? p.ref : null, p_pin: clear ? null : pin,
    });
    setBusy(false);
    if (error) { setNote({ t: 'e', m: errText(error) }); return; }
    setNote({ t: 's', m: clear ? t("Removed {name}'s PIN.", { name: p.name }) : t("Saved {name}'s PIN. Tell them in person; nobody can look it up later.", { name: p.name }) });
    setEdit(null); setPin(''); load();
  }

  if (!fams) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={20}/></div>;
  return (
    <div>
      <div className="al al-i" style={{ fontSize: 12 }}>{t('Parents and approved pickup people type their PIN on the kiosk. Parents can also set their own in the app. PINs are stored scrambled, so nobody (including you) can read them back.')}</div>
      {note && <div className={`al al-${note.t}`}>{note.m}</div>}
      {fams.map(f => (
        <div key={f.id} className="card" style={{ padding: '12px 16px', marginBottom: 10 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{f.name}</div>
          {!f.people.length && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('No parents or approved pickups listed yet.')}</div>}
          {f.people.map(p => (
            <div key={`${p.kind}:${p.ref}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', fontSize: 13, flexWrap: 'wrap' }}>
              <span style={{ flex: 1 }}>{p.name} <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{p.relation}</span></span>
              <span style={{ fontSize: 12, color: p.has_pin ? 'var(--ok-text)' : 'var(--text-faint)' }}>{p.has_pin ? '✓ ' + t('PIN set') : t('No PIN')}</span>
              {edit?.person === p ? (
                <>
                  <input className="fi" inputMode="numeric" maxLength={6} placeholder={t('4–6 digits')} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} style={{ width: 110, marginBottom: 0 }}/>
                  <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy || pin.length < 4} onClick={() => save()}>{t('Save')}</button>
                  {p.has_pin && <button className="bd" style={{ fontSize: 12, padding: '6px 12px' }} disabled={busy} onClick={() => save(true)}>{t('Remove')}</button>}
                  <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => { setEdit(null); setPin(''); }}>{t('Cancel')}</button>
                </>
              ) : p.kind === 'invited' ? <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('PIN after they sign up')}</span>
                : <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => { setEdit({ family: f, person: p }); setPin(''); }}>{p.has_pin ? t('Change') : t('Set PIN')}</button>}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function RulesView({ facility, rules, onSaved }) {
  const [s, setS] = useState(rules);
  const [code, setCode] = useState('');
  const [hasExit, setHasExit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const [geo,  setGeo]  = useState(null);
  useEffect(() => {
    supabase.rpc('daycare_kiosk_has_exit', { p_facility: facility.id }).then(({ data }) => setHasExit(!!data));
    supabase.from('daycare_timeclock_settings').select('lat, radius_m').eq('facility_id', facility.id).maybeSingle().then(({ data }) => setGeo(data || {}));
  }, [facility.id]);
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true); setNote(null);
    try {
      await saveCheckinSettings({ facility_id: facility.id, opens_at: s.opens_at, closes_at: s.closes_at, require_signature: s.require_signature,
        require_pickup: s.require_pickup, kiosk_on: s.kiosk_on, parent_checkin: s.parent_checkin, corrections_need_ok: s.corrections_need_ok });
      if (code) {
        const { error } = await supabase.rpc('daycare_set_kiosk_exit', { p_facility: facility.id, p_code: code });
        if (error) throw error;
        setHasExit(true); setCode('');
      }
      setNote({ t: 's', m: t('Saved.') }); onSaved();
    } catch (e) { setNote({ t: 'e', m: errText(e) }); }
    setBusy(false);
  }

  const Toggle = ({ k, title, desc }) => (
    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
      <input type="checkbox" checked={!!s[k]} onChange={e => set(k, e.target.checked)} style={{ marginTop: 3 }}/>
      <span><span style={{ fontWeight: 700, fontSize: 13 }}>{t(title)}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)' }}>{t(desc)}</span></span>
    </label>
  );
  return (
    <div className="card" style={{ padding: '16px 18px' }}>
      {note && <div className={`al al-${note.t}`}>{note.m}</div>}
      <SectionLabel>{t('Hours')}</SectionLabel>
      <div style={{ display: 'flex', gap: 10, marginBottom: 6 }}>
        <div><label className="fl">{t('Opens')}</label><input className="fi" type="time" value={s.opens_at} onChange={e => set('opens_at', e.target.value)}/></div>
        <div><label className="fl">{t('Closes')}</label><input className="fi" type="time" value={s.closes_at} onChange={e => set('closes_at', e.target.value)}/></div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>{t('Used to flag late pickups and children never checked out.')}</div>
      <SectionLabel>{t('Check-in rules')}</SectionLabel>
      <Toggle k="require_pickup" title="Ask who's picking up" desc="At check-out, staff choose the person from the family's list (or type someone else's name and confirm their ID)."/>
      <Toggle k="require_signature" title="Signature at drop-off and pickup" desc="The adult signs on the screen: on the staff device, the kiosk or their phone."/>
      <Toggle k="corrections_need_ok" title="Teachers' corrections need approval" desc="When a teacher fixes a time or adds a missed check-out, the director or office approves it first. Yours apply right away. Every change keeps the original and the reason."/>
      <Toggle k="kiosk_on" title="Kiosk by the door" desc="A tablet signed in as staff where parents type a PIN to check in or out, all siblings at once."/>
      {s.kiosk_on && (
        <div style={{ padding: '8px 0 10px 26px' }}>
          <label className="fl">{t('Kiosk exit code')} {hasExit && <span style={{ color: 'var(--ok-text)' }}>{t('(set; type a new one to change it)')}</span>}</label>
          <input className="fi" type="password" autoComplete="new-password" inputMode="numeric" maxLength={8} placeholder={t('4–8 digits, for staff only')} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 220 }}/>
        </div>
      )}
      <Toggle k="parent_checkin" title="Parents check in from their phone" desc="Only when they're at the daycare: the app checks their location against your time clock spot."/>
      {s.parent_checkin && geo && !geo.lat && <div className="al al-w" style={{ fontSize: 12 }}>{t("Set your daycare's spot under Clock → Settings first; phone check-in uses it to make sure parents are at the door.")}</div>}
      <button className="bp" style={{ marginTop: 14 }} disabled={busy || (s.kiosk_on && !hasExit && code.length < 4)} onClick={save}>{busy ? <Spinner size={12}/> : t('Save rules')}</button>
      {s.kiosk_on && !hasExit && code.length < 4 && <div style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 6 }}>{t('Add an exit code to turn the kiosk on.')}</div>}
    </div>
  );
}
