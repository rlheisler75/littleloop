// Parent side: the family chore chart. Today (tick chores for any day), Week (who's done what),
// and Setup (people with private links/PINs, chores with their schedules and rotations).
import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Modal, Confirm } from '../../components/ui/Modal';
import ChoreEditor from './ChoreEditor';
import { StarsPanel, SeasonPrize, RewardsSetup } from './Rewards';
import {
  COLORS, WEEKDAYS, WEEK_ORDER, board, tally, checkKey, checkSet, dayKey, today, addDays, monday,
  seasonOf, SEASONS, loadChores, errText, linkUrl, scheduleText,
} from './chores';
import { useT, t, locale, dayShort } from '../../lib/i18n';

export const Dot = ({ p, size = 28 }) => (
  <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: p?.color || '#999', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.45, fontWeight: 800, flexShrink: 0 }}>
    {(p?.name || '?').trim()[0]?.toUpperCase()}
  </span>
);

export function CheckBox({ on, color, onClick, label, small }) {
  const s = small ? 34 : 40;
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={label}
      style={{ width: s, height: s, minWidth: s, borderRadius: 11, border: `3px solid ${color}`, background: on ? color : 'transparent', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
      {on && <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/></svg>}
    </button>
  );
}

// One chore row: box(es), title + why, person.
export function ChoreRow({ item, person, done, onToggle, hidePerson }) {
  const c = person?.color || '#999';
  const allDone = item.slots.every(s => done.has(checkKey(item.chore.id, item.period, s)));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px 8px 8px', background: 'var(--card-bg)', border: '1px solid var(--border)', borderLeft: `5px solid ${c}`, borderRadius: 14 }}>
      <div style={{ display: 'flex', gap: 5 }}>
        {item.slots.map(s => (
          <CheckBox key={s} on={done.has(checkKey(item.chore.id, item.period, s))} color={c} small={item.slots.length > 1}
            label={`${item.chore.title}${item.slots.length > 1 ? (s ? ` (${t('night')})` : ` (${t('morning')})`) : ''}, ${person?.name || ''}`}
            onClick={() => onToggle(item, s)}/>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, textDecoration: allDone ? 'line-through' : 'none', color: allDone ? 'var(--text-faint)' : 'var(--text)' }}>{item.chore.title}</div>
        {item.why && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 1 }}>{item.why}</div>}
      </div>
      {item.chore.stars > 0 && <span style={{ fontSize: 12, fontWeight: 800, color: '#B07800', whiteSpace: 'nowrap' }}>★{item.chore.stars}</span>}
      {!hidePerson && <span style={{ fontSize: 12, fontWeight: 700, color: '#fff', background: c, borderRadius: 10, padding: '3px 9px', whiteSpace: 'nowrap' }}>{person?.name}</span>}
    </div>
  );
}

const fmtDay = d => d.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' });

