// The family home screen: a TV or tablet page at a private address (?screen=<token>). Clock and
// weather, today's chores by person (tick off with a PIN when allowed), today's events, tonight's
// dinner and the week ahead. Refreshes itself; dims at night; no sign-in.
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { fetchWeather, dailyOutlook, deg } from '../../lib/weather';
import { board as choreBoard, checkKey, checkSet, dayKey, today, addDays, makeCtx, assignee } from './chores';
import { familyItems, sitterItems, feedItems, sortItems, timeLabel } from './calendar';
import { cookChoreOf } from './MealsTab';
import { useT, t as tr, locale } from '../../lib/i18n';   // `t` is today's date in this file

const BOARD_MS = 60e3, FEED_MS = 10 * 60e3, WEATHER_MS = 15 * 60e3;
const fmt = (d, o) => d.toLocaleDateString(locale(), o);
const PIN_ERRORS = { pin_wrong: 'Wrong PIN. Try again.', pin_locked: 'Too many tries. Locked for 15 minutes.', not_your_chore: 'That isn\'t your chore.', checkoff_off: 'Ticking off chores is turned off for this screen.' };
const pinError = code => tr(PIN_ERRORS[code] || 'Try again.');

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

// Between dim_from and dim_to (may cross midnight)? Also used by the daycare lobby screen.
export function isDim(now, from, to) {
  if (!from || !to) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  const a = String(from).split(':').map(Number), b = String(to).split(':').map(Number);
  const f = a[0] * 60 + a[1], t = b[0] * 60 + b[1];
  return f === t ? false : f < t ? m >= f && m < t : m >= f || m < t;
}

