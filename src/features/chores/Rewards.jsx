// Optional extras for the family chore chart: weekly stars with reward tiers, a season prize, and
// printable sticker charts. Parents switch each one on in Setup; nothing shows until they do.
import { useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import {
  weekScores, seasonStandings, prevSeason, seasonLabel, tierStatus, pctOf, today, addDays, monday, dayKey,
  assignee, makeCtx, isDaily, WEEKDAYS, WEEK_ORDER, DEFAULT_SETTINGS, ICONS, errText,
} from './chores';
import { useT, t, locale, getLang, dayShort } from '../../lib/i18n';

const H = ({ children, hint }) => (
  <div style={{ marginBottom: 8 }}>
    <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600 }}>{children}</div>
    {hint && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{hint}</div>}
  </div>
);
const fmt = d => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });

// ── Weekly stars ──────────────────────────────────────────────────────────
export function StarsPanel({ chores, people, done, settings, day, meId }) {
  const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const scores = useMemo(() => weekScores(chores, people, day, done), [chores, people, day, done]);
  if (!s.stars_on) return null;
  const rows = people.filter(p => p.active && scores.get(p.id)?.possible > 0);
  if (!rows.length) return null;
  return (
    <div style={{ marginBottom: 18 }}>
      <H hint={t('Week of {date}. Starts fresh every Monday.', { date: fmt(monday(day)) })}>⭐ {t('Stars this week')}</H>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map(p => {
          const r = scores.get(p.id); const pct = pctOf(r); const ts = tierStatus(pct, s.tiers);
          const need = ts.next ? Math.max(1, Math.ceil(r.possible * ts.next.pct / 100) - r.earned) : 0;
          return (
            <div key={p.id} className="card" style={{ padding: '10px 12px', border: meId === p.id ? `2px solid ${p.color}` : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, fontWeight: 700 }}>
                <span>{p.name}</span>
                <span style={{ color: '#B07800', fontVariantNumeric: 'tabular-nums' }}>★ {t('{a} of {b}', { a: r.earned, b: r.possible })}</span>
              </div>
              <div role="progressbar" aria-label={t("{name}'s stars", { name: p.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}
                style={{ position: 'relative', height: 12, borderRadius: 6, background: 'var(--border)', margin: '6px 0', overflow: 'hidden' }}>
                <div style={{ width: `${pct * 100}%`, height: '100%', background: p.color, borderRadius: 6, transition: 'width .3s' }}/>
                {(s.tiers || []).map((x, i) => <span key={i} aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: `${Math.min(100, Number(x.pct) || 0)}%`, width: 2, background: 'var(--card-bg)' }}/>)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.5 }}>
                {ts.reached.length > 0 && <div>🎉 {t('Earned:')} <strong>{ts.reached.map(x => t(x.reward)).join(' · ')}</strong></div>}
                {ts.next ? <div>{t('{n} more ★ for', { n: need })} <strong>{t(ts.next.reward)}</strong> ({ts.next.pct}%)</div>
                  : ts.reached.length > 0 ? <div>{t('Every reward earned this week!')}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Season prize ──────────────────────────────────────────────────────────
export function SeasonPrize({ chores, people, done, settings }) {
  const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const now = today();
  const cur = useMemo(() => s.stars_on && s.season_prize_on ? seasonStandings(chores, people, now, done) : null, [chores, people, done, s.stars_on, s.season_prize_on]);   // eslint-disable-line react-hooks/exhaustive-deps
  const last = useMemo(() => {
    if (!cur || (now - cur.range.start) / 864e5 > 21) return null;   // announce last season's winner for 3 weeks
    return seasonStandings(chores, people, prevSeason(now).start, done);
  }, [cur, chores, people, done]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!cur) return null;
  const left = people.filter(p => p.active && p.in_prize === false);
  const prizeName = t(s.season_prize);
  return (
    <div style={{ marginBottom: 18 }}>
      <H hint={t('{season} round: {from} – {to} · {days} to go. Best share of their own stars wins.', {
        season: seasonLabel(cur.range.id), from: fmt(cur.range.start), to: fmt(cur.range.end),
        days: cur.daysLeft === 1 ? t('1 day') : t('{n} days', { n: cur.daysLeft }) })}>
        🏆 {t('{season} prize: {prize}', { season: seasonLabel(cur.range.id), prize: prizeName })}
      </H>
      {last?.leaders.length > 0 && (
        <div className="al al-s" style={{ marginBottom: 8 }}>
          {t('{season} winner:', { season: seasonLabel(last.range.id) })} <strong>{last.leaders.map(p => p.name).join(' & ')}</strong>. {t('Time to {prize}!', { prize: getLang() === 'es' ? prizeName : prizeName.charAt(0).toLowerCase() + prizeName.slice(1) })}
        </div>
      )}
      <div className="card" style={{ padding: '8px 12px' }}>
        {cur.rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-faint)', padding: '4px 0' }}>{t('Nobody in the race has starred chores yet.')}</div>}
        {cur.rows.map((r, i) => {
          const lead = cur.leaders.includes(r.person);
          return (
            <div key={r.person.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: i ? '1px solid var(--border)' : 'none', fontSize: 13 }}>
              <span style={{ width: 22, textAlign: 'center' }}>{lead ? '👑' : i + 1}</span>
              <span style={{ flex: 1, fontWeight: lead ? 800 : 600 }}>{r.person.name}</span>
              <span style={{ color: 'var(--text-faint)', fontVariantNumeric: 'tabular-nums' }}>★ {r.earned}/{r.possible}</span>
              <span style={{ fontWeight: 800, minWidth: 40, textAlign: 'right', color: lead ? r.person.color : 'var(--text)' }}>{Math.round(r.pct * 100)}%</span>
            </div>
          );
        })}
      </div>
      {left.length > 0 && <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 6 }}>{t('Not in the race: {names}.', { names: left.map(p => p.name).join(', ') })}</div>}
    </div>
  );
}

// ── Setup: stars, prizes and sticker charts ───────────────────────────────
const Toggle = ({ on, onChange, children, hint }) => (
  <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', padding: '6px 0' }}>
    <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, flexShrink: 0 }}/>
    <span><span style={{ fontWeight: 700, fontSize: 14 }}>{children}</span>{hint && <span style={{ display: 'block', fontSize: 12, color: 'var(--text-faint)' }}>{hint}</span>}</span>
  </label>
);
const PersonChip = ({ p, on, onClick }) => (
  <button type="button" className="chip" aria-pressed={on} onClick={onClick}
    style={{ cursor: 'pointer', fontWeight: 700, minHeight: 34, background: on ? p.color : undefined, color: on ? '#fff' : undefined, borderColor: on ? p.color : undefined }}>
    {on ? '✓ ' : ''}{p.name}
  </button>
);

