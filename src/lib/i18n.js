// English / Spanish for the family-facing screens (Totter gap G part 3). Text is written in English
// in the code and looked up here: t('Request a tour') → 'Solicitar una visita' when Spanish is on.
// Missing translations fall back to English, so a screen never breaks.
//   t('Hi {name}', { name })   fills in {name}
//   useT()                     re-renders a component when the language changes
// The choice is kept on this device (localStorage) and, when signed in, on the account
// (user_metadata.lang) so emails and phone alerts can use it too. ?lang=es in a link turns it on.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import ES from './i18n.es';

const KEY = 'll_lang';
const subs = new Set();
let lang = detect();

function detect() {
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'es' || q === 'en') { localStorage.setItem(KEY, q); return q; }
    const s = localStorage.getItem(KEY);
    if (s === 'es' || s === 'en') return s;
  } catch { /* private mode */ }
  return typeof navigator !== 'undefined' && (navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
}
// While Spanish is chosen, ask browsers not to machine-translate the page (Chrome would turn our
// Spanish back into English for anyone set to "always translate Spanish").
function mark(l) {
  document.documentElement.lang = l;
  if (l === 'es') document.documentElement.setAttribute('translate', 'no');
  else document.documentElement.removeAttribute('translate');
}
if (typeof document !== 'undefined') mark(lang);

export const getLang = () => lang;
export const locale = () => (lang === 'es' ? 'es-US' : 'en-US');
// For toLocaleDateString: Spanish months when Spanish is on, otherwise the device's own format (as before).
export const dateLocale = () => (lang === 'es' ? 'es-US' : []);

export function setLang(l, { save = true } = {}) {
  if (l !== 'es' && l !== 'en') return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  mark(l);
  subs.forEach(f => f());
  if (save) supabase.auth.getSession().then(({ data }) => {
    if (data.session && data.session.user.user_metadata?.lang !== l) supabase.auth.updateUser({ data: { lang: l } });
  });
}

// After sign-in: an account's saved language wins over the device's.
export function syncLangFromUser(user) {
  const l = user?.user_metadata?.lang;
  if ((l === 'es' || l === 'en') && l !== lang) setLang(l, { save: false });
}

export function t(s, vars) {
  let out = (lang === 'es' && ES[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}

// Day names by day-of-week number (0 = Sunday) in the current language: "Sun"/"dom", "Sunday"/"domingo".
export const dayShort = dow => new Date(2024, 0, 7 + dow).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '');
export const dayLong  = dow => new Date(2024, 0, 7 + dow).toLocaleDateString(locale(), { weekday: 'long' });

// The same English word can need different Spanish in different places ("Home" the tab vs. the
// "Home" plan). tc('plan', 'Home') looks up 'plan|Home' first, then 'Home', then shows the English.
export function tc(context, s, vars) {
  const key = `${context}|${s}`;
  return t(lang === 'es' && ES[key] ? key : s, vars).replace(`${context}|`, '');
}

// For components shared with staff screens: they take a `t` prop that defaults to this
// (English, placeholders filled), and the parent screens pass the real t.
export const plain = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : s);

export function useLang() {
  return useSyncExternalStore(cb => { subs.add(cb); return () => subs.delete(cb); }, () => lang, () => 'en');
}
export function useT() { useLang(); return t; }
