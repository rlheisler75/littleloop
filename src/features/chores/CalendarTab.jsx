// Parent side: the family calendar. Month view + day list, Upcoming list, the family's own events,
// sitter visits, and linked Google calendars.
import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Modal, Confirm } from '../../components/ui/Modal';
import { Dot } from './ChoresTab';
import { COLORS, dayKey, parseKey, today, addDays, loadChores, errText } from './chores';
import { REPEATS, timeLabel, loadCalendar, FEED_ERRORS } from './calendar';
import ScreenSetup from './ScreenSetup';
import { useT, t, locale, dayShort } from '../../lib/i18n';

const fmt = (d, o) => d.toLocaleDateString(locale(), o);
const monthStart = d => new Date(d.getFullYear(), d.getMonth(), 1, 12);
const gridStart = d => addDays(monthStart(d), -monthStart(d).getDay());   // Sunday on or before the 1st

export function itemTime(it) {
  if (it.all_day) return it.days > 1 ? t('Day {n} of {total}', { n: it.day + 1, total: it.days }) : t('All day');
  if (it.days > 1 && it.day > 0) return it.day === it.days - 1 ? t('until {time}', { time: timeLabel(it.end) }) : t('All day');
  return `${timeLabel(it.start)}${it.end && it.end !== it.start && it.days === 1 ? `–${timeLabel(it.end)}` : ''}`;
}

const NONE = [];   // a stable default: a fresh [] each render would reload the calendar forever

