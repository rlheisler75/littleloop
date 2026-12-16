// Parent side: the family dinner menu. One week at a time (starting on the family's menu day,
// Saturday by default), who's cooking each night (from the cook chore), and who plans the menu
// this week (from a chore with "menu" in its name).
import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Modal, Confirm } from '../../components/ui/Modal';
import { Dot } from './ChoresTab';
import { dayKey, today, addDays, loadChores, makeCtx, assignee, errText } from './chores';
import { useT, t, locale, dayShort, dayLong } from '../../lib/i18n';

export const weekStartOf = (d, ws = 6) => addDays(d, -((d.getDay() - ws + 7) % 7));
const fmt = (d, o) => d.toLocaleDateString(locale(), o);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The chore that says who cooks: the one picked in settings, else one named like "Cook dinner".
export function cookChoreOf(chores, settings) {
  const act = chores.filter(c => c.active);
  return act.find(c => c.id === settings?.cook_chore_id)
    || act.find(c => (/cook/i.test(c.title) && /dinner|supper/i.test(c.title)) || (/cocinar/i.test(c.title) && /cena/i.test(c.title))) || null;
}
// Who plans this week's menu: the menu chore's most recent day in the 7 days ending on the week's first day.
export function menuPlanner(chores, people, start) {
  const menu = chores.filter(c => c.active && /men[uú]/i.test(c.title));
  if (!menu.length) return null;
  const ctx = makeCtx(chores, people);
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, -i);
    for (const c of menu) { const w = assignee(c, d, ctx); if (w) return { who: w, date: d, chore: c }; }
  }
  return null;
}

export async function loadMeals(familyId, from, to) {
  const { data, error } = await supabase.from('family_meals').select('*').eq('family_id', familyId)
    .gte('meal_date', dayKey(from)).lte('meal_date', dayKey(to)).order('meal_date');
  return { meals: data || [], error };
}

