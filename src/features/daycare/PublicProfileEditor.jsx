// Center tab → "Public page": the daycare's shareable page at littleloop.xyz/?daycare=slug.
// The director edits it (facility_profiles RLS); other staff just see and copy the link.
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import SectionLabel from '../../components/ui/SectionLabel';
import { errText } from './api';
import { AGE_GROUPS, PROGRAMS, PUBLIC_BUCKET, photoUrl, profileLink, slugify, SLUG_RE } from './publicProfile';
import { useT } from '../../lib/i18n';

const MAX_PHOTOS = 8;
const EMPTY = {
  is_public: false, slug: '', tagline: '', about: '', hours_text: '', age_groups: [], programs: [],
  meals_included: false, subsidy_accepted: false, show_license: true, show_address: false, show_phone: false,
  show_email: false, show_openings: true, tours_on: true, applications_on: false, app_fee_on: false, app_fee_amount: '', headline_photo_path: null, photo_paths: [], flyer_path: null,
};

function Toggle({ isOn, onToggle, disabled }) {
  return (
    <button type="button" onClick={disabled ? undefined : onToggle} aria-pressed={isOn} disabled={disabled}
      style={{ width: 44, height: 24, borderRadius: 12, border: 'none', padding: 0, cursor: disabled ? 'default' : 'pointer', transition: 'background .2s', flexShrink: 0,
        background: isOn ? 'var(--accent,#3A6FD4)' : 'var(--pill-bg)', position: 'relative', opacity: disabled ? .5 : 1 }}>
      <span style={{ position: 'absolute', top: 3, left: isOn ? 23 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .2s' }}/>
    </button>
  );
}

function ToggleRow({ label, sub, isOn, onToggle, disabled }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.45 }}>{sub}</div>}
      </div>
      <Toggle isOn={isOn} onToggle={onToggle} disabled={disabled}/>
    </div>
  );
}

function PickChips({ options, value, onChange }) {
  const t = useT();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
      {options.map(o => {
        const on = value.includes(o.id);
        return (
          <button key={o.id} type="button" onClick={() => onChange(on ? value.filter(x => x !== o.id) : [...value, o.id])}
            style={{ padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer',
              border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'color-mix(in srgb,var(--accent) 14%,transparent)' : 'var(--card-bg)',
              color: on ? 'var(--accent)' : 'var(--text-dim)' }}>
            {on ? '✓ ' : ''}{o.icon ? `${o.icon} ` : ''}{t(o.label)}
          </button>
        );
      })}
    </div>
  );
}

function LinkRow({ slug }) {
  const [copied, setCopied] = useState(false);
  const t = useT();
  const url = profileLink(slug);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, padding: '10px 12px', background: 'color-mix(in srgb,var(--accent) 8%,transparent)', borderRadius: 10, border: '1px solid color-mix(in srgb,var(--accent) 20%,transparent)', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, color: 'var(--text-dim)', flex: 1, minWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>littleloop.xyz/?daycare={slug}</span>
      <button type="button" className="bg" style={{ fontSize: 11, padding: '4px 10px' }}
        onClick={() => { navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
        {copied ? '✓ ' + t('Copied!') : '🔗 ' + t('Copy link')}
      </button>
      <a className="bg" href={url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, padding: '4px 10px', textDecoration: 'none' }}>{t('Open')} ↗</a>
    </div>
  );
}

