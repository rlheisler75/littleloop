// Center tab (director/office): the lobby TV's private address and what it shows.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import { Confirm } from '../../components/ui/Modal';
import { errText } from './api';
import { EDGE_MARGINS } from '../../lib/weather';
import { useT, t as tt, dateLocale } from '../../lib/i18n';

const lobbyUrl = tok => `${window.location.origin}/?lobby=${tok}`;
const seen = ts => {
  if (!ts) return tt('Never opened yet');
  const m = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  return m < 10 ? tt('On right now') : m < 60 ? tt('Last seen {n} min ago', { n: m }) : m < 1440 ? tt('Last seen {n} h ago', { n: Math.round(m / 60) }) : tt('Last seen {date}', { date: new Date(ts).toLocaleDateString(dateLocale()) });
};

export default function LobbySetup({ facilityId }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [confirm, setConfirm] = useState(null);
  const t = useT();

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('facility_lobby_screens').select('*').eq('facility_id', facilityId).order('created_at');
    if (error) setErr(errText(error));
    setList(data || []);
  }, [facilityId]);
  useEffect(() => { load(); }, [load]);

  const local = (s, p) => setList(l => l.map(x => x.id === s.id ? { ...x, ...p } : x));
  async function patch(s, p) {
    local(s, p);
    const { error } = await supabase.from('facility_lobby_screens').update(p).eq('id', s.id);
    if (error) { setErr(errText(error)); load(); }
  }
  async function create() {
    const { error } = await supabase.from('facility_lobby_screens').insert({ facility_id: facilityId, name: list.length ? `Lobby ${list.length + 1}` : 'Lobby' });
    if (error) setErr(errText(error)); else load();
  }
  async function act() {
    const { kind, s } = confirm; setConfirm(null);
    const { error } = kind === 'new'
      ? await supabase.from('facility_lobby_screens').update({ token: crypto.randomUUID() }).eq('id', s.id)
      : await supabase.from('facility_lobby_screens').delete().eq('id', s.id);
    if (error) setErr(errText(error));
    else setMsg(kind === 'new' ? t('New address made. The old one stopped working: open the new one on the TV.') : t('Screen removed.'));
    load();
  }
  async function copy(s) {
    try { await navigator.clipboard.writeText(lobbyUrl(s.token)); setMsg(t('Address copied.')); } catch { setMsg(t('Select the address and copy it.')); }
  }

  return (
    <div className="card" style={{ padding: '18px 18px 12px', marginTop: 16 }}>
      <SectionLabel>📺 {t('Lobby screen')}</SectionLabel>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10, lineHeight: 1.5 }}>
        {t("A TV for your entrance: clock, weather, today's menu (once the kitchen shares the week), announcements for the whole daycare, and a welcome line. It never shows children's names or photos. It uses a private address with no sign-in.")}
      </div>
      {err && <div className="al al-e" onClick={() => setErr('')}>{err}</div>}
      {msg && <div className="al al-s" onClick={() => setMsg('')}>{msg}</div>}
      {!list ? <Spinner/> : list.map(s => (
        <div key={s.id} style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
            <input className="fi" aria-label={t('Screen name')} maxLength={60} value={s.name} style={{ marginBottom: 0, fontWeight: 800 }}
              onChange={e => local(s, { name: e.target.value })} onBlur={e => e.target.value.trim() && patch(s, { name: e.target.value.trim() })}/>
            <span style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', color: s.last_seen_at && Date.now() - new Date(s.last_seen_at) < 600e3 ? 'var(--ok-text)' : 'var(--text-faint)' }}>{seen(s.last_seen_at)}</span>
          </div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input className="fi" readOnly aria-label={t('Lobby address')} value={lobbyUrl(s.token)} onFocus={e => e.target.select()} style={{ marginBottom: 0, fontSize: 12, fontFamily: 'monospace' }}/>
            <button className="bg" style={{ padding: '7px 10px', fontSize: 12 }} onClick={() => copy(s)}>{t('Copy')}</button>
            <a className="bg" style={{ padding: '7px 10px', fontSize: 12, textDecoration: 'none' }} href={lobbyUrl(s.token)} target="_blank" rel="noopener noreferrer">{t('Open')}</a>
          </div>
          <label className="fl" htmlFor={`lw-${s.id}`}>{t('Welcome line (bottom of the screen)')}</label>
          <input id={`lw-${s.id}`} className="fi" maxLength={200} value={s.welcome || ''} placeholder={t('Welcome to our school! Please sign in at the front desk.')}
            onChange={e => local(s, { welcome: e.target.value })} onBlur={e => patch(s, { welcome: e.target.value.trim() || null })}/>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div><label className="fl" htmlFor={`lz-${s.id}`}>{t('Weather ZIP')}</label>
              <input id={`lz-${s.id}`} className="fi" inputMode="numeric" maxLength={5} value={s.zip || ''} placeholder={t("daycare's")} style={{ width: 100 }}
                onChange={e => local(s, { zip: e.target.value.replace(/\D/g, '') })}
                onBlur={e => { const z = e.target.value; if (!z || /^\d{5}$/.test(z)) patch(s, { zip: z || null }); else setErr(t('A ZIP code is 5 digits.')); }}/></div>
            <div><label className="fl" htmlFor={`lu-${s.id}`}>{t('Temperature')}</label>
              <select id={`lu-${s.id}`} className="fi" value={s.temp_unit || 'F'} style={{ width: 90 }} onChange={e => patch(s, { temp_unit: e.target.value })}>
                <option value="F">°F</option><option value="C">°C</option>
              </select></div>
            <div><label className="fl" htmlFor={`ld-${s.id}`}>{t('Dim from')}</label>
              <input id={`ld-${s.id}`} className="fi" type="time" value={String(s.dim_from || '').slice(0, 5)} style={{ width: 120 }} onChange={e => patch(s, { dim_from: e.target.value || null })}/></div>
            <div><label className="fl" htmlFor={`lu-${s.id}`}>{t('until')}</label>
              <input id={`lu-${s.id}`} className="fi" type="time" value={String(s.dim_to || '').slice(0, 5)} style={{ width: 120 }} onChange={e => patch(s, { dim_to: e.target.value || null })}/></div>
            <div><label className="fl" htmlFor={`lm-${s.id}`} title={t('For TVs that cut off the edges of the picture')}>{t('TV edge margin')}</label>
              <select id={`lm-${s.id}`} className="fi" value={s.edge_margin || 0} style={{ width: 130 }} onChange={e => patch(s, { edge_margin: Number(e.target.value) })}>
                {EDGE_MARGINS.map(([v, lbl]) => <option key={v} value={v}>{t(lbl)}</option>)}
              </select></div>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, margin: '2px 0 10px' }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={s.show_menu} onChange={e => patch(s, { show_menu: e.target.checked })}/>{t("Today's menu")}</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={s.show_announcements} onChange={e => patch(s, { show_announcements: e.target.checked })}/>{t('Announcements from the last')}
              <input type="number" min="1" max="60" aria-label={t('Days of announcements')} value={s.announcement_days} className="fi" style={{ width: 60, marginBottom: 0, padding: '3px 6px' }}
                onChange={e => local(s, { announcement_days: e.target.value })} onBlur={e => patch(s, { announcement_days: Math.min(60, Math.max(1, Number(e.target.value) || 14)) })}/> {t('days')}</label>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="bg" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setConfirm({ kind: 'new', s })}>{t('Make a new address')}</button>
            <button className="bg" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setConfirm({ kind: 'delete', s })}>{t('Remove')}</button>
          </div>
        </div>
      ))}
      {list && <button className="bp" style={{ marginTop: 8 }} onClick={create}>{list.length ? t('+ Another lobby screen') : t('Set up a lobby screen')}</button>}
      <details style={{ marginTop: 12, fontSize: 13, lineHeight: 1.55 }}>
        <summary style={{ fontWeight: 800, cursor: 'pointer' }}>{t('How to put it on a TV')}</summary>
        <div style={{ marginTop: 6 }}>
          <b>Fire TV Stick:</b> {t('install Fully Kiosk Browser from the Amazon Appstore, set its Start URL to the address above and turn on "Launch on boot".')}<br/>
          <b>Chromecast with Google TV / Android TV:</b> {t('Fully Kiosk Browser from the Play Store, same steps.')}<br/>
          <b>{t('Smart TV browser:')}</b> {t('open the address and bookmark it.')}
        </div>
      </details>
      <Confirm open={!!confirm} danger={confirm?.kind === 'delete'}
        title={confirm?.kind === 'new' ? t('Make a new address?') : t('Remove {name}?', { name: confirm?.s.name })}
        message={confirm?.kind === 'new' ? t('The old address stops working right away, so the TV needs the new one.') : t('Its address stops working right away.')}
        onConfirm={act} onCancel={() => setConfirm(null)}/>
    </div>
  );
}
