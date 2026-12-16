import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { DAYS, areaOf, levelOf, domainOf, weekStart, weekText, childName } from './learning';
import { addDays } from './enrollment';
import { careKind } from './care';
import { errText } from './api';
import { buildWeekSnapshot, photoUrls, printWeeklyOverview } from './standards';
import { EntryCard } from './Portfolios';
import { plain, locale, useT, tc } from '../../lib/i18n';

const COUNT_KINDS = ['meal', 'bottle', 'nap', 'diaper', 'potty', 'activity'];

// The overview itself (staff preview and parents)
export function WeeklyView({ ov, t = plain }) {
  const s = ov.snapshot || {};
  const [entries, setEntries] = useState([]);
  const [urls, setUrls] = useState({});
  useEffect(() => {
    (async () => {
      const ids = s.entry_ids || [];
      if (!ids.length) { setEntries([]); return; }
      const { data } = await supabase.from('portfolio_entries').select('*').in('id', ids).order('observed_on');
      setEntries(data || []);
      setUrls(await photoUrls((data || []).flatMap(e => e.photo_paths || [])));
    })();
  }, [ov.id, (s.entry_ids || []).join(',')]);   // eslint-disable-line react-hooks/exhaustive-deps

  const counts = COUNT_KINDS.filter(k => s.counts?.[k]).map(k => `${careKind(k).icon} ${t(s.counts[k] === 1 ? `{n} ${careKind(k).label.toLowerCase()}` : `{n} ${careKind(k).label.toLowerCase()}s`, { n: s.counts[k] })}`);
  const loc = t === plain ? [] : locale();
  return (
    <div>
      {ov.note && <div style={{ fontSize: 13, lineHeight: 1.6, whiteSpace: 'pre-wrap', padding: '10px 12px', borderRadius: 10, background: 'var(--input-bg)', borderLeft: '3px solid var(--accent)', marginBottom: 10 }}>{ov.note}</div>}
      <div style={{ fontSize: 13, marginBottom: 8 }}>
        {t(s.days_in === 1 ? '{n} day at daycare' : '{n} days at daycare', { n: s.days_in || 0 })}
        {s.days?.length > 0 && <span style={{ color: 'var(--text-faint)' }}> ({s.days.map(d => new Date(d + 'T12:00:00').toLocaleDateString(loc, { weekday: 'short' })).join(', ')})</span>}
        {counts.length > 0 && <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>{counts.join(' · ')}</div>}
      </div>
      {(s.theme || s.activities?.length > 0) && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>{t('What we did')}{s.theme ? `: ${s.theme}` : ''}</div>
          {DAYS.map(d => {
            const list = (s.activities || []).filter(a => a.day === d.n);
            return list.length ? (
              <div key={d.n} style={{ fontSize: 12, marginBottom: 2 }}>
                <b>{t(d.short)}</b> <span style={{ color: 'var(--text-dim)' }}>{list.map(a => `${areaOf(a.area).icon} ${a.title}`).join(' · ')}</span>
              </div>
            ) : null;
          })}
        </div>
      )}
      {s.skills?.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>{t('Skills we noticed')}</div>
          {s.skills.map((k, i) => {
            const l = levelOf(k.level);
            return (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '3px 0', borderTop: i ? '1px dashed var(--border)' : 'none' }}>
                <span>{domainOf(k.domain).icon} {k.name}</span>
                {l && <span style={{ fontWeight: 700, color: l.color, whiteSpace: 'nowrap' }}>{t(l.label)}</span>}
              </div>
            );
          })}
        </div>
      )}
      {entries.length > 0 && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>{t('From the portfolio')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
            {entries.map(e => <div key={e.id} className="card" style={{ padding: 0, overflow: 'hidden' }}><EntryCard entry={e} urls={urls} t={t}/></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

// Staff: write and send each child's weekly overview
export default function WeeklyOverview({ facility, facilityId, rooms, kids, myRoomId }) {
  const t = useT();
  const [roomId, setRoomId] = useState(() => (rooms.find(r => r.id === myRoomId) || rooms[0])?.id || 'all');
  const [week,   setWeek]   = useState(() => weekStart());
  const [ovs,    setOvs]    = useState(null);
  const [open,   setOpen]   = useState(null);   // child
  const [busy,   setBusy]   = useState(false);
  const [msg,    setMsg]    = useState(null);

  const roomKids = kids.filter(k => roomId === 'all' || k.classroom_id === roomId);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('weekly_overviews').select('*').eq('facility_id', facilityId).eq('week_start', week);
    if (error) console.error('load weekly overviews:', error);
    setOvs(Object.fromEntries((data || []).map(o => [o.child_id, o])));
  }, [facilityId, week]);
  useEffect(() => { setOvs(null); setMsg(null); load(); }, [load]);

  async function prepareAll() {
    setBusy(true); setMsg(null);
    let n = 0;
    try {
      for (const k of roomKids.filter(k => !ovs[k.id])) {
        const snapshot = await buildWeekSnapshot({ facilityId, child: k, roomId: k.classroom_id, week });
        const { error } = await supabase.from('weekly_overviews').insert({ facility_id: facilityId, child_id: k.id, classroom_id: k.classroom_id || null, week_start: week, snapshot });
        if (error) throw error;
        n++;
      }
      setMsg({ ok: n ? t(n === 1 ? 'Started {n} draft. Open each to add a note, then send.' : 'Started {n} drafts. Open each to add a note, then send.', { n }) : t('Everyone already has one.') });
    } catch (e) { setMsg({ err: errText(e) }); }
    setBusy(false); load();
  }

  const thisWeek = weekStart();
  const sent = roomKids.filter(k => ovs?.[k.id]?.status === 'sent').length;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <select className="fi" value={roomId} onChange={e => setRoomId(e.target.value)} aria-label={t('Classroom')} style={{ width: 'auto', minWidth: 140, marginBottom: 0, padding: '7px 10px' }}>
          {rooms.length > 1 && <option value="all">{t('All rooms')}</option>}
          {rooms.map(r => <option key={r.id} value={r.id}>{r.name}{r.id === myRoomId ? ' ' + t('(my room)') : ''}</option>)}
        </select>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          <button className="bg" style={{ padding: '5px 11px' }} onClick={() => setWeek(w => addDays(w, -7))} aria-label={t('Previous week')}>‹</button>
          <button className="bg" style={{ padding: '5px 10px', fontSize: 12, minWidth: 128 }} onClick={() => setWeek(thisWeek)} disabled={week === thisWeek}>
            {week === thisWeek ? t('This week') : t('Week of {week}', { week: weekText(week) })}
          </button>
          <button className="bg" style={{ padding: '5px 11px' }} onClick={() => setWeek(w => addDays(w, 7))} disabled={week >= thisWeek} aria-label={t('Next week')}>›</button>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{weekText(week)} · {t('{sent} of {total} sent', { sent, total: roomKids.length })}</span>
        {ovs && roomKids.some(k => !ovs[k.id]) && (
          <button className="bg" style={{ marginLeft: 'auto', padding: '5px 12px', fontSize: 12 }} onClick={prepareAll} disabled={busy}>{busy ? <Spinner/> : t('Start drafts for everyone')}</button>
        )}
      </div>
      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}

      {ovs === null ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>
      : !roomKids.length ? <div className="es"><div className="ic">🗞️</div><h3>{t('No children in this room')}</h3></div>
      : (
        <div className="card" style={{ padding: 0 }}>
          {roomKids.map((k, i) => {
            const o = ovs[k.id];
            const st = !o ? { t: t('Not started'), c: 'var(--text-faint)' }
              : o.status === 'draft' ? { t: t('Draft'), c: 'var(--warn-text)' }
              : o.parent_seen_at ? { t: t('✓ Seen by family'), c: 'var(--ok-text)' } : { t: tc('card', 'Sent'), c: 'var(--ok-text)' };
            return (
              <button key={k.id} type="button" onClick={() => setOpen(k)}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', borderTop: i ? '1px solid var(--border)' : 'none', background: 'transparent', color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ fontSize: 20 }}>{k.avatar || '🧒'}</span>
                <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>{childName(k)}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: st.c }}>{st.t}</span>
                <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>{!o ? t('Write') : o.status === 'draft' ? t('Finish') : t('View')} →</span>
              </button>
            );
          })}
        </div>
      )}

      {open && <OverviewModal facility={facility} facilityId={facilityId} child={open} week={week} ov={ovs?.[open.id] || null}
        roomName={rooms.find(r => r.id === open.classroom_id)?.name}
        onClose={() => setOpen(null)} onChanged={m => { if (m) setMsg({ ok: m }); setOpen(null); load(); }}/>}
    </div>
  );
}

