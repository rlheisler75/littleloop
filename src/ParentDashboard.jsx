import { useState, useEffect, useCallback } from 'react';
import LoopMark from './components/ui/LoopMark';
import { supabase } from './lib/supabase';
import { subscribeToPush } from './services/push';
import { ROLE_LABELS } from './lib/constants';
import Bg from './components/ui/Bg';
import Spinner from './components/ui/Spinner';
import SectionLabel from './components/ui/SectionLabel';
import Collapsible from './components/ui/Collapsible';
import { Confirm } from './components/ui/Modal';
import { NotificationCenter } from './features/notifications/index';
import { FamilyNameEditor, MemberProfileTab } from './features/members/MemberProfileTab';
import { CheckInButton } from './features/children/CheckInButton';
import { HoursSummaryCard } from './features/children/HoursSummaryCard';
import { CheckinHistoryModal } from './components/modals/CheckinModals';
import { WeeklyScheduleCard, OnMyWayButton } from './features/schedule/index';
import { FeedTab } from './features/feed/index';
import { MessagesTabWrapper } from './features/messages/index';
import { FamilyInvoicesTab } from './features/invoices/index';
import { FamilyIconPicker, FamilyOnboarding } from './components/modals/FamilyOnboarding';
import FindSitterModal from './components/modals/FindSitterModal';
import { LeaveReviewModal } from './components/modals/LeaveReviewModal';
import { ChildProfileModal, ChildModal } from './components/modals/ChildModal';
import MemberModal from './components/modals/MemberModal';
import { BrowseSitters } from './features/profile/index';
import SitterAvatar from './components/ui/SitterAvatar';
import ParentFollowUs from './components/FieldTrip/ParentFollowUs';
import { ParentAgreementsCard } from './features/agreements/FamilyAgreements';
import { FamilyCareInfoCard } from './features/agreements/FamilyInfo';
import { HomePlanCard } from './features/agreements/HomePlan';
import ParentDaycareCard from './features/daycare/ParentDaycareCard';
import ErrorBoundary from './components/ErrorBoundary';
import ChoresTab from './features/chores/ChoresTab';
import MealsTab from './features/chores/MealsTab';
import CalendarTab from './features/chores/CalendarTab';
import LangToggle from './components/ui/LangToggle';
import SwitchButtons from './components/ui/SwitchButtons';
import { useT, tc } from './lib/i18n';

