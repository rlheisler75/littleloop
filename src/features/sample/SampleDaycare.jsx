// A pretend day at a daycare, for directors looking around (/sample/daycare) and for a new daycare
// with no children enrolled yet. Like SampleDay it keeps everything in this file's state and never
// reads or writes the database. Only show things the live daycare screens really do.
import { useEffect, useRef, useState } from 'react';
import SampleShell, { sampleTitle } from './SampleShell';
import { ratioCheck } from '../daycare/api';
import { StatusPill } from '../daycare/IncidentsTab';
import { useT, dateLocale } from '../../lib/i18n';

const CENTER = 'Sunny Steps';
const FAMILY = 'Rivera Family';
const TUITION = '$185.00';

// Ratios from Missouri's chart (features/daycare/api.js MO_CHART)
const ROOMS = [
  { id: 'infants',   name: 'Infants',   color: '#E06C9F', ratio: 4,  group: 8 },
  { id: 'twos',      name: 'Twos',      color: '#F5B83D', ratio: 8,  group: 16 },
  { id: 'preschool', name: 'Preschool', color: '#4AA3DF', ratio: 10, group: 20 },
];
const KIDS = [
  { id: 'ava',  room: 'infants',   name: 'Ava',  avatar: '🐰', in: '7:35 AM' },
  { id: 'eli',  room: 'infants',   name: 'Eli',  avatar: '🐻', in: '7:50 AM' },
  { id: 'mia',  room: 'infants',   name: 'Mia',  avatar: '🦋', in: '8:05 AM' },
  { id: 'theo', room: 'infants',   name: 'Theo', avatar: '🐨', in: '8:10 AM' },
  { id: 'zoe',  room: 'infants',   name: 'Zoe',  avatar: '🌸', in: null },
  { id: 'ivy',  room: 'twos',      name: 'Ivy',  avatar: '🦊', in: '7:45 AM' },
  { id: 'max',  room: 'twos',      name: 'Max',  avatar: '🦁', in: '8:00 AM' },
  { id: 'nora', room: 'twos',      name: 'Nora', avatar: '🐼', in: '8:20 AM' },
  { id: 'emma', room: 'preschool', name: 'Emma', avatar: '🦄', in: '7:58 AM' },
  { id: 'jack', room: 'preschool', name: 'Jack', avatar: '🚀', in: '8:15 AM' },
  { id: 'owen', room: 'preschool', name: 'Owen', avatar: '🦕', in: '8:25 AM', allergy: 'Peanuts' },
  { id: 'ruby', room: 'preschool', name: 'Ruby', avatar: '⭐', in: '8:30 AM' },
];
const STAFF = { infants: ['Dana'], twos: ['Luis'], preschool: ['Kay'] };
const FLOATER = 'Joy';
const DIRECTOR = 'Pat';

