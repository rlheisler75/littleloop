// Public daycare page, no login needed. Route: littleloop.xyz/?daycare=slug  (add &lang=es for Spanish)
// Data comes from get_public_daycare(slug), which returns only what the director chose to
// show. "Request a tour" posts to the daycare-inquiry edge function.
// Littleloop's own words are in English and Spanish (lib/i18n.js); what the daycare wrote shows as written.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import LoopMark from '../../components/ui/LoopMark';
import LangToggle from '../../components/ui/LangToggle';
import { useT, getLang } from '../../lib/i18n';
import { AGE_GROUPS, PROGRAMS, photoUrl } from './publicProfile';

function useIsMobile(bp = 760) {
  const [is, setIs] = useState(() => typeof window !== 'undefined' && window.innerWidth <= bp);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${bp}px)`);
    const h = e => setIs(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [bp]);
  return is;
}

const GRADIENTS = [
  'linear-gradient(135deg, #F5B83D 0%, #E8845C 55%, #E06C9F 100%)',
  'linear-gradient(135deg, #5DBB8A 0%, #3FB6B2 55%, #4AA3DF 100%)',
  'linear-gradient(135deg, #4AA3DF 0%, #8B78D4 60%, #E06C9F 100%)',
  'linear-gradient(135deg, #F5B83D 0%, #5DBB8A 100%)',
];
const gradientFor = name => GRADIENTS[(name || '').length % GRADIENTS.length];

function Section({ title, children }) {
  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 12 }}>{title}</h2>
      {children}
    </div>
  );
}

function Chip({ children, color }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
      background: color ? `${color}18` : 'var(--card-bg)', border: `1px solid ${color ? `${color}45` : 'var(--border)'}`, color: color || 'var(--text-dim)' }}>
      {children}
    </span>
  );
}

function TourForm({ slug, daycare }) {
  const t = useT();
  const [f, setF] = useState({ name: '', email: '', phone: '', child_age: '', start_when: '', message: '', website: '' });
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState('');
  const [done, setDone] = useState(false);
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.name.trim()) { setErr(t('Please add your name.')); return; }
    if (!f.email.trim() && !f.phone.trim()) { setErr(t('Please add an email or phone number so they can reach you.')); return; }
    setBusy(true);
    const { error } = await supabase.functions.invoke('daycare-inquiry', { body: { slug, lang: getLang(), ...f } });
    setBusy(false);
    if (error) {
      let msg = 'Could not send your request. Please try again.';
      try { msg = (await error.context?.json())?.error || msg; } catch {}
      setErr(t(msg));
      return;
    }
    setDone(true);
  }

  if (done) return (
    <div style={{ textAlign: 'center', padding: '8px 4px' }}>
      <div style={{ fontSize: 36, marginBottom: 8 }}>🎉</div>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{t('Request sent!')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55 }}>{t('{daycare} has your details and will reach out to set up a visit.', { daycare })}</div>
    </div>
  );

  return (
    <form onSubmit={submit}>
      {err && <div className="al al-e" style={{ marginBottom: 10 }}>{err}</div>}
      <label className="fl">{t('Your name')} *</label>
      <input className="fi" value={f.name} onChange={set('name')} maxLength={100} autoComplete="name"/>
      <label className="fl">{t('Email')}</label>
      <input className="fi" type="email" value={f.email} onChange={set('email')} maxLength={200} autoComplete="email"/>
      <label className="fl">{t('Phone')}</label>
      <input className="fi" type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} maxLength={40} autoComplete="tel"/>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <label className="fl">{t("Child's age")}</label>
          <input className="fi" value={f.child_age} onChange={set('child_age')} maxLength={60} placeholder={t('e.g. 18 months')}/>
        </div>
        <div>
          <label className="fl">{t('Hoping to start')}</label>
          <input className="fi" value={f.start_when} onChange={set('start_when')} maxLength={60} placeholder={t('e.g. January')}/>
        </div>
      </div>
      <label className="fl">{t('Anything else?')}</label>
      <textarea className="fi" rows={3} value={f.message} onChange={set('message')} maxLength={1000} placeholder={t('Questions, days you need, best time to call…')}/>
      {/* Honeypot: hidden from people, bots fill it in */}
      <div aria-hidden="true" style={{ position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' }}>
        <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')}/></label>
      </div>
      <button type="submit" className="bp full" disabled={busy} style={{ marginTop: 4 }}>{busy ? <Spinner size={12}/> : `📅 ${t('Request a tour')}`}</button>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8, lineHeight: 1.5, textAlign: 'center' }}>
        {t('Your details go only to {daycare}. Email or phone is needed so they can reach you.', { daycare })}
      </div>
    </form>
  );
}

const blankKid = () => ({ name: '', dob: '', room: '' });
const money = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);

function ApplyForm({ slug, daycare, rooms, fee }) {
  const t = useT();
  const [f, setF] = useState({ name: '', email: '', phone: '', second_parent_name: '', second_parent_email: '', second_parent_phone: '',
                               desired_start: '', days_needed: '', how_heard: '', message: '', website: '' });
  const [kids, setKids] = useState([blankKid()]);
  const [second, setSecond] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState('');
  const [done, setDone] = useState(false);
  const [payToken, setPayToken] = useState(null);
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const setKid = (i, patch) => setKids(ks => ks.map((k, j) => j === i ? { ...k, ...patch } : k));
  const today = new Date().toISOString().slice(0, 10);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!f.name.trim()) { setErr(t('Please add your name.')); return; }
    if (!f.email.trim()) { setErr(t('Please add your email so the daycare can confirm your application.')); return; }
    const children = kids.filter(k => k.name.trim()).map(k => ({ name: k.name.trim(), dob: k.dob || null, room: k.room || null }));
    if (!children.length) { setErr(t("Please add your child's name.")); return; }
    setBusy(true);
    const body = { slug, kind: 'application', lang: getLang(), ...f, children, ...(second ? {} : { second_parent_name: '', second_parent_email: '', second_parent_phone: '' }) };
    const { data, error } = await supabase.functions.invoke('daycare-inquiry', { body });
    setBusy(false);
    if (error) {
      let msg = 'Could not send your application. Please try again.';
      try { msg = (await error.context?.json())?.error || msg; } catch {}
      setErr(t(msg));
      return;
    }
    setPayToken(data?.payToken || null);
    setDone(true);
  }

  if (done) return (
    <div style={{ textAlign: 'center', padding: '8px 4px' }}>
      <div style={{ fontSize: 36, marginBottom: 8 }}>🎉</div>
      <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{t('Application sent!')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.55 }}>
        {t("{daycare} has your application, and we emailed you a copy. They'll be in touch about next steps.", { daycare })}
        {fee && !payToken ? ` ${t("They'll also tell you how to pay the {fee} application fee.", { fee: money(fee) })}` : ''}
      </div>
      {fee && payToken ? (
        <>
          <a className="bp full" style={{ display: 'block', marginTop: 14, textDecoration: 'none' }}
            href={`/?appfee=${payToken}${getLang() === 'es' ? '&lang=es' : ''}`}>💳 {t('Pay the {fee} application fee', { fee: money(fee) })}</a>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>{t('You can also pay later from the link in your email.')}</div>
        </>
      ) : null}
    </div>
  );

  return (
    <form onSubmit={submit}>
      {err && <div className="al al-e" style={{ marginBottom: 10 }}>{err}</div>}
      <label className="fl">{t('Your name')} *</label>
      <input className="fi" value={f.name} onChange={set('name')} maxLength={100} autoComplete="name"/>
      <label className="fl">{t('Email')} *</label>
      <input className="fi" type="email" value={f.email} onChange={set('email')} maxLength={200} autoComplete="email"/>
      <label className="fl">{t('Phone')}</label>
      <input className="fi" type="tel" inputMode="tel" value={f.phone} onChange={set('phone')} maxLength={40} autoComplete="tel"/>
      {second ? (
        <div style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 10 }}>
          <label className="fl">{t('Second parent or guardian')}</label>
          <input className="fi" value={f.second_parent_name} onChange={set('second_parent_name')} maxLength={100} placeholder={t('Name')}/>
          <input className="fi" type="email" value={f.second_parent_email} onChange={set('second_parent_email')} maxLength={200} placeholder={t('Email')}/>
          <input className="fi" type="tel" inputMode="tel" value={f.second_parent_phone} onChange={set('second_parent_phone')} maxLength={40} placeholder={t('Phone')} style={{ marginBottom: 0 }}/>
        </div>
      ) : (
        <button type="button" className="bg" style={{ fontSize: 12, padding: '5px 12px', marginBottom: 12 }} onClick={() => setSecond(true)}>+ {t('Second parent or guardian')}</button>
      )}

      <label className="fl">{t('Children')} *</label>
      {kids.map((k, i) => (
        <div key={i} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', marginBottom: 8 }}>
          <input className="fi" value={k.name} onChange={e => setKid(i, { name: e.target.value })} maxLength={60} placeholder={t("Child's name")} aria-label={t("Child's name")}/>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 3 }}>{t('Birthday (or due date)')}</div>
              <input className="fi" type="date" value={k.dob} onChange={e => setKid(i, { dob: e.target.value })} aria-label={t('Birthday')} style={{ marginBottom: 0 }}/>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 3 }}>{t('Room')}</div>
              <select className="fi" value={k.room} onChange={e => setKid(i, { room: e.target.value })} aria-label={t('Room')} style={{ marginBottom: 0 }}>
                <option value="">{t('Not sure')}</option>
                {(rooms || []).map(r => <option key={r.name} value={r.name}>{r.name}</option>)}
              </select>
            </div>
          </div>
          {kids.length > 1 && <button type="button" onClick={() => setKids(ks => ks.filter((_, j) => j !== i))}
            style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 11, cursor: 'pointer', marginTop: 6, padding: 0 }}>{t('Remove')}</button>}
        </div>
      ))}
      {kids.length < 8 && <button type="button" className="bg" style={{ fontSize: 12, padding: '5px 12px', marginBottom: 12 }} onClick={() => setKids(ks => [...ks, blankKid()])}>+ {t('Another child')}</button>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <label className="fl">{t('Start date')}</label>
          <input className="fi" type="date" min={today} value={f.desired_start} onChange={set('desired_start')}/>
        </div>
        <div>
          <label className="fl">{t('Days needed')}</label>
          <input className="fi" value={f.days_needed} onChange={set('days_needed')} maxLength={120} placeholder={t('e.g. Mon–Fri, or Tue/Thu')}/>
        </div>
      </div>
      <label className="fl">{t('How did you hear about us?')}</label>
      <input className="fi" value={f.how_heard} onChange={set('how_heard')} maxLength={200}/>
      <label className="fl">{t('Anything else?')}</label>
      <textarea className="fi" rows={3} value={f.message} onChange={set('message')} maxLength={1000} placeholder={t('Allergies, questions, anything we should know…')}/>
      <div aria-hidden="true" style={{ position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' }}>
        <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')}/></label>
      </div>
      {fee ? <div className="al al-w" style={{ marginBottom: 10, fontSize: 12 }}>{t('There is a {fee} application fee. {daycare} will tell you how to pay it.', { fee: money(fee), daycare })}</div> : null}
      <button type="submit" className="bp full" disabled={busy} style={{ marginTop: 4 }}>{busy ? <Spinner size={12}/> : `📝 ${t('Send application')}`}</button>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8, lineHeight: 1.5, textAlign: 'center' }}>
        {t("Your details go only to {daycare}. Sending this doesn't commit you to anything.", { daycare })}
      </div>
    </form>
  );
}

export default function PublicDaycareProfile({ slug }) {
  const t = useT();
  const [d,        setD]        = useState(null);
  const [loading,  setLoading]  = useState(true);
  const [viewer,   setViewer]   = useState(null);   // full-size photo
  const isMobile = useIsMobile();

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase.rpc('get_public_daycare', { p_slug: slug });
      if (!live) return;
      if (error) console.error('get_public_daycare:', error);
      setD(data || null);
      setLoading(false);
      if (data?.name) document.title = `${data.name} · littleloop`;
    })();
    return () => { live = false; };
  }, [slug]);

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Spinner size={24}/></div>
  );

  if (!d) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ textAlign: 'center', maxWidth: 340 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>🏫</div>
        <h2 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 24, marginBottom: 8 }}>{t('Daycare not found')}</h2>
        <p style={{ fontSize: 13, color: 'var(--text-faint)', lineHeight: 1.6, marginBottom: 20 }}>
          {t("This daycare's page isn't public right now, or the link may have changed.")}
        </p>
        <button className="bp" onClick={() => { window.location.href = '/'; }}>{t('Go to littleloop')}</button>
      </div>
    </div>
  );

  const ages     = AGE_GROUPS.filter(a => (d.age_groups || []).includes(a.id));
  const programs = PROGRAMS.filter(p => (d.programs || []).includes(p.id));
  const photos   = (d.photo_paths || []).map(photoUrl);
  const openings = Array.isArray(d.openings) ? d.openings : null;
  const place    = [d.city, d.state].filter(Boolean).join(', ');
  const fullAddr = d.address ? [d.address, [d.city, d.state].filter(Boolean).join(', '), d.zip].filter(Boolean).join(', ') : '';
  const hasContact = d.phone || d.email || fullAddr;

  const tourCard = d.tours_on && (
    <div className="card" style={{ padding: '18px 18px 16px', marginBottom: 16 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600, marginBottom: 4 }}>{t('Come visit')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>{t('Leave your details and {daycare} will reach out to set up a tour.', { daycare: d.name })}</div>
      <TourForm slug={d.slug} daycare={d.name}/>
    </div>
  );

  const applyCard = d.applications_on && (
    <div className="card" style={{ padding: '18px 18px 16px', marginBottom: 16 }}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 18, fontWeight: 600, marginBottom: 4 }}>{t('Apply')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
        {openings && openings.some(o => o.open === 0)
          ? t('Ready to join {daycare}? Send your application (it also puts you on the waitlist for a full room).', { daycare: d.name })
          : t('Ready to join {daycare}? Send your application.', { daycare: d.name })}
      </div>
      <ApplyForm slug={d.slug} daycare={d.name} rooms={d.rooms} fee={d.app_fee}/>
    </div>
  );

  const contactCard = hasContact && (
    <div className="card" style={{ padding: '16px 18px', marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.6px', textTransform: 'uppercase', color: 'var(--text-faint)', marginBottom: 10 }}>{t('Contact')}</div>
      {d.phone && <div style={{ fontSize: 14, marginBottom: 8 }}>📞 <a href={`tel:${d.phone.replace(/[^\d+]/g, '')}`} style={{ color: 'var(--accent)' }}>{d.phone}</a></div>}
      {d.email && <div style={{ fontSize: 14, marginBottom: 8, wordBreak: 'break-all' }}>✉️ <a href={`mailto:${d.email}`} style={{ color: 'var(--accent)' }}>{d.email}</a></div>}
      {fullAddr && <div style={{ fontSize: 14, lineHeight: 1.5 }}>📍 <a href={`https://maps.google.com/?q=${encodeURIComponent(fullAddr)}`} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>{fullAddr}</a></div>}
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', position: 'relative', zIndex: 1 }}>
      {/* Top bar */}
      <div style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--nav-bg)', backdropFilter: 'blur(16px)', borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 20px', flexWrap: 'wrap' }}>
        <a href="/" style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit' }}>
          <LoopMark size={18}/><span className="logo-text" style={{ fontSize: 18 }}>littleloop</span>
        </a>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <LangToggle/>
          {d.applications_on && <button className={d.tours_on ? 'bg' : 'bp'} style={{ fontSize: 12, padding: '8px 14px' }}
            onClick={() => document.getElementById('apply')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t('Apply')}</button>}
          {d.tours_on && <button className="bp" style={{ fontSize: 12, padding: '8px 14px' }}
            onClick={() => document.getElementById('tour')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{t('Request a tour')}</button>}
        </div>
      </div>

      {/* Banner */}
      <div style={{ height: isMobile ? 170 : 240, background: d.headline_photo_path ? `center / cover no-repeat url("${photoUrl(d.headline_photo_path)}")` : gradientFor(d.name) }}/>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: isMobile ? '0 14px 40px' : '0 24px 60px' }}>
        {/* Header */}
        <div className="card" style={{ padding: isMobile ? '18px 16px' : '22px 26px', marginTop: -48, marginBottom: 18, position: 'relative' }}>
          <h1 style={{ fontFamily: "'Fredoka',sans-serif", fontSize: isMobile ? 26 : 32, fontWeight: 600, lineHeight: 1.15, margin: '0 0 6px' }}>{d.name}</h1>
          {d.tagline && <div style={{ fontSize: 15, color: 'var(--text-dim)', marginBottom: 8 }}>{d.tagline}</div>}
          {place && <div style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 12 }}>📍 {place}</div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {d.license_number && <Chip color="#5DBB8A">🛡️ {t('Licensed')} · #{d.license_number}</Chip>}
            {d.meals_included && <Chip color="#F5B83D">🍎 {t('Meals included')}</Chip>}
            {d.subsidy_accepted && <Chip color="#4AA3DF">🤝 {t('Accepts childcare assistance')}</Chip>}
            {d.hours_text && <Chip>🕒 {d.hours_text}</Chip>}
          </div>
        </div>

        <div style={{ display: isMobile ? 'block' : 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: 22, alignItems: 'start' }}>
          {/* Main */}
          <div>
            {isMobile && <div id="tour">{tourCard}</div>}
            {isMobile && <div id="apply">{applyCard}</div>}

            {d.about && (
              <Section title={t('About us')}>
                <div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--text-dim)', whiteSpace: 'pre-wrap' }}>{d.about}</div>
              </Section>
            )}

            {ages.length > 0 && (
              <Section title={t('Ages we care for')}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{ages.map(a => <Chip key={a.id}>{a.icon} {t(a.label)}</Chip>)}</div>
              </Section>
            )}

            {programs.length > 0 && (
              <Section title={t('Programs')}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{programs.map(p => <Chip key={p.id}>{t(p.label)}</Chip>)}</div>
              </Section>
            )}

            {openings && openings.length > 0 && (
              <Section title={t('Openings')}>
                <div style={{ display: 'grid', gap: 8 }}>
                  {openings.map((o, i) => (
                    <div key={i} className="card" style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700 }}>{o.name}</div>
                        {o.age_group && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{o.age_group}</div>}
                      </div>
                      {o.open > 0
                        ? <Chip color="#5DBB8A">{o.open === 1 ? t('1 spot open') : t('{n} spots open', { n: o.open })}</Chip>
                        : <Chip color="#8A9BB0">{t('Waitlist')}</Chip>}
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {photos.length > 0 && (
              <Section title={t('Photos')}>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 3}, 1fr)`, gap: 8 }}>
                  {photos.map((u, i) => (
                    <button key={i} onClick={() => setViewer(u)} aria-label={t('Photo {n}', { n: i + 1 })}
                      style={{ padding: 0, border: 'none', borderRadius: 12, overflow: 'hidden', cursor: 'zoom-in', aspectRatio: '4 / 3', background: `center / cover no-repeat url("${u}")` }}/>
                  ))}
                </div>
              </Section>
            )}

            {d.flyer_path && (
              <Section title={t('Flyer')}>
                <img src={photoUrl(d.flyer_path)} alt={t('{daycare} flyer', { daycare: d.name })} onClick={() => setViewer(photoUrl(d.flyer_path))}
                  style={{ width: '100%', maxWidth: 480, borderRadius: 12, border: '1px solid var(--border)', cursor: 'zoom-in', display: 'block' }}/>
              </Section>
            )}

            {isMobile && contactCard}
          </div>

          {/* Sidebar */}
          {!isMobile && (
            <div style={{ position: 'sticky', top: 70 }}>
              <div id="tour">{tourCard}</div>
              <div id="apply">{applyCard}</div>
              {contactCard}
            </div>
          )}
        </div>

        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-faint)', marginTop: 30, lineHeight: 1.6 }}>
          {t('Run a daycare?')} <a href="/" style={{ color: 'var(--accent)', fontWeight: 600 }}>littleloop</a> {t('gives you a page like this, plus check-ins, daily reports and billing. Free for 30 days.')}
        </div>
      </div>

      {viewer && (
        <div onClick={() => setViewer(null)} role="dialog" aria-label={t('Photo')}
          style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, cursor: 'zoom-out' }}>
          <img src={viewer} alt="" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 10 }}/>
        </div>
      )}
    </div>
  );
}
