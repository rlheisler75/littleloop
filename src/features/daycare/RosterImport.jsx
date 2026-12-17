// Families tab → "Import roster": bring a whole roster over from a spreadsheet (CSV).
// One row per child; rows with the same parent email become one family. Nothing is saved until the
// director reviews the preview. Each family goes through enroll_family (the same as enrolling by hand),
// so parents who already use littleloop are asked to accept instead of getting a second account.
import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { useT } from '../../lib/i18n';
import { errText, sendFacilityInvite } from './api';

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const TEMPLATE = 'Family name,Parent name,Parent email,Child name,Birthday,Room\n'
  + 'The Lee Family,Jordan Lee,jordan@example.com,Ava Lee,2023-04-18,Toddlers\n'
  + 'The Lee Family,Jordan Lee,jordan@example.com,Max Lee,2021-09-02,Preschool\n';

// Small CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(v => v.trim() !== ''));
}

const COLS = {
  family: /^(family( name)?|household)$/,
  parent: /^(parent( name)?|guardian( name)?|parent\/guardian( name)?)$/,
  email:  /^((parent|guardian) )?e-?mail( address)?$/,
  child:  /^(child( name)?|child's name|student( name)?|name)$/,
  dob:    /^(birthday|birth ?date|dob|date of birth)$/,
  room:   /^(room|classroom|class)$/,
};

// Birthdays come in as 2023-04-18, 4/18/2023 or 4/18/23
function toIso(v) {
  const s = (v || '').trim();
  if (!s) return { ok: true, val: '' };
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) { [, mo, d, y] = m; if (y.length === 2) y = (Number(y) > 50 ? '19' : '20') + y; }
  else return { ok: false };
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(iso + 'T12:00:00');
  if (isNaN(dt) || dt.getMonth() + 1 !== Number(mo) || dt > new Date()) return { ok: false };
  return { ok: true, val: iso };
}