export default function CalendarTab({ familyId, sitters = NONE }) {
  useT();
  const [month, setMonth] = useState(() => monthStart(today()));
  const [sel, setSel] = useState(() => today());
  const [view, setView] = useState('month');
  const [people, setPeople] = useState(null);
  const [cal, setCal] = useState(null);
  const [edit, setEdit] = useState(null);      // { event } or { date }
  const [feedsOpen, setFeedsOpen] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => { loadChores(familyId).then(d => setPeople(d.people.filter(p => p.active))); }, [familyId]);

  const range = useMemo(() => view === 'month'
    ? [gridStart(month), addDays(gridStart(month), 41)]
    : [today(), addDays(today(), 30)], [view, month]);

  const load = useCallback(async () => {
    if (!people) return;
    const d = await loadCalendar(familyId, range[0], range[1], { people, sitters });
    if (d.error) setErr(errText(d.error));
    setCal(d);
  }, [familyId, range, people, sitters]);
  useEffect(() => { load(); }, [load]);

  if (!people || !cal) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const byDay = {};
  for (const it of cal.items) (byDay[it.date] = byDay[it.date] || []).push(it);
  const F = Object.fromEntries(cal.feeds.map(f => [f.id, f]));
  const tk = dayKey(today());

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600 }}>{t('Calendar')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[{ id: 'month', label: t('Month') }, { id: 'upcoming', label: t('Upcoming') }].map(v => (
            <button key={v.id} className="chip" onClick={() => setView(v.id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: view === v.id ? 'var(--accent)' : undefined, color: view === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
          <button className="bg" style={{ padding: '6px 11px', fontSize: 12 }} onClick={() => setFeedsOpen(true)}>Google Calendar</button>
          <button className="bg" style={{ padding: '6px 11px', fontSize: 12 }} onClick={() => setScreenOpen(true)}>📺 {t('Home screen')}</button>
          <button className="bp" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setEdit({ date: view === 'month' ? sel : today() })}>{t('+ Event')}</button>
        </div>
      </div>
      {err && <div className="al al-e" onClick={() => setErr(null)}>{err}</div>}
      {cal.feedErrors.map(e => (
        <div key={e.feed_id} className="al al-w">{t('Couldn\'t read "{name}":', { name: F[e.feed_id]?.name || t('a linked calendar') })} {FEED_ERRORS[e.error] ? t(FEED_ERRORS[e.error]) : t('try again in a few minutes.')}</div>
      ))}

      {view === 'month' ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <button className="bg" aria-label={t('Previous month')} style={{ padding: '6px 12px' }} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1, 12))}>‹</button>
            <div style={{ flex: 1, textAlign: 'center', fontWeight: 800, fontSize: 15 }}>{fmt(month, { month: 'long', year: 'numeric' })}</div>
            <button className="bg" aria-label={t('Next month')} style={{ padding: '6px 12px' }} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1, 12))}>›</button>
            {dayKey(monthStart(today())) !== dayKey(month) && <button className="bg" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => { setMonth(monthStart(today())); setSel(today()); }}>{t('Today')}</button>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0,1fr))', gap: 3, marginBottom: 12 }}>
            {[0, 1, 2, 3, 4, 5, 6].map(w => <div key={w} style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textAlign: 'center', padding: '2px 0' }}>{dayShort(w)}</div>)}
            {[...Array(42)].map((_, i) => {
              const d = addDays(range[0], i), k = dayKey(d), its = byDay[k] || [];
              const out = d.getMonth() !== month.getMonth(), isSel = k === dayKey(sel);
              return (
                <button key={k} type="button" onClick={() => setSel(d)} aria-label={fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                  style={{ minHeight: 74, padding: '3px 4px', borderRadius: 9, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 2, overflow: 'hidden',
                    background: isSel ? 'color-mix(in srgb, var(--accent) 12%, var(--card-bg))' : 'var(--card-bg)', opacity: out ? .45 : 1, color: 'var(--text)',
                    border: `${isSel || k === tk ? 2 : 1}px solid ${isSel ? 'var(--accent)' : k === tk ? 'color-mix(in srgb, var(--accent) 50%, transparent)' : 'var(--border)'}` }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: k === tk ? 'var(--accent)' : 'var(--text-dim)' }}>{d.getDate()}</span>
                  {its.slice(0, 3).map(it => (
                    <span key={it.key} style={{ fontSize: 10, fontWeight: 700, lineHeight: 1.25, padding: '1px 4px', borderRadius: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      background: it.all_day ? (it.color || 'var(--accent)') : 'transparent', color: it.all_day ? '#fff' : 'var(--text)',
                      borderLeft: it.all_day ? 'none' : `3px solid ${it.color || 'var(--accent)'}` }}>
                      {!it.all_day && it.day === 0 ? `${timeLabel(it.start)} ` : ''}{it.title}
                    </span>
                  ))}
                  {its.length > 3 && <span style={{ fontSize: 10, color: 'var(--text-faint)', fontWeight: 700 }}>{t('+{n} more', { n: its.length - 3 })}</span>}
                </button>
              );
            })}
          </div>
          <DayList date={sel} items={byDay[dayKey(sel)] || []} onOpen={it => it.source === 'family' ? setEdit({ event: it.event }) : null} onAdd={() => setEdit({ date: sel })}/>
        </>
      ) : (
        <Upcoming items={cal.items} onOpen={it => it.source === 'family' ? setEdit({ event: it.event }) : null}/>
      )}

      {edit && <EventModal familyId={familyId} people={people} event={edit.event} date={edit.date}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }}/>}
      {screenOpen && <ScreenSetup familyId={familyId} onClose={() => setScreenOpen(false)}/>}
      {feedsOpen && <FeedsModal familyId={familyId} people={people} feeds={cal.feeds} onClose={() => { setFeedsOpen(false); load(); }}/>}
    </div>
  );
}

export function ItemRow({ it, onOpen, big }) {
  const c = it.color || 'var(--accent)';
  return (
    <button type="button" onClick={() => onOpen?.(it)} disabled={!onOpen || it.source !== 'family'}
      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', padding: big ? '10px 12px' : '8px 10px', borderRadius: 12,
        background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: `5px solid ${c}`, color: 'var(--text)', cursor: it.source === 'family' ? 'pointer' : 'default' }}>
      <span style={{ fontSize: big ? 14 : 12, fontWeight: 800, color: 'var(--text-dim)', minWidth: big ? 92 : 78 }}>{itemTime(it)}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: big ? 16 : 14, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.icon ? `${it.icon} ` : ''}{it.title}</span>
        {(it.location || it.feed || it.source === 'sitter') && (
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)' }}>
            {[it.location, it.source === 'google' ? `Google: ${it.feed}` : null, it.source === 'sitter' ? t('Sitter schedule') : null].filter(Boolean).join(' · ')}
          </span>
        )}
      </span>
      <span style={{ display: 'flex', gap: 2 }}>{it.who.slice(0, 4).map(p => <Dot key={p.id} p={p} size={big ? 24 : 20}/>)}</span>
    </button>
  );
}

