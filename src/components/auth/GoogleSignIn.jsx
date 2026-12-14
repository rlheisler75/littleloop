// "Continue with Google" and the step after it. Google accounts arrive with no Littleloop role, so:
//  - on Create account, the role picked on the form is remembered here before going to Google;
//  - back in the app, FinishSignup saves that role (or asks for one), then finish_oauth_signup()
//    makes the sitter profile for sitters (20261220_google_signin.sql).
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { getStoredRef } from '../../lib/utils';
import { useT, t, getLang } from '../../lib/i18n';
import Spinner from '../ui/Spinner';
import AuthShell from './AuthShell';

const KEY = 'll_oauth_role';
const ROLES = [
  ['sitter', '🧸', 'Sitter', 'I care for kids'],
  ['parent', '👨‍👩‍👧', 'Parent', 'My kids are cared for'],
  ['daycare', '🏫', 'Daycare', 'Directors and staff'],
];

const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>
);

export function GoogleButton({ role, label = 'Continue with Google', onError }) {
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { if (role) localStorage.setItem(KEY, JSON.stringify({ role, at: Date.now() })); else localStorage.removeItem(KEY); } catch { /* private mode */ }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/`, queryParams: { prompt: 'select_account' } },
    });
    if (error) { setBusy(false); onError?.(/provider is not enabled/i.test(error.message) ? t("Google sign-in isn't turned on yet.") : error.message); }
  }
  return (
    <button type="button" className="ll-auth-google" onClick={go} disabled={busy}>
      {busy ? <Spinner/> : <GoogleG/>} {label}
    </button>
  );
}

// Signed in through Google but no role yet: save the remembered one, or ask.
export function FinishSignup({ session, onDone, onSignOut }) {
  const t = useT();
  const meta = session.user.user_metadata || {};
  const [role, setRole] = useState(null);
  const [name, setName] = useState(meta.full_name || meta.name || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [auto, setAuto] = useState(null);

  async function finish(r, n) {
    setBusy(true); setErr('');
    const { error } = await supabase.auth.updateUser({ data: { role: r, lang: getLang(), name: (n || '').trim() || meta.full_name || session.user.email.split('@')[0] } });
    if (error) { setBusy(false); setErr(error.message); return; }
    const { error: e2 } = await supabase.rpc('finish_oauth_signup', { p_ref: getStoredRef() });
    if (e2) { setBusy(false); setErr(e2.message); return; }
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    await supabase.auth.refreshSession();
    onDone(r);
  }

  // Coming back from Create account → Google: the role was picked on the form.
  useEffect(() => {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* ignore */ }
    if (saved?.role && ROLES.some(r => r[0] === saved.role) && Date.now() - saved.at < 30 * 60e3) { setAuto(saved.role); finish(saved.role, name); }
    else setAuto(false);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  if (auto === null || (auto && !err)) return <AuthShell><div className="ll-auth-center"><Spinner/> {t('Setting up your account…')}</div></AuthShell>;
  return (
    <AuthShell>
      <h1 className="ll-auth-title">{t('Welcome to littleloop!')}</h1>
      <p className="ll-auth-sub">{t("You're signed in as")} <strong>{session.user.email}</strong>. {t('Who are you?')}</p>
      {err && <div className="ll-auth-note e">{err}</div>}
      <div className="ll-auth-roles">
        {ROLES.map(([value, icon, title, sub]) => (
          <button key={value} type="button" aria-pressed={role === value} className={`ll-auth-role ${role === value ? 'on' : ''}`} onClick={() => setRole(value)}>
            <div className="i">{icon}</div><div className="t">{t(title)}</div><div className="s">{t(sub)}</div>
          </button>
        ))}
      </div>
      {role === 'parent' && <div className="ll-auth-note i">💡 {t("If a sitter or daycare invited you, they used an email address. If it isn't this one, sign out and sign in with that email so you're connected to your family.")}</div>}
      {role === 'daycare' && <div className="ll-auth-note i">💡 {t("Directors: you'll set up your daycare next. Staff: your director's invite has to be for {email}.", { email: session.user.email })}</div>}
      <div className="ll-auth-field">
        <label className="ll-auth-label" htmlFor="fs-name">{t('Your name')}</label>
        <input id="fs-name" className="ll-auth-input" value={name} maxLength={100} onChange={e => setName(e.target.value)} autoComplete="name"/>
      </div>
      <button type="button" className="ll-auth-btn" disabled={!role || busy} onClick={() => finish(role, name)}>{busy ? <><Spinner/> {t('Please wait…')}</> : t('Continue')}</button>
      <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', margin: '12px 0 0', lineHeight: 1.5 }}>
        {t('By continuing you agree to the')} <a href="/terms" target="_blank" rel="noopener" style={{ color: 'var(--sky)', fontWeight: 700 }}>{t('Terms')}</a> {t('and the')} <a href="/privacy" target="_blank" rel="noopener" style={{ color: 'var(--sky)', fontWeight: 700 }}>{t('Privacy Policy')}</a>.
      </p>
      <div className="ll-auth-foot"><button className="ll-auth-link" onClick={onSignOut}>{t('Not you? Sign out')}</button></div>
    </AuthShell>
  );
}
