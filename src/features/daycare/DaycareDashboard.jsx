import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import LoopMark from '../../components/ui/LoopMark';
import Spinner from '../../components/ui/Spinner';
import Bg from '../../components/ui/Bg';
import ScrollRow from '../../components/ui/ScrollRow';
import { NotificationCenter } from '../notifications/index';
import FacilitySetup from './FacilitySetup';
import TodayBoard from './TodayBoard';
import SampleDaycare from '../sample/SampleDaycare';
import DaycareFamilies from './DaycareFamilies';
import DaycareFeed from './DaycareFeed';
import ClassroomsTab from './ClassroomsTab';
import StaffTab from './StaffTab';
import CenterTab from './CenterTab';
import RecordsTab from './RecordsTab';
import DailyReportsTab from './DailyReportsTab';
import IncidentsTab from './IncidentsTab';
import ResourcesTab from './ResourcesTab';
import LearningTab from './LearningTab';
import DaycareBillingTab from './DaycareBillingTab';
import OfficeTab from './OfficeTab';
import TimeClockTab from './TimeClockTab';
import KitchenTab from './KitchenTab';
import CleaningTab from './CleaningTab';
import ComplianceTab from './ComplianceTab';
import EmergencyTab from './EmergencyTab';
import TrainingTab from './TrainingTab';
import TransportTab from './TransportTab';
import MedicationsTab from './MedicationsTab';
import AttendanceTab from './AttendanceTab';
import MessagesTab from './MessagesTab';
import TeamChatTab, { loadStaffUnread } from './TeamChatTab';
import DaycarePlanCard, { trialDaysLeft } from './DaycarePlanCard';
import { loadFacilityPlan } from '../../lib/plan';
import { isManagerRole, isChildcareRole, isKitchenRole, roleLabel } from './api';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useT, t, tc } from '../../lib/i18n';
import LangToggle from '../../components/ui/LangToggle';
import SwitchButtons from '../../components/ui/SwitchButtons';

