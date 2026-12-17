// Compliance center: staff files (Missouri defaults), training hours, building and license
// items, and an inspection binder. Director/office see everything; other staff see their own file.
// Requirement names, help text and the status details come from the daycare's settings and the
// database, so they show as stored; the inspection binder printout stays English.
import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { Confirm } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { errText, roleLabel } from './api';
import { localDate } from './enrollment';
import { esc, printWindow } from './learning';
import {
  ORIENTATION_TOPICS, DUE_RULES, STATUS, isIssue, tally, loadStatus, seedCompliance, uploadFile, openFile,
  FILE_ACCEPT, fmtDay, staffName,
} from './compliance';
import { useT, tc, dateLocale } from '../../lib/i18n';

// Dates on screen follow the language (fmtDay stays for the English printout)
const fmtD = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

function Chip({ s }) {
  const t = useT();
  const m = STATUS[s] || STATUS.ok;
  return <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
    color: m.color, background: `${m.color}1a`, border: `1px solid ${m.color}40` }}>{tc('comp', m.label)}</span>;
}
const small = { fontSize: 11, padding: '4px 9px' };

export default function ComplianceTab({ facility, facilityId, me, manager, onGoTo }) {
  const t = useT();
  const [d,      setD]      = useState(null);
  const [view,   setView]   = useState('overview');
  const [openId, setOpenId] = useState(null);        // staff card expanded
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    const q = tbl => supabase.from(tbl).select('*').eq('facility_id', facilityId);
    const [{ data: types }, settingsRes, { data: staff }, { data: records }, { data: training }] = await Promise.all([
      q('staff_req_types').order('sort').order('created_at'),
      supabase.from('facility_compliance_settings').select('*').eq('facility_id', facilityId).maybeSingle(),
      supabase.from('facility_staff').select('id, name, email, role, status, hire_date, created_at, user_id').eq('facility_id', facilityId)
        .in('status', ['active', 'invited']).order('name'),
      q('staff_records').order('completed_on', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }),
      q('staff_training').order('taken_on', { ascending: false }),
    ]);
    if (manager && !(types || []).length) {
      const { error } = await seedCompliance(facilityId);
      if (error) { setNotice({ t: 'e', m: errText(error) }); }
      else {
        setNotice({ t: 'i', m: 'seeded' });
        return load();
      }
    }
    const [status, items, logs] = await Promise.all([
      loadStatus(facilityId),
      manager ? q('facility_compliance_items').order('sort').order('created_at').then(r => r.data || []) : [],
      manager ? q('facility_compliance_logs').order('done_on', { ascending: false }).then(r => r.data || []) : [],
    ]);
    setD({ types: types || [], settings: settingsRes.data || null, staff: staff || [], records: records || [],
           training: training || [], status, items, logs });
  }, [facilityId, manager]);
  useEffect(() => { load(); }, [load]);

  if (!d) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const mine = d.staff.find(s => s.id === me?.id);
  if (!manager) return (
    <div style={{ maxWidth: 760 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 6 }}>{t('My compliance file')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{t('What licensing needs on file for you. Add your certificates and training; your director or office checks them.')}</div>
      {mine ? <StaffFile staff={mine} d={d} facilityId={facilityId} manager={false} isSelf onChanged={load} open/> :
        <div className="al al-i">{t("Your staff record isn't active yet.")}</div>}
    </div>
  );

  const tl = tally(d.status);
  const views = [
    { id: 'overview', label: tl.issues ? t('Overview ({n})', { n: tl.issues }) : t('Overview') },
    { id: 'staff', label: t('Staff') }, { id: 'building', label: t('Building') }, { id: 'settings', label: t('Settings') },
  ];
  const goStaff = id => { setOpenId(id); setView('staff'); };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Compliance')}</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {views.map(v => (
            <button key={v.id} className="chip" onClick={() => setView(v.id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: view === v.id ? 'var(--accent)' : undefined, color: view === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
          <button className="chip" style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700 }} onClick={() => printBinder(facility, d)}>🖨️ {t('Inspection binder')}</button>
        </div>
      </div>
      {notice && <div className={`al al-${notice.t}`}>{notice.m === 'seeded'
        ? t("We set up Missouri's staff requirements and yearly building items. Add your license anniversary and capacity under Settings, then each person's hire date.")
        : notice.m}</div>}
      {view === 'overview' && <Overview d={d} tl={tl} onStaff={goStaff} onBuilding={() => setView('building')} onSettings={() => setView('settings')} onRecords={() => onGoTo?.('records')}/>}
      {view === 'staff' && (
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>{t("Set each person's hire date first: most due dates count from it.")}</div>
          {d.staff.map(s => <StaffFile key={s.id} staff={s} d={d} facilityId={facilityId} manager isSelf={s.id === me?.id}
            open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} onChanged={load}/>)}
        </div>
      )}
      {view === 'building' && <Building d={d} facilityId={facilityId} onChanged={load} onSettings={() => setView('settings')}/>}
      {view === 'settings' && <Settings d={d} facilityId={facilityId} onChanged={load}/>}
    </div>
  );
}

