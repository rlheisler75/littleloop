// Admin → Demos: "Book a demo" requests from littleloop.xyz/daycares, with a follow-up status and notes.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { AdminHeader, AdminTable, AdminModal, AdminSpinner, Btn, StatCard } from '../AdminUI';

export const DEMO_STATUSES = [
  { id: 'new',         label: 'New',          color: '#F5924A' },
  { id: 'contacted',   label: 'Contacted',    color: '#7BAAEE' },
  { id: 'demo_booked', label: 'Demo booked',  color: '#B08CF5' },
  { id: 'trial',       label: 'In trial',     color: '#4CB5F5' },
  { id: 'paying',      label: 'Paying',       color: '#2FC79B' },
  { id: 'not_now',     label: 'Not now',      color: 'rgba(255,255,255,.35)' },
];
const S = Object.fromEntries(DEMO_STATUSES.map(s => [s.id, s]));
const when = d => new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function AdminDemos({ onChanged }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('demo_requests').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) setErr(error.message);
    setRows(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!rows) return <AdminSpinner/>;
  const count = id => rows.filter(r => r.status === id).length;

  return (
    <div>
      <AdminHeader title="Demo requests" subtitle="From the Book a demo form on littleloop.xyz/daycares"/>
      {err && <div style={{ color: '#F5924A', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 18 }}>
        {DEMO_STATUSES.map(s => <StatCard key={s.id} label={s.label} value={count(s.id)} color={s.color}/>)}
      </div>
      <AdminTable
        columns={[
          { key: 'created_at', label: 'When', render: v => when(v) },
          { key: 'center', label: 'Daycare' },
          { key: 'name', label: 'Contact' },
          { key: 'city', label: 'City' },
          { key: 'size', label: 'Children' },
          { key: 'status', label: 'Status', render: v => <span style={{ color: S[v]?.color, fontWeight: 700 }}>{S[v]?.label || v}</span> },
        ]}
        rows={rows}
        onRowClick={r => setOpen(r)}
      />
      {open && <DemoModal row={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load(); onChanged?.(); }}/>}
    </div>
  );
}

function DemoModal({ row, onClose, onSaved }) {
  const [status, setStatus] = useState(row.status);
  const [notes, setNotes] = useState(row.notes || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const line = (label, v, href) => v ? (
    <div style={{ display: 'flex', gap: 10, fontSize: 13, padding: '4px 0' }}>
      <span style={{ width: 90, color: 'rgba(255,255,255,.4)', flexShrink: 0 }}>{label}</span>
      {href ? <a href={href} style={{ color: '#7BAAEE' }}>{v}</a> : <span style={{ whiteSpace: 'pre-wrap' }}>{v}</span>}
    </div>
  ) : null;

  async function save() {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('demo_requests').update({ status, notes: notes.trim() || null, updated_at: new Date().toISOString() }).eq('id', row.id);
    setBusy(false);
    if (error) setErr(error.message); else onSaved();
  }

  return (
    <AdminModal open onClose={onClose} title={row.center} width={520}>
      {line('Contact', row.name)}
      {line('Email', row.email, `mailto:${row.email}`)}
      {line('Phone', row.phone, row.phone ? `tel:${row.phone.replace(/[^\d+]/g, '')}` : null)}
      {line('City', row.city)}
      {line('Children', row.size)}
      {line('Best time', row.best_time)}
      {line('Language', row.lang === 'es' ? 'Spanish' : null)}
      {line('Came from', row.source)}
      {line('Message', row.message)}
      {line('Sent', when(row.created_at))}
      <div style={{ marginTop: 14, fontSize: 11, color: 'rgba(255,255,255,.4)', textTransform: 'uppercase', letterSpacing: '.08em' }}>Status</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0 12px' }}>
        {DEMO_STATUSES.map(s => (
          <button key={s.id} type="button" onClick={() => setStatus(s.id)}
            style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, cursor: 'pointer', border: `1px solid ${s.color}`,
                     background: status === s.id ? s.color : 'transparent', color: status === s.id ? '#0F1923' : s.color, fontWeight: 700 }}>{s.label}</button>
        ))}
      </div>
      <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={4} maxLength={2000} placeholder="Notes: call outcome, demo date, what they need…"
        style={{ width: '100%', background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 8, color: '#E4EAF4', padding: 10, fontSize: 13, marginBottom: 12 }}/>
      {err && <div style={{ color: '#F5924A', fontSize: 13, marginBottom: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Btn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</Btn>
        <Btn variant="ghost" onClick={onClose}>Close</Btn>
      </div>
    </AdminModal>
  );
}
