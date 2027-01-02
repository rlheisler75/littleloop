// A pretend day in littleloop, for visitors (/sample) and for new sitters with no family yet.
// Everything here lives in this file's state: it never reads or writes the database, so sample
// children can't reach real check-ins, invoices, reports or plan limits. Closing it resets it.
// The cards copy the look of the real ones (families, feed, invoices, messages): when one of
// those changes, change it here too. Only show things the live app really does.
import { useEffect, useRef, useState } from 'react';
import Bg from '../../components/ui/Bg';
import LoopMark from '../../components/ui/LoopMark';
import LangToggle from '../../components/ui/LangToggle';
import SectionLabel from '../../components/ui/SectionLabel';
import { POST_TYPES } from '../../lib/constants';
import { useT, tc, dateLocale } from '../../lib/i18n';

export function isSamplePath() {
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  return p === '/sample' || p === '/demo';
}

const SITTER = 'Sam';
const PARENT = 'Alex';
const FAMILY = 'Rivera Family';
const INVOICE = { number: 'INV-1001', amount: '$585.00' };

const KIDS = [
  { id: 'emma', name: 'Emma', avatar: '🦄', color: '#8B78D4' },
  { id: 'noah', name: 'Noah', avatar: '🦖', color: '#3A9E7A' },
];

const POSTS = [
  { id: 'p4', type: 'nap',      mood: '😌', at: '2:10 PM',  kids: ['noah'],         text: 'Noah napped from 12:40 to 2:05 and woke up happy.', likes: 0 },
  { id: 'p3', type: 'meal',     mood: '😄', at: '11:45 AM', kids: ['emma', 'noah'], text: 'Lunch: turkey roll-ups, apple slices and milk. Emma asked for seconds!', likes: 1 },
  { id: 'p2', type: 'photo',    mood: '🥰', at: '10:20 AM', kids: ['emma'],         text: 'Emma painted a rainbow over our house. She wants it on your fridge.', likes: 2, photo: true },
  { id: 'p1', type: 'activity', mood: '🤩', at: '9:05 AM',  kids: ['emma', 'noah'], text: 'Story time, then we built the tallest block tower yet.', likes: 1 },
];

// What the sitter can "post" in the sample
const READY_POSTS = [
  { type: 'activity',  mood: '😄', kids: ['emma', 'noah'], text: 'Playing outside in the sunshine.' },
  { type: 'meal',      mood: '😊', kids: ['emma', 'noah'], text: 'Snack time: yogurt and blueberries.' },
  { type: 'milestone', mood: '🥰', kids: ['noah'],         text: 'Noah counted to ten all by himself!' },
];

const MESSAGES = [
  { id: 'm1', from: 'parent', at: '7:40 AM',  text: 'Good morning! Noah was up early, so he may need his nap a bit sooner.' },
  { id: 'm2', from: 'sitter', at: '7:42 AM',  text: "Thanks for telling me. I'll watch for it." },
  { id: 'm3', from: 'parent', at: '12:55 PM', text: 'I love the rainbow! I can pick them up at 5:15 today.' },
];

const title = { fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 };

// A drawing, never a photo of a child
function RainbowPainting({ label }) {
  const arcs = ['#E8553F', '#F5A623', '#F7D64A', '#3A9E7A', '#4A90D9', '#8B78D4'];
  return (
    <svg viewBox="0 0 400 210" role="img" aria-label={label} style={{ width: '100%', display: 'block', background: '#DDF0FD' }}>
      <rect y="165" width="400" height="45" fill="#A9DDB5"/>
      <circle cx="350" cy="42" r="22" fill="#FFD25E"/>
      {arcs.map((c, i) => <path key={c} d={`M${70 + i * 12} 168 A${130 - i * 12} ${130 - i * 12} 0 0 1 ${330 - i * 12} 168`} fill="none" stroke={c} strokeWidth="12" strokeLinecap="round"/>)}
      <rect x="172" y="122" width="56" height="48" rx="3" fill="#FFF6E5" stroke="#8A6A4F" strokeWidth="3"/>
      <path d="M164 124 L200 94 L236 124 Z" fill="#E8553F" stroke="#8A6A4F" strokeWidth="3" strokeLinejoin="round"/>
      <rect x="192" y="144" width="16" height="26" fill="#8B78D4"/>
      {[40, 290, 345].map(x => <g key={x}><path d={`M${x} 192 v-16`} stroke="#3A9E7A" strokeWidth="3"/><circle cx={x} cy="172" r="7" fill="#FF8FA3"/></g>)}
    </svg>
  );
}