// ── Overview ──────────────────────────────────────────────────────────────────
function Overview({ d, tl, onStaff, onBuilding, onSettings, onRecords }) {
  const t = useT();
  const groups = [
    [t('Needs attention'), r => isIssue(r.status)],
    [t('Coming up (next 60 days)'), r => r.status === 'due'],
    [t('To verify'), r => r.status === 'verify'],
    [t('Finish setting up'), r => r.status === 'setup'],
  ];
  const go = r => r.scope === 'staff' ? onStaff(r.subject_id) : r.scope === 'child' ? onRecords() : r.status === 'setup' ? onSettings() : onBuilding();
  const nothing = !tl.issues && !tl.due && !tl.verify && !tl.setup;
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
        {[[t('Need attention'), tl.issues, STATUS.overdue.color], [t('Due in 60 days'), tl.due, STATUS.due.color], [t('To verify'), tl.verify, STATUS.verify.color], [tc('comp', 'Set up'), tl.setup, STATUS.setup.color]].map(([l, n, c]) => (
          <div key={l} className="card" style={{ padding: '12px 14px' }}>
            <div style={{ fontSize: 26, fontWeight: 800, color: n ? c : 'var(--text-faint)', lineHeight: 1 }}>{n}</div>
            <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>{l}</div>
          </div>
        ))}
      </div>
      {nothing && <div className="es"><div className="ic">✅</div><h3>{t('All caught up')}</h3><p>{t('Nothing is overdue or due in the next 60 days.')}</p></div>}
      {groups.map(([label, fn]) => {
        const rows = d.status.filter(fn).sort((a, b) => (STATUS[a.status].rank - STATUS[b.status].rank) || String(a.due_on || '9').localeCompare(String(b.due_on || '9')));
        if (!rows.length) return null;
        return (
          <div key={label} className="card" style={{ padding: '12px 16px 6px', marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{label} <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>{rows.length}</span></div>
            {rows.map((r, i) => (
              <button key={i} onClick={() => go(r)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', background: 'none', border: 'none',
                borderTop: '1px solid var(--border)', padding: '9px 0', cursor: 'pointer', color: 'inherit', font: 'inherit' }}>
                <Chip s={r.status}/>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{r.subject_name} · {r.item_name}</div>
                  {r.detail && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{r.detail}</div>}
                </div>
                {r.due_on && <div style={{ fontSize: 11, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>{fmtD(r.due_on)}</div>}
                <span style={{ color: 'var(--text-faint)' }}>›</span>
              </button>
            ))}
          </div>
        );
      })}
      <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.5 }}>
        {t("Children's rows come from Records (required documents, due 30 days after a child starts). Defaults follow Missouri's licensing rules; change them under Settings.")}
      </div>
    </div>
  );
}

// ── One staff member's file ───────────────────────────────────────────────────
function StaffFile({ staff, d, facilityId, manager, isSelf, open, onToggle, onChanged }) {
  const t = useT();
  const [err,  setErr]  = useState('');
  const [hire, setHire] = useState(staff.hire_date || '');
  const rows = d.status.filter(r => r.scope === 'staff' && r.subject_id === staff.id);
  const statusOf = key => rows.find(r => r.item_key === key);
  const types = d.types.filter(x => x.active && (!x.only_if_infants || d.settings?.infants !== false));
  const tt = tally(rows);

  async function saveHire(v) {
    setHire(v); setErr('');
    const { error } = await supabase.from('facility_staff').update({ hire_date: v || null }).eq('id', staff.id);
    if (error) { setErr(errText(error)); return; }
    onChanged();
  }

  return (
    <div className="card" style={{ padding: '12px 16px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: onToggle ? 'pointer' : 'default' }} onClick={onToggle}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{staffName(staff)}{isSelf && <span style={{ fontSize: 11, color: 'var(--accent)', marginLeft: 6 }}>{t('you')}</span>}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t(roleLabel(staff.role))}{staff.status === 'invited' ? ` · ${t('invited')}` : ''} · {staff.hire_date ? t('hired {date}', { date: fmtD(staff.hire_date) }) : t('hire date not set')}</div>
        </div>
        {tt.issues > 0 && <Chip s="overdue"/>}{tt.issues > 0 && <span style={{ fontSize: 12, fontWeight: 700 }}>{tt.issues}</span>}
        {!tt.issues && tt.due > 0 && <Chip s="due"/>}
        {!tt.issues && !tt.due && tt.verify > 0 && <Chip s="verify"/>}
        {!tt.issues && !tt.due && !tt.verify && <Chip s="ok"/>}
        {onToggle && <span style={{ color: 'var(--text-faint)' }}>{open ? '▾' : '▸'}</span>}
      </div>
      {open && (
        <div style={{ marginTop: 10 }}>
          {err && <div className="al al-e">{err}</div>}
          {manager && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, marginBottom: 8 }} onClick={e => e.stopPropagation()}>
              {t('Hire date')} <input className="fi" type="date" value={hire} onChange={e => saveHire(e.target.value)} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/>
            </label>
          )}
          {types.map(ty => (
            <Requirement key={ty.id} type={ty} staff={staff} st={statusOf(ty.key || ty.id)} facilityId={facilityId} manager={manager} isSelf={isSelf}
              records={d.records.filter(r => r.staff_id === staff.id && r.type_id === ty.id)} onChanged={onChanged}/>
          ))}
          <Training staff={staff} st={statusOf('training_hours')} facilityId={facilityId} manager={manager} isSelf={isSelf}
            entries={d.training.filter(x => x.staff_id === staff.id)} onChanged={onChanged}/>
        </div>
      )}
    </div>
  );
}

