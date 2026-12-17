import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Modal as BaseModal, Confirm } from '../../components/ui/Modal';
import { errText, roleLabel } from './api';
import { shortTime } from './messaging';
import { useT } from '../../lib/i18n';

function Modal({ open, onClose, title, children }) {
  return (
    <BaseModal open={open} onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 12 }}>{title}</div>
      {children}
    </BaseModal>
  );
}

// Team chat: staff-to-staff messages inside the daycare (20261226_daycare_staff_chat.sql).
// "All staff", direct messages and named groups. Everyone on staff can use it, cook and housekeeper too.
// Only the people in a chat can read it.

export async function loadStaffUnread(facilityId) {
  const { data } = await supabase.rpc('staff_chat_unread', { p_facility: facilityId });
  return data || 0;
}

export default function TeamChatTab({ facilityId, userId, manager, onUnreadChanged }) {
  const t = useT();
  const [chats,   setChats]   = useState(null);
  const [members, setMembers] = useState({});     // chat_id -> [user_id]
  const [staff,   setStaff]   = useState([]);     // active staff with a login
  const [open,    setOpen]    = useState(null);   // chat id
  const [newGrp,  setNewGrp]  = useState(false);
  const [pickDm,  setPickDm]  = useState(false);
  const [alert,   setAlert]   = useState(null);

  const load = useCallback(async () => {
    const { data: allId, error } = await supabase.rpc('staff_chat_all', { p_facility: facilityId });
    if (error) { setAlert(errText(error)); setChats([]); return; }
    const [{ data: cs }, { data: st }] = await Promise.all([
      supabase.from('daycare_staff_chats').select('*').eq('facility_id', facilityId),
      supabase.from('facility_staff').select('user_id, name, email, role').eq('facility_id', facilityId).eq('status', 'active').not('user_id', 'is', null).order('name'),
    ]);
    const ids = (cs || []).map(c => c.id);
    const { data: ms } = ids.length ? await supabase.from('daycare_staff_chat_members').select('chat_id, user_id, last_seen_at').in('chat_id', ids) : { data: [] };
    const byChat = {}, mySeen = {};
    for (const m of ms || []) { (byChat[m.chat_id] ||= []).push(m.user_id); if (m.user_id === userId) mySeen[m.chat_id] = m.last_seen_at; }
    const list = (cs || []).map(c => ({ ...c, mySeen: mySeen[c.id] || null, isAll: c.id === allId }))
      .sort((a, b) => (b.isAll - a.isAll) || (b.last_message_at || b.created_at).localeCompare(a.last_message_at || a.created_at));
    setChats(list); setMembers(byChat); setStaff(st || []);
  }, [facilityId, userId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const iv = setInterval(() => { if (document.visibilityState === 'visible' && !open) load(); }, 30000);
    return () => clearInterval(iv);
  }, [load, open]);

  const nameOf = uid => { const s = staff.find(x => x.user_id === uid); return s ? (s.name || s.email?.split('@')[0] || t('Staff')) : t('Former staff'); };
  const title = c => c.kind === 'all' ? t('All staff') : c.kind === 'group' ? c.name
    : nameOf((members[c.id] || []).find(u => u !== userId));
  const unread = c => c.last_message_at && c.last_sender_id !== userId && (!c.mySeen || c.mySeen < c.last_message_at);

  async function startDirect(uid) {
    setPickDm(false);
    const { data, error } = await supabase.rpc('staff_chat_direct', { p_facility: facilityId, p_user: uid });
    if (error) { setAlert(errText(error)); return; }
    await load(); setOpen(data);
  }

  if (!chats) return <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>;
  const current = open && chats.find(c => c.id === open);
  if (current) return (
    <ChatView chat={current} title={title(current)} userId={userId} manager={manager} staff={staff} memberIds={members[current.id] || []}
      nameOf={nameOf} onBack={() => { setOpen(null); load(); onUnreadChanged?.(); }} onChanged={load}/>
  );

  const others = staff.filter(s => s.user_id !== userId);
  return (
    <div>
      {alert && <div className="al al-e">{alert}</div>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <button className="bp" style={{ fontSize: 13 }} onClick={() => setPickDm(true)}>+ {t('Message someone')}</button>
        <button className="bg" style={{ fontSize: 13 }} onClick={() => others.length ? setNewGrp(true) : setPickDm(true)}>+ {t('New group')}</button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 0 }}>
        {t('For staff only. Families never see these. Only the people in a chat can read it.')}
        {!others.length && ` ${manager ? t('Add staff in the Staff tab to message them here.') : t('Once more staff join, you can message them here.')}`}
      </p>
      <div className="card" style={{ padding: 8 }}>
        {chats.map(c => (
          <button key={c.id} onClick={() => setOpen(c.id)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', background: 'none', border: 'none',
              borderTop: '1px solid var(--border)', cursor: 'pointer', textAlign: 'left', color: 'var(--text)' }}>
            <span style={{ width: 9, height: 9, borderRadius: 9, flexShrink: 0, background: unread(c) ? 'var(--accent)' : 'transparent' }} aria-label={unread(c) ? t('Unread') : undefined}/>
            <span style={{ fontSize: 18 }}>{c.kind === 'all' ? '📢' : c.kind === 'group' ? '👥' : '👤'}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: unread(c) ? 800 : 600 }}>
                {title(c)}{c.kind === 'group' && <span style={{ fontWeight: 500, color: 'var(--text-faint)', fontSize: 12 }}> · {t('{n} people', { n: (members[c.id] || []).length })}</span>}
              </span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {c.last_preview ? `${c.last_sender_id === userId ? `${t('You')}: ` : ''}${c.last_preview}` : c.kind === 'all' ? t('Everyone on staff is in this chat') : t('No messages yet')}
              </span>
            </span>
            {c.last_message_at && <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0 }}>{shortTime(c.last_message_at)}</span>}
          </button>
        ))}
      </div>

      <Modal open={pickDm} onClose={() => setPickDm(false)} title={others.length ? t('Message someone') : t('No one else to message yet')}>
        {!others.length && <>
          <p style={{ fontSize: 14, lineHeight: 1.6, marginTop: 0 }}>
            {t('Nobody else on staff has a littleloop login here yet. Staff show up here once they accept their invite.')}
            {manager ? ` ${t('Invite them in the Staff tab.')}` : ''}
          </p>
          <button className="bg" onClick={() => setPickDm(false)}>{t('OK')}</button>
        </>}
        {others.map(s => (
          <button key={s.user_id} className="bg" onClick={() => startDirect(s.user_id)}
            style={{ width: '100%', textAlign: 'left', marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
            <span>{s.name || s.email}</span><span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t(roleLabel(s.role))}</span>
          </button>
        ))}
      </Modal>
      {newGrp && <GroupModal facilityId={facilityId} staff={others} onClose={() => setNewGrp(false)}
        onCreated={async id => { setNewGrp(false); await load(); setOpen(id); }}/>}
    </div>
  );
}

