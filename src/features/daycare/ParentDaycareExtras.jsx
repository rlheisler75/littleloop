import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import ParentCheckin, { useParentCheckinInfo } from './ParentCheckin';
import { useParentMessaging, ParentMessages, ParentAnnouncements, ReportResponse } from './ParentMessaging';
import { Modal } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import DailyReportView from './DailyReportView';
import ResourceList from './ResourceList';
import { StatusPill } from './IncidentsTab';
import { loadCareLogs, loadDailyReports, clock } from './care';
import { incidentKind, toldHowLabel, when, printIncident } from './incidents';
import { loadResources } from './resources';
import { localDate, addDays, fmtStamp } from './enrollment';
import { errText } from './api';
import { useT, t as tr, locale } from '../../lib/i18n';
import { LessonPlanWeek } from './LessonPlans';
import { ReportCardView } from './ReportCards';
import { weekStart, weekText, childName, printReportCard } from './learning';
import { money, longDate, periodText, entryLabel, printStatement, printTaxStatement } from './billing';
import { payCall, takeParams } from './payments';
import { MEALS, conflictsFor, dayLabel, weekDays } from './kitchen';
import { WeeklyView } from './WeeklyOverview';
import ParentMedications from './ParentMedications';
import { EntryCard } from './Portfolios';
import { loadStandards, photoUrls, printPortfolio, printWeeklyOverview } from './standards';

