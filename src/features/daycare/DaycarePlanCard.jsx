import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import PlanPicker from '../../components/PlanPicker';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import { DAYCARE_TIERS, daycareTier, money, startCheckout, changePlan, openBillingPortal } from '../../lib/plan';
import { useT, dateLocale } from '../../lib/i18n';

const fmt = iso => iso ? new Date(iso).toLocaleDateString(dateLocale(), { month: 'long', day: 'numeric', year: 'numeric' }) : '';
export const trialDaysLeft = plan => plan?.in_trial && plan.trial_ends_at
  ? Math.max(0, Math.ceil((new Date(plan.trial_ends_at) - Date.now()) / 86400000)) : null;

// Plan credit: littleloop's fee on the daycare's online payments counts toward its next plan bill
// (daycare_plan_credit_status; applied by the billing webhook when Stripe drafts the renewal).
const cents = n => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n) || 0);

function PlanCredit({ facilityId, paying }) {
  const tr = useT();
  const money = cents;
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    supabase.rpc('daycare_plan_credit_status', { p_facility: facilityId }).then(({ data, error }) => {
      if (live && !error) setS(data);
    });
    return () => { live = false; };
  }, [facilityId]);
  if (!s) return null;
  const last = s.recent?.[0];
  return (
    <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 10, background: 'var(--input-bg)', border: '1px solid var(--border)', fontSize: 12, lineHeight: 1.6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontWeight: 700, fontSize: 13 }}>
        <span>💸 {tr('Payment fees credit')}</span>
        <span>{tr('{amount} so far', { amount: money(Number(s.so_far) || 0) })}</span>
      </div>
      <div style={{ color: 'var(--text-dim)' }}>
        {tr("When families pay you online through littleloop, our 0.25% fee comes back to you as credit on your plan, up to the full plan price.")}
        {' '}{paying && s.next_bill ? tr("It comes off your next bill on {date}.", { date: fmt(s.next_bill) }) : tr('It starts once you choose a plan.')}
      </div>
      {last && <div style={{ color: 'var(--text-faint)', marginTop: 2 }}>{tr('Last credit: {amount} on {date}', { amount: money(Number(last.credit) || 0), date: fmt(last.date) })}</div>}
    </div>
  );
}

// The daycare's plan (director and office): trial or plan, enrolled children vs. the plan,
// choose / switch plans, and Stripe billing. `plan` = facility_plan_summary().
export default function DaycarePlanCard({ session, facility, plan, onChanged }) {
  const [busy, setBusy] = useState(null);
  const [msg,  setMsg]  = useState(null);
  const tr = useT();
  if (!plan) return null;

  const paying = ['active', 'trialing', 'past_due'].includes(plan.status) && !!plan.tier;
  const days   = trialDaysLeft(plan);
  const limit  = plan.limit;
  const fits   = DAYCARE_TIERS.find(t => t.children == null || t.children >= plan.children)?.id;
  const tier   = daycareTier(plan.tier);

  async function choose(t, iv) {
    setBusy(`${t}:${iv}`); setMsg(null);
    if (paying) {
      const err = await changePlan(session, { tier: t, interval: iv, facilityId: facility.id });
      setBusy(null);
      if (err) { setMsg({ err }); return; }
      setMsg({ ok: tr('{name} is now on the {plan} plan.', { name: facility.name, plan: tr(daycareTier(t).label) }) });
      onChanged?.();
    } else {
      const err = await startCheckout(session, { tier: t, interval: iv, facilityId: facility.id });
      if (err) { setBusy(null); setMsg({ err }); }
    }
  }

  async function portal() {
    setBusy('portal');
    const err = await openBillingPortal(session, facility.id);
    if (err) { setBusy(null); setMsg({ err }); }
  }

  return (
    <div className="card" style={{ padding: '18px 18px 16px', marginBottom: 16 }}>
      <SectionLabel>{tr('Plan & billing')}</SectionLabel>
      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}
      {plan.status === 'past_due' && (
        <div className="al al-e">⚠️ {tr("The last payment didn't go through. Update the card to keep your plan.")}
          <div><button className="bg" style={{ marginTop: 8, fontSize: 12 }} onClick={portal}>{tr('Update payment method')}</button></div>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>
          {plan.complimentary ? '🎁 ' + tr('Complimentary plan')
            : paying ? tr('{plan} plan · {price}/{per}', { plan: tr(tier?.label || ''), price: money(plan.interval === 'year' ? tier.yearly : tier.monthly), per: tr(plan.interval === 'year' ? 'yr' : 'mo') })
            : days != null ? tr(days === 1 ? 'Free trial · 1 day left' : 'Free trial · {n} days left', { n: days })
            : tr('Your free trial has ended')}
        </div>
        <div style={{ fontSize: 13, color: limit != null && plan.children > limit ? 'var(--err-text)' : 'var(--text-dim)', fontWeight: 700 }}>
          {limit != null ? tr('{n} enrolled of {limit}', { n: plan.children, limit }) : tr('{n} enrolled', { n: plan.children })}
        </div>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 6, lineHeight: 1.6 }}>
        {plan.complimentary ? tr('No billing needed.')
          : paying ? (plan.status === 'trialing' ? tr('Your first charge is on {date}, when the free trial ends.', { date: fmt(plan.current_period_end) }) : tr('Renews {date}.', { date: fmt(plan.current_period_end) }))
          : days != null ? tr("Everything is included during the trial, with no limit on children. It ends {date}. Choosing a plan now won't charge you until then.", { date: fmt(plan.trial_ends_at) })
          : tr('Choose a plan to keep using littleloop for your daycare. Your families, records and history are all still here.')}
        {' '}{tr("Your staff can also use littleloop's sitter mode for free while they work here.")}
      </div>

      {!plan.complimentary && (
        <div style={{ marginTop: 14 }}>
          <PlanPicker tiers={DAYCARE_TIERS} current={paying ? plan.tier : null} currentInterval={plan.interval || 'month'}
            hasPlan={paying} busy={busy} onChoose={choose} recommend={!paying ? fits : null}/>
          <PlanCredit facilityId={facility.id} paying={paying}/>
          {plan.has_billing && (
            <button className="bg" style={{ width: '100%', marginTop: 12 }} onClick={portal} disabled={!!busy}>
              {busy === 'portal' ? <Spinner size={12}/> : '💳 ' + tr('Card, invoices or cancel')}
            </button>
          )}
          <p style={{ fontSize: 11, color: 'var(--text-faint)', textAlign: 'center', margin: '10px 0 0' }}>
            {tr('Unlimited rooms and staff on every plan. Always free for parents. Secure checkout with Stripe; switching is prorated.')}
          </p>
        </div>
      )}
    </div>
  );
}