function GroupModal({ facilityId, staff, onClose, onCreated, chat, existing = [] }) {
  const t = useT();
  const [name,   setName]   = useState(chat?.name || '');
  const [picked, setPicked] = useState([]);
  const [busy,   setBusy]   = useState(false);
  const [err,    setErr]    = useState(null);
  const pickable = staff.filter(s => !existing.includes(s.user_id));
  const toggle = id => setPicked(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);

  async function save() {
    setBusy(true); setErr(null);
    const r = chat
      ? await supabase.rpc('staff_chat_add', { p_chat: chat.id, p_members: picked })
      : await supabase.rpc('staff_chat_group', { p_facility: facilityId, p_name: name, p_members: picked });
    setBusy(false);
    if (r.error) { setErr(errText(r.error)); return; }
    onCreated(chat ? chat.id : r.data);
  }
  return (
    <Modal open onClose={onClose} title={chat ? t('Add people to {name}', { name: chat.name }) : t('New group')}>
      {err && <div className="al al-e">{err}</div>}
      {!chat && <>
        <label className="fl">{t('Group name')}</label>
        <input className="fi" maxLength={60} placeholder={t('e.g. Toddler room, Openers, Kitchen')} value={name} onChange={e => setName(e.target.value)}/>
      </>}
      <label className="fl">{t("Who's in it")}</label>
      {!pickable.length && <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 10 }}>{t('Everyone on staff is already in this group.')}</div>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {pickable.map(s => (
          <button key={s.user_id} type="button" className="chip" onClick={() => toggle(s.user_id)}
            style={picked.includes(s.user_id) ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}}>{s.name || s.email}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" onClick={save} disabled={busy || !picked.length || (!chat && !name.trim())}>{busy ? <Spinner/> : chat ? t('Add') : t('Start group')}</button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function ChatView({ chat, title, userId, manager, staff, memberIds, nameOf, onBack, onChanged }) {
  const t = useT();
  const [msgs,    setMsgs]    = useState(null);
  const [seen,    setSeen]    = useState([]);
  const [text,    setText]    = useState('');
  const [sending, setSending] = useState(false);
  const [err,     setErr]     = useState(null);
  const [adding,  setAdding]  = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const bottom = useRef(null);

  const load = useCallback(async () => {
    const [{ data: m }, { data: s }] = await Promise.all([
      supabase.from('daycare_staff_chat_messages').select('id, sender_id, sender_name, body, removed_at, created_at')
        .eq('chat_id', chat.id).order('created_at', { ascending: false }).limit(300),
      supabase.from('daycare_staff_chat_members').select('user_id, last_seen_at').eq('chat_id', chat.id),
    ]);
    setMsgs((m || []).reverse()); setSeen(s || []);
    supabase.rpc('staff_chat_seen', { p_chat: chat.id });
  }, [chat.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const iv = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10000);
    return () => clearInterval(iv);
  }, [load]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length]);

  async function send() {
    if (!text.trim()) return;
    setSending(true); setErr(null);
    const { error } = await supabase.rpc('staff_chat_send', { p_chat: chat.id, p_body: text });
    setSending(false);
    if (error) { setErr(errText(error)); return; }
    setText(''); load();
  }
  async function remove() {
    const { error } = await supabase.rpc('staff_chat_remove', { p_message: removing.id });
    setRemoving(null);
    if (error) setErr(errText(error)); else load();
  }
  async function leave() {
    const { error } = await supabase.rpc('staff_chat_leave', { p_chat: chat.id });
    setLeaving(false);
    if (error) setErr(errText(error)); else onBack();
  }
  async function rename() {
    const { error } = await supabase.rpc('staff_chat_rename', { p_chat: chat.id, p_name: renaming });
    if (error) { setErr(errText(error)); return; }
    setRenaming(null); onChanged();
  }

  // "Seen by" under my latest message: everyone else whose last-seen is after it
  const lastMine = [...(msgs || [])].reverse().find(m => m.sender_id === userId && !m.removed_at);
  const seenBy = lastMine ? seen.filter(s => s.user_id !== userId && s.last_seen_at && s.last_seen_at >= lastMine.created_at).map(s => nameOf(s.user_id)) : [];
  const people = chat.kind === 'all' ? null : memberIds.map(nameOf);

  return (
    <div className="card" style={{ padding: 0, display: 'flex', flexDirection: 'column', maxHeight: '78vh' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
        <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onBack} aria-label={t('Back')}>‹</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600 }}>{title}</div>
          {people && chat.kind === 'group' && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{people.join(', ')}</div>}
          {chat.kind === 'all' && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Everyone on staff')}</div>}
        </div>
        {chat.kind === 'group' && <>
          <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setAdding(true)}>+ {t('People')}</button>
          <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setRenaming(chat.name)}>{t('Rename')}</button>
          <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setLeaving(true)}>{t('Leave')}</button>
        </>}
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', minHeight: 220 }}>
        {!msgs ? <div style={{ textAlign: 'center', padding: 20 }}><Spinner size={18}/></div>
          : !msgs.length ? <div style={{ fontSize: 13, color: 'var(--text-faint)', textAlign: 'center', padding: 20 }}>
              {chat.kind === 'all' ? t('Post something for the whole staff.') : t('No messages yet. Say hi.')}</div>
          : msgs.map(m => {
            const mine = m.sender_id === userId;
            return (
              <div key={m.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: 8 }}>
                <div style={{ maxWidth: '78%' }}>
                  <div style={{ fontSize: 10, color: 'var(--text-faint)', margin: '0 4px 2px', textAlign: mine ? 'right' : 'left' }}>
                    {mine ? t('You') : m.sender_name} · {shortTime(m.created_at)}
                    {!m.removed_at && (mine || manager) && (
                      <button onClick={() => setRemoving(m)} aria-label={t('Remove message')}
                        style={{ background: 'none', border: 'none', color: 'var(--text-faint)', cursor: 'pointer', fontSize: 10, padding: '0 0 0 6px' }}>{t('Remove')}</button>
                    )}
                  </div>
                  <div style={{ padding: '8px 12px', borderRadius: 14, fontSize: 14, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                    background: m.removed_at ? 'transparent' : mine ? 'var(--accent)' : 'var(--input-bg)',
                    color: m.removed_at ? 'var(--text-faint)' : mine ? '#fff' : 'var(--text)', fontStyle: m.removed_at ? 'italic' : 'normal',
                    border: mine && !m.removed_at ? 'none' : '1px solid var(--border)' }}>{m.removed_at ? t('Message removed') : m.body}</div>
                  {lastMine?.id === m.id && seenBy.length > 0 && (
                    <div style={{ fontSize: 10, color: 'var(--text-faint)', textAlign: 'right', margin: '2px 4px 0' }}>
                      {t('Seen by {names}', { names: seenBy.length > 3 ? `${seenBy.slice(0, 3).join(', ')} +${seenBy.length - 3}` : seenBy.join(', ') })}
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
        <textarea className="fi" rows={2} maxLength={4000} placeholder={t('Write a message')} value={text}
          onChange={e => setText(e.target.value)} style={{ flex: 1, resize: 'vertical', marginBottom: 0 }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}/>
        <button className="bp" style={{ alignSelf: 'flex-end' }} onClick={send} disabled={sending || !text.trim()}>{sending ? <Spinner/> : t('Send')}</button>
      </div>

      {adding && <GroupModal chat={chat} staff={staff} existing={memberIds} onClose={() => setAdding(false)}
        onCreated={() => { setAdding(false); onChanged(); }}/>}
      <Modal open={renaming !== null} onClose={() => setRenaming(null)} title={t('Rename group')}>
        <input className="fi" maxLength={60} value={renaming || ''} onChange={e => setRenaming(e.target.value)}/>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="bp" onClick={rename} disabled={!renaming?.trim()}>{t('Save')}</button>
          <button className="bg" onClick={() => setRenaming(null)}>{t('Cancel')}</button>
        </div>
      </Modal>
      <Confirm open={leaving} title={t('Leave {name}?', { name: chat.name })} message={t("You won't see this group's messages anymore unless someone adds you back.")}
        onConfirm={leave} onCancel={() => setLeaving(false)}/>
      <Confirm open={!!removing} title={t('Remove this message?')} message={t('It will show as "Message removed" for everyone.')} danger
        onConfirm={remove} onCancel={() => setRemoving(null)}/>
    </div>
  );
}
