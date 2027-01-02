// littleloop.xyz/daycares: the page for daycare directors (ads and outreach point here).
// Two ways in: start the free trial, or book a demo (the demo-request Edge Function saves it,
// emails littleloop@loopwaresolutions.com and shows it in the admin console).
import { useState, useEffect } from 'react';
import { track } from '@vercel/analytics';
import { supabase } from './lib/supabase';
import { DAYCARE_TIERS, DAYCARE_TRIAL_DAYS } from './lib/plan';
import LoopMark from './components/ui/LoopMark';
import LangToggle from './components/ui/LangToggle';
import { useT, getLang, tc } from './lib/i18n';
import { LANDING_CSS } from './styles/landing';
import { Wave } from './LandingPage';

const CSS = `
  .dc-hero { min-height: auto; padding-bottom: 70px; }
  .dc-proof { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 40px; }
  .dc-proof div { background: #fff; border-radius: 20px; padding: 18px; box-shadow: 0 6px 20px rgba(43,45,107,.07); }
  .dc-proof b { display: block; font-family: 'Fredoka', sans-serif; font-size: 18px; color: var(--bark); margin-bottom: 4px; }
  .dc-proof span { font-size: 14px; color: var(--muted); line-height: 1.5; }
  .dc-mo { background: var(--bark); }
  .dc-mo .ll-section-label { background: rgba(255,194,60,.18); color: var(--gold); }
  .dc-mo .ll-section-title { color: #fff; } .dc-mo .ll-section-title em { color: var(--gold); }
  .dc-mo .ll-section-desc { color: rgba(255,255,255,.72); }
  .dc-mo .ll-feature { background: rgba(255,255,255,.06); box-shadow: none; border: 1px solid rgba(255,255,255,.1); }
  .dc-mo .ll-feature-title { color: #fff; } .dc-mo .ll-feature-desc { color: rgba(255,255,255,.7); }
  .dc-note { font-size: 13px; color: rgba(255,255,255,.55); margin-top: 22px; max-width: 760px; line-height: 1.6; }
  .dc-demo { background: var(--lilac); }
  .dc-demo-grid { display: grid; grid-template-columns: 1fr 1.1fr; gap: 48px; align-items: start; margin-top: 10px; }
  .dc-form { background: #fff; border-radius: 26px; padding: 26px; box-shadow: 0 10px 30px rgba(139,108,246,.12); }
  .dc-form label { display: block; font-size: 13px; font-weight: 800; color: var(--bark); margin: 0 0 6px; }
  .dc-form input, .dc-form select, .dc-form textarea { width: 100%; font: 500 15px Nunito, sans-serif; color: var(--text); padding: 11px 13px;
    border-radius: 12px; border: 2px solid #ECE8F8; background: #FCFBFF; margin-bottom: 14px; outline: none; }
  .dc-form input:focus, .dc-form select:focus, .dc-form textarea:focus { border-color: var(--grape); }
  .dc-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .dc-err { background: #FFE4DE; color: #B23A28; border-radius: 12px; padding: 10px 13px; font-size: 14px; margin-bottom: 14px; }
  .dc-ok { text-align: center; padding: 20px 6px; }
  .dc-ok h3 { font-size: 26px; color: var(--bark); margin: 10px 0 8px; }
  .dc-ok p { color: var(--muted); line-height: 1.6; }
  .dc-steps li { margin: 0 0 14px 20px; color: var(--muted); line-height: 1.6; font-size: 15.5px; }
  .dc-steps b { color: var(--bark); }
  .dc-faq { background: var(--cream); }
  .dc-faq-list { max-width: 820px; margin: 34px auto 0; display: flex; flex-direction: column; gap: 10px; }
  .dc-faq details { background: #fff; border-radius: 18px; padding: 16px 20px; box-shadow: 0 6px 20px rgba(43,45,107,.06); }
  .dc-faq summary { cursor: pointer; font-family: 'Fredoka', sans-serif; font-size: 18px; font-weight: 600; color: var(--bark); }
  .dc-faq details p { margin-top: 10px; color: var(--muted); line-height: 1.65; font-size: 15px; }
  @media (max-width: 900px) {
    .dc-proof { grid-template-columns: 1fr 1fr; }
    .dc-demo-grid { grid-template-columns: 1fr; gap: 28px; }
    .dc-row { grid-template-columns: 1fr; gap: 0; }
  }
`;