function DayList({ date, items, onOpen, onAdd }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>{dayKey(date) === dayKey(today()) ? t('Today') : fmt(date, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={onAdd}>+ {t('Add')}</button>
      </div>
      {!items.length && <div style={{ fontSize: 13, color: 'var(--text-faint)', padding: '6px 0' }}>{t('Nothing planned.')}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{items.map(it => <ItemRow key={it.key} it={it} onOpen={onOpen}/>)}</div>
    </div>
  );
}

function Upcoming({ items, onOpen }) {
  const groups = [];
  for (const it of items) { const g = groups[groups.length - 1]; if (g && g.date === it.date) g.items.push(it); else groups.push({ date: it.date, items: [it] }); }
  if (!groups.length) return <div className="es"><div className="ic">📅</div><h3>{t('Nothing in the next 30 days')}</h3><p>{t('Add an event, or link your Google Calendar.')}</p></div>;
  const tk = dayKey(today()), tm = dayKey(addDays(today(), 1));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {groups.map(g => (
        <div key={g.date}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 5, color: g.date === tk ? 'var(--accent)' : 'var(--text-dim)' }}>
            {g.date === tk ? t('Today') : g.date === tm ? t('Tomorrow') : fmt(parseKey(g.date), { weekday: 'long', month: 'short', day: 'numeric' })}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{g.items.map(it => <ItemRow key={it.key} it={it} onOpen={onOpen}/>)}</div>
        </div>
      ))}
    </div>
  );
}

