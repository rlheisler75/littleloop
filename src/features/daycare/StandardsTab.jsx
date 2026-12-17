import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal, Confirm } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { domainOf, loadSkills, BANDS } from './learning';
import { localDate, addDays } from './enrollment';
import { errText } from './api';
import { parseCsv } from './RosterImport';
import { PickList } from './Portfolios';
import { STD_BANDS, stdBandOf, stdLabel, bandMatches, ELOF_NAME, elofRows, bandFromText, loadStandards, printCoverage } from './standards';
import { useT } from '../../lib/i18n';

const RANGES = [
  { id: 30,  label: 'Last 30 days' },
  { id: 90,  label: 'Last 90 days' },
  { id: 365, label: 'Last year' },
];

// Learning standards: the list the daycare teaches to, links to checklist skills, and a
// coverage report (which standards lessons, portfolios and observations touched).
export default function Standards({ facility, facilityId, rooms, kids, myRoomId, manager }) {
  const t = useT();
  const [stds,    setStds]    = useState(null);
  const [skills,  setSkills]  = useState([]);
  const [view,    setView]    = useState('list');
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const [busy,    setBusy]    = useState(false);
  const [msg,     setMsg]     = useState(null);
  const [del,     setDel]     = useState(null);
  const [fw,      setFw]      = useState('all');

  const load = useCallback(async () => {
    const [s, k] = await Promise.all([loadStandards(facilityId), loadSkills(facilityId)]);
    setStds(s); setSkills(k);
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);

  async function addElof() {
    setBusy(true); setMsg(null);
    const { error } = await supabase.from('facility_standards').insert(elofRows(facilityId));
    setBusy(false);
    if (error) { setMsg({ err: errText(error) }); return; }
    setMsg({ ok: t('Added the Head Start framework. Link each one to your checklist skills so observations count toward it.') });
    load();
  }

  async function setActive(s, active) {
    const { error } = await supabase.from('facility_standards').update({ active }).eq('id', s.id);
    if (error) { setMsg({ err: errText(error) }); return; }
    load();
  }
  async function remove(s) {
    setDel(null);
    const { error } = await supabase.from('facility_standards').delete().eq('id', s.id);
    if (error) { setMsg({ err: errText(error) }); return; }
    setMsg({ ok: t('Standard deleted.') }); load();
  }

  if (stds === null) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const state = String(facility?.state || '').trim();
  if (!stds.length) return (
    <div className="es"><div className="ic">📐</div><h3>{t('Add the standards you teach to')}</h3>
      {manager ? (
        <>
          <p>{t('Tag lessons, portfolio entries and skills with learning standards, then see which ones your rooms are covering.')}{' '}
            {state ? t("Start with the federal Head Start Early Learning Outcomes Framework (most state standards line up with it), or import {state}'s early learning standards from a spreadsheet.", { state })
              : t("Start with the federal Head Start Early Learning Outcomes Framework (most state standards line up with it), or import your state's early learning standards from a spreadsheet.")}</p>
          {msg?.err && <div className="al al-e">{msg.err}</div>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="bp" onClick={addElof} disabled={busy}>{busy ? <Spinner/> : t('Use Head Start ELOF')}</button>
            <button className="bg" onClick={() => setImporting(true)}>{t('Import from CSV')}</button>
            <button className="bg" onClick={() => setEditing({})}>{t('Add one')}</button>
          </div>
        </>
      ) : <p>{t('Your director or office adds the standards list first.')}</p>}
      {importing && <ImportModal facilityId={facilityId} state={state} onClose={() => setImporting(false)} onDone={m => { setImporting(false); setMsg({ ok: m }); load(); }}/>}
      {editing && <StdModal std={null} facilityId={facilityId} skills={skills} frameworks={[]} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}/>}
    </div>
  );

  const frameworks = [...new Set(stds.map(s => s.framework))];
  const shown = stds.filter(s => fw === 'all' || s.framework === fw);
  const groups = [];
  for (const s of shown) {
    const key = `${s.framework}|${s.area}`;
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, framework: s.framework, area: s.area, items: [] });
    g.items.push(s);
  }
  const skillName = Object.fromEntries(skills.map(s => [s.id, s.name]));

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ display: 'inline-flex', padding: 3, borderRadius: 10, background: 'var(--input-bg)', border: '1px solid var(--border)' }}>
          {[['list', 'Standards'], ['coverage', 'Coverage']].map(([id, label]) => (
            <button key={id} type="button" onClick={() => setView(id)} aria-pressed={view === id}
              style={{ padding: '5px 11px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700,
                background: view === id ? 'var(--accent)' : 'transparent', color: view === id ? '#fff' : 'var(--text-dim)' }}>{t(label)}</button>
          ))}
        </div>
        {frameworks.length > 1 && (
          <select className="fi" value={fw} onChange={e => setFw(e.target.value)} aria-label={t('Framework')} style={{ width: 'auto', minWidth: 160, marginBottom: 0, padding: '6px 10px' }}>
            <option value="all">{t('All frameworks')}</option>
            {frameworks.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        )}
        {manager && view === 'list' && (
          <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
            <button className="bg" style={{ padding: '5px 11px', fontSize: 12 }} onClick={() => setImporting(true)}>{t('Import CSV')}</button>
            {!frameworks.includes(ELOF_NAME) && <button className="bg" style={{ padding: '5px 11px', fontSize: 12 }} onClick={addElof} disabled={busy}>{t('Add Head Start ELOF')}</button>}
            <button className="bp" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => setEditing({})}>+ {t('Add')}</button>
          </div>
        )}
      </div>
      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}

      {view === 'coverage' ? (
        <Coverage facility={facility} facilityId={facilityId} rooms={rooms} kids={kids} myRoomId={myRoomId} stds={shown.filter(s => s.active)}/>
      ) : (
        groups.map(g => (
          <div key={g.key} className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>{g.area}</div>
            {frameworks.length > 1 && fw === 'all' && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{g.framework}</div>}
            {g.items.map(s => (
              <div key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '7px 0', borderTop: '1px dashed var(--border)', opacity: s.active ? 1 : .5 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13 }}>{s.code && <strong>{s.code} </strong>}{s.statement}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                    {t(stdBandOf(s.band).label)}
                    {' · '}{s.skill_ids.length ? t('Skills: {list}', { list: s.skill_ids.map(id => skillName[id]).filter(Boolean).slice(0, 3).join(', ') + (s.skill_ids.length > 3 ? ` +${s.skill_ids.length - 3}` : '') }) : t('No skills linked')}
                    {!s.active && ` · ${t('Hidden')}`}
                  </div>
                </div>
                {manager && (
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setEditing(s)}>{t('Edit')}</button>
                    <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setActive(s, !s.active)}>{s.active ? t('Hide') : t('Show')}</button>
                    <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setDel(s)} aria-label={t('Delete')}>🗑</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))
      )}

      {importing && <ImportModal facilityId={facilityId} state={state} onClose={() => setImporting(false)} onDone={m => { setImporting(false); setMsg({ ok: m }); load(); }}/>}
      {editing && <StdModal std={editing.id ? editing : null} facilityId={facilityId} skills={skills} frameworks={frameworks}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setMsg({ ok: t('Saved.') }); load(); }}/>}
      <Confirm open={!!del} danger title={t('Delete this standard?')} message={t('Tags on lessons and portfolio entries will no longer show it. Hiding keeps them.')}
        onConfirm={() => remove(del)} onCancel={() => setDel(null)}/>
    </div>
  );
}

