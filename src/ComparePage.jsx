// littleloop.xyz/compare: every feature by who uses it (parents, sitters, daycares), and how
// littleloop compares with Brightwheel, Procare and Care.com.
// Competitor facts: ONLY what each company states on its own website, with the date checked.
// Never mark a competitor as lacking a feature: "not on their marketing page" is not "doesn't have it".
// Checked 2026-12-17: mybrightwheel.com/pricing ("Custom Pricing", request form), procaresoftware.com/pricing
// (request form, "one low monthly price", no figures), care.com (free search; caregiver marketplace + HomePay).
import { useState, useEffect } from 'react';
import { track } from '@vercel/analytics';
import { DAYCARE_TIERS, DAYCARE_TRIAL_DAYS, SITTER_TIERS, FREE_CHILD_LIMIT } from './lib/plan';
import LoopMark from './components/ui/LoopMark';
import LangToggle from './components/ui/LangToggle';
import { useT, getLang } from './lib/i18n';
import { LANDING_CSS } from './styles/landing';
import { Wave } from './LandingPage';

const CHECKED = 'December 17, 2026';

const CSS = `
  .cp-hero { min-height: auto; padding-bottom: 60px; display: block; text-align: center; }
  .cp-hero .ll-hero-desc { margin-left: auto; margin-right: auto; }
  .cp-hero .ll-hero-actions { justify-content: center; }
  .cp-who { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; max-width: 980px; margin: 34px auto 0; text-align: left; }
  .cp-who div { background: #fff; border-radius: 20px; padding: 18px 20px; box-shadow: 0 6px 20px rgba(43,45,107,.07); }
  .cp-who b { display: block; font-family: 'Fredoka', sans-serif; font-size: 19px; color: var(--bark); margin-bottom: 4px; }
  .cp-who span { font-size: 14.5px; color: var(--muted); line-height: 1.5; }
  .cp-who em { display: block; font-style: normal; font-weight: 800; color: var(--coral, #E8553F); margin-top: 8px; font-size: 14px; }
  .cp-matrix { background: var(--cream); }
  .cp-table-wrap { max-width: 1040px; margin: 30px auto 0; overflow-x: auto; border-radius: 22px; box-shadow: 0 10px 30px rgba(43,45,107,.08); background: #fff; }
  .cp-table { width: 100%; border-collapse: collapse; min-width: 640px; font-size: 15px; }
  .cp-table th { position: sticky; top: 0; background: var(--bark); color: #fff; font-family: 'Fredoka', sans-serif; font-weight: 600; font-size: 16px; padding: 14px 12px; text-align: center; }
  .cp-table th:first-child { text-align: left; padding-left: 20px; }
  .cp-table td { padding: 11px 12px; border-top: 1px solid #F0ECF7; text-align: center; color: var(--text); vertical-align: top; }
  .cp-table td:first-child { text-align: left; padding-left: 20px; }
  .cp-table td b { color: var(--bark); }
  .cp-table td small { display: block; color: var(--muted); font-size: 13px; line-height: 1.45; margin-top: 2px; }
  .cp-group td { background: #FBF8FF; font-family: 'Fredoka', sans-serif; font-weight: 600; color: var(--grape, #7B5CF0); font-size: 15px; padding-top: 14px; }
  .cp-yes { color: #2E9E6E; font-weight: 900; font-size: 18px; }
  .cp-no { color: #C9C2D6; }
  .cp-vs { background: var(--lilac); }
  .cp-vs .cp-table td { text-align: left; font-size: 14.5px; line-height: 1.5; }
  .cp-vs .cp-table th { text-align: left; }
  .cp-vs .cp-table td.us { background: #FFF8EC; }
  .cp-note { max-width: 1040px; margin: 16px auto 0; font-size: 13px; color: var(--muted); line-height: 1.6; }
  .cp-why { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; max-width: 1040px; margin: 30px auto 0; }
  .cp-why div { background: #fff; border-radius: 20px; padding: 20px; box-shadow: 0 6px 20px rgba(43,45,107,.07); }
  .cp-why b { display: block; font-family: 'Fredoka', sans-serif; font-size: 18px; color: var(--bark); margin-bottom: 6px; }
  .cp-why span { font-size: 14.5px; color: var(--muted); line-height: 1.55; }
  .cp-faq { background: var(--cream); }
  .cp-faq-list { max-width: 820px; margin: 34px auto 0; display: flex; flex-direction: column; gap: 10px; }
  .cp-faq details { background: #fff; border-radius: 18px; padding: 16px 20px; box-shadow: 0 6px 20px rgba(43,45,107,.06); }
  .cp-faq summary { cursor: pointer; font-family: 'Fredoka', sans-serif; font-size: 18px; font-weight: 600; color: var(--bark); }
  .cp-faq details p { margin-top: 10px; color: var(--muted); line-height: 1.65; font-size: 15px; }
  @media (max-width: 900px) { .cp-who, .cp-why { grid-template-columns: 1fr; } }
`;

