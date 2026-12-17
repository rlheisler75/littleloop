// Admin → Outreach: daycare contact list (imported from a CSV of the state's public licensing list)
// and the outreach email, sent through Resend by the `outreach` edge function a batch at a time.
import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { AdminHeader, AdminTable, AdminModal, AdminSpinner, AdminSearch, AdminConfirm, Btn, StatCard } from '../AdminUI';

export const OUTREACH_STATUSES = [
  { id: 'not_contacted',  label: 'Not contacted',  color: 'rgba(255,255,255,.55)' },
  { id: 'sent',           label: 'Sent',           color: '#7BAAEE' },
  { id: 'replied',        label: 'Replied',        color: '#B08CF5' },
  { id: 'trial',          label: 'Started trial',  color: '#2FC79B' },
  { id: 'not_interested', label: 'Not interested', color: '#F5924A' },
  { id: 'unsubscribed',   label: 'Unsubscribed',   color: '#E8604C' },
  { id: 'bounced',        label: 'Bounced',        color: '#E8604C' },
];
const S = Object.fromEntries(OUTREACH_STATUSES.map(s => [s.id, s]));
const when = d => d ? new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

// Small CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes.
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = ''; if (row.some(c => c.trim())) rows.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}
const COLS = { 'first name': 'first_name', 'last name': 'last_name', email: 'email', daycare: 'daycare', name: 'daycare',
  type: 'type', county: 'county', city: 'city', phone: 'phone', notes: 'notes' };

export default function AdminOutreach() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [batch, setBatch] = useState(25);
  const [confirm, setConfirm] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('outreach_contacts').select('*').order('priority').order('created_at').range(from, from + 999);
      if (error) { setErr(error.message); break; }
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    setRows(all);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function importCsv(file) {
    setErr(null); setMsg(null); setBusy('import');
    try {
      const [head, ...data] = parseCsv(await file.text());
      const keys = head.map(h => COLS[h.trim().toLowerCase()] || null);
      if (!keys.includes('email')) throw new Error('The file needs an Email column.');
      const base = Math.max(0, ...(rows || []).map(r => r.priority)) + 1;
      const seen = new Set((rows || []).map(r => r.email.toLowerCase()));
      const add = [];
      data.forEach((r, i) => {
        const o = { priority: base + i };
        keys.forEach((k, j) => { if (k && r[j]?.trim()) o[k] = r[j].trim().slice(0, 300); });
        const e = (o.email || '').toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || seen.has(e)) return;
        seen.add(e); o.email = e; add.push(o);
      });
      for (let i = 0; i < add.length; i += 500) {
        const { error } = await supabase.from('outreach_contacts').insert(add.slice(i, i + 500));
        if (error) throw error;
      }
      setMsg(`Added ${add.length} contacts. ${data.length - add.length} skipped (already on the list, or no valid email).`);
      await load();
    } catch (e) { setErr(e.message || String(e)); }
    setBusy(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function call(body) {
    const { data, error } = await supabase.functions.invoke('outreach', { body });
    if (error) {
      let m = error.message;
      try { m = (await error.context.json()).error || m; } catch { /* keep message */ }
      throw new Error(m);
    }
    return data;
  }

  async function sendTest() {
    setBusy('test'); setErr(null); setMsg(null);
    try { const d = await call({ action: 'test' }); setMsg(`Sample sent to ${d.to}. Check how it looks before sending to daycares.`); }
    catch (e) { setErr(e.message); }
    setBusy(null);
  }

  async function sendBatch() {
    setConfirm(false); setBusy('send'); setErr(null); setMsg(null);
    try {
      const d = await call({ action: 'send', limit: batch });
      setMsg(`Sent ${d.sent}${d.failed ? `, ${d.failed} failed` : ''}. ${d.left} not contacted yet.${d.errors?.length ? ' ' + d.errors.join(' · ') : ''}`);
      await load();
    } catch (e) { setErr(e.message); }
    setBusy(null);
  }

  if (!rows) return <AdminSpinner/>;
  const count = id => rows.filter(r => r.status === id).length;
  const queue = count('not_contacted');
  const sentToday = rows.filter(r => r.sent_at && new Date(r.sent_at).toDateString() === new Date().toDateString()).length;
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(r => (filter === 'all' || r.status === filter) &&
    (!needle || [r.daycare, r.first_name, r.last_name, r.email, r.city, r.county].some(v => (v || '').toLowerCase().includes(needle))));

  return (
    <div>
      <AdminHeader title="Outreach" subtitle="Email daycares from the Missouri licensing list. Every email has an unsubscribe link and the business address."
        action={<>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={e => e.target.files?.[0] && importCsv(e.target.files[0])}/>
          <Btn variant="ghost" onClick={() => fileRef.current?.click()} disabled={!!busy}>{busy === 'import' ? 'Importing…' : '⬆ Import CSV'}</Btn>
        </>}/>
      {err && <div style={{ color: '#F5924A', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {msg && <div style={{ color: '#2FC79B', fontSize: 13, marginBottom: 12 }}>{msg}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 16 }}>
        {OUTREACH_STATUSES.map(s => <StatCard key={s.id} label={s.label} value={count(s.id)} color={s.color}/>)}
      </div>

      <div style={{ background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 12, padding: 16, marginBottom: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Round 1 email: “A simpler way to run your daycare (free for 30 days)”</div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,.5)', lineHeight: 1.6, marginBottom: 12 }}>
          From Robert at littleloop &lt;hello@littleloop.xyz&gt;, replies go to littleloop@loopwaresolutions.com.
          Sends in list order, about 2 a second. {sentToday} sent today. Tip: send 25–50 a day at first so mail providers get used to it.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn variant="ghost" onClick={sendTest} disabled={!!busy}>{busy === 'test' ? 'Sending…' : '✉️ Send me a sample'}</Btn>
          <select value={batch} onChange={e => setBatch(Number(e.target.value))} disabled={!!busy}
            style={{ background: '#1A2633', color: '#E4EAF4', border: '1px solid rgba(255,255,255,.15)', borderRadius: 8, padding: '6px 8px', fontSize: 13 }}>
            {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          <Btn onClick={() => setConfirm(true)} disabled={!!busy || !queue}>{busy === 'send' ? 'Sending… (keep this page open)' : `🚀 Send to the next ${Math.min(batch, queue)}`}</Btn>
          <span style={{ fontSize: 12, color: 'rgba(255,255,255,.4)' }}>{queue} not contacted</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ flex: '1 1 220px' }}><AdminSearch value={q} onChange={setQ} placeholder="Search daycare, name, email, city…"/></div>
        <select value={filter} onChange={e => setFilter(e.target.value)}
          style={{ background: '#1A2633', color: '#E4EAF4', border: '1px solid rgba(255,255,255,.15)', borderRadius: 8, padding: '6px 8px', fontSize: 13 }}>
          <option value="all">All ({rows.length})</option>
          {OUTREACH_STATUSES.map(s => <option key={s.id} value={s.id}>{s.label} ({count(s.id)})</option>)}
        </select>
      </div>

      <AdminTable
        columns={[
          { key: 'daycare', label: 'Daycare' },
          { key: 'first_name', label: 'Contact', render: (v, r) => [v, r.last_name].filter(Boolean).join(' ') },
          { key: 'city', label: 'City' },
          { key: 'email', label: 'Email' },
          { key: 'status', label: 'Status', render: v => <span style={{ color: S[v]?.color, fontWeight: 700 }}>{S[v]?.label || v}</span> },
          { key: 'sent_at', label: 'Sent', render: v => when(v) },
        ]}
        rows={shown.slice(0, 300)}
        onRowClick={r => setOpen(r)}
      />
      {shown.length > 300 && <div style={{ fontSize: 12, color: 'rgba(255,255,255,.4)', marginTop: 8 }}>Showing the first 300 of {shown.length}. Search to narrow it down.</div>}

      <AdminConfirm open={confirm} title="Send the outreach email?"
        message={`This emails the next ${Math.min(batch, queue)} daycares on the list who haven't been contacted. It can't be undone.`}
        onConfirm={sendBatch} onCancel={() => setConfirm(false)}/>
      {open && <ContactModal row={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); }}/>}
    </div>
  );
}