function StdModal({ std, facilityId, skills, frameworks, onClose, onSaved }) {
  const t = useT();
  const [f, setF] = useState(() => ({
    framework: std?.framework || frameworks.find(x => x !== ELOF_NAME) || frameworks[0] || '', code: std?.code || '', area: std?.area || '',
    statement: std?.statement || '', band: std?.band || 'all', skill_ids: std?.skill_ids || [],
  }));
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const skillItems = skills.filter(s => s.active && bandMatches(f.band, s.band))
    .map(s => ({ id: s.id, label: s.name, hint: `${t(BANDS.find(b => b.id === s.band)?.label || '')} · ${t(domainOf(s.domain).label)}` }));

  async function save() {
    if (!f.framework.trim() || !f.area.trim() || !f.statement.trim()) { setErr(t('Framework, area and statement are needed.')); return; }
    setBusy(true); setErr(null);
    const row = { framework: f.framework.trim().slice(0, 120), code: f.code.trim().slice(0, 40) || null, area: f.area.trim().slice(0, 120),
      statement: f.statement.trim().slice(0, 600), band: f.band, skill_ids: f.skill_ids };
    const { error } = std
      ? await supabase.from('facility_standards').update(row).eq('id', std.id)
      : await supabase.from('facility_standards').insert({ ...row, facility_id: facilityId, sort: Date.now() % 1000000 });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved();
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 10 }}>{std ? t('Edit standard') : t('Add a standard')}</div>
      <label className="fl">{t('Framework')}</label>
      <input className="fi" value={f.framework} onChange={e => set('framework', e.target.value)} maxLength={120} list="std-frameworks" placeholder={t('e.g. Missouri Early Learning Standards')}/>
      <datalist id="std-frameworks">{frameworks.map(x => <option key={x} value={x}/>)}</datalist>
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: '0 0 120px' }}>
          <label className="fl">{t('Code')}</label>
          <input className="fi" value={f.code} onChange={e => set('code', e.target.value)} maxLength={40} placeholder={t('optional')}/>
        </div>
        <div style={{ flex: 1 }}>
          <label className="fl">{t('Area')}</label>
          <input className="fi" value={f.area} onChange={e => set('area', e.target.value)} maxLength={120} placeholder={t('e.g. Mathematics')}/>
        </div>
      </div>
      <label className="fl">{t('Statement')}</label>
      <textarea className="fi" rows={3} value={f.statement} onChange={e => set('statement', e.target.value)} maxLength={600} placeholder={t('What children learn or show')}/>
      <label className="fl">{t('Ages')}</label>
      <select className="fi" value={f.band} onChange={e => set('band', e.target.value)}>
        {STD_BANDS.map(b => <option key={b.id} value={b.id}>{t(b.label)}</option>)}
      </select>
      <PickList label={t('Checklist skills that show it')} items={skillItems} selected={f.skill_ids} onChange={v => set('skill_ids', v)} max={100}
        empty={t('Your skills checklist is empty (Learning → Skills).')}/>
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