const SIZES = ['Under 12 children', '12 to 60 children', 'More than 60 children'];

// The questions answer engines (ChatGPT, Perplexity, Google AI) get asked. Also written into the page
// as FAQPage data at build time (scripts/prerender.mjs), so keep every answer true to the app.
export const FAQ_VARS = { n: DAYCARE_TRIAL_DAYS, a: DAYCARE_TIERS[0].monthly, b: DAYCARE_TIERS[1].monthly, c: DAYCARE_TIERS[2].monthly };
export const DAYCARE_FAQ = [
  ['Is there a check-in kiosk with parent PINs?', 'Yes. Put a tablet by the door in Kiosk Mode. Parents and approved pickup people type their own 4 to 6 digit PIN, pick their children and check them in or out, and sign if your daycare asks them to. Only authorized pickups can check a child out.'],
  ['Does littleloop track staff-to-child ratios?', "Yes. The Today board counts the children checked in and the staff in each room, and warns when a room is out of ratio or over its group size. Use your state's numbers, or let a room follow Missouri's chart by the ages of the children checked in."],
  ['Is littleloop built for Missouri licensing?', "Yes. It has one-tap presets from Missouri's ratio chart, a fire and tornado drill log with reminders, a medication log, staff training hours, certifications and background checks, and immunization records, all ready to print for an inspection. Daycares in other states set their own ratios."],
  ['How much does littleloop cost for a daycare?', 'Home is ${a} a month for up to 12 children, Center is ${b} a month for up to 60, and Large center is ${c} a month with no limit. Every plan has every feature, unlimited staff and rooms, and a {n}-day free trial with no card.'],
  ['Do parents have to pay?', 'No. littleloop is always free for parents. They get an invite from you and join in a couple of minutes.'],
  ['Do I need a card for the trial?', 'No. The {n}-day trial is free and needs no card. Pick a plan when it ends, or walk away.'],
  ['How do we get our families and kids in?', 'Import your roster from a spreadsheet, or add children one at a time. Families fill in the rest through the online enrollment packet.'],
  ['Does it work for a home daycare?', 'Yes. The Home plan is made for family child care homes with up to 12 children.'],
  ['Can parents pay tuition in the app?', 'Yes. Send tuition statements and reminders, and parents can pay by card online.'],
  ['Is our information private?', "Yes. Each family only sees their own children. We don't sell data or show ads."],
];