// Parent home, under a connected daycare: the day's report, incident reports to sign, the
// week's lesson plan, report cards, and the daycare's resources. Daily reports and incidents are for parents (admin/member);
// resources are for everyone in the family.
export default function ParentDaycareExtras({ facility, kids, memberRole }) {
  const t = useT();
  const isParent = memberRole === 'admin' || memberRole === 'member';
  const canPickup = isParent || memberRole === 'pickup';
  const checkInfo = useParentCheckinInfo(facility.id, canPickup && kids.length > 0);
  const [msg, reloadMsg] = useParentMessaging(facility.id, kids[0]?.family_id, isParent && kids.length > 0);
  const [counts, setCounts] = useState(null);   // { logs, sent, toSign, incidents, resources, rooms, plans, cards, unread }
  const [open,   setOpen]   = useState(null);   // 'daily' | 'incidents' | 'plans' | 'reports' | 'resources'
  const [payReturn] = useState(() => {          // back from paying on Stripe
    const q = new URLSearchParams(window.location.search);
    return q.get('daycare') === facility.id && (q.get('daycare_paid') || q.get('daycare_pay'))
      ? { paid: q.get('daycare_paid'), canceled: q.get('daycare_pay') === 'canceled' } : null;
  });
  useEffect(() => { if (payReturn) { takeParams(['daycare_paid', 'daycare_pay', 'daycare']); setOpen('billing'); } }, [payReturn]);
  const kidIds = kids.map(k => k.id).join(',');

  const load = useCallback(async () => {
    const ids = kidIds ? kidIds.split(',') : [];
    const familyId = kids[0]?.family_id || null;
    const [care, reps, { data: inc }, res, { data: en }, { data: cards }, { data: bill }, { data: lastSt }, { data: weeks }, { count: entryCount }] = await Promise.all([
      isParent && ids.length ? loadCareLogs(facility.id, localDate(), ids) : {},
      isParent && ids.length ? loadDailyReports(facility.id, localDate(), ids) : {},
      isParent && ids.length ? supabase.from('incident_reports').select('id, status').eq('facility_id', facility.id).in('child_id', ids) : { data: [] },
      loadResources(facility.id),
      ids.length ? supabase.from('facility_enrollments').select('child_id, classroom_id, classrooms(name)').eq('facility_id', facility.id).eq('status', 'active').in('child_id', ids) : { data: [] },
      isParent && ids.length ? supabase.from('report_cards').select('id, parent_seen_at').eq('facility_id', facility.id).in('child_id', ids) : { data: [] },
      isParent && familyId ? supabase.from('daycare_ledger').select('kind, amount').eq('facility_id', facility.id).eq('family_id', familyId).eq('payer', 'family').is('voided_at', null) : { data: [] },
      isParent && familyId ? supabase.from('daycare_statements').select('due_date, balance_due').eq('facility_id', facility.id).eq('family_id', familyId).order('number', { ascending: false }).limit(1).maybeSingle() : { data: null },
      isParent && ids.length ? supabase.from('weekly_overviews').select('id, parent_seen_at').eq('facility_id', facility.id).eq('status', 'sent').in('child_id', ids) : { data: [] },
      isParent && ids.length ? supabase.from('portfolio_entries').select('id', { count: 'exact', head: true }).eq('facility_id', facility.id).eq('shared', true).in('child_id', ids) : { count: 0 },
    ]);
    const rooms = [...new Map((en || []).filter(e => e.classroom_id).map(e => [e.classroom_id, { id: e.classroom_id, name: e.classrooms?.name || 'Classroom' }])).values()];
    // The kitchen's menu, once it shares the week (families can't read unshared weeks)
    const [{ data: menuWeek }, { data: todayMenus }] = await Promise.all([
      supabase.from('daycare_menu_weeks').select('week_start').eq('facility_id', facility.id).eq('week_start', weekStart()).not('shared_at', 'is', null).maybeSingle(),
      supabase.from('daycare_menus').select('meal, foods').eq('facility_id', facility.id).eq('day', localDate()),
    ]);
    const { data: meds } = isParent && ids.length
      ? await supabase.from('daycare_med_permissions').select('status, end_on').eq('facility_id', facility.id).in('child_id', ids).neq('status', 'stopped').gte('end_on', localDate())
      : { data: [] };
    const { data: plans } = rooms.length
      ? await supabase.from('lesson_plans').select('id, classroom_id, theme').in('classroom_id', rooms.map(r => r.id)).eq('week_start', weekStart()).eq('status', 'published')
      : { data: [] };
    setCounts({
      logs: Object.values(care).reduce((s, l) => s + l.length, 0),
      sent: Object.values(reps).filter(r => r.sent_at).length,
      toSign: (inc || []).filter(r => r.status === 'sent').length,
      incidents: (inc || []).length,
      resources: res.filter(r => r.published).length,
      rooms, plans: plans || [],
      menu: menuWeek ? { today: todayMenus || [] } : null,
      cards: (cards || []).length, unread: (cards || []).filter(c => !c.parent_seen_at).length,
      weeks: (weeks || []).length, newWeeks: (weeks || []).filter(w => !w.parent_seen_at).length,
      entries: entryCount || 0,
      meds: { active: (meds || []).filter(m => m.status === 'active').length, pending: (meds || []).filter(m => m.status === 'pending').length },
      billing: (bill || []).length || lastSt ? { balance: (bill || []).reduce((s, e) => s + (e.kind === 'charge' ? 1 : -1) * Number(e.amount), 0), due: lastSt?.due_date || null } : null,
    });
  }, [facility.id, kidIds, isParent]);

  useEffect(() => { load(); }, [load]);

  if (!counts) return null;
  const n = (one, many, count, v = {}) => t(count === 1 ? one : many, { n: count, ...v });   // singular/plural
  const fac = facility.name;
  const rows = [
    canPickup && kids.length > 0 && checkInfo && (checkInfo.enabled || (checkInfo.kiosk_on && isParent)) && {
      id: 'checkin', icon: '🚪', title: checkInfo.enabled ? t('Check in / out') : t('Kiosk PIN'), action: t('Open'),
      sub: checkInfo.enabled ? t("From your phone when you're at the door") : t('Set the PIN you type on the tablet by the door'),
    },
    isParent && msg && {
      id: 'messages', icon: '💬', title: t('Messages'), alert: msg.unreadMsgs > 0, action: msg.unreadMsgs ? t('Read') : t('Open'),
      sub: msg.unreadMsgs ? t('New message from {daycare}', { daycare: fac }) : msg.hasThread ? t('Your conversation with the daycare') : t('Send {daycare} a note', { daycare: fac }),
    },
    isParent && msg && msg.announcements > 0 && {
      id: 'announce', icon: '📣', title: t('Announcements'), alert: msg.unreadAnn > 0, action: msg.unreadAnn ? t('Read') : t('Open'),
      sub: msg.important.length ? `⚠️ ${msg.important[0].title}` : msg.unreadAnn ? t('{n} new', { n: msg.unreadAnn }) : t('{n} from {daycare}', { n: msg.announcements, daycare: fac }),
    },
    isParent && kids.length > 0 && {
      id: 'daily', icon: '📒', title: t('Daily report'),
      sub: counts.sent ? (kids.length > 1 ? t("Today's report is in for {sent} of {total}", { sent: counts.sent, total: kids.length }) : t("Today's report is in"))
         : counts.logs ? n('{n} update so far today', '{n} updates so far today', counts.logs) : t('Meals, naps and more, as the day goes'),
    },
    isParent && counts.incidents > 0 && {
      id: 'incidents', icon: '🩹', title: t('Incident reports'), alert: counts.toSign > 0, action: counts.toSign > 0 ? t('Sign') : t('Open'),
      sub: counts.toSign ? t('{n} waiting for your signature', { n: counts.toSign }) : t('All signed'),
    },
    isParent && kids.length > 0 && {
      id: 'meds', icon: '💊', title: t('Medications'), action: t('Open'),
      sub: counts.meds.pending ? n('{n} form waiting for the medicine to be checked in', '{n} forms waiting for the medicine to be checked in', counts.meds.pending)
         : counts.meds.active ? n('{n} medicine being given', '{n} medicines being given', counts.meds.active)
         : t('Give the daycare permission to give medicine'),
    },
    counts.plans.length > 0 && {
      id: 'plans', icon: '🗓️', title: t("This week's lesson plan"),
      sub: counts.plans.map(p => p.theme).filter(Boolean).join(' · ') || t('What {rooms} is doing this week', { rooms: counts.rooms.filter(r => counts.plans.some(p => p.classroom_id === r.id)).map(r => r.name).join(` ${t('and')} `) }),
    },
    counts.menu && {
      id: 'menu', icon: '🍽️', title: t("This week's menu"),
      sub: menuSub(counts.menu.today, kids),
    },
    isParent && counts.weeks > 0 && {
      id: 'weekly', icon: '🗞️', title: t('Weekly overview'), alert: counts.newWeeks > 0, action: counts.newWeeks ? t('Read') : t('Open'),
      sub: counts.newWeeks ? t('{n} new from {daycare}', { n: counts.newWeeks, daycare: fac }) : t('What your child did each week'),
    },
    isParent && counts.entries > 0 && {
      id: 'portfolio', icon: '📸', title: t('Portfolio'), action: t('Open'),
      sub: n('{n} photo and stories from the classroom', '{n} photos and stories from the classroom', counts.entries),
    },
    isParent && counts.cards > 0 && {
      id: 'reports', icon: '🎓', title: t('Report cards'), alert: counts.unread > 0, action: counts.unread > 0 ? t('Read') : t('Open'),
      sub: counts.unread ? n('{n} new report card to read', '{n} new report cards to read', counts.unread) : n('{n} report card', '{n} report cards', counts.cards),
    },
    isParent && counts.billing && {
      id: 'billing', icon: '🧾', title: t('Billing'), action: t('Open'),
      alert: counts.billing.balance > 0.004 && counts.billing.due && counts.billing.due < localDate(),
      sub: counts.billing.balance > 0.004 ? (counts.billing.due ? t('{amount} due by {date}', { amount: money(counts.billing.balance), date: longDate(counts.billing.due) }) : t('{amount} due', { amount: money(counts.billing.balance) }))
         : counts.billing.balance < -0.004 ? t('{amount} credit', { amount: money(-counts.billing.balance) }) : t('Paid up. Thank you!'),
    },
    counts.resources > 0 && {
      id: 'resources', icon: '📚', title: t('Resources'),
      sub: t('{n} from {daycare}: financial help, child development and more', { n: counts.resources, daycare: fac }),
    },
  ].filter(Boolean);

  return (
    <>
      {rows.map(r => (
        <button key={r.id} onClick={() => setOpen(r.id)}
          style={{ marginTop: 8, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--text)',
            border: `1px solid ${r.alert ? 'rgba(224,160,60,.45)' : 'var(--border)'}`, background: r.alert ? 'rgba(224,160,60,.10)' : 'var(--input-bg)' }}>
          <span style={{ fontSize: 20 }}>{r.icon}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 700 }}>{r.title}</span>
            <span style={{ display: 'block', fontSize: 11, color: r.alert ? 'var(--warn-text)' : 'var(--text-faint)' }}>{r.sub}</span>
          </span>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>{r.action || t('Open')} →</span>
        </button>
      ))}
      {open === 'checkin'   && <ParentCheckin facility={facility} kids={kids} info={checkInfo} isAdmin={memberRole === 'admin'} onClose={() => setOpen(null)}/>}
      {open === 'messages'  && msg && <ParentMessages facility={facility} familyId={kids[0]?.family_id} userId={msg.userId} onClose={() => { setOpen(null); reloadMsg(); }}/>}
      {open === 'announce'  && <ParentAnnouncements facility={facility} onClose={() => { setOpen(null); reloadMsg(); }}/>}
      {open === 'daily'     && <ParentDaily facility={facility} kids={kids} userId={msg?.userId} onClose={() => { setOpen(null); load(); }}/>}
      {open === 'incidents' && <ParentIncidents facility={facility} kids={kids} onClose={() => { setOpen(null); load(); }}/>}
      {open === 'meds'      && <ParentMedications facility={facility} kids={kids} onClose={() => { setOpen(null); load(); }}/>}
      {open === 'resources' &&<ParentResources facility={facility} onClose={() => setOpen(null)}/>}
      {open === 'plans'     && <ParentLessonPlans facility={facility} rooms={counts.rooms} onClose={() => setOpen(null)}/>}
      {open === 'menu'      && <ParentMenu facility={facility} kids={kids} onClose={() => setOpen(null)}/>}
      {open === 'weekly'    && <ParentWeekly facility={facility} kids={kids} rooms={counts.rooms} onClose={() => { setOpen(null); load(); }}/>}
      {open === 'portfolio' && <ParentPortfolio facility={facility} kids={kids} onClose={() => setOpen(null)}/>}
      {open === 'reports'   && <ParentReportCards facility={facility} kids={kids} rooms={counts.rooms} onClose={() => { setOpen(null); load(); }}/>}
      {open === 'billing'   && <ParentBilling facility={facility} familyId={kids[0]?.family_id} canPay={isParent} payReturn={payReturn} onClose={() => { setOpen(null); load(); }}/>}
    </>
  );
}

