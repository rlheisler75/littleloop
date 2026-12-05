// Cleaning (phase 5B): today's checklist by area, overdue weekly/monthly tasks, the lists
// themselves (director/office edit), and a month printout for licensing visits.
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

const SHARED_KINDS = { housekeeper: ['bathroom', 'office', 'playground', 'nap', 'other'], cook: ['kitchen'] };

export default function CleaningTab({ facility, facilityId, me, userId, manager }) {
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
      setNotice({ t: 'i', m: 'We set up starter checklists for each room and shared area. They\'re common licensing items; check them against your state\'s rules under Checklists.' });
      setRooms(rm || []); setData(await loadCleaning(facilityId));
      return;
    }
    setRooms(rm || []); setData(d);
  }, [facilityId, manager]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const sum = summarize(data.tasks, data.todayLogs, data.cycleLogs, data.weekends, today);
  const views = [
    { id: 'today', label: 'Today' },
    { id: 'overdue', label: sum.overdue ? `Overdue (${sum.overdue})` : 'Overdue' },
    ...(manager ? [{ id: 'lists', label: 'Checklists' }] : []),
  ];
  const active = views.some(v => v.id === view) ? view : 'today';

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>Cleaning</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {views.map(v => (
            <button key={v.id} className="chip" onClick={() => setView(v.id)}
              style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: active === v.id ? 'var(--accent)' : undefined, color: active === v.id ? '#fff' : undefined }}>{v.label}</button>
          ))}
          {manager && <button className="chip" style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700 }} onClick={() => printMonth(facility, facilityId, data)}>🖨️ Print month</button>}
        </div>
      </div>
      {notice && <div className={`al al-${notice.t}`}>{notice.m}</div>}

      {data.areas.length === 0 ? (
        <div className="es"><div className="ic">🧽</div><h3>No cleaning checklists yet</h3>
          <p>{manager ? 'Add an area under Checklists to get started.' : 'Your director or office sets up the cleaning checklists.'}</p></div>
      ) : <>
        {active === 'today'   && <TodayView data={data} me={me} userId={userId} sum={sum} today={today} onChanged={load}/>}
        {active === 'overdue' && <OverdueView data={data} userId={userId} today={today} onChanged={load}/>}
        {active === 'lists'   && <ListsView facilityId={facilityId} data={data} rooms={rooms} onChanged={load}/>}
      </>}
    </div>
  );
}