export default function DaycareLanding({ onTrial, onLogin }) {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const go = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll);
    document.title = 'littleloop for daycares · Run your whole center in one app';
    if (window.location.hash === '#demo') setTimeout(() => go('demo'), 300);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const trial = where => { track('daycare_trial_click', { where }); onTrial(); };

  return (
    <>
      <style>{LANDING_CSS + CSS}</style>
      <div className="ll-landing">
        <nav className={`ll-nav ${scrolled ? 'scrolled' : ''}`}>
          <a className="ll-nav-brand" href="/" style={{ textDecoration: 'none' }}>
            <span className="ll-nav-logo"><LoopMark size={20} color="#E8553F"/> littleloop</span>
            <span className="ll-nav-sub">{t('for daycares')}</span>
          </a>
          <div className="ll-nav-links">
            <a onClick={() => go('features')}>{t('Features')}</a>
            <a onClick={() => go('missouri')}>{t('Licensing')}</a>
            <a onClick={() => go('pricing')}>{t('Pricing')}</a>
            <a onClick={() => go('demo')}>{t('Book a demo')}</a>
            <a onClick={onLogin}>{t('Sign in')}</a>
          </div>
          <div className="ll-nav-right">
            <span className="ll-nav-lang"><LangToggle/></span>
            <a className="ll-nav-signin" onClick={onLogin}>{getLang() === 'es' ? 'Entrar' : 'Sign in'}</a>
            <button className="ll-nav-cta" onClick={() => go('demo')}>{t('Book a demo')}</button>
          </div>
        </nav>

        {/* HERO */}
        <section className="ll-hero dc-hero">
          <div className="ll-shape s1"/><div className="ll-shape s2"/><div className="ll-shape s4">✦</div>
          <div>
            <div className="ll-hero-lang" style={{ display: 'none', justifyContent: 'flex-end', marginBottom: 14 }}><LangToggle/></div>
            <div className="ll-hero-eyebrow"><span></span> {t('For daycare directors and owners')}</div>
            <h1 className="ll-hero-title">{t('Your whole daycare,')}<br/><em>{t('in one calm app.')}</em></h1>
            <p className="ll-hero-desc">
              {t('Check-ins, live ratios, daily reports, medications, incidents, billing and parent messages in one place. Built around Missouri licensing rules, so inspection day is just another day.')}
            </p>
            <div className="ll-hero-actions">
              <button className="ll-btn-primary" onClick={() => trial('hero')}>{t('Start your {n}-day free trial', { n: DAYCARE_TRIAL_DAYS })}</button>
              <button className="ll-btn-secondary" onClick={() => go('demo')}>{t('Book a 20-minute demo')}</button>
            </div>
            <div style={{ marginTop: 22, fontSize: 17 }}>
              <a href="/sample/daycare" style={{ color: 'var(--bark)', fontWeight: 800 }}>👀 {t('See a sample day, no sign-up →')}</a>
            </div>
            <div className="ll-hero-chips">
              <span>✓ {t('No card for the trial')}</span>
              <span>🏫 {t('From ${n}/mo after', { n: DAYCARE_TIERS[0].monthly })}</span>
              <span>💛 {t('Always free for parents')}</span>
            </div>
          </div>
          <div className="ll-hero-visual">
            <div className="ll-hero-frame">
              <img src="/screenshots/daycare-today.png" alt={t('littleloop Today board with live classroom ratios')}
                onError={e => { e.currentTarget.src = '/screenshots/family-gps-desktop.png'; }}/>
              <div className="ll-floating-stat" style={{ bottom: -22, left: -30, zIndex: 10, animation: 'float1 4s ease-in-out infinite' }}>
                <div className="stat-icon ll-c2">✅</div>
                <div><div className="stat-val">{t('Every room in ratio')}</div><div className="stat-text">{t('updated as kids check in')}</div></div>
              </div>
              <div className="ll-floating-stat" style={{ top: 26, right: -34, zIndex: 10, animation: 'float2 5s ease-in-out infinite' }}>
                <div className="stat-icon ll-c0">💊</div>
                <div><div className="stat-val">{t('Amoxicillin due 12:30')}</div><div className="stat-text">{t('Emma · Preschool')}</div></div>
              </div>
            </div>
          </div>
        </section>

        <div style={{ background: 'var(--cream)', padding: '0 48px 40px' }} className="dc-proof-wrap">
          <div className="dc-proof">
            {[
              ['⏱️', 'Set up in an afternoon', 'Bring your roster from a spreadsheet, add rooms and invite staff.'],
              ['📱', 'Works on what you have', 'Phones, tablets and the office computer. Nothing to install.'],
              ['👨‍👩‍👧', 'Parents love it', 'Photos, daily reports and pickup alerts, free for every family.'],
              ['🌎', 'English and Spanish', 'Families and the public page switch to Spanish in one tap.'],
            ].map(([icon, title, desc]) => (
              <div key={title}><b>{icon} {t(title)}</b><span>{t(desc)}</span></div>
            ))}
          </div>
        </div>

        <Wave from="var(--cream)" to="#E8F8F1"/>

        {/* EVERY DAY */}
        <section className="ll-section ll-daycare" id="features">
          <div className="ll-section-label">{t('Every day')}</div>
          <h2 className="ll-section-title">{t('Less paperwork,')}<br/><em>{t('more time with the kids.')}</em></h2>
          <p className="ll-section-desc">{t('Teachers log the day from a tablet in a few taps. Parents watch it fill in. The office has every record in one place.')}</p>
          <div className="ll-daycare-grid">
            {[
              ['🏫', 'Today board with live ratios', "Every classroom at a glance: who's checked in, which staff are in the room, and whether each room is in ratio and under group size."],
              ['🕒', 'Check-in, kiosk PINs and pickups', 'Parents check in at a tablet by the door with a PIN. Only authorized pickups can check a child out.'],
              ['📒', 'Daily reports parents love', 'Meals, bottles, naps, diapers, moods and photos in a tap, for one child or the whole room.'],
              ['💊', 'Medications done right', 'Parents sign the permission form on their phone. Staff check the medicine in, log each dose, and parents get a notice every time.'],
              ['🩹', 'Incident reports, signed in the app', 'Teachers write it up, the director reviews it, and parents read and sign on their phone.'],
              ['🚌', 'Field trips with a live map', 'Headcount and walk-through checks, and families follow the trip on a live map.'],
              ['🌱', 'Lesson plans and portfolios', 'Plan the week, track skills against standards, and send families a weekly overview and report cards.'],
              ['💬', 'Messages and team chat', 'Talk with parents without personal phone numbers, and with staff in groups and direct messages.'],
            ].map(([icon, title, desc], i) => (
              <div key={title} className="ll-feature">
                <div className={`ll-tile ll-c${i % 4}`}>{icon}</div>
                <div><div className="ll-feature-title">{t(title)}</div><div className="ll-feature-desc">{t(desc)}</div></div>
              </div>
            ))}
          </div>
        </section>

        <Wave from="#E8F8F1" to="var(--bark)"/>

        {/* MISSOURI LICENSING */}
        <section className="ll-section dc-mo" id="missouri">
          <div className="ll-section-label">🛡️ {t('Licensing')}</div>
          <h2 className="ll-section-title">{t('Built around')}<br/><em>{t("Missouri's licensing rules.")}</em></h2>
          <p className="ll-section-desc">{t('The records an inspector asks for are kept as you go, dated and signed, ready to print.')}</p>
          <div className="ll-daycare-grid">
            {[
              ['👶', 'Ratios and group sizes', "One-tap presets from Missouri's staff/child ratio chart, including mixed-age rooms, checked live against who's checked in."],
              ['🔥', 'Fire and tornado drills', 'A drill log with monthly fire drill and quarterly disaster drill reminders, plus your emergency plan.'],
              ['💊', 'Medication log', 'Signed permission forms, medicine check-in, every dose with who gave it, and a monthly log to print.'],
              ['🛡️', 'Staff files', 'Training hours toward the yearly requirement, certifications with expiration reminders, and background checks.'],
              ['📋', 'Enrollment and immunizations', 'Online enrollment packet, signed forms and immunization records, with reminders before anything expires.'],
              ['🍎', 'Menus and food program counts', 'Weekly menus shared with families, and meal counts for the food program.'],
            ].map(([icon, title, desc]) => (
              <div key={title} className="ll-feature">
                <div className="ll-tile ll-c4">{icon}</div>
                <div><div className="ll-feature-title">{t(title)}</div><div className="ll-feature-desc">{t(desc)}</div></div>
              </div>
            ))}
          </div>
          <div className="dc-note">{t('littleloop helps you keep your records. It does not replace your licensing rules or your licensing specialist, and you are still responsible for meeting them.')}</div>
        </section>

        <Wave from="var(--bark)" to="var(--cream)"/>

        {/* PRICING */}
        <section className="ll-section ll-price" id="pricing">
          <div style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('Pricing')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Simple prices,')} <em>{t('out in the open.')}</em></h2>
          </div>
          <div className="ll-pricing" style={{ maxWidth: 880, margin: '26px auto 0' }}>
            <div className="ll-plans wide">
              {DAYCARE_TIERS.map((tier, i) => (
                <div key={tier.id} className={`ll-plan ${i === 1 ? 'free' : ''}`}>
                  {i === 1 && <div className="ll-plan-tag">{t('Most centers')}</div>}
                  <div className="ll-plan-name">{tc('plan', tier.label)}</div>
                  <div className="ll-plan-price">${tier.monthly}<span>{t('/mo')}</span></div>
                  <div className="ll-plan-note">{tier.children ? t('Up to {n} children', { n: tier.children }) : t('Unlimited children')}<br/>{t('Unlimited rooms')}<br/>{t('Unlimited staff')}</div>
                </div>
              ))}
            </div>
            <button className="ll-btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={() => trial('pricing')}>{t('Start your {n}-day free trial', { n: DAYCARE_TRIAL_DAYS })}</button>
            <div className="ll-price-perks">
              <span>✓ {t('No card for the trial')}</span><span>📅 {t('Yearly: 2 months free')}</span><span>👩‍🏫 {t('Staff get sitter mode free')}</span>
            </div>
            <div className="ll-pricing-note">{t('Always free for parents. Every feature on every plan. Cancel anytime.')}</div>
          </div>
        </section>

        <Wave from="var(--cream)" to="var(--lilac)"/>

        {/* DEMO */}
        <section className="ll-section dc-demo ll-sitter" id="demo">
          <div className="dc-demo-grid">
            <div>
              <div className="ll-section-label">{t('Book a demo')}</div>
              <h2 className="ll-section-title">{t('See it with')}<br/><em>{t('your own center in mind.')}</em></h2>
              <p className="ll-section-desc" style={{ marginBottom: 24 }}>{t("In 20 minutes we'll show you a day at a daycare in littleloop and answer your questions. No pressure, no sales script.")}</p>
              <ol className="dc-steps">
                <li><b>{t('Tell us a little about your center.')}</b> {t('It takes a minute.')}</li>
                <li><b>{t('We reach out within one business day')}</b> {t('to pick a time that works for you, by phone or video.')}</li>
                <li><b>{t('Start your free trial when you are ready.')}</b> {t("We'll help you set up your rooms, staff and families.")}</li>
              </ol>
            </div>
            <DemoForm/>
          </div>
        </section>

        <Wave from="var(--lilac)" to="var(--cream)"/>

        {/* FAQ */}
        <section className="ll-section dc-faq">
          <div style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('Questions')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Good to know')}</h2>
          </div>
          <div className="dc-faq-list">
            {DAYCARE_FAQ.map(([q, a]) => (
              <details key={q}><summary>{t(q)}</summary><p>{t(a, FAQ_VARS)}</p></details>
            ))}
          </div>
        </section>

        <section className="ll-cta-band">
          <h2 className="ll-cta-band-title">{t('Ready when you are.')}</h2>
          <p className="ll-cta-band-desc">{t('{n} days free. No card. Always free for parents.', { n: DAYCARE_TRIAL_DAYS })}</p>
          <div className="ll-cta-band-actions">
            <button className="ll-btn-white" onClick={() => trial('footer')}>{t('Start your free trial')}</button>
            <button className="ll-btn-outline-white" onClick={() => go('demo')}>{t('Book a demo')}</button>
          </div>
        </section>

        <footer className="ll-footer">
          <div className="ll-footer-brand">
            <div className="ll-nav-brand">
              <span className="ll-nav-logo"><LoopMark size={18} color="#FFC23C"/> littleloop</span>
              <span className="ll-nav-sub">{t('by Loopware Solutions')}</span>
            </div>
          </div>
          <div className="ll-footer-links">
            <a href="/">{t('Home')}</a>
            <a onClick={onLogin}>{t('Sign In')}</a>
            <a href="/compare">{t('Compare')}</a>
            <a href="/privacy">{t('Privacy')}</a>
            <a href="/terms">{t('Terms')}</a>
            <a href="mailto:littleloop@loopwaresolutions.com">{t('Contact')}</a>
          </div>
          <div className="ll-footer-copy">
            <span>{t('© 2026 Loopware Solutions LLC. All rights reserved.')}</span>
          </div>
        </footer>
      </div>
    </>
  );
}

