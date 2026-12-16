import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { Thread } from './MessagesTab';
import { errText } from './api';
import { useT, t, dateLocale } from '../../lib/i18n';
import {
  loadAnnouncements, loadMyAnnouncementReads, markAnnouncementRead, loadReportReads, respondToReport,
  REACTIONS, shortTime, sendMessage, notifyMessage,
} from './messaging';

// Parent side of daycare messaging: unread counts for the daycare card, the conversation with the
// daycare, announcements, and the reaction/reply under a sent daily report.

export function useParentMessaging(facilityId, familyId, enabled) {
  const [state, setState] = useState(null);   // { userId, unreadMsgs, announcements, unreadAnn, important }
  const load = useCallback(async () => {
    if (!enabled || !familyId) { setState(null); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const [{ data: t }, anns] = await Promise.all([
      supabase.from('daycare_threads').select('id, last_message_at, last_from').eq('facility_id', facilityId).eq('family_id', familyId).maybeSingle(),
      loadAnnouncements(facilityId, 30),
    ]);
    let unreadMsgs = 0;
    if (t && t.last_from === 'staff') {
      const { data: s } = await supabase.from('daycare_thread_seen').select('last_seen_at').eq('thread_id', t.id).eq('user_id', user.id).maybeSingle();
      if (!s || s.last_seen_at < t.last_message_at) unreadMsgs = 1;
    }
    const read = await loadMyAnnouncementReads(anns.map(a => a.id), user.id);
    const unread = anns.filter(a => !read.has(a.id));
    setState({ userId: user.id, unreadMsgs, announcements: anns.length, unreadAnn: unread.length,
               important: unread.filter(a => a.important), hasThread: !!t });
  }, [facilityId, familyId, enabled]);
  useEffect(() => { load(); }, [load]);
  return [state, load];
}

export function ParentMessages({ facility, familyId, userId, onClose }) {
  const t = useT();
  return (
    <Modal open onClose={onClose}>
      <Thread facilityId={facility.id} family={{ id: familyId, name: t('Your family') }} userId={userId} side="family"
        title={`💬 ${facility.name}`}/>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', margin: '8px 2px' }}>
        {t("Your messages go to {daycare}'s director, office and teachers. For an emergency, call the daycare.", { daycare: facility.name })}
      </div>
      <button className="bg full" onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

export function ParentAnnouncements({ facility, onClose }) {
  const t = useT();
  const [items, setItems] = useState(null);
  useEffect(() => {
    (async () => {
      const list = await loadAnnouncements(facility.id, 30);
      setItems(list);
      // Opening the list counts as reading them
      await Promise.all(list.map(a => markAnnouncementRead(a.id)));
    })();
  }, [facility.id]);
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 10 }}>📣 {t('Announcements')}</div>
      {!items ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>
        : items.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('Nothing yet.')}</div>
        : <div style={{ maxHeight: '62vh', overflowY: 'auto' }}>
            {items.map(a => (
              <div key={a.id} className="card" style={{ padding: '12px 14px', marginBottom: 10,
                ...(a.important ? { border: '1px solid rgba(224,160,60,.45)', background: 'rgba(224,160,60,.08)' } : {}) }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{a.important && '⚠️ '}{a.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>{a.created_by_name} · {shortTime(a.created_at)}</div>
                <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{a.body}</div>
              </div>
            ))}
          </div>}
      <button className="bg full" style={{ marginTop: 6 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// Under a sent daily report, for the parent: marks it read, and lets them react or reply.
// A reply also goes into the family's conversation with the daycare, so staff see it
// (and get the new-message alert) instead of it waiting on an old report.
export function ReportResponse({ report, userId, facilityId, familyId, childName, day }) {
  const t = useT();
  const [mine,    setMine]    = useState(null);
  const [reply,   setReply]   = useState('');
  const [editing, setEditing] = useState(false);
  const [err,     setErr]     = useState(null);
  const load = useCallback(async () => {
    const reads = await loadReportReads([report.id]);
    const m = (reads[report.id] || []).find(r => r.user_id === userId) || null;
    setMine(m); setReply(m?.comment || '');
    return m;
  }, [report.id, userId]);

  useEffect(() => {
    (async () => {
      const m = await load();
      if (!m) { await respondToReport(report.id, {}); load(); }   // first look = read
    })();
  }, [load, report.id]);

  async function save(change) {
    setErr(null);
    const { error } = await respondToReport(report.id, change);
    if (error) { setErr(errText(error)); return; }
    const said = (change.comment || '').trim();
    if (said && said !== (mine?.comment || '').trim() && facilityId && familyId) {
      const when = day ? new Date(day + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) : '';
      const { data: id, error: mErr } = await sendMessage(facilityId, familyId,
        `About ${childName || 'my child'}'s daily report${when ? ` (${when})` : ''}:
${said}`.slice(0, 4000));
      if (mErr) setErr(t('Your reply was saved on the report, but it could not be added to Messages:') + ' ' + t(errText(mErr)));
      else notifyMessage({ kind: 'message', messageId: id });
    }
    setEditing(false);
    load();
  }

  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {REACTIONS.map(r => (
          <button key={r} onClick={() => save({ reaction: mine?.reaction === r ? '' : r })} aria-label={`React ${r}`} aria-pressed={mine?.reaction === r}
            style={{ fontSize: 18, padding: '3px 8px', borderRadius: 999, cursor: 'pointer',
              border: `1px solid ${mine?.reaction === r ? 'var(--accent)' : 'var(--border)'}`,
              background: mine?.reaction === r ? 'color-mix(in srgb,var(--accent) 14%,transparent)' : 'var(--input-bg)' }}>{r}</button>
        ))}
        {!editing && <button className="bg" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => setEditing(true)}>{mine?.comment ? t('Edit reply') : t('Reply')}</button>}
      </div>
      {mine?.comment && !editing && (
        <div style={{ fontSize: 12, marginTop: 6, color: 'var(--text-dim)' }}>{t('You replied:')} <span style={{ whiteSpace: 'pre-wrap' }}>{mine.comment}</span></div>
      )}
      {editing && (
        <div style={{ marginTop: 8 }}>
          <textarea className="fi" rows={2} maxLength={1000} placeholder={t('Say thanks or ask a question')} value={reply} onChange={e => setReply(e.target.value)}/>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="bp" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => save({ comment: reply })}>{t('Send reply')}</button>
            <button className="bg" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => { setEditing(false); setReply(mine?.comment || ''); }}>{t('Cancel')}</button>
          </div>
        </div>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// For staff, under a report: who read it, reactions and replies.
export function ReportReadsSummary({ reads = [] }) {
  if (!reads.length) return <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 10 }}>{t('Not read yet.')}</div>;
  return (
    <div style={{ marginBottom: 10, padding: '8px 10px', borderRadius: 10, background: 'var(--input-bg)', border: '1px solid var(--border)' }}>
      {reads.map(r => (
        <div key={r.user_id} style={{ fontSize: 12, padding: '2px 0' }}>
          <b>{r.user_name}</b> {t('read it {time}', { time: shortTime(r.read_at) })}{r.reaction && <> · {r.reaction}</>}
          {r.comment && <div style={{ whiteSpace: 'pre-wrap', color: 'var(--text-dim)', marginTop: 2 }}>“{r.comment}”</div>}
        </div>
      ))}
    </div>
  );
}