export default function MealsTab({ familyId, familyName }) {
  useT();
  const [base, setBase] = useState(null);        // people, chores, settings
  const [start, setStart] = useState(null);
  const [meals, setMeals] = useState([]);
  const [history, setHistory] = useState([]);
  const [edit, setEdit] = useState(null);         // a date
  const [setup, setSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);

  const ws = base?.settings?.meal_week_start ?? 6;
  const loadBase = useCallback(async () => {
    const d = await loadChores(familyId);
    if (d.error) setErr(errText(d.error));
    setBase(d);
    setStart(s => s || weekStartOf(today(), d.settings?.meal_week_start ?? 6));
  }, [familyId]);
  useEffect(() => { loadBase(); }, [loadBase]);

  const loadWeek = useCallback(async () => {
    if (!start) return;
    const [w, h] = await Promise.all([
      loadMeals(familyId, addDays(start, -7), addDays(start, 6)),
      supabase.from('family_meals').select('title, meal_date').eq('family_id', familyId).eq('slot', 'dinner').order('meal_date', { ascending: false }).limit(400),
    ]);
    if (w.error) setErr(errText(w.error));
    setMeals(w.meals); setHistory(h.data || []);
  }, [familyId, start]);
  useEffect(() => { loadWeek(); }, [loadWeek]);

  const favorites = useMemo(() => {
    const n = new Map();
    for (const r of history) { const k = r.title.trim(); n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  }, [history]);

  if (!base || !start) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;

  const people = base.people;
  const P = Object.fromEntries(people.map(p => [p.id, p]));
  const ctx = makeCtx(base.chores, people);
  const cook = cookChoreOf(base.chores, base.settings);
  const planner = menuPlanner(base.chores, people, start);
  const days = [...Array(7)].map((_, i) => addDays(start, i));
  const byDate = Object.fromEntries(meals.filter(m => m.slot === 'dinner').map(m => [m.meal_date, m]));
  const thisWeek = dayKey(weekStartOf(today(), ws)) === dayKey(start);
  const planned = days.filter(d => byDate[dayKey(d)]).length;

  async function copyLastWeek() {
    const rows = days.filter(d => !byDate[dayKey(d)] && byDate[dayKey(addDays(d, -7))])
      .map(d => { const m = byDate[dayKey(addDays(d, -7))]; return { family_id: familyId, meal_date: dayKey(d), slot: 'dinner', title: m.title, notes: m.notes, recipe_url: m.recipe_url }; });
    if (!rows.length) { setMsg(t('Nothing to copy: last week had no dinners for the empty days.')); return; }
    setBusy(true);
    const { error } = await supabase.from('family_meals').insert(rows);
    setBusy(false);
    if (error) setErr(errText(error)); else { setMsg(rows.length === 1 ? t('Copied 1 dinner from last week.') : t('Copied {n} dinners from last week.', { n: rows.length })); loadWeek(); }
  }

  function print() {
    const w = window.open('', '_blank');
    if (!w) { setErr(t('Your browser blocked the print window. Allow pop-ups for Littleloop and try again.')); return; }
    const rows = days.map(d => {
      const m = byDate[dayKey(d)], c = cook && assignee(cook, d, ctx);
      return `<tr><td class="d">${esc(fmt(d, { weekday: 'long' }))}<br><span>${esc(fmt(d, { month: 'short', day: 'numeric' }))}</span></td>
        <td><b>${esc(m?.title || '')}</b>${m?.notes ? `<div class="n">${esc(m.notes)}</div>` : ''}</td><td class="c">${c ? esc(P[c]?.name) : ''}</td></tr>`;
    }).join('');
    w.document.write(`<!doctype html><html lang="${locale()}"><head><title>${esc(t('Dinner menu'))}</title><style>
      body{font-family:system-ui,sans-serif;margin:32px;color:#222} h1{margin:0 0 4px;font-size:26px} p{margin:0 0 18px;color:#666}
      table{width:100%;border-collapse:collapse} td{border-bottom:1px solid #ddd;padding:12px 8px;vertical-align:top;font-size:17px}
      td.d{width:130px;font-weight:700} td.d span{font-weight:400;color:#777;font-size:13px} td.c{width:120px;text-align:right;color:#555;font-size:14px}
      .n{font-size:13px;color:#666;margin-top:3px} th{text-align:left;font-size:12px;color:#888;padding:0 8px 6px}</style></head><body>
      <h1>${esc(familyName ? t('{name} dinner menu', { name: familyName }) : t('Our dinner menu'))}</h1><p>${esc(fmt(days[0], { weekday: 'short', month: 'short', day: 'numeric' }))} – ${esc(fmt(days[6], { weekday: 'short', month: 'short', day: 'numeric' }))}</p>
      <table><tr><th>${esc(t('Day'))}</th><th>${esc(t('Dinner'))}</th><th style="text-align:right">${cook ? esc(t('Cook')) : ''}</th></tr>${rows}</table>
      <script>window.onload=()=>{window.print()}</script></body></html>`);
    w.document.close();
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600 }}>{t('Dinner menu')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="bg" style={{ padding: '6px 11px', fontSize: 12 }} onClick={copyLastWeek} disabled={busy}>{t('Copy last week')}</button>
          <button className="bg" style={{ padding: '6px 11px', fontSize: 12 }} onClick={print}>🖨 {t('Print')}</button>
          <button className="bg" style={{ padding: '6px 11px', fontSize: 12 }} onClick={() => setSetup(true)} aria-label={t('Menu settings')}>⚙️</button>
        </div>
      </div>
      {err && <div className="al al-e" onClick={() => setErr(null)}>{err}</div>}
      {msg && <div className="al al-s" onClick={() => setMsg(null)}>{msg}</div>}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <button className="bg" aria-label={t('Previous week')} style={{ padding: '6px 12px' }} onClick={() => setStart(addDays(start, -7))}>‹</button>
        <div style={{ flex: 1, textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>{fmt(days[0], { weekday: 'short', month: 'short', day: 'numeric' })} – {fmt(days[6], { weekday: 'short', month: 'short', day: 'numeric' })}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{thisWeek ? `${t('This week')} · ` : ''}{t('{n} of 7 dinners planned', { n: planned })}</div>
        </div>
        <button className="bg" aria-label={t('Next week')} style={{ padding: '6px 12px' }} onClick={() => setStart(addDays(start, 7))}>›</button>
        {!thisWeek && <button className="bg" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setStart(weekStartOf(today(), ws))}>{t('This week')}</button>}
      </div>

      {planner && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 12, background: 'var(--input-bg)', border: '1px solid var(--border)', marginBottom: 10, fontSize: 13 }}>
          <Dot p={P[planner.who]} size={24}/>
          <span><b>{P[planner.who]?.name}</b> {t("plans this week's menu ({date})", { date: fmt(planner.date, { weekday: 'short', month: 'short', day: 'numeric' }) })}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
        {days.map(d => {
          const k = dayKey(d), m = byDate[k], c = cook && assignee(cook, d, ctx), isToday = k === dayKey(today());
          return (
            <button key={k} type="button" onClick={() => setEdit(d)}
              style={{ textAlign: 'left', cursor: 'pointer', padding: '10px 12px', borderRadius: 14, background: 'var(--card-bg)', color: 'var(--text)',
                border: `${isToday ? 2 : 1}px solid ${isToday ? 'var(--accent)' : 'var(--border)'}`, minHeight: 104, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: isToday ? 'var(--accent)' : 'var(--text-dim)' }}>{isToday ? t('Tonight') : dayShort(d.getDay())} ·{fmt(d, { month: 'short', day: 'numeric' })}</span>
                {c && <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', background: P[c]?.color || '#999', borderRadius: 9, padding: '2px 8px' }}>🍳 {P[c]?.name}</span>}
              </div>
              {m ? (
                <>
                  <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.25 }}>{m.title}</div>
                  {m.notes && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{m.notes}</div>}
                  {m.recipe_url && <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>📖 {t('Recipe')}</div>}
                </>
              ) : <div style={{ fontSize: 13, color: 'var(--text-faint)', fontStyle: 'italic', marginTop: 6 }}>{t('Tap to plan dinner')}</div>}
            </button>
          );
        })}
      </div>

      {edit && <MealModal familyId={familyId} date={edit} meal={byDate[dayKey(edit)]} favorites={favorites}
        cookName={cook && P[assignee(cook, edit, ctx)]?.name}
        onClose={() => setEdit(null)} onSaved={() => { setEdit(null); loadWeek(); }}/>}
      {setup && <MealSetup familyId={familyId} settings={base.settings} chores={base.chores} cook={cook}
        onClose={() => setSetup(false)} onSaved={async s => { setSetup(false); await loadBase(); setStart(weekStartOf(start, s.meal_week_start)); }}/>}
    </div>
  );
}

