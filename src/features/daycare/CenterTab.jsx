import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import { roleLabel, errText } from './api';
import EnrollmentSetup from './EnrollmentSetup';
import DaycarePlanCard from './DaycarePlanCard';
import PublicProfileEditor from './PublicProfileEditor';
import LobbySetup from './LobbySetup';
import { useT } from '../../lib/i18n';

const FIELDS = [
  ['name', 'Daycare name', 120], ['phone', 'Phone', 40], ['email', 'Email', 200],
  ['address_line1', 'Street address', 200], ['city', 'City', 100], ['state', 'State', 40], ['zip', 'ZIP', 20],
  ['license_number', 'State license number', 80],
];

// The daycare's details. Directors edit; everyone else sees them.
export default function CenterTab({ facility, me, director, manager, onFacilityChanged, session, plan, onPlanChanged }) {
  const t = useT();
  const [form,   setForm]   = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, facility[k] || ''])));
  const [saving, setSaving] = useState(false);
  const [alert,  setAlert]  = useState(null);

  useEffect(() => { setForm(Object.fromEntries(FIELDS.map(([k]) => [k, facility[k] || '']))); }, [facility.id]);

  async function save(e) {
    e.preventDefault();
    if (!form.name.trim()) { setAlert({ t: 'e', m: t('The daycare needs a name.') }); return; }
    setSaving(true); setAlert(null);
    const row = Object.fromEntries(FIELDS.map(([k]) => [k, form[k].trim() || null]));
    const { error } = await supabase.from('facilities').update(row).eq('id', facility.id);
    setSaving(false);
    if (error) { setAlert({ t: 'e', m: errText(error) }); return; }
    setAlert({ t: 's', m: t('Saved.') });
    onFacilityChanged();
  }

  return (
    <div style={{ maxWidth: 640 }}>
      {manager && <DaycarePlanCard session={session} facility={facility} plan={plan} onChanged={onPlanChanged}/>}
      <div className="card" style={{ padding: '18px 18px 8px', marginBottom: 16 }}>
        <SectionLabel>{t('Your account here')}</SectionLabel>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{me.name || t('You')}</div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>{t('{role} at {place}', { role: t(roleLabel(me.role)), place: facility.name })}</div>
      </div>

      <div className="card" style={{ padding: '18px 18px 6px' }}>
        <SectionLabel>{t('Daycare details')}</SectionLabel>
        {alert && <div className={`al al-${alert.t}`}>{alert.m}</div>}
        {director ? (
          <form onSubmit={save}>
            {FIELDS.map(([k, label, max]) => (
              <div key={k}>
                <label className="fl">{t(label)}</label>
                <input className="fi" value={form[k]} maxLength={max} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                  type={k === 'email' ? 'email' : 'text'} inputMode={k === 'phone' ? 'tel' : undefined}/>
              </div>
            ))}
            <button type="submit" className="bp" disabled={saving} style={{ marginBottom: 14 }}>{saving ? <Spinner/> : t('Save details')}</button>
          </form>
        ) : (
          <div style={{ paddingBottom: 12 }}>
            {FIELDS.filter(([k]) => facility[k]).map(([k, label]) => (
              <div key={k} style={{ fontSize: 13, marginBottom: 6 }}><span style={{ color: 'var(--text-faint)', fontWeight: 700 }}>{t(label)}: </span>{facility[k]}</div>
            ))}
            <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 8 }}>{t('Only a director can change these.')}</div>
          </div>
        )}
      </div>

      <PublicProfileEditor facility={facility} director={director}/>

      {manager && <EnrollmentSetup facilityId={facility.id}/>}
      {manager && <LobbySetup facilityId={facility.id}/>}
    </div>
  );
}
