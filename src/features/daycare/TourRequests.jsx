// Families tab → "Tour requests" from the daycare's public page (facility_inquiries).
// Director and office only. Staff can change the status and keep a note; nothing else.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import SectionLabel from '../../components/ui/SectionLabel';
import { errText, dayText } from './api';
import { INQUIRY_STATUSES } from './publicProfile';

const statusOf = id => INQUIRY_STATUSES.find(s => s.id === id) || INQUIRY_STATUSES[0];

function RequestCard({ r, onChange }) {
  const [note, setNote] = useState(r.staff_note || '');
  const [err,  setErr]  = useState('');
  const st = statusOf(r.status);

  async function update(patch) {
    setErr('');
    const { data, error } = await supabase.from('facility_inquiries').update(patch).eq('id', r.id).select().single();
    if (error) { setErr(errText(error)); return; }
    onChange(data);
  }

  return (
    <div className="card" style={{ padding: '14px 16px', marginBottom: 10, borderLeft: `4px solid ${st.color}` }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{r.parent_name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
            {dayText(r.created_at)}{r.child_age ? ` · child ${r.child_age}` : ''}{r.start_when ? ` · start ${r.start_when}` : ''}
          </div>
        </div>
        <select className="fi" value={r.status} onChange={e => update({ status: e.target.value })} aria-label="Status"
          style={{ width: 'auto', marginBottom: 0, padding: '6px 10px', fontSize: 12, fontWeight: 700, color: st.color }}>
          {INQUIRY_STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13, margin: '8px 0' }}>
        {r.phone && <a href={`tel:${r.phone.replace(/[^\d+]/g, '')}`} style={{ color: 'var(--accent)' }}>📞 {r.phone}</a>}
        {r.email && <a href={`mailto:${r.email}`} style={{ color: 'var(--accent)', wordBreak: 'break-all' }}>✉️ {r.email}</a>}
      </div>
      {r.message && <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55, whiteSpace: 'pre-wrap', marginBottom: 8 }}>“{r.message}”</div>}
      {err && <div className="al al-e">{err}</div>}
      <input className="fi" value={note} maxLength={1000} placeholder="Note for your team (e.g. tour Tue 10am)…" style={{ marginBottom: 0, fontSize: 12 }}
        onChange={e => setNote(e.target.value)}
        onBlur={() => { if (note.trim() !== (r.staff_note || '')) update({ staff_note: note.trim() || null }); }}/>
    </div>
  );
}

export default function TourRequests({ facilityId }) {
  const [rows, setRows] = useState(null);
  const [showClosed, setShowClosed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('facility_inquiries')
      .select('id, parent_name, email, phone, child_age, start_when, message, status, staff_note, created_at')
      .eq('facility_id', facilityId).order('created_at', { ascending: false }).limit(200);
    if (error) console.error('load tour requests:', error);
    setRows(data || []);
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);

  if (!rows || rows.length === 0) return null;   // the Center tab explains the feature

  const open   = rows.filter(r => r.status !== 'closed' && r.status !== 'enrolled');
  const done   = rows.filter(r => r.status === 'closed' || r.status === 'enrolled');
  const fresh  = rows.filter(r => r.status === 'new').length;
  const replace = row => setRows(rs => rs.map(x => x.id === row.id ? row : x));

  return (
    <div style={{ marginBottom: 20 }}>
      <SectionLabel>📅 Tour requests {fresh > 0 && <span style={{ marginLeft: 6, padding: '2px 8px', borderRadius: 10, background: '#E8845C', color: '#fff', fontSize: 11 }}>{fresh} new</span>}</SectionLabel>
      {open.length === 0 && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>No open requests.</div>}
      {open.map(r => <RequestCard key={r.id} r={r} onChange={replace}/>)}
      {done.length > 0 && (
        <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => setShowClosed(v => !v)}>
          {showClosed ? 'Hide' : 'Show'} enrolled & closed ({done.length})
        </button>
      )}
      {showClosed && <div style={{ marginTop: 10 }}>{done.map(r => <RequestCard key={r.id} r={r} onChange={replace}/>)}</div>}
    </div>
  );
}