// ── One task row: check off, tally, or reading ────────────────────────────────
function TaskRow({ t, logs, userId, onChanged, dueLabel }) {
  const [busy,     setBusy]     = useState(false);
  const [err,      setErr]      = useState('');
  const [reading,  setReading]  = useState('');
  const [note,     setNote]     = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const mine = logs.filter(l => l.task_id === t.id);
  const last = mine[0] || null;
  const tally = isTally(t);
  const done = !tally && !!last;

  async function check() {
    setErr('');
    if (t.needs_reading && reading.trim() === '') { setErr(`Enter the reading${t.reading_unit ? ` (${t.reading_unit})` : ''}.`); return; }
    setBusy(true);
    const { error } = await supabase.from('daycare_clean_logs').insert({
      task_id: t.id, reading: t.needs_reading ? Number(reading) : null, note: note.trim() || null,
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

  return (
    <div style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {!tally && (
          <button type="button" onClick={done ? undefined : check} disabled={busy || done} aria-label={done ? 'Done' : 'Mark done'}
            style={{ width: 26, height: 26, flexShrink: 0, borderRadius: 8, border: `2px solid ${done ? '#5DBB8A' : 'var(--border)'}`, background: done ? '#5DBB8A' : 'transparent',
              color: '#fff', fontWeight: 800, cursor: done ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
            {busy ? <Spinner size={10}/> : done ? '✓' : ''}
          </button>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 600, textDecoration: done ? 'none' : undefined, color: done ? 'var(--text-dim)' : undefined }}>{t.name}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>
            {dueLabel || freqText(t)}
            {tally && mine.length > 0 && <> · <strong style={{ color: 'var(--ok-text)' }}>×{mine.length} today</strong>, last {timeText(last.done_at)} by {last.done_by_name}</>}
            {done && <> · <span style={{ color: 'var(--ok-text)' }}>{last.reading != null ? `${Number(last.reading)} ${t.reading_unit || ''} · ` : ''}{last.done_by_name} {last.done_on === localDate() ? timeText(last.done_at) : new Date(last.done_on + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</span></>}
            {last?.note && (done || tally) && <> · “{last.note}”</>}
          </div>
        </div>
        {tally && (
          <button className="bg" disabled={busy} onClick={check} style={{ fontSize: 12, padding: '6px 12px', flexShrink: 0 }}>{busy ? <Spinner size={10}/> : '+ Done now'}</button>
        )}
        {canUndo(last) && <button className="bg" onClick={() => undo(last)} disabled={busy} style={{ fontSize: 11, padding: '4px 8px', flexShrink: 0 }}>Undo</button>}
      </div>
      {!done && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, marginLeft: tally ? 0 : 36, flexWrap: 'wrap' }}>
          {t.needs_reading && (
            <input className="fi" type="number" inputMode="decimal" value={reading} onChange={e => setReading(e.target.value)} placeholder={`Reading${t.reading_unit ? ` (${t.reading_unit})` : ''}`}
              style={{ width: 140, marginBottom: 0, padding: '6px 10px', fontSize: 13 }}/>
          )}
          {noteOpen
            ? <input className="fi" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="Note (saved with the check-off)" style={{ flex: 1, minWidth: 160, marginBottom: 0, padding: '6px 10px', fontSize: 13 }}/>
            : <button type="button" onClick={() => setNoteOpen(true)} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 11, cursor: 'pointer', padding: 0 }}>+ note</button>}
        </div>
      )}
      {err && <div className="al al-e" style={{ marginTop: 6, marginBottom: 0 }}>{err}</div>}
    </div>
  );
}

// ── Today ─────────────────────────────────────────────────────────────────────
function TodayView({ data, me, userId, sum, today, onChanged }) {
  const open = isOpenDay(today, data.weekends);
  const role = me?.role;
  const isMine = a => (a.classroom_id && a.classroom_id === me?.classroom_id) || (SHARED_KINDS[role] || []).includes(a.kind);
  const areas = [...data.areas].sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
  const yesterday = addDays(today, -1);
  const yMissed = data.tasks.filter(t => t.frequency === 'daily' && isOpenDay(yesterday, data.weekends)
    && localDate(new Date(t.created_at)) <= yesterday                  // only tasks that existed yesterday
    && !data.yesterdayLogs.some(l => l.task_id === t.id));

  return (
    <div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{new Date(today + 'T12:00:00').toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        {open && sum.due > 0 && <div style={{ fontSize: 13, color: sum.done === sum.due ? 'var(--ok-text)' : 'var(--text-dim)', fontWeight: 600 }}>{sum.done} of {sum.due} done</div>}
        {!open && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Closed today: daily tasks resume on the next open day.</div>}
        {yMissed.length > 0 && <div style={{ fontSize: 12, color: 'var(--pend-text)' }}>Yesterday: {yMissed.length} daily task{yMissed.length === 1 ? '' : 's'} not checked off</div>}
      </div>

      {areas.map(a => {
        const tasks = data.tasks.filter(t => t.area_id === a.id).filter(t => {
          if (isTally(t)) return true;
          if (t.frequency === 'daily') return open;
          const s = cycleStatus(t, data.cycleLogs, today);
          return s.dueToday || (s.doneLog && s.doneLog.done_on === today);
        });
        if (!tasks.length) return null;
        const k = kindOf(a.kind);
        const left = tasks.filter(t => !isTally(t) && !(t.frequency === 'daily' ? data.todayLogs.some(l => l.task_id === t.id) : cycleStatus(t, data.cycleLogs, today).doneLog)).length;
        return (
          <div key={a.id} className="card" style={{ padding: '12px 16px 4px', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 18 }}>{k.icon}</span>
              <div style={{ fontSize: 15, fontWeight: 700, flex: 1 }}>{a.name}{isMine(a) && <span style={{ fontSize: 11, color: 'var(--accent)', marginLeft: 6 }}>yours</span>}</div>
              {left === 0 ? <span style={{ fontSize: 12, color: 'var(--ok-text)', fontWeight: 700 }}>✓ All done</span>
                          : <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{left} to do</span>}
            </div>
            {tasks.map(t => {
              const logs = t.frequency === 'weekly' || t.frequency === 'monthly'
                ? (cycleStatus(t, data.cycleLogs, today).doneLog ? [cycleStatus(t, data.cycleLogs, today).doneLog] : [])
                : data.todayLogs.filter(l => l.task_id === t.id);
              return <TaskRow key={t.id} t={t} logs={logs} userId={userId} onChanged={onChanged}/>;
            })}
          </div>
        );
      })}
    </div>
  );
}

// ── Overdue weekly/monthly tasks ──────────────────────────────────────────────
function OverdueView({ data, userId, today, onChanged }) {
  const rows = data.tasks.filter(t => t.frequency === 'weekly' || t.frequency === 'monthly')
    .map(t => ({ t, s: cycleStatus(t, data.cycleLogs, today) })).filter(x => x.s.overdue);
  if (!rows.length) return <div className="es"><div className="ic">✨</div><h3>Nothing overdue</h3><p>Weekly and monthly tasks that get missed show up here until they're done.</p></div>;
  const areaName = id => data.areas.find(a => a.id === id)?.name || '';
  return (
    <div className="card" style={{ padding: '12px 16px 4px' }}>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 4 }}>Missed on their last due day and not done since. Checking one off here counts for this week or month.</div>
      {rows.map(({ t, s }) => (
        <TaskRow key={t.id} t={t} logs={[]} userId={userId} onChanged={onChanged}
          dueLabel={`${areaName(t.area_id)} · ${freqText(t)} · was due ${new Date(s.lastDue + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}`}/>
      ))}
    </div>
  );
}

// ── Checklists (director/office) ──────────────────────────────────────────────
function ListsView({ facilityId, data, rooms, onChanged }) {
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
    if (!newArea.name.trim()) { setErr('Give the area a name.'); return; }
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
        These started from common licensing items. Every state's rules differ, so check them against yours. Removing a task or area keeps its past check-offs for your records.
      </div>
      {err && <div className="al al-e">{err}</div>}

      {roomsWithout.length > 0 && (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Rooms without a checklist</div>
          {roomsWithout.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
              <div style={{ flex: 1, fontSize: 13 }}>{r.name} <span style={{ color: 'var(--text-faint)' }}>· {kindOf(roomKind(r)).label}</span></div>
              <button className="bg" style={{ fontSize: 12, padding: '5px 10px' }} disabled={!!busy} onClick={() => addRoom(r)}>{busy === r.id ? <Spinner size={10}/> : 'Add with starter tasks'}</button>
            </div>
          ))}
        </div>
      )}

      {data.areas.map(a => (
        <AreaEditor key={a.id} area={a} tasks={data.tasks.filter(t => t.area_id === a.id)} facilityId={facilityId}
          onChanged={onChanged} onRemoveArea={() => setRemoving({ type: 'area', row: a })} onRemoveTask={t => setRemoving({ type: 'task', row: t })}/>
      ))}

      <form className="card" style={{ padding: '12px 16px', marginBottom: 12 }} onSubmit={addOther}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>+ Add an area</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
          <input className="fi" value={newArea.name} maxLength={60} onChange={e => setNewArea(n => ({ ...n, name: e.target.value }))} placeholder="e.g. Upstairs bathroom" style={{ marginBottom: 0 }}/>
          <select className="fi" value={newArea.kind} onChange={e => setNewArea(n => ({ ...n, kind: e.target.value }))} style={{ marginBottom: 0 }}>
            {AREA_KINDS.map(k => <option key={k.id} value={k.id}>{k.icon} {k.label}</option>)}
          </select>
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, margin: '10px 0' }}>
          <input type="checkbox" checked={newArea.starters} onChange={e => setNewArea(n => ({ ...n, starters: e.target.checked }))}/> Start with suggested tasks for this kind of area
        </label>
        <button className="bp" type="submit" disabled={!!busy}>{busy === 'area' ? <Spinner/> : 'Add area'}</button>
      </form>

      <Confirm open={!!removing} danger
        title={!removing ? '' : removing.type === 'area' ? `Remove ${removing.row.name}?` : `Remove "${removing.row.name}"?`}
        message={removing?.type === 'area' ? 'Its tasks leave the checklist. Past check-offs stay in your records and on printouts.' : 'It leaves the checklist. Past check-offs stay in your records.'}
        onConfirm={confirmRemove} onCancel={() => setRemoving(null)}/>
    </div>
  );
}

