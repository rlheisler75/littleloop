// Cleaning (phase 5B): today's checklist by area, overdue weekly/monthly tasks, the lists
// themselves (director/office edit), and a month printout for licensing visits.
// Task and area names are the daycare's own text; the printout stays English.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Confirm } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { errText } from './api';
import { localDate, addDays } from './enrollment';
import { esc, printWindow } from './learning';
import {
  AREA_KINDS, kindOf, FREQUENCIES, WEEKDAYS, isTally, freqText, roomKind, addArea, seedCleaning,
  isOpenDay, cycleStatus, summarize, loadCleaning, timeText, initials,
} from './cleaning';
import { useT, dateLocale } from '../../lib/i18n';

const SHARED_KINDS = { housekeeper: ['bathroom', 'office', 'playground', 'nap', 'other'], cook: ['kitchen'] };

// freqText in the screen's language
const weekdayName = (i, opts) => new Date(2026, 0, 4 + i, 12).toLocaleDateString(dateLocale(), opts);   // Jan 4 2026 is a Sunday
function freqT(t, task) {
  if (task.frequency === 'weekly')  return `${t('Weekly')} · ${weekdayName(task.weekday ?? 5, { weekday: 'short' })}`;
  if (task.frequency === 'monthly') return `${t('Monthly')} · ${t('day {n}', { n: task.month_day ?? 1 })}`;
  const f = FREQUENCIES.find(x => x.id === task.frequency);
  return f ? t(f.label) : task.frequency;
}
const shortDate = iso => new Date(iso + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric' });

export default function CleaningTab({ facility, facilityId, me, userId, manager }) {
  const t = useT();
  const [data,   setData]   = useState(null);
  const [rooms,  setRooms]  = useState([]);
  const [view,   setView]   = useState('today');
  const [notice, setNotice] = useState(null);
  const today = localDate();

  const load = useCallback(async () => {
    const [d, { data: rm }] = await Promise.all([
      loadCleaning(facilityId),
      supabase.from('classrooms').select('id, name, age_group, active').eq('facility_id', facilityId).eq('active', true).order('sort').order('name'),
    ]);
    // First visit by a director/office: set up the starter checklists
    if (manager && d.areas.length === 0) {
      const { error } = await seedCleaning(facilityId, rm || []);
      if (error) { setNotice({ t: 'e', m: errText(error) }); setData(d); setRooms(rm || []); return; }
      setNotice({ t: 'i', m: 'starter' });
      setRooms(rm || []); setData(await loadCleaning(facilityId));
      return;
    }
    setRooms(rm || []); setData(d);
  }, [facilityId, manager]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const sum = summarize(data.tasks, data.todayLogs, data.cycleLogs, data.weekends, today);
  const views = [
    { id: 'today', label: t('Today') },
    { id: 'overdue', label: sum.overdue ? t('Overdue ({n})', { n: sum.overdue }) : t('Overdue') },
    ...(manager ? [{ id: 'lists', label: t('Checklists') }] : []),
  ];
  const active = views.some(v => v.id === view) ? view : 'today';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Cleaning')}</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {views.map(v => (
            <button key={v.id} className="chip" onClick={() => setView(v.id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: active === v.id ? 'var(--accent)' : undefined, color: active === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
          {manager && <button className="chip" style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700 }} onClick={() => printMonth(facility, facilityId, data)}>🖨️ {t('Print month')}</button>}
        </div>
      </div>
      {notice && <div className={`al al-${notice.t}`}>{notice.m === 'starter'
        ? t("We set up starter checklists for each room and shared area. They're common licensing items; check them against your state's rules under Checklists.")
        : notice.m}</div>}

      {data.areas.length === 0 ? (
        <div className="es"><div className="ic">🧽</div><h3>{t('No cleaning checklists yet')}</h3>
          <p>{manager ? t('Add an area under Checklists to get started.') : t('Your director or office sets up the cleaning checklists.')}</p></div>
      ) : <>
        {active === 'today'   && <TodayView data={data} me={me} userId={userId} sum={sum} today={today} onChanged={load}/>}
        {active === 'overdue' && <OverdueView data={data} userId={userId} today={today} onChanged={load}/>}
        {active === 'lists'   && <ListsView facilityId={facilityId} data={data} rooms={rooms} onChanged={load}/>}
      </>}
    </div>
  );
}

// ── One task row: check off, tally, or reading ────────────────────────────────
function TaskRow({ t: task, logs, userId, onChanged, dueLabel }) {
  const t = useT();
  const [busy,     setBusy]     = useState(false);
  const [err,      setErr]      = useState('');
  const [reading,  setReading]  = useState('');
  const [note,     setNote]     = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const mine = logs.filter(l => l.task_id === task.id);
  const last = mine[0] || null;
  const tally = isTally(task);
  const done = !tally && !!last;

  async function check() {
    setErr('');
    if (task.needs_reading && reading.trim() === '') { setErr(task.reading_unit ? t('Enter the reading ({unit}).', { unit: task.reading_unit }) : t('Enter the reading.')); return; }
    setBusy(true);
    const { error } = await supabase.from('daycare_clean_logs').insert({
      task_id: task.id, reading: task.needs_reading ? Number(reading) : null, note: note.trim() || null,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setReading(''); setNote(''); setNoteOpen(false);
    onChanged();
  }
  async function undo(l) {
    setBusy(true);
    const { error } = await supabase.from('daycare_clean_logs').delete().eq('id', l.id);
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    onChanged();
  }
  const canUndo = l => l && l.done_by === userId && Date.now() - new Date(l.done_at).getTime() < 15 * 60 * 1000;
  const readingLabel = task.reading_unit ? t('Reading ({unit})', { unit: task.reading_unit }) : t('Reading');

  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {!tally && (
          <button type="button" onClick={done ? undefined : check} disabled={busy || done} aria-label={done ? t('Done') : t('Mark done')}
            style={{ width: 26, height: 26, flexShrink: 0, borderRadius: 8, border: `2px solid ${done ? '#5DBB8A' : 'var(--border)'}`, background: done ? '#5DBB8A' : 'transparent',
              color: '#fff', fontWeight: 800, cursor: done ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
            {busy ? <Spinner size={10}/> : done ? '✓' : ''}
          </button>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, textDecoration: done ? 'none' : undefined, color: done ? 'var(--text-dim)' : undefined }}>{task.name}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
            {dueLabel || freqT(t, task)}
            {tally && mine.length > 0 && <> · <strong style={{ color: 'var(--ok-text)' }}>{t('×{n} today', { n: mine.length })}</strong>, {t('last {time} by {name}', { time: timeText(last.done_at), name: last.done_by_name })}</>}
            {done && <> · <span style={{ color: 'var(--ok-text)' }}>{last.reading != null ? `${Number(last.reading)} ${task.reading_unit || ''} · ` : ''}{last.done_by_name} {last.done_on === localDate() ? timeText(last.done_at) : shortDate(last.done_on)}</span></>}
            {last?.note && (done || tally) && <> · “{last.note}”</>}
          </div>
        </div>
        {tally && (
          <button className="bg" disabled={busy} onClick={check} style={{ fontSize: 12, padding: '6px 12px', flexShrink: 0 }}>{busy ? <Spinner size={10}/> : `+ ${t('Done now')}`}</button>
        )}
        {canUndo(last) && <button className="bg" onClick={() => undo(last)} disabled={busy} style={{ fontSize: 11, padding: '4px 8px', flexShrink: 0 }}>{t('Undo')}</button>}
      </div>
      {!done && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, marginLeft: tally ? 0 : 36, flexWrap: 'wrap' }}>
          {task.needs_reading && (
            <input className="fi" type="number" inputMode="decimal" value={reading} onChange={e => setReading(e.target.value)} placeholder={readingLabel}
              style={{ width: 140, marginBottom: 0, padding: '6px 10px', fontSize: 13 }}/>
          )}
          {noteOpen
            ? <input className="fi" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t('Note (saved with the check-off)')} style={{ flex: 1, minWidth: 160, marginBottom: 0, padding: '6px 10px', fontSize: 13 }}/>
            : <button type="button" onClick={() => setNoteOpen(true)} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 11, cursor: 'pointer', padding: 0 }}>+ {t('note')}</button>}
        </div>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6, marginBottom: 0 }}>{err}</div>}
    </div>
  );
}

