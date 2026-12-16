// Parents set up the family home screen (TV/tablet): its private address, weather ZIP, whether chores
// can be ticked off on it, and night dimming. Opened from the Calendar tab.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Modal, Confirm } from '../../components/ui/Modal';
import { errText } from './chores';
import { EDGE_MARGINS } from '../../lib/weather';
import { useT, t, tc, locale, getLang } from '../../lib/i18n';

// A screen set up in Spanish opens in Spanish (the TV has no sign-in to remember the language).
export const screenUrl = token => `${window.location.origin}/?screen=${token}${getLang() === 'es' ? '&lang=es' : ''}`;
const ago = ts => {
  if (!ts) return t('Never opened yet');
  const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  return m < 10 ? t('On right now')
    : m < 60 ? t('Last seen {n} min ago', { n: m })
    : m < 1440 ? t('Last seen {n} h ago', { n: Math.round(m / 60) })
    : t('Last seen {date}', { date: new Date(ts).toLocaleDateString(locale()) });
};

export default function ScreenSetup({ familyId, onClose }) {
  useT();
  const [list, setList] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);   // { kind: 'new'|'delete', s }

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('family_screens').select('*').eq('family_id', familyId).order('created_at');
    if (error) setErr(errText(error));
    setList(data || []);
  }, [familyId]);
  useEffect(() => { load(); }, [load]);

  async function create() {
    setBusy(true); setErr(null);
    const { error } = await supabase.from('family_screens').insert({ family_id: familyId, name: list.length ? t('Screen {n}', { n: list.length + 1 }) : t('Home screen') });
    setBusy(false);
    if (error) setErr(errText(error)); else load();
  }
  async function patch(s, p) {
    setList(l => l.map(x => x.id === s.id ? { ...x, ...p } : x));
    const { error } = await supabase.from('family_screens').update(p).eq('id', s.id);
    if (error) { setErr(errText(error)); load(); }
  }
  async function act() {
    const { kind, s } = confirm; setConfirm(null);
    const { error } = kind === 'new'
      ? await supabase.from('family_screens').update({ token: crypto.randomUUID() }).eq('id', s.id)
      : await supabase.from('family_screens').delete().eq('id', s.id);
    if (error) setErr(errText(error));
    else setMsg(kind === 'new' ? t('New address made. The old one stops working: open the new one on your TV.') : t('Screen removed. Its address no longer works.'));
    load();
  }
  async function copy(s) {
    try { await navigator.clipboard.writeText(screenUrl(s.token)); setMsg(t('Address copied.')); }
    catch { setMsg(t('Select the address and copy it.')); }
  }

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 4 }}>📺 {t('Home screen')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55, marginBottom: 10 }}>
        {t("Show the clock, weather, today's chores, the calendar and dinner on a TV or tablet. It uses a private address with no sign-in, so share it only with your household. You can make a new one any time.")}
      </div>
      {err && <div className="al al-e" onClick={() => setErr(null)}>{err}</div>}
      {msg && <div className="al al-s" onClick={() => setMsg(null)}>{msg}</div>}
      {!list ? <Spinner/> : list.map(s => (
        <div key={s.id} className="card" style={{ padding: '10px 12px', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <input className="fi" aria-label={t('Screen name')} value={s.name} maxLength={60} style={{ marginBottom: 0, fontWeight: 800 }}
              onChange={e => setList(l => l.map(x => x.id === s.id ? { ...x, name: e.target.value } : x))}
              onBlur={e => e.target.value.trim() && patch(s, { name: e.target.value.trim() })}/>
            <span style={{ fontSize: 11, color: s.last_seen_at && Date.now() - new Date(s.last_seen_at) < 600e3 ? 'var(--ok-text)' : 'var(--text-faint)', whiteSpace: 'nowrap', fontWeight: 700 }}>{ago(s.last_seen_at)}</span>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
            <input className="fi" readOnly value={screenUrl(s.token)} onFocus={e => e.target.select()} aria-label={t('Screen address')} style={{ marginBottom: 0, fontSize: 12, fontFamily: 'monospace' }}/>
            <button className="bg" style={{ padding: '7px 10px', fontSize: 12 }} onClick={() => copy(s)}>{t('Copy')}</button>
            <a className="bg" style={{ padding: '7px 10px', fontSize: 12, textDecoration: 'none' }} href={screenUrl(s.token)} target="_blank" rel="noopener noreferrer">{t('Open')}</a>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', fontSize: 13 }}>
            <div><label className="fl" htmlFor={`zip-${s.id}`}>{t('Weather ZIP')}</label>
              <input id={`zip-${s.id}`} className="fi" inputMode="numeric" maxLength={5} value={s.zip || ''} placeholder="65804" style={{ width: 90, marginBottom: 0 }}
                onChange={e => setList(l => l.map(x => x.id === s.id ? { ...x, zip: e.target.value.replace(/\D/g, '') } : x))}
                onBlur={e => { const z = e.target.value; if (!z || /^\d{5}$/.test(z)) patch(s, { zip: z || null }); else setErr(t('A ZIP code is 5 digits.')); }}/></div>
            <div><label className="fl" htmlFor={`tu-${s.id}`}>{t('Temperature')}</label>
              <select id={`tu-${s.id}`} className="fi" value={s.temp_unit || 'F'} style={{ width: 80, marginBottom: 0 }} onChange={e => patch(s, { temp_unit: e.target.value })}>
                <option value="F">°F</option><option value="C">°C</option>
              </select></div>
            <div><label className="fl" htmlFor={`df-${s.id}`}>{t('Dim from')}</label>
              <input id={`df-${s.id}`} className="fi" type="time" value={String(s.dim_from || '').slice(0, 5)} style={{ width: 120, marginBottom: 0 }} onChange={e => patch(s, { dim_from: e.target.value || null })}/></div>
            <div><label className="fl" htmlFor={`dt-${s.id}`}>{t('until')}</label>
              <input id={`dt-${s.id}`} className="fi" type="time" value={String(s.dim_to || '').slice(0, 5)} style={{ width: 120, marginBottom: 0 }} onChange={e => patch(s, { dim_to: e.target.value || null })}/></div>
            <div><label className="fl" htmlFor={`em-${s.id}`}>{t('TV edge margin')}</label>
              <select id={`em-${s.id}`} className="fi" value={s.edge_margin || 0} style={{ width: 130, marginBottom: 0 }} onChange={e => patch(s, { edge_margin: Number(e.target.value) })}>
                {EDGE_MARGINS.map(([v, label]) => <option key={v} value={v}>{tc('margin', label)}</option>)}
              </select></div>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t('Edges cut off on the TV? Pick a margin, or set the TV\'s picture size to "Dot by Dot", "Just Scan" or "Fit to Screen".')}</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '10px 0 8px', cursor: 'pointer' }}>
            <input type="checkbox" checked={s.allow_checkoff} onChange={e => patch(s, { allow_checkoff: e.target.checked })} style={{ width: 18, height: 18 }}/>
            {t('Tick off chores on the screen (for touch screens; people with a PIN type it on the screen)')}
          </label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="bg" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setConfirm({ kind: 'new', s })}>{t('Make a new address')}</button>
            <button className="bg" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setConfirm({ kind: 'delete', s })}>{t('Remove')}</button>
          </div>
        </div>
      ))}
      {list && <button className="bp" onClick={create} disabled={busy}>{busy ? <Spinner/> : list.length ? t('+ Add another screen') : t('Set up a home screen')}</button>}

      <details style={{ marginTop: 14, fontSize: 13, lineHeight: 1.55 }}>
        <summary style={{ fontWeight: 800, cursor: 'pointer' }}>{t('How to put it on a TV')}</summary>
        <div style={{ marginTop: 6 }}>
          <b>{t('Fire TV Stick (easiest):')}</b> {t('from the Amazon Appstore install Fully Kiosk Browser, open it, set its Start URL to the address above, and turn on "Launch on boot". The screen opens by itself whenever the TV turns on and stays awake. (Or use the Silk browser and bookmark the address.)')}<br/>
          <b>{t('Chromecast with Google TV / Android TV:')}</b> {t('install Fully Kiosk Browser from the Play Store and set the same Start URL.')}<br/>
          <b>{t('Smart TV browser (Samsung, LG):')}</b> {t("open the address in the TV's web browser and bookmark it.")}<br/>
          <b>{t('Tablet:')}</b> {t('open the address, then "Add to Home Screen". Turn on chore ticking above so the kids can tap their boxes.')}
        </div>
      </details>
      <button className="bg full" style={{ marginTop: 12 }} onClick={onClose}>{t('Done')}</button>
      <Confirm open={!!confirm} danger={confirm?.kind === 'delete'}
        title={confirm?.kind === 'new' ? t('Make a new address?') : t('Remove {name}?', { name: confirm?.s.name })}
        message={confirm?.kind === 'new' ? t('The old address stops working right away, so any TV using it needs the new one.') : t('Its address stops working right away.')}
        onConfirm={act} onCancel={() => setConfirm(null)}/>
    </Modal>
  );
}
