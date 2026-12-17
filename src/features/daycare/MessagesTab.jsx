import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Confirm } from '../../components/ui/Modal';
import { errText } from './api';
import { useT } from '../../lib/i18n';
import {
  loadThreads, loadThreadMessages, loadMySeen, sendMessage, markThreadSeen, notifyMessage, shortTime,
  loadAnnouncements, loadAnnouncementStats, postAnnouncement, deleteAnnouncement,
} from './messaging';

// Messages: a conversation with each family, and announcements to the center or chosen rooms.
export default function MessagesTab({ facilityId, userId, manager }) {
  const t = useT();
  const [view, setView] = useState('threads');
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['threads', 'Conversations'], ['announce', 'Announcements']].map(([id, label]) => (
          <button key={id} className="chip" onClick={() => setView(id)}
            style={view === id ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}}>{t(label)}</button>
        ))}
      </div>
      {view === 'threads'  && <Conversations facilityId={facilityId} userId={userId}/>}
      {view === 'announce' && <Announcements facilityId={facilityId} userId={userId} manager={manager}/>}
    </div>
  );
}

// ── Conversations ────────────────────────────────────────────────────────────
function Conversations({ facilityId, userId }) {
  const tl = useT();
  const [families, setFamilies] = useState([]);
  const [threads,  setThreads]  = useState([]);
  const [seen,     setSeen]     = useState({});
  const [loading,  setLoading]  = useState(true);
  const [openFam,  setOpenFam]  = useState(null);
  const [q,        setQ]        = useState('');

  const load = useCallback(async () => {
    const [{ data: ff }, th] = await Promise.all([
      supabase.from('facility_families').select('family_id, status, created_family, families(id, name)').eq('facility_id', facilityId),
      loadThreads(facilityId),
    ]);
    const fams = (ff || []).filter(f => f.status === 'active' || (f.status === 'pending' && f.created_family))
      .map(f => ({ id: f.family_id, name: f.families?.name || 'Family' }));
    setFamilies(fams);
    setThreads(th);
    setSeen(await loadMySeen(th.map(t => t.id), userId));
    setLoading(false);
  }, [facilityId, userId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  if (loading) return <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>;
  if (openFam) return <Thread facilityId={facilityId} family={openFam} userId={userId} side="staff"
    onBack={() => { setOpenFam(null); load(); }}/>;

  const byFam = Object.fromEntries(threads.map(t => [t.family_id, t]));
  const unread = t => t && t.last_from === 'family' && (!seen[t.id] || seen[t.id] < t.last_message_at);
  const list = families
    .filter(f => !q || f.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (byFam[b.id]?.last_message_at || '').localeCompare(byFam[a.id]?.last_message_at || '') || a.name.localeCompare(b.name));

  if (!families.length) return <div className="al al-i">{tl('Enroll a family first. Then you can message them here.')}</div>;
  return (
    <div className="card" style={{ padding: 12 }}>
      <input className="fi" placeholder={tl('Find a family')} value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 8 }}/>
      {list.map(f => {
        const t = byFam[f.id];
        return (
          <button key={f.id} onClick={() => setOpenFam(f)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', background: 'none', border: 'none',
              borderTop: '1px solid var(--border)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)' }}>
            <span style={{ width: 9, height: 9, borderRadius: 9, flexShrink: 0, background: unread(t) ? 'var(--accent)' : 'transparent' }} aria-label={unread(t) ? tl('Unread') : undefined}/>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: unread(t) ? 800 : 600 }}>{f.name}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {t ? `${t.last_from === 'staff' ? `${tl('You')}: ` : ''}${t.last_preview || ''}` : tl('No messages yet')}
              </span>
            </span>
            {t?.last_message_at && <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0 }}>{shortTime(t.last_message_at)}</span>}
          </button>
        );
      })}
    </div>
  );
}