// ── Today ─────────────────────────────────────────────────────────────────────
function TodayView({ data, me, userId, sum, today, onChanged }) {
  const t = useT();
  const open = isOpenDay(today, data.weekends);
  const role = me?.role;
  const isMine = a => (a.classroom_id && a.classroom_id === me?.classroom_id) || (SHARED_KINDS[role] || []).includes(a.kind);
  const areas = [...data.areas].sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const yesterday = addDays(today, -1);
  const yMissed = data.tasks.filter(x => x.frequency === 'daily' && isOpenDay(yesterday, data.weekends)
    && localDate(new Date(x.created_at)) <= yesterday                  // only tasks that existed yesterday
    && !data.yesterdayLogs.some(l => l.task_id === x.id));

  return (
    <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{new Date(today + 'T12:00:00').toLocaleDateString(dateLocale(), { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        {open && sum.due > 0 && <div style={{ fontSize: 13, color: sum.done === sum.due ? 'var(--ok-text)' : 'var(--text-dim)', fontWeight: 600 }}>{t('{done} of {due} done', { done: sum.done, due: sum.due })}</div>}
        {!open && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('Closed today: daily tasks resume on the next open day.')}</div>}
        {yMissed.length > 0 && <div style={{ fontSize: 12, color: 'var(--pend-text)' }}>{yMissed.length === 1 ? t('Yesterday: 1 daily task not checked off') : t('Yesterday: {n} daily tasks not checked off', { n: yMissed.length })}</div>}
      </div>

      {areas.map(a => {
        const tasks = data.tasks.filter(x => x.area_id === a.id).filter(x => {
          if (isTally(x)) return true;
          if (x.frequency === 'daily') return open;
          const s = cycleStatus(x, data.cycleLogs, today);
          return s.dueToday || (s.doneLog && s.doneLog.done_on === today);
        });
        if (!tasks.length) return null;
        const k = kindOf(a.kind);
        const left = tasks.filter(x => !isTally(x) && !(x.frequency === 'daily' ? data.todayLogs.some(l => l.task_id === x.id) : cycleStatus(x, data.cycleLogs, today).doneLog)).length;
        return (
          <div key={a.id} className="card" style={{ padding: '12px 16px 4px', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 18 }}>{k.icon}</span>
              <div style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>{a.name}{isMine(a) && <span style={{ fontSize: 11, color: 'var(--accent)', marginLeft: 6 }}>{t('yours')}</span>}</div>
              {left === 0 ? <span style={{ fontSize: 12, color: 'var(--ok-text)', fontWeight: 700 }}>{t('✓ All done')}</span>
                          : <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('{n} to do', { n: left })}</span>}
            </div>
            {tasks.map(x => {
              const logs = x.frequency === 'weekly' || x.frequency === 'monthly'
                ? (cycleStatus(x, data.cycleLogs, today).doneLog ? [cycleStatus(x, data.cycleLogs, today).doneLog] : [])
                : data.todayLogs.filter(l => l.task_id === x.id);
              return <TaskRow key={x.id} t={x} logs={logs} userId={userId} onChanged={onChanged}/>;
            })}
          </div>
        );
      })}
    </div>
  );
}

// ── Overdue weekly/monthly tasks ──────────────────────────────────────────────
function OverdueView({ data, userId, today, onChanged }) {
  const t = useT();
  const rows = data.tasks.filter(x => x.frequency === 'weekly' || x.frequency === 'monthly')
    .map(x => ({ x, s: cycleStatus(x, data.cycleLogs, today) })).filter(r => r.s.overdue);
  if (!rows.length) return <div className="es"><div className="ic">✨</div><h3>{t('Nothing overdue')}</h3><p>{t("Weekly and monthly tasks that get missed show up here until they're done.")}</p></div>;
  const areaName = id => data.areas.find(a => a.id === id)?.name || '';
  return (
    <div className="card" style={{ padding: '12px 16px 4px' }}>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 4 }}>{t('Missed on their last due day and not done since. Checking one off here counts for this week or month.')}</div>
      {rows.map(({ x, s }) => (
        <TaskRow key={x.id} t={x} logs={[]} userId={userId} onChanged={onChanged}
          dueLabel={`${areaName(x.area_id)} · ${freqT(t, x)} · ${t('was due {date}', { date: shortDate(s.lastDue) })}`}/>
      ))}
    </div>
  );
}