export function RewardsSetup({ familyId, familyName, data, reload, onError }) {
  useT();
  const s = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
  const [tiers, setTiers] = useState(() => s.tiers.map(x => ({ ...x })));
  const [prize, setPrize] = useState(s.season_prize);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const people = data.people.filter(p => p.active);

  async function save(patch) {
    setBusy(true); setSaved(false);
    const row = { family_id: familyId, stars_on: s.stars_on, tiers: s.tiers, season_prize_on: s.season_prize_on, season_prize: s.season_prize, stickers_on: s.stickers_on, ...patch, updated_at: new Date().toISOString() };
    const { error } = await supabase.from('family_chore_settings').upsert(row, { onConflict: 'family_id' });
    setBusy(false);
    if (error) onError(errText(error)); else { setSaved(true); reload(); }
  }
  async function person(p, patch) {
    const { error } = await supabase.from('family_chore_people').update(patch).eq('id', p.id);
    if (error) onError(errText(error)); reload();
  }
  const cleanTiers = () => tiers.map(x => ({ pct: Math.max(1, Math.min(100, Math.round(Number(x.pct) || 0))), reward: String(x.reward || '').trim().slice(0, 80) })).filter(x => x.reward).sort((a, b) => a.pct - b.pct);
  const tiersDirty = JSON.stringify(cleanTiers()) !== JSON.stringify(s.tiers) || prize.trim() !== s.season_prize;

  return (
    <div style={{ marginBottom: 18 }}>
      <H hint={t('Optional. Turn on what your family wants; the rest stays hidden.')}>{t('Stars, prizes & sticker charts')}</H>
      <div className="card" style={{ padding: '10px 14px' }}>
        <Toggle on={s.stars_on} onChange={v => save({ stars_on: v })} hint={t('Each chore earns the stars set on it. Everyone gets a weekly bar that starts fresh on Monday.')}>{t('Weekly stars and rewards')}</Toggle>
        {s.stars_on && <div style={{ padding: '4px 0 8px 30px' }}>
          <div className="fl" style={{ marginBottom: 4 }}>{t('Rewards')}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 6 }}>{t("Unlocked at a share of each person's own possible stars, so someone with fewer chores isn't behind.")}</div>
          {tiers.map((tier, i) => (
            <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
              <input className="fi" type="number" min={1} max={100} aria-label={t('Percent')} value={tier.pct} onChange={e => setTiers(tiers.map((x, j) => j === i ? { ...x, pct: e.target.value } : x))} style={{ width: 70, marginBottom: 0, padding: '7px 8px' }}/>
              <span style={{ fontSize: 13 }}>%</span>
              <input className="fi" aria-label={t('Reward')} value={tier.reward} maxLength={80} placeholder={t('Reward')} onChange={e => setTiers(tiers.map((x, j) => j === i ? { ...x, reward: e.target.value } : x))} style={{ flex: 1, marginBottom: 0, padding: '7px 10px' }}/>
              <button type="button" className="bg" aria-label={t('Remove reward')} style={{ padding: '5px 10px' }} onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          {tiers.length < 6 && <button type="button" className="bg" style={{ fontSize: 12, padding: '5px 10px' }} onClick={() => setTiers([...tiers, { pct: 100, reward: '' }])}>{t('+ Add a reward')}</button>}

          <div style={{ marginTop: 10 }}>
            <Toggle on={s.season_prize_on} onChange={v => save({ season_prize_on: v })} hint={t('Every 3 months (Dec–Feb, Mar–May, Jun–Aug, Sep–Nov), whoever finishes the biggest share of their own stars wins.')}>{t('Season prize')}</Toggle>
          </div>
          {s.season_prize_on && <div style={{ paddingLeft: 30 }}>
            <label className="fl" htmlFor="season-prize">{t('The prize')}</label>
            <input id="season-prize" className="fi" value={prize} maxLength={120} onChange={e => setPrize(e.target.value)} placeholder={t('Pick the family outing')}/>
            <div className="fl" style={{ marginBottom: 4 }}>{t('In the race')}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {people.map(p => <PersonChip key={p.id} p={p} on={p.in_prize !== false} onClick={() => person(p, { in_prize: p.in_prize === false })}/>)}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 4 }}>{t("Leave out little ones you'd pick for anyway.")}</div>
          </div>}
          {tiersDirty && <button className="bp" style={{ marginTop: 10 }} disabled={busy} onClick={() => save({ tiers: cleanTiers(), season_prize: prize.trim().slice(0, 120) || DEFAULT_SETTINGS.season_prize })}>{busy ? <Spinner/> : t('Save rewards')}</button>}
          {saved && !tiersDirty && <span style={{ fontSize: 12, color: 'var(--text-faint)', marginLeft: 4 }}>{t('Saved.')}</span>}
        </div>}

        <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 4 }}>
          <Toggle on={s.stickers_on} onChange={v => save({ stickers_on: v })} hint={t("A printable weekly chart with pictures, for kids who can't read yet. Pick a picture for each chore in the chore editor.")}>{t('Printable sticker charts')}</Toggle>
          {s.stickers_on && <div style={{ padding: '4px 0 6px 30px' }}>
            <div className="fl" style={{ marginBottom: 4 }}>{t('Who gets one')}</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {people.map(p => <PersonChip key={p.id} p={p} on={!!p.sticker_chart} onClick={() => person(p, { sticker_chart: !p.sticker_chart })}/>)}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {people.filter(p => p.sticker_chart).map(p => (
                <span key={p.id} style={{ display: 'inline-flex', gap: 4 }}>
                  <button className="bg" style={{ fontSize: 12, padding: '6px 10px' }} onClick={() => printStickerChart({ person: p, data, familyName, week: today() })}>🖨️ {t("Print {name}'s chart", { name: p.name })}</button>
                  <button className="bg" style={{ fontSize: 12, padding: '6px 10px' }} onClick={() => printStickerChart({ person: p, data, familyName, week: addDays(today(), 7) })}>{t('Next week')}</button>
                </span>
              ))}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}

