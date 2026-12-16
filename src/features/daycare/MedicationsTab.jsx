// 💊 Medications (director, office, teachers): today's doses, forms waiting for the medicine to be
// checked in, every active medicine by child, and a monthly log to print for the inspector.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { errText } from './api';
import { localDate } from './enrollment';
import { childName } from './learning';
import MedForm from './MedForm';
import { useT, t } from '../../lib/i18n';
import {
  loadMeds, todaysSlots, permState, STATE, whenText, routeLabel, timeText, stampText, clockText, dayText,
  outcomeLabel, printMedLog,
} from './meds';

const small = { fontSize: 12, padding: '5px 10px' };
const pill = (label, color) => (
  <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
    color, background: `${color}1a`, border: `1px solid ${color}40` }}>{label}</span>
);
const SLOT = { done: ['Done', '#3A9E7A'], due: ['Due now', '#E0A03C'], late: ['Late', '#D8513C'], later: ['Later', '#94A3B8'] };

export default function MedicationsTab({ facility, facilityId, manager }) {
  useT();
  const [d,     setD]      = useState(null);
  const [err,    setErr]    = useState('');
  const [form,   setForm]   = useState(null);     // null | {} new paper form | perm (edit)
  const [give,   setGive]   = useState(null);     // { perm, time? }
  const [stop,   setStop]   = useState(null);     // perm
  const [checkIn, setCheckIn] = useState(null);   // perm
  const [remove, setRemove] = useState(null);     // dose
  const [month,  setMonth]  = useState(localDate().slice(0, 7));
  const [showOld, setShowOld] = useState(false);
  const [now,    setNow]    = useState(() => new Date());

  const load = useCallback(async () => {
    try {
      const [meds, { data: en }] = await Promise.all([
        loadMeds(facilityId),
        supabase.from('facility_enrollments').select('child_id, classroom_id, classrooms(name)').eq('facility_id', facilityId).eq('status', 'active'),
      ]);
      const ids = [...new Set([...(en || []).map(e => e.child_id), ...meds.perms.map(p => p.child_id)])];
      const { data: ch } = ids.length ? await supabase.from('children').select('id, name, preferred_name, allergies').in('id', ids).order('name') : { data: [] };
      const room = Object.fromEntries((en || []).map(e => [e.child_id, e.classrooms?.name || '']));
      setD({ ...meds, kids: (ch || []).map(c => ({ ...c, room: room[c.id] || '', enrolled: c.id in room })) });
      setNow(new Date());
    } catch (e) { setErr(errText(e)); }
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(id); }, []);

  if (!d) return err ? <div className="al al-e">{err}</div> : <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const kid = id => d.kids.find(k => k.id === id);
  const today = localDate(now);
  const slots = todaysSlots(d.perms, d.doses, now);
  const pending = d.perms.filter(p => permState(p, today) === 'pending');
  const current = d.perms.filter(p => ['active', 'upcoming'].includes(permState(p, today)));
  const old = d.perms.filter(p => ['ended', 'stopped'].includes(permState(p, today)));
  const asNeeded = current.filter(p => p.kind === 'as_needed' && permState(p, today) === 'active');
  const byKid = {};
  for (const p of current) (byKid[p.child_id] ||= []).push(p);
  const dosesOf = p => d.doses.filter(x => x.permission_id === p.id);

  async function patchPerm(p, values) {
    setErr('');
    const { error } = await supabase.from('daycare_med_permissions').update(values).eq('id', p.id);
    if (error) { setErr(errText(error)); return false; }
    load(); return true;
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Medications')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="bp" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => setForm({})} disabled={!d.kids.some(k => k.enrolled)}>+ {t('Paper form')}</button>
          <input className="fi" type="month" value={month} onChange={e => setMonth(e.target.value)} style={{ width: 'auto', marginBottom: 0, padding: '6px 8px', fontSize: 12 }} aria-label={t('Month')}/>
          <button className="bg" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => printMedLog(facility, month, d.kids)}>🖨️ {t('Monthly log')}</button>
        </div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
        {t("Families sign medication forms in the app (or give you a paper form to add here). Check the medicine in when it arrives in its original container, labeled with the child's name, then log every dose. Parents get a notice each time.")}
      </div>
      {err && <div className="al al-e">{err}</div>}

      {/* Today */}
      {(slots.length > 0 || asNeeded.length > 0) && (
        <div className="card" style={{ padding: '12px 16px 6px', marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{t('Today')}</div>
          {slots.map((s, i) => {
            const k = kid(s.perm.child_id);
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 70, fontWeight: 700, fontSize: 13 }}>{timeText(s.time)}</div>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{childName(k)} · {s.perm.med_name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{s.perm.dose} · {routeLabel(s.perm.route, t)}{k?.room ? ` · ${k.room}` : ''}{s.perm.storage === 'fridge' ? ' · ❄️ ' + t('fridge') : ''}
                    {s.dose ? ' · ' + t('{outcome} {time} by {name}', { outcome: outcomeLabel(s.dose.outcome, t).toLowerCase(), time: clockText(s.dose.given_at), name: s.dose.given_by_name }) : ''}</div>
                </div>
                {pill(t(SLOT[s.state][0]), SLOT[s.state][1])}
                {s.state !== 'done' && <button className="bp" style={small} onClick={() => setGive({ perm: s.perm })}>{t('Log dose')}</button>}
              </div>
            );
          })}
          {asNeeded.map(p => {
            const last = dosesOf(p).find(x => !x.voided_at && x.outcome === 'given');
            return (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 70, fontSize: 11, color: 'var(--text-faint)', fontWeight: 700, textTransform: 'uppercase' }}>{t('As needed')}</div>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{childName(kid(p.child_id))} · {p.med_name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{p.dose} · {p.as_needed_when}{p.min_hours ? ' · ' + t('{n} h apart', { n: Number(p.min_hours) }) : ''}{last ? ' · ' + t('last given {time}', { time: stampText(last.given_at) }) : ''}</div>
                </div>
                <button className="bg" style={small} onClick={() => setGive({ perm: p })}>{t('Log dose')}</button>
              </div>
            );
          })}
        </div>
      )}

      {/* Waiting for the medicine */}
      {pending.length > 0 && (
        <div className="card" style={{ padding: '12px 16px 6px', marginBottom: 12, border: '1px solid rgba(224,160,60,.45)' }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{t('Waiting for check-in')} <span style={{ color: 'var(--text-faint)', fontWeight: 500 }}>{pending.length}</span></div>
          {pending.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{childName(kid(p.child_id))} · {p.med_name} · {p.dose}</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{whenText(p, t)} · {dayText(p.start_on)} – {dayText(p.end_on)} · {t('signed by {name}', { name: p.parent_signed_name })}{p.source === 'paper' ? ' ' + t('(paper)') : ''}</div>
              </div>
              <button className="bp" style={small} onClick={() => setCheckIn(p)}>{t('Check in medicine')}</button>
              {p.source === 'paper' && <button className="bg" style={small} onClick={() => setForm(p)}>{t('Edit')}</button>}
              <button className="bg" style={small} onClick={() => setStop(p)}>{t('Stop')}</button>
            </div>
          ))}
        </div>
      )}

      {/* By child */}
      {!current.length && !pending.length && (
        <div className="es"><div className="ic">💊</div><h3>{t('No medications')}</h3>
          <p>{t('When a family needs you to give medicine, they fill in and sign the form from their daycare card in the app. You can also add a signed paper form here.')}</p></div>
      )}
      {Object.entries(byKid).sort((a, b) => childName(kid(a[0])).localeCompare(childName(kid(b[0])))).map(([cid, perms]) => {
        const k = kid(cid);
        return (
          <div key={cid} className="card" style={{ padding: '12px 16px', marginBottom: 10 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{childName(k)}{k?.room && <span style={{ fontSize: 12, color: 'var(--text-faint)', fontWeight: 500 }}> · {k.room}</span>}</div>
            {(k?.allergies || []).length > 0 && <div style={{ fontSize: 11, color: '#D8513C', fontWeight: 700 }}>{t('Allergies:')} {k.allergies.join(', ')}</div>}
            {perms.map(p => <PermCard key={p.id} p={p} doses={dosesOf(p)} today={today} manager={manager}
              onGive={() => setGive({ perm: p })} onStop={() => setStop(p)} onRemoveDose={setRemove}/>)}
          </div>
        );
      })}

      {old.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <button className="bg" style={small} onClick={() => setShowOld(v => !v)}>{showOld ? t('Hide ended and stopped ({n})', { n: old.length }) : t('Show ended and stopped ({n})', { n: old.length })}</button>
          {showOld && old.map(p => (
            <div key={p.id} className="card" style={{ padding: '10px 16px', marginTop: 8, opacity: .8 }}>
              <PermCard p={p} doses={dosesOf(p)} today={today} manager={manager} title={childName(kid(p.child_id))} onRemoveDose={setRemove}/>
            </div>
          ))}
        </div>
      )}

      {form && <MedForm facility={facility} kids={form.id ? d.kids.filter(k => k.id === form.child_id) : d.kids.filter(k => k.enrolled)} edit={form.id ? form : null} staff t={t}
        onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }}/>}
      {give && <DoseModal perm={give.perm} kid={kid(give.perm.child_id)} onClose={() => setGive(null)} onSaved={() => { setGive(null); load(); }}/>}
      {checkIn && (
        <Modal open onClose={() => setCheckIn(null)}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t('Check in {med}', { med: checkIn.med_name })}</div>
          <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 6 }}>
            {t("Check that the medicine is in its original container, labeled with {name}'s name, and that it matches the form:", { name: childName(kid(checkIn.child_id)) })}
          </p>
          <ul style={{ fontSize: 13, lineHeight: 1.7, marginBottom: 14, paddingLeft: 18 }}>
            <li>{checkIn.med_name}{checkIn.prescription ? ` (${t('prescription')}${checkIn.rx_number ? ' #' + checkIn.rx_number : ''})` : ''}</li>
            <li>{checkIn.dose}, {routeLabel(checkIn.route, t).toLowerCase()}, {whenText(checkIn, t)}</li>
            <li>{t('{from} to {to}', { from: dayText(checkIn.start_on), to: dayText(checkIn.end_on) })}{checkIn.storage === 'fridge' ? ' · ' + t('keep in the refrigerator') : ''}</li>
            {checkIn.instructions && <li>{checkIn.instructions}</li>}
          </ul>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="bp" onClick={async () => { if (await patchPerm(checkIn, { status: 'active' })) setCheckIn(null); }}>{t("It's here and matches")}</button>
            <button className="bg" onClick={() => setCheckIn(null)}>{t('Cancel')}</button>
          </div>
        </Modal>
      )}
      {stop && <StopModal perm={stop} onClose={() => setStop(null)} onStop={async reason => { if (await patchPerm(stop, { status: 'stopped', stop_reason: reason || null })) setStop(null); }}/>}
      {remove && <RemoveDoseModal dose={remove} onClose={() => setRemove(null)} onDone={() => { setRemove(null); load(); }}/>}
    </div>
  );
}

