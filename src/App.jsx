import { useState, useEffect } from 'react';
import LoopMark from './components/ui/LoopMark';
import { Analytics } from '@vercel/analytics/react';
import { supabase } from './lib/supabase';
import { applyTheme } from './lib/theme';
import { CSS } from './styles/global';
import { DEFAULT_THEME } from './styles/themes';
import { getPortal, getInviteToken, getSitterParam, getDaycareParam, getBrowseParam, getChoresParam, getScreenParam, getLobbyParam, getAppFeeParam, getUnsubParam, rememberRef } from './lib/utils';
import AppFeePay from './features/daycare/AppFeePay';
import OutreachUnsubscribe from './features/legal/OutreachUnsubscribe';
import Bg from './components/ui/Bg';
import Spinner from './components/ui/Spinner';
import AuthForm from './components/auth/AuthForm';
import InviteWelcome from './components/auth/InviteWelcome';
import ResetPasswordForm from './components/auth/ResetPasswordForm';
import { PublicSitterProfile, BrowseSitters } from './features/profile/index';
import SitterDashboard from './SitterDashboard';
import ParentDashboard from './ParentDashboard';
import AdminApp from './admin/AdminApp';
import DaycareDashboard from './features/daycare/DaycareDashboard';
import PublicDaycareProfile from './features/daycare/PublicDaycareProfile';
import ChoreLinkPage from './features/chores/ChoreLinkPage';
import HomeScreen from './features/chores/HomeScreen';
import LobbyScreen from './features/daycare/LobbyScreen';
import { FinishSignup } from './components/auth/GoogleSignIn';
import { syncLangFromUser } from './lib/i18n';

rememberRef(); // keep ?ref= from a referral link until signup
import LandingPage from './LandingPage';
import DaycareLanding, { isDaycareLandingPath } from './DaycareLanding';
import ComparePage, { isComparePath } from './ComparePage';
import { samplePath } from './features/sample/SampleShell';
import SampleDay from './features/sample/SampleDay';
import SampleDaycare from './features/sample/SampleDaycare';
import LegalPage, { legalPageFromPath } from './features/legal/LegalPage';