function ContactModal({ row, onClose, onSaved }) {
  const [status, setStatus] = useState(row.status);
  const [notes, setNotes] = useState(row.notes || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const locked = row.status === 'unsubscribed';
  const line = (label, v, href) => v ? (
    <div style={{ display: 'flex', gap: 10, fontSize: 13, padding: '4px 0' }}>
      <span style={{ width: 90, color: 'rgba(255,255,255,.4)', flexShrink: 0 }}>{label}</span>
      {href ? <a href={href} style={{ color: '#7BAAEE' }}>{v}</a> : <span style={{ whiteSpace: 'pre-wrap' }}>{v}</span>}
    </div>
  ) : null;

  async function save() {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('outreach_contacts').update({ status, notes: notes.trim() || null }).eq('id', row.id);
    setBusy(false);
    if (error) setErr(error.message); else onSaved();
  }

  return (
    <AdminModal open onClose={onClose} title={row.daycare || row.email} width={520}>
      {line('Contact', [row.first_name, row.last_name].filter(Boolean).join(' '))}
      {line('Email', row.email, `mailto:${row.email}`)}
      {line('Phone', row.phone, row.phone ? `tel:${row.phone.replace(/[^\d+]/g, '').slice(0, 15)}` : null)}
      {line('Type', row.type)}
      {line('City', [row.city, row.county && `${row.county} County`].filter(Boolean).join(' · '))}
      {line('Sent', row.sent_at ? `${when(row.sent_at)}${row.send_count > 1 ? ` (${row.send_count} times)` : ''}` : null)}
      {line('Unsubscribed', row.unsubscribed_at ? when(row.unsubscribed_at) : null)}
      {line('Last error', row.last_error)}
      <div style={{ marginTop: 14, fontSize: 11, color: 'rgba(255,255,255,.4)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Status</div>
      {locked ? <div style={{ fontSize: 13, color: '#E8604C', margin: '6px 0 12px' }}>Unsubscribed. They won't be emailed again.</div> : (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
          {OUTREACH_STATUSES.map(s => (
            <button key={s.id} type="button" onClick={() => setStatus(s.id)}
              style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, cursor: 'pointer', border: `1px solid ${s.color}`,
                       background: status === s.id ? s.color : 'transparent', color: status === s.id ? '#0F1923' : s.color, fontWeight: 700 }}>{s.label}</button>
          ))}
        </div>
      )}
      <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={4} maxLength={2000} placeholder="Notes: reply, call outcome, demo date…"
        style={{ width: '100%', background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 8, color: '#E4EAF4', padding: 10, fontSize: 13, marginBottom: 12 }}/>
      {err && <div style={{ color: '#F5924A', fontSize: 13, marginBottom: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Btn>
        <Btn variant="ghost" onClick={onClose}>Close</Btn>
      </div>
    </AdminModal>
  );
}