// One conversation. side = 'staff' (daycare view) or 'family' (parent view). Used by both.
export function Thread({ facilityId, family, userId, side, title, onBack }) {
  const tx = useT();     // both sides follow the language
  const [threadId, setThreadId] = useState(null);
  const [data,     setData]     = useState(null);
  const [text,     setText]     = useState('');
  const [sending,  setSending]  = useState(false);
  const [err,      setErr]      = useState(null);
  const bottom = useRef(null);

  const load = useCallback(async () => {
    const { data: t } = await supabase.from('daycare_threads').select('id').eq('facility_id', facilityId).eq('family_id', family.id).maybeSingle();
    if (!t) { setData({ msgs: [], seen: [] }); return; }
    setThreadId(t.id);
    const d = await loadThreadMessages(t.id);
    setData(d);
    if (d.msgs.some(m => m.from_side !== side)) markThreadSeen(t.id);
  }, [facilityId, family.id, side]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 15000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [data?.msgs.length]);

  async function send() {
    if (!text.trim()) return;
    setSending(true); setErr(null);
    const { data: id, error } = await sendMessage(facilityId, family.id, text);
    setSending(false);
    if (error) { setErr(tx(errText(error))); return; }
    setText('');
    notifyMessage({ kind: 'message', messageId: id });
    load();
  }


  // Read receipt: the other side's latest "seen" time
  const otherSeen = (data?.seen || []).filter(s => s.side !== side).map(s => s.last_seen_at).sort().pop();
  const lastMine = [...(data?.msgs || [])].reverse().find(m => m.from_side === side);

  return (
    <div className="card" style={{ padding: 0, display: 'flex', flexDirection: 'column', maxHeight: '75vh' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
        {onBack && <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onBack} aria-label={tx('Back')}>‹</button>}
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600, flex: 1 }}>{title || family.name}</div>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', minHeight: 200 }}>
        {!data ? <div style={{ textAlign: 'center', padding: 20 }}><Spinner size={18}/></div>
          : data.msgs.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text-faint)', textAlign: 'center', padding: 20 }}>
              {side === 'staff' ? tx("No messages yet. Anything you send here goes to {name}'s parents.", { name: family.name }) : tx('No messages yet. Send the daycare a note any time.')}
            </div>
          : data.msgs.map(m => {
            const mine = m.from_side === side;
            return (
              <div key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
                <div style={{ maxWidth: '78%' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-faint)', margin: '0 4px 2px', textAlign: mine ? 'right' : 'left' }}>
                    {m.sender_id === userId ? tx('You') : m.sender_name} · {shortTime(m.created_at)}
                  </div>
                  <div style={{ padding: '8px 12px', borderRadius: 14, fontSize: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                    background: mine ? 'var(--accent)' : 'var(--input-bg)', color: mine ? '#fff' : 'var(--text)',
                    border: mine ? 'none' : '1px solid var(--border)' }}>{m.body}</div>
                  {lastMine?.id === m.id && otherSeen && otherSeen >= m.created_at && (
                    <div style={{ fontSize: 10, color: 'var(--text-faint)', textAlign: 'right', margin: '2px 4px 0' }}>
                      {side === 'staff' ? tx('Seen by the family') : tx('Seen by the daycare')} {shortTime(otherSeen)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        <div ref={bottom}/>
      </div>
      {err && <div className="al al-e" style={{ margin: '0 12px 8px' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, padding: 10, borderTop: '1px solid var(--border)' }}>
        <textarea className="fi" rows={2} maxLength={4000} placeholder={tx('Write a message')} value={text}
          onChange={e => setText(e.target.value)} style={{ flex: 1, resize: 'vertical', marginBottom: 0 }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}/>
        <button className="bp" style={{ alignSelf: 'flex-end' }} onClick={send} disabled={sending || !text.trim()}>{sending ? <Spinner/> : tx('Send')}</button>
      </div>
    </div>
  );
}

// ── Announcements ────────────────────────────────────────────────────────────
function Announcements({ facilityId, userId, manager }) {
  const tl = useT();
  const [rooms,   setRooms]   = useState([]);
  const [items,   setItems]   = useState(null);
  const [stats,   setStats]   = useState({});
  const [title,   setTitle]   = useState('');
  const [body,    setBody]    = useState('');
  const [picked,  setPicked]  = useState([]);      // [] = everyone (director/office only)
  const [important, setImportant] = useState(false);
  const [saving,  setSaving]  = useState(false);
  const [alert,   setAlert]   = useState(null);
  const [del,     setDel]     = useState(null);

  const load = useCallback(async () => {
    const [{ data: rm }, list, st] = await Promise.all([
      supabase.from('classrooms').select('id, name, color').eq('facility_id', facilityId).eq('active', true).order('sort').order('name'),
      loadAnnouncements(facilityId),
      loadAnnouncementStats(facilityId),
    ]);
    setRooms(rm || []); setItems(list); setStats(st);
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);

  async function post() {
    setAlert(null);
    if (!title.trim() || !body.trim()) { setAlert({ t: 'e', m: tl('Add a title and a message.') }); return; }
    if (!manager && !picked.length) { setAlert({ t: 'e', m: tl('Pick the room(s) this is for.') }); return; }
    setSaving(true);
    const { data: id, error } = await postAnnouncement(facilityId, { title, body, rooms: picked, important });
    setSaving(false);
    if (error) { setAlert({ t: 'e', m: errText(error) }); return; }
    notifyMessage({ kind: 'announcement', announcementId: id });
    setTitle(''); setBody(''); setPicked([]); setImportant(false);
    setAlert({ t: 's', m: tl('Posted. Families get an alert.') });
    load();
  }
  async function remove() {
    const { error } = await deleteAnnouncement(del.id);
    setDel(null);
    if (error) setAlert({ t: 'e', m: errText(error) }); else load();
  }

  const roomName = Object.fromEntries(rooms.map(r => [r.id, r.name]));
  const toggle = id => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  return (
    <div>
      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600, marginBottom: 8 }}>{tl('New announcement')}</div>
        {alert && <div className={`al al-${alert.t}`}>{alert.m}</div>}
        <label className="fl">{tl("Who it's for")}</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {manager && <button className="chip" onClick={() => setPicked([])}
            style={!picked.length ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}}>{tl('Everyone')}</button>}
          {rooms.map(r => (
            <button key={r.id} className="chip" onClick={() => toggle(r.id)}
              style={picked.includes(r.id) ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}}>{r.name}</button>
          ))}
        </div>
        <label className="fl">{tl('Title')}</label>
        <input className="fi" maxLength={120} placeholder={tl('e.g. Closed Monday for staff training')} value={title} onChange={e => setTitle(e.target.value)}/>
        <label className="fl">{tl('Message')}</label>
        <textarea className="fi" rows={4} maxLength={5000} value={body} onChange={e => setBody(e.target.value)}/>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '4px 0 12px' }}>
          <input type="checkbox" checked={important} onChange={e => setImportant(e.target.checked)}/> {tl('Important (shows at the top for families until they read it)')}
        </label>
        <button className="bp" onClick={post} disabled={saving}>{saving ? <Spinner/> : tl('Post announcement')}</button>
      </div>

      {!items ? <div style={{ textAlign: 'center', padding: 20 }}><Spinner size={18}/></div>
        : items.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text-faint)', textAlign: 'center' }}>{tl('No announcements yet.')}</div>
        : items.map(a => {
          const s = stats[a.id];
          return (
            <div key={a.id} className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{a.important && '⚠️ '}{a.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
                    {a.classroom_ids?.length ? a.classroom_ids.map(id => roomName[id] || tl('Room')).join(', ') : tl('Everyone')} · {a.created_by_name} · {shortTime(a.created_at)}
                  </div>
                </div>
                {(manager || a.created_by === userId) && (
                  <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setDel(a)}>{tl('Delete')}</button>
                )}
              </div>
              <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', marginTop: 6 }}>{a.body}</div>
              {s && <div style={{ fontSize: 11, fontWeight: 700, marginTop: 8, color: s.families_read >= s.families && s.families ? 'var(--ok-text)' : 'var(--text-faint)' }}>
                {s.families === 1 ? tl('Read by {n} of 1 family', { n: s.families_read }) : tl('Read by {n} of {total} families', { n: s.families_read, total: s.families })}
              </div>}
            </div>
          );
        })}
      <Confirm open={!!del} title={tl('Delete this announcement?')} message={tl("Families won't see it anymore.")} danger
        onConfirm={remove} onCancel={() => setDel(null)}/>
    </div>
  );
}