// Staff side of a daycare: one dashboard per daycare the user works at.
export default function DaycareDashboard({ session, onSignOut, switchTo = null }) {
  useT();
  const userId = session.user.id;
  const [rows,     setRows]     = useState(null);   // my active facility_staff rows with facilities
  const [current,  setCurrent]  = useState(() => { try { return localStorage.getItem(`ll_facility_${userId}`); } catch { return null; } });
  const [tab,      setTab]      = useState(() => new URLSearchParams(window.location.search).has('daycare_connect') ? 'billing' : 'today');   // back from Stripe setup
  const [plan,     setPlan]     = useState(null);   // facility_plan_summary() for the current daycare

  const load = useCallback(async () => {
    await supabase.rpc('claim_staff_invites');
    const { data, error } = await supabase.from('facility_staff')
      .select('id, role, name, facility_id, classroom_id, facilities(*)')
      .eq('user_id', userId).eq('status', 'active')
      .order('created_at');
    if (error) console.error('load daycares failed:', error);
    setRows((data || []).filter(r => r.facilities));
  }, [userId]);

  useEffect(() => { load(); }, [load]);

  const me = rows?.find(r => r.facility_id === current) || rows?.[0] || null;
  useEffect(() => {
    if (me) { try { localStorage.setItem(`ll_facility_${userId}`, me.facility_id); } catch {} }
  }, [me?.facility_id, userId]);

  const loadPlan = useCallback(async () => {
    if (me?.facility_id) setPlan(await loadFacilityPlan(me.facility_id));
  }, [me?.facility_id]);
  useEffect(() => { setPlan(null); loadPlan(); }, [loadPlan]);

  // Unread team chats, for the tab badge (every 60 s while the page is visible)
  const [showSample, setShowSample] = useState(false);   // the pretend day, offered until a child is enrolled
  const [chatUnread, setChatUnread] = useState(0);
  const loadChatUnread = useCallback(async () => {
    if (me?.facility_id) setChatUnread(await loadStaffUnread(me.facility_id));
  }, [me?.facility_id]);
  useEffect(() => {
    loadChatUnread();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') loadChatUnread(); }, 60000);
    return () => clearInterval(timer);
  }, [loadChatUnread]);

  if (rows === null) return (
    <><Bg/><div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Spinner size={28}/></div></>
  );

  if (!me) return (
    <><Bg/><FacilitySetup session={session} onSignOut={onSignOut} onRecheck={load}
      onCreated={id => { setCurrent(id); setTab('today'); load(); }}/></>
  );

  if (showSample) return <SampleDaycare inApp onClose={() => setShowSample(false)} onStart={() => { setShowSample(false); setTab('families'); }}/>;

  const facility  = me.facilities;
  const manager   = isManagerRole(me.role);
  const director  = me.role === 'director';
  const myName    = me.name || session.user.user_metadata?.name || session.user.email.split('@')[0];

  // A cook or housekeeper sees only their own tools; childcare staff see the full daycare
  const NAV = !isChildcareRole(me.role) ? [
    ...(isKitchenRole(me.role) ? [{ id: 'kitchen', icon: '🍎', label: 'Kitchen' }] : []),
    { id: 'cleaning',   icon: '🧽', label: 'Cleaning' },
    { id: 'compliance', icon: '🛡️', label: 'Compliance' },
    { id: 'training',   icon: '🎓', label: 'Training' },
    { id: 'clock',      icon: '⏱️', label: 'Clock' },
    { id: 'team',       icon: '🗨️', label: 'Team chat' },
    { id: 'center',     icon: '⚙️', label: 'Center' },
  ] : [
    { id: 'today',      icon: '🏫', label: 'Today' },
    { id: 'attendance', icon: '🕒', label: 'Attendance' },
    { id: 'clock',      icon: '⏱️', label: 'Clock' },
    { id: 'daily',      icon: '📒', label: 'Daily' },
    { id: 'incidents',  icon: '🩹', label: 'Incidents' },
    { id: 'meds',       icon: '💊', label: 'Medications' },
    { id: 'learning',   icon: '🌱', label: 'Learning' },
    { id: 'kitchen',    icon: '🍎', label: 'Kitchen' },
    { id: 'cleaning',   icon: '🧽', label: 'Cleaning' },
    { id: 'compliance', icon: '🛡️', label: 'Compliance' },
    { id: 'training',   icon: '🎓', label: 'Training' },
    { id: 'emergency',  icon: '🚨', label: 'Emergency' },
    { id: 'transport',  icon: '🚐', label: 'Transport' },
    { id: 'families',   icon: '👨‍👩‍👧', label: 'Families' },
    { id: 'feed',       icon: '🌸', label: 'Updates' },
    { id: 'messages',   icon: '💬', label: 'Messages' },
    { id: 'team',       icon: '🗨️', label: 'Team chat' },
    { id: 'resources',  icon: '📚', label: 'Resources' },
    ...(manager ? [
      { id: 'billing',    icon: '💵', label: 'Billing' },
      { id: 'office',     icon: '🗂️', label: 'Office' },
      { id: 'records',    icon: '📋', label: 'Records' },
      { id: 'classrooms', icon: '🧸', label: 'Rooms' },
      { id: 'staff',      icon: '👥', label: 'Staff' },
    ] : []),
    { id: 'center',     icon: '⚙️', label: 'Center' },
  ];
  const activeTab = NAV.some(n => n.id === tab) ? tab : NAV[0].id;
  const props = { facility, facilityId: facility.id, me, myName, manager, director, userId, onFacilityChanged: load,
                  session, plan, onPlanChanged: loadPlan };
  const locked = plan && !plan.good_standing;          // trial over and no plan
  const daysLeft = trialDaysLeft(plan);

  return (
    <>
      <Bg/>
      <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '12px 16px', display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.2))', backdropFilter: 'blur(20px)', position: 'sticky', top: 0, zIndex: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <LoopMark size={20}/>
            <div style={{ minWidth: 0 }}>
              <div className="logo-text" style={{ fontSize: 18, lineHeight: 1.1 }}>littleloop</div>
              {rows.length > 1 ? (
                <select value={facility.id} onChange={e => setCurrent(e.target.value)} aria-label={t('Daycare')}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-dim)', fontSize: 12, fontWeight: 700, padding: 0, maxWidth: 200 }}>
                  {rows.map(r => <option key={r.facility_id} value={r.facility_id}>{r.facilities.name}</option>)}
                </select>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--text-dim)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }}>
                  {facility.name} · {t(roleLabel(me.role))}
                </div>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: switchTo?.length ? 'wrap' : 'nowrap', justifyContent: 'flex-end', marginLeft: 'auto', alignItems: 'center', gap: 8, flexShrink: switchTo?.length ? 1 : 0 }}>
            <LangToggle/>
            <SwitchButtons items={switchTo}/>
            <NotificationCenter userId={userId}/>
            <button className="bg" style={{ padding: '6px 12px', fontSize: 12 }} onClick={onSignOut}>{t('Sign out')}</button>
          </div>
        </div>

        <ScrollRow className="nav-tabs-scroll" activeKey={activeTab}
          outerStyle={{ borderBottom: '1px solid var(--border)', background: 'var(--nav-bg,rgba(0,0,0,.15))' }}
          style={{ display: 'flex', overflowX: 'auto' }}>
          {NAV.map(n => (
            <div key={n.id} className={`nav-tab ${activeTab === n.id ? 'active' : ''}`} onClick={() => setTab(n.id)}>
              <span style={{ fontSize: 18 }}>{n.icon}</span>
              <span>{tc('tab', n.label)}{n.id === 'team' && chatUnread > 0 && (
                <span aria-label={t('{n} unread', { n: chatUnread })} style={{ marginLeft: 4, background: 'var(--accent)', color: '#fff', borderRadius: 10, padding: '0 6px', fontSize: 10, fontWeight: 800 }}>{chatUnread}</span>
              )}</span>
            </div>
          ))}
        </ScrollRow>

        <div style={{ flex: 1, padding: '16px 14px', maxWidth: 960, width: '100%', margin: '0 auto' }}>
          {!locked && manager && daysLeft != null && daysLeft <= 7 && activeTab !== 'center' && (
            <div className="al al-w" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span>{daysLeft === 1 ? t('Your free trial ends in 1 day. Choose a plan so nothing stops.') : t('Your free trial ends in {n} days. Choose a plan so nothing stops.', { n: daysLeft })}</span>
              <button className="bp" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setTab('center')}>{t('See plans')}</button>
            </div>
          )}
          <ErrorBoundary key={activeTab} scope={`daycare:${activeTab}`}>
          {locked ? (
            manager
              ? <div style={{ maxWidth: 640, margin: '0 auto' }}><DaycarePlanCard session={session} facility={facility} plan={plan} onChanged={loadPlan}/></div>
              : <div className="es"><div className="ic">🏫</div><h3>{t("{name}'s free trial has ended", { name: facility.name })}</h3>
                  <p>{t('Your director or office needs to choose a plan before the daycare tools open again. Everything is saved.')}</p></div>
          ) : <>
          {activeTab === 'today'      && <TodayBoard {...props} onGoTo={setTab} onSample={() => setShowSample(true)}/>}
          {activeTab === 'clock'      && <TimeClockTab {...props}/>}
          {activeTab === 'daily'      && <DailyReportsTab {...props}/>}
          {activeTab === 'incidents'  && <IncidentsTab {...props}/>}
          {activeTab === 'meds'       && <MedicationsTab {...props}/>}
          {activeTab === 'learning'   && <LearningTab {...props}/>}
          {activeTab === 'kitchen'    && <KitchenTab {...props}/>}
          {activeTab === 'cleaning'   && <CleaningTab {...props}/>}
          {activeTab === 'compliance' && <ComplianceTab {...props} onGoTo={setTab}/>}
          {activeTab === 'emergency' && <EmergencyTab {...props}/>}
          {activeTab === 'training'   && <TrainingTab {...props}/>}
          {activeTab === 'transport'  && <TransportTab {...props}/>}
          {activeTab === 'attendance' && <AttendanceTab {...props}/>}
          {activeTab === 'resources'  && <ResourcesTab {...props}/>}
          {activeTab === 'families'   && <DaycareFamilies {...props}/>}
          {activeTab === 'feed'       && <DaycareFeed {...props}/>}
          {activeTab === 'messages'   && <MessagesTab {...props}/>}
          {activeTab === 'team'       && <TeamChatTab {...props} onUnreadChanged={loadChatUnread}/>}
          {activeTab === 'billing'    && <DaycareBillingTab {...props}/>}
          {activeTab === 'office'     && <OfficeTab {...props}/>}
          {activeTab === 'records'    && <RecordsTab {...props}/>}
          {activeTab === 'classrooms' && <ClassroomsTab {...props}/>}
          {activeTab === 'staff'      && <StaffTab {...props}/>}
          {activeTab === 'center'     && <CenterTab {...props}/>}
          </>}
          </ErrorBoundary>
        </div>
      </div>
    </>
  );
}