function PermCard({ p, doses, today, manager, title, onGive, onStop, onRemoveDose }) {
  useT();
  const [all, setAll] = useState(false);
  const st = STATE[permState(p, today)];
  const shown = all ? doses : doses.slice(0, 4);
  return (
    <div style={{ borderTop: title ? 'none' : '1px solid var(--border)', padding: title ? 0 : '10px 0 4px', marginTop: title ? 0 : 8 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700 }}>{title ? `${title} · ` : ''}💊 {p.med_name} <span style={{ fontWeight: 500, color: 'var(--text-dim)' }}>· {p.dose} · {routeLabel(p.route, t)}</span></div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.5 }}>
            {whenText(p, t)} · {dayText(p.start_on)} – {dayText(p.end_on)}{p.reason ? ' · ' + t('for {reason}', { reason: p.reason }) : ''}{p.storage === 'fridge' ? ' · ❄️ ' + t('refrigerator') : ''}
            {p.prescription ? ` · Rx${p.rx_number ? ' #' + p.rx_number : ''}${p.prescriber ? ', ' + p.prescriber : ''}` : ''}
          </div>
          {p.instructions && <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>“{p.instructions}”</div>}
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
            {p.source === 'paper' ? t('Signed by {name} on paper', { name: p.parent_signed_name })
              : t('Signed by {name} in the app {time}', { name: p.parent_signed_name, time: p.parent_signed_at ? stampText(p.parent_signed_at) : '' })}
            {p.received_at ? ' · ' + t('checked in by {name}', { name: p.received_by_name }) : ''}{p.stopped_at ? ' · ' + t('stopped by {name}', { name: p.stopped_by_name }) + (p.stop_reason ? ': ' + p.stop_reason : '') : ''}
          </div>
        </div>
        {pill(t(st.label), st.color)}
      </div>
      {shown.map(x => (
        <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '4px 0', flexWrap: 'wrap', opacity: x.voided_at ? .55 : 1 }}>
          <span style={{ minWidth: 110, color: 'var(--text-faint)' }}>{stampText(x.given_at)}</span>
          <span style={{ flex: 1, minWidth: 140, textDecoration: x.voided_at ? 'line-through' : 'none' }}>
            {x.outcome === 'given' ? '✅' : x.outcome === 'refused' ? '🙅' : '⏭️'} {outcomeLabel(x.outcome, t)} · {x.amount} · {x.given_by_name}{x.notes ? ` · “${x.notes}”` : ''}
          </span>
          {x.voided_at ? <span style={{ color: 'var(--text-faint)' }}>{t('removed:')} {x.void_reason}</span>
            : <button className="bg" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => onRemoveDose(x)}>{t('Remove')}</button>}
        </div>
      ))}
      {doses.length > 4 && <button className="bg" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setAll(v => !v)}>{all ? t('Show less') : t('All {n} doses', { n: doses.length })}</button>}
      {(onGive || onStop) && (
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          {onGive && permState(p, today) === 'active' && <button className="bg" style={small} onClick={onGive}>+ {t('Log dose')}</button>}
          {onStop && <button className="bg" style={small} onClick={onStop}>{t('Stop')}</button>}
        </div>
      )}
    </div>
  );
}

