import { useT } from '../../lib/i18n';

// Header buttons for people with more than one side (sitter / family / daycare) on one login.
// items: [{ label, onClick }]
export default function SwitchButtons({ items }) {
  const t = useT();
  return (items || []).map(s => (
    <button key={s.label} type="button" className="bg" style={{ padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={s.onClick}>{t(s.label)}</button>
  ));
}
