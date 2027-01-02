// The frame around both samples (SampleDay, SampleDaycare): the bar that always says it's a sample,
// the view switch, the tabs and the tip line.
import Bg from '../../components/ui/Bg';
import LoopMark from '../../components/ui/LoopMark';
import LangToggle from '../../components/ui/LangToggle';
import { useT } from '../../lib/i18n';

// '/sample' and '/demo' → 'day'; '/sample/daycare' and '/demo/daycare' → 'daycare'; anything else → null
export function samplePath() {
  const m = window.location.pathname.replace(/\/+$/, '').toLowerCase().match(/^\/(?:sample|demo)(\/daycares?)?$/);
  return m ? (m[1] ? 'daycare' : 'day') : null;
}

export const sampleTitle = { fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 };

// views: [[id, icon, label]]; nav: [{ id, icon, label }]; other: { href, label } = link to the other sample
export default function SampleShell({ inApp, startLabel, onStart, onClose, views, side, onSide, nav, tab, onTab, tip, note, subtitle, other, width = 800, children }) {
  const t = useT();
  return (
    <>
      <Bg/>
      <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        {/* Always in view: this is a sample, and how to start for real */}
        <div style={{ position: 'sticky', top: 0, zIndex: 20, background: '#2B2D6B', color: '#fff', padding: '10px 16px' }}>
          <div style={{ maxWidth: width, margin: '0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: '1 1 230px', fontSize: 13, lineHeight: 1.45 }}>
              <strong>{t('Sample day')}</strong> · {t('These people are made up, and nothing you tap is saved.')}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" onClick={onStart} style={{ border: 'none', borderRadius: 100, padding: '9px 16px', background: '#FFD25E', color: '#22244D', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{startLabel}</button>
              <button type="button" onClick={onClose} style={{ border: '1px solid rgba(255,255,255,.5)', borderRadius: 100, padding: '8px 14px', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{t('Close')}</button>
            </div>
          </div>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LoopMark size={20}/>
            <div>
              <div className="logo-text" style={{ fontSize: 20, lineHeight: 1.1 }}>littleloop</div>
              {subtitle && <div style={{ fontSize: 12, color: 'var(--text-dim)', fontWeight: 700 }}>{subtitle}</div>}
            </div>
          </div>
          {!inApp && <LangToggle/>}
          <div role="group" aria-label={t('Choose a view')} style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 100, border: '1px solid var(--border)', background: 'var(--card-bg)', flex: '1 1 260px', maxWidth: 360 }}>
            {views.map(([id, icon, label]) => (
              <button key={id} type="button" aria-pressed={side === id} onClick={() => onSide(id)}
                style={{ flex: 1, border: 'none', borderRadius: 100, padding: '8px 10px', cursor: 'pointer', fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', background: side === id ? 'var(--accent)' : 'transparent', color: side === id ? 'var(--btn-text,#fff)' : 'var(--text-dim)' }}>
                {icon} {t(label)}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg)' }}>
          {nav.map(n => (
            <button key={n.id} type="button" className={`nav-tab ${tab === n.id ? 'active' : ''}`} aria-current={tab === n.id ? 'page' : undefined} onClick={() => onTab(n.id)}
              style={{ background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none', minWidth: 0 }}>
              <span style={{ fontSize: 18 }}>{n.icon}</span><span>{t(n.label)}</span>
            </button>
          ))}
        </div>

        <div style={{ flex: 1, padding: '16px 14px 40px', maxWidth: width, width: '100%', margin: '0 auto' }}>
          <div role="status" className={`al ${note ? 'al-s' : 'al-i'}`}>{note ? `✅ ${note}` : `👉 ${t(tip)}`}</div>
          {children}
          {!inApp && other && <div style={{ textAlign: 'center', marginTop: 26, fontSize: 14 }}><a href={other.href} style={{ color: 'var(--accent)', fontWeight: 800 }}>{other.label}</a></div>}
        </div>
      </div>
    </>
  );
}