export default function RosterImport({ open, onClose, facilityId, rooms, onDone }) {
  const t = useT();
  const [families, setFamilies] = useState(null);   // [{ key, family, parent, email, children: [{ name, dob, room, classroom_id, problems }], problems }]
  const [fileErr,  setFileErr]  = useState('');
  const [invite,   setInvite]   = useState(true);
  const [running,  setRunning]  = useState(false);
  const [results,  setResults]  = useState(null);   // key -> { ok, msg }

  function reset() { setFamilies(null); setFileErr(''); setResults(null); setRunning(false); }
  function close() { if (running) return; const had = !!results; reset(); onClose(); if (had) onDone(); }

  function downloadTemplate() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
    a.download = 'littleloop-roster-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFileErr(''); setResults(null);
    if (file.size > 2 * 1024 * 1024) { setFileErr(t('That file is too big. Save it as a CSV with just your roster.')); return; }
    const rows = parseCsv(await file.text());
    if (rows.length < 2) { setFileErr(t('No rows found. Use the template: one row per child, with a header row.')); return; }
    const head = rows[0].map(h => h.trim().toLowerCase());
    const idx = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex(h => re.test(h))]));
    if (idx.email < 0 || idx.child < 0) { setFileErr(t('The file needs at least a "Parent email" and a "Child name" column. Download the template to see the layout.')); return; }
    if (rows.length > 501) { setFileErr(t('Up to 500 children per file. Split it into smaller files.')); return; }

    const byEmail = new Map();
    const roomByName = Object.fromEntries(rooms.map(r => [r.name.trim().toLowerCase(), r]));
    for (const r of rows.slice(1)) {
      const get = k => (idx[k] >= 0 ? (r[idx[k]] || '') : '').trim();
      const email = get('email').toLowerCase();
      const key = email || `row-${byEmail.size}`;
      if (!byEmail.has(key)) {
        const parent = get('parent');
        const last = (get('child') || parent).split(/\s+/).slice(-1)[0];
        byEmail.set(key, { key, email, parent, family: get('family') || (last ? `The ${last} Family` : ''), children: [], problems: [] });
      }
      const fam = byEmail.get(key);
      if (!fam.parent && get('parent')) fam.parent = get('parent');
      if (!get('child')) continue;
      const dob = toIso(get('dob'));
      const roomName = get('room');
      const room = roomName ? roomByName[roomName.toLowerCase()] : null;
      const problems = [];
      if (!dob.ok) problems.push(t('birthday "{value}" isn\'t a date', { value: get('dob') }));
      if (roomName && !room) problems.push(t('no room called "{room}"', { room: roomName }));
      fam.children.push({ name: get('child').slice(0, 60), dob: dob.ok ? dob.val : '', room: room?.name || '', classroom_id: room?.id || '', problems });
    }
    const list = [...byEmail.values()];
    for (const f of list) {
      if (!EMAIL_RE.test(f.email)) f.problems.push(f.email ? t('"{email}" isn\'t an email', { email: f.email }) : t('no parent email'));
      if (!f.family.trim()) f.problems.push(t('no family name'));
      if (!f.children.length) f.problems.push(t('no children'));
    }
    setFamilies(list);
  }

  // A row problem (bad birthday, unknown room) just leaves that field blank; a family problem skips the family
  const ready = (families || []).filter(f => !f.problems.length);

  async function run() {
    setRunning(true);
    setResults({});
    const res = {};
    for (const f of ready) {
      const { data, error } = await supabase.rpc('enroll_family', {
        p_facility_id: facilityId, p_family_name: f.family.trim().slice(0, 80), p_admin_email: f.email, p_parent_name: f.parent.trim().slice(0, 80) || null,
        p_children: f.children.map(c => ({ name: c.name, dob: c.dob || null, classroom_id: c.classroom_id || null })),
      });
      if (error) { res[f.key] = { ok: false, msg: errText(error) }; setResults({ ...res }); continue; }
      if (data?.already) { res[f.key] = { ok: true, msg: data.status === 'active' ? t('Already enrolled, skipped') : t('Already asked to connect, skipped') }; setResults({ ...res }); continue; }
      let msg = data.existing ? t('Uses littleloop already: asked to accept') : t('Added');
      if (invite) {
        const mail = await sendFacilityInvite({ kind: 'family', facilityId, familyId: data.family_id });
        msg += mail.ok ? `, ${t('invite emailed')}` : `, ${t("email didn't send ({error})", { error: mail.error })}`;
      } else if (!data.existing) msg += `, ${t('no email yet (use "Resend email" on their card)')}`;
      res[f.key] = { ok: true, msg };
      setResults({ ...res });
    }
    setRunning(false);
  }

  const kidCount = ready.reduce((s, f) => s + f.children.length, 0);
  const done = results && !running;

  return (
    <Modal open={open} onClose={close}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>{t('Import your roster')}</div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.6 }}>
        {t("Bring every family over at once from a spreadsheet. Save it as a CSV with one row per child: family name, parent name, parent email, child name, birthday and room. Children with the same parent email become one family. You'll see a preview before anything is saved.")}
        {' '}{t('Keep the column names in English, as in the template.')}
      </p>
      {!families && (
        <>
          {fileErr && <div className="al al-e">{fileErr}</div>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <label className="bp" style={{ cursor: 'pointer' }}>
              {t('Choose CSV file')}
              <input type="file" accept=".csv,text/csv" onChange={pick} style={{ display: 'none' }}/>
            </label>
            <button className="bg" onClick={downloadTemplate}>{t('Download template')}</button>
            <button className="bg" onClick={close}>{t('Cancel')}</button>
          </div>
        </>
      )}

      {families && (
        <>
          <div className="al al-s" style={{ fontSize: 13 }}>
            {t('{families} with {children} ready', {
              families: t(ready.length === 1 ? '1 family' : '{n} families', { n: ready.length }),
              children: t(kidCount === 1 ? '1 child' : '{n} children', { n: kidCount }) })}
            {families.length > ready.length ? `; ${t('{n} will be skipped (see below)', { n: families.length - ready.length })}` : ''}.
          </div>
          <div style={{ maxHeight: '45vh', overflowY: 'auto', marginBottom: 12, border: '1px solid var(--border)', borderRadius: 12 }}>
            {families.map(f => {
              const r = results?.[f.key];
              return (
                <div key={f.key} style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)', opacity: f.problems.length ? .75 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{f.family || t('(no family name)')} <span style={{ fontWeight: 400, color: 'var(--text-faint)' }}>{f.parent}{f.parent && f.email ? ' · ' : ''}{f.email}</span></div>
                    {r ? <span style={{ fontSize: 11, fontWeight: 700, color: r.ok ? 'var(--ok-text)' : 'var(--danger,#D8513C)' }}>{r.msg}</span>
                      : f.problems.length ? <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--danger,#D8513C)' }}>{t('Skipped: {why}', { why: f.problems.join(', ') })}</span> : null}
                  </div>
                  {f.children.map((c, i) => (
                    <div key={i} style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>
                      🧒 {c.name}{c.dob ? ` · ${c.dob}` : ''}{c.room ? ` · ${c.room}` : ''}
                      {c.problems.length > 0 && <span style={{ color: '#D4A23A' }}> · {t('{why} (left blank)', { why: c.problems.join(', ') })}</span>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          {!results && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={invite} onChange={e => setInvite(e.target.checked)}/>
              {t('Email each parent an invite now (otherwise use "Resend email" on their card later)')}
            </label>
          )}
          <div style={{ display: 'flex', gap: 10 }}>
            {!results && <button className="bp full" disabled={!ready.length} onClick={run}>{t(ready.length === 1 ? 'Import 1 family' : 'Import {n} families', { n: ready.length })}</button>}
            {running && <button className="bp full" disabled><Spinner size={12}/> {t('Importing {n} of {total}…', { n: Object.keys(results || {}).length, total: ready.length })}</button>}
            {done && <button className="bp full" onClick={close}>{t('Done')}</button>}
            {!results && <button className="bg" onClick={reset}>{t('Choose another file')}</button>}
          </div>
        </>
      )}
    </Modal>
  );
}