function MealModal({ familyId, date, meal, favorites, cookName, onClose, onSaved }) {
  useT();
  const [title, setTitle] = useState(meal?.title || '');
  const [notes, setNotes] = useState(meal?.notes || '');
  const [url, setUrl] = useState(meal?.recipe_url || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [del, setDel] = useState(false);
  const q = title.trim().toLowerCase();
  const picks = favorites.filter(f => !q || (f.toLowerCase().includes(q) && f.toLowerCase() !== q)).slice(0, 12);

  async function save() {
    const name = title.trim();
    if (!name) { setErr(t("What's for dinner?")); return; }
    let link = url.trim();
    if (link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
    setBusy(true); setErr(null);
    const { error } = await supabase.from('family_meals').upsert({
      family_id: familyId, meal_date: dayKey(date), slot: 'dinner', title: name.slice(0, 120),
      notes: notes.trim().slice(0, 300) || null, recipe_url: link.slice(0, 500) || null,
    }, { onConflict: 'family_id,meal_date,slot' });
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }
  async function remove() {
    setDel(false); setBusy(true);
    const { error } = await supabase.from('family_meals').delete().eq('id', meal.id);
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved();
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600 }}>{fmt(date, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      {cookName && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 8 }}>🍳 {t('{name} is cooking', { name: cookName })}</div>}
      <label className="fl" htmlFor="meal-title">{t('Dinner')}</label>
      <input id="meal-title" className="fi" value={title} maxLength={120} placeholder={t('Tacos')} autoFocus onChange={e => setTitle(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save(); }}/>
      {picks.length > 0 && (
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: -4, marginBottom: 10 }}>
          <span style={{ fontSize: 11, color: 'var(--text-faint)', alignSelf: 'center' }}>{q ? t('Matches:') : t('Favorites:')}</span>
          {picks.map(f => <button key={f} type="button" className="chip" style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setTitle(f)}>{f}</button>)}
        </div>
      )}
      <label className="fl" htmlFor="meal-notes">{t('Notes')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input id="meal-notes" className="fi" value={notes} maxLength={300} placeholder={t('Thaw the chicken in the morning')} onChange={e => setNotes(e.target.value)}/>
      <label className="fl" htmlFor="meal-url">{t('Recipe link')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
      <input id="meal-url" className="fi" value={url} maxLength={500} placeholder="https://…" inputMode="url" onChange={e => setUrl(e.target.value)}/>
      {meal?.recipe_url && <a href={meal.recipe_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 700, display: 'inline-block', marginTop: -4, marginBottom: 10 }}>{t('Open the recipe')} ↗</a>}
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
        {meal && <button className="bd" style={{ padding: '8px 14px' }} onClick={() => setDel(true)} disabled={busy}>{t('Clear')}</button>}
      </div>
      <Confirm open={del} title={t('Clear this dinner?')} message={t("{dinner} comes off {day}'s menu.", { dinner: meal?.title, day: fmt(date, { weekday: 'long' }) })}
        onConfirm={remove} onCancel={() => setDel(false)}/>
    </Modal>
  );
}