function FilePick({ onPick, label }) {
  const t = useT();
  const ref = useRef();
  return <>
    <input ref={ref} type="file" accept={FILE_ACCEPT} style={{ display: 'none' }} onChange={e => { onPick(e.target.files?.[0] || null); e.target.value = ''; }}/>
    <button type="button" className="bg" style={small} onClick={() => ref.current?.click()}>{label || `📎 ${t('Attach file')}`}</button>
  </>;
}

function Requirement({ type, staff, st, records, facilityId, manager, isSelf, onChanged }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [busy,   setBusy]   = useState(false);
  const [err,    setErr]    = useState('');
  const [f,      setF]      = useState({ completed_on: localDate(), expires_on: '', notes: '', file: null });
  const [del,    setDel]    = useState(null);
  const latest = records[0] || null;
  const canEdit = manager || isSelf;
  const showExpiry = type.renew_months || type.due_rule === 'none';

  async function add(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    let file = {};
    if (f.file) {
      const up = await uploadFile(facilityId, staff.id, f.file);
      if (up.error) { setBusy(false); setErr(errText(up.error)); return; }
      file = { file_path: up.path, file_name: up.name };
    }
    const { error } = await supabase.from('staff_records').insert({
      staff_id: staff.id, type_id: type.id, facility_id: facilityId, completed_on: f.completed_on || null,
      expires_on: f.expires_on || null, notes: f.notes.trim() || null, ...file, verified_at: manager ? new Date().toISOString() : null,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setAdding(false); setF({ completed_on: localDate(), expires_on: '', notes: '', file: null }); onChanged();
  }
  async function patch(id, values) {
    setErr(''); setBusy(true);
    const { error } = await supabase.from('staff_records').update(values).eq('id', id);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onChanged();
  }
  async function remove() {
    const r = del; setDel(null);
    const { error } = await supabase.from('staff_records').delete().eq('id', r.id);
    if (error) { setErr(errText(error)); return; }
    onChanged();
  }

  // Orientation: tick the topics, the staff member signs, a manager signs off
  if (type.kind === 'checklist') {
    const rec = latest;
    const ticked = new Set(rec?.checklist || []);
    const all = ORIENTATION_TOPICS.every(([k]) => ticked.has(k));
    const locked = !!rec?.verified_at && !manager;
    async function toggle(k) {
      const next = ticked.has(k) ? [...ticked].filter(x => x !== k) : [...ticked, k];
      if (rec) await patch(rec.id, { checklist: next });
      else {
        setBusy(true);
        const { error } = await supabase.from('staff_records').insert({ staff_id: staff.id, type_id: type.id, facility_id: facilityId, checklist: next });
        setBusy(false);
        if (error) { setErr(errText(error)); return; }
        onChanged();
      }
    }
    return (
      <div style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
        <ReqHead type={type} st={st}/>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '4px 12px', margin: '6px 0' }}>
          {ORIENTATION_TOPICS.map(([k, label]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
              <input type="checkbox" checked={ticked.has(k)} disabled={!canEdit || busy || locked || !!rec?.staff_signed_at} onChange={() => toggle(k)}/> {t(label)}
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11, color: 'var(--text-faint)' }}>
          {rec?.staff_signed_at ? <span>✍️ {t('Signed by {name} {date}', { name: rec.staff_signed_name, date: fmtD(rec.staff_signed_at.slice(0, 10)) })}</span>
            : isSelf ? <button className="bp" style={small} disabled={!all || busy} onClick={() => patch(rec.id, { staff_signed_at: new Date().toISOString() })}>
                {all ? t('Sign: I completed this orientation') : t('Tick every topic to sign')}</button>
            : <span>{t('Waiting for {name} to sign', { name: staffName(staff) })}</span>}
          {rec?.verified_at ? <span>· ✅ {t('Signed off by {name}', { name: rec.verified_by_name })}</span>
            : manager && rec?.staff_signed_at ? <button className="bp" style={small} disabled={busy} onClick={() => patch(rec.id, { verified_at: new Date().toISOString() })}>{t('Sign off')}</button> : null}
        </div>
        {err && <div className="al al-e" style={{ marginTop: 6 }}>{err}</div>}
      </div>
    );
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
      <ReqHead type={type} st={st}/>
      {latest && (
        <div style={{ fontSize: 12, color: 'var(--text-dim)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <span>{latest.completed_on ? t('Done {date}', { date: fmtD(latest.completed_on) }) : t('No date')}{latest.expires_on ? ` · ${t('expires {date}', { date: fmtD(latest.expires_on) })}` : ''}</span>
          {latest.notes && <span style={{ color: 'var(--text-faint)' }}>“{latest.notes}”</span>}
          {latest.file_path && <button className="bg" style={small} onClick={() => openFile(latest.file_path).then(ok => ok || setErr(t('Could not open the file.')))}>📄 {latest.file_name || t('File')}</button>}
          {latest.verified_at ? <span style={{ color: 'var(--ok-text)' }}>✅ {latest.verified_by_name}</span>
            : manager ? <button className="bp" style={small} disabled={busy} onClick={() => patch(latest.id, { verified_at: new Date().toISOString() })}>{t('Verify')}</button>
            : <span style={{ color: 'var(--text-faint)' }}>{t('waiting to be verified')}</span>}
          {(manager || (isSelf && !latest.verified_at)) && <button className="bg" style={small} onClick={() => setDel(latest)} aria-label={t('Remove')}>✕</button>}
        </div>
      )}
      {canEdit && !adding && <button className="bg" style={{ ...small, marginTop: 6 }} onClick={() => setAdding(true)}>{latest ? `+ ${t('Add a newer record')}` : `+ ${t('Add record')}`}</button>}
      {adding && (
        <form onSubmit={add} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 11 }}>{t('Done')} <input className="fi" type="date" value={f.completed_on} onChange={e => setF(x => ({ ...x, completed_on: e.target.value }))} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/></label>
          {showExpiry && <label style={{ fontSize: 11 }}>{t('Expires')} <input className="fi" type="date" value={f.expires_on} onChange={e => setF(x => ({ ...x, expires_on: e.target.value }))} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/></label>}
          <input className="fi" value={f.notes} maxLength={500} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder={t('Note (optional)')} style={{ flex: 1, minWidth: 140, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }} title={t("Counts toward the Emergency tab's training requirement")}>
            <input type="checkbox" checked={f.emergency} onChange={e => setF(x => ({ ...x, emergency: e.target.checked }))}/> {t('Emergency preparedness')}
          </label>
          <FilePick onPick={file => setF(x => ({ ...x, file }))} label={f.file ? `📎 ${f.file.name.slice(0, 20)}` : undefined}/>
          <button className="bp" type="submit" disabled={busy} style={small}>{busy ? <Spinner size={10}/> : t('Save')}</button>
          <button className="bg" type="button" onClick={() => setAdding(false)} style={small}>{t('Cancel')}</button>
        </form>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6 }}>{err}</div>}
      <Confirm open={!!del} danger title={t('Remove this record?')} message={t("The record and its file are removed from this staff member's file.")}
        onConfirm={remove} onCancel={() => setDel(null)}/>
    </div>
  );
}

