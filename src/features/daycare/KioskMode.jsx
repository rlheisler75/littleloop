import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SignaturePad from '../../components/ui/SignaturePad';
import LangToggle from '../../components/ui/LangToggle';
import { useT, getLang, setLang, dateLocale } from '../../lib/i18n';
import { errText } from './api';
import { deviceText } from './attendance';

const IDLE_MS = 45000;

// Sign-in tablet by the door. Signed in as a staff member, it shows only a keypad: a parent or
// approved pickup person types their PIN, picks their children (all of them by default) and checks
// them in or out, signing if the daycare asks. Leaving needs the director's exit code.
// Each family can switch English / Español; the kiosk goes back to the staff member's language
// when it resets, so the next family starts in the usual language.
export default function KioskMode({ facility, onExit }) {
  const t = useT();
  const [startLang] = useState(getLang);
  const [step,   setStep]   = useState('pin');     // pin | kids | sign | done | exit
  const [pin,    setPin]    = useState('');
  const [fam,    setFam]    = useState(null);      // { holder, children, require_signature }
  const [picked, setPicked] = useState({});
  const [action, setAction] = useState(null);      // 'in' | 'out'
  const [sig,    setSig]    = useState('');
  const [msg,    setMsg]    = useState(null);
  const [err,    setErr]    = useState(null);
  const [busy,   setBusy]   = useState(false);
  const [now,    setNow]    = useState(new Date());
  const timer = useRef(null);

  const reset = useCallback(() => {
    setStep('pin'); setPin(''); setFam(null); setPicked({}); setAction(null); setSig(''); setErr(null); setMsg(null);
    if (getLang() !== startLang) setLang(startLang, { save: false });
  }, [startLang]);

  // Back to the keypad after a quiet spell, so the next family never sees the last one's children
  const poke = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(reset, IDLE_MS);
  }, [reset]);
  useEffect(() => { poke(); return () => clearTimeout(timer.current); }, [poke, step]);
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(id); }, []);
  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  }, []);
  // Leaving the kiosk puts the staff member's own language back
  useEffect(() => () => { if (getLang() !== startLang) setLang(startLang, { save: false }); }, [startLang]);

  async function submitPin(p) {
    setBusy(true); setErr(null);
    if (step === 'exit') {
      const { data, error } = await supabase.rpc('daycare_kiosk_exit', { p_facility: facility.id, p_code: p });
      setBusy(false);
      if (error) { setErr(errText(error)); setPin(''); return; }
      if (data) { onExit(); return; }
      setErr(t('That code didn\'t match.')); setPin(''); return;
    }
    const { data, error } = await supabase.rpc('daycare_kiosk_lookup', { p_facility: facility.id, p_pin: p });
    setBusy(false);
    if (error) { setErr(errText(error)); setPin(''); return; }
    setFam(data);
    setPicked(Object.fromEntries((data.children || []).map(c => [c.id, true])));
    setStep('kids');
  }

  function press(d) {
    poke(); setErr(null);
    if (d === 'del') { setPin(p => p.slice(0, -1)); return; }
    if (d === 'ok') { if (pin.length >= 4) submitPin(pin); return; }
    setPin(p => (p.length < (step === 'exit' ? 8 : 6) ? p + d : p));
  }

  const kids = fam?.children || [];
  const chosen = kids.filter(c => picked[c.id]);
  const toIn  = chosen.filter(c => c.status !== 'in');
  const toOut = chosen.filter(c => c.status === 'in');

  function go(a) {
    poke(); setAction(a);
    if (fam.require_signature) { setSig(''); setStep('sign'); } else finish(a, '');
  }

  async function finish(a = action, signature = sig) {
    const list = (a === 'in' ? toIn : toOut).map(c => c.id);
    setBusy(true); setErr(null);
    const { error } = await supabase.rpc('daycare_kiosk_check', {
      p_facility: facility.id, p_pin: pin, p_children: list, p_status: a, p_signature: signature || null, p_device: `Kiosk · ${deviceText()}`,
    });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    const names = listText((a === 'in' ? toIn : toOut).map(c => c.name), t);
    const one = list.length === 1;
    setMsg(a === 'in' ? t(one ? '{names} is checked in. Have a great day!' : '{names} are checked in. Have a great day!', { names })
                      : t(one ? '{names} is checked out. See you next time!' : '{names} are checked out. See you next time!', { names }));
    setStep('done');
    setTimeout(reset, 4000);
  }

  const big = { fontFamily: "'Fredoka',sans-serif" };
  const whoText = listText((action === 'in' ? toIn : toOut).map(c => c.name), t);
  return createPortal(
    <div onPointerDown={poke} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'linear-gradient(160deg,#FFF6EC,#FDEFE6 60%,#EEF6FB)', color: '#1e293b',
      display: 'flex', flexDirection: 'column', alignItems: 'center', overflowY: 'auto', padding: '24px 16px' }}>
      <div style={{ width: '100%', maxWidth: 560, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
        <div>
          <div style={{ ...big, fontSize: 24, fontWeight: 600 }}>{facility.name}</div>
          <div style={{ fontSize: 13, color: '#64748b' }}>{now.toLocaleDateString(dateLocale(), { weekday: 'long', month: 'long', day: 'numeric' })} · {now.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {step !== 'done' && step !== 'exit' && <LangToggle/>}
          {step === 'pin' && <button onClick={() => { reset(); setStep('exit'); }} aria-label={t('Staff: leave kiosk')}
            style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 12, cursor: 'pointer' }}>{t('Staff')} ⋯</button>}
        </div>
      </div>

      {(step === 'pin' || step === 'exit') && (
        <div style={{ width: '100%', maxWidth: 340, textAlign: 'center' }}>
          <div style={{ ...big, fontSize: 26, fontWeight: 600, marginBottom: 4 }}>{step === 'exit' ? t('Staff exit code') : t('Welcome! Enter your PIN')}</div>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 18 }}>{step === 'exit' ? t('Ask the director for the code.') : t('Don\'t have one? Ask the front desk, or set it in the littleloop app.')}</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14, minHeight: 22 }}>
            {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
              <span key={i} style={{ width: 16, height: 16, borderRadius: 8, background: i < pin.length ? '#E8553F' : '#e2e8f0' }}/>
            ))}
          </div>
          {err && <div style={{ color: '#b91c1c', fontSize: 14, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12 }}>
            {['1','2','3','4','5','6','7','8','9','del','0','ok'].map(d => (
              <button key={d} onClick={() => press(d)} disabled={busy || (d === 'ok' && pin.length < 4)}
                aria-label={d === 'del' ? t('Delete') : d === 'ok' ? t('Enter') : d}
                style={{ height: 70, borderRadius: 18, border: '1px solid #e2e8f0', fontSize: d === 'ok' ? 18 : 28, fontWeight: 700, cursor: 'pointer',
                  background: d === 'ok' ? 'linear-gradient(135deg,#E8553F,#D0402C)' : '#fff', color: d === 'ok' ? '#fff' : '#1e293b',
                  opacity: d === 'ok' && pin.length < 4 ? .5 : 1, boxShadow: '0 2px 6px rgba(0,0,0,.05)' }}>
                {busy && d === 'ok' ? <Spinner size={14}/> : d === 'del' ? '⌫' : d === 'ok' ? t('Enter') : d}
              </button>
            ))}
          </div>
          {step === 'exit' && <button onClick={reset} style={{ marginTop: 16, background: 'none', border: 'none', color: '#64748b', fontSize: 14, cursor: 'pointer' }}>{t('Back')}</button>}
        </div>
      )}

      {step === 'kids' && fam && (
        <div style={{ width: '100%', maxWidth: 560 }}>
          <div style={{ ...big, fontSize: 26, fontWeight: 600, marginBottom: 4 }}>{t('Hi, {name}!', { name: fam.holder.split(' ')[0] })}</div>
          <div style={{ fontSize: 14, color: '#64748b', marginBottom: 14 }}>{t('Tap to choose who you\'re checking in or out.')}</div>
          {err && <div style={{ color: '#b91c1c', fontSize: 14, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
          {!kids.length && <div style={{ fontSize: 15 }}>{t('No children are enrolled with your family here. Please see the front desk.')}</div>}
          <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
            {kids.map(c => (
              <button key={c.id} onClick={() => setPicked(p => ({ ...p, [c.id]: !p[c.id] }))}
                style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: 18, cursor: 'pointer', textAlign: 'left',
                  border: `2px solid ${picked[c.id] ? '#E8553F' : '#e2e8f0'}`, background: picked[c.id] ? '#FFF1EC' : '#fff', color: '#1e293b' }}>
                <span style={{ fontSize: 30 }}>{c.avatar || '🌟'}</span>
                <span style={{ flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 19, fontWeight: 700 }}>{c.name}</span>
                  <span style={{ fontSize: 13, color: c.status === 'in' ? '#15803d' : '#64748b' }}>{c.status === 'in' ? t('Here now') : t('Not checked in')}{c.room ? ` · ${c.room}` : ''}</span>
                </span>
                <span style={{ fontSize: 24 }}>{picked[c.id] ? '✅' : '⬜'}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <button disabled={!toIn.length || busy} onClick={() => go('in')}
              style={{ height: 64, borderRadius: 18, border: 'none', fontSize: 18, fontWeight: 800, color: '#fff', cursor: 'pointer', background: 'linear-gradient(135deg,#3A9E7A,#2A7A5A)', opacity: toIn.length ? 1 : .4 }}>
              {busy && action === 'in' ? <Spinner size={14}/> : `${t('Check in')}${toIn.length ? ` (${toIn.length})` : ''}`}
            </button>
            <button disabled={!toOut.length || busy} onClick={() => go('out')}
              style={{ height: 64, borderRadius: 18, border: 'none', fontSize: 18, fontWeight: 800, color: '#fff', cursor: 'pointer', background: 'linear-gradient(135deg,#E05A5A,#B03030)', opacity: toOut.length ? 1 : .4 }}>
              {busy && action === 'out' ? <Spinner size={14}/> : `${t('Check out')}${toOut.length ? ` (${toOut.length})` : ''}`}
            </button>
          </div>
          <button onClick={reset} style={{ marginTop: 16, background: 'none', border: 'none', color: '#64748b', fontSize: 15, cursor: 'pointer', width: '100%' }}>{t('Not you? Start over')}</button>
        </div>
      )}

      {step === 'sign' && (
        <div style={{ width: '100%', maxWidth: 560 }}>
          <div style={{ ...big, fontSize: 24, fontWeight: 600, marginBottom: 10 }}>
            {t(action === 'in' ? 'Please sign to check in {names}' : 'Please sign to check out {names}', { names: whoText })}
          </div>
          {err && <div style={{ color: '#b91c1c', fontSize: 14, fontWeight: 700, marginBottom: 10 }}>{err}</div>}
          <SignaturePad height={180} onChange={s => { poke(); setSig(s); }}/>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginTop: 14 }}>
            <button disabled={!sig || busy} onClick={() => finish()}
              style={{ height: 60, borderRadius: 18, border: 'none', fontSize: 18, fontWeight: 800, color: '#fff', cursor: 'pointer', background: 'linear-gradient(135deg,#E8553F,#D0402C)', opacity: sig ? 1 : .4 }}>
              {busy ? <Spinner size={14}/> : t('Done')}
            </button>
            <button onClick={() => setStep('kids')} style={{ height: 60, borderRadius: 18, border: '1px solid #e2e8f0', background: '#fff', fontSize: 16, cursor: 'pointer' }}>{t('Back')}</button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div style={{ textAlign: 'center', marginTop: 60, maxWidth: 480 }}>
          <div style={{ fontSize: 64 }}>{action === 'in' ? '🌞' : '👋'}</div>
          <div style={{ ...big, fontSize: 26, fontWeight: 600 }}>{msg}</div>
        </div>
      )}
    </div>,
    document.body
  );
}

function listText(names, t) {
  if (names.length <= 1) return names[0] || '';
  return t('{list} and {last}', { list: names.slice(0, -1).join(', '), last: names[names.length - 1] });
}