// ── Checklists (director/office) ──────────────────────────────────────────────
function ListsView({ facilityId, data, rooms, onChanged }) {
  const t = useT();
  const [err,      setErr]      = useState('');
  const [busy,     setBusy]     = useState('');
  const [newArea,  setNewArea]  = useState({ name: '', kind: 'bathroom', starters: true });
  const [removing, setRemoving] = useState(null);   // { type: 'area'|'task', row }
  const roomsWithout = rooms.filter(r => !data.areas.some(a => a.classroom_id === r.id));
  const nextSort = Math.max(0, ...data.areas.map(a => a.sort || 0)) + 1;

  async function addRoom(r) {
    setBusy(r.id); setErr('');
    const { error } = await addArea(facilityId, { name: r.name, kind: roomKind(r), classroom_id: r.id, sort: nextSort });
    setBusy('');
    if (error) { setErr(errText(error)); return; }
    onChanged();
  }
  async function addOther(e) {
    e.preventDefault();
    if (!newArea.name.trim()) { setErr(t('Give the area a name.')); return; }
    setBusy('area'); setErr('');
    const { error } = await addArea(facilityId, { name: newArea.name.trim(), kind: newArea.kind, starters: newArea.starters, sort: nextSort });
    setBusy('');
    if (error) { setErr(errText(error)); return; }
    setNewArea({ name: '', kind: 'bathroom', starters: true });
    onChanged();
  }
  async function confirmRemove() {
    const { type, row } = removing; setRemoving(null);
    const { error } = await supabase.from(type === 'area' ? 'daycare_clean_areas' : 'daycare_clean_tasks').update({ active: false }).eq('id', row.id);
    if (error) { setErr(errText(error)); return; }
    if (type === 'area') {   // its tasks leave the checklist too
      const { error: tErr } = await supabase.from('daycare_clean_tasks').update({ active: false }).eq('area_id', row.id);
      if (tErr) { setErr(errText(tErr)); return; }
    }
    onChanged();
  }

  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
        {t("These started from common licensing items. Every state's rules differ, so check them against yours. Removing a task or area keeps its past check-offs for your records.")}
      </div>
      {err && <div className="al al-e">{err}</div>}

      {roomsWithout.length > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{t('Rooms without a checklist')}</div>
          {roomsWithout.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
              <div style={{ flex: 1, fontSize: 13 }}>{r.name} <span style={{ color: 'var(--text-faint)' }}>· {t(kindOf(roomKind(r)).label)}</span></div>
              <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} disabled={!!busy} onClick={() => addRoom(r)}>{busy === r.id ? <Spinner size={10}/> : t('Add with starter tasks')}</button>
            </div>
          ))}
        </div>
      )}

      {data.areas.map(a => (
        <AreaEditor key={a.id} area={a} tasks={data.tasks.filter(x => x.area_id === a.id)} facilityId={facilityId}
          onChanged={onChanged} onRemoveArea={() => setRemoving({ type: 'area', row: a })} onRemoveTask={x => setRemoving({ type: 'task', row: x })}/>
      ))}

      <form className="card" style={{ padding: '12px 16px', marginBottom: 12 }} onSubmit={addOther}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>+ {t('Add an area')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
          <input className="fi" value={newArea.name} maxLength={60} onChange={e => setNewArea(n => ({ ...n, name: e.target.value }))} placeholder={t('e.g. Upstairs bathroom')} style={{ marginBottom: 0 }}/>
          <select className="fi" value={newArea.kind} onChange={e => setNewArea(n => ({ ...n, kind: e.target.value }))} style={{ marginBottom: 0 }}>
            {AREA_KINDS.map(k => <option key={k.id} value={k.id}>{k.icon} {t(k.label)}</option>)}
          </select>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, margin: '10px 0' }}>
          <input type="checkbox" checked={newArea.starters} onChange={e => setNewArea(n => ({ ...n, starters: e.target.checked }))}/> {t('Start with suggested tasks for this kind of area')}
        </label>
        <button className="bp" type="submit" disabled={!!busy}>{busy === 'area' ? <Spinner/> : t('Add area')}</button>
      </form>

      <Confirm open={!!removing} danger
        title={!removing ? '' : removing.type === 'area' ? t('Remove {name}?', { name: removing.row.name }) : t('Remove "{name}"?', { name: removing.row.name })}
        message={removing?.type === 'area' ? t('Its tasks leave the checklist. Past check-offs stay in your records and on printouts.') : t('It leaves the checklist. Past check-offs stay in your records.')}
        onConfirm={confirmRemove} onCancel={() => setRemoving(null)}/>
    </div>
  );
}

