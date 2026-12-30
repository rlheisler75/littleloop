import { useState, useEffect, useRef } from 'react';
import LoopMark from '../../components/ui/LoopMark';
import { supabase } from '../../lib/supabase';
import { applyTheme } from '../../lib/theme';
import Field from '../../components/ui/Field';
import Spinner from '../../components/ui/Spinner';
import ThemePicker from '../../components/ui/ThemePicker';
import StarRating from '../../components/ui/StarRating';
import { AvailabilityPicker, AvailabilityDisplay } from '../../components/ui/AvailabilityPicker';
import { EmailPreferencesCard, PushPreferencesCard } from '../notifications/index';
import SitterAvatar from '../../components/ui/SitterAvatar';
import { DEFAULT_THEME } from '../../styles/themes';
import CareAgreementEditor from '../agreements/AgreementEditor';
import { SitterTrainingCard } from '../agreements/HomePlan';
import { useT, t, tc, locale } from '../../lib/i18n';
import LangToggle from '../../components/ui/LangToggle';

// ─── Version stamp ────────────────────────────────────────────────────────────
// Bump this string every time you deploy a new version of this file.
// Check browser DevTools → Console for the teal line to confirm the right
// version is live. If the console still shows an old version after deploying,
// the service worker cache needs clearing.
const FILE_VERSION = 'profile/index.jsx @ 2026-06-17-promo-flyer';
if (typeof window !== 'undefined') {
  console.log(
    '%c✅ ' + FILE_VERSION,
    'color:#0BA5AD;font-weight:700;font-size:13px;background:#0D1F1E;padding:2px 8px;border-radius:4px'
  );
}

// ─── Constants ────────────────────────────────────────────────────────────────

const AGE_RANGES = [
  { id: 'infants',    label: 'Infants',     sub: '0–1 yr',   icon: '👶' },
  { id: 'toddlers',   label: 'Toddlers',    sub: '1–3 yrs',  icon: '🧒' },
  { id: 'preschool',  label: 'Preschool',   sub: '3–5 yrs',  icon: '🎒' },
  { id: 'school_age', label: 'School Age',  sub: '5–12 yrs', icon: '📚' },
  { id: 'teens',      label: 'Teens',       sub: '13–17 yrs',icon: '🎮' },
];

const SERVICES = [
  'Light cleaning', 'Meal prep', 'Homework help', 'Grocery shopping',
  'Laundry', 'Craft assistance', 'Swimming supervision', 'Transportation',
  'Overnight care', 'Weekend care', 'After school care', 'Before school care',
  'Pet care', 'Tutoring', 'Music lessons support',
];

const CERTIFICATIONS = [
  { id: 'cpr',        label: 'CPR Certified',          icon: '❤️‍🔥' },
  { id: 'first_aid',  label: 'First Aid',              icon: '🩹' },
  { id: 'ece',        label: 'Early Childhood Ed',     icon: '🎓' },
  { id: 'special',    label: 'Special Needs Exp.',     icon: '♿' },
  { id: 'swimming',   label: 'Swimming Instructor',    icon: '🏊' },
  { id: 'nanny_cert', label: 'Certified Nanny',        icon: '⭐' },
];

const COMFORTABLE_WITH = [
  'Pets', 'Multiple children', 'Special needs', 'Newborns',
  'Non-smokers only', 'Twins', 'Medically complex children',
];

const LANGUAGES = ['English', 'Spanish', 'French', 'Mandarin', 'Portuguese', 'Arabic', 'Hindi', 'ASL'];

const RESPONSE_TIMES = ['Within an hour', 'Within a few hours', 'Same day', 'Within 2 days'];

// ─── Theme Section (preset picker + custom builder) ───────────────────────────

const CUSTOM_ID = 'custom';

