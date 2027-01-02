import { useState, useEffect, useRef } from 'react';
import { SITTER_TIERS, DAYCARE_TIERS, FREE_CHILD_LIMIT, DAYCARE_TRIAL_DAYS } from './lib/plan';
import LoopMark from './components/ui/LoopMark';
import LangToggle from './components/ui/LangToggle';
import WalkthroughVideo from './components/WalkthroughVideo';
import { useT, getLang, tc } from './lib/i18n';
import { LANDING_CSS } from './styles/landing';

export default function LandingPage({ onSitterSignup, onFamilySignup, onLogin, onDaycareSignup }) {
  const t = useT();
  const [scrolled, setScrolled] = useState(false);
  const [pricingFor, setPricingFor] = useState('sitter');   // 'sitter' | 'daycare'
  const go = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  const daycareSignup = onDaycareSignup || onSitterSignup;
  const [visible, setVisible] = useState({});
  const observerRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    observerRef.current = new IntersectionObserver(
      (entries) => entries.forEach(e => {
        if (e.isIntersecting) setVisible(v => ({ ...v, [e.target.dataset.id]: true }));
      }),
      { threshold: 0.15 }
    );
    document.querySelectorAll('[data-id]').forEach(el => observerRef.current.observe(el));
    return () => observerRef.current?.disconnect();
  }, []);

  const reveal = (id) => visible[id] ? 'revealed' : 'hidden';

  return (
    <>
      <style>{LANDING_CSS}</style>

      <div className="ll-landing">
        {/* NAV */}
        <nav className={`ll-nav ${scrolled ? 'scrolled' : ''}`}>
          <div className="ll-nav-brand">
            <span className="ll-nav-logo"><LoopMark size={20} color="#E8553F"/> littleloop</span>
            <span className="ll-nav-sub">{t('by Loopware Solutions')}</span>
          </div>
          <div className="ll-nav-links">
            <a onClick={() => go('gps-tracking')}>{t('Field Trips')}</a>
            <a onClick={() => go('for-sitters')}>{t('For Sitters')}</a>
            <a onClick={() => go('for-daycares')}>{t('For Daycares')}</a>
            <a onClick={() => go('pricing')}>{t('Pricing')}</a>
            <a onClick={() => go('for-families')}>{t('For Parents')}</a>
            <a onClick={() => go('how-it-works')}>{t('How It Works')}</a>
            <a onClick={onLogin}>{t('Sign in')}</a>
          </div>
          <div className="ll-nav-right">
            <span className="ll-nav-lang"><LangToggle/></span>
            <a className="ll-nav-signin" onClick={onLogin}>{getLang() === 'es' ? 'Entrar' : 'Sign in'}</a>
            <button className="ll-nav-cta" onClick={onSitterSignup}>{t('Start Free')}</button>
          </div>
        </nav>

        {/* HERO */}
        <section className="ll-hero">
          <div className="ll-shape s1"/>
          <div className="ll-shape s2"/>
          <div className="ll-shape s3"/>
          <div className="ll-shape s4">✦</div>
          <div className="ll-shape s5">♥</div>

          <div>
            <div className="ll-hero-lang" style={{ display: 'none', justifyContent: 'flex-end', marginBottom: 14 }}><LangToggle/></div>
            <div className="ll-hero-eyebrow">
              <span></span> {t('For sitters, nannies & daycares')}
            </div>
            <h1 className="ll-hero-title">
              {t("Parents know they're safe.")}<br/><em>{t('You look like a pro.')}</em>
            </h1>
            <p className="ll-hero-desc">
              {t('littleloop is the app childcare runs on, from independent sitters to daycare centers: check-ins, daily updates,')} <strong>{t('live GPS field trips')}</strong>{t(', daily reports and invoices in one place. The families you care for get real peace of mind. Sitters start free; daycares try it free for {n} days.', { n: DAYCARE_TRIAL_DAYS })}
            </p>
            <div className="ll-hero-actions">
              <button className="ll-btn-primary" onClick={onSitterSignup}>
                {t('Start free as a Sitter →')}
              </button>
              <button className="ll-btn-secondary" onClick={() => go('for-daycares')}>
                {t('I run a daycare')}
              </button>
            </div>
            <div style={{ marginTop: 22, fontSize: 17 }}>
              <a href="/sample" style={{ color: 'var(--bark)', fontWeight: 800 }}>👀 {t('See a sample day, no sign-up →')}</a>
            </div>
            <div style={{ marginTop: 14, fontSize: 15, color: 'var(--muted)' }}>
              {t('A parent?')} <a onClick={onFamilySignup} style={{ color: 'var(--sage)', fontWeight: 700, cursor: 'pointer' }}>{t('Join free →')}</a>
            </div>
            <div className="ll-hero-chips">
              <span>✓ {t('No card needed')}</span>
              <span>🏫 {t('Daycare plans from ${n}/mo', { n: DAYCARE_TIERS[0].monthly })}</span>
              <span>💛 {t('Always free for parents')}</span>
            </div>
          </div>

          <div className="ll-hero-visual">
            <div className="ll-hero-frame">
              <img src="/screenshots/family-gps-desktop.png" alt={t('littleloop parent view with a live field trip map')}/>
              <div className="ll-floating-stat" style={{bottom:-22, left:-30, zIndex:10, animation:'float1 4s ease-in-out infinite'}}>
                <div className="stat-icon ll-c2">📍</div>
                <div>
                  <div className="stat-val">{t('Live field trip')}</div>
                  <div className="stat-text">{t('parents see the map in real time')}</div>
                </div>
              </div>
              <div className="ll-floating-stat" style={{top:26, right:-34, zIndex:10, animation:'float2 5s ease-in-out infinite'}}>
                <div className="stat-icon ll-c0">✅</div>
                <div>
                  <div className="stat-val">{t('Emma & Liam checked in')}</div>
                  <div className="stat-text">{t('just now')}</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <Wave from="var(--cream)" to="var(--bark)"/>

        {/* GPS FIELD TRIP SECTION */}
        <section className="ll-section ll-gps" id="gps-tracking">
          <div data-id="gps-label" className={reveal('gps-label')} style={{marginBottom:56}}>
            <div className="ll-section-label">🚌 {t('Field Trip Tracker')}</div>
            <h2 className="ll-section-title">{t('Park, library, zoo?')}<br/><em>{t('Parents can follow along.')}</em></h2>
            <p className="ll-section-desc">{t('Whether you\'re a sitter at the park or a daycare class walking to the library, one tap starts the trip and parents follow along on a live map. No more "where are you?" texts.')}</p>
          </div>

          <div className="ll-gps-grid">
            <div data-id="gps-screenshot" className={reveal('gps-screenshot')}>
              <img className="ll-shot" src="/screenshots/gps-map-closeup.png" alt={t('littleloop live field trip map')} style={{borderColor:'rgba(255,255,255,.12)'}}/>
            </div>

            <div data-id="gps-features" style={{transitionDelay:'.15s'}} className={reveal('gps-features')}>
              <div style={{display:'flex', flexDirection:'column', gap:24}}>
                {[
                  { icon:'📍', title:'Real-time map', desc:'A live map that updates while you\'re out. No refreshing, no guessing.' },
                  { icon:'👨‍👩‍👧', title:'Every family at once', desc:"Kids from several families, or a whole classroom? Each parent gets an alert with their own child's name and the same live trip." },
                  { icon:'✅', title:'Check-ins', desc:'Check kids in when they arrive. Parents see who\'s with you and since when.' },
                  { icon:'🔔', title:'Trip alerts', desc:'Parents get a ping when the outing starts, and another when you tap “We’re back”.' },
                ].map((f, i) => (
                  <div key={f.title} style={{display:'flex', gap:16, alignItems:'flex-start'}}>
                    <div className={`ll-tile ll-c${i}`}>{f.icon}</div>
                    <div>
                      <div className="ll-gps-feature-title">{t(f.title)}</div>
                      <div className="ll-gps-feature-desc">{t(f.desc)}</div>
                    </div>
                  </div>
                ))}
              </div>
              <button className="ll-btn-primary" style={{marginTop:36}} onClick={onSitterSignup}>
                {t('Try it free →')}
              </button>
            </div>
          </div>
        </section>

        <Wave from="var(--bark)" to="var(--lilac)"/>

        {/* FOR SITTERS */}
        <section className="ll-section ll-sitter" id="for-sitters">
          <div data-id="sitter-label" className={reveal('sitter-label')}>
            <div className="ll-section-label">{t('For Sitters')}</div>
            <h2 className="ll-section-title">{t('Less admin,')}<br/><em>{t('more playtime.')}</em></h2>
            <p className="ll-section-desc">{t('Look professional, keep parents happy, and get paid on time, all from your phone.')}</p>
          </div>

          <div className="ll-sitter-grid">
            <div data-id="sitter-features" style={{transitionDelay:'.1s'}} className={`ll-features ${reveal('sitter-features')}`}>
              {[
                { icon: '📸', title: 'Daily updates parents love', desc: 'Share photos, meals, naps and milestones in a private family feed.' },
                { icon: '💰', title: 'Invoices that get paid', desc: 'Send an invoice in seconds. Parents pay by Venmo, Zelle, Cash App or however you like.' },
                { icon: '💬', title: 'Messaging, minus the group texts', desc: 'Chat with each family in the app, without handing out your personal number.' },
                { icon: '🛡️', title: 'Show off your credentials', desc: 'Get your CPR card and background check verified, and earn badges parents trust.' },
              ].map((f, i) => (
                <div key={f.title} className="ll-feature">
                  <div className={`ll-tile ll-c${i}`}>{f.icon}</div>
                  <div>
                    <div className="ll-feature-title">{t(f.title)}</div>
                    <div className="ll-feature-desc">{t(f.desc)}</div>
                  </div>
                </div>
              ))}
            </div>

            <div data-id="pricing-card" className={reveal('pricing-card')}>
              <img className="ll-shot" src="/screenshots/sitter-dashboard-live.png" alt={t('littleloop sitter dashboard')}/>
              <div className="ll-pricing">
                <div className="ll-pricing-label">{t('Free for up to {n} children', { n: FREE_CHILD_LIMIT })}</div>
                <div style={{ fontSize: 15, color: 'var(--muted)', lineHeight: 1.6, marginBottom: 16 }}>
                  {t('Every feature, no card needed. Caring for more kids? Plans start at ${n} a month.', { n: SITTER_TIERS[0].monthly })}
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="ll-btn-primary" style={{ flex: 1, justifyContent: 'center' }} onClick={onSitterSignup}>{t('Start free')}</button>
                  <button className="ll-btn-secondary" onClick={() => { setPricingFor('sitter'); go('pricing'); }}>{t('See pricing')}</button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <Wave from="var(--lilac)" to="#E8F8F1"/>

        {/* FOR DAYCARES */}
        <section className="ll-section ll-daycare" id="for-daycares">
          <div data-id="daycare-label" className={reveal('daycare-label')}>
            <div className="ll-section-label">{t('For Daycares')}</div>
            <h2 className="ll-section-title">{t('Your whole center,')}<br/><em>{t('in one calm app.')}</em></h2>
            <p className="ll-section-desc">{t('Classrooms, staff and families together: teachers log the day from a tablet, parents watch it fill in, and the office has every form and record in one place.')}</p>
          </div>
          <div data-id="daycare-features" className={`ll-daycare-grid ${reveal('daycare-features')}`}>
            {[
              { icon: '🏫', title: 'Today board with live ratios', desc: "Every classroom at a glance: who's checked in, which staff are in the room, and whether each room is in ratio." },
              { icon: '📒', title: 'Daily reports parents love', desc: "Log meals, bottles, naps, diapers and moods in a tap, for one child or the whole room. Parents see it live and get the day's report at pickup." },
              { icon: '🚌', title: 'Field trips with a live map', desc: "Pick a room's kids and start the trip. Each family gets an alert, follows along on the map, and hears when you're back. The office sees every trip that's out." },
              { icon: '🩹', title: 'Incident reports, signed in the app', desc: 'Teachers write it up, the director reviews it, and parents read and sign on their phone. Nothing is lost or edited after the fact.' },
              { icon: '📋', title: 'Online enrollment packet', desc: "Forms families sign, immunization records and doctor's notes they upload, with reminders before anything expires." },
              { icon: '🍎', title: 'Allergies and diets up front', desc: 'Severe allergies flagged on every screen, diet sheets you can print for the kitchen, and photo consent respected automatically.' },
              { icon: '📚', title: 'Resources for families', desc: 'Share childcare assistance, scholarships, development guides and your newsletter where every parent can find them.' },
            ].map((f, i, arr) => (
              <div key={f.title} className="ll-feature" style={arr.length % 2 && i === arr.length - 1 ? { gridColumn: '1 / -1' } : undefined}>
                <div className={`ll-tile ll-c${i % 4}`}>{f.icon}</div>
                <div>
                  <div className="ll-feature-title">{t(f.title)}</div>
                  <div className="ll-feature-desc">{t(f.desc)}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="ll-daycare-cta">
            <button className="ll-btn-primary" onClick={daycareSignup}>{t('Try it free for {n} days →', { n: DAYCARE_TRIAL_DAYS })}</button>
            <a className="ll-btn-secondary" href="/daycares" style={{ textDecoration: 'none' }}>{t('Everything for daycares →')}</a>
            <span>{t('No card needed. Unlimited rooms and staff. Always free for parents.')}</span>
          </div>
        </section>

        <Wave from="#E8F8F1" to="var(--cream)"/>

        {/* WALKTHROUGH VIDEO */}
        <section className="ll-section ll-watch" id="watch">
          <div data-id="watch-label" className={reveal('watch-label')}>
            <div className="ll-section-label">{t('Watch')}</div>
            <h2 className="ll-section-title">{t('See littleloop')} <em>{t('in about a minute.')}</em></h2>
            <p className="ll-section-desc">{t('No sound needed: the captions tell the story.')}</p>
          </div>
          <WalkthroughVideo/>
          <div className="ll-watch-links">
            <span>{t('Rather tap through it yourself?')}</span>
            <a href="/sample">{t('Sitter and parent sample →')}</a>
            <a href="/sample/daycare">{t('Daycare sample →')}</a>
          </div>
        </section>

        {/* PRICING */}
        <section className="ll-section ll-price" id="pricing">
          <div data-id="price-label" className={reveal('price-label')} style={{ textAlign: 'center' }}>
            <div className="ll-section-label">{t('Pricing')}</div>
            <h2 className="ll-section-title" style={{ textAlign: 'center' }}>{t('Simple prices,')} <em>{t('out in the open.')}</em></h2>
            <div className="ll-price-toggle" role="tablist" aria-label={t('Pricing for')}>
              <button role="tab" aria-selected={pricingFor === 'sitter'} className={pricingFor === 'sitter' ? 'on' : ''} onClick={() => setPricingFor('sitter')}>{t('Sitters & nannies')}</button>
              <button role="tab" aria-selected={pricingFor === 'daycare'} className={pricingFor === 'daycare' ? 'on' : ''} onClick={() => setPricingFor('daycare')}>{t('Daycares')}</button>
            </div>
          </div>
          <div className="ll-pricing">
            {pricingFor === 'sitter' ? (
              <>
                <div className="ll-plans wide">
                  <div className="ll-plan free">
                    <div className="ll-plan-tag">{t('Start here')}</div>
                    <div className="ll-plan-name">{t('Free')}</div>
                    <div className="ll-plan-price">$0</div>
                    <div className="ll-plan-note">{t('Up to {n} children', { n: FREE_CHILD_LIMIT })}<br/>{t('Every core feature')}</div>
                  </div>
                  {SITTER_TIERS.map(tier => (
                    <div key={tier.id} className="ll-plan">
                      <div className="ll-plan-name">{tc('plan', tier.label)}</div>
                      <div className="ll-plan-price">${tier.monthly}<span>{t('/mo')}</span></div>
                      <div className="ll-plan-note">{tier.children ? t('Up to {n} children', { n: tier.children }) : t('Unlimited children')}<br/>{t('+ recurring invoices')}</div>
                    </div>
                  ))}
                </div>
                <button className="ll-btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={onSitterSignup}>{t('Start free as a sitter')}</button>
                <div className="ll-price-perks">
                  <span>✓ {t('No card to start')}</span><span>📅 {t('Yearly: 2 months free')}</span><span>🏫 {t('Free if you also work at a littleloop daycare')}</span>
                </div>
              </>
            ) : (
              <>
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
                <button className="ll-btn-primary" style={{ width: '100%', justifyContent: 'center' }} onClick={daycareSignup}>{t('Start your {n}-day free trial', { n: DAYCARE_TRIAL_DAYS })}</button>
                <div className="ll-price-perks">
                  <span>✓ {t('No card for the trial')}</span><span>📅 {t('Yearly: 2 months free')}</span><span>👩‍🏫 {t('Staff get sitter mode free')}</span>
                </div>
              </>
            )}
            <div className="ll-pricing-note">{t('Always free for parents. Children are counted per sitter or per daycare. Cancel anytime.')}</div>
          </div>
        </section>

        <Wave from="var(--cream)" to="var(--cream-dark)"/>

        {/* FOR FAMILIES */}
        <section className="ll-section ll-family" id="for-families">
          <div data-id="family-label" className={reveal('family-label')}>
            <div className="ll-section-label">{t('For Parents')}</div>
            <h2 className="ll-section-title">{t('See their day,')}<br/><em>{t('as it happens.')}</em></h2>
            <p className="ll-section-desc">{t('When your sitter or daycare uses littleloop, you get check-in alerts, photo updates, daily reports, a live map on field trips, and simple invoices you can pay however you like. Always free for parents.')}</p>
          </div>

          <div className="ll-family-grid">
            <div data-id="family-cards" className={`ll-family-cards ${reveal('family-cards')}`}>
              {[
                ['📍', 'Live field trip map', 'See exactly where your kids are whenever your sitter takes them out.'],
                ['💛', 'Always free', 'Updates, messages, check-ins and invoices at no cost, ever.'],
                ['🛡️', 'Verified badges', 'CPR and background-check badges are confirmed by our team.'],
                ['📸', 'Little moments', 'Photos, meals, naps and milestones, right when they happen.'],
              ].map(([icon, title, desc]) => (
                <div key={title} className="ll-family-card">
                  <div className="ll-family-card-icon">{icon}</div>
                  <div className="ll-family-card-title">{t(title)}</div>
                  <div className="ll-family-card-desc">{t(desc)}</div>
                </div>
              ))}
            </div>

            <div data-id="family-desc" style={{transitionDelay:'.15s'}} className={reveal('family-desc')}>
              <img className="ll-shot" src="/screenshots/sitter-profile.png" alt={t('A verified sitter profile on littleloop')} style={{marginBottom:30}}/>
              <h3 style={{fontSize:28, fontWeight:600, color:'var(--bark)', marginBottom:22, lineHeight:1.2}}>{t('Get your sitter or daycare on littleloop')}</h3>
              {[
                { t:'Share littleloop with your sitter or daycare', d:'Sitters start free and daycares try it free, then they send you an invite.', c:'var(--sage)' },
                { t:'Accept the invite', d:'Add your kids, allergies and emergency contacts in a couple of minutes. No payment info.', c:'var(--sky)' },
                { t:'Stay in the loop', d:'Check-ins, updates, messages and invoices, all in one place.', c:'var(--mint)' },
              ].map((s, i) => (
                <div key={s.t} className="ll-step-row">
                  <div className="ll-step-dot" style={{background:s.c}}>{i + 1}</div>
                  <div>
                    <div style={{fontFamily:"'Fredoka',sans-serif", fontSize:18, fontWeight:600, color:'var(--bark)', marginBottom:2}}>{t(s.t)}</div>
                    <div style={{fontSize:15, color:'var(--muted)', lineHeight:1.6}}>{t(s.d)}</div>
                  </div>
                </div>
              ))}
              <button className="ll-btn-primary" style={{marginTop:8}} onClick={onFamilySignup}>
                {t('Create a parent account →')}
              </button>
            </div>
          </div>
        </section>

        <Wave from="var(--cream-dark)" to="var(--cream)"/>

        {/* HOW IT WORKS */}
        <section className="ll-section ll-how" id="how-it-works">
          <div data-id="how-label" className={reveal('how-label')} style={{textAlign:'center'}}>
            <div className="ll-section-label">{t('How It Works')}</div>
            <h2 className="ll-section-title" style={{textAlign:'center'}}>{t('Up and running')} <em>{t('in minutes.')}</em></h2>
          </div>
          <div className="ll-how-grid">
            {[
              { n:'1', icon:'✍️', title:'Sign up free', desc: t('Create your sitter account in a minute. No card needed, and every feature is included for up to {n} children.', { n: FREE_CHILD_LIMIT }) },
              { n:'2', icon:'💌', title:'Invite your families', desc:'Send each family an invite. They join free and add their kids, allergies and emergency contacts.' },
              { n:'3', icon:'🎈', title:'Run your day', desc:'Check kids in, post updates, share a live map on outings, and send invoices, all from your phone.' },
            ].map((s, i) => (
              <div key={s.n} className={`ll-step ${reveal('step-' + i)}`} data-id={`step-${i}`} style={{transitionDelay:`${i * .15}s`}}>
                <div className="ll-step-num">{s.n}</div>
                <div className="ll-step-icon">{s.icon}</div>
                <div className="ll-step-title">{t(s.title)}</div>
                <div className="ll-step-desc">{t(s.desc)}</div>
              </div>
            ))}
          </div>
          <div className="ll-how-sub">{t('Running a daycare?')}</div>
          <div className="ll-how-grid" style={{ marginTop: 20 }}>
            {[
              { n:'1', icon:'🏫', title:'Set up your center', desc: t('Name your daycare and add classrooms with their ages and ratios. {n} days free, no card.', { n: DAYCARE_TRIAL_DAYS }) },
              { n:'2', icon:'👩‍🏫', title:'Invite staff and families', desc:'Teachers get their own logins; families join free and fill in the enrollment packet online.' },
              { n:'3', icon:'📒', title:'Run the day', desc:'Check kids in, keep rooms in ratio, log meals and naps, and send every family their daily report.' },
            ].map((s, i) => (
              <div key={s.n} className={`ll-step ${reveal('dstep-' + i)}`} data-id={`dstep-${i}`} style={{transitionDelay:`${i * .15}s`}}>
                <div className="ll-step-num">{s.n}</div>
                <div className="ll-step-icon">{s.icon}</div>
                <div className="ll-step-title">{t(s.title)}</div>
                <div className="ll-step-desc">{t(s.desc)}</div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA BAND */}
        <section className="ll-cta-band">
          <div data-id="cta" className={reveal('cta')}>
            <h2 className="ll-cta-band-title">{t('Happy kids. Calm parents.')}<br/>{t('Easy days for you.')}</h2>
            <p className="ll-cta-band-desc">{t('Free for sitters with up to {n} children. {d} days free for daycares. Always free for parents.', { n: FREE_CHILD_LIMIT, d: DAYCARE_TRIAL_DAYS })}</p>
            <div className="ll-cta-band-actions">
              <button className="ll-btn-white" onClick={onSitterSignup}>{t('Start free as a Sitter')}</button>
              <button className="ll-btn-outline-white" onClick={daycareSignup}>{t('Try it for your daycare')}</button>
            </div>
            <p className="ll-cta-band-desc" style={{ marginTop: 18 }}>
              {t('A parent?')} <a onClick={onFamilySignup} style={{ color: 'inherit', fontWeight: 800, textDecoration: 'underline', cursor: 'pointer' }}>{t('Join free →')}</a>
            </p>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="ll-footer">
          <div className="ll-footer-brand">
            <div className="ll-nav-brand">
              <span className="ll-nav-logo"><LoopMark size={18} color="#FFC23C"/> littleloop</span>
              <span className="ll-nav-sub">{t('by Loopware Solutions')}</span>
            </div>
          </div>
          <div className="ll-footer-links">
            <a onClick={onSitterSignup}>{t('Sitter Sign Up')}</a>
            <a onClick={onFamilySignup}>{t('Parent Sign Up')}</a>
            {onDaycareSignup && <a onClick={onDaycareSignup}>{t('Daycare Sign Up')}</a>}
            <a onClick={onLogin}>{t('Sign In')}</a>
            <a href="/compare">{t('Compare')}</a>
            <a href="/privacy">{t('Privacy')}</a>
            <a href="/terms">{t('Terms')}</a>
            <a href="mailto:littleloop@loopwaresolutions.com">{t('Contact')}</a>
          </div>
          <div className="ll-footer-copy">
            <a className="ll-footer-company" href="https://loopwaresolutions.com" target="_blank" rel="noopener noreferrer">
              <img src="/loopware-mark-white.svg" alt="" width="26" height="18" />
              <span>{t('A Loopware Solutions product')}</span>
            </a>
            <span>{t('© 2026 Loopware Solutions LLC. All rights reserved.')}</span>
          </div>
        </footer>
      </div>
    </>
  );
}

// Wavy divider: the top takes the previous section's color, the wave fills with the next one.
export function Wave({ from, to }) {
  return (
    <div style={{ background: from, lineHeight: 0 }} aria-hidden="true">
      <svg className="ll-wave" viewBox="0 0 1440 60" preserveAspectRatio="none">
        <path d="M0,32 C180,64 360,0 540,24 C720,48 900,64 1080,36 C1260,8 1350,20 1440,30 L1440,60 L0,60 Z" style={{ fill: to }}/>
      </svg>
    </div>
  );
}
