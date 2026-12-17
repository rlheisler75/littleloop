// Families tab → Enrollment and Waitlist (director and office only).
// One list of prospective families: tour requests and applications from the public page, plus
// families staff add after a call. Stages run New → … → Enrolled; "Enroll" fills in the regular
// enrollment form so nothing is typed twice. Waitlist is per room, priority first, then oldest.
import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { useT } from '../../lib/i18n';
import { errText, dayText } from './api';
import { EnrollFamilyModal } from './DaycareFamilies';
import {
  STAGES, stageOf, OPEN_STAGES, KIND_LABEL, loadLeads, loadRoomFill, updateLead, emailSpotOffer,
  waitlistOrder, ageOn, money, daysSince, addDaysIso,
} from './pipeline';

const kidsOf = l => Array.isArray(l.children) && l.children.length ? l.children
  : l.child_age ? [{ name: '', label: l.child_age }] : [];

function KidsLine({ lead, onDate }) {
  const t = useT();
  const kids = kidsOf(lead);
  if (!kids.length) return null;
  return (
    <div style={{ fontSize: 13, marginBottom: 6 }}>
      {kids.map((c, i) => (
        <span key={i} style={{ marginRight: 12, whiteSpace: 'nowrap' }}>
          🧒 {c.label || <><b>{c.name}</b>{c.dob ? ` · ${onDate ? t('{age} at start', { age: ageOn(c.dob, onDate) }) : ageOn(c.dob, onDate)}` : ''}{c.room ? ` · ${t('wants {room}', { room: c.room })}` : ''}</>}
        </span>
      ))}
    </div>
  );
}

function FeeRow({ lead, facilityId, onSaved }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err,  setErr]  = useState('');
  const [note, setNote] = useState(null);   // null = closed; string = asking for a note before waive/paid
  const [to,   setTo]   = useState(null);
  if (!lead.fee_status || lead.fee_status === 'none') return null;
  const color = { due: '#D4A23A', paid: '#5DBB8A', waived: '#8A9BB0' }[lead.fee_status];
  const label = { due: 'Due', paid: 'Paid', waived: 'Waived' }[lead.fee_status];

  async function copyPayLink() {
    setBusy(true); setErr(''); setCopied(false);
    const [{ data: row, error }, { data: card }] = await Promise.all([
      supabase.from('facility_inquiries').select('fee_pay_token, lang').eq('id', lead.id).maybeSingle(),
      supabase.rpc('daycare_takes_card', { p_facility: facilityId }),
    ]);
    setBusy(false);
    if (error || !row?.fee_pay_token) { setErr(t("Couldn't get the pay link. Please try again.")); return; }
    if (!card) { setErr(t('Turn on online card payments under Billing first, then families can pay this fee by card.')); return; }
    const url = `${window.location.origin}/?appfee=${row.fee_pay_token}${row.lang === 'es' ? '&lang=es' : ''}`;
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { window.prompt(t('Copy this pay link:'), url); }
  }

  async function set(status, feeNote) {
    setBusy(true); setErr('');
    const { data, error } = await updateLead(lead.id, { fee_status: status, fee_note: feeNote?.trim() || null });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setNote(null); setTo(null);
    onSaved(data);
  }

  return (
    <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--input-bg)', border: '1px solid var(--border)', marginBottom: 8, fontSize: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span>{t('Application fee')} <b>{money(lead.fee_amount)}</b></span>
        <span style={{ fontWeight: 700, color, padding: '1px 8px', borderRadius: 999, background: `${color}22` }}>{t(label)}</span>
        {lead.fee_changed_at && lead.fee_status !== 'due' && (
          <span style={{ color: 'var(--text-faint)' }}>{t('by {name} {date}', { name: lead.fee_changed_by_name || t('staff'), date: dayText(lead.fee_changed_at) })}{lead.fee_note ? ` · “${lead.fee_note}”` : ''}</span>
        )}
        <span style={{ flex: 1 }}/>
        {busy ? <Spinner size={12}/> : lead.fee_status === 'due' ? (
          <>
            <button className="bg" style={{ fontSize: 11, padding: '3px 10px' }} onClick={copyPayLink}>{copied ? `✓ ${t('Link copied')}` : `🔗 ${t('Copy pay link')}`}</button>
            <button className="bg" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => { setTo('paid'); setNote(''); }}>{t('Mark paid')}</button>
            <button className="bg" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => { setTo('waived'); setNote(''); }}>{t('Waive fee')}</button>
          </>
        ) : (
          <button className="bg" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => set('due', null)}>{t('Undo')}</button>
        )}
      </div>
      {note !== null && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input className="fi" autoFocus value={note} maxLength={200} onChange={e => setNote(e.target.value)} style={{ marginBottom: 0, fontSize: 12 }}
            placeholder={to === 'waived' ? t('Why (optional), e.g. sibling already enrolled') : t('How (optional), e.g. check #1042')}/>
          <button className="bp" style={{ fontSize: 11, padding: '4px 12px' }} onClick={() => set(to, note)}>{to === 'waived' ? t('Waive') : t('Save')}</button>
          <button className="bg" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => { setNote(null); setTo(null); }}>{t('Cancel')}</button>
        </div>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6, marginBottom: 0 }}>{err}</div>}
    </div>
  );
}