function ReqHead({ type, st }) {
  const t = useT();
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>{type.name}{type.confidential && <span title={t('Private: director, office and this person only')} style={{ fontSize: 11, marginLeft: 6 }}>🔒</span>}</div>
        {st?.detail && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{st.detail}{st.due_on ? ` · ${fmtD(st.due_on)}` : ''}</div>}
        {type.help && <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.45 }}>{type.help}</div>}
      </div>
      {st && <Chip s={st.status}/>}
    </div>
  );
}

function Training({ staff, st, entries, facilityId, manager, isSelf, onChanged }) {
  const t = useT();
  const blank = { taken_on: localDate(), title: '', hours: '', approval_code: '', trainer: '', file: null, emergency: false };
  const [f, setF] = useState(blank);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const year = String(new Date().getFullYear());
  const thisYear = entries.filter(e => e.taken_on.startsWith(year));

  async function add(e) {
    e.preventDefault(); setErr('');
    if (!f.title.trim() || !(Number(f.hours) > 0)) { setErr(t('Add a title and the hours.')); return; }
    setBusy(true);
    let file = {};
    if (f.file) {
      const up = await uploadFile(facilityId, staff.id, f.file);
      if (up.error) { setBusy(false); setErr(errText(up.error)); return; }
      file = { file_path: up.path, file_name: up.name };
    }
    const { error } = await supabase.from('staff_training').insert({
      staff_id: staff.id, facility_id: facilityId, taken_on: f.taken_on, title: f.title.trim(), hours: Number(f.hours),
      approval_code: f.approval_code.trim() || null, trainer: f.trainer.trim() || null, emergency: f.emergency, ...file,
      verified_at: manager ? new Date().toISOString() : null,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setF(blank); setAdding(false); onChanged();
  }
  async function verify(id) {
    const { error } = await supabase.from('staff_training').update({ verified_at: new Date().toISOString() }).eq('id', id);
    if (error) setErr(errText(error)); else onChanged();
  }
  async function remove(id) {
    const { error } = await supabase.from('staff_training').delete().eq('id', id);
    if (error) setErr(errText(error)); else onChanged();
  }

  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{t('Training hours')}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{st?.detail || ''} · {t('12 clock hours a calendar year; later hires 1 per month employed (5 CSR 25-500.102). Log them in the state system too.')}</div>
        </div>
        {st && <Chip s={st.status}/>}
      </div>
      {thisYear.map(e => (
        <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '5px 0', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--text-faint)', minWidth: 90 }}>{fmtD(e.taken_on)}</span>
          <span style={{ flex: 1, minWidth: 140 }}>{e.emergency ? '🚨 ' : ''}{e.title}{e.trainer ? ` · ${e.trainer}` : ''}{e.approval_code ? ` · #${e.approval_code}` : ''}</span>
          <strong>{Number(e.hours)} h</strong>
          {e.file_path && <button className="bg" style={small} onClick={() => openFile(e.file_path)}>📄</button>}
          {e.verified_at ? <span style={{ color: 'var(--ok-text)' }}>✅</span>
            : manager ? <button className="bp" style={small} onClick={() => verify(e.id)}>{t('Verify')}</button> : <span style={{ color: 'var(--text-faint)' }}>{t('to verify')}</span>}
          {(manager || (isSelf && !e.verified_at)) && <button className="bg" style={small} onClick={() => remove(e.id)} aria-label={t('Remove')}>✕</button>}
        </div>
      ))}
      {(manager || isSelf) && !adding && <button className="bg" style={{ ...small, marginTop: 6 }} onClick={() => setAdding(true)}>+ {t('Add training')}</button>}
      {adding && (
        <form onSubmit={add} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <input className="fi" type="date" value={f.taken_on} onChange={e => setF(x => ({ ...x, taken_on: e.target.value }))} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/>
          <input className="fi" value={f.title} maxLength={150} onChange={e => setF(x => ({ ...x, title: e.target.value }))} placeholder={t('Course title')} style={{ flex: 2, minWidth: 160, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <input className="fi" type="number" step="0.5" min="0.5" max="40" value={f.hours} onChange={e => setF(x => ({ ...x, hours: e.target.value }))} placeholder={t('Hours')} style={{ width: 80, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <input className="fi" value={f.trainer} maxLength={100} onChange={e => setF(x => ({ ...x, trainer: e.target.value }))} placeholder={t('Trainer')} style={{ flex: 1, minWidth: 110, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <input className="fi" value={f.approval_code} maxLength={40} onChange={e => setF(x => ({ ...x, approval_code: e.target.value }))} placeholder={t('Approval code')} style={{ width: 120, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <FilePick onPick={file => setF(x => ({ ...x, file }))} label={f.file ? `📎 ${f.file.name.slice(0, 16)}` : `📎 ${t('Certificate')}`}/>
          <button className="bp" type="submit" disabled={busy} style={small}>{busy ? <Spinner size={10}/> : t('Save')}</button>
          <button className="bg" type="button" onClick={() => setAdding(false)} style={small}>{t('Cancel')}</button>
        </form>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// ── Building and license ──────────────────────────────────────────────────────
function Building({ d, facilityId, onChanged, onSettings }) {
  const t = useT();
  const s = d.settings;
  return (
    <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
        <span>{t('License anniversary:')} <strong>{s?.license_anniversary ? fmtD(s.license_anniversary) : t('not set')}</strong></span>
        <span>{t('Licensed capacity:')} <strong>{s?.licensed_capacity || t('not set')}</strong></span>
        <button className="bg" style={small} onClick={onSettings}>{t('Change')}</button>
      </div>
      {d.status.filter(r => r.item_key === 'cpr_coverage').map(r => (
        <div key="cpr" className="card" style={{ padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1 }}><div style={{ fontSize: 13, fontWeight: 700 }}>{r.item_name}</div><div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{r.detail}</div></div>
          <Chip s={r.status}/>
        </div>
      ))}
      {d.items.filter(i => i.active).map(i => (
        <BuildingItem key={i.id} item={i} st={d.status.find(r => r.scope === 'facility' && r.subject_id === i.id)}
          logs={d.logs.filter(l => l.item_id === i.id)} facilityId={facilityId} onChanged={onChanged}/>
      ))}
    </div>
  );
}

function BuildingItem({ item, st, logs, facilityId, onChanged }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ done_on: localDate(), notes: '', file: null });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showAll, setShowAll] = useState(false);
  async function add(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    let file = {};
    if (f.file) {
      const up = await uploadFile(facilityId, 'facility', f.file);
      if (up.error) { setBusy(false); setErr(errText(up.error)); return; }
      file = { file_path: up.path, file_name: up.name };
    }
    const { error } = await supabase.from('facility_compliance_logs').insert({ item_id: item.id, facility_id: facilityId, done_on: f.done_on, notes: f.notes.trim() || null, ...file });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setAdding(false); setF({ done_on: localDate(), notes: '', file: null }); onChanged();
  }
  async function remove(id) {
    const { error } = await supabase.from('facility_compliance_logs').delete().eq('id', id);
    if (error) setErr(errText(error)); else onChanged();
  }
  return (
    <div className="card" style={{ padding: '12px 16px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{item.name}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{st?.detail}{st?.due_on ? ` · ${t('next due {date}', { date: fmtD(st.due_on) })}` : ''}</div>
          {item.help && <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.45 }}>{item.help}</div>}
        </div>
        {st && <Chip s={st.status}/>}
      </div>
      {(showAll ? logs : logs.slice(0, 2)).map(l => (
        <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '5px 0', borderTop: '1px solid var(--border)', marginTop: 6, flexWrap: 'wrap' }}>
          <span style={{ minWidth: 95 }}>{fmtD(l.done_on)}</span>
          <span style={{ flex: 1, color: 'var(--text-faint)' }}>{l.notes || ''}{l.logged_by_name ? ` · ${l.logged_by_name}` : ''}</span>
          {l.file_path && <button className="bg" style={small} onClick={() => openFile(l.file_path)}>📄 {l.file_name || t('File')}</button>}
          <button className="bg" style={small} onClick={() => remove(l.id)} aria-label={t('Remove')}>✕</button>
        </div>
      ))}
      {logs.length > 2 && <button className="bg" style={{ ...small, marginTop: 4 }} onClick={() => setShowAll(v => !v)}>{showAll ? t('Show less') : t('Show all {n}', { n: logs.length })}</button>}
      {!adding && <button className="bg" style={{ ...small, marginTop: 8 }} onClick={() => setAdding(true)}>+ {t('Log it')}</button>}
      {adding && (
        <form onSubmit={add} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <input className="fi" type="date" value={f.done_on} onChange={e => setF(x => ({ ...x, done_on: e.target.value }))} style={{ width: 'auto', marginBottom: 0, padding: '5px 8px' }}/>
          <input className="fi" value={f.notes} maxLength={500} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder={t('Note (inspector, result...)')} style={{ flex: 1, minWidth: 160, marginBottom: 0, padding: '5px 8px', fontSize: 12 }}/>
          <FilePick onPick={file => setF(x => ({ ...x, file }))} label={f.file ? `📎 ${f.file.name.slice(0, 18)}` : `📎 ${t('Report')}`}/>
          <button className="bp" type="submit" disabled={busy} style={small}>{busy ? <Spinner size={10}/> : t('Save')}</button>
          <button className="bg" type="button" onClick={() => setAdding(false)} style={small}>{t('Cancel')}</button>
        </form>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────────
function Settings({ d, facilityId, onChanged }) {
  const t = useT();
  const s0 = d.settings || {};
  const [s, setS] = useState({ license_anniversary: s0.license_anniversary || '', licensed_capacity: s0.licensed_capacity || '',
    infants: s0.infants !== false, training_hours: s0.training_hours ?? 12, weekly_email: s0.weekly_email !== false });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [newReq, setNewReq] = useState('');
  const [newItem, setNewItem] = useState('');

  async function save(e) {
    e.preventDefault(); setMsg(null); setBusy(true);
    const { error } = await supabase.from('facility_compliance_settings').upsert({
      facility_id: facilityId, license_anniversary: s.license_anniversary || null,
      licensed_capacity: s.licensed_capacity ? Number(s.licensed_capacity) : null, infants: s.infants,
      training_hours: Number(s.training_hours) || 0, weekly_email: s.weekly_email, updated_at: new Date().toISOString(),
    }, { onConflict: 'facility_id' });
    setBusy(false);
    if (error) { setMsg({ t: 'e', m: errText(error) }); return; }
    setMsg({ t: 's', m: t('Saved.') }); onChanged();
  }
  async function patchType(id, values) {
    const { error } = await supabase.from('staff_req_types').update(values).eq('id', id);
    if (error) setMsg({ t: 'e', m: errText(error) }); else onChanged();
  }
  async function addType(e) {
    e.preventDefault(); if (!newReq.trim()) return;
    const { error } = await supabase.from('staff_req_types').insert({ facility_id: facilityId, name: newReq.trim(), due_rule: 'before_start', sort: d.types.length + 1 });
    if (error) { setMsg({ t: 'e', m: errText(error) }); return; }
    setNewReq(''); onChanged();
  }
  async function patchItem(id, values) {
    const { error } = await supabase.from('facility_compliance_items').update(values).eq('id', id);
    if (error) setMsg({ t: 'e', m: errText(error) }); else onChanged();
  }
  async function addItem(e) {
    e.preventDefault(); if (!newItem.trim()) return;
    const { error } = await supabase.from('facility_compliance_items').insert({ facility_id: facilityId, name: newItem.trim(), renew_months: 12, sort: d.items.length + 1 });
    if (error) { setMsg({ t: 'e', m: errText(error) }); return; }
    setNewItem(''); onChanged();
  }

  const row = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--border)' };
  return (
    <div style={{ maxWidth: 760 }}>
      {msg && <div className={`al al-${msg.t}`}>{msg.m}</div>}
      <form className="card" style={{ padding: '14px 16px', marginBottom: 12 }} onSubmit={save}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{t('Your license')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          <div><label className="fl">{t('License anniversary date')}</label><input className="fi" type="date" value={s.license_anniversary} onChange={e => setS(x => ({ ...x, license_anniversary: e.target.value }))}/></div>
          <div><label className="fl">{t('Licensed capacity (children)')}</label><input className="fi" type="number" min="1" max="1000" value={s.licensed_capacity} onChange={e => setS(x => ({ ...x, licensed_capacity: e.target.value }))}/></div>
          <div><label className="fl">{t('Training hours a year')}</label><input className="fi" type="number" min="0" max="100" step="0.5" value={s.training_hours} onChange={e => setS(x => ({ ...x, training_hours: e.target.value }))}/></div>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '4px 0 8px' }}><input type="checkbox" checked={s.infants} onChange={e => setS(x => ({ ...x, infants: e.target.checked }))}/> {t("We're licensed for infants (adds safe sleep training)")}</label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12 }}><input type="checkbox" checked={s.weekly_email} onChange={e => setS(x => ({ ...x, weekly_email: e.target.checked }))}/> {t("Email the director and office every Monday with what's due")}</label>
        <button className="bp" type="submit" disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
      </form>

      <div className="card" style={{ padding: '14px 16px 8px', marginBottom: 12 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{t('Staff requirements')}</div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>{t("Missouri's rules to start; change them to match yours.")}</div>
        {d.types.map(ty => (
          <div key={ty.id} style={{ ...row, opacity: ty.active ? 1 : .55 }}>
            <input className="fi" defaultValue={ty.name} maxLength={80} onBlur={e => e.target.value.trim() && e.target.value.trim() !== ty.name && patchType(ty.id, { name: e.target.value.trim() })}
              style={{ flex: 2, minWidth: 170, marginBottom: 0, padding: '5px 8px', fontSize: 13 }}/>
            {ty.kind !== 'checklist' && (
              <select className="fi" value={ty.due_rule} onChange={e => patchType(ty.id, { due_rule: e.target.value, due_days: e.target.value === 'days_after_hire' ? (ty.due_days || 30) : ty.due_days })}
                style={{ width: 'auto', marginBottom: 0, padding: '5px 8px', fontSize: 12 }}>
                {DUE_RULES.map(r => <option key={r.id} value={r.id}>{t(r.label)}</option>)}
              </select>
            )}
            {ty.due_rule === 'days_after_hire' && <label style={{ fontSize: 11 }}><input className="fi" type="number" min="0" max="365" defaultValue={ty.due_days ?? 30}
              onBlur={e => Number(e.target.value) !== ty.due_days && patchType(ty.id, { due_days: Number(e.target.value) || 0 })} style={{ width: 60, marginBottom: 0, padding: '5px 6px' }}/> {t('days')}</label>}
            {ty.kind !== 'checklist' && <label style={{ fontSize: 11 }}>{t('renew every')} <input className="fi" type="number" min="1" max="120" defaultValue={ty.renew_months ?? ''} placeholder="–"
              onBlur={e => { const v = e.target.value ? Number(e.target.value) : null; if (v !== ty.renew_months) patchType(ty.id, { renew_months: v }); }} style={{ width: 56, marginBottom: 0, padding: '5px 6px' }}/> {t('mo')}</label>}
            <button className="bg" style={small} onClick={() => patchType(ty.id, { active: !ty.active })}>{ty.active ? t('Turn off') : t('Turn on')}</button>
          </div>
        ))}
        <form onSubmit={addType} style={{ ...row }}>
          <input className="fi" value={newReq} maxLength={80} onChange={e => setNewReq(e.target.value)} placeholder={t("Add a requirement (e.g. Driver's license on file)")} style={{ flex: 1, marginBottom: 0, padding: '5px 8px', fontSize: 13 }}/>
          <button className="bg" type="submit" style={small}>{t('Add')}</button>
        </form>
      </div>

      <div className="card" style={{ padding: '14px 16px 8px' }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{t('Building and license items')}</div>
        {d.items.map(i => (
          <div key={i.id} style={{ ...row, opacity: i.active ? 1 : .55 }}>
            <input className="fi" defaultValue={i.name} maxLength={80} onBlur={e => e.target.value.trim() && e.target.value.trim() !== i.name && patchItem(i.id, { name: e.target.value.trim() })}
              style={{ flex: 2, minWidth: 170, marginBottom: 0, padding: '5px 8px', fontSize: 13 }}/>
            {i.key !== 'annual_declaration' && <label style={{ fontSize: 11 }}>{t('every')} <input className="fi" type="number" min="1" max="120" defaultValue={i.renew_months}
              onBlur={e => Number(e.target.value) && Number(e.target.value) !== i.renew_months && patchItem(i.id, { renew_months: Number(e.target.value) })} style={{ width: 56, marginBottom: 0, padding: '5px 6px' }}/> {t('mo')}</label>}
            <button className="bg" style={small} onClick={() => patchItem(i.id, { active: !i.active })}>{i.active ? t('Turn off') : t('Turn on')}</button>
          </div>
        ))}
        <form onSubmit={addItem} style={{ ...row }}>
          <input className="fi" value={newItem} maxLength={80} onChange={e => setNewItem(e.target.value)} placeholder={t('Add an item (e.g. Sprinkler system test)')} style={{ flex: 1, marginBottom: 0, padding: '5px 8px', fontSize: 13 }}/>
          <button className="bg" type="submit" style={small}>{t('Add')}</button>
        </form>
      </div>
    </div>
  );
}

// ── Inspection binder (English printout) ──────────────────────────────────────
function printBinder(facility, d) {
  const types = d.types.filter(t => t.active && (!t.only_if_infants || d.settings?.infants !== false));
  const st = (sid, key) => d.status.find(r => r.scope === 'staff' && r.subject_id === sid && r.item_key === key);
  const latest = (sid, tid) => d.records.find(r => r.staff_id === sid && r.type_id === tid);
  const cell = (s, t) => {
    const r = st(s.id, t.key || t.id); const rec = latest(s.id, t.id);
    const label = STATUS[r?.status]?.label || '';
    const when = t.kind === 'checklist'
      ? (rec?.verified_at ? `Signed off ${fmtDay(rec.verified_at.slice(0, 10))}` : rec?.staff_signed_at ? 'Signed, awaiting sign-off' : '')
      : rec?.completed_on ? `${fmtDay(rec.completed_on)}${rec.expires_on ? ` → ${fmtDay(rec.expires_on)}` : ''}` : '';
    return `<td class="${isIssue(r?.status) ? 'bad' : r?.status === 'due' ? 'warn' : ''}">${esc(when || '—')}<div class="st">${esc(label)}</div></td>`;
  };
  const kids = d.status.filter(r => r.scope === 'child');
  const kidIssues = kids.filter(r => r.status !== 'ok');
  const s = d.settings || {};
  printWindow(`Inspection binder ${facility?.name || ''}`, `
    @page{size:landscape;margin:10mm}
    table{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:14px}th,td{border:1px solid #cbd5e1;padding:4px 5px;text-align:left;vertical-align:top}
    th{background:#f1f5f9}.st{color:#64748b;font-size:9px}.bad{background:#fef2f2}.bad .st{color:#b91c1c;font-weight:700}.warn .st{color:#b45309}
    h2{font-size:15px;margin:16px 0 6px}`,
    `<h1>Inspection binder: ${esc(facility?.name || '')}</h1>
     <div class="sub">License #${esc(facility?.license_number || '—')} · anniversary ${esc(fmtDay(s.license_anniversary) || 'not set')} · licensed capacity ${esc(s.licensed_capacity || '—')} · printed ${esc(fmtDay(localDate()))}</div>
     <h2>Staff</h2>
     <table><tr><th>Staff member</th><th>Hired</th>${types.map(t => `<th>${esc(t.name)}</th>`).join('')}<th>Training hours (this year)</th></tr>
     ${d.staff.map(m => `<tr><td><b>${esc(staffName(m))}</b><div class="st">${esc(roleLabel(m.role))}</div></td><td>${esc(fmtDay(m.hire_date) || '—')}</td>${types.map(t => cell(m, t)).join('')}
       <td>${esc(st(m.id, 'training_hours')?.detail || '')}</td></tr>`).join('')}</table>
     <h2>Building and license</h2>
     <table><tr><th>Item</th><th>Last done</th><th>Next due</th><th>Status</th></tr>
     ${d.status.filter(r => r.scope === 'facility').map(r => `<tr class="${isIssue(r.status) ? 'bad' : ''}"><td>${esc(r.item_name)}</td><td>${esc(r.detail || '')}</td><td>${esc(fmtDay(r.due_on) || '—')}</td><td>${esc(STATUS[r.status]?.label || '')}</td></tr>`).join('')}</table>
     <h2>Children's records</h2>
     <div class="sub">${kids.length - kidIssues.length} of ${kids.length} required documents on file and current.</div>
     ${kidIssues.length ? `<table><tr><th>Child</th><th>Document</th><th>Status</th><th>Due</th></tr>${kidIssues.map(r => `<tr class="${isIssue(r.status) ? 'bad' : ''}"><td>${esc(r.subject_name)}</td><td>${esc(r.item_name)}</td><td>${esc(STATUS[r.status]?.label || '')}${r.detail ? ` · ${esc(r.detail)}` : ''}</td><td>${esc(fmtDay(r.due_on) || '—')}</td></tr>`).join('')}</table>` : ''}`);
}
