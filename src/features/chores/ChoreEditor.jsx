// Add or edit one chore: what, how often, which seasons, who does it and how they take turns.
import { useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { IconPicker } from './Rewards';
import { SCHEDULES, SEASONS, WEEK_ORDER, assignee, makeCtx, today, addDays, monday, errText, weekParity } from './chores';
import { useT, t, locale, dayShort } from '../../lib/i18n';

const Chip = ({ on, children, onClick, color, label }) => (
  <button type="button" className="chip" aria-pressed={on} aria-label={label} onClick={onClick}
    style={{ cursor: 'pointer', fontWeight: 700, minHeight: 34, background: on ? (color || 'var(--accent)') : undefined, color: on ? '#fff' : undefined, borderColor: on ? (color || 'var(--accent)') : undefined }}>
    {children}
  </button>
);
const Label = ({ children, hint }) => (
  <div style={{ margin: '14px 0 6px' }}>
    <div className="fl" style={{ marginBottom: 0 }}>{children}</div>
    {hint && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{hint}</div>}
  </div>
);

const ASSIGN = [
  { id: 'fixed',   label: 'One person' },
  { id: 'rotate',  label: 'Take turns each week' },
  { id: 'weekday', label: 'Different by day' },
];

export default function ChoreEditor({ familyId, chore, people, chores, onClose, onSaved, onRemove, stickersOn }) {
  useT();
  const [f, setF] = useState(() => ({
    title: '', note: '', stars: 1, schedule: 'daily', days: [], every_months: 2, seasons: [],
    assign: 'fixed', people: [], weekday_people: {}, rotate_offset: 0, not_same_as: null, twice_daily: false, icon: null,
    ...(chore || {}),
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = patch => setF(x => ({ ...x, ...patch }));
  const daily = f.schedule === 'daily' || f.schedule === 'days';
  const assign = f.schedule === 'months' ? 'turns' : (!daily && f.assign === 'weekday' ? 'rotate' : f.assign);
  const P = Object.fromEntries(people.map(p => [p.id, p]));

  // People in turn order: tap to add at the end, tap again to take out.
  const togglePerson = id => {
    if (assign === 'fixed') return set({ people: f.people[0] === id ? [] : [id] });
    set({ people: f.people.includes(id) ? f.people.filter(x => x !== id) : [...f.people, id] });
  };
  const toggleDayPerson = (d, id) => {
    const cur = f.weekday_people[d] || [];
    set({ weekday_people: { ...f.weekday_people, [d]: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] } });
  };

  // Preview the next few days/weeks with the settings as they are now.
  const preview = useMemo(() => {
    const c = { ...f, id: chore?.id || 'new', assign, active: true };
    const all = [...chores.filter(x => x.id !== c.id), c];
    const ctx = makeCtx(all, people.map(p => ({ ...p, active: true })));
    const now = today();
    if (daily) {
      const rows = [];
      for (let i = 0; i < 14 && rows.length < 7; i++) {
        const d = addDays(now, i); const w = assignee(c, d, ctx);
        if (w) rows.push(`${i === 0 ? t('Today') : d.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' })}: ${P[w]?.name}`);
      }
      return rows;
    }
    const rows = [];
    for (let i = 0; i < 26 && rows.length < (f.schedule === 'months' ? 6 : 4); i++) {
      const d = addDays(monday(now), 7 * i); const w = assignee(c, d, ctx);
      if (w) rows.push(`${i === 0 ? t('This week') : t('Week of {date}', { date: d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) })}: ${P[w]?.name}`);
    }
    return rows;
  }, [f, assign, daily, chores, people, chore?.id]);

  async function save() {
    setErr(null);
    if (!f.title.trim()) return setErr(t('Give the chore a name.'));
    if (f.schedule === 'days' && !f.days.length) return setErr(t('Pick at least one day.'));
    if (assign === 'weekday' ? !Object.values(f.weekday_people).some(v => v.length) : !f.people.length) return setErr(t('Pick who does it.'));
    setBusy(true);
    const row = {
      family_id: familyId, title: f.title.trim().slice(0, 80), note: (f.note || '').trim().slice(0, 200) || null,
      stars: Math.max(0, Math.min(20, Number(f.stars) || 0)), schedule: f.schedule, days: f.schedule === 'days' ? f.days : [],
      every_months: f.every_months, seasons: f.seasons.length === 4 ? [] : f.seasons, assign,
      people: assign === 'weekday' ? [] : f.people,
      weekday_people: assign === 'weekday' ? Object.fromEntries(Object.entries(f.weekday_people).filter(([, v]) => v.length)) : {},
      rotate_offset: f.rotate_offset || 0, not_same_as: daily ? (f.not_same_as || null) : null, twice_daily: daily && f.twice_daily, icon: f.icon || null,
      week_parity: f.schedule === 'months' ? null : (f.week_parity ?? null),
    };
    const { error } = chore
      ? await supabase.from('family_chores').update(row).eq('id', chore.id)
      : await supabase.from('family_chores').insert({ ...row, sort: chores.length });
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }

  const others = chores.filter(c => c.active && c.id !== chore?.id && (c.schedule === 'daily' || c.schedule === 'days'));
  const turnsCount = assign === 'weekday' ? Math.max(0, ...Object.values(f.weekday_people).map(v => v.length)) : f.people.length;

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 8 }}>{chore ? t('Edit chore') : t('New chore')}</div>
      <label className="fl" htmlFor="ch-title">{t('Chore')}</label>
      <input id="ch-title" className="fi" value={f.title} maxLength={80} placeholder={t('Unload the dishwasher')} onChange={e => set({ title: e.target.value })}/>
      <label className="fl" htmlFor="ch-note">{t('Note (optional)')}</label>
      <input id="ch-note" className="fi" value={f.note || ''} maxLength={200} placeholder={t('Goes out Tuesday morning')} onChange={e => set({ note: e.target.value })}/>

      <Label>{t('How often')}</Label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {SCHEDULES.map(s => <Chip key={s.id} on={f.schedule === s.id} onClick={() => set({ schedule: s.id })}>{t(s.label)}</Chip>)}
      </div>
      {f.schedule === 'days' && <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
        {WEEK_ORDER.map(d => <Chip key={d} on={f.days.includes(d)} onClick={() => set({ days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d] })}>{dayShort(d)}</Chip>)}
      </div>}
      {f.schedule === 'months' && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 13 }}>
        {t('Everyone once every')}
        <select className="fi" value={f.every_months} onChange={e => set({ every_months: Number(e.target.value) })} style={{ width: 'auto', marginBottom: 0, padding: '6px 8px' }}>
          {[1, 2, 3, 4, 6, 12].map(n => <option key={n} value={n}>{n === 1 ? t('month') : t('{n} months', { n })}</option>)}
        </select>
        <span style={{ color: 'var(--text-faint)' }}>, {t('one person per week')}</span>
      </div>}
      {f.schedule !== 'months' && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={f.week_parity != null} onChange={e => set({ week_parity: e.target.checked ? weekParity(today()) : null })} style={{ width: 18, height: 18 }}/>
          {t('Every other week')}
        </label>
        {f.week_parity != null && (
          <select className="fi" value={f.week_parity === weekParity(today()) ? 'this' : 'next'} aria-label={t('Which weeks')}
            onChange={e => set({ week_parity: e.target.value === 'this' ? weekParity(today()) : 1 - weekParity(today()) })}
            style={{ width: 'auto', marginBottom: 0, padding: '6px 8px' }}>
            <option value="this">{t('starting this week')}</option>
            <option value="next">{t('starting next week')}</option>
          </select>
        )}
      </div>}
      {daily && <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 13, cursor: 'pointer' }}>
        <input type="checkbox" checked={!!f.twice_daily} onChange={e => set({ twice_daily: e.target.checked })} style={{ width: 18, height: 18 }}/>
        {t('Twice a day (morning and night boxes), like brushing teeth')}
      </label>}

      <Label hint={t('Leave all off for every season.')}>{t('Seasons')}</Label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {SEASONS.map(s => <Chip key={s.id} on={f.seasons.includes(s.id)} onClick={() => set({ seasons: f.seasons.includes(s.id) ? f.seasons.filter(x => x !== s.id) : [...f.seasons, s.id] })}>{t(s.label)} <span style={{ fontWeight: 500, opacity: .8 }}>{t(s.months)}</span></Chip>)}
      </div>

      <Label hint={assign === 'turns' ? t('Tap people in the order they take their turn.') : assign === 'rotate' ? t('Tap people in the order they take turns.') : assign === 'weekday' ? t('Pick who does it each day. Two or more on a day take turns week by week.') : null}>{t('Who does it')}</Label>
      {f.schedule !== 'months' && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {ASSIGN.filter(a => daily || a.id !== 'weekday').map(a => <Chip key={a.id} on={assign === a.id} onClick={() => set({ assign: a.id, people: a.id === 'fixed' ? f.people.slice(0, 1) : f.people })}>{t(a.label)}</Chip>)}
      </div>}
      {assign !== 'weekday'
        ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {people.map(p => {
              const i = f.people.indexOf(p.id);
              return <Chip key={p.id} on={i >= 0} color={p.color} onClick={() => togglePerson(p.id)} label={p.name}>{i >= 0 && assign !== 'fixed' ? `${i + 1}. ` : ''}{p.name}</Chip>;
            })}
          </div>
        : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {WEEK_ORDER.filter(d => f.schedule !== 'days' || f.days.includes(d)).map(d => (
              <div key={d} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ width: 36, fontWeight: 700, fontSize: 13 }}>{dayShort(d)}</span>
                {people.map(p => {
                  const list = f.weekday_people[d] || []; const i = list.indexOf(p.id);
                  return <Chip key={p.id} on={i >= 0} color={p.color} label={`${dayShort(d)} ${p.name}`} onClick={() => toggleDayPerson(d, p.id)}>{i >= 0 && list.length > 1 ? `${i + 1}. ` : ''}{p.name}</Chip>;
                })}
              </div>
            ))}
          </div>}

      {daily && others.length > 0 && <>
        <Label hint={t('If the person is already doing that chore the same day, the next person in turn takes this one. Like: whoever cooks skips cleanup.')}>{t('Not the same person as')}</Label>
        <select className="fi" value={f.not_same_as || ''} onChange={e => set({ not_same_as: e.target.value || null })}>
          <option value="">{t('No rule')}</option>
          {others.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}>
        <label className="fl" htmlFor="ch-stars" style={{ marginBottom: 0 }}>{t('Stars')}</label>
        <input id="ch-stars" className="fi" type="number" min={0} max={20} value={f.stars} onChange={e => set({ stars: e.target.value })} style={{ width: 80, marginBottom: 0 }}/>
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('Bigger jobs can earn more.')}</span>
      </div>

      {(stickersOn || f.icon) && <>
        <Label hint={t("Shown on printed sticker charts, for kids who can't read yet.")}>{t('Picture')}</Label>
        <IconPicker value={f.icon} onChange={v => set({ icon: v })}/>
      </>}

      {preview.length > 0 && (
        <div style={{ marginTop: 14, background: 'var(--input-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div className="fl" style={{ marginBottom: 0 }}>{t('Coming up')}</div>
            {turnsCount > 1 && <button type="button" className="bg" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => set({ rotate_offset: (f.rotate_offset || 0) + 1 })}>{t('Shift turns by one')}</button>}
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.7, marginTop: 4 }}>{preview.map(r => <div key={r}>{r}</div>)}</div>
        </div>
      )}

      {err && <div className="al al-e" style={{ margin: '12px 0 0' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
        <button className="bp" onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose}>{t('Cancel')}</button>
        {chore && <button className="bd" style={{ padding: '9px 14px', marginLeft: 'auto' }} onClick={() => onRemove(chore)}>{t('Remove')}</button>}
      </div>
    </Modal>
  );
}