export default function App() {
  // Admin console — own auth, own app
  if (new URLSearchParams(window.location.search).has('admin')) return <><AdminApp/><Analytics /></>;

  const [session,      setSession]      = useState(undefined);
  const [userRole,     setUserRole]     = useState(null);
  const [inviteData,   setInviteData]   = useState(null);
  // ?portal=parent|sitter (e.g. from an invite email) opens straight to sign-in.
  const [authPortal,   setAuthPortal]   = useState(() => {
    const p = new URLSearchParams(window.location.search).get('portal');
    return p === 'parent' || p === 'sitter' || p === 'daycare' ? p : null;
  }); // 'sitter' | 'parent' | 'daycare' | null
  const [authMode,     setAuthMode]     = useState('login'); // 'login' | 'signup'
  // One login can have several sides: sitter, family and daycare staff. The role picked at
  // signup is the default side; the header buttons switch to the others.
  const [staffCount,   setStaffCount]   = useState(0);
  const [hasFamily,    setHasFamily]    = useState(false);
  const [hasSitter,    setHasSitter]    = useState(false);
  const [view,         setView]         = useState('home');   // 'home' (the signup role) | 'parent' | 'sitter' | 'daycare'

  const portal      = getPortal();
  const inviteToken = getInviteToken();
  const sitterParam = getSitterParam();
  const daycareParam = getDaycareParam();
  const browseParam = getBrowseParam();
  const choresParam = getChoresParam();
  const appFeeParam = getAppFeeParam();
  const unsubParam = getUnsubParam();
  const screenParam = getScreenParam();
  const lobbyParam = getLobbyParam();

  // Inject global CSS once
  useEffect(() => {
    const tag = document.createElement('style');
    tag.textContent = CSS;
    document.head.appendChild(tag);
    applyTheme(localStorage.getItem('ll_theme') || DEFAULT_THEME);
    return () => document.head.removeChild(tag);
  }, []);

  // Auth state
  useEffect(() => {
    const hash = window.location.hash;
    // Reset emails land on /reset-password#...type=recovery (vercel.json rewrites the path to the app).
    if (hash.includes('type=recovery') || window.location.pathname === '/reset-password') {
      setUserRole('__reset__');
      supabase.auth.getSession().then(({ data: { session } }) => setSession(session ?? null));
      return;
    }

    // No role = an account just made through Google: FinishSignup asks (every email account has one).
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session ?? null);
      if (session) syncLangFromUser(session.user);
      if (session) setUserRole(session.user.user_metadata?.role || '__pick__');
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session ?? null);
      if (session && event === 'SIGNED_IN') syncLangFromUser(session.user);
      // While FinishSignup is saving the role, it switches the app over itself once setup is done.
      if (session) setUserRole(prev => prev === '__pick__' && event === 'USER_UPDATED' ? prev : (session.user.user_metadata?.role || '__pick__'));
      if (event === 'PASSWORD_RECOVERY') setUserRole('__reset__');
      if (event === 'TOKEN_REFRESHED' && !session) {
        Object.keys(localStorage).filter(k => k.startsWith('sb-') || k.startsWith('ll_')).forEach(k => localStorage.removeItem(k));
        window.location.reload();
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  // Accept any daycare staff invites for this email and learn whether to offer the switch.
  const uid = session?.user?.id;
  useEffect(() => {
    setHasFamily(false); setHasSitter(false);
    if (!uid || !userRole || userRole === 'daycare' || userRole === '__reset__' || userRole === '__pick__') { setStaffCount(0); return; }
    let live = true;
    supabase.rpc('claim_staff_invites').then(({ data }) => { if (live) setStaffCount(data || 0); });
    let saved = null;
    try { saved = localStorage.getItem(`ll_view_${uid}`); } catch {}
    setView(['daycare', 'parent', 'sitter'].includes(saved) ? saved : 'home');
    Promise.all([
      supabase.from('members').select('id').eq('user_id', uid).limit(1),
      supabase.from('sitters').select('id').eq('id', uid).limit(1),
    ]).then(([mem, sit]) => {
      if (!live) return;
      const fam = !!mem.data?.length, sitter = !!sit.data?.length;
      setHasFamily(fam); setHasSitter(sitter);
      // Alerts link to /?portal=parent or sitter: open that side, once, if this person has it.
      const url = new URL(window.location.href);
      const want = url.searchParams.get('portal');
      if ((want === 'parent' && fam) || (want === 'sitter' && sitter)) {
        setView(want);
        url.searchParams.delete('portal');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    });
    return () => { live = false; };
  }, [uid, userRole]);

  const switchView = v => {
    setView(v);
    window.scrollTo(0, 0);
    // A sitter only looking at family setup comes back to the sitter side next time.
    if (v === 'parent' && userRole !== 'parent' && !hasFamily) return;
    try { localStorage.setItem(`ll_view_${uid}`, v); } catch {}
  };

  const familyReady = () => {
    setHasFamily(true);
    if (view === 'parent') try { localStorage.setItem(`ll_view_${uid}`, 'parent'); } catch {}
  };

  const signOut = () => {
    setAuthPortal(null);
    setStaffCount(0);
    setHasFamily(false);
    setHasSitter(false);
    setView('home');
    supabase.auth.signOut();
  };

  // ── Privacy / Terms: public, no sign-in needed ──
  const legalPage = legalPageFromPath();
  if (legalPage) return <><LegalPage page={legalPage}/><Analytics /></>;

  // ── Family home screen (TV/tablet): no sign-in, the private address is the key ──
  if (screenParam) return <HomeScreen token={screenParam}/>;
  if (lobbyParam) return <LobbyScreen token={lobbyParam}/>;

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (session === undefined) return (
    <>
      <Bg/>
      <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="leaf" style={{ marginBottom: 12 }}><LoopMark size={40}/></div>
          <Spinner size={20}/>
        </div>
      </div>
      <Analytics />
    </>
  );

  // ── Password reset ───────────────────────────────────────────────────────────
  if (userRole === '__reset__') return <><ResetPasswordForm/><Analytics /></>;

  // ── littleloop.xyz/daycares: the page for daycare directors ──────────────────
  if (isDaycareLandingPath() && !authPortal) return (
    <>
      <DaycareLanding
        onTrial={() => { if (session) window.location.href = '/'; else { setAuthMode('signup'); setAuthPortal('daycare'); } }}
        onLogin={() => { if (session) window.location.href = '/'; else { setAuthMode('login'); setAuthPortal('daycare'); } }}
      />
      <Analytics />
    </>
  );

  // ── littleloop.xyz/compare: every feature by role + how we compare ───────────
  if (isComparePath() && !authPortal) {
    const start = (portal, mode = 'signup') => { if (session) window.location.href = '/'; else { setAuthMode(mode); setAuthPortal(portal); } };
    return (
      <>
        <ComparePage onSitterSignup={() => start('sitter')} onFamilySignup={() => start('parent')}
          onDaycareTrial={() => start('daycare')} onLogin={() => start('sitter', 'login')}/>
        <Analytics />
      </>
    );
  }

  // ── littleloop.xyz/sample and /sample/daycare: a pretend day to tap through, no account needed ──
  const sample = samplePath();
  const Sample = sample === 'daycare' ? SampleDaycare : SampleDay;
  if (sample && !authPortal) return (
    <>
      <Sample
        onStart={side => { if (session) window.location.href = '/'; else { setAuthMode('signup'); setAuthPortal(side); } }}
        onClose={() => { window.location.href = sample === 'daycare' && !session ? '/daycares' : '/'; }}
      />
      <Analytics />
    </>
  );

  // ── Public routes — show even when logged in ─────────────────────────────────
  if (sitterParam) return <><Bg/><PublicSitterProfile username={sitterParam} session={session}/><Analytics /></>;
  if (daycareParam) return <><Bg/><PublicDaycareProfile slug={daycareParam}/><Analytics /></>;
  if (choresParam) return <><Bg/><ChoreLinkPage token={choresParam}/><Analytics /></>;
  if (appFeeParam) return <><Bg/><AppFeePay token={appFeeParam}/><Analytics /></>;
  if (unsubParam) return <><Bg/><OutreachUnsubscribe token={unsubParam}/></>;
  if (browseParam) return <><Bg/><BrowseSitters session={session} familyId={null}/><Analytics /></>;

  // ── Invite welcome page ──────────────────────────────────────────────────────
  if (inviteToken && !inviteData && !session) return (
    <><InviteWelcome token={inviteToken} onContinue={inv => setInviteData(inv)}/><Analytics /></>
  );

  // ── Auth wall ────────────────────────────────────────────────────────────────
  if (!session && (authPortal || inviteData)) return (
    <><AuthForm portal={authPortal || (inviteData ? 'parent' : portal)} inviteData={inviteData} initialMode={authMode} onBack={() => setAuthPortal(null)}/><Analytics /></>
  );

  // ── Landing page ─────────────────────────────────────────────────────────────
  if (!session) return (
    <>
      <LandingPage
        onSitterSignup={() => { setAuthMode('signup'); setAuthPortal('sitter'); }}
        onFamilySignup={() => { setAuthMode('signup'); setAuthPortal('parent'); }}
        onDaycareSignup={() => { setAuthMode('signup'); setAuthPortal('daycare'); }}
        onLogin={() => { setAuthMode('login'); setAuthPortal('sitter'); }}
      />
      <Analytics />
    </>
  );

  // ── Authenticated ────────────────────────────────────────────────────────────
  if (userRole === '__pick__') return <><FinishSignup session={session} onDone={r => setUserRole(r)} onSignOut={signOut}/><Analytics /></>;
  if (userRole === 'daycare') return <><DaycareDashboard session={session} onSignOut={signOut}/><Analytics /></>;

  const homeSide = userRole === 'parent' ? 'parent' : 'sitter';
  const side = view === 'daycare' && staffCount > 0 ? 'daycare'
    : view === 'parent' ? 'parent'
    : view === 'sitter' && (homeSide === 'sitter' || hasSitter) ? 'sitter'
    : homeSide;
  const switchTo = [
    (homeSide === 'parent' || hasFamily) && { id: 'parent',  label: '🏠 My family' },
    (homeSide === 'sitter' || hasSitter) && { id: 'sitter',  label: '🧸 Sitter' },
    staffCount > 0                       && { id: 'daycare', label: '🏫 Daycare' },
  ].filter(s => s && s.id !== side).map(s => ({ ...s, onClick: () => switchView(s.id) }));

  if (side === 'daycare') return <><DaycareDashboard session={session} onSignOut={signOut} switchTo={switchTo}/><Analytics /></>;

  if (side === 'parent') return <><Bg/><ParentDashboard session={session} onSignOut={signOut} switchTo={switchTo} alsoSitter={homeSide === 'sitter' || hasSitter} onFamilyReady={familyReady}/><Analytics /></>;

  return <><Bg/><SitterDashboard session={session} onSignOut={signOut} switchTo={switchTo} hasFamily={hasFamily} onOpenFamily={() => switchView('parent')}/><Analytics /></>;
}
