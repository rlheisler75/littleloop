import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { ROOM_COLORS, errText, MO_CHART, ageMonths, moRule } from './api';
import { useT } from '../../lib/i18n';

// Classrooms: name, age group, capacity and the staff ratio and group size the Today board checks.
export default function ClassroomsTab({ facilityId }) {
  const t = useT();
  const [rooms,   setRooms]   = useState([]);
  const [counts,  setCounts]  = useState({});
  const [kidsBy,  setKidsBy]  = useState({});     // classroom_id -> enrolled children (dob)
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);   // room or {} for new
  const [alert,   setAlert]   = useState(null);

  const load = useCallback(async () => {
    const [{ data: rm }, { data: en }] = await Promise.all([
      supabase.from('classrooms').select('*').eq('facility_id', facilityId).order('active', { ascending: false }).order('sort').order('name'),
      supabase.from('facility_enrollments').select('classroom_id, child_id').eq('facility_id', facilityId).eq('status', 'active'),
    ]);
    const ids = (en || []).map(e => e.child_id);
    const { data: ch } = ids.length ? await supabase.from('children').select('id, dob').in('id', ids) : { data: [] };
    const dob = Object.fromEntries((ch || []).map(c => [c.id, c.dob]));
    setRooms(rm || []);
    setCounts((en || []).reduce((c, e) => (e.classroom_id && (c[e.classroom_id] = (c[e.classroom_id] || 0) + 1), c), {}));
    setKidsBy((en || []).reduce((m, e) => (e.classroom_id && (m[e.classroom_id] ||= []).push({ id: e.child_id, dob: dob[e.child_id] || null }), m), {}));
    setLoading(false);
  }, [facilityId]);

  // Missouri's row for the children enrolled in a room, when every one has a birth date
  const enrolledRule = r => {
    const k = kidsBy[r.id] || [];
    if (!k.length || k.some(x => !x.dob)) return null;
    return moRule(k.map(x => ageMonths(x.dob)));
  };

  useEffect(() => { load(); }, [load]);

  async function setActive(room, active) {
    setAlert(null);
    if (!active && counts[room.id]) { setAlert(t('Move the {n} children in {room} to another room first.', { n: counts[room.id], room: room.name })); return; }
    const { error } = await supabase.from('classrooms').update({ active }).eq('id', room.id);
    if (error) setAlert(errText(error));
    load();
  }

  async function move(room, dir) {
    const list = rooms.filter(r => r.active);
    const i = list.findIndex(r => r.id === room.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const reordered = [...list];
    [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
    await Promise.all(reordered.map((r, k) => r.sort === k ? null : supabase.from('classrooms').update({ sort: k }).eq('id', r.id)));
    load();
  }

  if (loading) return <div style={{ textAlign: 'center', padding: '60px 0' }}><Spinner size={24}/></div>;

  const active   = rooms.filter(r => r.active);
  const archived = rooms.filter(r => !r.active);

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Classrooms')}</div>
        <button className="bp" onClick={() => setEditing({})}>{t('+ Add classroom')}</button>
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14, lineHeight: 1.6 }}>
        {t('The ratio is how many children one staff member may watch in that room, and the group size is the most children allowed in the group.')}{' '}
        {t("Use your state's licensing numbers, or let a room follow Missouri's chart by the ages of the children checked in. The Today board warns when a room is out of ratio or over its group size.")}
      </p>
      {alert && <div className="al al-e">{alert}</div>}

      {active.length === 0 && <div className="es"><div className="ic">🧸</div><h3>{t('No classrooms yet')}</h3><p>{t('Add your rooms with their age groups and ratios.')}</p></div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {active.map((r, i) => {
          const need = enrolledRule(r);
          const missing = (kidsBy[r.id] || []).filter(x => !x.dob).length;
          const stricter = need && r.ratio_mode !== 'mo_chart' && (need.ratio < r.ratio || !!(r.max_group && need.group < r.max_group));
          return (
          <div key={r.id} className="card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ width: 14, height: 14, borderRadius: '50%', background: r.color || '#8B78D4', flexShrink: 0 }}/>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{r.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                {[r.age_group, r.ratio_mode === 'mo_chart' ? t('Missouri chart by age') : `1:${r.ratio}`, r.ratio_mode !== 'mo_chart' && r.max_group ? t('group of {n}', { n: r.max_group }) : null,
                  r.capacity ? t('{n} of {cap} spots', { n: counts[r.id] || 0, cap: r.capacity }) : t('{n} children', { n: counts[r.id] || 0 })].filter(Boolean).join(' · ')}
              </div>
              {r.ratio_mode === 'mo_chart' && need && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('With everyone enrolled here: 1:{ratio}, group of {group} ({label})', { ratio: need.ratio, group: need.group, label: t(need.label) + (need.note ? `, ${t(need.note)}` : '') })}</div>}
              {stricter && <div style={{ fontSize: 11, color: 'var(--warn-text)' }}>{t("Missouri's chart for the ages enrolled here is 1:{ratio}, group of {group} ({label}).", { ratio: need.ratio, group: need.group, label: t(need.label) + (need.note ? `, ${t(need.note)}` : '') })}</div>}
              {missing > 0 && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{missing === 1 ? t('1 child has no birth date; add it in Records to check ages.') : t('{n} children have no birth date; add them in Records to check ages.', { n: missing })}</div>}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="bg" style={smallBtn} disabled={i === 0} onClick={() => move(r, -1)} aria-label={t('Move {name} up', { name: r.name })}>↑</button>
              <button className="bg" style={smallBtn} disabled={i === active.length - 1} onClick={() => move(r, 1)} aria-label={t('Move {name} down', { name: r.name })}>↓</button>
              <button className="bg" style={smallBtn} onClick={() => setEditing(r)}>{t('Edit')}</button>
              <button className="bg" style={smallBtn} onClick={() => setActive(r, false)}>{t('Archive')}</button>
            </div>
          </div>
          );
        })}
      </div>

      {archived.length > 0 && (
        <div style={{ marginTop: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-faint)', marginBottom: 8 }}>{t('Archived')}</div>
          {archived.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 13, color: 'var(--text-dim)' }}>
              <span style={{ flex: 1 }}>{r.name}</span>
              <button className="bg" style={smallBtn} onClick={() => setActive(r, true)}>{t('Restore')}</button>
            </div>
          ))}
        </div>
      )}

      <RoomModal room={editing} facilityId={facilityId} nextSort={active.length} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }}/>
    </div>
  );
}