function DoseModal({ perm, kid, onClose, onSaved }) {
  useT();
  const pad = n => String(n).padStart(2, '0');
  const n0 = new Date();
  const [f, setF] = useState({ outcome: 'given', amount: perm.dose, time: `${pad(n0.getHours())}:${pad(n0.getMinutes())}`, notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const [h, m] = f.time.split(':').map(Number);
    const at = new Date(); at.setHours(h, m, 0, 0);
    const { error } = await supabase.from('daycare_med_doses').insert({
      permission_id: perm.id, facility_id: perm.facility_id, child_id: perm.child_id, given_at: at.toISOString(),
      outcome: f.outcome, amount: f.amount.trim() || null, notes: f.notes.trim() || null,
    });
    setBusy(false);
    if (error) return setErr(errText(error));
    onSaved();
  }
  return (
    <Modal open onClose={onClose}>
      <form onSubmit={save}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 2 }}>{childName(kid)} · {perm.med_name}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{perm.dose} · {routeLabel(perm.route, t)} · {whenText(perm, t)}{perm.instructions ? ` · ${perm.instructions}` : ''}</div>
        {(kid?.allergies || []).length > 0 && <div className="al al-w">{t('Allergies:')} {kid.allergies.join(', ')}</div>}
        {err && <div className="al al-e">{err}</div>}
        <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          {[['given', '✅'], ['refused', '🙅'], ['not_given', '⏭️']].map(([id, icon]) => (
            <button key={id} type="button" className="chip" onClick={() => setF(x => ({ ...x, outcome: id }))}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: f.outcome === id ? 'var(--accent)' : undefined, color: f.outcome === id ? '#fff' : undefined }}>{icon} {outcomeLabel(id, t)}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 10px' }}>
          <div><label className="fl">{t('Time')}</label><input className="fi" type="time" value={f.time} onChange={e => setF(x => ({ ...x, time: e.target.value }))}/></div>
          <div><label className="fl">{t('Amount')}</label><input className="fi" value={f.amount} maxLength={80} onChange={e => setF(x => ({ ...x, amount: e.target.value }))}/></div>
        </div>
        <label className="fl">{t('Note')} {f.outcome !== 'given' ? t('(why)') : t('(optional)')}</label>
        <input className="fi" value={f.notes} maxLength={500} onChange={e => setF(x => ({ ...x, notes: e.target.value }))}
          placeholder={f.outcome === 'given' ? t('e.g. Temperature was 101.4°F') : t('e.g. Spit it out; called mom')}/>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="bp" type="submit" disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
          <button className="bg" type="button" onClick={onClose}>{t('Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}

function StopModal({ perm, onClose, onStop }) {
  useT();
  const [reason, setReason] = useState('');
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t('Stop {med}?', { med: perm.med_name })}</div>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 10 }}>{t('No more doses can be logged. The form and every dose stay on record.')}</p>
      <input className="fi" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder={t('Why (optional), e.g. Family picked up the medicine')}/>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bd" style={{ padding: '10px 18px' }} onClick={() => onStop(reason.trim())}>{t('Stop it')}</button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

function RemoveDoseModal({ dose, onClose, onDone }) {
  useT();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  async function go() {
    setErr('');
    const { error } = await supabase.from('daycare_med_doses').update({ voided_at: new Date().toISOString(), void_reason: reason.trim() }).eq('id', dose.id);
    if (error) return setErr(errText(error));
    onDone();
  }
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 8 }}>{t('Remove this dose?')}</div>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 10 }}>{stampText(dose.given_at)} · {dose.amount} · {dose.given_by_name}. {t('It stays on the log, crossed out, with your reason.')}</p>
      {err && <div className="al al-e">{err}</div>}
      <input className="fi" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} placeholder={t('Why, e.g. Logged for the wrong child')}/>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bd" style={{ padding: '10px 18px' }} disabled={!reason.trim()} onClick={go}>{t('Remove')}</button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}