export default function PublicProfileEditor({ facility, director }) {
  const [saved,   setSaved]   = useState(null);    // the row as stored (null = none yet)
  const [form,    setForm]    = useState(null);
  const [saving,  setSaving]  = useState(false);
  const [upBusy,  setUpBusy]  = useState('');      // 'headline' | 'gallery' | 'flyer'
  const [alert,   setAlert]   = useState(null);
  const fileRefs = { headline: useRef(), gallery: useRef(), flyer: useRef() };
  const t = useT();

  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error } = await supabase.from('facility_profiles').select('*').eq('facility_id', facility.id).maybeSingle();
      if (!live) return;
      if (error) console.error('load facility_profiles:', error);
      setSaved(data || null);
      setForm(data ? { ...EMPTY, ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v ?? EMPTY[k] ?? ''])) }
                   : { ...EMPTY, slug: slugify(facility.name) });
    })();
    return () => { live = false; };
  }, [facility.id]);

  if (!form) return <div className="card" style={{ padding: 18, marginTop: 16, textAlign: 'center' }}><Spinner/></div>;

  // Teachers, office, cooks: just the link
  if (!director) return (
    <div className="card" style={{ padding: '18px 18px 6px', marginTop: 16 }}>
      <SectionLabel>🌐 {t('Public page')}</SectionLabel>
      {saved?.is_public && saved.slug ? <>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 10 }}>{t('Share this link with families looking for care.')}</div>
        <LinkRow slug={saved.slug}/>
      </> : <div style={{ fontSize: 12, color: 'var(--text-faint)', paddingBottom: 12 }}>{t("{name} doesn't have a public page yet. A director can turn it on here.", { name: facility.name })}</div>}
    </div>
  );

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const flip = k => () => set(k, !form[k]);

  async function upload(kind, files) {
    const list = Array.from(files || []).filter(f => /^image\/(jpeg|png|webp|gif)$/.test(f.type));
    if (!list.length) { setAlert({ t: 'e', m: t('Choose a JPG, PNG, WebP or GIF image.') }); return; }
    if (list.some(f => f.size > 5 * 1024 * 1024)) { setAlert({ t: 'e', m: t('Each image must be under 5 MB.') }); return; }
    const room = kind === 'gallery' ? MAX_PHOTOS - form.photo_paths.length : 1;
    if (room <= 0) { setAlert({ t: 'e', m: t('Up to {n} photos.', { n: MAX_PHOTOS }) }); return; }
    setUpBusy(kind); setAlert(null);
    const paths = [];
    for (const file of list.slice(0, room)) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
      const path = `${facility.id}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage.from(PUBLIC_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) { console.error('upload:', error); setAlert({ t: 'e', m: t('Could not upload that image. Please try again.') }); break; }
      paths.push(path);
    }
    setUpBusy('');
    if (!paths.length) return;
    if (kind === 'gallery') set('photo_paths', [...form.photo_paths, ...paths]);
    else set(kind === 'headline' ? 'headline_photo_path' : 'flyer_path', paths[0]);
    setAlert({ t: 'i', m: t('Image added. Save to put it on your page.') });
  }

  async function save(e) {
    e.preventDefault();
    setAlert(null);
    const slug = form.slug.trim().toLowerCase();
    if (form.is_public && !slug) { setAlert({ t: 'e', m: t('Pick a link name to make the page public.') }); return; }
    if (slug && !SLUG_RE.test(slug)) { setAlert({ t: 'e', m: t('Link name: 3–40 lowercase letters, numbers and dashes, not starting or ending with a dash.') }); return; }
    const fee = Number(form.app_fee_amount);
    if (form.applications_on && form.app_fee_on && !(fee > 0 && fee <= 1000)) { setAlert({ t: 'e', m: t('Enter an application fee between $1 and $1,000, or turn the fee off.') }); return; }
    setSaving(true);
    const row = {
      facility_id: facility.id, is_public: form.is_public, slug: slug || null,
      tagline: form.tagline.trim() || null, about: form.about.trim() || null, hours_text: form.hours_text.trim() || null,
      age_groups: form.age_groups, programs: form.programs,
      meals_included: form.meals_included, subsidy_accepted: form.subsidy_accepted, show_license: form.show_license,
      show_address: form.show_address, show_phone: form.show_phone, show_email: form.show_email,
      show_openings: form.show_openings, tours_on: form.tours_on,
      applications_on: form.applications_on, app_fee_on: form.app_fee_on && form.applications_on,
      app_fee_amount: form.app_fee_amount === '' || form.app_fee_amount == null ? null : Math.round(fee * 100) / 100,
      headline_photo_path: form.headline_photo_path || null, photo_paths: form.photo_paths, flyer_path: form.flyer_path || null,
    };
    const { data, error } = await supabase.from('facility_profiles').upsert(row, { onConflict: 'facility_id' }).select().single();
    setSaving(false);
    if (error) {
      setAlert({ t: 'e', m: error.code === '23505' ? t('That link name is already taken. Try another.') : errText(error) });
      return;
    }
    // Remove images that are no longer on the page
    const keep = new Set([data.headline_photo_path, data.flyer_path, ...(data.photo_paths || [])].filter(Boolean));
    const gone = [saved?.headline_photo_path, saved?.flyer_path, ...(saved?.photo_paths || [])].filter(p => p && !keep.has(p));
    if (gone.length) supabase.storage.from(PUBLIC_BUCKET).remove(gone).then(({ error: rmErr }) => rmErr && console.error('remove old images:', rmErr));
    setSaved(data);
    setForm(f => ({ ...f, slug: data.slug || '' }));
    setAlert({ t: 's', m: data.is_public ? t('Saved. Your page is live.') : t('Saved. Your page stays private until you turn it on.') });
  }

  const thumb = (path, onRemove, wide) => (
    <div key={path} style={{ position: 'relative', width: wide ? '100%' : 96, aspectRatio: wide ? '3 / 1' : '4 / 3', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)',
      background: `center / cover no-repeat url("${photoUrl(path)}")` }}>
      <button type="button" onClick={onRemove} aria-label={t('Remove image')}
        style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,.6)', color: '#fff', cursor: 'pointer', fontSize: 13, lineHeight: '24px', padding: 0 }}>✕</button>
    </div>
  );

  const fileInput = (kind, multiple) => (
    <input ref={fileRefs[kind]} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple={multiple} style={{ display: 'none' }}
      onChange={e => { upload(kind, e.target.files); e.target.value = ''; }}/>
  );

  const missing = k => !facility[k]?.trim?.();

  return (
    <div className="card" style={{ padding: '18px 18px 8px', marginTop: 16 }}>
      <SectionLabel>🌐 {t('Public page')}</SectionLabel>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14, lineHeight: 1.5 }}>
        {t('A page families can find and share, with a "Request a tour" button. Put the link on your flyers, Facebook posts and Google listing.')}
      </div>
      {alert && <div className={`al al-${alert.t}`}>{alert.m}</div>}

      <form onSubmit={save}>
        <ToggleRow label={t('Make our daycare page public')} sub={t('Anyone with the link can see it. Children, families and staff are never shown.')}
          isOn={form.is_public} onToggle={flip('is_public')}/>

        <label className="fl">{t('Link name')}</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginBottom: 4 }}>
          <span style={{ fontSize: 12, color: 'var(--text-faint)', whiteSpace: 'nowrap', marginRight: 4 }}>littleloop.xyz/?daycare=</span>
          <input className="fi" value={form.slug} maxLength={40} style={{ marginBottom: 0 }}
            onChange={e => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}/>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 12 }}>{t('Lowercase letters, numbers and dashes.')}</div>
        {saved?.is_public && saved.slug && <LinkRow slug={saved.slug}/>}

        <label className="fl">{t('Tagline')}</label>
        <input className="fi" value={form.tagline} maxLength={120} onChange={e => set('tagline', e.target.value)} placeholder={t('e.g. Small, loving care where kids learn through play')}/>

        <label className="fl">{t('About us')}</label>
        <textarea className="fi" rows={5} value={form.about} maxLength={3000} onChange={e => set('about', e.target.value)}
          placeholder={t('Who you are, your approach, a typical day, what makes your daycare special…')}/>

        <label className="fl">{t('Hours')}</label>
        <input className="fi" value={form.hours_text} maxLength={120} onChange={e => set('hours_text', e.target.value)} placeholder={t('e.g. Mon–Fri, 6:30 am – 6:00 pm')}/>

        <label className="fl">{t('Ages we care for')}</label>
        <PickChips options={AGE_GROUPS} value={form.age_groups} onChange={v => set('age_groups', v)}/>

        <label className="fl">{t('Programs')}</label>
        <PickChips options={PROGRAMS} value={form.programs} onChange={v => set('programs', v)}/>

        <div className="fl" style={{ marginTop: 4 }}>{t('Badges')}</div>
        <ToggleRow label={'🛡️ ' + t('Show our license number')} isOn={form.show_license && !missing('license_number')} onToggle={flip('show_license')}
          disabled={missing('license_number')} sub={missing('license_number') ? t('Add your state license number in Daycare details above first.') : t('Shows "Licensed · #{n}".', { n: facility.license_number })}/>
        <ToggleRow label={'🍎 ' + t('Meals included')} isOn={form.meals_included} onToggle={flip('meals_included')}/>
        <ToggleRow label={'🤝 ' + t('We accept childcare assistance')} sub={t('State subsidy or other assistance programs.')} isOn={form.subsidy_accepted} onToggle={flip('subsidy_accepted')}/>

        <div className="fl" style={{ marginTop: 6 }}>{t('What families can see')}</div>
        <ToggleRow label={t('Openings by room')} sub={t("Open spots = each room's capacity minus children enrolled (from Rooms). Full rooms show “Waitlist”.")}
          isOn={form.show_openings} onToggle={flip('show_openings')}/>
        <ToggleRow label={t('“Request a tour” form')} sub={t('Requests come to you and the office as a notification and an email, and are listed under Families.')}
          isOn={form.tours_on} onToggle={flip('tours_on')}/>
        <ToggleRow label={t('“Apply” form')} sub={t("Families send a full application: parents, each child's birthday and room, start date and days needed. It lands under Families → Enrollment and the family gets a confirmation email.")}
          isOn={form.applications_on} onToggle={flip('applications_on')}/>
        {form.applications_on && (
          <div style={{ padding: '10px 12px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8, marginLeft: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{t('Application fee')}</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)', lineHeight: 1.45 }}>{t('Shown on the form and in the confirmation email. You can mark it paid or waive it for any family under Families → Enrollment.')}</div>
              </div>
              <Toggle isOn={form.app_fee_on} onToggle={flip('app_fee_on')}/>
            </div>
            {form.app_fee_on && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>$</span>
                <input className="fi" type="number" min="1" max="1000" step="0.01" inputMode="decimal" value={form.app_fee_amount}
                  onChange={e => set('app_fee_amount', e.target.value)} placeholder="50.00" aria-label={t('Application fee amount')} style={{ marginBottom: 0, maxWidth: 140 }}/>
              </div>
            )}
          </div>
        )}
        <ToggleRow label={t('Phone number')} isOn={form.show_phone && !missing('phone')} onToggle={flip('show_phone')} disabled={missing('phone')}
          sub={missing('phone') ? t('Add a phone number in Daycare details above first.') : facility.phone}/>
        <ToggleRow label={t('Email address')} isOn={form.show_email && !missing('email')} onToggle={flip('show_email')} disabled={missing('email')}
          sub={missing('email') ? t('Add an email in Daycare details above first.') : facility.email}/>
        <ToggleRow label={t('Street address')} isOn={form.show_address && !missing('address_line1')} onToggle={flip('show_address')} disabled={missing('address_line1')}
          sub={missing('address_line1') ? t('Add your street address in Daycare details above first.') : t("Leave off for a home daycare if you'd rather share it only after a call. City and state always show.")}/>

        <div className="fl" style={{ marginTop: 6 }}>{t('Banner photo')}</div>
        {fileInput('headline', false)}
        {form.headline_photo_path
          ? <div style={{ marginBottom: 12 }}>{thumb(form.headline_photo_path, () => set('headline_photo_path', null), true)}</div>
          : <button type="button" className="bg" style={{ marginBottom: 12, fontSize: 12 }} disabled={!!upBusy} onClick={() => fileRefs.headline.current?.click()}>
              {upBusy === 'headline' ? <Spinner size={12}/> : '🖼️ ' + t('Add a banner photo')}</button>}

        <div className="fl">{t('Photos')} ({form.photo_paths.length}/{MAX_PHOTOS})</div>
        {fileInput('gallery', true)}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          {form.photo_paths.map(p => thumb(p, () => set('photo_paths', form.photo_paths.filter(x => x !== p))))}
        </div>
        {form.photo_paths.length < MAX_PHOTOS && (
          <button type="button" className="bg" style={{ marginBottom: 6, fontSize: 12 }} disabled={!!upBusy} onClick={() => fileRefs.gallery.current?.click()}>
            {upBusy === 'gallery' ? <Spinner size={12}/> : '📷 ' + t('Add photos')}</button>
        )}
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 12, lineHeight: 1.5 }}>
          {t('Rooms, play areas and outdoor space. Only use photos of children whose parents said yes to public photos.')}
        </div>

        <div className="fl">{t('Flyer')}</div>
        {fileInput('flyer', false)}
        {form.flyer_path
          ? <div style={{ marginBottom: 12 }}>{thumb(form.flyer_path, () => set('flyer_path', null))}</div>
          : <button type="button" className="bg" style={{ marginBottom: 12, fontSize: 12 }} disabled={!!upBusy} onClick={() => fileRefs.flyer.current?.click()}>
              {upBusy === 'flyer' ? <Spinner size={12}/> : '📄 ' + t('Add your flyer')}</button>}

        <button type="submit" className="bp" disabled={saving || !!upBusy} style={{ marginBottom: 14, display: 'block' }}>
          {saving ? <Spinner/> : t('Save public page')}
        </button>
      </form>
    </div>
  );
}