function EventModal({ familyId, people, event, date, onClose, onSaved }) {
  useT();
  const [f, setF] = useState(() => event ? {
    ...event, start_time: event.start_time?.slice(0, 5) || '', end_time: event.end_time?.slice(0, 5) || '',
    end_date: event.end_date || '', repeat_until: event.repeat_until || '', location: event.location || '', notes: event.notes || '',
  } : { title: '', all_day: false, start_date: dayKey(date || today()), start_time: '17:00', end_date: '', end_time: '18:00',
        repeat: 'none', repeat_until: '', people: [], location: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [del, setDel] = useState(false);
  const set = p => setF(x => ({ ...x, ...p }));

  async function save() {
    setErr(null);
    if (!f.title.trim()) return setErr(t('Give the event a name.'));
    if (!f.all_day && !f.start_time) return setErr(t('Pick a start time, or make it all day.'));
    if (f.end_date && f.end_date < f.start_date) return setErr(t('It ends before it starts.'));
    if (!f.all_day && f.end_time && f.start_time && f.end_time < f.start_time && (!f.end_date || f.end_date === f.start_date)) return setErr(t('The end time is before the start time.'));
    setBusy(true);
    const row = {
      family_id: familyId, title: f.title.trim().slice(0, 120), all_day: !!f.all_day, start_date: f.start_date,
      start_time: f.all_day ? null : f.start_time || null, end_time: f.all_day ? null : f.end_time || null,
      end_date: f.end_date && f.end_date !== f.start_date ? f.end_date : null,
      repeat: f.repeat, repeat_until: f.repeat !== 'none' && f.repeat_until ? f.repeat_until : null,
      people: f.people, location: f.location.trim().slice(0, 200) || null, notes: f.notes.trim().slice(0, 500) || null,
    };
    const { error } = event
      ? await supabase.from('family_events').update(row).eq('id', event.id)
      : await supabase.from('family_events').insert(row);
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }
  async function remove() {
    setDel(false); setBusy(true);
    const { error } = await supabase.from('family_events').delete().eq('id', event.id);
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 8 }}>{event ? t('Edit event') : t('New event')}</div>
      <label className="fl" htmlFor="ev-title">{t('What')}</label>
      <input id="ev-title" className="fi" value={f.title} maxLength={120} placeholder={t("Emma's dentist")} onChange={e => set({ title: e.target.value })}/>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer', marginBottom: 8 }}>
        <input type="checkbox" checked={!!f.all_day} onChange={e => set({ all_day: e.target.checked })} style={{ width: 18, height: 18 }}/> {t('All day')}
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="ev-date">{t('Date')}</label>
          <input id="ev-date" className="fi" type="date" value={f.start_date} onChange={e => set({ start_date: e.target.value })}/></div>
        {!f.all_day && <>
          <div style={{ flex: 1, minWidth: 100 }}><label className="fl" htmlFor="ev-start">{t('Starts')}</label>
            <input id="ev-start" className="fi" type="time" value={f.start_time} onChange={e => set({ start_time: e.target.value })}/></div>
          <div style={{ flex: 1, minWidth: 100 }}><label className="fl" htmlFor="ev-end">{t('Ends')}</label>
            <input id="ev-end" className="fi" type="time" value={f.end_time} onChange={e => set({ end_time: e.target.value })}/></div>
        </>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="ev-enddate">{t('Last day')} <span style={{ fontWeight: 400 }}>({t('for trips')})</span></label>
          <input id="ev-enddate" className="fi" type="date" min={f.start_date} value={f.end_date} onChange={e => set({ end_date: e.target.value })}/></div>
        <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="ev-repeat">{t('Repeats')}</label>
          <select id="ev-repeat" className="fi" value={f.repeat} onChange={e => set({ repeat: e.target.value })}>
            {REPEATS.map(r => <option key={r.id} value={r.id}>{t(r.label)}</option>)}
          </select></div>
        {f.repeat !== 'none' && <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="ev-until">{t('Until')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
          <input id="ev-until" className="fi" type="date" min={f.start_date} value={f.repeat_until} onChange={e => set({ repeat_until: e.target.value })}/></div>}
      </div>
      <label className="fl">{t('Who')}</label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {people.map(p => {
          const on = f.people.includes(p.id);
          return (
            <button key={p.id} type="button" className="chip" aria-pressed={on} onClick={() => set({ people: on ? f.people.filter(x => x !== p.id) : [...f.people, p.id] })}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: on ? p.color : undefined, color: on ? '#fff' : undefined, borderColor: p.color }}>{p.name}</button>
          );
        })}
        {!people.length && <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t("Add people on the Chores tab to tag who's going.")}</span>}
      </div>
      <label className="fl" htmlFor="ev-loc">{t('Where')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input id="ev-loc" className="fi" value={f.location} maxLength={200} onChange={e => set({ location: e.target.value })}/>
      <label className="fl" htmlFor="ev-notes">{t('Notes')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input id="ev-notes" className="fi" value={f.notes} maxLength={500} onChange={e => set({ notes: e.target.value })}/>
      {event && event.repeat !== 'none' && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 8 }}>{t('Changes apply to every time this event repeats.')}</div>}
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
        {event && <button className="bd" style={{ padding: '8px 14px' }} onClick={() => setDel(true)} disabled={busy}>{t('Delete')}</button>}
      </div>
      <Confirm open={del} danger title={t('Delete this event?')} message={event?.repeat !== 'none' ? t('Every time it repeats is removed too.') : t('{title} comes off the calendar.', { title: event?.title })}
        onConfirm={remove} onCancel={() => setDel(false)}/>
    </Modal>
  );
}

