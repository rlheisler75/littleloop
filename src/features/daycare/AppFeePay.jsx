// Pay a daycare's application fee by card. Route: littleloop.xyz/?appfee=<token>  (no login needed)
// The token comes from the applicant's confirmation email, the "Application sent" screen, or a link the
// daycare copied from Families → Enrollment. Payment happens on Stripe Checkout, on the daycare's own
// Stripe account; Stripe sends people back here with &paid=1 and the daycare-payments function re-checks.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import LoopMark from '../../components/ui/LoopMark';
import LangToggle from '../../components/ui/LangToggle';
import { useT, getLang } from '../../lib/i18n';

const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);

async function call(body) {
  const { data, error } = await supabase.functions.invoke('daycare-payments', { body });
  if (error) {
    let msg = 'Something went wrong. Please try again.';
    try { msg = (await error.context?.json())?.error || msg; } catch {}
    return { error: msg };
  }
  return { data };
}

export default function AppFeePay({ token }) {
  const t = useT();
  const back = new URLSearchParams(window.location.search).get('paid') === '1';
  const [info, setInfo] = useState(null);
  const [err,  setErr]  = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      // Stripe can take a moment to confirm a card: check a few times when coming back from it
      for (let i = 0; i < (back ? 4 : 1); i++) {
        const { data, error } = await call({ action: 'app_fee_info', token });
        if (!live) return;
        if (error) { setErr(t(error)); break; }
        setInfo(data);
        if (data.status !== 'due') break;
        if (i < 3 && back) await new Promise(r => setTimeout(r, 2500));
      }
      if (live) setLoading(false);
    })();
    return () => { live = false; };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (info?.daycare) document.title = `${t('Application fee')} · ${info.daycare}`; }, [info, t]);

  async function pay() {
    setBusy(true); setErr('');
    const { data, error } = await call({ action: 'app_fee_checkout', token, returnUrl: window.location.origin, lang: getLang() });
    if (error) { setErr(t(error)); setBusy(false); return; }
    window.location.href = data.url;
  }

  const kids = info?.kids || [];
  const who = kids.length > 1 ? `${kids.slice(0, -1).join(', ')} ${t('and')} ${kids[kids.length - 1]}` : kids[0] || '';

  return (
    <div style={{ minHeight: '100vh', position: 'relative', zIndex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '12px 20px', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg)' }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit' }}>
          <LoopMark size={18}/><span className="logo-text" style={{ fontSize: 18 }}>littleloop</span>
        </a>
        <LangToggle/>
      </div>

      <div style={{ maxWidth: 440, margin: '40px auto', padding: '0 16px' }}>
        <div className="card" style={{ padding: '26px 24px', textAlign: 'center' }}>
          {loading ? (
            <div style={{ padding: 20 }}>
              <Spinner size={22}/>
              {back && <div style={{ fontSize: 13, color: 'var(--text-faint)', marginTop: 12 }}>{t('Checking your payment…')}</div>}
            </div>
          ) : !info ? (
            <>
              <div style={{ fontSize: 40, marginBottom: 10 }}>🔗</div>
              <div className="al al-e" style={{ marginBottom: 0 }}>{err || t("This pay link isn't active. Please contact the daycare.")}</div>
            </>
          ) : info.status === 'paid' ? (
            <>
              <div style={{ fontSize: 42, marginBottom: 10 }}>✅</div>
              <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 24, fontWeight: 600, margin: '0 0 8px' }}>{t('Fee paid. Thank you!')}</h1>
              <div style={{ fontSize: 14, color: 'var(--text-dim)', lineHeight: 1.6 }}>
                {t('{daycare} has your {fee} application fee. Stripe emails your receipt.', { daycare: info.daycare, fee: money(info.amount) })}
              </div>
            </>
          ) : info.status === 'waived' ? (
            <>
              <div style={{ fontSize: 42, marginBottom: 10 }}>🎁</div>
              <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 24, fontWeight: 600, margin: '0 0 8px' }}>{t('Nothing to pay')}</h1>
              <div style={{ fontSize: 14, color: 'var(--text-dim)', lineHeight: 1.6 }}>{t('{daycare} waived your application fee.', { daycare: info.daycare })}</div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 4 }}>{t('Application fee')}</div>
              <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 24, fontWeight: 600, margin: '0 0 4px' }}>{info.daycare}</h1>
              <div style={{ fontSize: 34, fontWeight: 800, margin: '10px 0 6px' }}>{money(info.amount)}</div>
              {who && <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 16 }}>{t('For the application for {who}', { who })}</div>}
              {back && <div className="al al-w" style={{ fontSize: 12, marginBottom: 12 }}>{t("We haven't seen this payment go through yet. If you paid, check back in a minute.")}</div>}
              {err && <div className="al al-e" style={{ marginBottom: 12 }}>{err}</div>}
              {info.canPay ? (
                <>
                  <button className="bp full" disabled={busy} onClick={pay}>{busy ? <Spinner size={12}/> : `💳 ${t('Pay {fee} by card', { fee: money(info.amount) })}`}</button>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 10, lineHeight: 1.5 }}>
                    {t("You'll pay on Stripe's secure page. The money goes straight to {daycare}; littleloop never sees your card.", { daycare: info.daycare })}
                  </div>
                </>
              ) : (
                <div className="al al-w" style={{ marginBottom: 0, fontSize: 13 }}>{t("{daycare} doesn't take card payments online yet. Please ask them how to pay.", { daycare: info.daycare })}</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
