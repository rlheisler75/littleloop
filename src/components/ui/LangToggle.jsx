// "English | Español" switch for the family-facing screens. See lib/i18n.js.
import { useLang, setLang } from '../../lib/i18n';

export default function LangToggle({ style }) {
  const lang = useLang();
  const btn = (l, text) => (
    <button type="button" onClick={() => setLang(l)} aria-pressed={lang === l} lang={l}
      style={{ border: 'none', cursor: 'pointer', padding: '5px 10px', borderRadius: 100, font: '700 12px Nunito, sans-serif',
               background: lang === l ? 'var(--accent, #2b2d6b)' : 'transparent', color: lang === l ? '#fff' : 'var(--text-dim, #666)' }}>
      {text}
    </button>
  );
  return (
    <div role="group" aria-label="Language / Idioma" translate="no"
      style={{ display: 'inline-flex', gap: 2, padding: 2, borderRadius: 100, border: '1px solid var(--border, #e5e0d8)', background: 'var(--card-bg, #fff)', ...style }}>
      {btn('en', 'English')}{btn('es', 'Español')}
    </div>
  );
}