export default function ChoresTab({ familyId, familyName, children = [], members = [] }) {
  useT();
  const [data, setData] = useState(null);
  const [view, setView] = useState('today');
  const [day, setDay] = useState(today());
  const [who, setWho] = useState(null);
  const [err, setErr] = useState(null);

  const load = useCallback(async () => {
    const d = await loadChores(familyId, day);
    if (d.error) setErr(errText(d.error));
    setData(d);
  }, [familyId, day]);
  useEffect(() => { load(); }, [load]);
  // Kids tick chores from their own links: refresh when the parent comes back to the app.
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [load]);

  if (!data) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const people = data.people;
  const activePeople = people.filter(p => p.active);
  const done = checkSet(data.checks);

  async function toggle(item, slot) {
    const key = checkKey(item.chore.id, item.period, slot);
    const was = done.has(key);
    const row = { family_id: familyId, chore_id: item.chore.id, person_id: item.who, period_key: item.period, slot };
    setData(d => ({ ...d, checks: was ? d.checks.filter(r => checkKey(r.chore_id, String(r.period_key).slice(0, 10), r.slot) !== key) : [...d.checks, row] }));
    const { error } = was
      ? await supabase.from('family_chore_checks').delete().eq('chore_id', item.chore.id).eq('period_key', item.period).eq('slot', slot)
      : await supabase.from('family_chore_checks').upsert(row, { onConflict: 'chore_id,period_key,slot', ignoreDuplicates: true });
    if (error) { setErr(errText(error)); load(); }
  }

  const views = [{ id: 'today', label: t('Today') }, { id: 'week', label: t('Week') }, { id: 'setup', label: t('Setup') }];
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600 }}>{t('Chores')}</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {views.map(v => (
            <button key={v.id} className="chip" onClick={() => setView(v.id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: view === v.id ? 'var(--accent)' : undefined, color: view === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
        </div>
      </div>
      {err && <div className="al al-e" style={{ marginBottom: 12 }} onClick={() => setErr(null)}>{err}</div>}

      {!people.length && view !== 'setup'
        ? <StartChart familyId={familyId} children={children} members={members} onDone={() => { load(); setView('setup'); }} onError={setErr}/>
        : view === 'today' ? <TodayView data={data} people={activePeople} day={day} setDay={setDay} who={who} setWho={setWho} done={done} onToggle={toggle}/>
        : view === 'week' ? <WeekView data={data} people={activePeople} day={day} setDay={setDay} done={done}/>
        : <Setup familyId={familyId} familyName={familyName} data={data} children={children} members={members} reload={load} onError={setErr}/>}
    </div>
  );
}

function DayNav({ day, setDay, week }) {
  const now = today();
  const label = week
    ? t('Week of {date}', { date: monday(day).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) })
    : dayKey(day) === dayKey(now) ? t('Today') : fmtDay(day);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
      <button className="bg" aria-label={t('Back')} style={{ padding: '6px 12px' }} onClick={() => setDay(addDays(day, week ? -7 : -1))}>‹</button>
      <div style={{ flex: 1, textAlign: 'center', fontWeight: 700, fontSize: 15 }}>{label}</div>
      <button className="bg" aria-label={t('Forward')} style={{ padding: '6px 12px' }} onClick={() => setDay(addDays(day, week ? 7 : 1))}>›</button>
      {dayKey(day) !== dayKey(now) && <button className="bg" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setDay(now)}>{t('Today')}</button>}
    </div>
  );
}

