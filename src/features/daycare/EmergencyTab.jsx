// Emergency Preparedness: the emergency board (reunification + family updates), requirements
// with citations (45 CFR 98.41 + the daycare's state), the written plan, contacts, the drill
// log and emergency training. Childcare staff use the board, read the plan and log drills;
// the director and office edit everything else.
// The rule paraphrases, plan-section guides and what the daycare writes stay as written;
// the printouts (roster, plan, drill record) stay English.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Confirm } from '../../components/ui/Modal';
import ChildInfoModal from './ChildInfoModal';
import { errText } from './api';
import { localDate } from './enrollment';
import { esc, printWindow } from './learning';
import {
  DRILL_KINDS, drillLabel, EVENT_KINDS, CHILD_STATUS, CONTACT_CATS, catLabel, PLAN_SECTIONS, STATES_BUILT_IN,
  requirements, evaluate, STATE_META, loadEP, seedEP, fmtD, fmtT,
} from './emergency';
import { useT, tc, dateLocale } from '../../lib/i18n';

const small = { fontSize: 11, padding: '4px 9px' };
const inp = { marginBottom: 0, padding: '6px 9px', fontSize: 13 };
const pill = (label, color) => <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
  color, background: `${color}1a`, border: `1px solid ${color}40` }}>{label}</span>;
const H = ({ children, sub }) => (<div style={{ marginBottom: 10 }}><div style={{ fontSize: 15, fontWeight: 700 }}>{children}</div>{sub && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{sub}</div>}</div>);
// Screen dates follow the language (fmtD stays for the English printouts)
const fD = iso => iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const eventLabel = (t, k) => t((EVENT_KINDS.find(x => x[0] === k) || [k, k])[1]);

export default function EmergencyTab({ facility, facilityId, me, manager, userId }) {
  const t = useT();
  const [d, setD] = useState(null);
  const [view, setView] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    let r = await loadEP(facilityId);
    if (manager && !r.error && !r.settings) {
      const { error } = await seedEP(facilityId);
      if (error) setNotice({ t: 'e', m: errText(error) });
      else {
        setNotice({ t: 'i', m: 'seeded' });
        r = await loadEP(facilityId);
      }
    }
    if (r.error) setNotice({ t: 'e', m: errText(r.error) });
    setD(r);
  }, [facilityId, manager]);
  useEffect(() => { load(); }, [load]);

  if (!d) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const open = d.events.find(e => !e.ended_at);
  const reqs = requirements(d, facility?.state).map(r => ({ ...r, st: evaluate(r, d) }));
  const issues = reqs.filter(r => ['overdue', 'missing'].includes(r.st.state)).length;
  const views = [
    { id: 'board', label: open ? `🚨 ${t('Board (open)')}` : `🚨 ${t('Board')}` },
    { id: 'reqs', label: issues ? t('Requirements ({n})', { n: issues }) : t('Requirements') },
    { id: 'plan', label: t('Plan') }, { id: 'contacts', label: t('Contacts') }, { id: 'drills', label: t('Drills') },
    ...(manager ? [{ id: 'training', label: t('Training') }, { id: 'settings', label: t('Settings') }] : []),
  ];
  const cur = view || (open ? 'board' : manager ? 'reqs' : 'board');

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Emergency preparedness')}</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {views.map(v => (
            <button key={v.id} className="chip" onClick={() => { setView(v.id); setNotice(null); }}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: cur === v.id ? 'var(--accent)' : undefined, color: cur === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
        </div>
      </div>
      {open && cur !== 'board' && (
        <button onClick={() => setView('board')} className="al al-e" style={{ width: '100%', textAlign: 'left', cursor: 'pointer', fontWeight: 700 }}>
          🚨 {open.is_drill ? t('Practice in progress: {kind}. Open the board ›', { kind: eventLabel(t, open.kind) }) : t('Emergency in progress: {kind}. Open the board ›', { kind: eventLabel(t, open.kind) })}
        </button>
      )}
      {notice && <div className={`al al-${notice.t}`}>{notice.m === 'seeded' ? t('We added the starter plan sections and the requirements for your state. Start with Plan and Contacts.') : notice.m}</div>}
      {cur === 'board' && <Board event={open} d={d} facility={facility} facilityId={facilityId} onChanged={load} onDrills={() => setView('drills')}/>}
      {cur === 'reqs' && <Requirements reqs={reqs} d={d} facility={facility} facilityId={facilityId} manager={manager} onChanged={load} onGo={setView}/>}
      {cur === 'plan' && <Plan d={d} facility={facility} facilityId={facilityId} manager={manager} onChanged={load}/>}
      {cur === 'contacts' && <Contacts d={d} facilityId={facilityId} manager={manager} onChanged={load}/>}
      {cur === 'drills' && <Drills d={d} facilityId={facilityId} manager={manager} me={me} onChanged={load}/>}
      {cur === 'training' && manager && <Training d={d} reqs={reqs} facilityId={facilityId} onChanged={load}/>}
      {cur === 'settings' && manager && <Settings d={d} facility={facility} facilityId={facilityId} onChanged={load}/>}
    </div>
  );
}