const smallBtn = { fontSize: 11, padding: '5px 10px' };

function RoomModal({ room, facilityId, nextSort, onClose, onSaved }) {
  const [form,   setForm]   = useState({});
  const [saving, setSaving] = useState(false);
  const [alert,  setAlert]  = useState(null);
  const t = useT();

  useEffect(() => {
    if (room) setForm({ name: room.name || '', age_group: room.age_group || '', capacity: room.capacity ?? '', ratio: room.ratio ?? 4,
      max_group: room.max_group ?? '', ratio_mode: room.ratio_mode || 'fixed', color: room.color || ROOM_COLORS[nextSort % ROOM_COLORS.length] });
    setAlert(null);
  }, [room]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  async function save(e) {
    e.preventDefault();
    const ratio = parseInt(form.ratio, 10);
    const capacity = form.capacity === '' ? null : parseInt(form.capacity, 10);
    const maxGroup = form.max_group === '' ? null : parseInt(form.max_group, 10);
    if (!form.name.trim()) { setAlert(t('Give the room a name.')); return; }
    if (!(ratio >= 1 && ratio <= 40)) { setAlert(t('The ratio must be between 1 and 40 children per staff member.')); return; }
    if (capacity !== null && !(capacity >= 1 && capacity <= 200)) { setAlert(t('Capacity must be between 1 and 200.')); return; }
    if (maxGroup !== null && !(maxGroup >= 1 && maxGroup <= 200)) { setAlert(t('Group size must be between 1 and 200.')); return; }
    setSaving(true); setAlert(null);
    const row = { name: form.name.trim(), age_group: form.age_group.trim() || null, capacity, ratio, max_group: maxGroup, ratio_mode: form.ratio_mode, color: form.color };
    const { error } = room.id
      ? await supabase.from('classrooms').update(row).eq('id', room.id)
      : await supabase.from('classrooms').insert({ ...row, facility_id: facilityId, sort: nextSort });
    setSaving(false);
    if (error) { setAlert(errText(error)); return; }
    onSaved();
  }

  return (
    <Modal open={!!room} onClose={() => !saving && onClose()}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 14 }}>{room?.id ? t('Edit classroom') : t('Add a classroom')}</div>
      {alert && <div className="al al-e">{alert}</div>}
      <form onSubmit={save}>
        <label className="fl">{t('Name')}</label>
        <input className="fi" value={form.name || ''} onChange={e => set('name', e.target.value)} placeholder={t('Toddlers')} maxLength={60} autoFocus/>
        <label className="fl">{t('Age group (optional)')}</label>
        <input className="fi" value={form.age_group || ''} onChange={e => set('age_group', e.target.value)} placeholder={t('1 – 2 yrs')} maxLength={60}/>
        <label className="fl">{t('Missouri ratios (5 CSR 25-500.112)')}</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {MO_CHART.map(p => {
            const on = form.ratio_mode !== 'mo_chart' && Number(form.ratio) === p.ratio && Number(form.max_group) === p.group;
            return (
              <button key={p.id} type="button" className="chip" onClick={() => setForm(f => ({ ...f, ratio: p.ratio, max_group: p.group, ratio_mode: 'fixed' }))}
                style={{ cursor: 'pointer', fontSize: 11, fontWeight: 700, background: on ? 'var(--accent)' : undefined, color: on ? '#fff' : undefined }}>
                {t(p.label)} · 1:{p.ratio}, {p.group}
              </button>
            );
          })}
        </div>
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, marginBottom: 10, lineHeight: 1.45 }}>
          <input type="checkbox" checked={form.ratio_mode === 'mo_chart'} onChange={e => set('ratio_mode', e.target.checked ? 'mo_chart' : 'fixed')} style={{ marginTop: 3 }}/>
          <span>{t("Follow Missouri's chart by the ages of the children checked in")}
            <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)' }}>{t("For mixed-age rooms. Needs each child's birth date; without one, the numbers below are used.")}</span></span>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <div>
            <label className="fl">{t('Children per staff')}</label>
            <input className="fi" type="number" min={1} max={40} value={form.ratio ?? ''} onChange={e => set('ratio', e.target.value)}/>
          </div>
          <div>
            <label className="fl">{t('Group size (max)')}</label>
            <input className="fi" type="number" min={1} max={200} value={form.max_group ?? ''} onChange={e => set('max_group', e.target.value)} placeholder="–"/>
          </div>
          <div>
            <label className="fl">{t('Capacity (optional)')}</label>
            <input className="fi" type="number" min={1} max={200} value={form.capacity ?? ''} onChange={e => set('capacity', e.target.value)}/>
          </div>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 10, lineHeight: 1.5 }}>
          {t("Missouri lets ratios stretch to 1½ times outdoors when no child 2 or under is there, and doesn't count ratio in the nap area for children 2 and up (group size still counts, and ratio must be met in the building).")}{' '}
          {t('Family child care homes follow a different table (5 CSR 25-400.105).')}
        </div>
        <label className="fl">{t('Color')}</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          {ROOM_COLORS.map(c => (
            <button key={c} type="button" onClick={() => set('color', c)} aria-label={t('Color {c}', { c })} aria-pressed={form.color === c}
              style={{ width: 30, height: 30, borderRadius: '50%', background: c, cursor: 'pointer', border: form.color === c ? '3px solid var(--text)' : '3px solid transparent' }}/>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="submit" className="bp full" disabled={saving}>{saving ? <Spinner/> : t('Save')}</button>
          <button type="button" className="bg" onClick={onClose}>{t('Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}