function FeedsModal({ familyId, people, feeds, onClose }) {
  useT();
  const [list, setList] = useState(feeds);
  const [f, setF] = useState({ name: '', url: '', color: COLORS[4], person_id: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [ok, setOk] = useState(null);
  const [del, setDel] = useState(null);
  const reload = async () => { const { data } = await supabase.from('family_calendar_feeds').select('id, name, color, person_id, active').eq('family_id', familyId).order('created_at'); setList(data || []); };

  async function add() {
    setErr(null); setOk(null);
    const url = f.url.trim();
    if (!f.name.trim()) return setErr(t('Give it a name, like "Family" or "Mom\'s work".'));
    if (!/^(https|webcal):\/\/(calendar\.google\.com|outlook\.(office365|live)\.com|p\d+-(caldav|calendars)\.icloud\.com)\//i.test(url))
      return setErr(t('Paste the secret iCal address from Google Calendar. It starts with https://calendar.google.com/calendar/ical/'));
    setBusy(true);
    const { error } = await supabase.from('family_calendar_feeds').insert({ family_id: familyId, name: f.name.trim().slice(0, 60), url, color: f.color, person_id: f.person_id || null });
    setBusy(false);
    if (error) return setErr(errText(error));
    setF({ name: '', url: '', color: COLORS[(list.length + 5) % COLORS.length], person_id: '' });
    setOk(t('Linked. Its events show on the calendar within a few minutes.'));
    reload();
  }
  async function patch(id, p) { const { error } = await supabase.from('family_calendar_feeds').update(p).eq('id', id); if (error) setErr(errText(error)); reload(); }
  async function remove() { const id = del.id; setDel(null); const { error } = await supabase.from('family_calendar_feeds').delete().eq('id', id); if (error) setErr(errText(error)); reload(); }

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 6 }}>Google Calendar</div>
      <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55, marginBottom: 10 }}>
        {t('Show your Google calendars here and on the home screen (read-only; add and change events in Google). For each calendar, on a computer:')}
        <ol style={{ margin: '6px 0 0', paddingLeft: 20 }}>
          <li>{t('Open calendar.google.com, click the ⚙️ gear, then Settings.')}</li>
          <li>{t('On the left under "Settings for my calendars", click the calendar.')}</li>
          <li>{t('Scroll to "Integrate calendar" and copy the "Secret address in iCal format".')}</li>
          <li>{t("Paste it below. Anyone with that address can see the calendar, so it's kept private here and never shown again.")}</li>
        </ol>
      </div>
      {list.map(x => (
        <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderTop: '1px solid var(--border)', fontSize: 13 }}>
          <span style={{ width: 14, height: 14, borderRadius: 4, background: x.color, flexShrink: 0 }}/>
          <b style={{ flex: 1, opacity: x.active ? 1 : .5 }}>{x.name}</b>
          <select className="fi" aria-label={t('Whose calendar is {name}', { name: x.name })} value={x.person_id || ''} onChange={e => patch(x.id, { person_id: e.target.value || null })} style={{ width: 'auto', marginBottom: 0, padding: '4px 6px', fontSize: 12 }}>
            <option value="">{t('Everyone')}</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="bg" style={{ padding: '3px 9px', fontSize: 12 }} onClick={() => patch(x.id, { active: !x.active })}>{x.active ? t('Hide') : t('Show')}</button>
          <button className="bg" aria-label={t('Unlink {name}', { name: x.name })} style={{ padding: '3px 9px', fontSize: 12 }} onClick={() => setDel(x)}>✕</button>
        </div>
      ))}
      <div className="card" style={{ padding: '10px 12px', marginTop: 8 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="feed-name">{t('Name')}</label>
            <input id="feed-name" className="fi" value={f.name} maxLength={60} placeholder={t('Family')} onChange={e => setF({ ...f, name: e.target.value })}/></div>
          <div style={{ minWidth: 120 }}><label className="fl" htmlFor="feed-person">{t('Whose')}</label>
            <select id="feed-person" className="fi" value={f.person_id} onChange={e => setF({ ...f, person_id: e.target.value })}>
              <option value="">{t('Everyone')}</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
        </div>
        <label className="fl" htmlFor="feed-url">{t('Secret address in iCal format')}</label>
        <input id="feed-url" className="fi" value={f.url} maxLength={1000} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" autoComplete="off" spellCheck={false} onChange={e => setF({ ...f, url: e.target.value })}/>
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
          {COLORS.map(c => <button key={c} type="button" aria-label={`${t('Color')} ${c}`} aria-pressed={f.color === c} onClick={() => setF({ ...f, color: c })}
            style={{ width: 24, height: 24, borderRadius: 7, background: c, border: f.color === c ? '3px solid var(--text)' : '2px solid transparent', cursor: 'pointer' }}/>)}
        </div>
        {err && <div className="al al-e">{err}</div>}
        {ok && <div className="al al-s">{ok}</div>}
        <button className="bp" onClick={add} disabled={busy}>{busy ? <Spinner/> : t('Link this calendar')}</button>
      </div>
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Done')}</button>
      <Confirm open={!!del} title={t('Unlink {name}?', { name: del?.name })} message={t('Its events come off the Littleloop calendar. Nothing changes in Google.')} onConfirm={remove} onCancel={() => setDel(null)}/>
    </Modal>
  );
}
