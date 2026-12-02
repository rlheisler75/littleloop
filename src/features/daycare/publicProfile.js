import { supabase } from '../../lib/supabase';

// Daycare public profile (facility_profiles / get_public_daycare). Keep the ids in step
// with the check constraints in 20261202_daycare_public_profile.sql.
export const AGE_GROUPS = [
  { id: 'infants',    label: 'Infants',     icon: '🍼' },
  { id: 'toddlers',   label: 'Toddlers',    icon: '🧸' },
  { id: 'preschool',  label: 'Preschool',   icon: '🎨' },
  { id: 'school_age', label: 'School age',  icon: '🎒' },
];

export const PROGRAMS = [
  { id: 'full_time',           label: 'Full-time' },
  { id: 'part_time',           label: 'Part-time' },
  { id: 'before_after_school', label: 'Before & after school' },
  { id: 'drop_in',             label: 'Drop-in' },
  { id: 'summer',              label: 'Summer program' },
  { id: 'evenings',            label: 'Evenings' },
  { id: 'weekends',            label: 'Weekends' },
  { id: 'overnight',           label: 'Overnight' },
];

export const PUBLIC_BUCKET = 'facility-public';

export const photoUrl = path => path ? supabase.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl : '';

export const profileLink = slug => `https://littleloop.xyz/?daycare=${slug}`;

// "Sunshine Learning Center (demo)" -> "sunshine-learning-center-demo", 3–40 chars
export function slugify(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '');
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

export const INQUIRY_STATUSES = [
  { id: 'new',       label: 'New',       color: '#E8845C' },
  { id: 'contacted', label: 'Contacted', color: '#4AA3DF' },
  { id: 'toured',    label: 'Toured',    color: '#8B78D4' },
  { id: 'enrolled',  label: 'Enrolled',  color: '#5DBB8A' },
  { id: 'closed',    label: 'Closed',    color: '#8A9BB0' },
];