// Questions people ask answer engines when comparing. Also written into the page as FAQPage data at
// build time (scripts/prerender.mjs). Competitor facts follow the rule at the top of this file.
export const FAQ_VARS = { a: DAYCARE_TIERS[0].monthly, b: DAYCARE_TIERS[1].monthly, c: DAYCARE_TIERS[2].monthly,
  n: DAYCARE_TRIAL_DAYS, f: FREE_CHILD_LIMIT, s: SITTER_TIERS[0].monthly, date: CHECKED };
export const COMPARE_FAQ = [
  ['How is littleloop different from Brightwheel?', "littleloop lists its daycare prices on its website, from ${a} a month, with every feature on every plan. Brightwheel's pricing page asks you to request custom pricing (checked {date}). littleloop is also one app for sitters, nannies and families, not only centers."],
  ['How is littleloop different from Procare?', "littleloop shows its prices up front and starts with a {n}-day free trial, no card needed. Procare's pricing page is a request form (checked {date}). littleloop runs on the phones, tablets and computers you already have, with nothing to install."],
  ['What does littleloop cost?', 'Daycares pay ${a}, ${b} or ${c} a month by size, with unlimited staff and rooms. Sitters and nannies are free for up to {f} children, then from ${s} a month. Parents are always free.'],
  ['Can sitters and nannies use littleloop?', 'Yes. Sitters and nannies get check-ins, daily updates and photos, invoices, messages and care agreements from their phone. It is free for up to {f} children.'],
  ['Does littleloop have a check-in kiosk and ratio alerts?', 'Yes. Daycares get a kiosk with parent PINs and signatures, authorized pickup checks, and a Today board that warns when a room is out of ratio or over its group size.'],
  ['Does littleloop work in Spanish?', 'Yes. Each person picks English or Spanish for themselves, and the public pages switch too.'],
];

// [feature, detail, parents, sitters, daycares]. true = included; a string = included, with a note.
const GROUPS = [
  ['Every day', [
    ['Check-in and check-out', 'Times logged, families alerted', 'Get alerts', true, true],
    ['Daily updates and photos', 'Meals, naps, diapers, moods and milestones', 'See them live', true, true],
    ['Daily reports', "The whole day in one report at pickup", 'Get them', true, true],
    ['Messages', 'No personal phone numbers needed', true, true, true],
    ['Live map on outings and field trips', 'Families follow along', 'Follow along', true, true],
    ['Announcements to every family', '', 'Read them', false, true],
    ['English and Spanish', 'Each person picks their language', true, true, true],
  ]],
  ['Safety and health', [
    ['Allergies, diets and emergency contacts', 'Severe allergies flagged on every screen', 'Add them', 'See them', 'See them'],
    ['Emergency card and home emergency plan', '', true, 'Read and confirm', false],
    ['Authorized pickups and pickup checks', '', 'Choose who', false, true],
    ['Medication permission and dose log', 'Parents sign; staff log each dose', 'Sign and get notices', false, true],
    ['Incident reports signed in the app', '', 'Read and sign', false, true],
    ['Verified CPR and background-check badges', 'Confirmed by our team', 'See badges', true, false],
    ['Fire, tornado and emergency drill log', 'With reminders and your emergency plan', false, false, true],
  ]],
  ['Money', [
    ['Invoices', 'Parents pay by Venmo, Zelle, Cash App or however you like', 'Get and pay', true, false],
    ['Recurring invoices', '', false, 'Paid plans', false],
    ['Tuition statements and online card payments', '', 'Pay online', false, true],
    ['Expenses, profit and loss, QuickBooks export', '', false, false, true],
  ]],
  ['Running a daycare', [
    ['Today board with live ratios and group sizes', '', false, false, true],
    ['Kiosk check-in with parent PINs', '', 'Use a PIN', false, true],
    ['Online enrollment packet and document reminders', 'Signed forms, immunization records', 'Fill it in', false, true],
    ['Enrollment pipeline, waitlist and online applications', 'Optional application fee', 'Apply online', false, true],
    ['Roster import from a spreadsheet', '', false, false, true],
    ['Lesson plans, portfolios and learning standards', '', 'Weekly overview', false, true],
    ['Report cards', '', 'Read them', false, true],
    ['Staff time clock, team chat and staff files', 'Training hours, certifications, background checks', false, false, true],
    ['Your own training courses with quizzes and certificates', '', false, false, true],
    ['Menus, meal counts and food program report', '', 'See the menu', false, true],
    ['Cleaning checklists', '', false, false, true],
    ['Vehicles, trips and mileage', 'Headcount and walk-through checks', false, false, true],
    ['Public daycare page with tour requests', '', false, false, true],
    ['Lobby TV screen', 'Menu, news and weather', false, false, true],
  ]],
  ['At home', [
    ['Family chore chart with stars and prizes', 'Kids check off chores with their own link', true, false, false],
    ['Dinner menu planner', '', true, false, false],
    ['Family calendar with Google Calendar', 'Sitter visits show up too', true, false, false],
    ['Home TV screen', 'Chores, calendar, dinner and weather', true, false, false],
    ['Care agreements', 'Sitters send, parents sign', 'Sign them', true, false],
    ['Find a sitter', 'Browse public sitter profiles', true, 'Public profile', false],
  ]],
];