export default function HomeScreen({ token }) {
  useT();
  const now = useNow(1000);
  const [data, setData] = useState(null);
  const [rows, setRows] = useState([]);
  const [weather, setWeather] = useState(null);
  const [pin, setPin] = useState(null);           // { item, slot, person }
  const [toast, setToast] = useState(null);
  const [awake, setAwake] = useState(0);          // tap to wake from night dimming
  const pins = useRef({});                        // person id -> { pin, at } for a few minutes
  // Shrink the chore lists until the longest one fits (long lists, or a TV/cast showing 1280×720).
  const [fit, setFit] = useState(1);
  const choresRef = useRef(null);
  const fitKey = useRef('');
  useEffect(() => {
    const reset = () => { fitKey.current = ''; setFit(1); };
    window.addEventListener('resize', reset);
    document.fonts?.ready?.then(reset);             // web fonts change how much fits: measure again once loaded
    return () => window.removeEventListener('resize', reset);
  }, []);
  useLayoutEffect(() => {
    const el = choresRef.current;
    if (!el) return;
    const lists = [...el.querySelectorAll('[data-chorelist]')];
    const sig = lists.map(l => l.dataset.chorelist).join('|');
    if (sig !== fitKey.current) { fitKey.current = sig; if (fit !== 1) { setFit(1); return; } }   // what's listed changed: start over
    if (fit > 0.5 && lists.some(l => l.scrollHeight > l.clientHeight + 2)) setFit(f => Math.max(0.5, Math.round((f - 0.05) * 100) / 100));
  });

  const loadBoard = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('family_screen_board', { p_token: token });
    if (error) { console.warn('[home screen]', error.message); return; }   // keep showing the last board
    setData(d);
  }, [token]);
  useEffect(() => { loadBoard(); const t = setInterval(loadBoard, BOARD_MS); return () => clearInterval(t); }, [loadBoard]);

  const hasFeeds = !!data?.feeds?.length;
  const loadFeeds = useCallback(async () => {
    const t = today();
    const { data: d, error } = await supabase.functions.invoke('family-calendar-feed', { body: { screenToken: token, from: dayKey(addDays(t, -1)), to: dayKey(addDays(t, 14)) } });
    if (!error && d?.events) setRows(d.events);
  }, [token]);
  useEffect(() => { if (!hasFeeds) return; loadFeeds(); const t = setInterval(loadFeeds, FEED_MS); return () => clearInterval(t); }, [hasFeeds, loadFeeds]);

  const zip = data?.screen?.zip;
  useEffect(() => {
    if (!zip) { setWeather(null); return; }
    const go = () => fetchWeather(zip).then(w => w && setWeather(w));
    go(); const t = setInterval(go, WEATHER_MS); return () => clearInterval(t);
  }, [zip]);

  // Keep the screen on where the browser allows it, and pick up new versions a few times a day.
  useEffect(() => {
    let lock = null;
    const get = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ } };
    get();
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', vis);
    const reload = setTimeout(() => window.location.reload(), 6 * 3600e3);
    return () => { document.removeEventListener('visibilitychange', vis); clearTimeout(reload); lock?.release?.().catch(() => {}); };
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  const day = dayKey(now);
  const view = useMemo(() => {
    if (!data || data.error) return null;
    const t = today();
    const people = (data.people || []).filter(p => p.active);
    const chores = data.chores || [];
    const b = choreBoard(chores, people, t);
    const from = addDays(t, -1), to = addDays(t, 14);
    const items = sortItems([
      ...familyItems(data.events || [], people, from, to),
      ...sitterItems(data.sitter_slots || [], data.sitters || [], from, to),
      ...feedItems(rows, data.feeds || [], people, from, to),
    ]);
    const byDay = {};
    for (const it of items) (byDay[it.date] = byDay[it.date] || []).push(it);
    const meals = Object.fromEntries((data.meals || []).filter(m => m.slot === 'dinner').map(m => [m.meal_date, m]));
    const cook = cookChoreOf(chores, data.settings);
    const ctx = makeCtx(chores, people);
    const cookOn = d => { const w = cook && assignee(cook, d, ctx); return w ? people.find(p => p.id === w) : null; };
    return { t, people, b, byDay, meals, cookOn };
  }, [data, rows, day]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Shell><div style={{ margin: 'auto', fontSize: 28, color: '#888' }}>{tr('Loading…')}</div></Shell>;
  if (data.error) return (
    <Shell><div style={{ margin: 'auto', textAlign: 'center', maxWidth: 700, padding: 30 }}>
      <div style={{ fontSize: 60 }}>📺</div>
      <div style={{ fontSize: 30, fontWeight: 800, margin: '10px 0' }}>{tr("This screen address isn't active")}</div>
      <div style={{ fontSize: 20, color: '#666', lineHeight: 1.5 }}>{tr('It was turned off or replaced with a new one. Get the current address in Littleloop: Calendar → Home screen.')}</div>
    </div></Shell>
  );

  const { t, people, b, byDay, meals, cookOn } = view;
  const done = checkSet(data.checks);
  const allow = !!data.screen.allow_checkoff;
  const dim = isDim(now, data.screen.dim_from, data.screen.dim_to) && Date.now() > awake;
  const todayKey = dayKey(t);
  const tonight = meals[todayKey];
  const tonightCook = cookOn(t);
  const unit = data.screen?.temp_unit === 'C' ? 'C' : 'F';
  const outlook = weather?.periods ? dailyOutlook(weather.periods, 5).map(o => ({ ...o, high: deg(o.high, unit), low: deg(o.low, unit) })) : [];

  async function toggle(item, slot, person, pinCode) {
    const key = checkKey(item.chore.id, item.period, slot);
    const was = done.has(key);
    const { data: err, error } = await supabase.rpc('family_screen_toggle', {
      p_token: token, p_person: person.id, p_pin: pinCode || null, p_chore: item.chore.id, p_period: item.period, p_slot: slot, p_done: !was,
    });
    if (error) { setToast(tr("Couldn't save. Check the internet connection.")); return false; }
    if (err === 'pin_required' || err === 'pin_wrong') { delete pins.current[person.id]; if (!pin) setPin({ item, slot, person }); return err; }
    if (err) { setToast(PIN_ERRORS[err] ? pinError(err) : tr("Couldn't save that.")); return err; }
    if (pinCode) pins.current[person.id] = { pin: pinCode, at: Date.now() };
    if (!was) setToast(tr('Nice job, {name}! ✓', { name: person.name }));
    loadBoard();
    return null;
  }
  function tap(item, slot, person) {
    if (!allow) { setToast(pinError('checkoff_off')); return; }
    const saved = pins.current[person.id];
    if (person.has_pin && !(saved && Date.now() - saved.at < 3 * 60e3)) { setPin({ item, slot, person }); return; }
    toggle(item, slot, person, saved?.pin);
  }

  const n = Math.max(1, people.length);
  return (
    <Shell onTap={() => dim && setAwake(Date.now() + 2 * 60e3)} margin={data.screen?.edge_margin || 0}>
      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '2vw', padding: '1.6vh 2vw 1vh' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 'clamp(16px, 1.6vw, 34px)', fontWeight: 700, color: '#8a7f75' }}>{data.family}</div>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 'clamp(26px, 3vw, 64px)', fontWeight: 600, lineHeight: 1.05 }}>{fmt(now, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        </div>
        {weather?.now && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8vw' }}>
            {weather.now.icon && <img src={weather.now.icon} alt="" style={{ width: 'clamp(48px, 4.6vw, 96px)', height: 'clamp(48px, 4.6vw, 96px)', borderRadius: 14 }}/>}
            <div>
              <div style={{ fontSize: 'clamp(28px, 3.2vw, 68px)', fontWeight: 800, lineHeight: 1 }}>{deg(weather.now.temp, unit)}°{unit === 'C' ? 'C' : ''}</div>
              <div style={{ fontSize: 'clamp(12px, 1vw, 22px)', color: '#6b625b', maxWidth: '14vw' }}>{weather.now.text}{outlook[0]?.high != null ? ` · ${tr('H')} ${outlook[0].high}°` : ''}{outlook[0]?.low != null ? ` ${tr('L')} ${outlook[0].low}°` : ''}</div>
            </div>
          </div>
        )}
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 'clamp(40px, 5.4vw, 120px)', fontWeight: 600, lineHeight: 1, letterSpacing: '-0.02em' }}>
          {now.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}
        </div>
      </div>
      {weather?.alerts?.length > 0 && (
        <div style={{ margin: '0 2vw 1vh', padding: '0.8vh 1vw', borderRadius: 12, background: '#FDE2DD', color: '#8F2416', fontWeight: 800, fontSize: 'clamp(13px, 1.2vw, 26px)' }}>
          ⚠️ {weather.alerts.map(a => a.event).join(' · ')}
        </div>
      )}

      {/* Main */}
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1.55fr) minmax(0, 1fr)', gap: '1.4vw', padding: '0 2vw 2vh' }}>
        {/* Chores */}
        <Panel title={tr("Today's chores")} right={allow ? tr('Tap a box to tick it off') : null}>
          <div ref={choresRef} style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(n, 5)}, minmax(0, 1fr))`, gap: '0.8vw', height: '100%', minHeight: 0 }}>
            {people.map(p => {
              const mine = [...b.day, ...b.week].filter(i => i.who === p.id);
              let total = 0, got = 0;
              for (const it of mine) for (const s of it.slots) { total++; if (done.has(checkKey(it.chore.id, it.period, s))) got++; }
              return (
                <div key={p.id} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, borderRadius: 16, background: '#fff', border: `3px solid ${p.color}`, overflow: 'hidden' }}>
                  <div style={{ background: p.color, color: '#fff', padding: '0.8vh 0.8vw', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 'clamp(16px, 1.6vw, 36px)', fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                    <span style={{ fontSize: 'clamp(12px, 1.1vw, 24px)', fontWeight: 800, opacity: .95 }}>{total ? (got === total ? `🎉 ${tr('Done!')}` : `${got}/${total}`) : ''}</span>
                  </div>
                  <div data-chorelist={`${p.id}:${mine.length}`} style={{ flex: 1, minHeight: 0, overflow: 'hidden', padding: '0.6vh 0.6vw' }}>
                   <div style={{ zoom: fit, display: 'flex', flexDirection: 'column', gap: '0.6vh' }}>
                    {!mine.length && <div style={{ color: '#9a918a', fontSize: 'clamp(12px, 1vw, 22px)', padding: '1vh 0.3vw' }}>{tr('Nothing today')} 🌟</div>}
                    {mine.map(it => {
                      const all = it.slots.every(s => done.has(checkKey(it.chore.id, it.period, s)));
                      return (
                        <div key={it.chore.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5vw' }}>
                          {it.slots.map(s => {
                            const on = done.has(checkKey(it.chore.id, it.period, s));
                            return (
                              <button key={s} type="button" onClick={() => tap(it, s, p)} aria-pressed={on}
                                aria-label={`${it.chore.title}${it.slots.length > 1 ? ` ${s ? tr('night') : tr('morning')}` : ''}, ${p.name}`}
                                style={{ width: 'clamp(26px, 2.3vw, 52px)', height: 'clamp(26px, 2.3vw, 52px)', flexShrink: 0, borderRadius: 10, border: `3px solid ${p.color}`,
                                  background: on ? p.color : 'transparent', cursor: allow ? 'pointer' : 'default', padding: 0, color: '#fff', fontSize: 'clamp(14px, 1.4vw, 30px)', fontWeight: 900 }}>
                                {on ? '✓' : ''}
                              </button>
                            );
                          })}
                          <span style={{ fontSize: 'clamp(13px, 1.15vw, 26px)', fontWeight: 700, lineHeight: 1.2, color: all ? '#b3aaa2' : '#2b2420', textDecoration: all ? 'line-through' : 'none', minWidth: 0 }}>
                            {it.chore.icon ? `${it.chore.icon} ` : ''}{it.chore.title}
                          </span>
                        </div>
                      );
                    })}
                   </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Right column: today + dinner + coming up */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4vh', minHeight: 0 }}>
          <Panel title={tr('Today')}>
            <EventList items={(byDay[todayKey] || []).slice(0, 6)} empty={tr('Nothing on the calendar')}/>
          </Panel>
          <div style={{ borderRadius: 18, background: '#FFF4E6', border: '2px solid #F3C98B', padding: '1.2vh 1vw', display: 'flex', alignItems: 'center', gap: '1vw' }}>
            <span style={{ fontSize: 'clamp(28px, 2.8vw, 60px)' }}>🍽️</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 'clamp(12px, 1vw, 22px)', fontWeight: 800, color: '#B07800', textTransform: 'uppercase', letterSpacing: '.04em' }}>{tr("Tonight's dinner")}</div>
              <div style={{ fontSize: 'clamp(20px, 2vw, 44px)', fontWeight: 800, lineHeight: 1.15 }}>{tonight?.title || tr('Not planned yet')}</div>
              {tonight?.notes && <div style={{ fontSize: 'clamp(12px, 1vw, 22px)', color: '#6b625b' }}>{tonight.notes}</div>}
            </div>
            {tonightCook && <span style={{ fontSize: 'clamp(13px, 1.1vw, 24px)', fontWeight: 800, color: '#fff', background: tonightCook.color, borderRadius: 12, padding: '0.5vh 0.8vw', whiteSpace: 'nowrap' }}>🍳 {tonightCook.name}</span>}
          </div>
          <Panel title={tr('Coming up')} grow>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5vh', height: '100%', overflow: 'hidden' }}>
              {[1, 2, 3, 4, 5, 6].map(i => {
                const d = addDays(t, i), k = dayKey(d), its = byDay[k] || [], m = meals[k];
                const w = outlook.find(o => o.name === d.toLocaleDateString('en-US', { weekday: 'short' }));   // forecast days are named Mon, Tue, … in English
                return (
                  <div key={k} style={{ display: 'flex', gap: '0.8vw', alignItems: 'flex-start', paddingBottom: '0.4vh', borderBottom: i < 6 ? '1px solid #eee4da' : 'none' }}>
                    <div style={{ width: 'clamp(84px, 7.5vw, 170px)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: 'clamp(13px, 1.2vw, 26px)', fontWeight: 800 }}>{i === 1 ? tr('Tomorrow') : fmt(d, { weekday: 'short' })}</div>
                      <div style={{ fontSize: 'clamp(11px, 0.9vw, 20px)', color: '#9a918a' }}>{fmt(d, { month: 'short', day: 'numeric' })}{w?.high != null ? ` · ${w.high}°` : ''}</div>
                    </div>
                    <div style={{ flex: 1, minWidth: 0, fontSize: 'clamp(12px, 1.05vw, 23px)', lineHeight: 1.35 }}>
                      {its.slice(0, 3).map(it => (
                        <div key={it.key} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <span style={{ display: 'inline-block', width: '0.6vw', minWidth: 6, height: '0.6vw', minHeight: 6, borderRadius: '50%', background: it.color || '#E0702B', marginRight: 6 }}/>
                          {!it.all_day && it.day === 0 ? <b>{timeLabel(it.start)} </b> : null}{it.title}
                        </div>
                      ))}
                      {its.length > 3 && <div style={{ color: '#9a918a' }}>{tr('+{n} more', { n: its.length - 3 })}</div>}
                      {m && <div style={{ color: '#B07800', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>🍽️ {m.title}</div>}
                      {!its.length && !m && <div style={{ color: '#b3aaa2' }}>—</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>

      {toast && <div style={{ position: 'fixed', bottom: '4vh', left: '50%', transform: 'translateX(-50%)', background: '#2b2420', color: '#fff', padding: '1.2vh 2vw', borderRadius: 16, fontSize: 'clamp(16px, 1.6vw, 34px)', fontWeight: 800, zIndex: 30 }}>{toast}</div>}
      {pin && <PinPad person={pin.person} onCancel={() => setPin(null)}
        onEnter={async code => { const r = await toggle(pin.item, pin.slot, pin.person, code); if (!r) setPin(null); return r; }}/>}
      {dim && <div aria-hidden="true" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', zIndex: 20, pointerEvents: 'none' }}/>}
    </Shell>
  );
}

// margin = TV edge margin (% of the screen on every side) for TVs that cut off the edges (overscan).
function Shell({ children, onTap, margin = 0 }) {
  return (
    <div onClick={onTap} style={{ position: 'fixed', inset: 0, boxSizing: 'border-box', padding: margin ? `${margin}vh ${margin}vw` : 0, display: 'flex', flexDirection: 'column', background: '#FBF6EF', color: '#2b2420', fontFamily: "'Nunito', system-ui, sans-serif", overflow: 'hidden', cursor: 'default' }}>
      {children}
    </div>
  );
}

function Panel({ title, right, children, grow }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: grow ? 1 : 'none', borderRadius: 18, background: '#fffdf9', border: '1px solid #eee4da', padding: '1.2vh 1vw', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.8vh' }}>
        <span style={{ fontSize: 'clamp(14px, 1.3vw, 30px)', fontWeight: 800, color: '#8a7f75', textTransform: 'uppercase', letterSpacing: '.05em' }}>{title}</span>
        {right && <span style={{ fontSize: 'clamp(11px, 0.9vw, 20px)', color: '#b3aaa2' }}>{right}</span>}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>{children}</div>
    </div>
  );
}

function EventList({ items, empty }) {
  if (!items.length) return <div style={{ fontSize: 'clamp(13px, 1.1vw, 24px)', color: '#b3aaa2' }}>{empty}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6vh' }}>
      {items.map(it => (
        <div key={it.key} style={{ display: 'flex', alignItems: 'center', gap: '0.7vw', borderLeft: `6px solid ${it.color || '#E0702B'}`, paddingLeft: '0.6vw' }}>
          <span style={{ fontSize: 'clamp(13px, 1.1vw, 24px)', fontWeight: 800, color: '#6b625b', minWidth: 'clamp(56px, 5.5vw, 120px)' }}>
            {it.all_day ? tr('All day') : it.day > 0 ? tr('Ongoing') : timeLabel(it.start)}
          </span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 'clamp(15px, 1.35vw, 30px)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {it.icon ? `${it.icon} ` : ''}{it.title}
          </span>
          {it.who?.length > 0 && <span style={{ display: 'flex', gap: 3 }}>{it.who.slice(0, 4).map(p => (
            <span key={p.id} style={{ width: 'clamp(20px, 1.7vw, 38px)', height: 'clamp(20px, 1.7vw, 38px)', borderRadius: '50%', background: p.color, color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 'clamp(11px, 0.85vw, 19px)' }}>{p.name[0]}</span>
          ))}</span>}
        </div>
      ))}
    </div>
  );
}

function PinPad({ person, onEnter, onCancel }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const press = async k => {
    if (busy) return;
    if (k === '⌫') { setCode(c => c.slice(0, -1)); return; }
    const next = (code + k).slice(0, 4);
    setCode(next); setErr(null);
    if (next.length === 4) {
      setBusy(true);
      const r = await onEnter(next);
      setBusy(false);
      if (r) { setErr(pinError(r)); setCode(''); }
    }
  };
  const K = { width: 'clamp(64px, 6vw, 120px)', height: 'clamp(64px, 6vw, 120px)', borderRadius: 18, border: '2px solid #eee4da', background: '#fff', fontSize: 'clamp(26px, 2.6vw, 54px)', fontWeight: 800, cursor: 'pointer', color: '#2b2420' };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(43,36,32,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40 }} onClick={onCancel}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#FBF6EF', borderRadius: 26, padding: '3vh 2.4vw', textAlign: 'center', borderTop: `10px solid ${person.color}` }}>
        <div style={{ fontSize: 'clamp(20px, 2vw, 42px)', fontWeight: 800 }}>{tr('{name}, enter your PIN', { name: person.name })}</div>
        <div style={{ display: 'flex', gap: 14, justifyContent: 'center', margin: '2vh 0' }}>
          {[0, 1, 2, 3].map(i => <span key={i} style={{ width: 22, height: 22, borderRadius: '50%', background: i < code.length ? person.color : '#e5dbd1' }}/>)}
        </div>
        {err && <div style={{ color: '#B4372A', fontWeight: 800, marginBottom: '1.4vh', fontSize: 'clamp(14px, 1.3vw, 28px)' }}>{err}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: 12, justifyContent: 'center' }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === '' ? <span key={i}/> :
            <button key={i} type="button" style={K} onClick={() => press(k)} aria-label={k === '⌫' ? tr('Delete') : k}>{k}</button>)}
        </div>
        <button type="button" onClick={onCancel} style={{ marginTop: '2vh', background: 'none', border: 'none', fontSize: 'clamp(15px, 1.3vw, 28px)', color: '#8a7f75', cursor: 'pointer', fontWeight: 700 }}>{tr('Cancel')}</button>
      </div>
    </div>
  );
}