const REPORT = [
  { id: 'r1', at: '7:58 AM',  icon: '👋', text: 'Arrived' },
  { id: 'r2', at: '9:10 AM',  icon: '🎨', text: 'Painted a rainbow and told a story about it' },
  { id: 'r3', at: '10:30 AM', icon: '🌳', text: 'Outside time on the playground' },
  { id: 'r4', at: '11:45 AM', icon: '🍎', text: 'Lunch: ate all of the chicken, rice and peas' },
];
// What the teacher can log for the Preschool room
const ROOM_LOGS = [
  { icon: '🍎', text: 'Snack: ate all of the crackers and cheese' },
  { icon: '🎨', text: 'Music and dancing' },
  { icon: '😴', text: 'Quiet time with books' },
];
const faint = { fontSize: 12, color: 'var(--text-dim)' };
const line = { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' };
const Chip = ({ tone, children }) => <span className={`sb ${tone === 'ok' ? 'sb-a' : tone === 'warn' ? 'sb-p' : 'sb-i'}`} style={{ flexShrink: 0 }}>{children}</span>;

export default function SampleDaycare({ inApp = false, onStart, onClose }) {
  const t = useT();
  const [side,     setSide]     = useState('staff');
  const [tab,      setTab]      = useState('today');
  const [here,     setHere]     = useState(() => Object.fromEntries(KIDS.map(k => [k.id, { in: !!k.in, at: k.in }])));
  const [staff,    setStaff]    = useState(STAFF);
  const [report,   setReport]   = useState(REPORT);
  const [logging,  setLogging]  = useState(false);
  const [dosed,    setDosed]    = useState(false);
  const [incident, setIncident] = useState('review');     // review | sent | signed, like the real ones
  const [agree,    setAgree]    = useState(false);
  const [reminded, setReminded] = useState(false);
  const [paid,     setPaid]     = useState(false);
  const [note,     setNote]     = useState('');
  const nextId = useRef(1);

  useEffect(() => { window.scrollTo(0, 0); }, [side, tab]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  const isStaff = side === 'staff';
  const go = id => { setTab(id); setNote(''); setLogging(false); };
  const pickSide = s => { setSide(s); go(s === 'staff' ? 'today' : 'daily'); };
  const day = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }); };

  const rooms = ROOMS.map(r => {
    const kids = KIDS.filter(k => k.room === r.id);
    const count = kids.filter(k => here[k.id].in).length;
    return { ...r, kids, count, check: ratioCheck(count, staff[r.id].length, r.ratio, r.group) };
  });
  const short = rooms.filter(r => !r.check.ok).length;
  const kidsIn = rooms.reduce((n, r) => n + r.count, 0);
  const floaterFree = !Object.values(staff).some(names => names.includes(FLOATER));

  function toggle(kid) {
    const now = !here[kid.id].in;
    setHere(h => ({ ...h, [kid.id]: { in: now, at: null, tapped: true } }));
    if (kid.id === 'emma') setReport(list => [...list, { id: `n${nextId.current++}`, at: null, icon: now ? '👋' : '🏡', text: now ? 'Arrived' : 'Went home' }]);
  }
  function logRoom(entry) {
    setLogging(false);
    if (here.emma.in) setReport(list => [...list, { ...entry, id: `n${nextId.current++}`, at: null }]);
    setNote(t("Logged for the room. Switch to the parent view to see it on Emma's report."));
  }

  const NAV = isStaff ? [
    { id: 'today',     icon: '🏫', label: 'Today' },
    { id: 'meds',      icon: '💊', label: 'Medications' },
    { id: 'incidents', icon: '🩹', label: 'Incidents' },
    { id: 'records',   icon: '📋', label: 'Records' },
    { id: 'billing',   icon: '💵', label: 'Billing' },
  ] : [
    { id: 'daily',     icon: '📒', label: 'Daily report' },
    { id: 'meds',      icon: '💊', label: 'Medications' },
    { id: 'incidents', icon: '🩹', label: 'Incidents' },
    { id: 'billing',   icon: '🧾', label: 'Billing' },
  ];
  const tips = {
    staff: {
      today:     'Try it: check Zoe in and watch the Infants ratio, then add Joy to the room.',
      meds:      'Try it: tap “Log dose” for Emma.',
      incidents: 'Try it: send the report to the family, then sign it in the parent view.',
      records:   'littleloop keeps track of missing and expired paperwork for you.',
      billing:   'Try it: pay the bill in the parent view, then look here again.',
    },
    parent: {
      daily:     'Emma’s parents watch her day fill in here. It’s always free for families.',
      meds:      'Parents sign the form in the app and get a notice each time a dose is given.',
      incidents: 'Parents read and sign incident reports right in the app.',
      billing:   'Parents see what they owe. They can pay online if the daycare turns that on.',
    },
  }[side][tab];

  const incidentCard = (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
        <div>
          <div style={{ ...sampleTitle, fontSize: 18 }}>🩹 Emma: {t('Injury or accident').toLowerCase()}</div>
          <div style={faint}>10:42 AM · {t('written by {name}', { name: 'Kay' })}</div>
        </div>
        <StatusPill status={incident} t={t}/>
      </div>
      {[['Where', 'Playground, near the slide'], ['What happened', 'Emma tripped while running and scraped her left knee.'], ['First aid or action taken', 'Cleaned the scrape and put on a bandage. She went right back to playing.']].map(([label, text]) => (
        <div key={label} style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-dim)' }}>{t(label)}</div>
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>{t(text)}</div>
        </div>
      ))}
      {incident === 'signed' && (
        <div style={{ padding: '8px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-dim)' }}>{t('Parent signature')}</div>
          <div style={{ fontSize: 14 }}>Alex Rivera · {t('just now')}</div>
        </div>
      )}
      {isStaff && incident === 'review' && <button type="button" className="bp" style={{ marginTop: 10 }} onClick={() => { setIncident('sent'); setNote(t('Sent. Switch to the parent view to sign it.')); }}>{t('Send to the family to sign')}</button>}
      {!isStaff && incident === 'sent' && (
        <div style={{ marginTop: 10 }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ width: 18, height: 18 }}/> {t("I've read this report about my child.")}
          </label>
          <button type="button" className="bp" disabled={!agree} onClick={() => { setIncident('signed'); setNote(t('Signed. Thank you. {daycare} can see your signature now.', { daycare: CENTER })); }}>{t('Sign as Alex Rivera')}</button>
        </div>
      )}
    </div>
  );

  return (
    <SampleShell inApp={inApp} width={960} subtitle={CENTER}
      startLabel={inApp ? t('Enroll my first family') : isStaff ? t('Start free trial') : t('Join free as a parent')}
      onStart={() => onStart(isStaff ? 'daycare' : 'parent')} onClose={onClose}
      views={[['staff', '🏫', 'Daycare view'], ['parent', '🏠', 'Parent view']]} side={side} onSide={pickSide}
      nav={NAV} tab={tab} onTab={go} tip={tips} note={note}
      other={{ href: '/sample', label: t('Care for kids on your own? See the sitter sample →') }}>

      {tab === 'today' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 10, marginBottom: 14 }}>
            {[[t('Children'), kidsIn, t('of {n} here', { n: KIDS.length })],
              [t('In rooms'), Object.values(staff).flat().length, t('of {n} staff', { n: 4 })],
              [t('Ratio'), short || '✓', short ? t('room out of ratio') : t('all in ratio'), short ? 'var(--err-text)' : 'var(--ok-text)']].map(([label, value, sub, color]) => (
              <div key={label} className="card" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-dim)' }}>{label}</div>
                <div style={{ ...sampleTitle, fontSize: 26, color: color || 'var(--text)', lineHeight: 1.2 }}>{value}</div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{sub}</div>
              </div>
            ))}
          </div>

          {!dosed && (
            <div className="card" style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, border: '1px solid rgba(224,160,60,.6)' }}>
              <span>💊</span><strong style={{ flex: 1, fontSize: 13 }}>{t('{n} due now', { n: 1 })} · {t('Medications')}</strong>
              <button type="button" className="bg" onClick={() => go('meds')}>{t('Open')}</button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(290px,100%),1fr))', gap: 14, alignItems: 'start' }}>
            {rooms.map(r => (
              <div key={r.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ height: 5, background: r.color }}/>
                <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div>
                      <div style={{ ...sampleTitle, fontSize: 18 }}>{t(r.name)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>1:{r.ratio} · {t('max {n}', { n: r.group })}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span data-room={r.id} style={{ display: 'inline-block', padding: '3px 9px', borderRadius: 20, fontSize: 11, fontWeight: 800,
                        background: !r.count ? 'var(--input-bg)' : r.check.ok ? 'rgba(58,158,122,.14)' : 'rgba(192,80,80,.14)', color: !r.count ? 'var(--text-dim)' : r.check.ok ? 'var(--ok-text)' : 'var(--err-text)' }}>
                        {!r.count ? t('Empty') : r.check.ok ? t('In ratio') : t('Needs {n} more staff', { n: r.check.short })}
                      </span>
                      <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 3 }}>{r.count === 1 ? t('1 kid') : t('{n} kids', { n: r.count })} · {t('{n} staff', { n: staff[r.id].length })}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 10 }}>
                    {staff[r.id].map(n => <span key={n} className="chip" style={{ fontSize: 11, padding: '3px 8px' }}>👤 {n}</span>)}
                    {floaterFree
                      ? <button type="button" className="bg" style={{ fontSize: 12, padding: '5px 11px' }} onClick={() => setStaff(s => ({ ...s, [r.id]: [...s[r.id], FLOATER] }))}>+ {FLOATER}</button>
                      : staff[r.id].includes(FLOATER) && <button type="button" className="bg" style={{ fontSize: 12, padding: '5px 11px' }} onClick={() => setStaff(s => ({ ...s, [r.id]: s[r.id].filter(n => n !== FLOATER) }))}>{t('Take {name} out', { name: FLOATER })}</button>}
                  </div>
                </div>
                <div style={{ padding: '6px 10px 12px' }}>
                  {r.kids.map(k => {
                    const h = here[k.id];
                    return (
                      <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 4px' }}>
                        <span style={{ fontSize: 20, opacity: h.in ? 1 : .55 }}>{k.avatar}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 700 }}>{k.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                            {h.in ? t('In {time}', { time: h.at || t('just now') }) : h.tapped ? t('Out {time}', { time: t('just now') }) : t('Not here yet')}
                            {k.allergy && <strong style={{ color: 'var(--err-text)' }}> · ⚠️ {t(k.allergy)}</strong>}
                          </div>
                        </div>
                        <button type="button" onClick={() => toggle(k)} aria-label={`${h.in ? t('Check out') : t('Check in')}: ${k.name}`}
                          style={{ padding: '7px 11px', minWidth: 84, borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700, color: '#fff', background: h.in ? 'linear-gradient(135deg,#E05A5A,#B03030)' : 'linear-gradient(135deg,#3A9E7A,#2A7A5A)' }}>
                          {h.in ? t('Check out') : t('Check in')}
                        </button>
                      </div>
                    );
                  })}
                  {r.id === 'preschool' && (
                    <div style={{ padding: '8px 4px 0' }}>
                      <button type="button" className="bg" aria-expanded={logging} onClick={() => setLogging(l => !l)}>📝 {t('Log for the room')}</button>
                      {logging && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                          {ROOM_LOGS.map(l => <button key={l.text} type="button" className="fc" style={{ textAlign: 'left', fontSize: 13, color: 'var(--text)', padding: '10px 12px' }} onClick={() => logRoom(l)}>{l.icon} {t(l.text)}</button>)}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'meds' && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ ...sampleTitle, marginBottom: 10 }}>💊 {t('Medications')}</div>
          <div style={line}>
            <strong style={{ minWidth: 70, fontSize: 13 }}>12:30 PM</strong>
            <div style={{ flex: 1, minWidth: 150 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Emma · {t('Amoxicillin')}</div>
              <div style={faint}>5 mL · {t('By mouth')} · ❄️ {t('fridge')}</div>
              {dosed && <div style={faint}>✅ {t('Given {time} by {name}', { time: t('just now'), name: 'Kay' })}</div>}
            </div>
            <Chip tone={dosed ? 'ok' : 'warn'}>{dosed ? t('Done') : t('Due now')}</Chip>
            {isStaff && !dosed && <button type="button" className="bp" onClick={() => { setDosed(true); setNote(t('Dose logged. In the real app, the parents get a notice.')); }}>{t('Log dose')}</button>}
          </div>
          {isStaff && (
            <div style={line}>
              <strong style={{ minWidth: 70, fontSize: 13 }}>8:45 AM</strong>
              <div style={{ flex: 1, minWidth: 150 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>Ruby · {t('Allergy medicine')}</div>
                <div style={faint}>2.5 mL · {t('By mouth')}</div>
                <div style={faint}>✅ {t('Given {time} by {name}', { time: '8:46 AM', name: 'Kay' })}</div>
              </div>
              <Chip tone="ok">{t('Done')}</Chip>
            </div>
          )}
          <div style={{ ...faint, paddingTop: 10, borderTop: '1px solid var(--border)' }}>{t('Emma’s form was signed in the app by Alex Rivera.')}</div>
        </div>
      )}

      {tab === 'incidents' && (!isStaff && incident === 'review'
        ? <div className="es"><div className="ic">🩹</div><h3>{t('No incident reports.')}</h3><p>{t('The director reviews a report before the family sees it. Send it from the daycare view first.')}</p></div>
        : incidentCard)}

      {tab === 'records' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 10, marginBottom: 14 }}>
            {[['Complete', '10/12', 'var(--text)'], ['Missing documents', '1', 'var(--warn-text)'], ['Expired', '1', 'var(--err-text)']].map(([label, value, color]) => (
              <div key={label} className="card" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-dim)' }}>{t(label)}</div>
                <div style={{ ...sampleTitle, fontSize: 24, color }}>{value}</div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: '8px 18px 18px' }}>
            {[['🦁', 'Max', 'Twos', 'Immunization record', 'Expired'], ['🌸', 'Zoe', 'Infants', 'Physical exam', 'Missing']].map(([icon, name, room, doc, state], i) => (
              <div key={name} style={{ ...line, borderTop: i ? line.borderTop : 'none' }}>
                <span style={{ fontSize: 22 }}>{icon}</span>
                <div style={{ flex: 1, minWidth: 130 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{name} · {t(room)}</div><div style={faint}>{t(doc)}</div></div>
                <Chip tone="warn">{t(state)}</Chip>
              </div>
            ))}
            <button type="button" className="bg" disabled={reminded} style={{ marginTop: 8 }} onClick={() => { setReminded(true); setNote(t('In the real app, this emails the family a reminder.')); }}>{reminded ? `✓ ${t('Reminder sent')}` : `✉️ ${t('Email Max’s family a reminder')}`}</button>
          </div>
        </>
      )}

      {tab === 'billing' && isStaff && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ ...sampleTitle, marginBottom: 10 }}>{t('Billing')}</div>
          {[[FAMILY, TUITION, paid], ['Chen Family', '$210.00', true], ['Brooks Family', '$240.00', true]].map(([name, amount, ok]) => (
            <div key={name} style={line}>
              <div style={{ flex: 1, minWidth: 130 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{name}</div><div style={faint}>{t('Weekly tuition')} · {amount}</div></div>
              <Chip tone={ok ? 'ok' : 'warn'}>{ok ? t('paid up') : t('{amount} due', { amount })}</Chip>
            </div>
          ))}
        </div>
      )}

      {tab === 'billing' && !isStaff && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ ...sampleTitle, marginBottom: 6 }}>🧾 {t('Billing')}</div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{paid ? '$0.00' : TUITION}</div>
          <div style={faint}>{paid ? t('Paid up. Thank you!') : t('Due by {date}', { date: day(3) })}</div>
          <div style={{ ...line, marginTop: 12 }}><div style={{ flex: 1, fontSize: 14 }}>{t('Weekly tuition')} · Emma</div><strong>{TUITION}</strong></div>
          {!paid && <button type="button" className="bp" onClick={() => { setPaid(true); setNote(t('Paid in the sample. In the real app, this opens a secure payment page.')); }}>{t('Pay {amount} online', { amount: TUITION })}</button>}
        </div>
      )}

      {tab === 'daily' && (
        <>
          <div className="card" style={{ padding: 18, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <span style={{ fontSize: 32 }}>🦄</span>
              <div style={{ flex: 1 }}><div style={sampleTitle}>{t('Emma’s day')}</div><div style={faint}>{t('Preschool')} · {CENTER}</div></div>
              <Chip tone={here.emma.in ? 'ok' : 'idle'}>{here.emma.in ? t('In') : t('Out')}</Chip>
            </div>
            {report.map(r => (
              <div key={r.id} style={{ ...line, flexWrap: 'nowrap' }}>
                <div style={{ width: 66, flexShrink: 0, fontSize: 11, color: 'var(--text-dim)' }}>{r.at || t('just now')}</div>
                <span style={{ fontSize: 18 }}>{r.icon}</span><div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{t(r.text)}</div>
              </div>
            ))}
          </div>
          {incident === 'sent' && (
            <button type="button" onClick={() => go('incidents')} className="card" style={{ width: '100%', padding: '14px 16px', textAlign: 'left', cursor: 'pointer', color: 'var(--text)', fontSize: 14, fontWeight: 700, border: '1px solid rgba(224,160,60,.6)' }}>
              🩹 {t('{n} waiting for your signature', { n: 1 })} →
            </button>
          )}
        </>
      )}
    </SampleShell>
  );
}
