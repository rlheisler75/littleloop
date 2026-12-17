// Admin → Overview: daycare growth. Demo requests → trials → set up → in use → paying, monthly
// revenue (from the prices in src/lib/plan.js), progress toward the March 2027 goals, and trials
// ending soon so they can be followed up. Data: admin_daycare_growth (complimentary daycares excluded).
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { DAYCARE_TIERS, SITTER_TIERS } from '../../lib/plan';
import { DEMO_STATUSES } from './AdminDemos';

const RANGES = [[null, 'All time'], [30, '30 days'], [7, '7 days']];

// Marketing plan checkpoints (Google Doc "Littleloop marketing plan", dates are due-by).
const GOALS = [
  { key: 'trials_started_total', label: 'Daycare trials started', target: 10, due: '2027-01-31' },
  { key: 'paying',               label: 'First paying daycare',   target: 1,  due: '2027-03-02' },
  { key: 'paying',               label: '3–5 paying daycares',    target: 3,  stretch: 5, due: '2027-03-15' },
];

const STEPS = [
  ['started',          'Started a free trial'],
  ['set_up',           'Added a classroom'],
  ['families',         'Enrolled a family'],
  ['checked_in',       'Did a check-in'],
  ['active_this_week', 'Used it this week'],
  ['paying',           'Paying'],
];

const box = { background: 'rgba(255,255,255,.03)', border: '1px solid rgba(255,255,255,.07)', borderRadius: 14, padding: 16, marginBottom: 20 };
const label = { fontSize: 11, fontWeight: 700, letterSpacing: '1px', textTransform: 'uppercase', color: 'rgba(255,255,255,.4)' };
const GREEN = '#2FC79B', BLUE = '#4CB5F5', AMBER = '#F5924A';