export default function ComparePage({ onSitterSignup, onFamilySignup, onDaycareTrial, onLogin }) {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const go = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll);
    document.title = 'littleloop · Every feature, side by side';
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const cell = v => v === true ? <span className="cp-yes" aria-label={t('Included')}>✓</span>
    : v ? <><span className="cp-yes" aria-hidden="true">✓</span><small>{t(v)}</small></>
    : <span className="cp-no" aria-label={t('Not included')}>–</span>;
  const trial = () => { track('compare_daycare_trial'); onDaycareTrial(); };

  const VS = [
    { name: 'littleloop', us: true,
      what: 'One app for families, sitters and nannies, and daycares.',
      price: t('Yes. Daycares ${a}, ${b} or ${c} a month; sitters free for up to {n} children, then from ${s} a month; always free for parents.',
        { a: DAYCARE_TIERS[0].monthly, b: DAYCARE_TIERS[1].monthly, c: DAYCARE_TIERS[2].monthly, n: FREE_CHILD_LIMIT, s: SITTER_TIERS[0].monthly }),
      start: t('{n}-day free trial for daycares, no card. Sitters start free.', { n: DAYCARE_TRIAL_DAYS }) },
    { name: 'Brightwheel',
      what: 'Child care management software for centers and programs.',
      price: 'No. Their pricing page asks you to request custom pricing.',
      start: 'Request pricing or a demo.' },
    { name: 'Procare',
      what: 'Child care management software for centers and in-home daycares.',
      price: 'No. Their pricing page is a request form.',
      start: 'Request pricing or a demo.' },
    { name: 'Care.com',
      what: 'A marketplace for finding caregivers, plus HomePay for household payroll.',
      price: 'Not checked. Starting a search is free.',
      start: 'Free search.' },
  ];

  return (
    <>
      <style>{LANDING_CSS + CSS}</style>
      <div className="ll-landing">
        <nav className={`ll-nav ${scrolled ? 'scrolled' : ''}`}>
          <a className="ll-nav-brand" href="/" style={{ textDecoration: 'none' }}>
            <span className="ll-nav-logo"><LoopMark size={20} color="#E8553F"/> littleloop</span>
            <span className="ll-nav-sub">{t('compare')}</span>
          </a>
          <div className="ll-nav-links">
            <a onClick={() => go('features')}>{t('Features')}</a>
            <a onClick={() => go('vs')}>{t('How we compare')}</a>
            <a href="/daycares">{t('For daycares')}</a>
            <a onClick={onLogin}>{t('Sign in')}</a>
          </div>
          <div className="ll-nav-right">
            <span className="ll-nav-lang"><LangToggle/></span>
            <a className="ll-nav-signin" onClick={onLogin}>{getLang() === 'es' ? 'Entrar' : 'Sign in'}</a>
            <button className="ll-nav-cta" onClick={trial}>{t('Start free')}</button>
          </div>
        </nav>

        <section className="ll-hero cp-hero">
          <div className="ll-shape s1"/><div className="ll-shape s2"/>
          <div className="ll-hero-eyebrow" style={{ justifyContent: 'center' }}><span></span> {t('Everything littleloop does')}</div>
          <h1 className="ll-hero-title">{t('One app,')}<br/><em>{t('three ways to use it.')}</em></h1>
          <p className="ll-hero-desc">{t('Parents, sitters and daycares share the same app, so a child’s day follows them from home to the sitter to the classroom. Here is every feature, and who gets it.')}</p>
          <div className="cp-who">
            <div><b>👨‍👩‍👧 {t('Parents')}</b><span>{t('Updates, check-ins, messages, invoices, and the family chore chart, menu and calendar.')}</span><em>{t('Always free')}</em></div>
            <div><b>🧸 {t('Sitters and nannies')}</b><span>{t('Updates, check-ins, invoices, messaging and verified badges, all from your phone.')}</span><em>{t('Free up to {n} children', { n: FREE_CHILD_LIMIT })}</em></div>
            <div><b>🏫 {t('Daycares')}</b><span>{t('Ratios, daily reports, billing, enrollment, staff and licensing records for the whole center.')}</span><em>{t('From ${n}/mo, {d} days free', { n: DAYCARE_TIERS[0].monthly, d: DAYCARE_TRIAL_DAYS })}</em></div>
          </div>
        </section>

        <Wave from="var(--cream)" to="var(--cream)"/>

        <section className="ll-section cp-matrix" id="features">
          <div style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('Features')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Every feature,')} <em>{t('side by side.')}</em></h2>
          </div>
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead><tr><th scope="col">{t('Feature')}</th><th scope="col">{t('Parents')}</th><th scope="col">{t('Sitters')}</th><th scope="col">{t('Daycares')}</th></tr></thead>
              <tbody>
                {GROUPS.map(([group, rows]) => [
                  <tr key={group} className="cp-group"><td colSpan={4}>{t(group)}</td></tr>,
                  ...rows.map(([f, detail, p, s, d]) => (
                    <tr key={f}>
                      <td><b>{t(f)}</b>{detail && <small>{t(detail)}</small>}</td>
                      <td>{cell(p)}</td><td>{cell(s)}</td><td>{cell(d)}</td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
          <div className="cp-note">{t('Parents get the parent side free when their sitter or daycare uses littleloop. Daycare staff get sitter mode free. Every feature is on every daycare plan.')}</div>
        </section>

        <Wave from="var(--cream)" to="var(--lilac)"/>

        <section className="ll-section cp-vs" id="vs">
          <div style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('How we compare')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Straight answers,')} <em>{t('no fine print.')}</em></h2>
          </div>
          <div className="cp-table-wrap">
            <table className="cp-table">
              <thead><tr><th scope="col"></th><th scope="col">{t('What it is')}</th><th scope="col">{t('Prices on their website?')}</th><th scope="col">{t('How to start')}</th></tr></thead>
              <tbody>
                {VS.map(v => (
                  <tr key={v.name}>
                    <td className={v.us ? 'us' : ''}><b>{v.name}</b></td>
                    <td className={v.us ? 'us' : ''}>{t(v.what)}</td>
                    <td className={v.us ? 'us' : ''}>{v.us ? v.price : t(v.price)}</td>
                    <td className={v.us ? 'us' : ''}>{v.us ? v.start : t(v.start)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cp-note">
            {t('Checked on each company’s own website on {date}. Other companies change their prices and features, so check their sites for the latest. Brightwheel, Procare and Care.com are trademarks of their owners, and littleloop is not affiliated with them.', { date: CHECKED })}
          </div>

          <div className="cp-why">
            <div><b>💵 {t('Prices you can see')}</b><span>{t('One flat monthly price for your whole daycare, listed right here. Unlimited staff and rooms. Cancel anytime.')}</span></div>
            <div><b>🔁 {t('Found a sitter elsewhere?')}</b><span>{t('Bring them to littleloop. Care.com helps you find care; littleloop is where you run it day to day.')}</span></div>
          </div>
        </section>

        <Wave from="var(--lilac)" to="var(--cream)"/>

        <section className="ll-section cp-faq" id="faq">
          <div style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('Questions')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Good to know')}</h2>
          </div>
          <div className="cp-faq-list">
            {COMPARE_FAQ.map(([q, a]) => (
              <details key={q}><summary>{t(q)}</summary><p>{t(a, FAQ_VARS)}</p></details>
            ))}
          </div>
        </section>

        <section className="ll-cta-band">
          <h2 className="ll-cta-band-title">{t('See it for yourself.')}</h2>
          <p className="ll-cta-band-desc">{t('{n} days free for daycares. Free for sitters with up to {c} children. Always free for parents.', { n: DAYCARE_TRIAL_DAYS, c: FREE_CHILD_LIMIT })}</p>
          <div className="ll-cta-band-actions">
            <button className="ll-btn-white" onClick={trial}>{t('Start your daycare trial')}</button>
            <button className="ll-btn-outline-white" onClick={onSitterSignup}>{t('Start free as a sitter')}</button>
            <button className="ll-btn-outline-white" onClick={onFamilySignup}>{t('Create a parent account')}</button>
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
            <a href="/daycares">{t('For daycares')}</a>
            <a href="/privacy">{t('Privacy')}</a>
            <a href="/terms">{t('Terms')}</a>
            <a href="mailto:littleloop@loopwaresolutions.com">{t('Contact')}</a>
          </div>
          <div className="ll-footer-copy"><span>{t('© 2026 Loopware Solutions LLC. All rights reserved.')}</span></div>
        </footer>
      </div>
    </>
  );
}

export function isComparePath() {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/compare' || p === '/features' || p === '/vs';
}