const COLS = {
  code:      /^(code|id|indicator( code)?|standard( code| id)?)$/,
  area:      /^(area|domain|strand|sub-?domain|category)$/,
  statement: /^(statement|standard|description|text|indicator|outcome|goal)$/,
  ages:      /^(ages?|age group|band|level|grade)$/,
};

function ImportModal({ facilityId, state, onClose, onDone }) {
  const t = useT();
  const [framework, setFramework] = useState(state ? `${state} Early Learning Standards` : '');
  const [rows, setRows] = useState(null);
  const [err,  setErr]  = useState(null);
  const [busy, setBusy] = useState(false);

  async function read(file) {
    setErr(null); setRows(null);
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length < 2) { setErr(t('That file has no rows under the header.')); return; }
    const head = table[0].map(h => h.trim().toLowerCase());
    const col = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex(h => re.test(h))]));
    if (col.statement < 0) { setErr(t('Add a column named "Statement" (or "Standard" / "Description").')); return; }
    const out = table.slice(1).map((r, i) => ({
      code: col.code >= 0 ? (r[col.code] || '').trim().slice(0, 40) : '',
      area: (col.area >= 0 ? (r[col.area] || '').trim() : '') || 'General',
      statement: (r[col.statement] || '').trim(),
      band: bandFromText(col.ages >= 0 ? r[col.ages] : ''),
      sort: (i + 1) * 10,
    })).filter(r => r.statement);
    if (!out.length) { setErr(t('No standards found in that file.')); return; }
    if (out.length > 1500) { setErr(t("That's more than 1,500 rows. Split the file and import it in parts.")); return; }
    setRows(out);
  }

  async function save() {
    if (!framework.trim()) { setErr(t('Name the framework.')); return; }
    setBusy(true); setErr(null);
    const name = framework.trim().slice(0, 120);
    const payload = rows.map(r => ({ ...r, facility_id: facilityId, framework: name, area: r.area.slice(0, 120), statement: r.statement.slice(0, 600) }));
    for (let i = 0; i < payload.length; i += 300) {
      const { error } = await supabase.from('facility_standards').insert(payload.slice(i, i + 300));
      if (error) { setBusy(false); setErr(`${i ? t('{n} were added, then: ', { n: i }) : ''}${errText(error)}`); return; }
    }
    onDone(t('Imported {n} standards into {name}.', { n: payload.length, name }));
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t('Import standards')}</div>
      <p style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.6, marginTop: 0 }}>
        {t("Save your state's early learning standards as a CSV with columns Code, Area, Statement and Ages (infant, toddler, preschool or all). Only Statement is required. Keep the column names in English.")}
      </p>
      <label className="fl">{t('Framework name')}</label>
      <input className="fi" value={framework} onChange={e => setFramework(e.target.value)} maxLength={120} placeholder={t('e.g. Missouri Early Learning Standards')}/>
      <input type="file" accept=".csv,text/csv" onChange={e => e.target.files[0] && read(e.target.files[0])} style={{ marginBottom: 10 }}/>
      {rows && (
        <div style={{ fontSize: 12, marginBottom: 10 }}>
          {t('{n} standards found. First few:', { n: rows.length })}
          <ul style={{ margin: '4px 0', paddingLeft: 18, color: 'var(--text-dim)' }}>
            {rows.slice(0, 4).map((r, i) => <li key={i}>{r.code && <b>{r.code} </b>}{r.statement.slice(0, 90)} <span style={{ color: 'var(--text-faint)' }}>({r.area}, {t(stdBandOf(r.band).label)})</span></li>)}
          </ul>
        </div>
      )}
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy || !rows}>{busy ? <Spinner/> : rows ? t('Import {n}', { n: rows.length }) : t('Import')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function Coverage({ facility, facilityId, rooms, kids, myRoomId, stds }) {
  const t = useT();
  const [roomId, setRoomId] = useState(() => (myRoomId && rooms.some(r => r.id === myRoomId)) ? myRoomId : 'all');
  const [days,   setDays]   = useState(30);
  const [rows,   setRows]   = useState(null);
  const [gapsOnly, setGapsOnly] = useState(false);

  const load = useCallback(async () => {
    setRows(null);
    const from = addDays(localDate(), -days), to = localDate();
    const roomIds = roomId === 'all' ? rooms.map(r => r.id) : [roomId];
    const kidIds = kids.filter(k => roomId === 'all' || k.classroom_id === roomId).map(k => k.id);
    const [{ data: plans }, { data: entries }, { data: obs }] = await Promise.all([
      roomIds.length ? supabase.from('lesson_plans').select('activities').in('classroom_id', roomIds).gte('week_start', addDays(from, -6)).lte('week_start', to) : { data: [] },
      kidIds.length ? supabase.from('portfolio_entries').select('standard_ids, skill_ids').eq('facility_id', facilityId).in('child_id', kidIds).gte('observed_on', from) : { data: [] },
      kidIds.length ? supabase.from('skill_observations').select('skill_id').eq('facility_id', facilityId).in('child_id', kidIds).gte('observed_on', from).limit(5000) : { data: [] },
    ]);
    const acts = {}, ent = {}, ob = {};
    for (const p of plans || []) for (const a of p.activities || []) for (const id of a.standards || []) acts[id] = (acts[id] || 0) + 1;
    const skillHits = {};
    for (const o of obs || []) skillHits[o.skill_id] = (skillHits[o.skill_id] || 0) + 1;
    for (const e of entries || []) {
      const ids = new Set(e.standard_ids || []);
      // An entry tagged with a skill counts for every standard that skill is linked to
      for (const s of stds) if ((e.skill_ids || []).some(k => s.skill_ids.includes(k))) ids.add(s.id);
      for (const id of ids) ent[id] = (ent[id] || 0) + 1;
    }
    for (const s of stds) ob[s.id] = s.skill_ids.reduce((n, k) => n + (skillHits[k] || 0), 0);
    setRows(stds.map(s => ({ s, acts: acts[s.id] || 0, entries: ent[s.id] || 0, obs: ob[s.id] || 0 })));
  }, [facilityId, roomId, days, rooms, kids, stds]);
  useEffect(() => { load(); }, [load]);

  const range = RANGES.find(r => r.id === days)?.label || '';
  const roomName = roomId === 'all' ? 'All rooms' : rooms.find(r => r.id === roomId)?.name;
  const shown = (rows || []).filter(r => !gapsOnly || (!r.acts && !r.entries && !r.obs));
  const touched = (rows || []).filter(r => r.acts || r.entries || r.obs).length;

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        {rooms.length > 1 && (
          <select className="fi" value={roomId} onChange={e => setRoomId(e.target.value)} aria-label={t('Classroom')} style={{ width: 'auto', minWidth: 140, marginBottom: 0, padding: '6px 10px' }}>
            <option value="all">{t('All rooms')}</option>
            {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        )}
        <select className="fi" value={days} onChange={e => setDays(Number(e.target.value))} aria-label={t('Range')} style={{ width: 'auto', marginBottom: 0, padding: '6px 10px' }}>
          {RANGES.map(r => <option key={r.id} value={r.id}>{t(r.label)}</option>)}
        </select>
        <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={gapsOnly} onChange={e => setGapsOnly(e.target.checked)}/> {t('Gaps only')}
        </label>
        {rows && <button className="bg" style={{ marginLeft: 'auto', padding: '5px 11px', fontSize: 12 }}
          onClick={() => printCoverage({ rows: shown, facilityName: facility?.name, roomName, range })}>🖨 {t('Print')}</button>}
      </div>
      {rows === null ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <>
          <div style={{ fontSize: 13, marginBottom: 8 }}>
            {t('{n} of {total} standards touched in {room} ({range}).', { n: touched, total: rows.length, room: roomId === 'all' ? t('All rooms') : roomName, range: t(range).toLowerCase() })}
            <span style={{ color: 'var(--text-faint)' }}> {t('Counts come from lesson activities tagged with the standard, portfolio entries tagged with it (or with a linked skill), and skill observations of linked skills.')}</span>
          </div>
          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ background: 'var(--input-bg)' }}>
                <th style={th}>{t('Standard')}</th><th style={thN}>{t('Lessons')}</th><th style={thN}>{t('Portfolio')}</th><th style={thN}>{t('Observed')}</th>
              </tr></thead>
              <tbody>
                {shown.map(r => {
                  const gap = !r.acts && !r.entries && !r.obs;
                  return (
                    <tr key={r.s.id} style={{ borderTop: '1px solid var(--border)', background: gap ? 'rgba(224,160,60,.08)' : undefined }}>
                      <td style={td}><div>{stdLabel(r.s)}</div><div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{r.s.area}</div></td>
                      <td style={tdN}>{r.acts || '—'}</td><td style={tdN}>{r.entries || '—'}</td><td style={tdN}>{r.obs || '—'}</td>
                    </tr>
                  );
                })}
                {!shown.length && <tr><td colSpan={4} style={{ ...td, textAlign: 'center', color: 'var(--text-faint)' }}>{gapsOnly ? t('No gaps. Every standard was touched.') : t('No standards.')}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
const th = { textAlign: 'left', padding: '7px 10px', fontSize: 11 };
const thN = { ...th, textAlign: 'center', width: 70 };
const td = { padding: '7px 10px', verticalAlign: 'top' };
const tdN = { ...td, textAlign: 'center' };