const yearly = i => /^year/i.test(i || '');
function monthly(rows, tiers) {
  return (rows || []).reduce((sum, r) => {
    const t = tiers.find(x => x.id === r.tier);
    if (!t) return sum;
    return sum + r.n * (yearly(r.interval) ? t.yearly / 12 : t.monthly);
  }, 0);
}
const money = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const daysUntil = d => { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((new Date(d + 'T00:00:00') - t) / 86400000); };
// A bare 'YYYY-MM-DD' parses as UTC midnight (the day before, in Missouri), so read it as local noon.
const short = d => new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T12:00:00' : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function DaycareGrowth({ isMobile }) {
  const [days, setDays] = useState(null);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    setData(null); setErr(null);
    supabase.rpc('admin_daycare_growth', { p_days: days }).then(({ data, error }) => error ? setErr(error.message) : setData(data));
  }, [days]);

  const now = data?.now || {};
  const unpriced = [...(data?.plans?.daycares || []), ...(data?.plans?.sitters || [])].filter(r => !r.tier).reduce((s, r) => s + r.n, 0);
  const mrrDaycares = monthly(data?.plans?.daycares, DAYCARE_TIERS);
  const mrrSitters = monthly(data?.plans?.sitters, SITTER_TIERS);
  const top = data?.daycares?.started || 0;
  const weekly = data?.weekly || [];
  const maxWk = Math.max(1, ...weekly.map(w => w.daycares + w.demos));

  return (
    <div style={box}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 8, flexWrap: 'wrap' }}>
        <div style={label}>Daycare growth</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {RANGES.map(([d, l]) => (
            <button key={l} onClick={() => setDays(d)} style={{ fontSize: 11, padding: '4px 10px', borderRadius: 20, cursor: 'pointer', border: '1px solid rgba(255,255,255,.12)', background: days === d ? 'rgba(47,199,155,.18)' : 'transparent', color: days === d ? GREEN : 'rgba(255,255,255,.5)' }}>{l}</button>
          ))}
        </div>
      </div>
      {err && <div style={{ fontSize: 12, color: AMBER }}>{err}</div>}
      {!data && !err && <div style={{ fontSize: 12, color: 'rgba(255,255,255,.3)' }}>Loading…</div>}
      {data && (
        <>
          {/* Goals */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
            {GOALS.map(g => {
              const v = now[g.key] || 0;
              const done = v >= g.target;
              const left = daysUntil(g.due);
              const pct = Math.min(100, Math.round((v / g.target) * 100));
              const c = done ? GREEN : left < 0 ? AMBER : BLUE;
              return (
                <div key={g.label} style={{ background: 'rgba(255,255,255,.04)', borderRadius: 12, padding: '12px 14px', border: `1px solid ${done ? 'rgba(47,199,155,.35)' : 'rgba(255,255,255,.07)'}` }}>
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,.6)' }}>{g.label}</div>
                  <div style={{ fontSize: 24, fontWeight: 800, color: c, margin: '2px 0' }}>
                    {v}<span style={{ fontSize: 13, fontWeight: 500, color: 'rgba(255,255,255,.35)' }}> / {g.target}{g.stretch ? `–${g.stretch}` : ''}</span>
                  </div>
                  <div style={{ height: 5, borderRadius: 3, background: 'rgba(255,255,255,.08)', overflow: 'hidden', marginBottom: 6 }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: c }}/>
                  </div>
                  <div style={{ fontSize: 11, color: done ? GREEN : left < 0 ? AMBER : 'rgba(255,255,255,.4)' }}>
                    {done ? '✓ Reached' : left < 0 ? `Missed · was due ${short(g.due)}` : `Due ${short(g.due)} · ${left} day${left === 1 ? '' : 's'} left`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Revenue + right now */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5, 1fr)', gap: 8, marginBottom: 18 }}>
            {[
              ['Monthly revenue', money(mrrDaycares + mrrSitters), `${money(mrrDaycares)} daycares · ${money(mrrSitters)} sitters`, GREEN],
              ['Paying daycares', now.paying || 0, now.past_due ? `${now.past_due} past due` : 'none past due', now.past_due ? AMBER : GREEN],
              ['In a free trial', now.trialing || 0, `${now.trials_started_total || 0} started all time`, BLUE],
              ['Paying sitters', now.sitters_paying || 0, 'Pro plans', '#7BAAEE'],
              ['Complimentary', now.complimentary || 0, 'demo + free, not counted', 'rgba(255,255,255,.5)'],
            ].map(([l, v, sub, c]) => (
              <div key={l} style={{ background: 'rgba(255,255,255,.04)', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: c }}>{v}</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,.55)' }}>{l}</div>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,.3)', marginTop: 2 }}>{sub}</div>
              </div>
            ))}
          </div>
          {unpriced > 0 && <div style={{ fontSize: 11, color: AMBER, marginTop: -10, marginBottom: 14 }}>{unpriced} paying account{unpriced === 1 ? ' has' : 's have'} no plan tier saved, so {unpriced === 1 ? "it isn't" : "they aren't"} in monthly revenue.</div>}

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 20 }}>
            {/* Funnel */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Demo requests: {data.demos.requested}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
                {DEMO_STATUSES.map(s => (
                  <span key={s.id} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, border: `1px solid ${s.color}`, color: s.color }}>
                    {s.label} {data.demos.by_status?.[s.id] || 0}
                  </span>
                ))}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Daycares</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {STEPS.map(([k, name], i) => {
                  const v = data.daycares[k] || 0;
                  const pct = top ? Math.round((v / top) * 100) : 0;
                  return (
                    <div key={k}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                        <span style={{ color: 'rgba(255,255,255,.75)' }}>{name}</span>
                        <span style={{ fontWeight: 700, color: GREEN }}>{v}{i > 0 && <span style={{ fontWeight: 400, color: 'rgba(255,255,255,.35)' }}> · {pct}%</span>}</span>
                      </div>
                      <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.07)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${i === 0 ? (top ? 100 : 0) : pct}%`, background: GREEN, borderRadius: 3, transition: 'width .4s' }}/>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              {/* Trials ending soon */}
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Trials ending in the next 10 days</div>
              {data.trials_ending.length === 0
                ? <div style={{ fontSize: 12, color: 'rgba(255,255,255,.3)', marginBottom: 16 }}>None right now.</div>
                : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                    {data.trials_ending.map(t => (
                      <div key={t.name + t.ends} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,.04)' }}>
                        <span style={{ fontWeight: 600 }}>{t.name}</span>
                        <span style={{ color: t.active ? GREEN : AMBER, flexShrink: 0 }}>{short(t.ends)} · {t.active ? 'using it' : 'quiet this week'}</span>
                      </div>
                    ))}
                  </div>
                )}

              {/* Weekly */}
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Per week: <span style={{ color: GREEN }}>trials</span> and <span style={{ color: '#B08CF5' }}>demo requests</span></div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 70 }}>
                {weekly.map(w => (
                  <div key={w.week} title={`Week of ${w.week}: ${w.daycares} trials, ${w.demos} demo requests`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
                    <div style={{ height: `${(w.demos / maxWk) * 100}%`, background: '#B08CF5', borderRadius: '3px 3px 0 0', minHeight: w.demos ? 3 : 0 }}/>
                    <div style={{ height: `${(w.daycares / maxWk) * 100}%`, background: GREEN, minHeight: w.daycares ? 3 : 0, borderRadius: w.demos ? 0 : '3px 3px 0 0' }}/>
                    <div style={{ height: 2, background: 'rgba(255,255,255,.1)' }}/>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'rgba(255,255,255,.3)', marginTop: 4 }}>
                <span>{weekly[0]?.week?.slice(5)}</span><span>this week</span>
              </div>
            </div>
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,.3)', marginTop: 12 }}>
            The time range filters the funnel and demo counts by start date; goals and revenue are always all-time. "Used it this week" means a check-in or care log in the last 7 days. Complimentary daycares (like the Sunshine demo) are left out.
          </div>
        </>
      )}
    </div>
  );
}