function ThemeSection({ currentTheme, onSelect }) {
  useT();
  const [tab, setTab] = useState('presets');
  const [customColors, setCustomColors] = useState(() => {
    try { return JSON.parse(localStorage.getItem('ll_custom_theme') || 'null') || defaultCustom(); }
    catch { return defaultCustom(); }
  });
  const [isDark, setIsDark] = useState(() => localStorage.getItem('ll_custom_dark') !== 'false');
  const [customName, setCustomName] = useState(() => localStorage.getItem('ll_custom_name') || 'My Theme');

  function defaultCustom() {
    return { body: '#0D1B2A', card: '#1A2A3A', accent: 'var(--accent)', accent2: '#4A7FCC', nav: '#0A1520' };
  }

  function hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function applyCustom(colors = customColors, dark = isDark) {
    const root = document.documentElement;
    root.style.setProperty('--body-bg',     colors.body);
    root.style.setProperty('--card-bg',     hexToRgba(colors.card, 0.85));
    root.style.setProperty('--accent',      colors.accent);
    root.style.setProperty('--accent-grad', `linear-gradient(135deg,${colors.accent},${colors.accent2})`);
    root.style.setProperty('--nav-bg',      hexToRgba(colors.nav, 0.85));
    root.style.setProperty('--logo-grad',   `linear-gradient(90deg,${colors.accent},${colors.accent2},${colors.accent})`);
    root.style.setProperty('--orb1',        hexToRgba(colors.accent, 0.2));
    root.style.setProperty('--orb2',        hexToRgba(colors.accent2, 0.15));
    if (dark) {
      root.style.setProperty('--text',         '#E4EAF4');
      root.style.setProperty('--text-dim',     'rgba(255,255,255,.55)');
      root.style.setProperty('--text-faint',   'rgba(255,255,255,.32)');
      root.style.setProperty('--border',       'rgba(255,255,255,.08)');
      root.style.setProperty('--input-bg',     'rgba(255,255,255,.05)');
      root.style.setProperty('--input-border', 'rgba(255,255,255,.10)');
      root.style.setProperty('--pill-bg',      'rgba(255,255,255,.10)');
      root.style.setProperty('--pill-text',    '#E4EAF4');
      root.style.setProperty('--badge-text',   '#E4EAF4');
      root.style.setProperty('--btn-text',     '#FFFFFF');
      root.style.setProperty('--shadow',       '0 2px 16px rgba(0,0,0,.35)');
    } else {
      root.style.setProperty('--text',         '#14243A');
      root.style.setProperty('--text-dim',     'rgba(20,36,58,.58)');
      root.style.setProperty('--text-faint',   'rgba(20,36,58,.35)');
      root.style.setProperty('--border',       'rgba(20,36,58,.10)');
      root.style.setProperty('--input-bg',     'rgba(20,36,58,.04)');
      root.style.setProperty('--input-border', 'rgba(20,36,58,.14)');
      root.style.setProperty('--pill-bg',      'rgba(20,36,58,.08)');
      root.style.setProperty('--pill-text',    '#14243A');
      root.style.setProperty('--badge-text',   '#14243A');
      root.style.setProperty('--btn-text',     '#FFFFFF');
      root.style.setProperty('--shadow',       '0 2px 12px rgba(20,36,58,.10)');
    }
    document.body.style.background = colors.body;
    document.body.style.color = dark ? '#E4EAF4' : '#14243A';
  }

  useEffect(() => { if (currentTheme === CUSTOM_ID) applyCustom(); }, []);

  function handleColorChange(key, val) {
    const next = { ...customColors, [key]: val };
    setCustomColors(next);
    if (currentTheme === CUSTOM_ID) applyCustom(next, isDark);
  }

  function handleDarkToggle(val) {
    setIsDark(val);
    if (currentTheme === CUSTOM_ID) applyCustom(customColors, val);
  }

  function saveAndApply() {
    localStorage.setItem('ll_custom_theme', JSON.stringify(customColors));
    localStorage.setItem('ll_custom_dark',  String(isDark));
    localStorage.setItem('ll_custom_name',  customName);
    localStorage.setItem('ll_theme', CUSTOM_ID);
    applyCustom(customColors, isDark);
    onSelect(CUSTOM_ID);
  }

  const colorFields = [
    { key: 'body',    label: 'Background',    hint: 'Main page background' },
    { key: 'card',    label: 'Card surface',   hint: 'Cards and panels' },
    { key: 'accent',  label: 'Accent (from)',  hint: 'Buttons, links, active states' },
    { key: 'accent2', label: 'Accent (to)',    hint: 'Gradient end colour' },
    { key: 'nav',     label: 'Nav bar',        hint: 'Top and bottom navigation' },
  ];

  const seeds = [
    { label: 'Navy',    colors: { body:'#0D1B2A', card:'#1A2A3A', accent:'var(--accent)', accent2:'#4A7FCC', nav:'#0A1520' }, dark: true  },
    { label: 'Forest',  colors: { body:'#0D1F1A', card:'#1A2E22', accent:'#4CD99A', accent2:'#28A870', nav:'#0A1810' }, dark: true  },
    { label: 'Galaxy',  colors: { body:'#0A0814', card:'#180F28', accent:'#C8A0FF', accent2:'#FF70B8', nav:'#080610' }, dark: true  },
    { label: 'Sunrise', colors: { body:'#FFF8F0', card:'#FFFFFF', accent:'#C85020', accent2:'#A03010', nav:'#FFF0E8' }, dark: false },
    { label: 'Ocean',   colors: { body:'#EEF6FB', card:'#FFFFFF', accent:'#0A68A8', accent2:'#004880', nav:'#E8F4FA' }, dark: false },
    { label: 'Meadow',  colors: { body:'#EFF8F4', card:'#FFFFFF', accent:'#1E7A4A', accent2:'#125030', nav:'#E8F5F0' }, dark: false },
  ];

  return (
    <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 4 }}>🎨 {t('App Theme')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14 }}>{t('Choose a preset or build your own.')}</div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 18 }}>
        {[{ id: 'presets', label: '🗂 Presets' }, { id: 'custom', label: '🎛 Custom' }].map(x => (
          <button key={x.id} onClick={() => setTab(x.id)} style={{
            padding: '7px 16px', border: 'none', cursor: 'pointer', background: 'transparent',
            fontSize: 13, fontWeight: tab === x.id ? 700 : 400,
            color: tab === x.id ? 'var(--accent)' : 'var(--text-dim)',
            borderBottom: `2px solid ${tab === x.id ? 'var(--accent)' : 'transparent'}`,
            marginBottom: -1, transition: 'all .15s',
          }}>{t(x.label)}</button>
        ))}
      </div>

      {tab === 'presets' && <ThemePicker currentTheme={currentTheme} onSelect={onSelect}/>}

      {tab === 'custom' && (
        <div>
          {/* Live preview bar */}
          <div style={{ height: 44, borderRadius: 10, marginBottom: 16, overflow: 'hidden', display: 'flex', border: '1px solid var(--border)' }}>
            <div style={{ flex: 1, background: customColors.body }}/>
            <div style={{ flex: 1, background: customColors.nav }}/>
            <div style={{ flex: 1, background: customColors.card }}/>
            <div style={{ flex: 2, background: `linear-gradient(90deg,${customColors.accent},${customColors.accent2})` }}/>
          </div>

          {/* Dark / light toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--input-bg)', borderRadius: 10, border: '1px solid var(--border)', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 500 }}>{t('Mode')}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Affects text and surface contrast')}</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[{ val: true, label: '🌙 Dark' }, { val: false, label: '☀️ Light' }].map(o => (
                <button key={String(o.val)} onClick={() => handleDarkToggle(o.val)} style={{
                  padding: '5px 12px', borderRadius: 8, fontSize: 12, fontWeight: 500,
                  cursor: 'pointer', border: '1px solid var(--border)', transition: 'all .15s',
                  background: isDark === o.val ? 'var(--accent)' : 'var(--input-bg)',
                  color: isDark === o.val ? '#fff' : 'var(--text-dim)',
                }}>{t(o.label)}</button>
              ))}
            </div>
          </div>

          {/* Theme name */}
          <div style={{ marginBottom: 14 }}>
            <label className="fl">{t('Theme name')}</label>
            <input className="fi" value={customName} onChange={e => setCustomName(e.target.value)} placeholder="My Theme" style={{ marginBottom: 0 }}/>
          </div>

          {/* Colour pickers */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
            {colorFields.map(({ key, label, hint }) => (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', background: 'var(--input-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
                <label style={{ position: 'relative', cursor: 'pointer', flexShrink: 0 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 8, background: customColors[key], border: '2px solid var(--border)', boxShadow: '0 1px 4px rgba(0,0,0,.2)' }}/>
                  <input type="color" value={customColors[key]} onChange={e => handleColorChange(key, e.target.value)}
                    style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }}/>
                </label>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 1 }}>{t(label)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t(hint)}</div>
                </div>
                <input value={customColors[key]}
                  onChange={e => { const v = e.target.value; if (/^#[0-9A-Fa-f]{0,6}$/.test(v)) handleColorChange(key, v); }}
                  style={{ width: 80, padding: '5px 8px', borderRadius: 7, fontSize: 12, fontFamily: 'monospace',
                    background: 'var(--input-bg)', border: '1px solid var(--input-border)', color: 'var(--text)', outline: 'none' }}/>
              </div>
            ))}
          </div>

          {/* Quick seeds */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.8px', color: 'var(--text-faint)', textTransform: 'uppercase', marginBottom: 8 }}>{t('Quick seeds')}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {seeds.map(s => (
                <button key={s.label} onClick={() => { setCustomColors(s.colors); setIsDark(s.dark); if (currentTheme === CUSTOM_ID) applyCustom(s.colors, s.dark); }}
                  style={{ padding: '5px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                    border: '1px solid var(--border)', background: s.colors.body, transition: 'all .15s',
                    color: s.dark ? 'rgba(255,255,255,.8)' : 'rgba(20,36,58,.7)' }}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Apply */}
          <button className="bp full" onClick={saveAndApply} style={{ fontSize: 13 }}>
            {customName && customName !== 'My Theme' ? t('✓ Apply "{name}"', { name: customName }) : t('✓ Apply Custom Theme')}
          </button>
          {currentTheme === CUSTOM_ID && (
            <div style={{ fontSize: 11, color: 'var(--text-faint)', textAlign: 'center', marginTop: 8 }}>{t('Custom theme is active')}</div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Sitter Profile Tab (account settings) ────────────────────────────────────

export function SitterProfileTab({ sitterId, sitterName, onNameChange, hasFamily = false, onOpenFamily }) {
  useT();
  const [theme,        setTheme]         = useState(localStorage.getItem('ll_theme') || DEFAULT_THEME);
  const [name,          setName]          = useState('');
  const [email,         setEmail]         = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileAlert,  setProfileAlert]  = useState(null);
  const [curPassword,   setCurPassword]   = useState('');
  const [newPassword,   setNewPassword]   = useState('');
  const [confirmPass,   setConfirmPass]   = useState('');
  const [passSaving,    setPassSaving]    = useState(false);
  const [passAlert,     setPassAlert]     = useState(null);
  const [showDel,       setShowDel]       = useState(false);
  const [delText,       setDelText]       = useState('');
  const [deleting,      setDeleting]      = useState(false);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      setEmail(user?.email || '');
      const { data } = await supabase.from('sitters').select('name').eq('id', sitterId).single();
      setName(data?.name || sitterName || '');
    }
    load();
  }, [sitterId]);

  function selectTheme(id) {
    setTheme(id); applyTheme(id); localStorage.setItem('ll_theme', id);
    supabase.from('sitters').update({ theme_id: id }).eq('id', sitterId);
  }

  async function saveProfile(e) {
    e.preventDefault();
    if (!name.trim()) { setProfileAlert({ t: 'e', m: t('Name is required.') }); return; }
    setProfileSaving(true); setProfileAlert(null);
    try {
      const { error: dbErr } = await supabase.from('sitters').update({ name: name.trim() }).eq('id', sitterId);
      if (dbErr) throw dbErr;
      const { data: { user } } = await supabase.auth.getUser();
      if (email.trim() !== user.email) {
        const { error } = await supabase.auth.updateUser({ email: email.trim() });
        if (error) throw error;
        setProfileAlert({ t: 's', m: t('Profile updated! Check your new email for a confirmation link.') });
      } else {
        await supabase.auth.updateUser({ data: { name: name.trim() } });
        setProfileAlert({ t: 's', m: t('Profile updated!') });
        onNameChange?.(name.trim());
      }
    } catch (err) { setProfileAlert({ t: 'e', m: err.message }); }
    finally { setProfileSaving(false); }
  }

  async function savePassword(e) {
    e.preventDefault();
    if (newPassword.length < 8)    { setPassAlert({ t: 'e', m: t('Password must be at least 8 characters.') }); return; }
    if (newPassword !== confirmPass){ setPassAlert({ t: 'e', m: t('Passwords do not match.') }); return; }
    setPassSaving(true); setPassAlert(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email: user.email, password: curPassword });
      if (signInErr) throw new Error(t('Current password is incorrect.'));
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPassAlert({ t: 's', m: t('Password changed successfully!') });
      setCurPassword(''); setNewPassword(''); setConfirmPass('');
    } catch (err) { setPassAlert({ t: 'e', m: err.message }); }
    finally { setPassSaving(false); }
  }

  async function deleteAccount() {
    setDeleting(true);
    try {
      const { error } = await supabase.functions.invoke('delete-account');
      if (error) {
        // e.g. "You're the only admin of your family…" for a sitter who also has a family
        let detail = null;
        try { detail = await error.context?.json(); } catch { /* ignore */ }
        throw new Error(detail?.message || detail?.error || error.message);
      }
      Object.keys(localStorage).filter(k => k.startsWith('ll_')).forEach(k => localStorage.removeItem(k));
      await supabase.auth.signOut();
      window.location.href = '/';
    } catch (err) { alert(t('Error deleting account: {msg}', { msg: err.message })); setDeleting(false); setShowDel(false); setDelText(''); }
  }

  return (
    <div>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 20 }}>{t('Account Settings')}</div>

      <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 10 }}>🌐 {t('Language')}</div>
        <LangToggle/>
      </div>

      {onOpenFamily && (
        <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 6 }}>{t('🏠 My family')}</div>
          <p style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.6, marginBottom: 14 }}>
            {hasFamily
              ? t('Your own family is on this same login. Switch any time with the button at the top.')
              : t('Have kids of your own? Add your family to this same login, free. You can switch back and forth any time, and your sitter account stays the same.')}
          </p>
          <button type="button" className="bp" onClick={onOpenFamily}>{hasFamily ? t('Go to my family') : t('Set up my family')}</button>
        </div>
      )}

      <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 16 }}>👤 {t('Your Account')}</div>
        {profileAlert && <div className={`al al-${profileAlert.t}`}>{profileAlert.m}</div>}
        <form onSubmit={saveProfile}>
          <Field label={t('Display name')} value={name} onChange={e => setName(e.target.value)} placeholder={t('Your name')}/>
          <Field label={t('Email address')} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/>
          <button type="submit" className="bp" disabled={profileSaving}>{profileSaving ? <><Spinner/> {t('Saving…')}</> : t('Save')}</button>
        </form>
      </div>

      <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 16 }}>🔒 {t('Change Password')}</div>
        {passAlert && <div className={`al al-${passAlert.t}`}>{passAlert.m}</div>}
        <form onSubmit={savePassword}>
          <Field label={t('Current password')} type="password" value={curPassword} onChange={e => setCurPassword(e.target.value)}/>
          <Field label={t('New password')} type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder={t('At least 8 characters')}/>
          <Field label={t('Confirm new password')} type="password" value={confirmPass} onChange={e => setConfirmPass(e.target.value)}/>
          <button type="submit" className="bp" disabled={passSaving}>{passSaving ? <><Spinner/> {t('Saving…')}</> : t('Change Password')}</button>
        </form>
      </div>

      <PublicProfileEditor sitterId={sitterId} sitterName={sitterName}/>
      <CareAgreementEditor sitterId={sitterId}/>
      <SitterTrainingCard sitterId={sitterId}/>
      <EmailPreferencesCard userId={sitterId} isSitter={true}/>
      <PushPreferencesCard userId={sitterId} isSitter={true}/>

      <ThemeSection currentTheme={theme} onSelect={selectTheme} sitterId={sitterId}/>

      <div style={{ fontSize: 12, textAlign: 'center', margin: '4px 0 10px', display: 'flex', justifyContent: 'center', gap: 14 }}>
        <a href="/privacy" target="_blank" rel="noopener" style={{ color: 'var(--text-dim)' }}>{t('Privacy')}</a>
        <a href="/terms" target="_blank" rel="noopener" style={{ color: 'var(--text-dim)' }}>{t('Terms')}</a>
        <a href="mailto:littleloop@loopwaresolutions.com" style={{ color: 'var(--text-dim)' }}>{t('Contact support')}</a>
      </div>
      {/* Version stamp — visible in UI until deployment is reliable */}
      <div style={{ fontSize: 9, color: 'var(--text-faint)', textAlign: 'center', marginBottom: 8, opacity: .5, letterSpacing: '.5px' }}>
        {FILE_VERSION}
      </div>

      <div className="card" style={{ padding: '20px 18px', marginBottom: 14, border: '1px solid rgba(192,80,80,.2)', background: 'rgba(192,80,80,.04)' }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 8, color: 'var(--err-text)' }}>⚠️ {t('Delete Account')}</div>
        <p style={{ fontSize: 12, color: 'var(--text-faint)', lineHeight: 1.6, marginBottom: 16 }}>{t('Permanently deletes your account and all data. Cannot be undone.')}</p>
        {!showDel
          ? <button className="bd" onClick={() => setShowDel(true)}>{t('Delete my account')}</button>
          : <div>
              <div className="al al-e" style={{ marginBottom: 12, lineHeight: 1.6 }}>
                {hasFamily && <>{t("You also have a family on this login. This deletes both: your sitter account and your family membership. If you're the only member, your family's data is deleted too.")}<br/></>}
                {t('Type DELETE to confirm.')}
              </div>
              <input className="fi" value={delText} onChange={e => setDelText(e.target.value)} placeholder={t('Type DELETE to confirm')} style={{ marginBottom: 10 }}/>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="bd" disabled={delText !== 'DELETE' || deleting} onClick={deleteAccount}>{deleting ? <><Spinner size={12}/> {t('Deleting…')}</> : t('Permanently delete')}</button>
                <button className="bg" onClick={() => { setShowDel(false); setDelText(''); }}>{t('Cancel')}</button>
              </div>
            </div>
        }
      </div>
    </div>
  );
}

