import { useState, useEffect } from 'react';
import LoopMark from './components/ui/LoopMark';
import { supabase } from './lib/supabase';
import { subscribeToPush } from './services/push';
import { useSubscription } from './useSubscription';
import Bg from './components/ui/Bg';
import Spinner from './components/ui/Spinner';
import { NotificationCenter } from './features/notifications/index';
import { FamiliesTab } from './features/families/index';
import { SitterFeedWrapper } from './features/feed/index';
import { SitterInvoicesTab } from './features/invoices/index';
import { SitterMessagesWrapper } from './features/messages/index';
import { SitterProfileTab } from './features/profile/index';
import SitterOnboarding from './features/onboarding/SitterOnboarding';
import BillingTab from './BillingTab';
import ErrorBoundary from './components/ErrorBoundary';
import SitterFieldTripPanel from './components/FieldTrip/SitterFieldTripPanel';
import SitterParentMap from './components/FieldTrip/SitterParentMap';
import GettingStarted from './features/onboarding/GettingStarted';
import SampleDay from './features/sample/SampleDay';
import SwitchButtons from './components/ui/SwitchButtons';
import { useT, t } from './lib/i18n';

// Families this sitter is connected to. A sitter with their own family can also read that
// family's messages and comments, so sitter counts are limited to these.
async function loadClientFamilyIds(sitterId) {
  const { data } = await supabase.from('family_sitters').select('family_id').eq('sitter_id', sitterId).eq('status', 'active');
  return (data || []).map(r => r.family_id);
}