function TodayView({ data, people, day, setDay, who, setWho, done, onToggle }) {
  const b = useMemo(() => board(data.chores, data.people, day), [data.chores, data.people, day]);
  const P = Object.fromEntries(data.people.map(p => [p.id, p]));
  const show = it => !who || it.who === who;
  const day_ = b.day.filter(show), week = b.week.filter(show);
  return (
    <div>
      <DayNav day={day} setDay={setDay}/>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(people.length, 5) || 1}, minmax(0,1fr))`, gap: 8, marginBottom: 16 }}>
        {people.map(p => {
          const tl = tally([...b.day, ...b.week].filter(i => i.who === p.id), done);
          const pct = tl.total ? tl.got / tl.total : 0;
          return (
            <button key={p.id} onClick={() => setWho(who === p.id ? null : p.id)} aria-pressed={who === p.id}
              style={{ background: who === p.id ? `${p.color}22` : 'var(--card-bg)', border: `2px solid ${who === p.id ? p.color : 'var(--border)'}`, borderRadius: 14, padding: '10px 4px 8px', cursor: 'pointer', color: 'var(--text)' }}>
              <Ring pct={pct} color={p.color}/>
              <div style={{ fontWeight: 700, fontSize: 13, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{tl.got}/{tl.total}</div>
            </button>
          );
        })}
      </div>
      <Section title={dayKey(day) === dayKey(today()) ? t('Today') : fmtDay(day)} hint={who ? t("{name}'s chores. Tap their circle again to see everyone.", { name: P[who]?.name }) : t("Tap a box when it's done.")}>
        {day_.length ? day_.map(it => <ChoreRow key={it.chore.id} item={it} person={P[it.who]} done={done} onToggle={onToggle} hidePerson={!!who}/>)
          : <Empty>{t('Nothing on this day.')}</Empty>}
      </Section>
      <Section title={t('This week')} hint={t('Due by Sunday.')}>
        {week.length ? week.map(it => <ChoreRow key={it.chore.id} item={it} person={P[it.who]} done={done} onToggle={onToggle} hidePerson={!!who}/>)
          : <Empty>{t('No weekly chores this week.')}</Empty>}
      </Section>
      <StarsPanel chores={data.chores} people={data.people} done={done} settings={data.settings} day={day}/>
      <SeasonPrize chores={data.chores} people={data.people} done={done} settings={data.settings}/>
    </div>
  );
}

export function Ring({ pct, color, size = 52 }) {
  const r = size / 2 - 5, C = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ display: 'block', margin: '0 auto' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth="7"/>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform={`rotate(-90 ${size / 2} ${size / 2})`}/>
      <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.24} fontWeight="800" fill="currentColor">{Math.round(pct * 100)}%</text>
    </svg>
  );
}

export const Section = ({ title, hint, children }) => (
  <div style={{ marginBottom: 18 }}>
    <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600 }}>{title}</div>
    {hint && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 8 }}>{hint}</div>}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>{children}</div>
  </div>
);
export const Empty = ({ children }) => <div style={{ fontSize: 13, color: 'var(--text-faint)', fontStyle: 'italic', padding: '6px 2px' }}>{children}</div>;

// A grid of the week: each person's daily chores per day, and their weekly ones.
function WeekView({ data, people, day, setDay, done }) {
  const mon = monday(day);
  const days = [...Array(7)].map((_, i) => addDays(mon, i));
  const boards = days.map(d => board(data.chores, data.people, d));
  const cell = (pid, i) => tally(boards[i].day.filter(x => x.who === pid), done);
  return (
    <div>
      <DayNav day={day} setDay={setDay} week/>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 4, fontSize: 13 }}>
          <thead><tr>
            <th/>
            {days.map(d => <th key={dayKey(d)} style={{ fontWeight: 700, color: 'var(--text-faint)', fontSize: 12 }}>{dayShort(d.getDay())}</th>)}
            <th style={{ fontWeight: 700, color: 'var(--text-faint)', fontSize: 12 }}>{t('Weekly')}</th>
          </tr></thead>
          <tbody>
            {people.map(p => {
              const w = tally(boards[0].week.filter(x => x.who === p.id), done);
              return (
                <tr key={p.id}>
                  <td style={{ whiteSpace: 'nowrap', fontWeight: 700, paddingRight: 6 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Dot p={p} size={22}/>{p.name}</span></td>
                  {days.map((d, i) => <Cell key={i} tl={cell(p.id, i)} color={p.color}/>)}
                  <Cell tl={w} color={p.color}/>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 8 }}>{t('Each box shows chores done out of chores due. Tap Today and pick a day to tick chores off.')}</div>
    </div>
  );
}
function Cell({ tl, color }) {
  if (!tl.total) return <td style={{ textAlign: 'center', color: 'var(--text-faint)' }}>–</td>;
  const full = tl.got === tl.total;
  return (
    <td style={{ textAlign: 'center', borderRadius: 8, padding: '6px 2px', fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
      background: full ? color : `color-mix(in srgb, ${color} ${Math.round((tl.got / tl.total) * 35) + 8}%, transparent)`, color: full ? '#fff' : 'var(--text)' }}>
      {tl.got}/{tl.total}
    </td>
  );
}

// First visit: put everyone in the family on the chart.
function StartChart({ familyId, children, members, onDone, onError }) {
  const [busy, setBusy] = useState(false);
  const kids = children.map(c => ({ name: c.preferred_name || c.name, child_id: c.id, color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null }));
  const adults = members.filter(m => m.status === 'active' && (m.role === 'admin' || m.role === 'member')).map(m => ({ name: (m.name || '').split(' ')[0] || t('Parent'), member_id: m.id }));
  const everyone = [...kids, ...adults];
  async function start() {
    setBusy(true);
    const rows = everyone.map((p, i) => ({ family_id: familyId, name: p.name.slice(0, 40), color: p.color || COLORS[i % COLORS.length], child_id: p.child_id || null, member_id: p.member_id || null, sort: i }));
    const { error } = rows.length ? await supabase.from('family_chore_people').insert(rows) : { error: null };
    setBusy(false);
    if (error) onError(errText(error)); else onDone();
  }
  return (
    <div className="card" style={{ textAlign: 'center', padding: '28px 20px' }}>
      <div style={{ fontSize: 40 }}>🧹</div>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, margin: '6px 0' }}>{t('Start your family chore chart')}</div>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', maxWidth: 460, margin: '0 auto 16px', lineHeight: 1.6 }}>
        {t('Set up daily and weekly chores, take turns week by week, and give each person a private link to check off their own chores on their phone. No account needed for the kids.')}
      </p>
      {everyone.length > 0 && <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 16 }}>
        {everyone.map((p, i) => <span key={i} className="chip">{p.name}</span>)}
      </div>}
      <button className="bp" disabled={busy} onClick={start}>{busy ? <Spinner/> : everyone.length ? t('Add everyone and start') : t('Start')}</button>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 10 }}>{t('You can add or remove people next.')}</div>
    </div>
  );
}

// ── Setup ─────────────────────────────────────────────────────────────────
function Setup({ familyId, familyName, data, reload, onError }) {
  const [edit, setEdit] = useState(null);       // chore being edited, {} for new
  const [pinFor, setPinFor] = useState(null);
  const [linkFor, setLinkFor] = useState(null);
  const [newName, setNewName] = useState('');
  const [removeChore, setRemoveChore] = useState(null);
  const people = data.people;
  const chores = data.chores.filter(c => c.active);

  async function upd(p, patch) {
    const { error } = await supabase.from('family_chore_people').update(patch).eq('id', p.id);
    if (error) onError(errText(error)); reload();
  }
  async function addPerson() {
    const name = newName.trim(); if (!name) return;
    const { error } = await supabase.from('family_chore_people').insert({ family_id: familyId, name: name.slice(0, 40), color: COLORS[people.length % COLORS.length], sort: people.length });
    if (error) onError(errText(error)); else setNewName('');
    reload();
  }
  async function move(p, dir) {
    const list = [...people]; const i = list.indexOf(p); const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await Promise.all(list.map((x, k) => x.sort !== k ? supabase.from('family_chore_people').update({ sort: k }).eq('id', x.id) : null));
    reload();
  }
  const season = seasonOf(today());

  return (
    <div>
      <Section title={t('People')} hint={t('Tap a colour to change it. A private link lets someone check off their own chores without an account.')}>
        {people.map((p, i) => (
          <div key={p.id} className="card" style={{ padding: '10px 12px', opacity: p.active ? 1 : 0.55 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Dot p={p}/>
              <input className="fi" aria-label={t('Name')} defaultValue={p.name} maxLength={40} style={{ flex: '1 1 120px', marginBottom: 0, padding: '7px 10px' }}
                onBlur={e => { const v = e.target.value.trim(); if (v && v !== p.name) upd(p, { name: v }); }}/>
              <button className="bg" aria-label={t('Move up')} style={{ padding: '5px 9px' }} disabled={i === 0} onClick={() => move(p, -1)}>↑</button>
              <button className="bg" aria-label={t('Move down')} style={{ padding: '5px 9px' }} disabled={i === people.length - 1} onClick={() => move(p, 1)}>↓</button>
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', margin: '8px 0' }}>
              {COLORS.map(c => <button key={c} aria-label={`Colour ${c}`} onClick={() => upd(p, { color: c })}
                style={{ width: 24, height: 24, borderRadius: '50%', background: c, border: p.color.toLowerCase() === c.toLowerCase() ? '3px solid var(--text)' : '2px solid transparent', cursor: 'pointer', padding: 0 }}/>)}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => setLinkFor(p)}>🔗 {p.link_token ? t('Private link') : t('Make a private link')}</button>
              <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => setPinFor(p)}>🔒 {data.pins.has(p.id) ? t('PIN is on') : t('Add a PIN')}</button>
              <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => upd(p, { active: !p.active })}>{p.active ? t('Take off the chart') : t('Put back on the chart')}</button>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="fi" placeholder={t('Add a person (name)')} value={newName} maxLength={40} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addPerson()} style={{ marginBottom: 0 }}/>
          <button className="bp" onClick={addPerson} disabled={!newName.trim()}>{t('Add')}</button>
        </div>
      </Section>

      <Section title={t('Chores')} hint={t("It's {season} now; chores set for other seasons are hidden on the chart until then.", { season: t(SEASONS.find(s => s.id === season).label).toLowerCase() })}>
        {chores.length === 0 && <Empty>{t('No chores yet. Add the first one.')}</Empty>}
        {chores.map(c => {
          const s = scheduleText(c, people);
          const off = (c.seasons || []).length && !c.seasons.includes(season);
          return (
            <button key={c.id} className="card" onClick={() => setEdit(c)} style={{ textAlign: 'left', padding: '10px 12px', cursor: 'pointer', color: 'var(--text)', opacity: off ? 0.6 : 1, display: 'block', width: '100%' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{c.title}</span>
                {c.stars > 0 && <span style={{ fontSize: 12, fontWeight: 800, color: '#B07800' }}>★{c.stars}</span>}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>{s.when}</div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{s.who}</div>
            </button>
          );
        })}
        <button className="bp" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit({})} disabled={!people.length}>{t('+ Add a chore')}</button>
      </Section>

      <RewardsSetup key={JSON.stringify(data.settings || {})} familyId={familyId} familyName={familyName} data={data} reload={reload} onError={onError}/>

      {edit && <ChoreEditor familyId={familyId} stickersOn={!!data.settings?.stickers_on} chore={edit.id ? edit : null} people={people.filter(p => p.active)} chores={data.chores}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} onRemove={c => { setEdit(null); setRemoveChore(c); }}/>}
      <Confirm open={!!removeChore} title={t('Remove this chore?')} danger
        message={t('"{title}" comes off the chart. Check-offs already made stay in the history.', { title: removeChore?.title })}
        onCancel={() => setRemoveChore(null)}
        onConfirm={async () => { const { error } = await supabase.from('family_chores').update({ active: false }).eq('id', removeChore.id); if (error) onError(errText(error)); setRemoveChore(null); reload(); }}/>
      {pinFor && <PinModal person={pinFor} hasPin={data.pins.has(pinFor.id)} onClose={() => setPinFor(null)} onSaved={() => { setPinFor(null); reload(); }}/>}
      {linkFor && <LinkModal person={people.find(p => p.id === linkFor.id) || linkFor} hasPin={data.pins.has(linkFor.id)} onClose={() => setLinkFor(null)} reload={reload} onError={onError}/>}
    </div>
  );
}

function LinkModal({ person, hasPin, onClose, reload, onError }) {
  const [copied, setCopied] = useState(false);
  const url = person.link_token ? linkUrl(person.link_token) : null;
  async function setToken(token) {
    const { error } = await supabase.from('family_chore_people').update({ link_token: token }).eq('id', person.id);
    if (error) onError(errText(error));
    setCopied(false); reload();
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); }
  }
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 6 }}>{t("{name}'s private link", { name: person.name })}</div>
      {url ? <>
        <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 10 }}>
          {t('Send this to {name} or open it on their phone and add it to the home screen. It shows only the chore chart, and only lets them check off their own chores.', { name: person.name })} {hasPin ? t("They'll need their PIN.") : t('Add a PIN if siblings share phones.')}
        </p>
        <div style={{ fontSize: 12, wordBreak: 'break-all', background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 10px', marginBottom: 10 }}>{url}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="bp" onClick={copy}>{copied ? t('Copied') : t('Copy link')}</button>
          <button className="bg" onClick={() => setToken(crypto.randomUUID())}>{t('Make a new link')}</button>
          <button className="bd" style={{ padding: '9px 14px' }} onClick={() => setToken(null)}>{t('Turn off')}</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 10 }}>{t('A new link stops the old one from working.')}</div>
      </> : <>
        <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 14 }}>
          {t('A private link lets {name} see the family chart and check off their own chores without an account.', { name: person.name })}
        </p>
        <button className="bp" onClick={() => setToken(crypto.randomUUID())}>{t('Make the link')}</button>
      </>}
      <div style={{ marginTop: 14 }}><button className="bg" onClick={onClose}>{t('Done')}</button></div>
    </Modal>
  );
}

function PinModal({ person, hasPin, onClose, onSaved }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(null);
  async function save(v) {
    const { error } = await supabase.rpc('set_chore_pin', { p_person: person.id, p_pin: v });
    if (error) setErr(errText(error)); else onSaved();
  }
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 6 }}>{t('PIN for {name}', { name: person.name })}</div>
      <p style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, marginBottom: 10 }}>
        {t("With a PIN, {name}'s private link asks for these 4 digits first. Five wrong tries lock it for 15 minutes.", { name: person.name })}
      </p>
      <label className="fl" htmlFor="chore-pin">{hasPin ? t('New PIN') : 'PIN'}</label>
      <input id="chore-pin" className="fi" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} style={{ letterSpacing: 6, fontSize: 20, maxWidth: 140 }}/>
      {err && <div className="al al-e" style={{ marginBottom: 10 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="bp" disabled={pin.length !== 4} onClick={() => save(pin)}>{t('Save PIN')}</button>
        {hasPin && <button className="bd" style={{ padding: '9px 14px' }} onClick={() => save(null)}>{t('Remove PIN')}</button>}
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}