const blankTask = { name: '', frequency: 'daily', weekday: 5, month_day: 1, needs_reading: false, reading_unit: '' };

function TaskForm({ initial, onSave, onCancel, saving }) {
  const [f, setF] = useState({ ...blankTask, ...initial, reading_unit: initial?.reading_unit || '' });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  return (
    <form onSubmit={e => { e.preventDefault(); onSave(f); }} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
      <input className="fi" value={f.name} maxLength={120} onChange={e => set('name', e.target.value)} placeholder="What gets cleaned" autoFocus/>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="fi" value={f.frequency} onChange={e => set('frequency', e.target.value)} style={{ width: 'auto', marginBottom: 0 }}>
          {FREQUENCIES.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
        {f.frequency === 'weekly' && (
          <select className="fi" value={f.weekday ?? 5} onChange={e => set('weekday', Number(e.target.value))} style={{ width: 'auto', marginBottom: 0 }}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>on {d}</option>)}
          </select>
        )}
        {f.frequency === 'monthly' && (
          <select className="fi" value={f.month_day ?? 1} onChange={e => set('month_day', Number(e.target.value))} style={{ width: 'auto', marginBottom: 0 }}>
            {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>on day {d}</option>)}
          </select>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
          <input type="checkbox" checked={f.needs_reading} onChange={e => set('needs_reading', e.target.checked)}/> Record a reading
        </label>
        {f.needs_reading && <input className="fi" value={f.reading_unit} maxLength={12} onChange={e => set('reading_unit', e.target.value)} placeholder="unit, e.g. ppm" style={{ width: 110, marginBottom: 0 }}/>}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="bp" type="submit" disabled={saving} style={{ fontSize: 12, padding: '6px 14px' }}>{saving ? <Spinner size={10}/> : 'Save'}</button>
        <button className="bg" type="button" onClick={onCancel} style={{ fontSize: 12, padding: '6px 14px' }}>Cancel</button>
      </div>
    </form>
  );
}