export default function SitterDashboard({ session, onSignOut, switchTo = null, hasFamily = false, onOpenFamily }) {
  useT();
  const sitterId = session.user.id;

  const [name,          setName]          = useState(session.user.user_metadata?.name || session.user.email.split('@')[0]);
  const [onboarded,     setOnboarded]     = useState(!!localStorage.getItem(`ll_onboarded_${sitterId}`));
  const [tab,           setTab]           = useState('families');
  const [unread,        setUnread]        = useState({ messages: 0, feed: 0, requests: 0, eta: 0 });
  const [checkedInKids, setCheckedInKids] = useState([]);
  const [familyIds,     setFamilyIds]     = useState([]);
  const [noFamilies,    setNoFamilies]    = useState(false);   // true once we know there are none yet
  const [showSample,    setShowSample]    = useState(false);
  const [inviteNow,     setInviteNow]     = useState(false);   // open the invite form after the sample

  const { status, isPro, isTrialing, isPastDue, trialDaysLeft, refresh: refreshSub } = useSubscription(session);

  // Handle ?subscribed=true redirect from Stripe
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('subscribed')) {
      window.history.replaceState({}, '', '/');
      let attempts = 0;
      const poll = setInterval(async () => {
        attempts++;
        await refreshSub();
        if (attempts >= 10) clearInterval(poll);
      }, 2000);
    }
  }, []);

  // Check onboarded flag from DB if not in localStorage
  useEffect(() => {
    if (onboarded) return;
    supabase.from('sitters').select('onboarded').eq('id', sitterId).single()
      .then(({ data }) => {
        if (data?.onboarded) {
          localStorage.setItem(`ll_onboarded_${sitterId}`, '1');
          setOnboarded(true);
        }
      });
  }, []);

  // Subscribe to push on mount
  useEffect(() => { subscribeToPush(sitterId); }, [sitterId]);

  // Unread badge counts
  useEffect(() => {
    async function countMessages(ids) {
      if (!ids.length) return 0;
      const since = localStorage.getItem(`ll_seen_msg_${sitterId}`) || '1970-01-01';
      const { count } = await supabase.from('messages').select('id,conversations!inner(family_id)', { count: 'exact', head: true })
        .in('conversations.family_id', ids).neq('sender_id', sitterId).gt('created_at', since);
      return count || 0;
    }
    async function countComments(ids) {
      if (!ids.length) return 0;
      const since = localStorage.getItem(`ll_seen_feed_comments_${sitterId}`) || '1970-01-01';
      const { count } = await supabase.from('post_comments').select('id,posts!inner(family_id)', { count: 'exact', head: true })
        .in('posts.family_id', ids).neq('author_id', sitterId).gt('created_at', since);
      return count || 0;
    }
    async function checkUnread() {
      const ids = await loadClientFamilyIds(sitterId);
      const [messages, feed, { count: reqCount }] = await Promise.all([
        countMessages(ids),
        countComments(ids),
        supabase.from('family_sitters').select('id', { count: 'exact', head: true }).eq('sitter_id', sitterId).eq('status', 'requested'),
      ]);
      setUnread({ messages, feed, requests: reqCount || 0, eta: 0 });
    }
    checkUnread();

    const ch = supabase.channel('sitter-unread')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async p => {
        if (p.new.sender_id === sitterId) return;
        const messages = await countMessages(await loadClientFamilyIds(sitterId));
        setUnread(u => ({ ...u, messages }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'post_comments' }, async p => {
        if (p.new.author_id === sitterId) return;
        const feed = await countComments(await loadClientFamilyIds(sitterId));
        setUnread(u => ({ ...u, feed }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'eta_notifications' }, async p => {
        if ((await loadClientFamilyIds(sitterId)).includes(p.new.family_id)) setUnread(u => ({ ...u, eta: u.eta + 1 }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'family_sitters' }, p => {
        if (p.new.sitter_id === sitterId && p.new.status === 'requested')
          setUnread(u => ({ ...u, requests: u.requests + 1 }));
      })
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [sitterId]);

  // Clear badges when tabs open
  useEffect(() => {
    if (tab === 'messages') {
      localStorage.setItem(`ll_seen_msg_${sitterId}`, new Date().toISOString());
      setUnread(u => ({ ...u, messages: 0 }));
    }
    if (tab === 'feed') {
      localStorage.setItem(`ll_seen_feed_comments_${sitterId}`, new Date().toISOString());
      setUnread(u => ({ ...u, feed: 0 }));
    }
    if (tab === 'families') {
      setUnread(u => ({ ...u, eta: 0 }));
    }
  }, [tab]);

  // Load all connected family IDs + checked-in children
  useEffect(() => {
    async function loadFamilyData() {
      // Get all active families for this sitter
      const { data: fsRows } = await supabase
        .from('family_sitters')
        .select('family_id')
        .eq('sitter_id', sitterId)
        .eq('status', 'active');

      const ids = (fsRows || []).map(r => r.family_id);
      setFamilyIds(ids);
      setNoFamilies(!!fsRows && !ids.length);
      if (!ids.length) { setCheckedInKids([]); return; }

      // Get all children in those families
      const { data: allKids } = await supabase
        .from('children')
        .select('id, name')
        .in('family_id', ids);

      if (!allKids?.length) { setCheckedInKids([]); return; }

      // For each child get their latest checkin status
      const checkedIn = [];
      for (const child of allKids) {
        const { data: latest } = await supabase
          .from('checkins')
          .select('status, child_id')
          .eq('child_id', child.id)
          .is('facility_id', null)   // not the daycare's check-ins
          .order('checked_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (latest?.status === 'in') {
          checkedIn.push({ child_id: child.id, children: { id: child.id, name: child.name } });
        }
      }
      setCheckedInKids(checkedIn);
    }

    loadFamilyData();

    const ch = supabase.channel(`checkin-live-${sitterId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'checkins' }, () => setTimeout(loadFamilyData, 300))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'checkins' }, () => setTimeout(loadFamilyData, 300))
      .subscribe();
    return () => supabase.removeChannel(ch);
  }, [sitterId]);


  const NAV = [
    { id: 'families', icon: '👨‍👩‍👧', label: t('Families'), badge: (unread.eta || 0) + (unread.requests || 0) },
    { id: 'feed',     icon: '🌸',      label: t('Feed'),     badge: unread.feed },
    { id: 'invoices', icon: '💰',      label: t('Invoices'), badge: 0 },
    { id: 'messages', icon: '💬',      label: t('Messages'), badge: unread.messages },
    { id: 'profile',  icon: '⚙️',      label: t('Profile'),  badge: 0 },
    { id: 'billing',  icon: '💳',      label: t('Plan'),     badge: isPastDue ? 1 : 0 },
  ];

  if (!onboarded) return (
    <>
      <Bg/>
      {switchTo?.length > 0 && (
        <div style={{ position: 'relative', zIndex: 2, display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 14px 0' }}>
          <SwitchButtons items={switchTo}/>
        </div>
      )}
      <SitterOnboarding session={session} onComplete={n => { setName(n); setOnboarded(true); }}/>
    </>
  );

  if (showSample) return (
    <SampleDay inApp onClose={() => setShowSample(false)}
      onStart={() => { setShowSample(false); setTab('families'); setInviteNow(true); }}/>
  );

  return (
    <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Header */}
      <div style={{ padding: '14px 20px', display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.2))', backdropFilter: 'blur(20px)', position: 'sticky', top: 0, zIndex: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LoopMark size={20}/>
          <div className="logo-text" style={{ fontSize: 20 }}>littleloop</div>
        </div>
        <div style={{ display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', justifyContent: 'flex-end', marginLeft: 'auto', alignItems: 'center', gap: 8 }}>
          {isTrialing && trialDaysLeft !== null && (
            <div style={{ fontSize: 11, color: '#F5A623', background: 'rgba(245,166,35,.12)', padding: '3px 10px', borderRadius: 20, fontWeight: 600 }}>
              {t('{n}d trial left', { n: trialDaysLeft })}
            </div>
          )}
          {status && !isPro && (
            <button onClick={() => setTab('billing')} style={{ fontSize: 11, color: 'var(--accent,#7BAAEE)', background: 'rgba(123,170,238,.12)', border: 'none', padding: '4px 10px', borderRadius: 20, fontWeight: 600, cursor: 'pointer' }}>
              {t('Free plan · Upgrade')}
            </button>
          )}
          <SwitchButtons items={switchTo}/>
          <NotificationCenter userId={sitterId}/>
          <button className="bg" style={{ padding: '6px 12px', fontSize: 12 }} onClick={onSignOut}>{t('Sign out')}</button>
        </div>
      </div>

      {/* Nav tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.15))', overflowX: 'auto' }}>
        {NAV.map(n => (
          <div key={n.id} className={`nav-tab ${tab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
            <span style={{ position: 'relative', display: 'inline-block' }}>
              <span style={{ fontSize: 18 }}>{n.icon}</span>
              {n.badge > 0 && <span style={{ position: 'absolute', top: -3, right: -5, width: 8, height: 8, borderRadius: '50%', background: n.id === 'billing' ? '#F5A623' : '#E05A5A', boxShadow: '0 0 0 2px var(--body-bg,#0C1420)' }}/>}
            </span>
            <span>{n.label}</span>
          </div>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 14px', maxWidth: 800, width: '100%', margin: '0 auto' }}>
        <ErrorBoundary key={tab} scope={`sitter:${tab}`}>
        {isPastDue && tab !== 'billing' && (
          <div onClick={() => setTab('billing')} style={{ cursor: 'pointer', marginBottom: 14, padding: '10px 14px', background: 'rgba(224,90,90,.1)', border: '1px solid rgba(224,90,90,.25)', borderRadius: 10, fontSize: 13, color: '#E05A5A' }}>
            ⚠️ {t("Your last payment didn't go through. Update your card to keep your plan →")}
          </div>
        )}
        {tab === 'families' && (
          <>
            {noFamilies && (
              <div className="card" style={{ padding: 18, marginBottom: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
                <div style={{ flex: '1 1 220px' }}>
                  <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 19, fontWeight: 600, marginBottom: 4 }}>{t('See a full day first')}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.5 }}>{t('Tap through a sample day as the sitter and as the parent. Nothing you do there is saved.')}</div>
                </div>
                <button className="bp" onClick={() => setShowSample(true)}>{t('See a sample day')}</button>
              </div>
            )}
            <GettingStarted sitterId={sitterId} onGoTo={setTab} />
            <div style={{ marginBottom: 20 }}>
              <SitterFieldTripPanel
                sitterId={sitterId}
                checkedInChildren={checkedInKids.map(c => c.child_id)}
                checkedInNames={checkedInKids.map(c => c.children?.name).filter(Boolean)}
              />
            </div>
            <SitterParentMap familyIds={familyIds} />
            <FamiliesTab sitterId={sitterId} sitterName={name} isPro={status ? isPro : null} onUpgrade={() => setTab('billing')} inviteNow={inviteNow} onInviteShown={() => setInviteNow(false)}/>
          </>
        )}
        {tab === 'feed'     && <SitterFeedWrapper sitterId={sitterId} sitterName={name}/>}
        {tab === 'invoices' && <SitterInvoicesTab sitterId={sitterId} sitterName={name} isPro={isPro} onUpgrade={() => setTab('billing')}/>}
        {tab === 'messages' && <SitterMessagesWrapper sitterId={sitterId} sitterName={name}/>}
        {tab === 'profile'  && <SitterProfileTab sitterId={sitterId} sitterName={name} onNameChange={setName} hasFamily={hasFamily} onOpenFamily={onOpenFamily}/>}
        {tab === 'billing'  && <BillingTab session={session} onChanged={refreshSub}/>}
        </ErrorBoundary>
      </div>
    </div>
  );
}
