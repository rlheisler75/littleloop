import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../ui/Spinner';
import { getStoredRef } from '../../lib/utils';
import { useT, getLang } from '../../lib/i18n';
import AuthShell from './AuthShell';
import { GoogleButton } from './GoogleSignIn';


export default function AuthForm({ portal, inviteData, initialMode = 'login', onBack }) {
  const t = useT();
  // Role only matters when creating an account; sign-in is the same for everyone.
  const [role,     setRole]     = useState(inviteData || portal === 'parent' ? 'parent' : portal === 'daycare' ? 'daycare' : 'sitter');
  const isParent  = role === 'parent';
  const isDaycare = role === 'daycare';

  const [mode,     setMode]     = useState(inviteData ? 'signup' : initialMode);
  const [name,     setName]     = useState('');
  const [email,    setEmail]    = useState(inviteData?.admin_email || '');
  const [password, setPassword] = useState('');
  const [confirm,  setConfirm]  = useState('');
  const [loading,  setLoading]  = useState(false);
  const [alert,    setAlert]    = useState(null);

  useEffect(() => {
    const p   = new URLSearchParams(window.location.search);
    const inv = p.get('email');
    if (inv) { setEmail(inv); setMode('signup'); }
  }, []);

  function sw(m) {
    setMode(m);
    setAlert(null);
    setPassword('');
    setConfirm('');
  }

  async function submit(e) {
    e.preventDefault();
    setAlert(null);

    if (mode === 'signup') {
      if (password.length < 8) { setAlert({ t: 'e', m: t('Password must be at least 8 characters.') }); return; }
      if (password !== confirm) { setAlert({ t: 'e', m: t("Passwords don't match.") }); return; }
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const ref = getStoredRef();
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { role, name, lang: getLang(), ...(ref ? { ref } : {}) } },
        });
        if (error) throw error;
        setAlert({ t: 's', m: t('Account created! Check your email to confirm, then sign in.') });
        setTimeout(() => sw('login'), 3500);

      } else if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: 'https://littleloop.xyz/reset-password',
        });
        if (error) throw error;
        setAlert({ t: 's', m: t('Reset link sent. Check your inbox.') });
      }
    } catch (err) {
      const m = err.message || '';
      if (m.includes('Invalid login credentials'))  setAlert({ t: 'e', m: t('Incorrect email or password.') });
      else if (m.includes('User already registered')) setAlert({ t: 'e', m: t('An account with that email already exists. Try signing in.') });
      else if (m.includes('Email not confirmed'))     setAlert({ t: 'i', m: t('Please confirm your email first.') });
      else setAlert({ t: 'e', m: m || t('Something went wrong.') });
    } finally {
      setLoading(false);
    }
  }

  const input = (label, props) => (
    <div className="ll-auth-field">
      <label className="ll-auth-label">{label}</label>
      <input className="ll-auth-input" required {...props}/>
    </div>
  );

  const heading = mode === 'login'
    ? [t('Welcome back!'), t('Sitters, parents and daycare staff all sign in here.')]
    : mode === 'forgot'
      ? [t('Reset your password'), t("We'll email you a link to choose a new one.")]
      : inviteData
        ? [t('Join your family'), <>{t('Creating your parent account for')} <strong>{inviteData.family_name}</strong>.</>]
        : [t('Create your account'), t('First, tell us who you are.')];

  const roleWord = isParent ? 'parent' : isDaycare ? 'daycare' : 'sitter';

  return (
    <AuthShell onBack={onBack}>
          {mode !== 'forgot' && !inviteData && (
            <div className="ll-auth-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={mode === 'login'}  className={`ll-auth-tab ${mode === 'login' ? 'on' : ''}`}  onClick={() => sw('login')}>{t('Sign in')}</button>
              <button type="button" role="tab" aria-selected={mode === 'signup'} className={`ll-auth-tab ${mode === 'signup' ? 'on' : ''}`} onClick={() => sw('signup')}>{t('Create account')}</button>
            </div>
          )}

          <h1 className="ll-auth-title">{heading[0]}</h1>
          <p className="ll-auth-sub">{heading[1]}</p>

          {mode === 'signup' && !inviteData && (
            <div className="ll-auth-roles">
              {[
                ['sitter',  '🧸', 'Sitter',  'I care for kids'],
                ['parent',  '👨‍👩‍👧', 'Parent',  'My kids are cared for'],
                ['daycare', '🏫', 'Daycare', 'Directors and staff'],
              ].map(([value, icon, title, sub]) => (
                <button key={value} type="button" aria-pressed={role === value}
                  className={`ll-auth-role ${role === value ? 'on' : ''}`} onClick={() => setRole(value)}>
                  <div className="i">{icon}</div>
                  <div className="t">{t(title)}</div>
                  <div className="s">{t(sub)}</div>
                </button>
              ))}
            </div>
          )}

          {alert && <div className={`ll-auth-note ${alert.t}`}>{alert.m}</div>}

          {mode === 'signup' && isParent && !inviteData && (
            <div className="ll-auth-note i">
              💡 {t("Use the email your sitter or daycare invited, and you'll be connected to your family automatically.")}
            </div>
          )}
          {mode === 'signup' && isDaycare && (
            <div className="ll-auth-note i">
              💡 {t('Directors: create your account, then set up your daycare. Staff: use the email your director invited.')}
            </div>
          )}
          {inviteData && (
            <div className="ll-auth-note s">
              {t('Use {email} to connect automatically.', { email: inviteData.admin_email })}
            </div>
          )}

          {mode !== 'forgot' && <>
            <GoogleButton role={mode === 'signup' || inviteData ? role : null}
              label={mode === 'signup' ? t(`Sign up with Google as a ${roleWord}`) : t('Continue with Google')}
              onError={m => setAlert({ t: 'e', m })}/>
            <div className="ll-auth-or">{t('or with email')}</div>
          </>}

          <form onSubmit={submit}>
            {mode === 'signup' && input(t('Your name'), {
              value: name, onChange: e => setName(e.target.value),
              placeholder: isParent ? 'Sarah Chen' : isDaycare ? 'Jenny Park' : 'Maya Rodriguez', autoComplete: 'name',
            })}
            {input(t('Email address'), {
              type: 'email', value: email, onChange: e => setEmail(e.target.value),
              placeholder: t('you@example.com'), autoComplete: 'email',
            })}
            {mode !== 'forgot' && input(t('Password'), {
              type: 'password', value: password, onChange: e => setPassword(e.target.value),
              placeholder: mode === 'signup' ? t('At least 8 characters') : '••••••••',
              autoComplete: mode === 'login' ? 'current-password' : 'new-password',
            })}
            {mode === 'signup' && input(t('Confirm password'), {
              type: 'password', value: confirm, onChange: e => setConfirm(e.target.value),
              placeholder: '••••••••', autoComplete: 'new-password',
            })}

            <button type="submit" className="ll-auth-btn" disabled={loading}>
              {loading
                ? <><Spinner/> {t('Please wait…')}</>
                : mode === 'signup'
                  ? t(`Create ${roleWord} account`)
                  : mode === 'forgot' ? t('Send reset link') : t('Sign in')}
            </button>
            {mode === 'signup' && (
              <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', margin: '12px 0 0', lineHeight: 1.5 }}>
                {t('By creating an account you agree to the')} <a href="/terms" target="_blank" rel="noopener" style={{ color: 'var(--sky)', fontWeight: 700 }}>{t('Terms')}</a> {t('and the')} <a href="/privacy" target="_blank" rel="noopener" style={{ color: 'var(--sky)', fontWeight: 700 }}>{t('Privacy Policy')}</a>.
              </p>
            )}
          </form>

          <div className="ll-auth-foot">
            {mode === 'login'  && <button className="ll-auth-link" onClick={() => sw('forgot')}>{t('Forgot your password?')}</button>}
            {mode === 'forgot' && <button className="ll-auth-link" onClick={() => sw('login')}>← {t('Back to sign in')}</button>}
            {mode === 'signup' && !inviteData && <>{t('Already have an account?')} <button className="ll-auth-link" onClick={() => sw('login')}>{t('Sign in')}</button></>}
          </div>
    </AuthShell>
  );
}