// ─── Background Check Upload + Status ────────────────────────────────────────

// ─── Document type definitions ───────────────────────────────────────────────

const DOC_TYPES = [
  { id: 'background_check', label: 'Background Check', icon: '🛡️', desc: 'Criminal background check from an accredited provider' },
  { id: 'government_id',    label: 'Government ID',    icon: '🪪', desc: 'Driver\'s license, passport, or state ID' },
  { id: 'cpr_card',         label: 'CPR Card',         icon: '❤️‍🔥', desc: 'Current CPR certification card' },
  { id: 'first_aid',        label: 'First Aid',        icon: '🩹', desc: 'First aid certification' },
  { id: 'other',            label: 'Other',            icon: '📄', desc: 'Any other relevant document' },
];

// ─── Verification Documents Uploader ─────────────────────────────────────────

function BgCheckUploader({ sitterId }) {
  useT();
  const [docs,      setDocs]       = useState([]);
  const [verified,   setVerified]   = useState(false);
  const [verifiedAt, setVerifiedAt] = useState(null);
  const [uploading,  setUploading]  = useState(null); // doc_type being uploaded
  const [alert,      setAlert]      = useState(null);
  const [customLabel,setCustomLabel]= useState('');
  const [showAdd,    setShowAdd]    = useState(false);
  const [addType,    setAddType]    = useState('background_check');

  useEffect(() => { load(); }, [sitterId]);

  async function load() {
    // Load verification status
    const { data: s } = await supabase.from('sitters')
      .select('background_check_verified,background_check_verified_at')
      .eq('id', sitterId).single();
    if (s) { setVerified(s.background_check_verified || false); setVerifiedAt(s.background_check_verified_at); }

    // Load all uploaded docs
    const { data: d } = await supabase.from('sitter_documents')
      .select('*').eq('sitter_id', sitterId).order('uploaded_at', { ascending: false });
    setDocs(d || []);
  }

  async function uploadDoc(file, docType, label) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setAlert({ t: 'e', m: t('File must be under 10MB.') }); return; }
    setUploading(docType); setAlert(null);
    try {
      const ext  = file.name.split('.').pop().toLowerCase();
      const path = `${sitterId}/docs/${docType}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('sitter-avatars').upload(path, file, { upsert: false });
      if (upErr) throw upErr;
      const { data: { publicUrl } } = supabase.storage.from('sitter-avatars').getPublicUrl(path);

      const { error: dbErr } = await supabase.from('sitter_documents').insert({
        sitter_id: sitterId,
        doc_type:  docType,
        label:     docType === 'other' ? (label || 'Other document') : null,
        file_url:  publicUrl,
        file_name: file.name,
        file_size: file.size,
        status:    'pending',
      });
      if (dbErr) throw dbErr;

      // If it's a background check, also update the legacy column for backwards compat
      if (docType === 'background_check') {
        await supabase.from('sitters').update({
          background_check_doc_url:    publicUrl,
          background_check_verified:   false,
          background_check_verified_at: null,
        }).eq('id', sitterId);
        setVerified(false);
      }

      setAlert({ t: 's', m: t('{doc} uploaded! An admin will review it shortly.', { doc: t(DOC_TYPES.find(d => d.id === docType)?.label || 'Document') }) });
      setShowAdd(false);
      setCustomLabel('');
      load();
    } catch (err) { setAlert({ t: 'e', m: err.message }); }
    finally { setUploading(null); }
  }

  async function deleteDoc(doc) {
    if (!window.confirm(t('Remove this document ({doc})?', { doc: t(DOC_TYPES.find(d => d.id === doc.doc_type)?.label || 'Document') }))) return;
    await supabase.from('sitter_documents').delete().eq('id', doc.id);
    setDocs(prev => prev.filter(d => d.id !== doc.id));
  }

  function fmtSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024*1024) return `${(bytes/1024).toFixed(0)}KB`;
    return `${(bytes/1024/1024).toFixed(1)}MB`;
  }

  const isPdf = url => url?.toLowerCase().includes('.pdf');

  return (
    <div style={{ borderRadius: 12, background: 'var(--card-bg)', border: `1px solid ${verified ? 'rgba(11,165,173,.3)' : 'var(--border)'}`, overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '12px 14px', borderBottom: docs.length > 0 || showAdd ? '1px solid var(--border)' : 'none' }}>
        {alert && <div className={`al al-${alert.t}`} style={{ marginBottom: 10 }}>{alert.m}</div>}
        {verified ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>🛡️</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#0BA5AD' }}>{t('Verified by littleloop')}</div>
              {verifiedAt && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Verified {date}', { date: new Date(verifiedAt).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) })}</div>}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
            {t('Upload your verification documents to get a 🛡️ Verified badge on your public profile. You can upload several: background check, ID, CPR card and so on. Accepted: PDF, JPG, PNG (max 10MB each).')}
          </div>
        )}
      </div>

      {/* Document list */}
      {docs.map(doc => {
        const type = DOC_TYPES.find(d => d.id === doc.doc_type) || { icon: '📄', label: 'Document' };
        const displayLabel = doc.doc_type === 'other' ? (doc.label || t('Other')) : t(type.label);
        return (
          <div key={doc.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 18, flexShrink: 0 }}>{type.icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{displayLabel}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{doc.file_name}{doc.file_size ? ` · ${fmtSize(doc.file_size)}` : ''}</span>
                <span style={{
                  fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 10,
                  background: doc.status === 'approved' ? 'rgba(11,165,173,.15)' : doc.status === 'rejected' ? 'rgba(192,80,80,.15)' : 'rgba(245,146,74,.12)',
                  color:      doc.status === 'approved' ? '#0BA5AD'               : doc.status === 'rejected' ? 'var(--err-text)'              : 'var(--pend-text)',
                }}>
                  {doc.status === 'approved' ? `✓ ${t('Approved')}` : doc.status === 'rejected' ? `✗ ${t('Rejected')}` : `⏳ ${t('Pending')}`}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
              {isPdf(doc.file_url)
                ? <a href={doc.file_url} target="_blank" rel="noreferrer" style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6, background: 'var(--input-bg)', border: '1px solid var(--border)', color: 'var(--accent)', textDecoration: 'none' }}>{t('View')}</a>
                : <button onClick={() => window.open(doc.file_url, '_blank')} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6, background: 'var(--input-bg)', border: '1px solid var(--border)', color: 'var(--accent)', cursor: 'pointer' }}>{t('View')}</button>
              }
              <button onClick={() => deleteDoc(doc)} style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6, background: 'rgba(192,80,80,.08)', border: '1px solid rgba(192,80,80,.2)', color: 'var(--err-text)', cursor: 'pointer' }}>{t('Remove')}</button>
            </div>
          </div>
        );
      })}

      {/* Add document row */}
      {showAdd ? (
        <div style={{ padding: '12px 14px', background: 'var(--input-bg)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, color: 'var(--text-dim)' }}>{t('Select document type')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
            {DOC_TYPES.map(d => (
              <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 8, cursor: 'pointer', background: addType === d.id ? 'rgba(11,165,173,.1)' : 'transparent', border: `1px solid ${addType === d.id ? 'rgba(11,165,173,.3)' : 'transparent'}` }}>
                <input type="radio" name="doctype" value={d.id} checked={addType === d.id} onChange={() => setAddType(d.id)} style={{ accentColor: '#0BA5AD' }}/>
                <span style={{ fontSize: 16 }}>{d.icon}</span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{t(d.label)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t(d.desc)}</div>
                </div>
              </label>
            ))}
          </div>
          {addType === 'other' && (
            <div style={{ marginBottom: 10 }}>
              <input className="fi" value={customLabel} onChange={e => setCustomLabel(e.target.value)} placeholder={t('Document name (e.g. Teaching Certificate)')} style={{ marginBottom: 0 }}/>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <label style={{ cursor: uploading ? 'not-allowed' : 'pointer' }}>
              <span className="bp" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '8px 14px', opacity: uploading ? .6 : 1 }}>
                {uploading === addType ? <><Spinner size={11}/> {t('Uploading…')}</> : `📎 ${t('Choose file')}`}
              </span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" style={{ display: 'none' }} disabled={!!uploading}
                onChange={e => uploadDoc(e.target.files[0], addType, customLabel)}/>
            </label>
            <button className="bg" onClick={() => { setShowAdd(false); setCustomLabel(''); }} style={{ fontSize: 12, padding: '8px 14px' }}>{t('Cancel')}</button>
          </div>
        </div>
      ) : (
        <div style={{ padding: '10px 14px' }}>
          <button className="bg" onClick={() => setShowAdd(true)} style={{ fontSize: 12, padding: '7px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            ＋ {t('Add document')}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Public Profile Editor ────────────────────────────────────────────────────

export function PublicProfileEditor({ sitterId, sitterName }) {
  useT();
  const [loading,        setLoading]         = useState(true);
  const [saving,          setSaving]          = useState(false);
  const [alert,           setAlert]           = useState(null);
  const [copied,          setCopied]          = useState(false);
  const [activeTab,       setActiveTab]       = useState('basics');

  // Toggle
  const [pub, setPub] = useState(false);

  // Basics
  const [username,        setUsername]        = useState('');
  const [refCode,         setRefCode]         = useState('');
  const [refCopied,       setRefCopied]       = useState(false);
  const [tagline,         setTagline]         = useState('');
  const [bio,             setBio]             = useState('');
  const [city,            setCity]            = useState('');
  const [state,           setState_]          = useState('');
  const [rateMin,         setRateMin]         = useState('');
  const [rateMax,         setRateMax]         = useState('');
  const [years,           setYears]           = useState('');
  const [responseTime,    setResponseTime]    = useState('');
  const [education,       setEducation]       = useState('');

  // Photos
  const [avatarUrl,       setAvatarUrl]       = useState('');
  const [headlineUrl,     setHeadlineUrl]     = useState('');
  const [gallery,         setGallery]         = useState([]);
  const [uploading,       setUploading]       = useState(null);
  const [promoFlyerUrl,   setPromoFlyerUrl]   = useState('');
  const [flyerUploading,  setFlyerUploading]  = useState(false);
  const [flyerLightbox,   setFlyerLightbox]   = useState(false);
  const flyerInputRef = useRef(null);

  // Qualifications
  const [ageRanges,       setAgeRanges]       = useState([]);
  const [certs,           setCerts]           = useState([]);
  const [verifiedCerts,   setVerifiedCerts]   = useState([]);
  const [services,        setServices]        = useState([]);
  const [comfortable,     setComfortable]     = useState([]);
  const [languages,       setLanguages]       = useState([]);
  const [hasCar,          setHasCar]          = useState(false);
  const [canDrive,        setCanDrive]        = useState(false);
  const [bgCheck,         setBgCheck]         = useState(false);
  const [bgCheckDate,     setBgCheckDate]     = useState('');

  // Availability
  const [avail, setAvail] = useState({});

  useEffect(() => {
    async function load() {
      const { data: d } = await supabase.from('sitters')
        .select('*').eq('id', sitterId).single();
      if (d) {
        setPub(d.public_profile || false);
        setUsername(d.username || '');
        setRefCode(d.referral_code || '');
        setTagline(d.tagline || '');
        setBio(d.bio || '');
        setCity(d.city || '');
        setState_(d.state || '');
        setRateMin(d.hourly_rate_min || '');
        setRateMax(d.hourly_rate_max || '');
        setYears(d.years_experience || '');
        setResponseTime(d.response_time || '');
        setEducation(d.education || '');
        setAvatarUrl(d.avatar_url || '');
        setHeadlineUrl(d.headline_photo_url || '');
        setGallery(d.photo_gallery || []);
        setPromoFlyerUrl(d.promo_flyer_url || '');
        setAgeRanges(d.age_ranges || []);
        setCerts(d.certifications || []);
        setVerifiedCerts(d.verified_certifications || []);
        setServices(d.services || []);
        setComfortable(d.comfortable_with || []);
        setLanguages(d.languages || []);
        setHasCar(d.has_car || false);
        setCanDrive(d.can_drive_kids || false);
        setBgCheck(d.background_check || false);
        setBgCheckDate(d.background_check_date || '');
        try { setAvail(typeof d.availability === 'string' ? JSON.parse(d.availability || '{}') : (d.availability || {})); }
        catch { setAvail({}); }
      }
      setLoading(false);
    }
    load();
  }, [sitterId]);

  async function uploadPhoto(file, type) {
    if (!file?.type.startsWith('image/')) return;
    if (file.size > 5 * 1024 * 1024) { setAlert({ t: 'e', m: t('Image must be under 5MB.') }); return; }
    setUploading(type);
    const ext  = file.name.split('.').pop();
    const path = type === 'avatar'   ? `${sitterId}/avatar.${ext}`
               : type === 'headline' ? `${sitterId}/headline.${ext}`
               : `${sitterId}/gallery_${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('sitter-avatars').upload(path, file, { contentType: file.type, upsert: true });
    if (error) { setAlert({ t: 'e', m: error.message }); setUploading(null); return; }
    const { data: { publicUrl } } = supabase.storage.from('sitter-avatars').getPublicUrl(path);
    const url = publicUrl + '?t=' + Date.now();
    if (type === 'avatar') {
      await supabase.from('sitters').update({ avatar_url: url }).eq('id', sitterId);
      setAvatarUrl(url);
    } else if (type === 'headline') {
      setHeadlineUrl(url);
    } else {
      setGallery(prev => [...prev, url]);
    }
    setUploading(null);
    setAlert({ t: 's', m: t('Photo uploaded!') });
  }

  async function removeGalleryPhoto(url) {
    setGallery(prev => prev.filter(u => u !== url));
  }

  async function uploadFlyer(file) {
    if (!file?.type.startsWith('image/')) return;
    if (file.size > 5 * 1024 * 1024) { setAlert({ t: 'e', m: t('Flyer image must be under 5MB.') }); return; }
    setFlyerUploading(true);
    // Remove old flyer from storage first
    if (promoFlyerUrl) {
      const oldPath = promoFlyerUrl.split('/sitter-flyers/')[1]?.split('?')[0];
      if (oldPath) await supabase.storage.from('sitter-flyers').remove([oldPath]);
    }
    const ext  = file.name.split('.').pop();
    const path = `${sitterId}/flyer.${ext}`;
    const { error } = await supabase.storage.from('sitter-flyers').upload(path, file, { contentType: file.type, upsert: true });
    if (error) { setAlert({ t: 'e', m: error.message }); setFlyerUploading(false); return; }
    const { data: { publicUrl } } = supabase.storage.from('sitter-flyers').getPublicUrl(path);
    const url = publicUrl + '?t=' + Date.now();
    await supabase.from('sitters').update({ promo_flyer_url: url }).eq('id', sitterId);
    setPromoFlyerUrl(url);
    setFlyerUploading(false);
    setAlert({ t: 's', m: t('Promo flyer uploaded!') });
  }

  async function removeFlyer() {
    if (!promoFlyerUrl) return;
    if (!window.confirm(t('Remove your promo flyer?'))) return;
    const path = promoFlyerUrl.split('/sitter-flyers/')[1]?.split('?')[0];
    if (path) await supabase.storage.from('sitter-flyers').remove([path]);
    await supabase.from('sitters').update({ promo_flyer_url: null }).eq('id', sitterId);
    setPromoFlyerUrl('');
    setAlert({ t: 's', m: t('Promo flyer removed.') });
  }

  async function save(e) {
    e?.preventDefault(); setAlert(null);
    if (pub && !username.trim())                                   { setAlert({ t: 'e', m: t('A username is required for your public profile.') }); return; }
    if (pub && !/^[a-z0-9_-]+$/.test(username.trim()))            { setAlert({ t: 'e', m: t('Username: lowercase letters, numbers, hyphens and underscores only.') }); return; }
    setSaving(true);
    const { error } = await supabase.from('sitters').update({
      public_profile: pub,
      username:           username.trim() || null,
      tagline:            tagline.trim()  || null,
      bio:                bio.trim()      || null,
      city:               city.trim()     || null,
      state:              state.trim()    || null,
      hourly_rate_min:    rateMin ? parseFloat(rateMin) : null,
      hourly_rate_max:    rateMax ? parseFloat(rateMax) : null,
      years_experience:   years ? parseInt(years) : null,
      response_time:      responseTime   || null,
      education:          education.trim()|| null,
      headline_photo_url: headlineUrl    || null,
      photo_gallery:      gallery.length  ? gallery : null,
      age_ranges:         ageRanges.length ? ageRanges : null,
      certifications:     certs.length    ? certs    : null,
      services:           services.length ? services : null,
      comfortable_with:   comfortable.length ? comfortable : null,
      languages:          languages.length   ? languages   : null,
      has_car:            hasCar,
      can_drive_kids:     canDrive,
      background_check:   bgCheck,
      background_check_date: bgCheckDate || null,
      availability: JSON.stringify(avail),
    }).eq('id', sitterId);
    setSaving(false);
    if (error) { setAlert({ t: 'e', m: error.message }); return; }
    setAlert({ t: 's', m: t('Public profile saved!') });
    setTimeout(() => setAlert(null), 3000);
  }

  function toggle(list, setList, val) {
    setList(prev => prev.includes(val) ? prev.filter(x => x !== val) : [...prev, val]);
  }

  if (loading) return <div style={{ padding: 20, textAlign: 'center' }}><Spinner/></div>;

  const TABS = [
    { id: 'basics',    label: 'Basics' },
    { id: 'photos',    label: 'Photos' },
    { id: 'quals',     label: 'Qualifications' },
    { id: 'schedule',  label: 'Availability' },
  ];

  return (
    <div className="card" style={{ padding: '20px 18px', marginBottom: 14 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 16, fontWeight: 600, marginBottom: 4 }}>🌐 {t('Public Profile')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 16 }}>{t('Let families discover you on littleloop.')}</div>

      {alert && <div className={`al al-${alert.t}`} style={{ marginBottom: 12 }}>{alert.m}</div>}

      {/* Public toggle */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, padding: '12px 14px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('Make my profile public')}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Families can find and view your profile')}</div>
        </div>
        <Toggle isOn={pub} onToggle={() => setPub(v => !v)}/>
      </div>

      {/* Profile link */}
      {pub && username && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, padding: '10px 12px', background: 'color-mix(in srgb,var(--accent) 8%,transparent)', borderRadius: 10, border: '1px solid color-mix(in srgb,var(--accent) 20%,transparent)' }}>
          <span style={{ fontSize: 12, color: 'var(--text-faint)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            littleloop.xyz/?sitter={username}
          </span>
          <button onClick={() => { navigator.clipboard.writeText(`https://littleloop.xyz/?sitter=${username}`); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            className="bg" style={{ fontSize: 11, padding: '4px 10px', flexShrink: 0 }}>
            {copied ? `✓ ${t('Copied!')}` : `🔗 ${t('Copy link')}`}
          </button>
        </div>
      )}

      {/* Referral link */}
      {refCode && (
        <div style={{ marginBottom: 16, padding: '12px 14px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t('Know another sitter?')}</div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 8 }}>{t('Share your link. Sitters who sign up with it are counted as your referrals.')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--text-faint)', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              littleloop.xyz/?ref={refCode}
            </span>
            <button onClick={() => { navigator.clipboard.writeText(`https://littleloop.xyz/?ref=${refCode}`); setRefCopied(true); setTimeout(() => setRefCopied(false), 2000); }}
              className="bg" style={{ fontSize: 11, padding: '4px 10px', flexShrink: 0 }}>
              {refCopied ? `✓ ${t('Copied!')}` : `🔗 ${t('Copy link')}`}
            </button>
          </div>
        </div>
      )}

      {/* Tab nav */}
      <div style={{ display: 'flex', gap: 2, marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 0 }}>
        {TABS.map(x => (
          <button key={x.id} onClick={() => setActiveTab(x.id)}
            style={{ padding: '8px 14px', fontSize: 12, fontWeight: activeTab === x.id ? 600 : 400, border: 'none', background: 'none', cursor: 'pointer', color: activeTab === x.id ? 'var(--accent,#7BAAEE)' : 'var(--text-dim)', borderBottom: `2px solid ${activeTab === x.id ? 'var(--accent,#7BAAEE)' : 'transparent'}`, marginBottom: -1 }}>
            {t(x.label)}
          </button>
        ))}
      </div>

      {/* ── BASICS TAB ─────────────────────────────────────────────── */}
      {activeTab === 'basics' && (
        <div>
          <Field label={t('Username')} value={username} onChange={e => setUsername(e.target.value.toLowerCase())} placeholder={t('your-name (used in your profile URL)')}/>
          <Field label={t('Headline')} value={tagline} onChange={e => setTagline(e.target.value)} placeholder={t("e.g. Your Favorite Babysitter's Favorite Babysitter")}/>
          <div style={{ marginBottom: 14 }}>
            <label className="fl">{t('About me')}</label>
            <textarea className="fi" value={bio} onChange={e => setBio(e.target.value)} placeholder={t('Tell families about yourself, your experience, your approach…')} rows={5} style={{ resize: 'vertical' }}/>
            <div style={{ fontSize: 10, color: 'var(--text-faint)', textAlign: 'right' }}>{bio.length}/600</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <Field label={t('City')} value={city} onChange={e => setCity(e.target.value)} placeholder="Springfield" required={false}/>
            <Field label={t('State')} value={state} onChange={e => setState_(e.target.value)} placeholder="MO" required={false}/>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 14 }}>
            <div>
              <label className="fl">{t('Rate from ($/hr)')}</label>
              <input className="fi" type="number" value={rateMin} onChange={e => setRateMin(e.target.value)} placeholder="8"/>
            </div>
            <div>
              <label className="fl">{t('Rate to ($/hr)')}</label>
              <input className="fi" type="number" value={rateMax} onChange={e => setRateMax(e.target.value)} placeholder="20"/>
            </div>
            <div>
              <label className="fl">{t('Years experience')}</label>
              <input className="fi" type="number" value={years} onChange={e => setYears(e.target.value)} placeholder="3"/>
            </div>
          </div>
          <Field label={t('Education')} value={education} onChange={e => setEducation(e.target.value)} placeholder={t('e.g. BS in Early Childhood Education, State University')} required={false}/>
          <div style={{ marginBottom: 14 }}>
            <label className="fl">{t('Typical response time')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {RESPONSE_TIMES.map(r => (
                <button key={r} type="button" onClick={() => setResponseTime(responseTime === r ? '' : r)}
                  style={{ padding: '5px 12px', borderRadius: 20, border: `1px solid ${responseTime === r ? 'var(--accent)' : 'var(--border)'}`, background: responseTime === r ? 'color-mix(in srgb,var(--accent) 15%,transparent)' : 'transparent', color: responseTime === r ? 'var(--accent)' : 'var(--text-dim)', fontSize: 11, cursor: 'pointer' }}>
                  {t(r)}
                </button>
              ))}
            </div>
          </div>
          <div style={{ marginBottom: 14 }}>
            <label className="fl">{t('Languages spoken')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {LANGUAGES.map(l => (
                <button key={l} type="button" onClick={() => toggle(languages, setLanguages, l)}
                  style={{ padding: '5px 12px', borderRadius: 20, border: `1px solid ${languages.includes(l) ? 'var(--accent)' : 'var(--border)'}`, background: languages.includes(l) ? 'color-mix(in srgb,var(--accent) 15%,transparent)' : 'transparent', color: languages.includes(l) ? 'var(--accent)' : 'var(--text-dim)', fontSize: 11, cursor: 'pointer' }}>
                  {tc('lang', l)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── PHOTOS TAB ─────────────────────────────────────────────── */}
      {activeTab === 'photos' && (
        <div>
          {/* Profile photo */}
          <div style={{ marginBottom: 20 }}>
            <label className="fl">{t('Profile photo')}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ width: 80, height: 80, borderRadius: '50%', overflow: 'hidden', background: 'var(--card-bg)', border: '2px solid var(--border)', flexShrink: 0 }}>
                <SitterAvatar url={avatarUrl} name={sitterName} size={80} radius="0"/>
              </div>
              <div>
                <label style={{ cursor: 'pointer' }}>
                  <span className="bg" style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 8, fontSize: 12, opacity: uploading === 'avatar' ? .6 : 1 }}>
                    {uploading === 'avatar' ? <><Spinner size={11}/> {t('Uploading…')}</> : `📷 ${t('Upload photo')}`}
                  </span>
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => uploadPhoto(e.target.files[0], 'avatar')}/>
                </label>
                <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t('Square photo works best · max 5MB')}</div>
              </div>
            </div>
          </div>

          {/* Headline / cover photo */}
          <div style={{ marginBottom: 20 }}>
            <label className="fl">{t('Cover / banner photo')}</label>
            <div style={{ borderRadius: 12, overflow: 'hidden', background: 'var(--card-bg)', border: '1px solid var(--border)', aspectRatio: '3 / 1', position: 'relative', marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {headlineUrl
                ? <img src={headlineUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                : <div style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center' }}>{t('No cover photo yet')}</div>
              }
            </div>
            <label style={{ cursor: 'pointer' }}>
              <span className="bg" style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 8, fontSize: 12, opacity: uploading === 'headline' ? .6 : 1 }}>
                {uploading === 'headline' ? <><Spinner size={11}/> {t('Uploading…')}</> : `🖼️ ${t('Upload cover photo')}`}
              </span>
              <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => uploadPhoto(e.target.files[0], 'headline')}/>
            </label>
          </div>

          {/* Gallery */}
          <div>
            <label className="fl">{t('Photo gallery (up to 8)')}</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
              {gallery.map((url, i) => (
                <div key={i} style={{ aspectRatio: '1', borderRadius: 10, overflow: 'hidden', position: 'relative' }}>
                  <img src={url} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                  <button onClick={() => removeGalleryPhoto(url)}
                    style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(0,0,0,.6)', border: 'none', borderRadius: '50%', width: 22, height: 22, color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
                </div>
              ))}
              {gallery.length < 8 && (
                <label style={{ aspectRatio: '1', borderRadius: 10, border: '2px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 24 }}>{uploading === 'gallery' ? '⏳' : '+'}</span>
                  <span style={{ fontSize: 10, color: 'var(--text-faint)' }}>{t('Add photo')}</span>
                  <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => uploadPhoto(e.target.files[0], 'gallery')}/>
                </label>
              )}
            </div>
          </div>

          {/* Promo flyer */}
          <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--border)' }}>
            <label className="fl">{t('Promo flyer')}</label>
            <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 10 }}>
              {t('Upload the flyer you share on Facebook or Instagram. It shows on your public profile so families can see it.')}
            </div>
            {promoFlyerUrl ? (
              <div>
                <img
                  src={promoFlyerUrl}
                  alt="Promo flyer preview"
                  onClick={() => setFlyerLightbox(true)}
                  style={{ display: 'block', width: '100%', maxWidth: 280, borderRadius: 10, border: '1px solid var(--border)', cursor: 'pointer', marginBottom: 10, objectFit: 'contain' }}
                  title="Click to view full size"
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <label style={{ cursor: 'pointer' }}>
                    <span className="bg" style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 8, fontSize: 12, opacity: flyerUploading ? .6 : 1 }}>
                      {flyerUploading ? <><Spinner size={11}/> {t('Uploading…')}</> : `🔄 ${t('Replace flyer')}`}
                    </span>
                    <input ref={flyerInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => uploadFlyer(e.target.files[0])}/>
                  </label>
                  <button onClick={removeFlyer} className="bg" style={{ fontSize: 12, padding: '7px 14px', color: 'var(--err-text)' }}>
                    {t('Remove')}
                  </button>
                </div>
              </div>
            ) : (
              <label style={{ cursor: flyerUploading ? 'not-allowed' : 'pointer' }}>
                <span className="bg" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, fontSize: 12, opacity: flyerUploading ? .6 : 1 }}>
                  {flyerUploading ? <><Spinner size={11}/> {t('Uploading…')}</> : `📤 ${t('Upload promo flyer')}`}
                </span>
                <input type="file" accept="image/*" style={{ display: 'none' }} disabled={flyerUploading} onChange={e => uploadFlyer(e.target.files[0])}/>
              </label>
            )}
          </div>

          {/* Flyer lightbox */}
          {flyerLightbox && (
            <div onClick={() => setFlyerLightbox(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.85)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
              <div onClick={e => e.stopPropagation()} style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
                <button onClick={() => setFlyerLightbox(false)} style={{ position: 'absolute', top: -10, right: -10, width: 30, height: 30, borderRadius: '50%', background: 'rgba(0,0,0,.7)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1 }}>✕</button>
                <img src={promoFlyerUrl} alt="Promo flyer" style={{ maxWidth: '100%', maxHeight: '88vh', borderRadius: 10, display: 'block', objectFit: 'contain' }}/>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── QUALIFICATIONS TAB ─────────────────────────────────────── */}
      {activeTab === 'quals' && (
        <div>
          {/* Age ranges */}
          <div style={{ marginBottom: 18 }}>
            <label className="fl">{t('Children I work with')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {AGE_RANGES.map(r => (
                <button key={r.id} type="button" onClick={() => toggle(ageRanges, setAgeRanges, r.id)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 20, border: `1px solid ${ageRanges.includes(r.id) ? 'var(--accent)' : 'var(--border)'}`, background: ageRanges.includes(r.id) ? 'color-mix(in srgb,var(--accent) 15%,transparent)' : 'var(--card-bg)', cursor: 'pointer' }}>
                  <span style={{ fontSize: 16 }}>{r.icon}</span>
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontSize: 12, fontWeight: 500, color: ageRanges.includes(r.id) ? 'var(--accent)' : 'var(--text-dim)' }}>{t(r.label)}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{t(r.sub)}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Certifications */}
          <div style={{ marginBottom: 18 }}>
            <label className="fl">{t('Certifications & training')}</label>
            <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 8 }}>
              {t('🛡️ = verified by littleloop · ✅ = self-reported · Upload documents under Background check below to get verified.')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {CERTIFICATIONS.map(c => {
                const isVerified = verifiedCerts.includes(c.id);
                const isSelected = certs.includes(c.id);
                return (
                  <button key={c.id} type="button"
                    onClick={() => { if (!isVerified) toggle(certs, setCerts, c.id); }}
                    title={isVerified ? t('Verified by littleloop, so it can’t be removed here') : ''}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 20,
                      border: `1px solid ${isVerified ? 'rgba(11,165,173,.5)' : isSelected ? 'rgba(60,180,100,.4)' : 'var(--border)'}`,
                      background: isVerified ? 'rgba(11,165,173,.12)' : isSelected ? 'rgba(60,180,100,.12)' : 'var(--card-bg)',
                      cursor: isVerified ? 'default' : 'pointer',
                    }}>
                    <span style={{ fontSize: 15 }}>{c.icon}</span>
                    <span style={{ fontSize: 12, color: isVerified ? '#0BA5AD' : isSelected ? '#5EE89A' : 'var(--text-dim)' }}>{t(c.label)}</span>
                    {isVerified && <span style={{ fontSize: 11 }}>🛡️</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Services */}
          <div style={{ marginBottom: 18 }}>
            <label className="fl">{t('Services I offer')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SERVICES.map(s => (
                <button key={s} type="button" onClick={() => toggle(services, setServices, s)}
                  style={{ padding: '5px 12px', borderRadius: 20, border: `1px solid ${services.includes(s) ? 'var(--accent)' : 'var(--border)'}`, background: services.includes(s) ? 'color-mix(in srgb,var(--accent) 15%,transparent)' : 'var(--card-bg)', color: services.includes(s) ? 'var(--accent)' : 'var(--text-dim)', fontSize: 12, cursor: 'pointer' }}>
                  {t(s)}
                </button>
              ))}
            </div>
          </div>

          {/* Comfortable with */}
          <div style={{ marginBottom: 18 }}>
            <label className="fl">{t('Comfortable with')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {COMFORTABLE_WITH.map(c => (
                <button key={c} type="button" onClick={() => toggle(comfortable, setComfortable, c)}
                  style={{ padding: '5px 12px', borderRadius: 20, border: `1px solid ${comfortable.includes(c) ? 'rgba(200,120,74,.4)' : 'var(--border)'}`, background: comfortable.includes(c) ? 'rgba(200,120,74,.12)' : 'var(--card-bg)', color: comfortable.includes(c) ? 'var(--pend-text)' : 'var(--text-dim)', fontSize: 12, cursor: 'pointer' }}>
                  {t(c)}
                </button>
              ))}
            </div>
          </div>

          {/* Transportation */}
          <div style={{ marginBottom: 18 }}>
            <label className="fl">{t('Transportation')}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <ToggleRow label={t('I have a car')} sub={t('Can commute to families')} isOn={hasCar} onToggle={() => setHasCar(v => !v)}/>
              <ToggleRow label={t('I can drive kids')} sub={t('Happy to transport children when needed')} isOn={canDrive} onToggle={() => setCanDrive(v => !v)}/>
            </div>
          </div>

          {/* Background check */}
          <div>
            <label className="fl">{t('Background check')}</label>
            <ToggleRow label={t('I have a background check')} sub={t('Upload your document to get verified by littleloop')} isOn={bgCheck} onToggle={() => setBgCheck(v => !v)}/>
            {bgCheck && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div>
                  <label className="fl">{t('Date completed')}</label>
                  <input className="fi" type="date" value={bgCheckDate} onChange={e => setBgCheckDate(e.target.value)} style={{ maxWidth: 180 }}/>
                </div>
                <BgCheckUploader sitterId={sitterId}/>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── AVAILABILITY TAB ───────────────────────────────────────── */}
      {activeTab === 'schedule' && (
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 16 }}>{t("Let families know when you're generally available.")}</div>
          <AvailabilityPicker value={avail} onChange={v => setAvail(v)}/>
        </div>
      )}

      <div style={{ marginTop: 20, display: 'flex', gap: 10 }}>
        <button className="bp" onClick={save} disabled={saving}>{saving ? <><Spinner/> {t('Saving…')}</> : t('Save Profile')}</button>
      </div>
    </div>
  );
}

// ─── Public Sitter Profile page ───────────────────────────────────────────────

// Deterministic gradient fallback — no blank banners ever
function nameToBannerGradient(name = '') {
  const g = [
    // Soft landing-page palette: coral, sunshine, sky, mint, lavender, peach.
    'linear-gradient(135deg,#FFB4A6 0%,#FF8A73 55%,#FFC23C 100%)',
    'linear-gradient(135deg,#FFE29A 0%,#FFC23C 55%,#FF9F5A 100%)',
    'linear-gradient(135deg,#B9E3FB 0%,#4CB5F5 55%,#7FD8C0 100%)',
    'linear-gradient(135deg,#BFF0DE 0%,#2FC79B 55%,#4CB5F5 100%)',
    'linear-gradient(135deg,#DCD3FF 0%,#A78BFA 55%,#FF9FB8 100%)',
    'linear-gradient(135deg,#FFD9C2 0%,#FFAE85 55%,#FF8A73 100%)',
  ];
  return g[(name.charCodeAt(0) || 0) % g.length];
}

function useIsMobile(bp = 700) {
  const [is, setIs] = useState(() => typeof window !== 'undefined' && window.innerWidth <= bp);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width:${bp}px)`);
    const h = e => setIs(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [bp]);
  return is;
}

export function PublicSitterProfile({ username, session = null }) {
  useT();
  const [sitter,     setSitter]     = useState(null);
  const [reviews,    setReviews]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [notFound,   setNotFound]   = useState(false);
  const [expanded,   setExpanded]   = useState(false);
  const [lightbox,   setLightbox]   = useState(null);
  const [connStatus, setConnStatus] = useState(null);
  const [familyId,   setFamilyId]   = useState(null);
  const [requesting, setRequesting] = useState(false);
  const isMobile = useIsMobile();

  useEffect(() => {
    async function load() {
      const { data: s, error } = await supabase.from('public_sitter_profiles')
        .select('id,name,tagline,city,state,bio,age_ranges,hourly_rate_min,hourly_rate_max,availability,years_experience,certifications,verified_certifications,services,comfortable_with,languages,has_car,can_drive_kids,background_check,background_check_date,background_check_verified,background_check_verified_at,response_time,education,avatar_url,headline_photo_url,photo_gallery,public_profile,promo_flyer_url')
        .eq('username', username).eq('public_profile', true).maybeSingle();
      if (!s || error) { setNotFound(true); setLoading(false); return; }
      setSitter(s);
      const { data: r } = await supabase.from('sitter_reviews').select('*').eq('sitter_id', s.id).order('created_at', { ascending: false });
      setReviews(r || []);
      if (session) {
        const { data: mem } = await supabase.from('members').select('family_id').eq('user_id', session.user.id).maybeSingle();
        if (mem?.family_id) {
          setFamilyId(mem.family_id);
          const { data: conn } = await supabase.from('family_sitters').select('status')
            .eq('family_id', mem.family_id).eq('sitter_id', s.id).maybeSingle();
          setConnStatus(conn?.status || null);
        }
      }
      setLoading(false);
    }
    load();
  }, [username, session]);

  async function requestConnection() {
    if (!familyId || !sitter) return;
    setRequesting(true);
    const { data: result, error } = await supabase.rpc('request_sitter_connection', { p_family_id: familyId, p_sitter_id: sitter.id });
    if (error) console.error('request connection failed:', error);
    else setConnStatus(result);
    setRequesting(false);
  }

  if (loading) return <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Spinner size={28}/></div>;
  if (notFound) return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 }}>
      <div><LoopMark size={40}/></div>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{t('Profile not found')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t("This sitter profile doesn't exist or isn't public.")}</div>
      <button className="bp" onClick={() => window.location.href = '/?browse'} style={{ marginTop: 8 }}>{t('Browse Sitters')}</button>
    </div>
  );

  const avgRating  = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;
  const certMap    = Object.fromEntries(CERTIFICATIONS.map(c => [c.id, c]));
  const ageMap     = Object.fromEntries(AGE_RANGES.map(r => [r.id, r]));
  const bioShort   = sitter.bio?.slice(0, 240);
  const hasBioMore = sitter.bio?.length > 240;
  const bannerGrad = nameToBannerGradient(sitter.name);
  const isLoggedInFamily = session && familyId;
  const isLoggedInSitter = session && (!familyId || sitter.id === session.user.id);   // no connecting with yourself
  const firstName  = sitter.name?.split(' ')[0] || t('this sitter');

  function CtaBlock({ compact = false }) {
    if (isLoggedInSitter) return null;
    const pad = compact ? '14px 16px' : '16px';
    if (!session) return (
      <div style={{ padding: pad, borderRadius: 14, background: 'var(--card-bg)', border: '1px solid var(--border)', textAlign: 'center' }}>
        <div style={{ fontSize: compact ? 13 : 14, fontWeight: 600, marginBottom: 4 }}>{t('Interested in {name}?', { name: firstName })}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{t('Join littleloop to connect and manage your childcare in one place.')}</div>
        <button className="bp full" onClick={() => window.location.href = '/?portal=parent'} style={{ fontSize: 13 }}>{t("Get Started — it's free")}</button>
      </div>
    );
    if (connStatus === 'active') return (
      <div style={{ padding: pad, borderRadius: 14, background: 'rgba(58,158,122,.08)', border: '1px solid rgba(58,158,122,.25)', textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--ok-text)', fontWeight: 600 }}>✅ {t('Connected with {name}', { name: firstName })}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{t('Message them from the Messages tab')}</div>
      </div>
    );
    if (connStatus === 'requested') return (
      <div style={{ padding: pad, borderRadius: 14, background: 'rgba(200,120,74,.08)', border: '1px solid rgba(200,120,74,.25)', textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--pend-text)', fontWeight: 600 }}>⏳ {t('Request sent to {name}', { name: firstName })}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{t('Waiting for them to accept')}</div>
      </div>
    );
    return (
      <div style={{ padding: pad, borderRadius: 14, background: 'var(--card-bg)', border: '1px solid var(--border)', textAlign: 'center' }}>
        <div style={{ fontSize: compact ? 13 : 14, fontWeight: 600, marginBottom: 4 }}>{t('Interested in {name}?', { name: firstName })}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{t('Send a connection request to get started.')}</div>
        <button className="bp full" onClick={requestConnection} disabled={requesting} style={{ fontSize: 13 }}>
          {requesting ? <><Spinner size={12}/> {t('Sending…')}</> : '🤝 ' + t('Request Connection')}
        </button>
      </div>
    );
  }

  // Shared content sections (used in both mobile and desktop)
  function MainContent() {
    return (
      <>
        {sitter.bio && (
          <ProfileSection title={t('About')}>
            <p style={{ fontSize: 14, lineHeight: 1.75, color: 'var(--text-dim)', margin: 0 }}>
              {expanded ? sitter.bio : bioShort}{hasBioMore && !expanded && '…'}
            </p>
            {hasBioMore && (
              <button onClick={() => setExpanded(v => !v)} style={{ background: 'none', border: 'none', color: 'var(--accent,#7BAAEE)', fontSize: 12, cursor: 'pointer', padding: '6px 0 0', fontWeight: 600 }}>
                {expanded ? t('Show less') : t('Read more')}
              </button>
            )}
          </ProfileSection>
        )}
        {sitter.services?.length > 0 && (
          <ProfileSection title={t('Services')}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {sitter.services.map(s => <Chip key={s} label={t(s)}/>)}
            </div>
          </ProfileSection>
        )}
        {sitter.age_ranges?.length > 0 && (
          <ProfileSection title={t('Works with')}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {sitter.age_ranges.map(id => {
                const r = ageMap[id];
                if (!r) return <Chip key={id} label={id}/>;
                return (
                  <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, background: 'var(--card-bg)', border: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 16 }}>{r.icon}</span>
                    <div><div style={{ fontSize: 12, fontWeight: 500 }}>{t(r.label)}</div><div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{t(r.sub)}</div></div>
                  </div>
                );
              })}
            </div>
          </ProfileSection>
        )}
        {sitter.certifications?.length > 0 && (
          <ProfileSection title={t('Certifications')}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {sitter.certifications.map(id => {
                const c = certMap[id];
                const isVerified = sitter.verified_certifications?.includes(id);
                return (
                  <div key={id} style={{
                    display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20,
                    background: isVerified ? 'rgba(11,165,173,.1)' : 'rgba(60,180,100,.08)',
                    border: `1px solid ${isVerified ? 'rgba(11,165,173,.35)' : 'rgba(60,180,100,.2)'}`,
                  }}>
                    <span style={{ fontSize: 14 }}>{c?.icon || '✅'}</span>
                    <span style={{ fontSize: 12, color: isVerified ? '#0BA5AD' : '#5EE89A' }}>{c ? t(c.label) : id}</span>
                    {isVerified
                      ? <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: 'rgba(11,165,173,.2)', color: '#0BA5AD' }}>🛡️ {t('Verified')}</span>
                      : <span style={{ fontSize: 10, color: 'var(--text-faint)', fontStyle: 'italic' }}>{t('self-reported')}</span>
                    }
                  </div>
                );
              })}
            </div>
            {sitter.certifications.some(id => !sitter.verified_certifications?.includes(id)) && (
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8, fontStyle: 'italic' }}>
                {t('Self-reported certifications have not been verified by littleloop.')}
              </div>
            )}
          </ProfileSection>
        )}
        {(sitter.education || sitter.languages?.length || sitter.comfortable_with?.length || sitter.has_car || sitter.can_drive_kids) && (
          <ProfileSection title={t('Details')}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {sitter.education && <DetailRow icon="🎓" label={t('Education')} value={sitter.education}/>}
              {sitter.languages?.length > 0 && <DetailRow icon="🗣️" label={t('Languages')} value={sitter.languages.map(l => tc('lang', l)).join(', ')}/>}
              {sitter.has_car && <DetailRow icon="🚗" label={t('Transportation')} value={sitter.can_drive_kids ? t('Has car · can drive kids') : t('Has car')}/>}
              {sitter.comfortable_with?.length > 0 && <DetailRow icon="😊" label={tc('pub', 'Comfortable with')} value={sitter.comfortable_with.map(c => t(c)).join(', ')}/>}
            </div>
          </ProfileSection>
        )}

        {/* Background check — prominent verified badge */}
        {sitter.background_check && (
          <ProfileSection title={t('Safety')}>
            {sitter.background_check_verified ? (
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '14px 16px', borderRadius: 14, background: 'rgba(11,165,173,.08)', border: '2px solid rgba(11,165,173,.3)' }}>
                <div style={{ fontSize: 28, flexShrink: 0 }}>🛡️</div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0BA5AD', marginBottom: 3 }}>{t('Background Check Verified')}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
                    {t("This sitter's background check has been reviewed and verified by littleloop.")}
                    {sitter.background_check_verified_at && (
                      <span style={{ color: 'var(--text-faint)', display: 'block', marginTop: 2 }}>
                        {tc('pub', 'Verified {date}', { date: new Date(sitter.background_check_verified_at).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'rgba(58,158,122,.06)', border: '1px solid rgba(58,158,122,.2)' }}>
                <span style={{ fontSize: 20 }}>✅</span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ok-text)' }}>{t('Background check on file')}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('Self-reported · pending verification')}</div>
                </div>
              </div>
            )}
          </ProfileSection>
        )}
        {sitter.availability && (() => {
          try {
            const av = typeof sitter.availability === 'string' ? JSON.parse(sitter.availability) : sitter.availability;
            const hasAny = Object.values(av).some(v => Array.isArray(v) && v.length > 0);
            if (!hasAny) return null;
            return <ProfileSection title={t('Availability')}><AvailabilityDisplay value={av}/></ProfileSection>;
          } catch { return null; }
        })()}
        {sitter.photo_gallery?.length > 0 && (
          <ProfileSection title={t('Photos')}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>
              {sitter.photo_gallery.map((url, i) => (
                <div key={i} onClick={() => setLightbox(url)} style={{ aspectRatio: '1', borderRadius: 10, overflow: 'hidden', cursor: 'zoom-in' }}>
                  <img src={url} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>
                </div>
              ))}
            </div>
          </ProfileSection>
        )}
        {sitter.promo_flyer_url && (
          <ProfileSection title={'📋 ' + t('Promo Flyer')}>
            <img
              src={sitter.promo_flyer_url}
              alt={t("{name}'s promo flyer", { name: sitter.name })}
              onClick={() => setLightbox(sitter.promo_flyer_url)}
              style={{ display: 'block', width: '100%', maxWidth: 360, borderRadius: 12, border: '1px solid var(--border)', cursor: 'zoom-in', objectFit: 'contain' }}
            />
            <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>{t('Tap to view full size')}</div>
          </ProfileSection>
        )}
        <ProfileSection title={t('Reviews') + (reviews.length ? ` (${reviews.length})` : '')}>
          {reviews.length === 0
            ? <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('No reviews yet.')}</div>
            : reviews.map(r => (
              <div key={r.id} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <StarRating value={r.rating} size={13}/>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{r.reviewer_name || t('A family')}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-faint)', marginLeft: 'auto' }}>{new Date(r.created_at).toLocaleDateString(locale(), { month: 'short', year: 'numeric' })}</span>
                </div>
                {r.review_text && <p style={{ fontSize: 13, color: 'var(--text-dim)', margin: 0, lineHeight: 1.6 }}>{r.review_text}</p>}
              </div>
            ))
          }
        </ProfileSection>
      </>
    );
  }

  // ── Shared stat list ──
  function StatList({ column = false }) {
    return (
      <div style={{ display: 'flex', flexDirection: column ? 'column' : 'row', flexWrap: 'wrap', gap: column ? 6 : 10 }}>
        {(sitter.city || sitter.state) && <Stat icon="📍" text={[sitter.city, sitter.state].filter(Boolean).join(', ')}/>}
        {(sitter.hourly_rate_min || sitter.hourly_rate_max) && <Stat icon="💰" text={t('from ${rate}/hr', { rate: sitter.hourly_rate_min || sitter.hourly_rate_max })}/>}
        {sitter.years_experience > 0 && <Stat icon="🏅" text={sitter.years_experience === 1 ? t('1 yr exp') : t('{n} yrs exp', { n: sitter.years_experience })}/>}
        {avgRating && <Stat icon="⭐" text={`${avgRating} (${reviews.length === 1 ? t('1 review') : t('{n} reviews', { n: reviews.length })})`}/>}
        {sitter.response_time && <Stat icon="⚡" text={t(sitter.response_time)}/>}
        {sitter.background_check && (
          sitter.background_check_verified
            ? <Stat icon="🛡️" text={t('Background check verified')} color="#0BA5AD"/>
            : <Stat icon="✅" text={t('Background checked')} color="#88D8B8"/>
        )}
        {sitter.has_car && <Stat icon="🚗" text={t('Has car')}/>}
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', position: 'relative', zIndex: 1 }}>
      {/* Lightbox */}
      {lightbox && (
        <div onClick={() => setLightbox(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.92)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <img src={lightbox} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}/>
          <button onClick={() => setLightbox(null)} style={{ position: 'absolute', top: 16, right: 16, background: 'rgba(255,255,255,.15)', border: 'none', borderRadius: '50%', width: 36, height: 36, fontSize: 18, color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
        </div>
      )}

      {/* Banner — always shows gradient, photo layered on top if present */}
      <div style={{ width: '100%', height: isMobile ? 160 : 220, background: bannerGrad, position: 'relative', overflow: isMobile ? 'visible' : 'hidden', flexShrink: 0 }}>
        {/* Clip only the photo/gradient, not the avatar */}
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          {sitter.headline_photo_url && <img src={sitter.headline_photo_url} style={{ width: '100%', height: '100%', objectFit: 'cover' }}/>}
          {sitter.headline_photo_url && <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to bottom,transparent 50%,rgba(0,0,0,.35) 100%)' }}/>}
        </div>
        <div style={{ position: 'absolute', top: 12, left: 14, zIndex: 2 }}>
          <button className="bg" onClick={() => window.history.back()} style={{ padding: '6px 14px', fontSize: 12, background: 'rgba(255,251,243,.9)', border: 'none', color: '#22244D', boxShadow: '0 2px 10px rgba(34,36,77,.15)' }}>← {t('Back')}</button>
        </div>
        {!session && (
          <div style={{ position: 'absolute', top: 12, right: 14, zIndex: 2, display: 'flex', gap: 8, alignItems: 'center' }}>
            <LangToggle/>
            <button className="bp" onClick={() => window.location.href = '/?portal=parent'} style={{ fontSize: 12 }}>{t('Join littleloop')}</button>
          </div>
        )}
        {/* Mobile avatar — absolutely positioned to straddle the banner bottom */}
        {isMobile && (
          <div
            onClick={() => sitter.avatar_url && setLightbox(sitter.avatar_url)}
            style={{
              position: 'absolute', bottom: -44, left: 16, zIndex: 4,
              width: 88, height: 88, borderRadius: '50%',
              border: '3px solid var(--body-bg,#0C1420)',
              overflow: 'hidden', background: 'var(--card-bg)',
              boxShadow: '0 4px 16px rgba(0,0,0,.4)',
              cursor: sitter.avatar_url ? 'pointer' : 'default',
            }}>
            <SitterAvatar url={sitter.avatar_url} name={sitter.name} size={88} radius="0"/>
          </div>
        )}
      </div>

      {isMobile ? (
        /* ── MOBILE: single column ── */
        <div>
          {/* Spacer to clear the avatar that overlaps from banner */}
          <div style={{ height: 52 }}/>
          {/* Name + tagline beside avatar (avatar is position:absolute so name floats right) */}
          <div style={{ padding: '0 16px', paddingLeft: 120, minHeight: 44, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', marginBottom: 12 }}>
            <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 700, margin: 0, lineHeight: 1.2 }}>{sitter.name}</h1>
            {sitter.tagline && <p style={{ fontSize: 12, color: 'var(--text-faint)', margin: '3px 0 0', fontStyle: 'italic' }}>{sitter.tagline}</p>}
          </div>
          <div style={{ padding: '0 16px 40px' }}>
            <div style={{ marginBottom: 14 }}><StatList/></div>
            <div style={{ marginBottom: 20 }}><CtaBlock compact/></div>
            <MainContent/>
          </div>
        </div>
      ) : (
        /* ── DESKTOP: two-column ── */
        <div style={{ maxWidth: 1040, margin: '0 auto', padding: '0 24px 60px', display: 'flex', gap: 32, alignItems: 'flex-start' }}>
          {/* Sticky sidebar */}
          <div style={{ flexShrink: 0, width: 260, marginTop: -60, position: 'sticky', top: 20 }}>
            <div style={{ width: 120, height: 120, borderRadius: '50%', border: '4px solid var(--body-bg,#0C1420)', overflow: 'hidden', marginBottom: 14, background: 'var(--card-bg)', boxShadow: '0 4px 20px rgba(0,0,0,.35)', cursor: sitter.avatar_url ? 'pointer' : 'default' }}
              onClick={() => sitter.avatar_url && setLightbox(sitter.avatar_url)}>
              <SitterAvatar url={sitter.avatar_url} name={sitter.name} size={120} radius="0"/>
            </div>
            <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 26, fontWeight: 700, lineHeight: 1.2, marginBottom: 4 }}>{sitter.name}</h1>
            {sitter.tagline && <p style={{ fontSize: 13, color: 'var(--text-faint)', fontStyle: 'italic', marginBottom: 12, lineHeight: 1.4 }}>{sitter.tagline}</p>}
            <div style={{ marginBottom: 16 }}><StatList column/></div>
            <CtaBlock/>
          </div>
          {/* Main content */}
          <div style={{ flex: 1, minWidth: 0, paddingTop: 20 }}>
            <MainContent/>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Browse Sitters page ──────────────────────────────────────────────────────

export function BrowseSitters({ session = null, familyId = null, familyName = '', onConnected }) {
  useT();
  const [sitters,     setSitters]     = useState([]);
  const [connections, setConnections] = useState({});  // sitter_id → status
  const [loading,     setLoading]     = useState(true);
  const [search,      setSearch]      = useState('');
  const [filterAge,   setFilterAge]   = useState('');
  const [filterSvc,   setFilterSvc]   = useState('');
  const [requesting,  setRequesting]  = useState({});

  const isLoggedInFamily = !!(session && familyId);
  const isPublic         = !session;

  useEffect(() => {
    async function load() {
      const { data } = await supabase.from('public_sitter_profiles')
        .select('id,name,tagline,city,state,bio,age_ranges,hourly_rate_min,hourly_rate_max,years_experience,certifications,services,avatar_url,username,background_check')
        .eq('public_profile', true).order('name');
      setSitters((data || []).filter(s => !(isLoggedInFamily && s.id === session.user.id)));   // not your own sitter profile

      // If logged-in family, load existing connection statuses
      if (isLoggedInFamily && data?.length) {
        const { data: conns } = await supabase.from('family_sitters')
          .select('sitter_id,status')
          .eq('family_id', familyId)
          .in('sitter_id', data.map(s => s.id));
        const map = {};
        (conns || []).forEach(c => { map[c.sitter_id] = c.status; });
        setConnections(map);
      }
      setLoading(false);
    }
    load();
  }, [familyId]);

  async function requestConnection(sitter) {
    if (!familyId) return;
    setRequesting(r => ({ ...r, [sitter.id]: true }));
    const existing = connections[sitter.id];
    if (existing && existing !== 'inactive' && existing !== 'pending') {
      setRequesting(r => ({ ...r, [sitter.id]: false }));
      return;
    }
    const { data: result, error } = await supabase.rpc('request_sitter_connection', { p_family_id: familyId, p_sitter_id: sitter.id });
    if (!error) {
      setConnections(c => ({ ...c, [sitter.id]: result }));
      onConnected?.();
    }
    setRequesting(r => ({ ...r, [sitter.id]: false }));
  }

  const filtered = sitters.filter(s => {
    if (search && !s.name?.toLowerCase().includes(search.toLowerCase()) && !s.city?.toLowerCase().includes(search.toLowerCase()) && !s.bio?.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterAge && !s.age_ranges?.includes(filterAge)) return false;
    if (filterSvc && !s.services?.includes(filterSvc)) return false;
    return true;
  });

  const STATUS_LABEL = { active: 'Connected ✓', requested: 'Requested…', pending: 'Pending' };

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: '24px 16px', position: 'relative', zIndex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: isLoggedInFamily ? 22 : 28, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>{t('Find a Sitter')} <LoopMark size={isLoggedInFamily ? 16 : 20}/></div>
          <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('Browse independent sitters in your area')}</div>
        </div>
        {!isLoggedInFamily && <LangToggle/>}
        {isPublic && <button className="bp" onClick={() => window.location.href = '/?portal=parent'} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{t('Sign Up Free')}</button>}
      </div>

      {/* Search + filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
        <input className="fi" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Search by name, city, or keyword…')} style={{ flex: 1, minWidth: 180, marginBottom: 0, fontSize: 13 }}/>
        <select className="fi" value={filterAge} onChange={e => setFilterAge(e.target.value)} style={{ width: 160, marginBottom: 0, fontSize: 12 }}>
          <option value="">{t('All ages')}</option>
          {AGE_RANGES.map(r => <option key={r.id} value={r.id}>{r.icon} {t(r.label)}</option>)}
        </select>
        <select className="fi" value={filterSvc} onChange={e => setFilterSvc(e.target.value)} style={{ width: 180, marginBottom: 0, fontSize: 12 }}>
          <option value="">{t('All services')}</option>
          {SERVICES.slice(0, 10).map(s => <option key={s} value={s}>{t(s)}</option>)}
        </select>
      </div>

      {loading
        ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={24}/></div>
        : filtered.length === 0
          ? <div className="card" style={{ padding: 32, textAlign: 'center' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🔍</div>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{t('No sitters found')}</div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{search || filterAge || filterSvc ? t('Try adjusting your search.') : t('No sitters have created public profiles yet.')}</div>
            </div>
          : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {filtered.map(s => {
                const connStatus = connections[s.id];
                return (
                  <div key={s.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', gap: 0 }}>
                      {/* Avatar column */}
                      <div onClick={() => s.username && window.open(`/?sitter=${s.username}`, '_blank')}
                        style={{ width: 76, flexShrink: 0, cursor: s.username ? 'pointer' : 'default', alignSelf: 'stretch', overflow: 'hidden' }}>
                        <SitterAvatar url={s.avatar_url} name={s.name} size={76} radius="0"
                          style={{ width: 76, height: '100%', minHeight: 120 }}/>
                      </div>

                      {/* Info — stacked column for mobile */}
                      <div style={{ flex: 1, padding: '12px 14px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {/* Name + rate */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                          <button onClick={() => s.username && window.open(`/?sitter=${s.username}`, '_blank')}
                            style={{ background: 'none', border: 'none', padding: 0, cursor: s.username ? 'pointer' : 'default', textAlign: 'left', minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)', lineHeight: 1.3 }}>{s.name}</div>
                          </button>
                          {(s.hourly_rate_min || s.hourly_rate_max) && (
                            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                              {t('from ${rate}/hr', { rate: s.hourly_rate_min || s.hourly_rate_max })}
                            </div>
                          )}
                        </div>
                        {/* Tagline */}
                        {s.tagline && <div style={{ fontSize: 11, color: 'var(--text-faint)', fontStyle: 'italic', lineHeight: 1.3 }}>{s.tagline}</div>}
                        {/* Bio — 2 lines max */}
                        {s.bio && <div style={{ fontSize: 12, color: 'var(--text-dim)', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.5 }}>{s.bio}</div>}
                        {/* Tags */}
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          {s.years_experience > 0 && <Tag label={`🏅 ${t('{n} yr', { n: s.years_experience })}`}/>}
                          {s.background_check && <Tag label={`✅ ${t('Checked')}`} color="rgba(60,180,100,.15)" textColor="#5EE89A" borderColor="rgba(60,180,100,.25)"/>}
                          {(s.age_ranges || []).slice(0, 2).map(id => {
                            const r = AGE_RANGES.find(a => a.id === id);
                            return r ? <Tag key={id} label={`${r.icon} ${t(r.label)}`} color="color-mix(in srgb,var(--accent) 10%,transparent)" textColor="var(--accent,#7BAAEE)" borderColor="color-mix(in srgb,var(--accent) 20%,transparent)"/> : null;
                          })}
                        </div>
                        {/* CTA — own row, right-aligned, never overflows */}
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 2 }}>
                          {s.username && (
                            <button onClick={() => window.open(`/?sitter=${s.username}`, '_blank')} className="bg" style={{ fontSize: 11, padding: '5px 10px' }}>
                              {t('View profile')}
                            </button>
                          )}
                          {isLoggedInFamily && (
                            connStatus === 'active'
                              ? <span style={{ fontSize: 11, color: 'var(--ok-text)', fontWeight: 600, alignSelf: 'center' }}>✓ {t('Connected')}</span>
                              : connStatus === 'requested'
                                ? <span style={{ fontSize: 11, color: 'var(--text-faint)', alignSelf: 'center' }}>{t('Requested')}…</span>
                                : <button className="bp" style={{ fontSize: 11, padding: '5px 12px' }} disabled={requesting[s.id]}
                                    onClick={() => requestConnection(s)}>
                                    {requesting[s.id] ? <Spinner size={10}/> : t('+ Connect')}
                                  </button>
                          )}
                          {isPublic && (
                            <button className="bp" style={{ fontSize: 11, padding: '5px 12px' }} onClick={() => window.location.href = '/?portal=parent'}>
                              {t('Get started')}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
      }

      {isPublic && (
        <div style={{ textAlign: 'center', marginTop: 32, padding: '20px', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 10 }}>{t('Are you a sitter? Create your free public profile.')}</div>
          <button className="bp" onClick={() => window.location.href = '/?portal=sitter'}>{t('Sign Up as a Sitter')}</button>
        </div>
      )}
    </div>
  );
}

// ─── Shared small components ──────────────────────────────────────────────────

function Toggle({ isOn, onToggle }) {
  return (
    <div onClick={onToggle} style={{ width: 44, height: 24, borderRadius: 12, cursor: 'pointer', transition: 'background .2s', flexShrink: 0, background: isOn ? 'var(--accent,#3A6FD4)' : 'var(--pill-bg)', position: 'relative' }}>
      <div style={{ position: 'absolute', top: 3, left: isOn ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .2s' }}/>
    </div>
  );
}

function ToggleRow({ label, sub, isOn, onToggle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 13, fontWeight: 500 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{sub}</div>}
      </div>
      <Toggle isOn={isOn} onToggle={onToggle}/>
    </div>
  );
}

function ProfileSection({ title, children }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600, marginBottom: 12 }}>{title}</h2>
      {children}
    </div>
  );
}

function Stat({ icon, text, color }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: color || 'var(--text-dim)' }}>
      <span style={{ fontSize: 14 }}>{icon}</span>
      <span>{text}</span>
    </div>
  );
}

function Chip({ label }) {
  return <span style={{ padding: '4px 12px', borderRadius: 20, fontSize: 12, background: 'var(--card-bg)', border: '1px solid var(--border)', color: 'var(--text-dim)' }}>{label}</span>;
}

function Tag({ label, color, textColor, borderColor }) {
  return (
    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, background: color || 'var(--card-bg)', border: `1px solid ${borderColor || 'var(--border)'}`, color: textColor || 'var(--text-faint)' }}>
      {label}
    </span>
  );
}

function DetailRow({ icon, label, value }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span style={{ fontSize: 16, flexShrink: 0, marginTop: 1 }}>{icon}</span>
      <div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>{value}</div>
      </div>
    </div>
  );
}
