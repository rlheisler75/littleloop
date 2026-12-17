import { useRef, useEffect, useState } from 'react';
import { useT } from '../../lib/i18n';

// Draw-with-a-finger signature. Calls onChange with a compact SVG path ("M10 20L11 21…") in a
// 300 x 100 box, or '' when cleared. <SignatureView path=…/> draws it back.
export default function SignaturePad({ onChange, height = 120, label: labelProp }) {
  const t = useT();
  const label = labelProp || t('Sign here');
  const ref = useRef(null);
  const path = useRef('');
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1e293b';
  }, []);

  function point(e) {
    const r = ref.current.getBoundingClientRect();
    const pt = e.touches?.[0] || e;
    return { x: pt.clientX - r.left, y: pt.clientY - r.top, w: r.width, h: r.height };
  }
  function add(p, move) {
    const sx = Math.round(p.x / p.w * 300), sy = Math.round(p.y / p.h * 100);
    path.current += `${move ? 'M' : 'L'}${sx} ${sy}`;
  }
  function start(e) {
    e.preventDefault();
    drawing.current = true;
    const p = point(e); const ctx = ref.current.getContext('2d');
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    add(p, true);
  }
  function move(e) {
    if (!drawing.current) return;
    e.preventDefault();
    const p = point(e); const ctx = ref.current.getContext('2d');
    ctx.lineTo(p.x, p.y); ctx.stroke();
    add(p, false);
  }
  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    if (path.current.length > 30000) path.current = path.current.slice(0, 30000).replace(/[ML][^ML]*$/, '');
    setEmpty(path.current.length < 20);
    onChange?.(path.current.length >= 20 ? path.current : '');
  }
  function clear() {
    const c = ref.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    path.current = ''; setEmpty(true); onChange?.('');
  }

  return (
    <div>
      <div style={{ position: 'relative', border: '1.5px dashed var(--border)', borderRadius: 12, background: '#fff', height }}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', touchAction: 'none', display: 'block', borderRadius: 12 }}
          onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end}
          onTouchStart={start} onTouchMove={move} onTouchEnd={end}
          aria-label={label}/>
        {empty && <span style={{ position: 'absolute', left: 14, bottom: 10, fontSize: 12, color: '#94a3b8', pointerEvents: 'none' }}>✍️ {label}</span>}
      </div>
      {!empty && <button type="button" onClick={clear} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 11, cursor: 'pointer', padding: '4px 0' }}>{t('Clear and sign again')}</button>}
    </div>
  );
}

export function SignatureView({ path, height = 40 }) {
  if (!path) return null;
  return (
    <svg viewBox="0 0 300 100" style={{ height, width: height * 3, background: '#fff', borderRadius: 6, border: '1px solid var(--border)' }} aria-label="Signature">
      <path d={path} fill="none" stroke="#1e293b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

// Printable version (for reports)
export const signatureSvg = (path, h = 30) => path
  ? `<svg viewBox="0 0 300 100" style="height:${h}px;width:${h * 3}px"><path d="${String(path).replace(/[^MLml0-9 .-]/g, '')}" fill="none" stroke="#1e293b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  : '';