function OfferModal({ lead, rooms, onClose, onSaved }) {
  const t = useT();
  const [room,  setRoom]  = useState(lead.waitlist_room_id || '');
  const [by,    setBy]    = useState(addDaysIso(3));
  const [email, setEmail] = useState(!!lead.email);
  const [busy,  setBusy]  = useState(false);
  const [err,   setErr]   = useState('');

  async function offer() {
    setBusy(true); setErr('');
    const { data, error } = await updateLead(lead.id, { status: 'offered', offered_at: new Date().toISOString(), offer_expires: by || null, waitlist_room_id: room || null });
    if (error) { setBusy(false); setErr(errText(error)); return; }
    let mailed = null;
    if (email && lead.email) mailed = await emailSpotOffer(lead.id);
    setBusy(false);
    onSaved(data, mailed);
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 4 }}>{t('Offer a spot')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 12 }}>{lead.parent_name}</div>
      {err && <div className="al al-e">{err}</div>}
      <label className="fl">{t('Room')}</label>
      <select className="fi" value={room} onChange={e => setRoom(e.target.value)}>
        <option value="">{t('No room yet')}</option>
        {rooms.filter(r => r.active).map(r => <option key={r.id} value={r.id}>{r.name}{r.open != null ? ` (${t('{n} open', { n: r.open })})` : ''}</option>)}
      </select>
      <label className="fl">{t('Reply by')}</label>
      <input className="fi" type="date" value={by} min={addDaysIso(0)} onChange={e => setBy(e.target.value)}/>
      {lead.email ? (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 14, cursor: 'pointer' }}>
          <input type="checkbox" checked={email} onChange={e => setEmail(e.target.checked)}/>
          {t('Email {email} that a spot is open (replies come to you)', { email: lead.email })}
        </label>
      ) : <div className="al al-w">{lead.phone ? t('No email on file. Give them a call at {phone}.', { phone: lead.phone }) : t('No email on file. Give them a call.')}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button className="bp full" disabled={busy} onClick={offer}>{busy ? <Spinner size={12}/> : t('Offer spot')}</button>
        <button className="bg" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function AddLeadModal({ facilityId, rooms, onClose, onSaved }) {
  const t = useT();
  const [f, setF] = useState({ parent_name: '', email: '', phone: '', kid: '', dob: '', room: '', note: '', waitlist: false });
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function save(e) {
    e.preventDefault(); setErr('');
    if (!f.parent_name.trim()) { setErr(t("Add the parent's name.")); return; }
    if (!f.email.trim() && !f.phone.trim()) { setErr(t('Add an email or phone number.')); return; }
    if (f.waitlist && !f.room) { setErr(t('Pick a room for the waitlist.')); return; }
    setBusy(true);
    const { data: { user } } = await supabase.auth.getUser();
    const roomName = rooms.find(r => r.id === f.room)?.name || null;
    const { data, error } = await supabase.from('facility_inquiries').insert({
      facility_id: facilityId, kind: 'manual', added_by: user?.id, parent_name: f.parent_name.trim(),
      email: f.email.trim().toLowerCase() || null, phone: f.phone.trim() || null, staff_note: f.note.trim() || null,
      children: f.kid.trim() ? [{ name: f.kid.trim(), dob: f.dob || null, room: roomName }] : [],
      status: f.waitlist ? 'waitlist' : 'contacted', waitlist_room_id: f.room || null,
    }).select('id').single();
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onSaved(data);
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 4 }}>{t('Add a family')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{t("For a family who called or stopped by. They aren't enrolled or emailed.")}</div>
      {err && <div className="al al-e">{err}</div>}
      <form onSubmit={save}>
        <label className="fl">{t("Parent's name")}</label>
        <input className="fi" value={f.parent_name} onChange={set('parent_name')} maxLength={100}/>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div><label className="fl">{t('Email')}</label><input className="fi" type="email" value={f.email} onChange={set('email')} maxLength={200}/></div>
          <div><label className="fl">{t('Phone')}</label><input className="fi" type="tel" value={f.phone} onChange={set('phone')} maxLength={40}/></div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div><label className="fl">{t("Child's name")}</label><input className="fi" value={f.kid} onChange={set('kid')} maxLength={60}/></div>
          <div><label className="fl">{t('Birthday')}</label><input className="fi" type="date" value={f.dob} onChange={set('dob')}/></div>
        </div>
        <label className="fl">{t('Room')}</label>
        <select className="fi" value={f.room} onChange={set('room')}>
          <option value="">{t('Not sure yet')}</option>
          {rooms.filter(r => r.active).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={f.waitlist} onChange={set('waitlist')}/> {t('Put them on the waitlist for this room')}
        </label>
        <label className="fl">{t('Note')}</label>
        <input className="fi" value={f.note} onChange={set('note')} maxLength={1000} placeholder={t('e.g. Needs Mon/Wed/Fri, starting March')}/>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="submit" className="bp full" disabled={busy}>{busy ? <Spinner size={12}/> : t('Add family')}</button>
          <button type="button" className="bg" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}

function LeadCard({ lead, rooms, facilityId, position, onChange, onEnroll, onOffer }) {
  const t = useT();
  const [note, setNote] = useState(lead.staff_note || '');
  const [err,  setErr]  = useState('');
  const [more, setMore] = useState(false);
  const st = stageOf(lead.status);
  const room = rooms.find(r => r.id === lead.waitlist_room_id);

  async function update(patch) {
    setErr('');
    const { data, error } = await updateLead(lead.id, patch);
    if (error) { setErr(errText(error)); return; }
    onChange(data);
  }
  function setStage(status) {
    if (status === 'waitlist' && !lead.waitlist_room_id) {
      const wanted = kidsOf(lead).map(c => c.room).find(Boolean);
      const match = rooms.find(r => r.active && r.name === wanted);
      return update({ status, waitlist_room_id: match?.id || null });
    }
    if (status === 'offered') return onOffer(lead);
    if (status === 'enrolled' && !lead.family_id) return onEnroll(lead);
    update({ status });
  }
  const open = OPEN_STAGES.includes(lead.status);
  const hasMore = lead.second_parent_name || lead.how_heard || lead.days_needed;

  return (
    <div className="card" style={{ padding: '14px 16px', marginBottom: 10, borderLeft: `4px solid ${st.color}` }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            {position != null && <span style={{ color: 'var(--text-faint)', marginRight: 6 }}>#{position}</span>}
            {lead.parent_name}
            {lead.priority && <span title={t('Priority')} style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: '#D4A23A' }}>★ {t('Priority')}</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
            {t(KIND_LABEL[lead.kind] || 'Request')} · {dayText(lead.created_at)}
            {lead.desired_start ? ` · ${t('start {date}', { date: dayText(lead.desired_start + 'T12:00:00') })}` : lead.start_when ? ` · ${t('start {date}', { date: lead.start_when })}` : ''}
            {lead.status === 'waitlist' && lead.waitlisted_at ? ` · ${t('waiting {n} days', { n: daysSince(lead.waitlisted_at) })}` : ''}
            {lead.status === 'offered' && lead.offer_expires ? ` · ${t('reply by {date}', { date: dayText(lead.offer_expires + 'T12:00:00') })}` : ''}
          </div>
        </div>
        <select className="fi" value={lead.status} onChange={e => setStage(e.target.value)} aria-label={t('Stage')}
          style={{ width: 'auto', marginBottom: 0, padding: '6px 10px', fontSize: 12, fontWeight: 700, color: st.color }}>
          {STAGES.map(s => <option key={s.id} value={s.id}>{t(s.label)}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13, margin: '8px 0' }}>
        {lead.phone && <a href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`} style={{ color: 'var(--accent)' }}>📞 {lead.phone}</a>}
        {lead.email && <a href={`mailto:${lead.email}`} style={{ color: 'var(--accent)', wordBreak: 'break-all' }}>✉️ {lead.email}</a>}
      </div>
      <KidsLine lead={lead} onDate={lead.desired_start}/>
      {hasMore && (more ? (
        <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 6 }}>
          {lead.days_needed && <div>📅 {t('Days: {days}', { days: lead.days_needed })}</div>}
          {lead.second_parent_name && <div>👤 {[lead.second_parent_name, lead.second_parent_email, lead.second_parent_phone].filter(Boolean).join(' · ')}</div>}
          {lead.how_heard && <div>💬 {t('Heard about you: {how}', { how: lead.how_heard })}</div>}
        </div>
      ) : <button className="bg" style={{ fontSize: 11, padding: '2px 10px', marginBottom: 6 }} onClick={() => setMore(true)}>{t('More details')}</button>)}
      {lead.message && <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55, whiteSpace: 'pre-wrap', marginBottom: 8 }}>“{lead.message}”</div>}
      <FeeRow lead={lead} facilityId={facilityId} onSaved={onChange}/>

      {open && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 8 }}>
          <select className="fi" value={lead.waitlist_room_id || ''} onChange={e => update({ waitlist_room_id: e.target.value || null })} aria-label={t('Room')}
            style={{ width: 'auto', marginBottom: 0, padding: '5px 10px', fontSize: 12 }}>
            <option value="">{t('Room: not set')}</option>
            {rooms.filter(r => r.active).map(r => <option key={r.id} value={r.id}>{t('Room: {name}', { name: r.name })}{r.open != null ? ` (${t('{n} open', { n: r.open })})` : ''}</option>)}
          </select>
          {lead.status !== 'waitlist' && lead.status !== 'offered' && (
            <button className="bg" style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => setStage('waitlist')}>{t('Add to waitlist')}</button>
          )}
          <button className="bg" style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => update({ priority: !lead.priority })}>
            {lead.priority ? `☆ ${t('Remove priority')}` : `★ ${t('Priority')}`}
          </button>
          {lead.status === 'waitlist' && <button className="bg" style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => onOffer(lead)}>{t('Offer spot')}</button>}
          <button className="bp" style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => onEnroll(lead)}>{t('Enroll')}</button>
        </div>
      )}
      {lead.status === 'waitlist' && !room && <div style={{ fontSize: 11, color: '#D4A23A', marginBottom: 6 }}>{t('Pick a room so they get a place in line.')}</div>}
      {err && <div className="al al-e">{err}</div>}
      <input className="fi" value={note} maxLength={1000} placeholder={t('Note for your team (e.g. tour Tue 10am)…')} style={{ marginBottom: 0, fontSize: 12 }}
        onChange={e => setNote(e.target.value)}
        onBlur={() => { if (note.trim() !== (lead.staff_note || '')) update({ staff_note: note.trim() || null }); }}/>
    </div>
  );
}

export default function EnrollmentPipeline({ facilityId, view, onFamiliesChanged }) {
  const t = useT();
  const [leads,   setLeads]   = useState(null);
  const [rooms,   setRooms]   = useState([]);
  const [stage,   setStage]   = useState('open');
  const [search,  setSearch]  = useState('');
  const [enrollFor, setEnrollFor] = useState(null);
  const [offerFor,  setOfferFor]  = useState(null);
  const [adding,    setAdding]    = useState(false);
  const [alert,     setAlert]     = useState(null);

  const load = useCallback(async () => {
    const [l, r] = await Promise.all([loadLeads(facilityId), loadRoomFill(facilityId)]);
    setLeads(l); setRooms(r);
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);

  const replace = row => setLeads(ls => ls.map(l => l.id === row.id ? row : l));

  const prefill = useMemo(() => {
    if (!enrollFor) return null;
    // Last word of the parent's name, ignoring anything in brackets: "Jo Lee (mom)" -> "Lee"
    const last = (enrollFor.parent_name || '').replace(/[([{].*?[)\]}]/g, ' ').replace(/[^\p{L}\p{M}'\- ]/gu, ' ').trim().split(/\s+/).slice(-1)[0];
    return {
      family: last ? `The ${last} Family` : '', parent: enrollFor.parent_name || '', email: enrollFor.email || '',
      children: kidsOf(enrollFor).filter(c => c.name).map(c => ({
        name: c.name, dob: c.dob && c.dob <= addDaysIso(0) ? c.dob : '',
        classroom_id: enrollFor.waitlist_room_id || rooms.find(r => r.active && r.name === c.room)?.id || '',
      })),
    };
  }, [enrollFor, rooms]);

  if (!leads) return <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>;

  const counts = Object.fromEntries(STAGES.map(s => [s.id, leads.filter(l => l.status === s.id).length]));
  const q = search.trim().toLowerCase();
  const match = l => !q || [l.parent_name, l.email, l.phone, ...kidsOf(l).map(c => c.name)].some(v => (v || '').toLowerCase().includes(q));

  const modals = (
    <>
      <EnrollFamilyModal open={!!enrollFor} facilityId={facilityId} rooms={rooms.filter(r => r.active)} prefill={prefill}
        onClose={() => setEnrollFor(null)}
        onDone={() => { setEnrollFor(null); load(); onFamiliesChanged?.(); }}
        onEnrolled={async familyId => {
          const { data, error } = await updateLead(enrollFor.id, { status: 'enrolled', family_id: familyId });
          if (!error) replace(data);
        }}/>
      {offerFor && <OfferModal lead={offerFor} rooms={rooms} onClose={() => setOfferFor(null)}
        onSaved={(row, mailed) => {
          replace(row); setOfferFor(null);
          setAlert(mailed == null ? { ok: true, m: t('Marked as offered. Let {name} know.', { name: row.parent_name }) }
            : mailed.ok ? { ok: true, m: t('Emailed {email} that a spot is open.', { email: row.email }) }
            : { ok: false, m: t('Marked as offered, but {error}', { error: mailed.error }) });
        }}/>}
      {adding && <AddLeadModal facilityId={facilityId} rooms={rooms} onClose={() => setAdding(false)}
        onSaved={() => { setAdding(false); load(); }}/>}
    </>
  );
  const banner = alert && <div className={`al ${alert.ok ? 'al-s' : 'al-e'}`}>{alert.m}</div>;
  const cardProps = { rooms, facilityId, onChange: replace, onEnroll: setEnrollFor, onOffer: setOfferFor };

  if (view === 'waitlist') {
    const waiting = leads.filter(l => l.status === 'waitlist' || l.status === 'offered').filter(match);
    const groups = [...rooms.filter(r => r.active).map(r => ({ room: r, rows: waiting.filter(l => l.waitlist_room_id === r.id) })),
                    { room: null, rows: waiting.filter(l => !l.waitlist_room_id || !rooms.some(r => r.active && r.id === l.waitlist_room_id)) }];
    return (
      <div>
        {modals}{banner}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <input className="fi" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search…')} style={{ marginBottom: 0, flex: 1, minWidth: 180 }}/>
          <button className="bg" onClick={() => setAdding(true)}>+ {t('Add a family')}</button>
        </div>
        {groups.filter(g => g.room || g.rows.length).map(g => {
          const rows = [...g.rows].sort(waitlistOrder);
          return (
            <div key={g.room?.id || 'none'} style={{ marginBottom: 18 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 17, fontWeight: 600 }}>{g.room ? g.room.name : t('No room picked')}</div>
                {g.room && (
                  <div style={{ fontSize: 12, color: g.room.open > 0 ? '#2FA58E' : 'var(--text-faint)', fontWeight: g.room.open > 0 ? 700 : 400 }}>
                    {g.room.capacity == null ? t('{n} enrolled · no capacity set in Rooms', { n: g.room.enrolled })
                      : g.room.open > 0 ? t('{n} of {cap} filled · {open} open', { n: g.room.enrolled, cap: g.room.capacity, open: g.room.open })
                      : t('{n} of {cap} filled · full', { n: g.room.enrolled, cap: g.room.capacity })}
                  </div>
                )}
                <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('{n} waiting', { n: rows.length })}</div>
              </div>
              {g.room?.open > 0 && rows.some(r => r.status === 'waitlist') && (
                <div className="al al-s" style={{ fontSize: 12 }}>{t('A spot is open. Offer it to #{n} below.', { n: rows.findIndex(r => r.status === 'waitlist') + 1 })}</div>
              )}
              {rows.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-faint)', padding: '4px 2px' }}>{t('No one waiting.')}</div>
                : rows.map((l, i) => <LeadCard key={l.id} lead={l} position={g.room ? i + 1 : null} {...cardProps}/>)}
            </div>
          );
        })}
      </div>
    );
  }

  const shown = leads.filter(l => (stage === 'open' ? OPEN_STAGES.includes(l.status) : stage === 'all' ? true : l.status === stage)).filter(match);
  const openCount = OPEN_STAGES.reduce((s, id) => s + counts[id], 0);
  const chip = (id, label, n, color) => (
    <button key={id} onClick={() => setStage(id)}
      style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
        border: `1px solid ${stage === id ? (color || 'var(--accent)') : 'var(--border)'}`,
        background: stage === id ? `${color || '#3A6FD4'}1f` : 'var(--card-bg)', color: color || 'var(--text)' }}>
      {label} <span style={{ opacity: .7 }}>{n}</span>
    </button>
  );

  return (
    <div>
      {modals}{banner}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {chip('open', t('Open'), openCount)}
        {STAGES.map(s => chip(s.id, t(s.label), counts[s.id], s.color))}
        {chip('all', t('All'), leads.length)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input className="fi" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search names, email, children…')} style={{ marginBottom: 0, flex: 1, minWidth: 180 }}/>
        <button className="bg" onClick={() => setAdding(true)}>+ {t('Add a family')}</button>
      </div>
      {shown.length === 0 ? (
        <div className="es"><div className="ic">📋</div><h3>{leads.length ? t('Nothing here') : t('No requests yet')}</h3>
          <p>{t('Tour requests and applications from your public page show up here. Turn them on in Center → Public page. You can also add a family who called.')}</p></div>
      ) : shown.map(l => <LeadCard key={l.id} lead={l} {...cardProps}/>)}
    </div>
  );
}