function AreaEditor({ area, tasks, facilityId, onChanged, onRemoveArea, onRemoveTask }) {
  const [editing, setEditing] = useState(null);   // task id | 'new'
  const [name,    setName]    = useState(area.name);
  const [saving,  setSaving]  = useState(false);
  const [err,     setErr]     = useState('');
  const k = kindOf(area.kind);

  async function saveTask(f) {
    if (!f.name.trim()) { setErr('Give the task a name.'); return; }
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
        <input className="fi" value={name} maxLength={60} onChange={e => setName(e.target.value)} onBlur={rename} aria-label="Area name"
          style={{ flex: 1, marginBottom: 0, fontWeight: 700, padding: '6px 10px' }}/>
        <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{k.label}</span>
        <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={onRemoveArea}>Remove</button>
      </div>
      {err && <div className="al al-e">{err}</div>}
      {tasks.map(t => editing === t.id
        ? <TaskForm key={t.id} initial={t} saving={saving} onSave={saveTask} onCancel={() => setEditing(null)}/>
        : (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{t.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{freqText(t)}{t.needs_reading ? ` · reading${t.reading_unit ? ` (${t.reading_unit})` : ''}` : ''}</div>
            </div>
            <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setEditing(t.id)}>Edit</button>
            <button className="bg" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => onRemoveTask(t)}>✕</button>
          </div>
        ))}
      {editing === 'new'
        ? <TaskForm initial={blankTask} saving={saving} onSave={saveTask} onCancel={() => setEditing(null)}/>
        : <button className="bg" style={{ fontSize: 12, padding: '5px 12px', margin: '8px 0 4px' }} onClick={() => setEditing('new')}>+ Add a task</button>}
    </div>
  );
}

// ── Month printout for licensing visits ───────────────────────────────────────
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
