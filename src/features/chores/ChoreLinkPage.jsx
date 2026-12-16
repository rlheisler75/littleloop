// Public page for a private chore link (littleloop.xyz/?chores=<token>): no account. Shows that
// person's chores for today and this week and lets them check off only their own, plus how the
// rest of the family is doing. Optional 4-digit PIN (remembered on this device once right).
import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import LoopMark from '../../components/ui/LoopMark';
import Spinner from '../../components/ui/Spinner';
import { ChoreRow, Ring, Section, Empty } from './ChoresTab';
import { StarsPanel, SeasonPrize } from './Rewards';
import { board, tally, checkKey, checkSet, dayKey, today, addDays } from './chores';
import { useT, t as tr, locale } from '../../lib/i18n';   // `t` is today's date in this file

const msgText = (code, fallback) => tr(MSG[code] || fallback);
const MSG = {
  link_not_found: 'This chore link doesn\'t work any more. Ask a parent for a new one.',
  pin_locked: 'Too many wrong PINs. Try again in 15 minutes.',
  pin_wrong: 'That PIN isn\'t right.',
  not_your_chore: 'That chore belongs to someone else.',
  date_out_of_range: 'That day is too far back to change.',
};

export default function ChoreLinkPage({ token }) {
  useT();
  const pinKey = `ll_chore_pin_${token}`;
  const [pin, setPin] = useState(() => { try { return localStorage.getItem(pinKey) || ''; } catch { return ''; } });
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');   // loading | pin | ready | error
  const [msg, setMsg] = useState(null);
  const [day, setDay] = useState(today());

  const load = useCallback(async (p = pin) => {
    const { data: r, error } = await supabase.rpc('chore_link_board', { p_token: token, p_pin: p || null });
    if (error) { setState('error'); setMsg(tr("Couldn't load the chore chart. Check your connection and try again.")); return; }
    if (r?.error) {
      if (r.error === 'pin_required' || r.error === 'pin_wrong' || r.error === 'pin_locked') {
        try { localStorage.removeItem(pinKey); } catch {}
        setState('pin'); setMsg(r.error === 'pin_required' ? null : msgText(r.error)); return;
      }
      setState('error'); setMsg(msgText(r.error, 'Something went wrong.')); return;
    }
    if (p) { try { localStorage.setItem(pinKey, p); } catch {} }
    setData(r); setMsg(null); setState('ready');
  }, [token, pin, pinKey]);
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible' && state === 'ready') load(); };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [load, state]);

  const done = useMemo(() => checkSet(data?.checks), [data]);
  const b = useMemo(() => data ? board(data.chores, data.people, day) : null, [data, day]);

  async function toggle(item, slot) {
    const key = checkKey(item.chore.id, item.period, slot);
    const was = done.has(key);
    setData(d => ({ ...d, checks: was ? d.checks.filter(r => checkKey(r.chore_id, String(r.period_key).slice(0, 10), r.slot) !== key)
      : [...d.checks, { chore_id: item.chore.id, person_id: item.who, period_key: item.period, slot }] }));
    const { data: e, error } = await supabase.rpc('chore_link_toggle', { p_token: token, p_pin: pin || null, p_chore: item.chore.id, p_period: item.period, p_slot: slot, p_done: !was });
    if (error || e) { setMsg(msgText(e, "Couldn't save that. Try again.")); load(); } else setMsg(null);
  }

  const shell = body => (
    <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', maxWidth: 640, margin: '0 auto', padding: '18px 14px 40px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
        <LoopMark size={20}/><div className="logo-text" style={{ fontSize: 20 }}>littleloop</div>
      </div>
      {body}
    </div>
  );

  if (state === 'loading') return shell(<div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>);
  if (state === 'error') return shell(<div className="card" style={{ textAlign: 'center', padding: 28 }}><div style={{ fontSize: 36 }}>🧹</div><p style={{ fontSize: 14, color: 'var(--text-dim)' }}>{msg}</p></div>);
  if (state === 'pin') return shell(<PinPad msg={msg} onEnter={p => { setPin(p); load(p); }}/>);

  const me = data.me;
  const P = Object.fromEntries(data.people.map(p => [p.id, p]));
  const mine = it => it.who === me.id;
  const t = today();
  const isToday = dayKey(day) === dayKey(t);
  const active = data.people.filter(p => p.active);

  return shell(<>
    <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 28, fontWeight: 700, lineHeight: 1.1 }}>{tr('Hi {name}!', { name: me.name })}</div>
    <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 14 }}>{tr('{family} chore chart', { family: data.family })}</div>

    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
      <button className="bg" aria-label={tr('Day before')} style={{ padding: '6px 12px' }} disabled={dayKey(day) <= dayKey(addDays(t, -6))} onClick={() => setDay(addDays(day, -1))}>‹</button>
      <div style={{ flex: 1, textAlign: 'center', fontWeight: 700 }}>{isToday ? tr('Today') : day.toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' })}</div>
      <button className="bg" aria-label={tr('Next day')} style={{ padding: '6px 12px' }} disabled={isToday} onClick={() => setDay(addDays(day, 1))}>›</button>
    </div>
    {msg && <div className="al al-e" style={{ marginBottom: 12 }}>{msg}</div>}

    <Section title={isToday ? tr('My chores today') : tr('My chores that day')}>
      {b.day.filter(mine).length ? b.day.filter(mine).map(it => <ChoreRow key={it.chore.id} item={it} person={P[it.who]} done={done} onToggle={toggle} hidePerson/>)
        : <Empty>{tr('Nothing for you that day.')}</Empty>}
    </Section>
    <Section title={tr('My chores this week')} hint={tr('Due by Sunday.')}>
      {b.week.filter(mine).length ? b.week.filter(mine).map(it => <ChoreRow key={it.chore.id} item={it} person={P[it.who]} done={done} onToggle={toggle} hidePerson/>)
        : <Empty>{tr('No weekly chores for you this week.')}</Empty>}
    </Section>

    <Section title={tr('The family')}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(active.length, 5) || 1}, minmax(0,1fr))`, gap: 8 }}>
        {active.map(p => {
          const s = tally([...b.day, ...b.week].filter(i => i.who === p.id), done);
          return (
            <div key={p.id} style={{ background: 'var(--card-bg)', border: `2px solid ${p.id === me.id ? p.color : 'var(--border)'}`, borderRadius: 14, padding: '10px 4px 8px', textAlign: 'center' }}>
              <Ring pct={s.total ? s.got / s.total : 0} color={p.color}/>
              <div style={{ fontWeight: 700, fontSize: 13, marginTop: 4 }}>{p.name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{s.got}/{s.total}</div>
            </div>
          );
        })}
      </div>
    </Section>
    <StarsPanel chores={data.chores} people={data.people} done={done} settings={data.settings} day={day} meId={me.id}/>
    <SeasonPrize chores={data.chores} people={data.people} done={done} settings={data.settings}/>
    <div style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center' }}>{tr("Tip: add this page to your home screen so it's one tap away.")}</div>
  </>);
}

function PinPad({ msg, onEnter }) {
  const [v, setV] = useState('');
  const press = d => { const n = (v + d).slice(0, 4); setV(n); if (n.length === 4) { onEnter(n); setV(''); } };
  return (
    <div className="card" style={{ maxWidth: 320, margin: '20px auto', textAlign: 'center', padding: '24px 18px' }}>
      <div style={{ fontSize: 32 }}>🔒</div>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, margin: '4px 0 2px' }}>{tr('Enter your PIN')}</div>
      <div aria-live="polite" style={{ fontSize: 13, color: msg ? 'var(--err-text,#E05A5A)' : 'var(--text-faint)', minHeight: 20 }}>{msg || tr('Four digits')}</div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 10, margin: '12px 0 16px' }}>
        {[0, 1, 2, 3].map(i => <span key={i} style={{ width: 14, height: 14, borderRadius: '50%', background: i < v.length ? 'var(--accent)' : 'var(--border)' }}/>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === ''
          ? <span key={i}/>
          : <button key={i} className="bg" style={{ fontSize: 22, fontWeight: 700, padding: '12px 0', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}
              aria-label={k === '⌫' ? tr('Delete') : k} onClick={() => k === '⌫' ? setV(v.slice(0, -1)) : press(k)}>{k}</button>)}
      </div>
    </div>
  );
}