// ── Emergency board ───────────────────────────────────────────────────────────
function Board({ event, d, facility, facilityId, onChanged, onDrills }) {
  const t = useT();
  const [kids, setKids] = useState([]);
  const [rooms, setRooms] = useState({});
  const [msgs, setMsgs] = useState([]);
  const [f, setF] = useState({ kind: 'evacuation', is_drill: false, meet_place: '' });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [info, setInfo] = useState(null);
  const [ending, setEnding] = useState(false);
  const [pick, setPick] = useState({});     // child_id -> picked-up-by text being typed

  const loadBoard = useCallback(async () => {
    if (!event) return;
    const [{ data: k }, { data: r }, { data: m }] = await Promise.all([
      supabase.from('daycare_ep_event_children').select('*').eq('event_id', event.id).order('child_name'),
      supabase.from('classrooms').select('id, name').eq('facility_id', facilityId),
      supabase.from('daycare_ep_messages').select('*').eq('event_id', event.id).order('created_at', { ascending: false }),
    ]);
    const ids = (k || []).map(x => x.child_id);
    const { data: fam } = ids.length ? await supabase.from('children').select('id, family_id').in('id', ids) : { data: [] };
    const famOf = Object.fromEntries((fam || []).map(x => [x.id, x.family_id]));
    setKids((k || []).map(x => ({ ...x, family_id: famOf[x.child_id] || null }))); setRooms(Object.fromEntries((r || []).map(x => [x.id, x.name]))); setMsgs(m || []);
  }, [event, facilityId]);
  useEffect(() => { loadBoard(); }, [loadBoard]);
  useEffect(() => {
    if (!event) return;
    const iv = setInterval(() => { if (document.visibilityState === 'visible') loadBoard(); }, 10000);
    return () => clearInterval(iv);
  }, [event, loadBoard]);

  const meetSection = (d.sections.find(s => s.key === 'meeting')?.body || '').trim();

  async function start(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { error } = await supabase.rpc('daycare_ep_start', { p_facility: facilityId, p_kind: f.kind, p_is_drill: f.is_drill, p_meet_place: f.meet_place });
    setBusy(false);
    if (error) setErr(errText(error)); else onChanged();
  }
  async function setStatus(k, status) {
    setErr('');
    const by = status === 'picked_up' ? (pick[k.child_id] || '').trim() : null;
    if (status === 'picked_up' && !by) { setErr(t('Write who picked up {name}, then tap Picked up.', { name: k.child_name })); return; }
    setKids(list => list.map(x => x.child_id === k.child_id ? { ...x, status, picked_up_by: by } : x));
    const { error } = await supabase.from('daycare_ep_event_children').update({ status, picked_up_by: by })
      .eq('event_id', event.id).eq('child_id', k.child_id);
    if (error) setErr(errText(error));
    loadBoard();
  }
  async function send(e) {
    e.preventDefault(); setErr(''); setOk('');
    if (!text.trim()) return;
    setBusy(true);
    const { data: id, error } = await supabase.rpc('daycare_ep_message', { p_event: event.id, p_body: text.trim() });
    if (error) { setBusy(false); setErr(errText(error)); return; }
    const { data: res, error: fe } = await supabase.functions.invoke('daycare-notify', { body: { kind: 'emergency', messageId: id } });
    setBusy(false);
    if (fe || res?.error) setErr(t('Saved, but sending failed: {why}. Call families if you can.', { why: res?.error || fe?.message || t('try again') }));
    else {
      const sent = res?.sent || 0;
      const who = sent === 1 ? t('Sent to 1 parent') : t('Sent to {n} parents', { n: sent });
      const how = res?.emailed ? (res.emailed === 1 ? t('app + 1 email') : t('app + {n} emails', { n: res.emailed })) : t('app');
      setOk(`${who} (${how}).`);
    }
    setText(''); loadBoard();
  }
  async function end() {
    setEnding(false); setBusy(true);
    const { error } = await supabase.rpc('daycare_ep_end', { p_event: event.id });
    setBusy(false);
    if (error) setErr(errText(error)); else onChanged();
  }

  if (!event) return (
    <div style={{ maxWidth: 640 }}>
      <div className="card" style={{ padding: 16, marginBottom: 12 }}>
        <H sub={t('Loads every child checked in right now so staff can account for each one, record who picked them up, and send updates to families.')}>{t('Start the emergency board')}</H>
        <form onSubmit={start} style={{ display: 'grid', gap: 10 }}>
          <select className="fi" style={inp} value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value }))}>
            {EVENT_KINDS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
          </select>
          <input className="fi" style={inp} maxLength={200} value={f.meet_place} onChange={e => setF(x => ({ ...x, meet_place: e.target.value }))}
            placeholder={t('Where families should come (meeting place), if any')}/>
          {meetSection && <div style={{ fontSize: 11, color: 'var(--text-faint)', whiteSpace: 'pre-wrap' }}>{t("Your plan's meeting places:")} {meetSection.slice(0, 300)}</div>}
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={f.is_drill} onChange={e => setF(x => ({ ...x, is_drill: e.target.checked }))}/> {t('This is a practice run (nothing goes to families)')}
          </label>
          <button className="bp" type="submit" disabled={busy} style={{ background: f.is_drill ? undefined : '#D8513C' }}>
            {busy ? <Spinner size={12}/> : f.is_drill ? t('Start practice') : `🚨 ${t('Start emergency board')}`}</button>
        </form>
        {err && <div className="al al-e" style={{ marginTop: 8 }}>{err}</div>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t("Call 911 first in a real emergency. When the board is closed, it's logged under Drills for the after-action review.")}</div>
      {d.events.filter(e => e.ended_at).slice(0, 5).map(e => (
        <div key={e.id} style={{ fontSize: 12, padding: '6px 0', borderTop: '1px solid var(--border)', marginTop: 6 }}>
          {fD(e.started_at)} · {eventLabel(t, e.kind)}{e.is_drill ? ` (${t('practice')})` : ''} · {e.started_by_name} · {t('ended {time}', { time: fmtT(e.ended_at) })}
        </div>
      ))}
    </div>
  );

  const counts = Object.fromEntries(CHILD_STATUS.map(([s]) => [s, kids.filter(k => k.status === s).length]));
  const byRoom = kids.reduce((g, k) => ((g[k.classroom_id || 'none'] ||= []).push(k), g), {});
  return (
    <div>
      <div className="card" style={{ padding: 14, marginBottom: 12, borderLeft: `4px solid ${event.is_drill ? '#4AA3DF' : '#D8513C'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 16, fontWeight: 800 }}>{event.is_drill ? `${t('Practice')}: ` : '🚨 '}{eventLabel(t, event.kind)}</div>
            <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('Started {time} by {name}', { time: fmtT(event.started_at), name: event.started_by_name })}{event.meet_place ? ` · ${t('Meeting place: {place}', { place: event.meet_place })}` : ''}</div>
          </div>
          <button className="bg" style={small} onClick={() => printRoster(facility, event, kids, rooms)}>🖨️ {t('Roster')}</button>
          <button className="bp" style={small} disabled={busy} onClick={() => setEnding(true)}>{t('End and log it')}</button>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>{t('{n} children:', { n: kids.length })}</span>
          {CHILD_STATUS.map(([s, l, c]) => counts[s] ? <span key={s}>{pill(`${counts[s]} ${t(l).toLowerCase()}`, c)}</span> : null)}
        </div>
      </div>
      {err && <div className="al al-e">{err}</div>}
      {ok && <div className="al al-s">{ok}</div>}
      {!kids.length && <div className="al al-i">{t('No children were checked in when the board started.')}</div>}
      {Object.entries(byRoom).map(([room, list]) => (
        <div key={room} className="card" style={{ padding: '10px 14px', marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{rooms[room] || t('No room')} <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>{list.length}</span></div>
          {list.map(k => {
            const meta = CHILD_STATUS.find(s => s[0] === k.status) || CHILD_STATUS[0];
            return (
              <div key={k.child_id} style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button className="bg" style={{ ...small, fontWeight: 700 }} onClick={() => setInfo({ id: k.child_id, name: k.child_name, family_id: k.family_id })} title={t('Contacts and approved pickups')}>{k.child_name} ⓘ</button>
                  {pill(k.status === 'picked_up' ? t('Picked up by {name}', { name: k.picked_up_by }) : t(meta[1]), meta[2])}
                  <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{fmtT(k.updated_at)} · {k.updated_by_name}</span>
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                  {CHILD_STATUS.filter(s => s[0] !== 'picked_up').map(([s, l, c]) => (
                    <button key={s} className="bg" style={{ ...small, borderColor: k.status === s ? c : undefined, color: k.status === s ? c : undefined, fontWeight: k.status === s ? 800 : 500 }}
                      onClick={() => setStatus(k, s)}>{t(l)}</button>
                  ))}
                  <input className="fi" style={{ ...inp, fontSize: 12, padding: '4px 8px', width: 170 }} maxLength={120} placeholder={t('Picked up by (ID checked)')}
                    value={pick[k.child_id] ?? ''} onChange={e => setPick(p => ({ ...p, [k.child_id]: e.target.value }))}/>
                  <button className="bp" style={small} onClick={() => setStatus(k, 'picked_up')}>{t('Picked up')}</button>
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div className="card" style={{ padding: 14, marginTop: 4 }}>
        <H sub={event.is_drill ? t("Practice runs don't send anything to families.") : t('Goes to the parents of every enrolled child: in the app, as a phone alert, and by email.')}>{t('Update families')}</H>
        {!event.is_drill && (
          <form onSubmit={send} style={{ display: 'grid', gap: 8 }}>
            <textarea className="fi" rows={3} maxLength={600} value={text} onChange={e => setText(e.target.value)} style={{ ...inp, resize: 'vertical' }}
              placeholder={t('Example: We have evacuated to {place}. All children are safe with staff. Please come with your ID; we will release children only to approved pickups.', { place: event.meet_place || t('our meeting place') })}/>
            <button className="bp" type="submit" disabled={busy || !text.trim()} style={{ justifySelf: 'start' }}>{busy ? <Spinner size={12}/> : t('Send to families')}</button>
          </form>
        )}
        {msgs.map(m => <div key={m.id} style={{ fontSize: 12, borderTop: '1px solid var(--border)', padding: '6px 0', whiteSpace: 'pre-wrap' }}><strong>{fmtT(m.created_at)}</strong> · {m.sent_by_name}: {m.body}</div>)}
      </div>
      {info && <ChildInfoModal child={info} facilityId={facilityId} onClose={() => setInfo(null)}/>}
      {ending && <Confirm open title={t('End the board?')} message={`${event.is_drill ? t('It will be closed and logged under Drills as a practice.') : t('It will be closed and logged under Drills as a real event.')}${kids.some(k => k.status === 'missing') ? ` ${t('Some children are still marked missing.')}` : ''}`} onConfirm={end} onCancel={() => setEnding(false)}/>}
    </div>
  );
}

function printRoster(facility, event, kids, rooms) {
  const rows = kids.map(k => `<tr><td>${esc(k.child_name)}</td><td>${esc(rooms[k.classroom_id] || '')}</td><td>${esc((CHILD_STATUS.find(s => s[0] === k.status) || [])[1] || '')}</td><td>${esc(k.picked_up_by || '')}</td><td class="sig"></td></tr>`).join('');
  printWindow(`Roster ${facility?.name || ''}`, 'table{width:100%;border-collapse:collapse;font-size:12px}td,th{border:1px solid #cbd5e1;padding:6px;text-align:left}.sig{width:22%}',
    `<h1>${esc(facility?.name || 'Daycare')}: emergency roster</h1><div class="sub">${esc((EVENT_KINDS.find(k => k[0] === event.kind) || [])[1] || '')}${event.is_drill ? ' (practice)' : ''} · started ${esc(new Date(event.started_at).toLocaleString())}${event.meet_place ? ` · meeting place: ${esc(event.meet_place)}` : ''} · ${kids.length} children</div>
    <table><tr><th>Child</th><th>Room</th><th>Status</th><th>Picked up by</th><th>Signature / ID checked</th></tr>${rows}</table>`);
}

// ── Requirements ──────────────────────────────────────────────────────────────
function Requirements({ reqs, d, facility, facilityId, manager, onChanged, onGo }) {
  const t = useT();
  const [edit, setEdit] = useState(null);       // requirement key being changed
  const [doneFor, setDoneFor] = useState(null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const code = String(facility?.state || '').trim().toUpperCase();
  const stateName = STATES_BUILT_IN[code] || STATES_BUILT_IN[{ MISSOURI: 'MO' }[code]];
  const groups = ['Federal', stateName ? 'Missouri' : null, 'Your own'].filter(Boolean);
  const proofGo = r => {
    const k = String(r.proof).split(':')[0];
    return { section: 'plan', contacts: 'contacts', drill: 'drills', alarm: 'drills', staffdrill: 'drills', training: manager ? 'training' : null }[k] || null;
  };

  return (
    <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12, fontSize: 12, color: 'var(--text-dim)' }}>
        {t('Federal rule:')} <strong>45 CFR 98.41(a)(1)(vii)</strong> {t("(every state's child care standards must cover emergency preparedness).")}{' '}
        {stateName ? <>{t('State rules:')} <strong>{stateName}</strong>, {d.settings?.rule_set === 'home' ? t('family child care homes (5 CSR 25-400)') : t('child care centers (5 CSR 25-500)')}.</>
          : <>{t('Your state ({state}) isn\'t built in yet: add its rules under "Your own".', { state: facility?.state || t('not set') })}</>}
        {' '}{t("Change how often, turn off what doesn't apply, or add your own items. Paraphrased; check the official rules.")}
      </div>
      {err && <div className="al al-e">{err}</div>}
      {groups.map(g => {
        const list = reqs.filter(r => r.group === g);
        if (!list.length && g !== 'Your own') return null;
        return (
          <div key={g} className="card" style={{ padding: '12px 16px 6px', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
              <div style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{g === 'Missouri' ? g : t(g)}</div>
              {g === 'Your own' && manager && <button className="bg" style={small} onClick={() => setAdding(true)}>+ {t('Add an item')}</button>}
            </div>
            {g === 'Your own' && !list.length && !adding && <div style={{ fontSize: 12, color: 'var(--text-faint)', padding: '6px 0 10px' }}>{t('Company policies, insurance or local rules you want to track.')}</div>}
            {list.map(r => {
              const m = STATE_META[r.st.state];
              const go = proofGo(r);
              return (
                <div key={r.key} style={{ borderTop: '1px solid var(--border)', padding: '9px 0' }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    {pill(tc('comp', m.label), m.color)}
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, opacity: r.off ? .55 : 1 }}>{r.title} {r.citation && <span style={{ fontSize: 11, color: 'var(--text-faint)', fontWeight: 500 }}>· {r.citation}</span>}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{r.summary}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 2 }}>
                        {r.st.detail}{r.st.due_on ? ` · ${t('due {date}', { date: fD(r.st.due_on) })}` : ''}{r.frequency ? ` · ${r.frequency === 1 ? t('every month') : t('every {n} months', { n: r.frequency })}` : ''}{r.note ? ` · ${t('Note:')} ${r.note}` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {go && <button className="bg" style={small} onClick={() => onGo(go)}>{t('Open')}</button>}
                      {manager && r.proof !== 'info' && !r.off && <button className="bg" style={small} onClick={() => setDoneFor(r)}>{t('Mark done')}</button>}
                      {manager && <button className="bg" style={small} onClick={() => setEdit(edit === r.key ? null : r.key)}>{t('Change')}</button>}
                    </div>
                  </div>
                  {edit === r.key && <ReqEdit r={r} facilityId={facilityId} onDone={() => { setEdit(null); onChanged(); }} setErr={setErr}/>}
                  {doneFor?.key === r.key && <DoneOn r={r} d={d} facilityId={facilityId} onDone={() => { setDoneFor(null); onChanged(); }} setErr={setErr}/>}
                </div>
              );
            })}
            {g === 'Your own' && adding && <ReqEdit r={null} facilityId={facilityId} onDone={() => { setAdding(false); onChanged(); }} setErr={setErr}/>}
          </div>
        );
      })}
    </div>
  );
}

function ReqEdit({ r, facilityId, onDone, setErr }) {
  const t = useT();
  const isNew = !r;
  const [f, setF] = useState({ title: r?.title || '', citation: r?.citation || '', summary: r?.summary || '',
    frequency: r?.frequency ?? '', off: !!r?.off, note: r?.note || '' });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  async function save(e) {
    e.preventDefault(); setErr('');
    const freq = f.frequency === '' ? null : Number(f.frequency);
    if (freq !== null && !(freq >= 1 && freq <= 60)) { setErr(t('How often must be 1 to 60 months.')); return; }
    if ((isNew || r?.custom) && !f.title.trim()) { setErr(t('Add a title.')); return; }
    setBusy(true);
    const row = isNew || r.custom
      ? { facility_id: facilityId, key: r?.key || `own_${Date.now().toString(36)}`, custom: true, title: f.title.trim(), citation: f.citation.trim() || null,
          summary: f.summary.trim() || null, frequency_months: freq, off: f.off, note: f.note.trim() || null }
      : { facility_id: facilityId, key: r.key, custom: false, frequency_months: freq, off: f.off, note: f.note.trim() || null };
    const { error } = await supabase.from('daycare_ep_reqs').upsert(row, { onConflict: 'facility_id,key' });
    setBusy(false);
    if (error) setErr(errText(error)); else onDone();
  }
  async function remove() {
    const { error } = await supabase.from('daycare_ep_reqs').delete().eq('id', r.rowId);
    if (error) setErr(errText(error)); else onDone();
  }
  const longer = r?.builtIn && r.defaultFrequency && f.frequency !== '' && Number(f.frequency) > r.defaultFrequency;
  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 8, padding: '10px 0 4px' }}>
      {(isNew || r?.custom) && <>
        <input className="fi" style={inp} maxLength={150} value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} placeholder={t('Title')}/>
        <input className="fi" style={inp} maxLength={100} value={f.citation} onChange={e => setF(x => ({ ...x, citation: e.target.value }))} placeholder={t('Rule or source (optional)')}/>
        <textarea className="fi" rows={2} style={inp} maxLength={1000} value={f.summary} onChange={e => setF(x => ({ ...x, summary: e.target.value }))} placeholder={t('What it requires')}/>
      </>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <label style={{ fontSize: 12 }}>{t('Every')} <input className="fi" type="number" min="1" max="60" value={f.frequency} onChange={e => setF(x => ({ ...x, frequency: e.target.value }))}
          style={{ ...inp, width: 70, display: 'inline-block' }}/> {t('months')} {r?.builtIn ? '' : t('(blank = once)')}</label>
        <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={f.off} onChange={e => setF(x => ({ ...x, off: e.target.checked }))}/> {t("Doesn't apply here")}</label>
      </div>
      {longer && <div className="al al-i" style={{ margin: 0 }}>{r.defaultFrequency === 1
        ? t("Longer than the rule's 1 month. Only do this if your state or inspector allows it.")
        : t("Longer than the rule's {n} months. Only do this if your state or inspector allows it.", { n: r.defaultFrequency })}</div>}
      <input className="fi" style={inp} maxLength={500} value={f.note} onChange={e => setF(x => ({ ...x, note: e.target.value }))} placeholder={t('Note (optional)')}/>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="bp" style={small} disabled={busy} type="submit">{busy ? <Spinner size={10}/> : t('Save')}</button>
        <button className="bg" style={small} type="button" onClick={onDone}>{t('Cancel')}</button>
        {r?.custom && <button className="bg" style={small} type="button" onClick={() => setDel(true)}>{t('Delete')}</button>}
        {r?.builtIn && r.rowId && <button className="bg" style={small} type="button" onClick={remove}>{t("Back to the rule's default")}</button>}
      </div>
      {del && <Confirm open danger title={t('Delete this item?')} message={t('"{name}" and its settings will be removed. Its done-on entries stay in the history.', { name: r.title })}
        onConfirm={() => { setDel(false); remove(); }} onCancel={() => setDel(false)}/>}
    </form>
  );
}

function DoneOn({ r, d, facilityId, onDone, setErr }) {
  const t = useT();
  const [f, setF] = useState({ done_on: localDate(), note: '' });
  const [busy, setBusy] = useState(false);
  const history = d.attests.filter(a => a.req_key === r.key);
  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { error } = await supabase.from('daycare_ep_attests').insert({ facility_id: facilityId, req_key: r.key, done_on: f.done_on, note: f.note.trim() || null });
    setBusy(false);
    if (error) setErr(errText(error)); else onDone();
  }
  async function remove(id) {
    const { error } = await supabase.from('daycare_ep_attests').delete().eq('id', id);
    if (error) setErr(errText(error)); else onDone();
  }
  return (
    <div style={{ padding: '8px 0 4px' }}>
      <form onSubmit={save} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="fi" type="date" style={{ ...inp, width: 'auto' }} value={f.done_on} max={localDate()} onChange={e => setF(x => ({ ...x, done_on: e.target.value }))}/>
        <input className="fi" style={{ ...inp, flex: 1, minWidth: 180 }} maxLength={500} value={f.note} onChange={e => setF(x => ({ ...x, note: e.target.value }))} placeholder={t('Where the proof is kept (optional)')}/>
        <button className="bp" style={small} disabled={busy}>{busy ? <Spinner size={10}/> : t('Save')}</button>
        <button className="bg" style={small} type="button" onClick={onDone}>{t('Close')}</button>
      </form>
      {history.map(a => (
        <div key={a.id} style={{ fontSize: 11, color: 'var(--text-faint)', paddingTop: 4 }}>
          {fD(a.done_on)} · {a.logged_by_name}{a.note ? ` · ${a.note}` : ''} <button className="bg" style={{ ...small, padding: '1px 6px' }} onClick={() => remove(a.id)} aria-label={t('Remove')}>✕</button>
        </div>
      ))}
    </div>
  );
}

// ── Plan ──────────────────────────────────────────────────────────────────────
function Plan({ d, facility, facilityId, manager, onChanged }) {
  const t = useT();
  const [editing, setEditing] = useState(null);   // section id or 'new'
  const [f, setF] = useState({ title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [del, setDel] = useState(null);
  const guide = key => PLAN_SECTIONS.find(p => p.key === key)?.guide;
  const begin = s => { setEditing(s ? s.id : 'new'); setF({ title: s?.title || '', body: s?.body || '' }); setErr(''); };
  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.title.trim()) { setErr(t('Add a title.')); return; }
    setBusy(true);
    const { error } = editing === 'new'
      ? await supabase.from('daycare_ep_sections').insert({ facility_id: facilityId, key: `own_${Date.now().toString(36)}`, title: f.title.trim(), body: f.body.trim() || null, sort: 100 + d.sections.length })
      : await supabase.from('daycare_ep_sections').update({ title: f.title.trim(), body: f.body.trim() || null }).eq('id', editing);
    setBusy(false);
    if (error) setErr(errText(error)); else { setEditing(null); onChanged(); }
  }
  async function remove(s) {
    setDel(null);
    const { error } = await supabase.from('daycare_ep_sections').delete().eq('id', s.id);
    if (error) setErr(errText(error)); else onChanged();
  }
  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        <button className="bg" style={small} onClick={() => printPlan(facility, d)}>🖨️ {t('Print the plan')}</button>
        {manager && <button className="bg" style={small} onClick={() => begin(null)}>+ {t('Add a section')}</button>}
        <span style={{ fontSize: 11, color: 'var(--text-faint)', alignSelf: 'center' }}>{t('Missouri: keep a copy in the office and in every child-care room.')}</span>
      </div>
      {err && <div className="al al-e">{err}</div>}
      {editing === 'new' && <SectionForm f={f} setF={setF} save={save} busy={busy} cancel={() => setEditing(null)}/>}
      {!d.sections.length && <div className="al al-i">{t('No plan yet.')} {manager ? t('Add a section to start.') : t("Your director hasn't written it yet.")}</div>}
      {d.sections.map(s => (
        <div key={s.id} className="card" style={{ padding: '12px 16px', marginBottom: 10 }}>
          {editing === s.id ? <SectionForm f={f} setF={setF} save={save} busy={busy} cancel={() => setEditing(null)} guide={guide(s.key)}/> : <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{s.title}</div>
                {s.body && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Updated {date} · {name}', { date: fD(s.updated_at), name: s.updated_by_name })}</div>}
              </div>
              {manager && <button className="bg" style={small} onClick={() => begin(s)}>{s.body ? t('Edit') : t('Write')}</button>}
              {manager && <button className="bg" style={small} onClick={() => setDel(s)} aria-label={t('Delete')}>✕</button>}
            </div>
            {s.body ? <div style={{ fontSize: 13, whiteSpace: 'pre-wrap', marginTop: 6 }}>{s.body}</div>
              : <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 6 }}>{guide(s.key) || t('Not written yet.')}</div>}
          </>}
        </div>
      ))}
      {del && <Confirm open danger title={t('Delete this section?')} message={t('"{name}" will be removed from the plan.', { name: del.title })} onConfirm={() => remove(del)} onCancel={() => setDel(null)}/>}
    </div>
  );
}
function SectionForm({ f, setF, save, busy, cancel, guide }) {
  const t = useT();
  return (
    <form onSubmit={save} style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
      <input className="fi" style={inp} maxLength={150} value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} placeholder={t('Section title')}/>
      {guide && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{guide}</div>}
      <textarea className="fi" rows={8} maxLength={20000} style={{ ...inp, resize: 'vertical' }} value={f.body} onChange={e => setF(x => ({ ...x, body: e.target.value }))}/>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="bp" style={small} disabled={busy}>{busy ? <Spinner size={10}/> : t('Save')}</button>
        <button className="bg" style={small} type="button" onClick={cancel}>{t('Cancel')}</button>
      </div>
    </form>
  );
}
function printPlan(facility, d) {
  const secs = d.sections.map(s => `<h2>${esc(s.title)}</h2><div class="b">${s.body ? esc(s.body) : '<i>Not written yet.</i>'}</div>`).join('');
  const contacts = d.contacts.map(c => `<tr><td>${esc(catLabel(c.category))}</td><td>${esc(c.name)}</td><td>${esc(c.phone || '')}</td><td>${esc(c.notes || '')}</td></tr>`).join('');
  printWindow(`Emergency plan ${facility?.name || ''}`, 'h2{font-size:15px;margin:18px 0 4px;border-bottom:1px solid #cbd5e1}.b{white-space:pre-wrap;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{border:1px solid #cbd5e1;padding:5px;text-align:left}',
    `<h1>${esc(facility?.name || 'Daycare')}: emergency plan</h1><div class="sub">${esc([facility?.address_line1, facility?.city, facility?.state].filter(Boolean).join(', '))}${facility?.phone ? ` · ${esc(facility.phone)}` : ''} · printed ${esc(new Date().toLocaleDateString())}</div>
    <h2>Emergency contacts</h2>${contacts ? `<table><tr><th>Type</th><th>Name</th><th>Phone</th><th>Notes</th></tr>${contacts}</table>` : '<i>None listed.</i>'}${secs}`);
}

// ── Contacts ──────────────────────────────────────────────────────────────────
function Contacts({ d, facilityId, manager, onChanged }) {
  const t = useT();
  const blank = { category: 'fire', name: '', phone: '', notes: '' };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function add(e) {
    e.preventDefault(); setErr('');
    if (!f.name.trim()) { setErr(t('Add a name.')); return; }
    setBusy(true);
    const { error } = await supabase.from('daycare_ep_contacts').insert({ facility_id: facilityId, category: f.category, name: f.name.trim(),
      phone: f.phone.trim() || null, notes: f.notes.trim() || null, sort: d.contacts.length + 1 });
    setBusy(false);
    if (error) setErr(errText(error)); else { setF(blank); onChanged(); }
  }
  async function remove(id) {
    const { error } = await supabase.from('daycare_ep_contacts').delete().eq('id', id);
    if (error) setErr(errText(error)); else onChanged();
  }
  return (
    <div style={{ maxWidth: 760 }}>
      <div className="card" style={{ padding: '10px 16px', marginBottom: 12 }}>
        {!d.contacts.length && <div style={{ fontSize: 12, color: 'var(--text-faint)', padding: '6px 0' }}>{t('No contacts yet. Missouri expects fire, police, ambulance, poison control and licensing at least.')}</div>}
        {d.contacts.map(c => (
          <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '8px 0', fontSize: 13, flexWrap: 'wrap' }}>
            <span style={{ minWidth: 150, color: 'var(--text-faint)', fontSize: 12 }}>{t(catLabel(c.category))}</span>
            <strong style={{ flex: 1, minWidth: 120 }}>{c.name}</strong>
            {c.phone && <a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`}>{c.phone}</a>}
            {c.notes && <span style={{ fontSize: 11, color: 'var(--text-faint)', width: '100%' }}>{c.notes}</span>}
            {manager && <button className="bg" style={small} onClick={() => remove(c.id)} aria-label={t('Remove')}>✕</button>}
          </div>
        ))}
      </div>
      {manager && (
        <form onSubmit={add} className="card" style={{ padding: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select className="fi" style={{ ...inp, width: 'auto' }} value={f.category} onChange={e => setF(x => ({ ...x, category: e.target.value }))}>
            {CONTACT_CATS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
          </select>
          <input className="fi" style={{ ...inp, flex: 2, minWidth: 150 }} maxLength={120} value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} placeholder={t('Name')}/>
          <input className="fi" style={{ ...inp, width: 140 }} maxLength={40} value={f.phone} onChange={e => setF(x => ({ ...x, phone: e.target.value }))} placeholder={t('Phone')}/>
          <input className="fi" style={{ ...inp, flex: 2, minWidth: 150 }} maxLength={300} value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder={t('Notes')}/>
          <button className="bp" style={small} disabled={busy}>{busy ? <Spinner size={10}/> : t('Add')}</button>
        </form>
      )}
      {err && <div className="al al-e" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}

// ── Drills ────────────────────────────────────────────────────────────────────
function Drills({ d, facilityId, manager, me, onChanged }) {
  const t = useT();
  const care = d.staff.filter(s => ['director', 'office', 'teacher'].includes(s.role));
  const blank = { id: null, drill_on: localDate(), drill_time: '', kind: 'fire', unannounced: false, alarm_used: true, mins: '', secs: '',
    children_present: '', staff_ids: me?.id ? [me.id] : [], notes: '', went_well: '', improve: '', actual: false };
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [del, setDel] = useState(null);
  const begin = x => setF(x ? { ...blank, ...x, drill_time: (x.drill_time || '').slice(0, 5), mins: x.evac_seconds != null ? Math.floor(x.evac_seconds / 60) : '',
    secs: x.evac_seconds != null ? x.evac_seconds % 60 : '', children_present: x.children_present ?? '', notes: x.notes || '', went_well: x.went_well || '', improve: x.improve || '' } : blank);
  async function save(e) {
    e.preventDefault(); setErr('');
    const evac = f.mins === '' && f.secs === '' ? null : Number(f.mins || 0) * 60 + Number(f.secs || 0);
    const row = { facility_id: facilityId, drill_on: f.drill_on, drill_time: f.drill_time || null, kind: f.kind, unannounced: f.unannounced,
      alarm_used: f.alarm_used, evac_seconds: evac, children_present: f.children_present === '' ? null : Number(f.children_present),
      staff_ids: f.staff_ids, notes: f.notes.trim() || null, went_well: f.went_well.trim() || null, improve: f.improve.trim() || null, actual: f.actual };
    setBusy(true);
    const { error } = f.id ? await supabase.from('daycare_ep_drills').update(row).eq('id', f.id) : await supabase.from('daycare_ep_drills').insert(row);
    setBusy(false);
    if (error) setErr(errText(error)); else { setF(null); onChanged(); }
  }
  async function remove(x) {
    setDel(null);
    const { error } = await supabase.from('daycare_ep_drills').delete().eq('id', x.id);
    if (error) setErr(errText(error)); else onChanged();
  }
  const name = id => (d.staff.find(s => s.id === id)?.name || t('Staff')).split(' ')[0];
  const mmss = s => s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  return (
    <div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        {!f && <button className="bp" style={small} onClick={() => begin(null)}>+ {t('Log a drill')}</button>}
        <button className="bg" style={small} onClick={() => printDrills(d)}>🖨️ {t('Drill record')}</button>
        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Missouri: a fire drill every month and a disaster drill (including tornado) every 3 months, with date, type, time to evacuate and children present.')}</span>
      </div>
      {err && <div className="al al-e">{err}</div>}
      {f && (
        <form onSubmit={save} className="card" style={{ padding: 14, marginBottom: 12, display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="fi" type="date" max={localDate()} style={{ ...inp, width: 'auto' }} value={f.drill_on} onChange={e => setF(x => ({ ...x, drill_on: e.target.value }))}/>
            <input className="fi" type="time" style={{ ...inp, width: 'auto' }} value={f.drill_time} onChange={e => setF(x => ({ ...x, drill_time: e.target.value }))}/>
            <select className="fi" style={{ ...inp, width: 'auto' }} value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value }))}>
              {DRILL_KINDS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
            </select>
            <label style={{ fontSize: 12 }}>{t('Time to evacuate')} <input className="fi" type="number" min="0" max="120" style={{ ...inp, width: 60, display: 'inline-block' }} value={f.mins} onChange={e => setF(x => ({ ...x, mins: e.target.value }))}/> {t('min')}
              <input className="fi" type="number" min="0" max="59" style={{ ...inp, width: 60, display: 'inline-block', marginLeft: 4 }} value={f.secs} onChange={e => setF(x => ({ ...x, secs: e.target.value }))}/> {t('sec')}</label>
            <label style={{ fontSize: 12 }}>{t('Children')} <input className="fi" type="number" min="0" max="1000" style={{ ...inp, width: 70, display: 'inline-block' }} value={f.children_present} onChange={e => setF(x => ({ ...x, children_present: e.target.value }))}/></label>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12 }}>
            {f.kind === 'fire' && <label><input type="checkbox" checked={f.alarm_used} onChange={e => setF(x => ({ ...x, alarm_used: e.target.checked }))}/> {t('Fire alarm sounded')}</label>}
            <label><input type="checkbox" checked={f.unannounced} onChange={e => setF(x => ({ ...x, unannounced: e.target.checked }))}/> {t('Unannounced')}</label>
            <label><input type="checkbox" checked={f.actual} onChange={e => setF(x => ({ ...x, actual: e.target.checked }))}/> {t('A real emergency, not a drill')}</label>
          </div>
          <div style={{ fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{t('Staff who took part')}</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {care.map(s => <label key={s.id}><input type="checkbox" checked={f.staff_ids.includes(s.id)}
                onChange={e => setF(x => ({ ...x, staff_ids: e.target.checked ? [...x.staff_ids, s.id] : x.staff_ids.filter(i => i !== s.id) }))}/> {s.name || s.email}</label>)}
            </div>
          </div>
          <textarea className="fi" rows={2} maxLength={2000} style={inp} value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder={t('What happened')}/>
          <textarea className="fi" rows={2} maxLength={2000} style={inp} value={f.went_well} onChange={e => setF(x => ({ ...x, went_well: e.target.value }))} placeholder={t('What went well')}/>
          <textarea className="fi" rows={2} maxLength={2000} style={inp} value={f.improve} onChange={e => setF(x => ({ ...x, improve: e.target.value }))} placeholder={t('What to improve, and who will do it')}/>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="bp" style={small} disabled={busy}>{busy ? <Spinner size={10}/> : t('Save')}</button>
            <button className="bg" style={small} type="button" onClick={() => setF(null)}>{t('Cancel')}</button>
          </div>
        </form>
      )}
      <div className="card" style={{ padding: '6px 16px' }}>
        {!d.drills.length && <div style={{ fontSize: 12, color: 'var(--text-faint)', padding: '10px 0' }}>{t('No drills logged yet.')}</div>}
        {d.drills.map(x => (
          <div key={x.id} style={{ borderTop: '1px solid var(--border)', padding: '9px 0', fontSize: 13 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong style={{ minWidth: 100 }}>{fD(x.drill_on)}</strong>
              <span>{t(drillLabel(x.kind))}{x.actual ? ` (${t('real event')})` : ''}{x.unannounced ? ` · ${t('unannounced')}` : ''}{x.kind === 'fire' && !x.actual ? (x.alarm_used ? ` · ${t('alarm')}` : ` · ${t('no alarm')}`) : ''}</span>
              {x.evac_seconds != null && <span style={{ color: 'var(--text-faint)' }}>⏱ {mmss(x.evac_seconds)}</span>}
              {x.children_present != null && <span style={{ color: 'var(--text-faint)' }}>👶 {x.children_present}</span>}
              <span style={{ flex: 1 }}/>
              {manager && <button className="bg" style={small} onClick={() => begin(x)}>{x.went_well || x.improve ? t('Edit') : t('Add review')}</button>}
              {manager && <button className="bg" style={small} onClick={() => setDel(x)} aria-label={t('Delete')}>✕</button>}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
              {x.staff_ids?.length ? `${t('Staff:')} ${x.staff_ids.map(name).join(', ')} · ` : ''}{t('Logged by {name}', { name: x.logged_by_name })}
              {x.notes ? ` · ${x.notes}` : ''}{x.improve ? ` · ${t('Improve:')} ${x.improve}` : ''}
            </div>
          </div>
        ))}
      </div>
      {del && <Confirm open danger title={t('Delete this drill?')} message={t('The {kind} drill on {date} will be removed from the record.', { kind: t(drillLabel(del.kind)).toLowerCase(), date: fD(del.drill_on) })}
        onConfirm={() => remove(del)} onCancel={() => setDel(null)}/>}
    </div>
  );
}
function printDrills(d) {
  const name = id => d.staff.find(s => s.id === id)?.name || '';
  const rows = d.drills.map(x => `<tr><td>${esc(x.drill_on)}</td><td>${esc((x.drill_time || '').slice(0, 5))}</td><td>${esc(drillLabel(x.kind))}${x.actual ? ' (real)' : ''}</td><td>${x.evac_seconds != null ? `${Math.floor(x.evac_seconds / 60)}:${String(x.evac_seconds % 60).padStart(2, '0')}` : ''}</td><td>${x.children_present ?? ''}</td><td>${x.kind === 'fire' ? (x.alarm_used ? 'Yes' : 'No') : ''}</td><td>${esc((x.staff_ids || []).map(name).join(', '))}</td><td>${esc([x.notes, x.improve && 'Improve: ' + x.improve].filter(Boolean).join(' · '))}</td></tr>`).join('');
  printWindow('Drill record', 'table{width:100%;border-collapse:collapse;font-size:11px}td,th{border:1px solid #cbd5e1;padding:5px;text-align:left}',
    `<h1>Drill record</h1><div class="sub">Printed ${esc(new Date().toLocaleDateString())}</div><table><tr><th>Date</th><th>Time</th><th>Type</th><th>Evacuation</th><th>Children</th><th>Alarm</th><th>Staff</th><th>Notes</th></tr>${rows}</table>`);
}

// ── Training ──────────────────────────────────────────────────────────────────
function Training({ d, reqs, facilityId, onChanged }) {
  const t = useT();
  const care = d.staff.filter(s => ['director', 'office', 'teacher'].includes(s.role));
  const months = reqs.find(r => r.key === 'f_train')?.frequency || 12;
  const [f, setF] = useState({ staff_ids: [], taken_on: localDate(), title: t('Emergency preparedness and response'), hours: '1' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const cutoff = (() => { const x = new Date(); x.setMonth(x.getMonth() - months); return localDate(x); })();
  async function add(e) {
    e.preventDefault(); setErr(''); setOk('');
    if (!f.staff_ids.length) { setErr(t('Tick who took the training.')); return; }
    if (!f.title.trim() || !(Number(f.hours) > 0)) { setErr(t('Add a title and the hours.')); return; }
    setBusy(true);
    const { error } = await supabase.from('staff_training').insert(f.staff_ids.map(id => ({ staff_id: id, facility_id: facilityId, taken_on: f.taken_on,
      title: f.title.trim(), hours: Number(f.hours), emergency: true, verified_at: new Date().toISOString() })));
    setBusy(false);
    if (error) setErr(errText(error)); else { setOk(t('Added for {n}. It also counts toward their yearly training hours in Compliance.', { n: f.staff_ids.length })); setF(x => ({ ...x, staff_ids: [] })); onChanged(); }
  }
  return (
    <div style={{ maxWidth: 820 }}>
      <div className="card" style={{ padding: '10px 16px', marginBottom: 12 }}>
        <H sub={t('Emergency training in the last {n} months, and each person\'s most recent drill. Staff can add their own training in Compliance with "Emergency preparedness" ticked.', { n: months })}>{t('Staff')}</H>
        {care.map(s => {
          const tr = d.training.find(x => x.staff_id === s.id && x.emergency);
          const dr = d.drills.find(x => (x.staff_ids || []).includes(s.id));
          const okT = tr && tr.taken_on >= cutoff;
          return (
            <div key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', borderTop: '1px solid var(--border)', padding: '8px 0', fontSize: 13, flexWrap: 'wrap' }}>
              <strong style={{ flex: 1, minWidth: 140 }}>{s.name || s.email}</strong>
              {pill(tr ? t('Trained {date}', { date: fD(tr.taken_on) }) : t('No emergency training'), okT ? STATE_META.ok.color : STATE_META.missing.color)}
              <span style={{ fontSize: 11, color: 'var(--text-faint)', minWidth: 150 }}>{dr ? t('Last drill {date} ({kind})', { date: fD(dr.drill_on), kind: t(drillLabel(dr.kind)).toLowerCase() }) : t('No drills yet')}</span>
            </div>
          );
        })}
      </div>
      <form onSubmit={add} className="card" style={{ padding: 14, display: 'grid', gap: 8 }}>
        <H sub={t('For a session you ran for several people at once.')}>{t('Log group training')}</H>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
          {care.map(s => <label key={s.id}><input type="checkbox" checked={f.staff_ids.includes(s.id)}
            onChange={e => setF(x => ({ ...x, staff_ids: e.target.checked ? [...x.staff_ids, s.id] : x.staff_ids.filter(i => i !== s.id) }))}/> {s.name || s.email}</label>)}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="fi" type="date" max={localDate()} style={{ ...inp, width: 'auto' }} value={f.taken_on} onChange={e => setF(x => ({ ...x, taken_on: e.target.value }))}/>
          <input className="fi" style={{ ...inp, flex: 1, minWidth: 200 }} maxLength={150} value={f.title} onChange={e => setF(x => ({ ...x, title: e.target.value }))} aria-label={t('Course title')}/>
          <input className="fi" type="number" step="0.5" min="0.5" max="40" style={{ ...inp, width: 80 }} value={f.hours} onChange={e => setF(x => ({ ...x, hours: e.target.value }))} aria-label={t('Hours')}/>
          <button className="bp" style={small} disabled={busy}>{busy ? <Spinner size={10}/> : t('Save')}</button>
        </div>
        {err && <div className="al al-e" style={{ margin: 0 }}>{err}</div>}
        {ok && <div className="al al-s" style={{ margin: 0 }}>{ok}</div>}
      </form>
    </div>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────────
function Settings({ d, facility, facilityId, onChanged }) {
  const t = useT();
  const [rule, setRule] = useState(d.settings?.rule_set || 'center');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save() {
    setBusy(true); setErr('');
    const { error } = await supabase.from('daycare_ep_settings').upsert({ facility_id: facilityId, rule_set: rule }, { onConflict: 'facility_id' });
    setBusy(false);
    if (error) setErr(errText(error)); else onChanged();
  }
  return (
    <div className="card" style={{ padding: 16, maxWidth: 560 }}>
      <H sub={t('State: {state} (from the Center tab). Built-in state rules: {list}.', { state: facility?.state || t('not set'), list: Object.values(STATES_BUILT_IN).join(', ') })}>{t('Which rules apply')}</H>
      <select className="fi" style={inp} value={rule} onChange={e => setRule(e.target.value)}>
        <option value="center">{t('Child care center')}</option>
        <option value="home">{t('Family child care home')}</option>
      </select>
      <button className="bp" style={{ ...small, marginTop: 10 }} disabled={busy} onClick={save}>{busy ? <Spinner size={10}/> : t('Save')}</button>
      {err && <div className="al al-e" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}