function NewFamilySetup({ session, onComplete, onSignOut, switchTo }) {
  const t = useT();
  const [step,       setStep]       = useState(0);
  const [familyName, setFamilyName] = useState('');
  const [saving,     setSaving]     = useState(false);
  const [alert,      setAlert]      = useState(null);

  const userName = session.user.user_metadata?.name || session.user.email.split('@')[0];

  async function createFamily() {
    if (!familyName.trim()) { setAlert(t('Please enter a family name.')); return; }
    setSaving(true);
    setAlert(null);
    try {
      const { data: { session: s } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-family`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${s.access_token}`,
          },
          body: JSON.stringify({ familyName: familyName.trim(), userName }),
        }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create family');
      onComplete();
    } catch (err) {
      setAlert(t(err.message || 'Something went wrong. Please try again.'));
      setSaving(false);
    }
  }

  const progress = (step / 1) * 100;

  return (
    <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
      <div style={{ width: '100%', maxWidth: 480 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div className="leaf" style={{ marginBottom: 8 }}><LoopMark size={36}/></div>
          <div className="logo-text" style={{ fontSize: 28, marginBottom: 4 }}>littleloop</div>
          <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('Family Setup')}</div>
          <LangToggle style={{ marginTop: 10 }}/>
          {switchTo?.length > 0 && <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 8 }}><SwitchButtons items={switchTo}/></div>}
        </div>
        <div style={{ height: 3, background: 'var(--border)', borderRadius: 3, marginBottom: 28, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${progress}%`, background: 'var(--accent-grad,linear-gradient(90deg,#3A9E7A,#3A6FD4))', borderRadius: 3, transition: 'width .4s ease' }}/>
        </div>
        {alert && <div className="al al-e" style={{ marginBottom: 16 }}>{alert}</div>}
        {step === 0 && (
          <div className="card" style={{ padding: '32px 28px', textAlign: 'center' }}>
            <div style={{ fontSize: 52, marginBottom: 16 }}>&#x1F468;&#x200D;&#x1F469;&#x200D;&#x1F467;</div>
            <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 24, fontWeight: 600, marginBottom: 10 }}>{t('Welcome, {name}!', { name: userName })}</div>
            <p style={{ fontSize: 13, color: 'var(--text-faint)', lineHeight: 1.7, marginBottom: 28 }}>
              {t("littleloop connects your family with your childcare provider. Let's get your family set up.")}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 28, textAlign: 'left' }}>
              {[
                { icon: '&#x1F338;', label: 'Feed — see what your kids are up to' },
                { icon: '&#x1F4B0;', label: 'Invoices — pay your sitter directly' },
                { icon: '&#x1F7E2;', label: 'Check-ins — know when kids arrive & leave' },
                { icon: '&#x1F4AC;', label: 'Messages — chat with your sitter' },
              ].map(f => (
                <div key={f.label} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, background: 'var(--input-bg)', border: '1px solid var(--border)' }}>
                  <span style={{ fontSize: 18 }} dangerouslySetInnerHTML={{ __html: f.icon }}/>
                  <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t(f.label)}</span>
                </div>
              ))}
            </div>
            <button className="bp full" onClick={() => setStep(1)}>{t('Get started →')}</button>
          </div>
        )}
        {step === 1 && (
          <div className="card" style={{ padding: '32px 28px' }}>
            <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 4 }}>{t('Name your family')}</div>
            <p style={{ fontSize: 13, color: 'var(--text-faint)', marginBottom: 24, lineHeight: 1.6 }}>
              {t('This is how your sitter will see you; usually your last name works great.')}
            </p>
            <div style={{ marginBottom: 24 }}>
              <label className="fl">{t('Family name')}</label>
              <input
                className="fi"
                value={familyName}
                onChange={e => setFamilyName(e.target.value)}
                placeholder={t('e.g. The Heisler Family')}
                autoFocus
                onKeyDown={e => e.key === 'Enter' && !saving && familyName.trim() && createFamily()}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <button className="bg" onClick={() => setStep(0)}>← {t('Back')}</button>
              <button className="bp" onClick={createFamily} disabled={saving || !familyName.trim()}>
                {saving ? <Spinner/> : t('Create My Family \u2192')}
              </button>
            </div>
          </div>
        )}
        <div style={{ textAlign: 'center', marginTop: 20 }}>
          <button onClick={onSignOut} style={{ background: 'none', border: 'none', color: 'var(--text-faint)', fontSize: 12, cursor: 'pointer', textDecoration: 'underline' }}>
            {t('Sign out')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ParentDashboard({ session, onSignOut, switchTo = null, alsoSitter = false, onFamilyReady }) {
  const t = useT();
  const [member,   setMember]   = useState(null);
  const [daycares, setDaycares] = useState([]);   // facility_families links with facilities
  const [family,   setFamily]   = useState(null);
  const [children, setChildren] = useState([]);
  const [members,  setMembers]  = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [tab,      setTab]      = useState('home');
  const [name,     setName]     = useState(session.user.user_metadata?.name || session.user.email.split('@')[0]);
  const [unread,   setUnread]   = useState({ messages: 0, invoices: 0, feed: 0 });
  const [selectedChild,    setSelectedChild]    = useState(null);
  const [editChild,        setEditChild]        = useState(null);
  const [showAddChild,     setShowAddChild]     = useState(false);
  const [editMember,       setEditMember]       = useState(null);
  const [showAddMember,    setShowAddMember]    = useState(false);
  const [reviewTarget,     setReviewTarget]     = useState(null);
  const [showCheckinHist,  setShowCheckinHist]  = useState(false);
  const [showFindSitter,   setShowFindSitter]   = useState(false);
  const [showIconPicker,   setShowIconPicker]   = useState(false);
  const [showOnboarding,   setShowOnboarding]   = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: mem } = await supabase.from('members').select('*').eq('user_id', session.user.id).maybeSingle();
    if (!mem) { setLoading(false); return; }
    setMember(mem);
    onFamilyReady?.();
    const [{ data: fam }, { data: kids }, { data: mems }, { data: fsRows }, { data: dcRows }] = await Promise.all([
      supabase.from('families').select('*').eq('id', mem.family_id).single(),
      supabase.from('children').select('*').eq('family_id', mem.family_id),
      supabase.from('members').select('*').eq('family_id', mem.family_id),
      supabase.from('family_sitters').select('status,sitter_id,sitters(id,name,avatar_url)').eq('family_id', mem.family_id).neq('status', 'inactive'),
      supabase.from('facility_families').select('facility_id,status,created_family,facilities(id,name,phone,city,state)').eq('family_id', mem.family_id).neq('status', 'inactive'),
    ]);
    setDaycares((dcRows || []).filter(r => r.facilities));
    // A sitter the family has only *requested* isn't connected yet, so the full sitters row
    // isn't readable; fall back to their public profile for name and photo.
    const missing = (fsRows || []).filter(r => !r.sitters).map(r => r.sitter_id);
    const { data: pubs } = missing.length
      ? await supabase.from('public_sitter_profiles').select('id,name,avatar_url').in('id', missing)
      : { data: [] };
    const sittersList = (fsRows || []).map(r => {
      const s = r.sitters || (pubs || []).find(p => p.id === r.sitter_id) || { id: r.sitter_id, name: 'Sitter' };
      return { ...s, connection_status: r.status };
    });
    const famWithSitters = fam ? { ...fam, sitters_list: sittersList, sitter_name: sittersList[0]?.name || 'Sitter' } : fam;
    setFamily(famWithSitters);
    setChildren(kids || []);
    setMembers(mems || []);
    if (famWithSitters && !(kids || []).length && !sittersList.length && !(dcRows || []).length) {
      const seen = localStorage.getItem(`ll_onboarded_family_${famWithSitters.id}`);
      if (!seen) setShowOnboarding(true);
    }
    setLoading(false);
  }, [session.user.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (session?.user?.id) subscribeToPush(session.user.id); }, [session?.user?.id]);

  // A sitter invited this (existing) family; the admin decides.
  async function respondToInvite(sitterId, accept) {
    const { error } = await supabase.rpc('respond_sitter_invite', { p_family_id: family.id, p_sitter_id: sitterId, p_accept: accept });
    if (error) console.error('respond to sitter invite failed:', error);
    load();
  }

  useEffect(() => {
    if (!member || !family) return;
    const userId = session.user.id;
    // This family's messages only: a parent who is also a sitter has client conversations too.
    // The per-family "seen" time is newer than the plain one, which the sitter side uses.
    async function countMessages() {
      const since = localStorage.getItem(`ll_seen_msg_${family.id}_${userId}`) || localStorage.getItem(`ll_seen_msg_${userId}`) || '1970-01-01';
      const { count } = await supabase.from('messages').select('id,conversations!inner(family_id)', { count: 'exact', head: true })
        .eq('conversations.family_id', family.id).neq('sender_id', userId).gt('created_at', since);
      return count || 0;
    }
    async function checkUnread() {
      const lastSeenInv  = localStorage.getItem(`ll_seen_inv_${family.id}_${userId}`) || '1970-01-01';
      const lastSeenFeed = localStorage.getItem(`ll_seen_feed_${family.id}_${userId}`)|| '1970-01-01';
      const [msgCount, { count: invCount }, { count: feedCount }] = await Promise.all([
        countMessages(),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('family_id', family.id).in('status', ['sent']).gt('created_at', lastSeenInv),
        supabase.from('posts').select('id', { count: 'exact', head: true }).eq('family_id', family.id).gt('created_at', lastSeenFeed),
      ]);
      setUnread({ messages: msgCount || 0, invoices: invCount || 0, feed: feedCount || 0 });
    }
    checkUnread();
    const ch = supabase.channel('parent-unread')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async p => {
        if (p.new.sender_id === userId) return;
        const messages = await countMessages();
        setUnread(u => ({ ...u, messages }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `family_id=eq.${family?.id}` }, () => {
        setUnread(u => ({ ...u, feed: u.feed + 1 }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'invoices', filter: `family_id=eq.${family?.id}` }, () => {
        setUnread(u => ({ ...u, invoices: u.invoices + 1 }));
      })
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [member, family]);

  useEffect(() => {
    const userId = session.user.id;
    if (tab === 'messages' && family) { localStorage.setItem(`ll_seen_msg_${family.id}_${userId}`, new Date().toISOString()); setUnread(u => ({ ...u, messages: 0 })); }
    if (tab === 'invoices' && family) { localStorage.setItem(`ll_seen_inv_${family.id}_${userId}`, new Date().toISOString()); setUnread(u => ({ ...u, invoices: 0 })); }
    if (tab === 'feed' && family) { localStorage.setItem(`ll_seen_feed_${family.id}_${userId}`, new Date().toISOString()); setUnread(u => ({ ...u, feed: 0 })); }
  }, [tab, family]);

  const dismissOnboarding = useCallback(() => {
    if (family?.id) localStorage.setItem(`ll_onboarded_family_${family.id}`, '1');
    setShowOnboarding(false);
  }, [family?.id]);

  if (loading) return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}><Spinner size={32}/></div>;

  if (!member) return <><Bg/><NewFamilySetup session={session} onComplete={load} onSignOut={onSignOut} switchTo={switchTo}/></>;

  const isAdmin = member?.role === 'admin';
  const NAV = [
    { id: 'home',     icon: '&#x1F3E0;', label: 'Home',     badge: 0 },
    { id: 'feed',     icon: '&#x1F338;', label: 'Feed',     badge: unread.feed },
    ...(family && (isAdmin || member?.role === 'member') ? [
      { id: 'chores', icon: '&#x1F9F9;', label: 'Chores', badge: 0 },
      { id: 'meals',  icon: '&#x1F37D;&#xFE0F;', label: 'Menu', badge: 0 },
      { id: 'calendar', icon: '&#x1F4C5;', label: 'Calendar', badge: 0 },
    ] : []),
    { id: 'invoices', icon: '&#x1F4B0;', label: 'Invoices', badge: unread.invoices },
    { id: 'messages', icon: '&#x1F4AC;', label: 'Messages', badge: unread.messages },
    { id: 'browse',   icon: '&#x1F50D;', label: 'Browse',   badge: 0 },
    { id: 'profile',  icon: '&#x2699;&#xFE0F;', label: 'Profile', badge: 0 },
  ];

  return (
    <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '14px 20px', display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.2))', backdropFilter: 'blur(20px)', position: 'sticky', top: 0, zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LoopMark size={20}/>
          <div className="logo-text" style={{ fontSize: 20 }}>littleloop</div>
        </div>
        <div style={{ display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', justifyContent: 'flex-end', marginLeft: 'auto', alignItems: 'center', gap: 8 }}>
          <SwitchButtons items={switchTo}/>
          <NotificationCenter userId={session.user.id}/>
          <button className="bg" style={{ padding: '6px 12px', fontSize: 12 }} onClick={onSignOut}>{t('Sign out')}</button>
        </div>
      </div>
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.15))', overflowX: 'auto' }}>
        {NAV.map(n => (
          <div key={n.id} className={`nav-tab ${tab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
            <span style={{ position: 'relative', display: 'inline-block' }}>
              <span style={{ fontSize: 18 }} dangerouslySetInnerHTML={{ __html: n.icon }}/>
              {n.badge > 0 && <span style={{ position: 'absolute', top: -3, right: -5, width: 8, height: 8, borderRadius: '50%', background: '#E05A5A', boxShadow: '0 0 0 2px var(--body-bg,#0C1420)' }}/>}
            </span>
            <span>{t(n.label)}</span>
          </div>
        ))}
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 14px', maxWidth: 800, width: '100%', margin: '0 auto' }}>
        <ErrorBoundary key={tab} scope={`parent:${tab}`}>
        {tab === 'home' && (
          <div>
            {family ? (
              <>
                {family.id && <div style={{ marginBottom: 20 }}><ParentFollowUs familyId={family.id}/></div>}
                {/* The family first: its children (with check-in), care info, sitters and members */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                  <button onClick={() => setShowIconPicker(true)} style={{ fontSize: 36, background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>{family.icon || '&#x1F468;&#x200D;&#x1F469;&#x200D;&#x1F467;'}</button>
                  <div style={{ flex: 1 }}><FamilyNameEditor familyId={family.id} name={family.name} onSaved={n => setFamily(f => ({ ...f, name: n }))}/></div>
                </div>
                <Collapsible id="parent-children" title={t('Children')} summary={children.length ? `${children.length}` : null}
                  actions={isAdmin && <button className="bp" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setShowAddChild(true)}>{t('+ Add Child')}</button>}>
                  {children.length === 0
                    ? <div style={{ fontSize: 12, color: 'var(--text-faint)', fontStyle: 'italic' }}>{t('No children added yet.')}</div>
                    : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {children.map(c => (
                          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: `${c.color || '#8B78D4'}12`, borderRadius: 14, border: `1px solid ${c.color || '#8B78D4'}33` }}>
                            <button onClick={() => setSelectedChild(c)} style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: 'pointer', flex: 1, minWidth: 0, padding: 0 }}>
                              <span style={{ fontSize: 22 }}>{c.avatar || '&#x1F31F;'}</span>
                              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{c.name}</span>
                              {isAdmin && <span style={{ fontSize: 11, opacity: .4, marginLeft: 4 }} onClick={e => { e.stopPropagation(); setEditChild(c); }}>&#x270F;&#xFE0F;</span>}
                            </button>
                            {(isAdmin || member?.role === 'member' || member?.role === 'pickup') && (
                              <CheckInButton child={c} familyId={family.id} currentUserId={session.user.id} checkerName={name} isSitter={false}/>
                            )}
                          </div>
                        ))}
                      </div>
                  }
                </Collapsible>
                <FamilyCareInfoCard familyId={family.id} familyName={family.name} children={children} isAdmin={isAdmin}/>
                <HomePlanCard familyId={family.id} familyName={family.name} isParent={isAdmin || member?.role === 'member'}/>
                {(isAdmin || member?.role === 'member') && <OnMyWayButton familyId={family.id} memberId={member?.id} memberName={name}/>}
                <Collapsible id="parent-sitters" title={t('Sitters')} summary={(family.sitters_list || []).length ? `${family.sitters_list.length}` : null}
                  actions={isAdmin && <button className="bp" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => setShowFindSitter(true)}>{t('+ Find Sitter')}</button>}>
                  {(family.sitters_list || []).length === 0
                    ? <div style={{ fontSize: 12, color: 'var(--text-faint)', fontStyle: 'italic' }}>{t('No sitters connected yet.')}</div>
                    : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {family.sitters_list.map(s => (
                          <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--input-bg)', borderRadius: 12, border: '1px solid var(--border)' }}>
                            <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: 'var(--card-bg)', border: '1px solid var(--border)', flexShrink: 0 }}>
                              <SitterAvatar url={s.avatar_url} name={s.name} size={40} radius="0"/>
                            </div>
                            <div style={{ flex: 1 }}><div style={{ fontSize: 13, fontWeight: 500 }}>{s.name}</div></div>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              {s.connection_status === 'active'
                                ? <button className="bg" style={{ fontSize: 10, padding: '3px 8px' }} onClick={() => setReviewTarget({ sitterId: s.id, sitterName: s.name })}>&#x2B50; {tc('sitter', 'Review')}</button>
                                : s.connection_status === 'pending' && isAdmin
                                  ? <>
                                      <button className="bp" style={{ fontSize: 10, padding: '3px 8px' }} onClick={() => respondToInvite(s.id, true)}>{t('Accept')}</button>
                                      <button className="bg" style={{ fontSize: 10, padding: '3px 8px' }} onClick={() => respondToInvite(s.id, false)}>{t('Decline')}</button>
                                    </>
                                  : <span className="sb sb-p" style={{ fontSize: 9 }}>{s.connection_status === 'requested' ? t('Requested') : t('Pending')}</span>
                              }
                            </div>
                          </div>
                        ))}
                      </div>
                  }
                </Collapsible>
                <Collapsible id="parent-members" title={t('Family Members')} style={{ marginBottom: 24 }} summary={members.length ? `${members.length}` : null}
                  actions={isAdmin && <button className="bp" style={{ padding: '5px 12px', fontSize: 11 }} onClick={() => setShowAddMember(true)}>{t('+ Add Member')}</button>}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {members.map(m => (
                      <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'var(--card-bg)', borderRadius: 12, border: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {m.photo_url ? <img src={m.photo_url} style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'cover' }} alt={m.name}/> : <span style={{ fontSize: 22 }}>{m.avatar || '&#x1F464;'}</span>}
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 500 }}>{m.name}{m.user_id === session.user.id && <span style={{ fontSize: 10, color: 'var(--text-faint)', marginLeft: 6 }}>{t('(you)')}</span>}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{m.email}</div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          <span className={`sb sb-${m.status === 'active' ? 'a' : 'p'}`} style={{ fontSize: 9 }}>{t(ROLE_LABELS[m.role] || m.role)}</span>
                          {(isAdmin || m.user_id === session.user.id) && <button className="bg" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => setEditMember(m)}>&#x270F;&#xFE0F;</button>}
                        </div>
                      </div>
                    ))}
                  </div>
                </Collapsible>
                <ParentDaycareCard familyId={family.id} links={daycares} children={children} isAdmin={isAdmin} memberRole={member?.role} onChanged={load}/>
                <ParentAgreementsCard familyId={family.id} sitters={family.sitters_list || []} userId={session.user.id} canSign={isAdmin || member?.role === 'member'}/>
                <WeeklyScheduleCard familyId={family.id} sitterName={family.sitter_name || 'Sitter'}/>
                <HoursSummaryCard familyId={family.id} children={children} onViewHistory={() => setShowCheckinHist(true)}/>
              </>
            ) : (
              <div className="es"><div className="ic">&#x1F3E0;</div><h3>{t('No family found')}</h3><p>{t('Your account is not linked to a family yet.')}</p></div>
            )}
          </div>
        )}
        {tab === 'feed' && family && <FeedTab familyId={family.id} sitterId={null} memberId={member?.id} isSitter={false} children={children} unseenCount={0} onMarkSeen={null} sitterName={family.sitter_name || 'Sitter'} sitterNames={Object.fromEntries((family.sitters_list || []).map(s => [s.id, s.name]))} facilityNames={Object.fromEntries(daycares.map(d => [d.facility_id, d.facilities.name]))} currentUserName={name} currentUserAvatar={member?.avatar || '&#x1F464;'}/>}
        {tab === 'feed' && !family && <div className="es"><div className="ic">&#x1F338;</div><h3>{t('Not connected')}</h3><p>{t('No family connected yet.')}</p></div>}
        {tab === 'messages' && <MessagesTabWrapper currentUserId={session.user.id} member={member} family={family} memberName={name} memberAvatar={member?.avatar || '&#x1F464;'}/>}
        {tab === 'chores' && family && (isAdmin || member?.role === 'member') && <ChoresTab familyId={family.id} familyName={family.name} children={children} members={members}/>}
        {tab === 'meals' && family && (isAdmin || member?.role === 'member') && <MealsTab familyId={family.id} familyName={family.name}/>}
        {tab === 'calendar' && family && (isAdmin || member?.role === 'member') && <CalendarTab familyId={family.id} sitters={family.sitters_list}/>}
        {tab === 'invoices' && family && <FamilyInvoicesTab familyId={family.id} currentUserId={session.user.id}/>}
        {tab === 'browse' && <BrowseSitters session={session} familyId={family?.id} familyName={family?.name} onConnected={load}/>}
        {tab === 'profile' && <MemberProfileTab memberId={member?.id} userId={session.user.id} memberName={name} onNameChange={setName} alsoSitter={alsoSitter}/>}
        </ErrorBoundary>
      </div>
      <ChildProfileModal open={!!selectedChild} onClose={() => setSelectedChild(null)} child={selectedChild} sitterId={null} isParent={true}/>
      <ChildModal open={showAddChild || !!editChild} onClose={() => { setShowAddChild(false); setEditChild(null); }} familyId={family?.id} child={editChild || null} onSaved={load}/>
      <MemberModal open={showAddMember || !!editMember} onClose={() => { setShowAddMember(false); setEditMember(null); }} familyId={family?.id} familyName={family?.name} member={editMember || null} adminName={name} onSaved={load} canEditRole={isAdmin && editMember?.user_id !== session.user.id}/>
      <CheckinHistoryModal open={showCheckinHist} onClose={() => setShowCheckinHist(false)} familyId={family?.id} children={children}/>
      <FindSitterModal open={showFindSitter} onClose={() => setShowFindSitter(false)} familyId={family?.id} familyName={family?.name} onRequested={load}/>
      <FamilyIconPicker open={showIconPicker} onClose={() => setShowIconPicker(false)} familyId={family?.id} current={family?.icon || '&#x1F468;&#x200D;&#x1F469;&#x200D;&#x1F467;'} onSaved={icon => { setFamily(f => ({ ...f, icon })); setShowIconPicker(false); }}/>
      <FamilyOnboarding open={showOnboarding} onClose={dismissOnboarding} familyId={family?.id} familyName={family?.name} onDone={dismissOnboarding}/>
      {reviewTarget && <LeaveReviewModal open={!!reviewTarget} onClose={() => setReviewTarget(null)} sitterId={reviewTarget.sitterId} sitterName={reviewTarget.sitterName} familyId={family?.id} reviewerId={session.user.id} reviewerName={member?.name || name}/>}
    </div>
  );
}