function ParentDaily({ facility, kids, userId, onClose }) {
  const t = useT();
  const [day,     setDay]     = useState(localDate());
  const [data,    setData]    = useState(null);
  const dayRef = useRef(day);
  dayRef.current = day;
  const ids = kids.map(k => k.id);

  const load = useCallback(async () => {
    const start = new Date(day + 'T00:00:00'), end = new Date(day + 'T00:00:00');
    end.setDate(end.getDate() + 1);
    const [logs, reports, { data: ci }] = await Promise.all([
      loadCareLogs(facility.id, day, ids),
      loadDailyReports(facility.id, day, ids),
      supabase.from('checkins').select('child_id, status, checked_at, checked_by_name').eq('facility_id', facility.id).in('child_id', ids)
        .gte('checked_at', start.toISOString()).lt('checked_at', end.toISOString()).order('checked_at'),
    ]);
    const checks = {};
    for (const c of ci || []) (checks[c.child_id] ||= []).push(c);
    if (dayRef.current === day) setData({ day, logs, reports, checks });   // ignore a slow load for a day already left
  }, [facility.id, day, ids.join(',')]);

  // Keep the last day on screen while the next one loads, so the window doesn't
  // shrink under the arrows and a second tap lands outside it
  useEffect(() => { load(); }, [load]);
  // The report fills in during the day: refresh every minute while it's open
  useEffect(() => {
    if (day !== localDate()) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60000);
    return () => clearInterval(t);
  }, [load, day]);

  const isToday = day === localDate();
  return (
    <Modal open onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600 }}>📒 {t('Daily report')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setDay(d => addDays(d, -1))} disabled={day <= addDays(localDate(), -14)} aria-label={t('Previous day')}>‹</button>
          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 92, textAlign: 'center' }}>
            {isToday ? t('Today') : new Date(day + 'T12:00:00').toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' })}
          </span>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setDay(d => addDays(d, 1))} disabled={isToday} aria-label={t('Next day')}>›</button>
        </div>
      </div>
      {!data ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <div style={{ maxHeight: '62vh', overflowY: 'auto', opacity: data.day === day ? 1 : 0.45, transition: 'opacity .15s' }}>
          {kids.map(k => {
            const rep = data.reports[k.id];
            return (
              <div key={k.id} className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 20 }}>{k.avatar || '🌟'}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{k.preferred_name || k.name}</span>
                  <span style={{ fontSize: 11, color: rep?.sent_at ? 'var(--ok-text)' : 'var(--text-faint)', fontWeight: 700 }}>
                    {rep?.sent_at ? t('Sent {time}', { time: clock(rep.sent_at) }) : isToday ? t('Updating live') : ''}
                  </span>
                </div>
                <DailyReportView logs={data.logs[k.id] || []} checkins={data.checks[k.id] || []} report={rep} t={t}/>
                {rep?.sent_at && userId && <ReportResponse report={rep} userId={userId} facilityId={facility.id} familyId={k.family_id} childName={k.preferred_name || k.name} day={day}/>}
              </div>
            );
          })}
        </div>
      )}
      <button className="bg full" style={{ marginTop: 6 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

function ParentIncidents({ facility, kids, onClose }) {
  const t = useT();
  const [rows,   setRows]   = useState(null);
  const [openId, setOpenId] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('incident_reports').select('*').eq('facility_id', facility.id)
      .in('child_id', kids.map(k => k.id)).order('occurred_at', { ascending: false });
    setRows(data || []);
  }, [facility.id, kids.map(k => k.id).join(',')]);
  useEffect(() => { load(); }, [load]);

  const kid = id => kids.find(k => k.id === id);
  const current = rows?.find(r => r.id === openId) || null;
  if (current) return <SignIncident report={current} child={kid(current.child_id)} facility={facility} onBack={() => { setOpenId(null); load(); }}/>;

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 10 }}>🩹 {t('Incident reports')}</div>
      {!rows ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
          {rows.map(r => {
            const k = incidentKind(r.kind);
            const c = kid(r.child_id);
            return (
              <button key={r.id} className="card" onClick={() => setOpenId(r.id)}
                style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', color: 'var(--text)', width: '100%' }}>
                <span style={{ fontSize: 20 }}>{k.icon}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700 }}>{c?.preferred_name || c?.name} · {t(k.label)}</span>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)' }}>{when(r.occurred_at)}</span>
                </span>
                <StatusPill status={r.status} t={t}/>
              </button>
            );
          })}
          {rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('No incident reports.')}</div>}
        </div>
      )}
      <button className="bg full" style={{ marginTop: 12 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

function SignIncident({ report: r, child, facility, onBack }) {
  const t = useT();
  const [name,    setName]    = useState('');
  const [comment, setComment] = useState('');
  const [agree,   setAgree]   = useState(false);
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState(null);
  const [done,    setDone]    = useState(false);
  const k = incidentKind(r.kind);

  async function sign(e) {
    e.preventDefault();
    if (!agree) { setError(t('Tick the box to confirm you read the report.')); return; }
    setBusy(true); setError(null);
    const { error: err } = await supabase.rpc('sign_incident_report', { p_id: r.id, p_name: name, p_comment: comment });
    setBusy(false);
    if (err) { setError(t(errText(err))); return; }
    setDone(true);
  }

  const line = (label, value) => value ? (
    <div style={{ padding: '7px 0', borderTop: '1px solid var(--border)' }}>
      <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.8px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>{label}</div>
      <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{value}</div>
    </div>
  ) : null;

  return (
    <Modal open onClose={() => !busy && onBack()}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
        <div>
          <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{k.icon} {child?.preferred_name || child?.name}: {t(k.label).toLowerCase()}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{facility.name} · {when(r.occurred_at)}</div>
        </div>
        <StatusPill status={done ? 'signed' : r.status} t={t}/>
      </div>
      <div style={{ maxHeight: '40vh', overflowY: 'auto', marginBottom: 12 }}>
        {line(t('Where'), r.location)}
        {line(t('What happened'), r.description)}
        {line(t('First aid or action taken'), r.first_aid)}
        {line(t('Witness'), r.witness)}
        {line(t('You were told'), r.parent_told_at && `${when(r.parent_told_at)}${r.parent_told_how ? ` · ${t(toldHowLabel(r.parent_told_how))}` : ''}`)}
        {line(t('Written by'), r.reported_by_name)}
        {(r.corrections || []).map((c, i) => (
          <div key={i} className="al al-w" style={{ marginTop: 8, fontSize: 12 }}><strong>{t('Correction {when}:', { when: when(c.at) })}</strong> {c.text}</div>
        ))}
        {r.parent_signed_at && line(t('Signed'), `${r.parent_signed_name} · ${when(r.parent_signed_at)}${r.parent_comment ? `\n${r.parent_comment}` : ''}`)}
      </div>

      {done && <div className="al al-s">{t('Signed. Thank you. {daycare} can see your signature now.', { daycare: facility.name })}</div>}
      {r.status === 'sent' && !done && (
        <form onSubmit={sign}>
          {error && <div className="al al-e">{error}</div>}
          <label className="fl">{t('Comment for the daycare')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
          <textarea className="fi" rows={2} value={comment} onChange={e => setComment(e.target.value)} maxLength={1000}/>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} style={{ marginTop: 2 }}/>
            {t("I've read this report about my child.")}
          </label>
          <label className="fl">{t('Type your full name to sign')}</label>
          <input className="fi" value={name} onChange={e => setName(e.target.value)} maxLength={120} autoComplete="name"/>
          <button type="submit" className="bp full" disabled={busy || name.trim().length < 2}>{busy ? <Spinner/> : t('Sign the report')}</button>
        </form>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="bg" onClick={() => printIncident(done ? { ...r, status: 'signed' } : r, child, facility.name)}>🖨 {t('Print')}</button>
        <button className="bg full" onClick={onBack} disabled={busy}>{t('Back')}</button>
      </div>
    </Modal>
  );
}

function ParentResources({ facility, onClose }) {
  const t = useT();
  const [items, setItems] = useState(null);
  useEffect(() => { loadResources(facility.id).then(setItems); }, [facility.id]);
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 2 }}>📚 {t('Resources')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 12 }}>{t('Shared by {daycare}', { daycare: facility.name })}</div>
      <div style={{ maxHeight: '62vh', overflowY: 'auto' }}>
        {!items ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : <ResourceList items={items} t={t}/>}
      </div>
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// The menu row's second line: a heads-up when today has something a child can't have, else today's lunch
function menuSub(today, kids) {
  const flagged = kids.filter(k => today.some(m => conflictsFor(k, m.foods || []).length));
  if (flagged.length) return tr("Today has something {names} can't have: see the substitute", { names: flagged.map(k => k.preferred_name || k.name).join(` ${tr('and')} `) });
  const meal = today.find(m => m.meal === 'lunch') || today[0];
  return meal?.foods?.length ? tr('Today: {foods}', { foods: meal.foods.map(f => f.name).join(', ') }) : tr('Meals and snacks for the week');
}

// The daycare's shared weekly menu, with what this family's children can't have and what they get instead
function ParentMenu({ facility, kids, onClose }) {
  const t = useT();
  const [week, setWeek] = useState(weekStart());
  const [data, setData] = useState(null);   // { shared, menus: {'day|meal': row}, subs: {'day|meal|child': text} }
  const kidIds = kids.map(k => k.id).join(',');
  useEffect(() => {
    setData(null);
    const to = addDays(week, 6);   // through Sunday, for daycares open on weekends
    Promise.all([
      supabase.from('daycare_menu_weeks').select('week_start').eq('facility_id', facility.id).eq('week_start', week).not('shared_at', 'is', null).maybeSingle(),
      supabase.from('daycare_menus').select('day, meal, foods, note').eq('facility_id', facility.id).gte('day', week).lte('day', to),
      kidIds ? supabase.from('daycare_meal_subs').select('day, meal, child_id, substitute').eq('facility_id', facility.id).gte('day', week).lte('day', to).in('child_id', kidIds.split(',')) : { data: [] },
    ]).then(([{ data: w }, { data: m }, { data: sub }]) => setData({
      shared: !!w,
      menus: Object.fromEntries((m || []).map(r => [`${r.day}|${r.meal}`, r])),
      subs: Object.fromEntries((sub || []).map(r => [`${r.day}|${r.meal}|${r.child_id}`, r.substitute])),
    }));
  }, [week, facility.id, kidIds]);
  const thisWeek = weekStart();
  const today = localDate();
  return (
    <Modal open onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600 }}>🍽️ {t('Menu')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setWeek(w => addDays(w, -7))} disabled={week <= addDays(thisWeek, -28)} aria-label={t('Previous week')}>‹</button>
          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 96, textAlign: 'center' }}>{week === thisWeek ? t('This week') : weekText(week)}</span>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setWeek(w => addDays(w, 7))} disabled={week >= addDays(thisWeek, 7)} aria-label={t('Next week')}>›</button>
        </div>
      </div>
      <div style={{ maxHeight: '64vh', overflowY: 'auto' }}>
        {!data ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>
          : !data.shared ? <div style={{ fontSize: 13, color: 'var(--text-faint)', padding: '10px 0' }}>{t("{daycare} hasn't shared this week's menu yet.", { daycare: facility.name })}</div>
          : weekDays(week, 7).map(day => {
            const meals = MEALS.filter(m => data.menus[`${day}|${m.id}`]?.foods?.length);
            if (!meals.length) return null;
            return (
              <div key={day} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.6px', color: day === today ? 'var(--accent)' : 'var(--text-faint)', marginBottom: 4 }}>
                  {dayLabel(day)}{day === today ? ` · ${t('today')}` : ''}
                </div>
                {meals.map(m => {
                  const row = data.menus[`${day}|${m.id}`];
                  const flagged = kids.map(k => ({ k, hits: conflictsFor(k, row.foods) })).filter(x => x.hits.length);
                  return (
                    <div key={m.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 13 }}>
                      <span style={{ fontWeight: 700 }}>{m.icon} {t(m.label)}:</span> {row.foods.map(f => f.name).join(', ')}
                      {row.note && <span style={{ color: 'var(--text-faint)', fontStyle: 'italic' }}> · {row.note}</span>}
                      {flagged.map(({ k, hits }) => {
                        const sub = data.subs[`${day}|${m.id}|${k.id}`];
                        return (
                          <div key={k.id} style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 2 }}>
                            ⚠️ {t("{name} can't have {foods}.", { name: k.preferred_name || k.name, foods: hits.map(h => h.food).join(', ') })}{' '}
                            {sub ? <>{t('Gets instead:')} <strong>{sub}</strong></> : t('The kitchen makes a substitute.')}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            );
          })}
      </div>
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// The week's plan for each of the family's classrooms (shared plans only)
function ParentLessonPlans({ facility, rooms, onClose }) {
  const t = useT();
  const [week,  setWeek]  = useState(weekStart());
  const [plans, setPlans] = useState(null);
  const [stdMap, setStdMap] = useState({});
  useEffect(() => { loadStandards(facility.id).then(s => setStdMap(Object.fromEntries(s.map(x => [x.id, x])))); }, [facility.id]);
  useEffect(() => {
    setPlans(null);
    supabase.from('lesson_plans').select('*').in('classroom_id', rooms.map(r => r.id)).eq('week_start', week).eq('status', 'published')
      .then(({ data }) => setPlans(data || []));
  }, [week, rooms]);
  const thisWeek = weekStart();
  return (
    <Modal open onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600 }}>🗓️ {t('Lesson plan')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setWeek(w => addDays(w, -7))} disabled={week <= addDays(thisWeek, -56)} aria-label={t('Previous week')}>‹</button>
          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 96, textAlign: 'center' }}>{week === thisWeek ? t('This week') : weekText(week)}</span>
          <button className="bg" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setWeek(w => addDays(w, 7))} disabled={week >= addDays(thisWeek, 7)} aria-label={t('Next week')}>›</button>
        </div>
      </div>
      <div style={{ maxHeight: '64vh', overflowY: 'auto' }}>
        {!plans ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>
          : plans.length === 0 ? <div style={{ fontSize: 13, color: 'var(--text-faint)', padding: '10px 0' }}>{t('No plan shared for this week.')}</div>
          : plans.map(p => (
            <div key={p.id} style={{ marginBottom: 14 }}>
              {rooms.length > 1 && <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--text-faint)', marginBottom: 4 }}>{rooms.find(r => r.id === p.classroom_id)?.name}</div>}
              <LessonPlanWeek plan={p} stdMap={stdMap} t={t}/>
            </div>
          ))}
      </div>
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// Weekly overviews the teachers sent, newest first
function ParentWeekly({ facility, kids, rooms, onClose }) {
  const t = useT();
  const [rows,   setRows]   = useState(null);
  const [openId, setOpenId] = useState(null);
  const kidIds = kids.map(k => k.id).join(',');
  const load = useCallback(async () => {
    const { data } = await supabase.from('weekly_overviews').select('*').eq('facility_id', facility.id).eq('status', 'sent')
      .in('child_id', kidIds.split(',')).order('week_start', { ascending: false }).limit(60);
    setRows(data || []);
  }, [facility.id, kidIds]);
  useEffect(() => { load(); }, [load]);
  const kid = id => kids.find(k => k.id === id);
  const current = rows?.find(r => r.id === openId) || null;
  useEffect(() => {
    if (current && !current.parent_seen_at) supabase.rpc('mark_weekly_overview_seen', { p_id: current.id }).then(({ error }) => error && console.warn('mark weekly seen', error));
  }, [current?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  if (current) {
    const c = kid(current.child_id), roomName = rooms.find(r => r.id === current.classroom_id)?.name || '';
    return (
      <Modal open onClose={() => { setOpenId(null); load(); }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{c?.avatar || '🗞️'} {t("{name}'s week", { name: childName(c) })}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>
          {[weekText(current.week_start), roomName, current.sent_by_name && t('From {name}', { name: current.sent_by_name })].filter(Boolean).join(' · ')}
        </div>
        <div style={{ maxHeight: '60vh', overflowY: 'auto' }}><WeeklyView ov={current} t={t}/></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button className="bg" onClick={() => printWeeklyOverview(current, c, facility.name, roomName)}>🖨 {t('Print')}</button>
          <button className="bg full" onClick={() => { setOpenId(null); load(); }}>{t('Back')}</button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 10 }}>🗞️ {t('Weekly overviews')}</div>
      {!rows ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
          {rows.map(r => {
            const c = kid(r.child_id);
            return (
              <button key={r.id} className="card" onClick={() => setOpenId(r.id)}
                style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', color: 'var(--text)', width: '100%' }}>
                <span style={{ fontSize: 20 }}>{c?.avatar || '🗞️'}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700 }}>{childName(c)} · {t('week of {week}', { week: weekText(r.week_start) })}</span>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)' }}>{r.snapshot?.theme ? `${r.snapshot.theme} · ` : ''}{t('From {name}', { name: r.sent_by_name || facility.name })}</span>
                </span>
                {!r.parent_seen_at && <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 20, background: 'rgba(224,160,60,.15)', color: 'var(--warn-text)' }}>{t('New')}</span>}
              </button>
            );
          })}
          {rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('No weekly overviews yet.')}</div>}
        </div>
      )}
      <button className="bg full" style={{ marginTop: 12 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// Shared portfolio entries for the family's children
function ParentPortfolio({ facility, kids, onClose }) {
  const t = useT();
  const [childId, setChildId] = useState(kids[0]?.id || null);
  const [rows, setRows] = useState(null);
  const [urls, setUrls] = useState({});
  const [stdMap, setStdMap] = useState({});
  useEffect(() => { loadStandards(facility.id).then(s => setStdMap(Object.fromEntries(s.map(x => [x.id, x])))); }, [facility.id]);
  useEffect(() => {
    if (!childId) return;
    setRows(null);
    (async () => {
      const { data } = await supabase.from('portfolio_entries').select('*').eq('facility_id', facility.id).eq('child_id', childId).eq('shared', true)
        .order('observed_on', { ascending: false }).limit(200);
      setRows(data || []);
      setUrls(await photoUrls((data || []).flatMap(e => e.photo_paths || [])));
    })();
  }, [facility.id, childId]);
  const child = kids.find(k => k.id === childId);
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 8 }}>📸 {t('Portfolio')}</div>
      {kids.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {kids.map(k => (
            <button key={k.id} type="button" onClick={() => setChildId(k.id)} aria-pressed={k.id === childId}
              style={{ padding: '5px 11px', borderRadius: 16, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: `1px solid ${k.id === childId ? 'var(--accent)' : 'var(--border)'}`,
                background: k.id === childId ? 'var(--accent)' : 'var(--input-bg)', color: k.id === childId ? '#fff' : 'var(--text-dim)' }}>{childName(k)}</button>
          ))}
        </div>
      )}
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        {!rows ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div>
          : !rows.length ? <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('Nothing shared for {name} yet.', { name: childName(child) })}</div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
              {rows.map(e => <div key={e.id} className="card" style={{ padding: 0, overflow: 'hidden' }}><EntryCard entry={e} urls={urls} stdMap={stdMap} t={t}/></div>)}
            </div>}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        {rows?.length > 0 && <button className="bg" onClick={() => printPortfolio({ child, entries: rows, urls, standards: Object.values(stdMap), skills: [], facilityName: facility.name })}>🖨 {t('Print')}</button>}
        <button className="bg full" onClick={onClose}>{t('Close')}</button>
      </div>
    </Modal>
  );
}