function MealSetup({ familyId, settings, chores, cook, onClose, onSaved }) {
  useT();
  const [wsDay, setWsDay] = useState(settings?.meal_week_start ?? 6);
  const [cookId, setCookId] = useState(settings?.cook_chore_id || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const daily = chores.filter(c => c.active && (c.schedule === 'daily' || c.schedule === 'days'));

  async function save() {
    setBusy(true); setErr(null);
    const row = { family_id: familyId, meal_week_start: Number(wsDay), cook_chore_id: cookId || null, updated_at: new Date().toISOString() };
    const { error } = await supabase.from('family_chore_settings').upsert(row, { onConflict: 'family_id' });
    setBusy(false);
    if (error) setErr(errText(error)); else onSaved(row);
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 8 }}>{t('Menu settings')}</div>
      <label className="fl" htmlFor="meal-ws">{t('The menu week starts on')}</label>
      <select id="meal-ws" className="fi" value={wsDay} onChange={e => setWsDay(Number(e.target.value))}>
        {[0, 1, 2, 3, 4, 5, 6].map(i => <option key={i} value={i}>{dayLong(i)}</option>)}
      </select>
      <label className="fl" htmlFor="meal-cook">{t("Who's cooking comes from this chore")}</label>
      <select id="meal-cook" className="fi" value={cookId} onChange={e => setCookId(e.target.value)}>
        <option value="">{cook && !settings?.cook_chore_id ? t('Automatic ({chore})', { chore: cook.title }) : t('Automatic (a chore named like "Cook dinner")')}</option>
        {daily.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
      </select>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: -4, marginBottom: 10, lineHeight: 1.5 }}>
        {t('Who plans the menu comes from any chore with "menu" in its name, like "Plan the dinner menu".')}
      </div>
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}