// ── Printable sticker chart ───────────────────────────────────────────────
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// One landscape page: a row per chore the person has that week, a big sticker box for each day
// they do it (split morning/night for twice-a-day chores), and one wide box for weekly chores.
export function stickerChartHtml({ person, data, familyName, week }) {
  const mon = monday(week);
  const days = WEEK_ORDER.map((_, i) => addDays(mon, i));
  const ctx = makeCtx(data.chores, data.people);
  const chores = data.chores.filter(c => c.active);
  const rows = [];
  for (const c of chores) {
    if (isDaily(c)) {
      const on = days.map(d => assignee(c, d, ctx) === person.id);
      if (on.some(Boolean)) rows.push({ c, on });
    } else if (assignee(c, mon, ctx) === person.id) rows.push({ c, weekly: true });
  }
  const cell = (r, i) => {
    if (r.weekly) return i === 0 ? `<td class="box wide" colspan="7"><span class="hint">${esc(t('Any day this week'))}</span></td>` : '';
    if (!r.on[i]) return '<td class="off"></td>';
    if (r.c.twice_daily) return `<td class="box two"><div class="half"><span>${esc(t('AM'))}</span></div><div class="half"><span>${esc(t('PM'))}</span></div></td>`;
    return '<td class="box"><span class="star">☆</span></td>';
  };
  const body = rows.length ? rows.map(r => `<tr><th class="job"><span class="ic">${esc(r.c.icon || '⭐')}</span><span class="t">${esc(r.c.title)}</span></th>${days.map((_, i) => cell(r, i)).join('')}</tr>`).join('')
    : `<tr><td colspan="8" class="none">${esc(t('No chores for this week yet.'))}</td></tr>`;
  return `<!DOCTYPE html><html lang="${locale()}"><head><meta charset="utf-8"><title>${esc(t("{name}'s Sticker Chart", { name: person.name }))}</title>
<style>
@page{size:letter landscape;margin:.35in}
*{box-sizing:border-box}body{margin:0;font-family:'Fredoka','Nunito',system-ui,sans-serif;color:#2B2A33}
.sheet{border:6px solid ${esc(person.color)};border-radius:22px;padding:18px 20px;min-height:7.6in;display:flex;flex-direction:column}
h1{margin:0;font-size:38px;color:${esc(person.color)}}.sub{display:flex;justify-content:space-between;font-size:16px;margin:4px 0 12px}
table{width:100%;border-collapse:separate;border-spacing:6px;flex:1;table-layout:fixed}
thead th{font-size:18px;padding:4px 0;color:#555}thead th:first-child{width:21%}
th.job{text-align:left;width:22%;font-size:17px;vertical-align:middle}.ic{font-size:40px;display:block;line-height:1.1}.t{display:block}
td{height:.95in;border-radius:14px}td.off{background:#F1EFEA}
td.box{border:3px dashed ${esc(person.color)};text-align:center;vertical-align:middle;position:relative}
.star{font-size:40px;color:${esc(person.color)}55}
td.two{padding:0}.two .half{height:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#999}
.two .half+.half{border-top:2px dashed ${esc(person.color)}88}
td.wide .hint{font-size:15px;color:#999}
.foot{display:flex;justify-content:space-between;align-items:flex-end;font-size:16px;margin-top:10px}
.line{display:inline-block;border-bottom:2px solid #999;min-width:3.2in;height:22px}
.none{text-align:center;color:#999;font-size:18px}
@media screen{body{background:#eee;padding:20px}.sheet{background:#fff;max-width:10.3in;margin:0 auto}}
</style></head><body><div class="sheet">
<h1>${esc(t("{name}'s Sticker Chart", { name: person.name }))}</h1>
<div class="sub"><span>${esc(t('Week of {date}', { date: mon.toLocaleDateString(locale(), { month: 'long', day: 'numeric', year: 'numeric' }) }))}</span><span>${esc(familyName || '')}</span></div>
<table><thead><tr><th></th>${days.map(d => `<th>${esc(dayShort(d.getDay()))}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
<div class="foot"><span>${esc(t('When I fill my chart, I get:'))} <span class="line"></span></span><span style="color:#999;font-size:13px">littleloop · ${esc(dayKey(today()))}</span></div>
</div><script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`;
}

export function printStickerChart(args) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.open(); w.document.write(stickerChartHtml(args)); w.document.close();
}

// Picture picker for the chore editor.
export function IconPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      <button type="button" className="chip" aria-pressed={!value} onClick={() => onChange(null)} style={{ cursor: 'pointer', minHeight: 34, fontSize: 12, fontWeight: 700, background: !value ? 'var(--accent)' : undefined, color: !value ? '#fff' : undefined }}>{t('None')}</button>
      {ICONS.map(ic => (
        <button key={ic} type="button" aria-label={`${t('Picture')} ${ic}`} aria-pressed={value === ic} onClick={() => onChange(ic)}
          style={{ width: 38, height: 38, fontSize: 22, borderRadius: 10, cursor: 'pointer', border: value === ic ? '3px solid var(--accent)' : '1px solid var(--border)', background: 'var(--card-bg)', padding: 0 }}>{ic}</button>
      ))}
    </div>
  );
}