function ParentReportCards({ facility, kids, rooms, onClose }) {
  const t = useT();
  const [rows,   setRows]   = useState(null);
  const [openId, setOpenId] = useState(null);
  const kidIds = kids.map(k => k.id).join(',');
  const load = useCallback(async () => {
    const { data } = await supabase.from('report_cards').select('*').eq('facility_id', facility.id)
      .in('child_id', kidIds.split(',')).order('sent_at', { ascending: false });
    setRows(data || []);
  }, [facility.id, kidIds]);
  useEffect(() => { load(); }, [load]);

  const kid = id => kids.find(k => k.id === id);
  const current = rows?.find(r => r.id === openId) || null;
  if (current) return <ReadReportCard card={current} child={kid(current.child_id)} facility={facility}
    roomName={rooms.find(r => r.id === current.classroom_id)?.name || ''} onBack={() => { setOpenId(null); load(); }}/>;

  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 10 }}>🎓 {t('Report cards')}</div>
      {!rows ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
          {rows.map(r => {
            const c = kid(r.child_id);
            return (
              <button key={r.id} className="card" onClick={() => setOpenId(r.id)}
                style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', textAlign: 'left', color: 'var(--text)', width: '100%' }}>
                <span style={{ fontSize: 20 }}>{c?.avatar || '🎓'}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13, fontWeight: 700 }}>{childName(c)} · {r.period}</span>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)' }}>{t('From {name}', { name: r.sent_by_name || facility.name })}{r.sent_at ? ` · ${fmtStamp(r.sent_at)}` : ''}</span>
                </span>
                {!r.parent_seen_at && <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 20, background: 'rgba(224,160,60,.15)', color: 'var(--warn-text)' }}>{t('New')}</span>}
              </button>
            );
          })}
          {rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-faint)' }}>{t('No report cards yet.')}</div>}
        </div>
      )}
      <button className="bg full" style={{ marginTop: 12 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

function ReadReportCard({ card, child, facility, roomName, onBack }) {
  const t = useT();
  const [comment, setComment] = useState('');
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState(null);
  const [seen,    setSeen]    = useState(null);   // set after acknowledging

  async function acknowledge() {
    setBusy(true); setError(null);
    const { error: err } = await supabase.rpc('acknowledge_report_card', { p_id: card.id, p_comment: comment });
    setBusy(false);
    if (err) { setError(t(errText(err))); return; }
    setSeen({ at: new Date().toISOString(), comment: comment.trim() });
  }

  const done = card.parent_seen_at || seen;
  return (
    <Modal open onClose={() => !busy && onBack()}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{child?.avatar || '🎓'} {childName(child)}: {card.period}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>
        {[facility.name, roomName, card.created_by_name && t('Teacher: {name}', { name: card.created_by_name })].filter(Boolean).join(' · ')}
      </div>
      <div style={{ maxHeight: '48vh', overflowY: 'auto', marginBottom: 12 }}><ReportCardView card={card} t={t}/></div>
      {done ? (
        <div className="al al-s" style={{ fontSize: 12 }}>
          {seen ? t("Thanks! {daycare} can see you've read it.", { daycare: facility.name }) : t('You marked this as read {when}.', { when: fmtStamp(card.parent_seen_at) })}
          {(seen?.comment || card.parent_comment) && <><br/><strong>{t('Your note:')}</strong> {seen?.comment || card.parent_comment}</>}
        </div>
      ) : (
        <>
          {error && <div className="al al-e">{error}</div>}
          <label className="fl">{t('Note for the teacher')} <span style={{ fontWeight: 400 }}>({t('optional')})</span></label>
          <textarea className="fi" rows={2} value={comment} onChange={e => setComment(e.target.value)} maxLength={1000}/>
          <button className="bp full" onClick={acknowledge} disabled={busy}>{busy ? <Spinner/> : t("I've read it")}</button>
        </>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="bg" onClick={() => printReportCard(seen ? { ...card, parent_seen_at: seen.at, parent_seen_name: 'you', parent_comment: seen.comment } : card, child, facility.name, roomName)}>🖨 {t('Print')}</button>
        <button className="bg full" onClick={onBack} disabled={busy}>{t('Back')}</button>
      </div>
    </Modal>
  );
}

// The family's account with the daycare: balance, statements, payments, and the year-end
// statement for taxes. Parents (admin/member) only; read-only.
function ParentBilling({ facility, familyId, canPay, payReturn, onClose }) {
  const t = useT();
  const [data, setData] = useState(null);
  const [year, setYear] = useState(new Date().getMonth() < 3 ? new Date().getFullYear() - 1 : new Date().getFullYear());
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!familyId) return;
    Promise.all([
      supabase.rpc('daycare_billing_info', { p_facility: facility.id }),
      supabase.from('daycare_statements').select('*').eq('facility_id', facility.id).eq('family_id', familyId).order('number', { ascending: false }).limit(24),
      supabase.from('daycare_ledger').select('*').eq('facility_id', facility.id).eq('family_id', familyId).eq('payer', 'family').order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(60),
      canPay ? supabase.rpc('daycare_online_pay_info', { p_facility: facility.id }) : { data: null },
      canPay ? supabase.from('daycare_online_payments').select('id, amount, created_at').eq('facility_id', facility.id).eq('family_id', familyId).eq('status', 'processing') : { data: [] },
    ]).then(([{ data: info }, { data: sts }, { data: entries }, { data: pay }, { data: clearing }]) =>
      setData({ info, statements: sts || [], entries: entries || [], pay, clearing: clearing || [] }));
  }, [facility.id, familyId, canPay, reload]);

  // Back from Stripe: check the payment and say what happened
  useEffect(() => {
    if (!payReturn) return;
    if (payReturn.canceled) { setNotice({ ok: tr('Payment canceled. Nothing was charged.') }); return; }
    if (!payReturn.paid) return;
    let stop = false, tries = 0;
    const check = async () => {
      try {
        const { payment } = await payCall('confirm', { paymentId: payReturn.paid });
        if (stop) return;
        if (payment.status === 'paid') { setNotice({ ok: tr('Thank you! Your payment of {amount} went through.', { amount: money(payment.amount) }) }); setReload(r => r + 1); }
        else if (payment.status === 'processing') { setNotice({ ok: tr('Thanks! Your bank payment of {amount} is on its way. It takes about 4 business days to clear and shows on your account when it does.', { amount: money(payment.amount) }) }); setReload(r => r + 1); }
        else if (payment.status === 'failed') setNotice({ err: tr('That payment didn’t go through. Nothing was charged.') });
        else if (++tries < 4) setTimeout(check, 2500);
        else setNotice({ ok: tr('Thanks! We’re waiting to hear back from Stripe. Your account updates in a few minutes.') });
      } catch (e) { if (!stop) setNotice({ err: tr(e.message) }); }
    };
    check();
    return () => { stop = true; };
  }, [payReturn]);

  async function printSt(st) {
    const { data: lines } = await supabase.from('daycare_ledger').select('*').eq('statement_id', st.id).order('entry_date');
    printStatement(st, lines, data?.info, null);
  }
  async function printYear() {
    setError(null);
    const { data: ts, error: err } = await supabase.rpc('daycare_tax_statement', { p_facility: facility.id, p_family: familyId, p_year: year });
    if (err) { setError(t(errText(err))); return; }
    printTaxStatement(ts);
  }

  const live = (data?.entries || []).filter(e => !e.voided_at);
  const balance = live.reduce((s, e) => s + (e.kind === 'charge' ? 1 : -1) * Number(e.amount), 0);
  const clearing = data?.clearing || [];
  const payable = Math.round((balance - clearing.reduce((s, p) => s + Number(p.amount), 0)) * 100) / 100;
  const thisYear = new Date().getFullYear();
  return (
    <Modal open onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 2 }}>🧾 {t('Billing')}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>{facility.name}</div>
      {notice && <div className={`al ${notice.err ? 'al-e' : 'al-s'}`}>{notice.err || notice.ok}</div>}
      {!data ? <div style={{ textAlign: 'center', padding: 30 }}><Spinner size={20}/></div> : (
        <div style={{ maxHeight: '64vh', overflowY: 'auto' }}>
          <div className="card" style={{ padding: '12px 14px', marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--text-faint)' }}>{t('Balance')}</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>{balance < -0.004 ? t('{amount} credit', { amount: money(-balance) }) : money(balance)}</div>
            {data.statements[0] && balance > 0.004 && <div style={{ fontSize: 12, color: 'var(--text-dim)' }}>{t('Due by {date}', { date: longDate(data.statements[0].due_date) })}</div>}
            {clearing.map(p => <div key={p.id} style={{ fontSize: 12, marginTop: 6, color: 'var(--text-dim)' }}>⏳ {t('Bank payment of {amount} clearing (started {date})', { amount: money(p.amount), date: longDate(localDate(new Date(p.created_at))) })}</div>)}
            {canPay && data.pay?.enabled && payable > 0.004 && <PayOnline facility={facility} familyId={familyId} payable={payable} pay={data.pay} onError={m => setNotice({ err: t(m) })}/>}
            {data.info?.payment_instructions && <div style={{ fontSize: 12, marginTop: 8, padding: '8px 10px', borderRadius: 10, background: 'var(--input-bg)' }}><strong>{t('How to pay:')}</strong> {data.info.payment_instructions}</div>}
          </div>
          {data.statements.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 800, margin: '6px 0 4px' }}>{t('Statements')}</div>
              {data.statements.map(s => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                  <span style={{ flex: 1 }}>#{s.number} · {s.period_start ? periodText(s.period_start, s.period_end) : longDate(s.statement_date)}</span>
                  <span style={{ fontWeight: 700 }}>{money(s.balance_due)}</span>
                  <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => printSt(s)}>🖨</button>
                </div>
              ))}
            </>
          )}
          {live.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 800, margin: '12px 0 4px' }}>{t('Recent activity')}</div>
              {live.slice(0, 20).map(e => (
                <div key={e.id} style={{ display: 'flex', gap: 8, fontSize: 12, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
                  <span style={{ minWidth: 80, color: 'var(--text-faint)' }}>{longDate(e.entry_date)}</span>
                  <span style={{ flex: 1 }}>{entryLabel(e, t)}</span>
                  <span style={{ fontWeight: 700, color: e.kind === 'charge' ? 'var(--text)' : 'var(--ok-text)' }}>{e.kind === 'charge' ? '' : '−'}{money(e.amount)}</span>
                </div>
              ))}
            </>
          )}
          <div style={{ fontSize: 12, fontWeight: 800, margin: '14px 0 4px' }}>{t('For your taxes')}</div>
          {error && <div className="al al-e">{error}</div>}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select className="fi" value={year} onChange={e => setYear(Number(e.target.value))} style={{ width: 'auto', marginBottom: 0, padding: '6px 10px' }} aria-label={t('Year')}>
              {[thisYear, thisYear - 1, thisYear - 2].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            <button className="bg" style={{ fontSize: 12 }} onClick={printYear}>🖨 {t('Year-end statement')}</button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>{t("What you paid that year, with the daycare's tax ID, for the child care credit or a dependent care FSA.")}</div>
        </div>
      )}
      <button className="bg full" style={{ marginTop: 10 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}

// Pay a daycare bill online: the amount (up to what's owed), then Stripe's secure page
function PayOnline({ facility, familyId, payable, pay, onError }) {
  const t = useT();
  const [amount, setAmount] = useState(payable.toFixed(2));
  useEffect(() => { setAmount(payable.toFixed(2)); }, [payable]);   // the new balance after a payment
  const [busy,   setBusy]   = useState(false);
  const value = Math.round(parseFloat(amount) * 100) / 100;
  const ok = value >= 1 && value <= payable + 0.004;
  async function go() {
    setBusy(true);
    try {
      const { url } = await payCall('checkout', { facilityId: facility.id, familyId, amount: value, returnUrl: window.location.origin });
      window.location.href = url;
    } catch (e) { setBusy(false); onError(e.message); }
  }
  const how = pay.card && pay.bank ? 'By card or bank account on Stripe’s secure page.' : pay.card ? 'By card on Stripe’s secure page.' : 'By bank account on Stripe’s secure page.';
  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 700 }}>$</span>
        <input className="fi" type="number" inputMode="decimal" min="1" step="0.01" max={payable} value={amount} onChange={e => setAmount(e.target.value)}
          aria-label={t('Amount to pay')} style={{ width: 110, marginBottom: 0, padding: '7px 10px' }}/>
        <button className="bp" onClick={go} disabled={busy || !ok} style={{ padding: '8px 16px' }}>{busy ? <Spinner/> : ok ? t('Pay {amount} online', { amount: money(value) }) : t('Pay online')}</button>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6, lineHeight: 1.5 }}>
        {t(how)} {pay.bank ? `${t('Bank payments take about 4 business days to clear.')} ` : ''}{pay.test_mode ? t('Test mode: no real money moves.') : ''}
      </div>
    </div>
  );
}
