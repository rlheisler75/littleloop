// Daycare lobby TV at a private address (?lobby=<token>): clock, weather, today's menu (shared weeks
// only), whole-daycare announcements and a welcome message. No sign-in and no children's details.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { fetchWeather, dailyOutlook, deg } from '../../lib/weather';
import { isDim } from '../chores/HomeScreen';
import { MEALS } from './kitchen';

const BOARD_MS = 60e3, WEATHER_MS = 15 * 60e3, ROTATE_MS = 15e3, PER_PAGE = 3;
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const C = { bg: '#FBF6EF', ink: '#2b2420', dim: '#8a7f75', card: '#fffdf9', line: '#eee4da', accent: '#E0702B' };

export default function LobbyScreen({ token }) {
  const [now, setNow] = useState(() => new Date());
  const [data, setData] = useState(null);
  const [weather, setWeather] = useState(null);
  const [page, setPage] = useState(0);

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc('facility_lobby_board', { p_token: token });
    if (error) { console.warn('[lobby]', error.message); return; }   // keep the last board on a hiccup
    setData(d);
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, BOARD_MS); return () => clearInterval(t); }, [load]);
  const zip = data?.screen?.zip;
  useEffect(() => {
    if (!zip) { setWeather(null); return; }
    const go = () => fetchWeather(zip).then(w => w && setWeather(w));
    go(); const t = setInterval(go, WEATHER_MS); return () => clearInterval(t);
  }, [zip]);
  const pages = Math.max(1, Math.ceil((data?.announcements?.length || 0) / PER_PAGE));
  useEffect(() => { const t = setInterval(() => setPage(p => (p + 1) % pages), ROTATE_MS); return () => clearInterval(t); }, [pages]);
  useEffect(() => {
    let lock = null;
    const get = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed */ } };
    get();
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', vis);
    const reload = setTimeout(() => window.location.reload(), 6 * 3600e3);   // pick up new versions
    return () => { document.removeEventListener('visibilitychange', vis); clearTimeout(reload); lock?.release?.().catch(() => {}); };
  }, []);

  const m = data?.screen?.edge_margin || 0;   // TV edge margin (%) for TVs that cut off the edges
  const shell = children => <div style={{ position: 'fixed', inset: 0, boxSizing: 'border-box', padding: m ? `${m}vh ${m}vw` : 0, display: 'flex', flexDirection: 'column', background: C.bg, color: C.ink, fontFamily: "'Nunito', system-ui, sans-serif", overflow: 'hidden' }}>{children}</div>;
  if (!data) return shell(<div style={{ margin: 'auto', fontSize: 28, color: '#888' }}>Loading…</div>);
  if (data.error) return shell(
    <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 700, padding: 30 }}>
      <div style={{ fontSize: 60 }}>📺</div>
      <div style={{ fontSize: 30, fontWeight: 800, margin: '10px 0' }}>This lobby screen address isn't active</div>
      <div style={{ fontSize: 20, color: '#666', lineHeight: 1.5 }}>It was turned off or replaced. Get the current address in Littleloop: Center → Lobby screen.</div>
    </div>
  );

  const today = key(now), tomorrow = key(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const menus = data.menus || [];
  const order = id => MEALS.findIndex(m => m.id === id);
  const todays = menus.filter(m => m.day === today && m.foods.length).sort((a, b) => order(a.meal) - order(b.meal));
  const tomorrowLunch = menus.find(m => m.day === tomorrow && m.meal === 'lunch' && m.foods.length);
  const ann = data.announcements || [];
  const shown = ann.slice((page % pages) * PER_PAGE, (page % pages) * PER_PAGE + PER_PAGE);
  const unit = data.screen?.temp_unit === 'C' ? 'C' : 'F';
  const outlook = weather?.periods ? dailyOutlook(weather.periods, 4).map(o => ({ ...o, high: deg(o.high, unit), low: deg(o.low, unit) })) : [];
  const dim = isDim(now, data.screen.dim_from, data.screen.dim_to);
  const fs = (min, vw, max) => `clamp(${min}px, ${vw}vw, ${max}px)`;
  const panel = { borderRadius: 20, background: C.card, border: `1px solid ${C.line}`, padding: '1.6vh 1.3vw', minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' };
  const head = t => <div style={{ fontSize: fs(14, 1.3, 30), fontWeight: 800, color: C.dim, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: '1vh' }}>{t}</div>;

  return shell(<>
    <div style={{ display: 'flex', alignItems: 'center', gap: '2vw', padding: '2vh 2.4vw 1.4vh' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: fs(28, 3.2, 70), fontWeight: 600, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{data.facility.name}</div>
        <div style={{ fontSize: fs(16, 1.6, 34), fontWeight: 700, color: C.dim }}>{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
      </div>
      {weather?.now && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8vw' }}>
          {weather.now.icon && <img src={weather.now.icon} alt="" style={{ width: fs(48, 4.6, 96), height: fs(48, 4.6, 96), borderRadius: 14 }}/>}
          <div>
            <div style={{ fontSize: fs(28, 3.2, 68), fontWeight: 800, lineHeight: 1 }}>{deg(weather.now.temp, unit)}°{unit === 'C' ? 'C' : ''}</div>
            <div style={{ fontSize: fs(12, 1, 22), color: '#6b625b', maxWidth: '16vw' }}>{weather.now.text}{outlook[0]?.high != null ? ` · H ${outlook[0].high}°` : ''}{outlook[0]?.low != null ? ` L ${outlook[0].low}°` : ''}</div>
          </div>
        </div>
      )}
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: fs(40, 5.4, 120), fontWeight: 600, lineHeight: 1 }}>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</div>
    </div>
    {weather?.alerts?.length > 0 && <div style={{ margin: '0 2.4vw 1vh', padding: '0.8vh 1vw', borderRadius: 12, background: '#FDE2DD', color: '#8F2416', fontWeight: 800, fontSize: fs(13, 1.2, 26) }}>⚠️ {weather.alerts.map(a => a.event).join(' · ')}</div>}

    <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: '1.6vw', padding: '0 2.4vw 1.6vh' }}>
      <div style={panel}>
        {head("Today's menu")}
        {!todays.length && <div style={{ fontSize: fs(16, 1.5, 32), color: '#b3aaa2' }}>Check back soon</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4vh' }}>
          {todays.map(m => { const meal = MEALS.find(x => x.id === m.meal); return (
            <div key={m.meal} style={{ display: 'flex', gap: '1vw', alignItems: 'flex-start' }}>
              <span style={{ fontSize: fs(26, 2.4, 52), lineHeight: 1 }}>{meal?.icon || '🍽️'}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: fs(13, 1.15, 26), fontWeight: 800, color: '#B07800', textTransform: 'uppercase', letterSpacing: '.04em' }}>{meal?.label || m.meal}</div>
                <div style={{ fontSize: fs(17, 1.75, 38), fontWeight: 700, lineHeight: 1.25 }}>{m.foods.join(' · ')}</div>
              </div>
            </div>
          ); })}
        </div>
        {tomorrowLunch && <div style={{ marginTop: 'auto', paddingTop: '1.2vh', borderTop: `1px solid ${C.line}`, fontSize: fs(13, 1.2, 26), color: C.dim }}>
          <b>Tomorrow's lunch:</b> {tomorrowLunch.foods.join(' · ')}</div>}
      </div>

      <div style={panel}>
        {head(pages > 1 ? `News · ${(page % pages) + 1} of ${pages}` : 'News')}
        {!ann.length && <div style={{ fontSize: fs(16, 1.5, 32), color: '#b3aaa2' }}>No announcements right now</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4vh' }}>
          {shown.map((a, i) => (
            <div key={i} style={{ borderLeft: `8px solid ${a.important ? '#C0392B' : C.accent}`, paddingLeft: '1vw' }}>
              <div style={{ fontSize: fs(18, 1.9, 42), fontWeight: 800, lineHeight: 1.2 }}>{a.important ? '❗ ' : ''}{a.title}</div>
              <div style={{ fontSize: fs(14, 1.3, 28), color: '#4b433d', lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.body}</div>
            </div>
          ))}
        </div>
        {outlook.length > 1 && <div style={{ marginTop: 'auto', paddingTop: '1.2vh', borderTop: `1px solid ${C.line}`, display: 'flex', gap: '1.6vw', fontSize: fs(13, 1.2, 26) }}>
          {outlook.slice(1).map(o => <span key={o.name}><b>{o.name}</b> {o.high ?? '–'}°/{o.low ?? '–'}°{o.rain ? ` 💧${o.rain}%` : ''}</span>)}
        </div>}
      </div>
    </div>

    {(data.screen.welcome || data.facility.phone) && (
      <div style={{ background: C.accent, color: '#fff', padding: '1.4vh 2.4vw', display: 'flex', justifyContent: 'space-between', gap: '2vw', fontSize: fs(16, 1.6, 34), fontWeight: 800 }}>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{data.screen.welcome || 'Welcome!'}</span>
        {data.facility.phone && <span style={{ whiteSpace: 'nowrap' }}>📞 {data.facility.phone}</span>}
      </div>
    )}
    {dim && <div aria-hidden="true" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.75)', pointerEvents: 'none' }}/>}
  </>);
}