function OverviewModal({ facility, facilityId, child, week, ov, roomName, onClose, onChanged }) {
  const t = useT();
  const [snapshot, setSnapshot] = useState(ov?.snapshot || null);
  const [note, setNote] = useState(ov?.note || '');
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState(null);
  const sent = ov?.status === 'sent';

  const rebuild = useCallback(async () => {
    setSnapshot(null);
    setSnapshot(await buildWeekSnapshot({ facilityId, child, roomId: child.classroom_id, week }));
  }, [facilityId, child, week]);
  // Drafts always show the latest week; sent ones stay as sent
  useEffect(() => { if (!sent) rebuild(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  async function save(send) {
    setBusy(true); setErr(null);
    const row = { note: note.trim().slice(0, 2000) || null, snapshot, status: send ? 'sent' : 'draft' };
    const res = ov
      ? await supabase.from('weekly_overviews').update(row).eq('id', ov.id).select('id').single()
      : await supabase.from('weekly_overviews').insert({ ...row, facility_id: facilityId, child_id: child.id, classroom_id: child.classroom_id || null, week_start: week }).select('id').single();
    if (res.error) { setBusy(false); setErr(errText(res.error)); return; }
    if (send) {
      const { error } = await supabase.functions.invoke('daycare-notify', { body: { kind: 'weekly_overview', overviewId: res.data.id } });
      if (error) console.warn('daycare-notify weekly', error);
    }
    onChanged(send ? t("Sent {name}'s week to the family.", { name: childName(child) }) : t('Draft saved.'));
  }

  async function discard() {
    setBusy(true);
    const { error } = await supabase.from('weekly_overviews').delete().eq('id', ov.id);
    if (error) { setBusy(false); setErr(errText(error)); return; }
    onChanged(t('Draft deleted.'));
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t("{name}'s week", { name: childName(child) })}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>
        {weekText(week)}{roomName ? ` · ${roomName}` : ''}{sent ? ` · ${t('Sent by {name}', { name: ov.sent_by_name || t('staff') })}${ov.parent_seen_at ? ` · ${t('seen by the family')}` : ''}` : ''}
      </div>
      {!sent && (
        <>
          <label className="fl">{t('A note to the family')}</label>
          <textarea className="fi" rows={4} value={note} onChange={e => setNote(e.target.value)} maxLength={2000}
            placeholder={t('e.g. Emma loved our pumpkin week! She counted seeds up to 15 and told everyone about her trip to the farm.')}/>
        </>
      )}
      {snapshot === null ? <div style={{ textAlign: 'center', padding: 24 }}><Spinner size={20}/></div>
        : <WeeklyView ov={{ ...(ov || {}), id: ov?.id || 'new', note: sent ? ov.note : null, snapshot }} t={t}/>}
      {!sent && snapshot?.unshared_entries > 0 && (
        <div className="al al-w" style={{ marginTop: 10 }}>
          {t(snapshot.unshared_entries === 1
            ? "{n} portfolio entry from this week isn't shared, so it's left out. Share it under Portfolios, then refresh."
            : "{n} portfolio entries from this week aren't shared, so they're left out. Share them under Portfolios, then refresh.", { n: snapshot.unshared_entries })}
        </div>
      )}
      {err && <div className="al al-e" style={{ marginTop: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        {!sent && <button className="bp" style={{ flex: 1, minWidth: 150 }} onClick={() => save(true)} disabled={busy || !snapshot}>{busy ? <Spinner/> : t('Send to family')}</button>}
        {!sent && <button className="bg" onClick={() => save(false)} disabled={busy || !snapshot}>{t('Save draft')}</button>}
        {!sent && <button className="bg" onClick={rebuild} disabled={busy || !snapshot}>↻ {t('Refresh')}</button>}
        {sent && <button className="bg" onClick={() => printWeeklyOverview(ov, child, facility?.name, roomName)}>🖨 {t('Print')}</button>}
        {ov && !sent && <button className="bd" style={{ padding: '8px 14px' }} onClick={discard} disabled={busy}>{t('Delete')}</button>}
        <button className="bg" onClick={onClose} disabled={busy}>{t('Close')}</button>
      </div>
    </Modal>
  );
}