// start: the button that leads to a real account. onStart(side) and onClose come from the page that shows it.
export default function SampleDay({ inApp = false, onStart, onClose }) {
  const t = useT();
  const [side,     setSide]     = useState(() => new URLSearchParams(window.location.search).get('side') === 'parent' ? 'parent' : 'sitter');
  const [tab,      setTab]      = useState('home');
  const [checks,   setChecks]   = useState({ emma: { in: true, at: '7:58 AM', by: SITTER }, noah: { in: true, at: '7:58 AM', by: SITTER } });
  const [posts,    setPosts]    = useState(POSTS);
  const [liked,    setLiked]    = useState({});
  const [picking,  setPicking]  = useState(false);
  const [messages, setMessages] = useState(MESSAGES);
  const [draft,    setDraft]    = useState('');
  const [paid,     setPaid]     = useState(false);
  const [note,     setNote]     = useState('');
  const nextId = useRef(1);

  useEffect(() => { window.scrollTo(0, 0); }, [side, tab]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(''), 6000);
    return () => clearTimeout(timer);
  }, [note]);

  const sitter = side === 'sitter';
  const time = at => at || t('just now');
  const day = offset => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }); };

  function pickSide(s) { setSide(s); setTab('home'); setNote(''); setPicking(false); }
  function pickTab(id) { setTab(id); setNote(''); setPicking(false); }

  function toggleCheck(kid) {
    const now = !checks[kid.id].in;
    setChecks(c => ({ ...c, [kid.id]: { in: now, at: null, by: sitter ? SITTER : PARENT } }));
    if (sitter) setNote(t(now ? '{name} is checked in. In the real app, the parents get an alert.' : '{name} is checked out. In the real app, the parents get an alert.', { name: kid.name }));
  }

  function addPost(p) {
    setPosts(list => [{ ...p, id: `new${nextId.current++}`, at: null, likes: 0 }, ...list]);
    setPicking(false);
    setNote(t('Posted! Switch to the parent view to see it there.'));
  }

  function send() {
    const text = draft.trim();
    if (!text) return;
    setMessages(list => [...list, { id: `new${nextId.current++}`, from: side, at: null, text, typed: true }]);
    setDraft('');
  }

  const NAV = [
    sitter ? { id: 'home', icon: '👨‍👩‍👧', label: 'Families' } : { id: 'home', icon: '🏠', label: 'Home' },
    { id: 'feed',     icon: '🌸', label: 'Feed' },
    { id: 'invoices', icon: '💰', label: 'Invoices' },
    { id: 'messages', icon: '💬', label: 'Messages' },
  ];

  const tips = {
    sitter: {
      home:     'Try it: tap “✓ Checked In” to check a child out.',
      feed:     'Try it: tap “+ Post” to share an update.',
      invoices: 'Try it: tap “Mark Paid”, then look at the parent view.',
      messages: 'Try it: send the family a message.',
    },
    parent: {
      home:     'This is what parents see. They always use littleloop free.',
      feed:     'Parents watch the day fill in here. Try tapping a heart.',
      invoices: 'Parents see each invoice and how to pay it.',
      messages: 'Try it: send the sitter a message.',
    },
  };

  const startLabel = inApp ? t('Add my first family') : sitter ? t('Start free as a sitter') : t('Join free as a parent');
  const start = () => onStart(side);

  const kidRows = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {KIDS.map(k => {
        const c = checks[k.id];
        return (
          <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: `${k.color}12`, borderRadius: 14, border: `1px solid ${k.color}33` }}>
            <span style={{ fontSize: 22 }}>{k.avatar}</span>
            <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{k.name}</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <button type="button" onClick={() => toggleCheck(k)}
                style={{ padding: '8px 12px', borderRadius: 10, border: 'none', background: c.in ? 'linear-gradient(135deg,#E05A5A,#B03030)' : 'linear-gradient(135deg,#3A9E7A,#2A7A5A)', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {c.in ? t('✓ Checked In') : t('⊕ Check In')}
              </button>
              <div style={{ fontSize: 10, color: 'var(--text-faint)' }}>{c.in ? t('In') : t('Out')} · {time(c.at)} · {c.by}</div>
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <Bg/>
      <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        {/* Always in view: this is a sample, and how to start for real */}
        <div style={{ position: 'sticky', top: 0, zIndex: 20, background: '#2B2D6B', color: '#fff', padding: '10px 16px' }}>
          <div style={{ maxWidth: 800, margin: '0 auto', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: '1 1 230px', fontSize: 13, lineHeight: 1.45 }}>
              <strong>{t('Sample day')}</strong> · {t('These people are made up, and nothing you tap is saved.')}
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button type="button" onClick={start} style={{ border: 'none', borderRadius: 100, padding: '9px 16px', background: '#FFD25E', color: '#22244D', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{startLabel}</button>
              <button type="button" onClick={onClose} style={{ border: '1px solid rgba(255,255,255,.5)', borderRadius: 100, padding: '8px 14px', background: 'transparent', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{t('Close')}</button>
            </div>
          </div>
        </div>

        <div style={{ padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LoopMark size={20}/><div className="logo-text" style={{ fontSize: 20 }}>littleloop</div></div>
          {!inApp && <LangToggle/>}
          <div role="group" aria-label={t('Choose a view')} style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 100, border: '1px solid var(--border)', background: 'var(--card-bg)', flex: '1 1 260px', maxWidth: 360 }}>
            {[['sitter', '🧸', 'Sitter view'], ['parent', '🏠', 'Parent view']].map(([id, icon, label]) => (
              <button key={id} type="button" aria-pressed={side === id} onClick={() => pickSide(id)}
                style={{ flex: 1, border: 'none', borderRadius: 100, padding: '8px 10px', cursor: 'pointer', fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', background: side === id ? 'var(--accent)' : 'transparent', color: side === id ? 'var(--btn-text,#fff)' : 'var(--text-dim)' }}>
                {icon} {t(label)}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg)' }}>
          {NAV.map(n => (
            <button key={n.id} type="button" className={`nav-tab ${tab === n.id ? 'active' : ''}`} aria-current={tab === n.id ? 'page' : undefined} onClick={() => pickTab(n.id)}
              style={{ background: 'none', borderTop: 'none', borderLeft: 'none', borderRight: 'none' }}>
              <span style={{ fontSize: 18 }}>{n.icon}</span><span>{t(n.label)}</span>
            </button>
          ))}
        </div>

        <div style={{ flex: 1, padding: '16px 14px 40px', maxWidth: 800, width: '100%', margin: '0 auto' }}>
          <div role="status" className={`al ${note ? 'al-s' : 'al-i'}`}>{note ? `✅ ${note}` : `👉 ${t(tips[side][tab])}`}</div>

          {tab === 'home' && sitter && (
            <>
              <div style={{ ...title, marginBottom: 16 }}>{t('Families')}</div>
              <div className="card" style={{ padding: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <div style={{ ...title, fontSize: 18 }}>{FAMILY}</div>
                  <span className="sb sb-a">✅ {t('Active')}</span>
                </div>
                <SectionLabel>{t('Children')}</SectionLabel>
                <div style={{ marginTop: 8 }}>{kidRows}</div>
              </div>
            </>
          )}

          {tab === 'home' && !sitter && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <span style={{ fontSize: 36 }}>👨‍👩‍👧‍👦</span><div style={title}>{FAMILY}</div>
              </div>
              <div className="card" style={{ padding: 18, marginBottom: 14 }}>
                <SectionLabel>{t('Children')}</SectionLabel>
                <div style={{ marginTop: 8 }}>{kidRows}</div>
              </div>
              <div className="card" style={{ padding: 18, marginBottom: 14 }}>
                <SectionLabel>{t('Latest update')}</SectionLabel>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: '8px 0 12px' }}>{t(posts[0].text)}</p>
                <button type="button" className="bg" onClick={() => pickTab('feed')}>{t('See the whole day')}</button>
              </div>
              <div className="card" style={{ padding: 18 }}>
                <SectionLabel>{t('Sitters')}</SectionLabel>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                  <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-grad)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><LoopMark size={16} color="#fff"/></div>
                  <div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{SITTER}</div>
                  <button type="button" className="bg" onClick={() => pickTab('messages')}>💬 {t('Messages')}</button>
                </div>
              </div>
            </>
          )}

          {tab === 'feed' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={title}>{t('Feed')}</div>
                {sitter && <button type="button" className="bp" aria-expanded={picking} onClick={() => setPicking(p => !p)}>{t('+ Post')}</button>}
              </div>
              {picking && (
                <div className="card" style={{ padding: 16, marginBottom: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>{t('Pick an update to post')}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {READY_POSTS.map(p => (
                      <button key={p.text} type="button" className="fc" onClick={() => addPost(p)} style={{ textAlign: 'left', fontSize: 14, color: 'var(--text)' }}>
                        {POST_TYPES.find(x => x.id === p.type).icon} {t(p.text)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {posts.map(p => {
                const type = POST_TYPES.find(x => x.id === p.type);
                const count = p.likes + (liked[p.id] ? 1 : 0);
                return (
                  <div key={p.id} className="card" style={{ padding: 0, marginBottom: 14, overflow: 'hidden' }}>
                    {p.photo && <RainbowPainting label={t("A child's painting of a rainbow over a house")}/>}
                    <div style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 12, background: 'var(--accent-grad)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><LoopMark size={14} color="#fff"/></div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ fontSize: 13, fontWeight: 600 }}>{SITTER}</span><span>{type.icon}</span><span>{p.mood}</span></div>
                          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{time(p.at)}</div>
                        </div>
                      </div>
                      <p style={{ fontSize: 14, lineHeight: 1.65, marginBottom: 10 }}>{t(p.text)}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                        {KIDS.filter(k => p.kids.includes(k.id)).map(k => <span key={k.id} className="chip" style={{ fontSize: 11 }}>{k.avatar} {k.name}</span>)}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                        {sitter
                          ? <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{count > 0 && `❤️ ${count}`}</span>
                          : <button type="button" aria-label={t('Like')} aria-pressed={!!liked[p.id]} onClick={() => setLiked(l => ({ ...l, [p.id]: !l[p.id] }))}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, color: 'var(--text-dim)', padding: '6px 10px 6px 0' }}>{liked[p.id] ? '❤️' : '🤍'} {count > 0 && count}</button>}
                        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-faint)' }}>{t(type.label)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'invoices' && (
            <>
              <div style={{ ...title, marginBottom: 16 }}>{t('Invoices')}</div>
              <div className="card" style={{ padding: '16px 18px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: 15 }}>{INVOICE.number}</span>
                      <span className={`sb ${paid ? 'sb-a' : 'sb-p'}`}>{tc('invoice', paid ? 'Paid' : 'Sent')}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{sitter ? `${FAMILY} · ` : ''}{t('Issued {date}', { date: day(0) })}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{t('Due {date}', { date: day(7) })}</div>
                  </div>
                  <div style={{ ...title, fontSize: 24 }}>{INVOICE.amount}</div>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-dim)', marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>{t('{hours} hours of care at {rate} an hour', { hours: '32.5', rate: '$18.00' })}</div>
                {sitter && (
                  <div style={{ marginTop: 12 }}>
                    <button type="button" className={paid ? 'bg' : 'bp'} onClick={() => setPaid(p => !p)}>{paid ? `↩ ${t('Unmark Paid')}` : `✅ ${t('Mark Paid')}`}</button>
                  </div>
                )}
                {!sitter && !paid && (
                  <div style={{ marginTop: 12 }}>
                    <button type="button" onClick={() => setNote(t('In the real app, this opens Venmo with the amount filled in.'))}
                      style={{ padding: '10px 16px', borderRadius: 10, background: '#0074DE', border: 'none', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                      {t('Pay {amount} with {method}', { amount: INVOICE.amount, method: 'Venmo' })}
                    </button>
                    <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 8 }}>{t('Sitters choose how they get paid: Venmo, Zelle, Cash App and more.')}</div>
                  </div>
                )}
                {!sitter && paid && <div className="al al-s" style={{ margin: '12px 0 0' }}>✅ {t('Payment Received')}</div>}
              </div>
            </>
          )}

          {tab === 'messages' && (
            <div className="card" style={{ padding: 16 }}>
              <div style={{ ...title, fontSize: 17, paddingBottom: 12, marginBottom: 12, borderBottom: '1px solid var(--border)' }}>{sitter ? `${PARENT} · ${FAMILY}` : SITTER}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {messages.map(m => {
                  const me = m.from === side;
                  return (
                    <div key={m.id} style={{ alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '82%' }}>
                      <div style={{ padding: '10px 14px', borderRadius: me ? '16px 16px 4px 16px' : '16px 16px 16px 4px', background: me ? 'var(--accent-grad)' : 'var(--input-bg)', border: me ? 'none' : '1px solid var(--border)', color: me ? 'var(--btn-text,#fff)' : 'var(--text)', fontSize: 14, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{m.typed ? m.text : t(m.text)}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-faint)', marginTop: 3, textAlign: me ? 'right' : 'left' }}>{time(m.at)}</div>
                    </div>
                  );
                })}
              </div>
              <form onSubmit={e => { e.preventDefault(); send(); }} style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <input className="fi" value={draft} maxLength={300} onChange={e => setDraft(e.target.value)} placeholder={t('Type a message…')} aria-label={t('Type a message…')} style={{ marginBottom: 0, flex: 1, minWidth: 0 }}/>
                <button type="submit" className="bp" disabled={!draft.trim()}>{t('Send')}</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