function DemoForm() {
  const t = useT();
  const [f, setF] = useState({ name: '', center: '', email: '', phone: '', city: '', size: '', best_time: '', message: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(false);
  const set = p => setF(x => ({ ...x, ...p }));

  async function send(e) {
    e.preventDefault();
    setErr(null);
    if (!f.name.trim()) return setErr(t('Please add your name.'));
    if (!f.center.trim()) return setErr(t("Please add your daycare's name."));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) return setErr(t("That email address doesn't look right."));
    setBusy(true);
    const q = new URLSearchParams(window.location.search);
    const source = ['utm_source', 'utm_medium', 'utm_campaign'].map(k => q.get(k)).filter(Boolean).join(' / ') || document.referrer.replace(/^https?:\/\//, '').split('/')[0] || null;
    const { data, error } = await supabase.functions.invoke('demo-request', {
      body: { ...f, size: f.size || null, lang: getLang(), source },
    });
    setBusy(false);
    if (error || data?.error) {
      let msg = data?.error;
      try { if (!msg && error?.context) msg = (await error.context.json())?.error; } catch {}
      return setErr(msg ? t(msg) : t('Could not send your request. Please try again, or email littleloop@loopwaresolutions.com.'));
    }
    track('demo_request', { size: f.size || 'unknown' });
    setDone(true);
  }

  if (done) return (
    <div className="dc-form dc-ok">
      <div style={{ fontSize: 44 }}>🎉</div>
      <h3>{t('Thanks, {name}!', { name: f.name.trim().split(' ')[0] })}</h3>
      <p>{t("We got your request and will reach out within one business day to pick a time. We sent a copy to {email}.", { email: f.email.trim() })}</p>
    </div>
  );

  return (
    <form className="dc-form" onSubmit={send} noValidate>
      <div className="dc-row">
        <div><label htmlFor="dm-name">{t('Your name')}</label>
          <input id="dm-name" value={f.name} maxLength={100} autoComplete="name" onChange={e => set({ name: e.target.value })}/></div>
        <div><label htmlFor="dm-center">{t('Daycare name')}</label>
          <input id="dm-center" value={f.center} maxLength={120} autoComplete="organization" onChange={e => set({ center: e.target.value })}/></div>
      </div>
      <div className="dc-row">
        <div><label htmlFor="dm-email">{t('Email')}</label>
          <input id="dm-email" type="email" value={f.email} maxLength={200} autoComplete="email" onChange={e => set({ email: e.target.value })}/></div>
        <div><label htmlFor="dm-phone">{t('Phone')} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>({t('optional')})</span></label>
          <input id="dm-phone" type="tel" value={f.phone} maxLength={40} autoComplete="tel" onChange={e => set({ phone: e.target.value })}/></div>
      </div>
      <div className="dc-row">
        <div><label htmlFor="dm-city">{t('City and state')}</label>
          <input id="dm-city" value={f.city} maxLength={80} placeholder="Springfield, MO" onChange={e => set({ city: e.target.value })}/></div>
        <div><label htmlFor="dm-size">{t('How many children?')}</label>
          <select id="dm-size" value={f.size} onChange={e => set({ size: e.target.value })}>
            <option value="">{t('Choose one')}</option>
            {SIZES.map(s => <option key={s} value={s}>{t(s)}</option>)}
          </select></div>
      </div>
      <label htmlFor="dm-time">{t('Best time to reach you')} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>({t('optional')})</span></label>
      <input id="dm-time" value={f.best_time} maxLength={80} placeholder={t('Weekdays after 1pm')} onChange={e => set({ best_time: e.target.value })}/>
      <label htmlFor="dm-msg">{t('What would you like to see?')} <span style={{ fontWeight: 500, color: 'var(--muted)' }}>({t('optional')})</span></label>
      <textarea id="dm-msg" rows={3} value={f.message} maxLength={1000} onChange={e => set({ message: e.target.value })}/>
      <div aria-hidden="true" style={{ position: 'absolute', left: -9999, width: 1, height: 1, overflow: 'hidden' }}>
        <label htmlFor="dm-website">Website</label>
        <input id="dm-website" tabIndex={-1} autoComplete="off" value={f.website} onChange={e => set({ website: e.target.value })}/>
      </div>
      {err && <div className="dc-err" role="alert">{err}</div>}
      <button className="ll-btn-primary" type="submit" disabled={busy} style={{ width: '100%', justifyContent: 'center', opacity: busy ? .7 : 1 }}>
        {busy ? t('Sending…') : t('Book my demo')}
      </button>
      <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 10, textAlign: 'center' }}>{t('We only use this to set up your demo.')}</div>
    </form>
  );
}

export function isDaycareLandingPath() {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/daycares' || p === '/daycare' || p === '/for-daycares';
}