const blankTask = { name: '', frequency: 'daily', weekday: 5, month_day: 1, needs_reading: false, reading_unit: '' };

function TaskForm({ initial, onSave, onCancel, saving }) {
  const t = useT();
  const [f, setF] = useState({ ...blankTask, ...initial, reading_unit: initial?.reading_unit || '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f); }} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
      <input className="fi" value={f.name} maxLength={120} onChange={e => set('name', e.target.value)} placeholder={t('What gets cleaned')} autoFocus/>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="fi" value={f.frequency} onChange={e => set('frequency', e.target.value)} style={{ width: 'auto', marginBottom: 0 }}>
          {FREQUENCIES.map(x => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
        </select>
        {f.frequency === 'weekly' && (
          <select className="fi" value={f.weekday ?? 5} onChange={e => set('weekday', Number(e.target.value))} style={{ width: 'auto', marginBottom: 0 }}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{t('on {day}', { day: weekdayName(i, { weekday: 'long' }) })}</option>)}
          </select>
        )}
        {f.frequency === 'monthly' && (
          <select className="fi" value={f.month_day ?? 1} onChange={e => set('month_day', Number(e.target.value))} style={{ width: 'auto', marginBottom: 0 }}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{t('on day {n}', { n: d })}</option>)}
          </select>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input type="checkbox" checked={f.needs_reading} onChange={e => set('needs_reading', e.target.checked)}/> {t('Record a reading')}
        </label>
        {f.needs_reading && <input className="fi" value={f.reading_unit} maxLength={12} onChange={e => set('reading_unit', e.target.value)} placeholder={t('unit, e.g. ppm')} style={{ width: 110, marginBottom: 0 }}/>}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="bp" type="submit" disabled={saving} style={{ fontSize: 12, padding: '6px 14px' }}>{saving ? <Spinner size={10}/> : t('Save')}</button>
        <button className="bg" type="button" onClick={onCancel} style={{ fontSize: 12, padding: '6px 14px' }}>{t('Cancel')}</button>
      </div>
    </form>
  );
}

function AreaEditor({ area, tasks, facilityId, onChanged, onRemoveArea, onRemoveTask }) {
  const t = useT();
  const [editing, setEditing] = useState(null);   // task id | 'new'
  const [name,    setName]    = useState(area.name);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState('');
  const k = kindOf(area.kind);

  async function saveTask(f) {
    if (!f.name.trim()) { setErr(t('Give the task a name.')); return; }
    setSaving(true); setErr('');
    const row = { area_id: area.id, facility_id: facilityId, name: f.name.trim(), frequency: f.frequency,
      weekday: f.frequency === 'weekly' ? f.weekday : null, month_day: f.frequency === 'monthly' ? f.month_day : null,
      needs_reading: !!f.needs_reading, reading_unit: f.needs_reading ? (f.reading_unit.trim() || null) : null };
    const { error } = editing === 'new'
      ? await supabase.from('daycare_clean_tasks').insert({ ...row, sort: tasks.length })
      : await supabase.from('daycare_clean_tasks').update(row).eq('id', editing);
    setSaving(false);
    if (error) { setErr(errText(error)); return; }
    setEditing(null); onChanged();
  }
  async function rename() {
    const n = name.trim();
    if (!n || n === area.name) { setName(area.name); return; }
    const { error } = await supabase.from('daycare_clean_areas').update({ name: n }).eq('id', area.id);
    if (error) { setErr(errText(error)); setName(area.name); return; }
    onChanged();
  }

  return (
    <div className="card" style={{ padding: '12px 16px 8px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <span style={{ fontSize: 18 }}>{k.icon}</span>
        <input className="fi" value={name} maxLength={60} onChange={e => setName(e.target.value)} onBlur={rename} aria-label={t('Area name')}
          style={{ flex: 1, marginBottom: 0, fontWeight: 700, padding: '6px 10px' }}/>
        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t(k.label)}</span>
        <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={onRemoveArea}>{t('Remove')}</button>
      </div>
      {err && <div className="al al-e">{err}</div>}
      {tasks.map(x => editing === x.id
        ? <TaskForm key={x.id} initial={x} saving={saving} onSave={saveTask} onCancel={() => setEditing(null)}/>
        : (
          <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{x.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{freqT(t, x)}{x.needs_reading ? ` · ${x.reading_unit ? t('reading ({unit})', { unit: x.reading_unit }) : t('reading')}` : ''}</div>
            </div>
            <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setEditing(x.id)}>{t('Edit')}</button>
            <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => onRemoveTask(x)} aria-label={t('Remove')}>✕</button>
          </div>
        ))}
      {editing === 'new'
        ? <TaskForm initial={blankTask} saving={saving} onSave={saveTask} onCancel={() => setEditing(null)}/>
        : <button className="bg" style={{ fontSize: 12, padding: '5px 12px', margin: '8px 0 4px' }} onClick={() => setEditing('new')}>+ {t('Add a task')}</button>}
    </div>
  );
}

// ── Month printout for licensing visits (English) ─────────────────────────────
async function printMonth(facility, facilityId, data) {
  const today = localDate();
  const from = today.slice(0, 8) + '01';
  const lastDay = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)), 0).getDate();
  const to = from.slice(0, 8) + String(lastDay).padStart(2, '0');
  const [{ data: logs }, { data: allTasks }, { data: allAreas }] = await Promise.all([
    supabase.from('daycare_clean_logs').select('task_id, done_on, done_at, done_by_name, reading').eq('facility_id', facilityId)
      .gte('done_on', from).lte('done_on', to).order('done_at').limit(10000),
    supabase.from('daycare_clean_tasks').select('*').eq('facility_id', facilityId).order('sort').order('created_at'),
    supabase.from('daycare_clean_areas').select('*').eq('facility_id', facilityId).order('sort').order('created_at'),
  ]);
  const used = new Set((logs || []).map(l => l.task_id));
  const liveArea = new Set((allAreas || []).filter(a => a.active).map(a => a.id));
  // removed tasks/areas still print if something was checked off this month
  const tasks = (allTasks || []).filter(t => (t.active && liveArea.has(t.area_id)) || used.has(t.id));
  const areas = (allAreas || []).filter(a => tasks.some(t => t.area_id === a.id));
  const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const by = {}; for (const l of logs || []) (by[`${l.task_id}|${l.done_on}`] ||= []).push(l);
  const names = {}; for (const l of logs || []) if (l.done_by_name) names[initials(l.done_by_name)] = l.done_by_name;
  const cell = (t, d) => {
    const ls = by[`${t.id}|${d}`] || [];
    if (!ls.length) return isOpenDay(d, data.weekends) ? '' : '<span class="closed">·</span>';
    if (isTally(t)) return `<b>${ls.length}</b>`;
    const l = ls[0];
    return `${l.reading != null ? `${esc(Number(l.reading))}<br>` : ''}${esc(initials(l.done_by_name))}`;
  };
  const monthName = new Date(from + 'T12:00:00').toLocaleDateString([], { month: 'long', year: 'numeric' });
  printWindow(`Cleaning log ${monthName}`, `
    @page{size:landscape;margin:10mm}body{margin:12px}
    table{width:100%;border-collapse:collapse;font-size:8.5px;table-layout:fixed}
    th,td{border:1px solid #cbd5e1;padding:2px;text-align:center;vertical-align:middle;overflow:hidden}
    th.task,td.task{text-align:left;width:210px;font-size:9.5px;padding:2px 4px}
    tr.area td{background:#f1f5f9;font-weight:700;text-align:left;font-size:10px}
    .closed{color:#cbd5e1}.freq{color:#64748b}.legend{margin-top:8px;font-size:10px;color:#475569}`,
    `<h1>Cleaning and sanitizing log: ${esc(monthName)}</h1>
     <div class="sub">${esc(facility?.name || '')} · initials = who checked it off; numbers in bold = times done that day; readings shown above initials</div>
     <table><tr><th class="task">Task</th>${days.map(d => `<th>${Number(d.slice(8))}<br>${esc(WEEKDAYS[new Date(d + 'T12:00:00').getDay()].slice(0, 2))}</th>`).join('')}</tr>
     ${areas.map(a => `<tr class="area"><td colspan="${days.length + 1}">${esc(a.name)}</td></tr>` +
       tasks.filter(t => t.area_id === a.id).map(t => `<tr><td class="task">${esc(t.name)} <span class="freq">(${esc(freqText(t))}${t.needs_reading && t.reading_unit ? `, ${esc(t.reading_unit)}` : ''})</span></td>${days.map(d => `<td>${cell(t, d)}</td>`).join('')}</tr>`).join('')).join('')}
     </table>
     <div class="legend">${Object.entries(names).map(([i, n]) => `${esc(i)} = ${esc(n)}`).join(' · ') || 'No check-offs yet this month.'}</div>`);
}
