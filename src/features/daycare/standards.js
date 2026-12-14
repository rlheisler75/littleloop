import { supabase } from '../../lib/supabase';
import { localDate, addDays, fmtDate } from './enrollment';
import { DOMAINS, domainOf, LEVELS, levelOf, areaOf, DAYS, weekText, childName, esc, printWindow, newId } from './learning';

// Learning standards, child portfolios and weekly overviews (part D).

export const STD_BANDS = [
  { id: 'all',            label: 'All ages' },
  { id: 'infant',         label: 'Infants' },
  { id: 'toddler',        label: 'Toddlers' },
  { id: 'infant_toddler', label: 'Infants & toddlers' },
  { id: 'preschool',      label: 'Preschool' },
];
export const stdBandOf = id => STD_BANDS.find(b => b.id === id) || STD_BANDS[0];

// Does a standard apply to a child in this skills band (infant / toddler / preschool)?
export const bandMatches = (stdBand, childBand) =>
  stdBand === 'all' || !childBand || stdBand === childBand || (stdBand === 'infant_toddler' && childBand !== 'preschool');

export const stdLabel = s => s ? `${s.code ? s.code + ' · ' : ''}${s.statement}` : '';

// ── Starter: Head Start Early Learning Outcomes Framework (ELOF), sub-domain level ──────────
// Federal, free to use, and what most state standards line up with. Each daycare can add its own
// state's standards by CSV (code, area, statement, ages) and link any of them to checklist skills.
export const ELOF_NAME = 'Head Start ELOF (sub-domains)';
const ELOF = {
  infant_toddler: [
    ['IT-ATL', 'Approaches to Learning', ['Emotional and Behavioral Self-Regulation', 'Cognitive Self-Regulation (Executive Functioning)', 'Initiative and Curiosity']],
    ['IT-SE',  'Social and Emotional Development', ['Relationships with Adults', 'Relationships with Other Children', 'Emotional Functioning', 'Sense of Identity and Belonging']],
    ['IT-LC',  'Language and Communication', ['Attending and Understanding', 'Communicating and Speaking', 'Vocabulary', 'Emergent Literacy']],
    ['IT-C',   'Cognition', ['Exploration and Discovery', 'Memory', 'Reasoning and Problem-Solving', 'Emergent Mathematical Thinking', 'Imitation and Symbolic Representation and Play']],
    ['IT-PMP', 'Perceptual, Motor, and Physical Development', ['Perception', 'Gross Motor', 'Fine Motor', 'Health, Safety, and Nutrition']],
  ],
  preschool: [
    ['P-ATL',  'Approaches to Learning', ['Emotional and Behavioral Self-Regulation', 'Cognitive Self-Regulation (Executive Functioning)', 'Initiative and Curiosity', 'Creativity']],
    ['P-SE',   'Social and Emotional Development', ['Relationships with Adults', 'Relationships with Other Children', 'Emotional Functioning', 'Sense of Identity and Belonging']],
    ['P-LC',   'Language and Communication', ['Attending and Understanding', 'Communicating and Speaking', 'Vocabulary']],
    ['P-LIT',  'Literacy', ['Phonological Awareness', 'Print and Alphabet Knowledge', 'Comprehension and Text Structure', 'Writing']],
    ['P-MATH', 'Mathematics Development', ['Counting and Cardinality', 'Operations and Algebraic Thinking', 'Measurement', 'Geometry and Spatial Sense']],
    ['P-SCI',  'Scientific Reasoning', ['Scientific Inquiry', 'Reasoning and Problem-Solving']],
    ['P-PMP',  'Perceptual, Motor, and Physical Development', ['Gross Motor', 'Fine Motor', 'Health, Safety, and Nutrition']],
  ],
};
export function elofRows(facilityId) {
  const rows = []; let sort = 0;
  for (const [band, groups] of Object.entries(ELOF))
    for (const [prefix, area, subs] of groups)
      subs.forEach(sub => rows.push({ facility_id: facilityId, framework: ELOF_NAME, code: prefix, area, statement: sub, band, sort: (sort += 10) }));
  return rows;
}

// Map a CSV "ages" cell to a band
export function bandFromText(t) {
  const s = String(t || '').toLowerCase();
  if (!s.trim() || /all/.test(s)) return 'all';
  if (/pre|3|4|5/.test(s)) return 'preschool';
  if (/inf/.test(s) && /tod/.test(s)) return 'infant_toddler';
  if (/inf|baby|0/.test(s)) return 'infant';
  if (/tod|1|2/.test(s)) return 'toddler';
  return 'all';
}

// ── Data ─────────────────────────────────────────────────────────────────────
export async function loadStandards(facilityId) {
  const { data, error } = await supabase.from('facility_standards').select('*').eq('facility_id', facilityId)
    .order('framework').order('sort').order('code');
  if (error) console.error('loadStandards:', error);
  return data || [];
}

export const PORTFOLIO_BUCKET = 'portfolio-photos';
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
export const PHOTO_MAX = 10 * 1024 * 1024;

export const KINDS = [
  { id: 'moment',    icon: '📸', label: 'Learning moment' },
  { id: 'work',      icon: '🖍️', label: 'Work sample' },
  { id: 'milestone', icon: '⭐', label: 'Milestone' },
  { id: 'note',      icon: '📝', label: 'Observation note' },
];
export const kindOf = id => KINDS.find(k => k.id === id) || KINDS[0];

export async function uploadPortfolioPhoto(facilityId, childId, file) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
  const path = `${facilityId}/${childId}/${newId()}.${ext}`;
  const { error } = await supabase.storage.from(PORTFOLIO_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return path;
}

// Same photo into another child's folder (a group moment saved to several portfolios)
export async function copyPortfolioPhoto(path, facilityId, childId) {
  const to = `${facilityId}/${childId}/${newId()}.${path.split('.').pop()}`;
  const { error } = await supabase.storage.from(PORTFOLIO_BUCKET).copy(path, to);
  if (error) throw error;
  return to;
}

export async function removePortfolioPhotos(paths) {
  if (!paths?.length) return;
  const { error } = await supabase.storage.from(PORTFOLIO_BUCKET).remove(paths);
  if (error) console.error('remove portfolio photos:', error);
}

// Signed URLs for many paths at once: { path: url }
export async function photoUrls(paths) {
  const list = [...new Set((paths || []).filter(Boolean))];
  if (!list.length) return {};
  const { data, error } = await supabase.storage.from(PORTFOLIO_BUCKET).createSignedUrls(list, 3600);
  if (error) { console.error('portfolio photo urls:', error); return {}; }
  return Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
}

// ── Weekly overview snapshot ─────────────────────────────────────────────────
// Built by staff when the overview is written; parents only ever see this frozen copy.
export async function buildWeekSnapshot({ facilityId, child, roomId, week }) {
  const from = week, to = addDays(week, 6);
  const startTs = new Date(from + 'T00:00:00').toISOString(), endTs = new Date(addDays(week, 7) + 'T00:00:00').toISOString();
  const [{ data: ins }, { data: plan }, { data: obs }, { data: entries }, { data: logs }] = await Promise.all([
    supabase.from('checkins').select('checked_at').eq('facility_id', facilityId).eq('child_id', child.id).eq('status', 'in').gte('checked_at', startTs).lt('checked_at', endTs),
    roomId ? supabase.from('lesson_plans').select('theme, activities').eq('classroom_id', roomId).eq('week_start', week).eq('status', 'published').maybeSingle() : { data: null },
    supabase.from('skill_observations').select('skill_id, level, observed_on, created_at, facility_skills(name, domain)')
      .eq('facility_id', facilityId).eq('child_id', child.id).gte('observed_on', from).lte('observed_on', to)
      .order('observed_on', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('portfolio_entries').select('id, shared').eq('facility_id', facilityId).eq('child_id', child.id).gte('observed_on', from).lte('observed_on', to),
    supabase.from('care_logs').select('kind').eq('facility_id', facilityId).eq('child_id', child.id).gte('day', from).lte('day', to),
  ]);
  const days = [...new Set((ins || []).map(r => localDate(new Date(r.checked_at))))];
  const seen = new Set(), skills = [];
  for (const o of obs || []) {
    if (seen.has(o.skill_id) || !o.facility_skills) continue;
    seen.add(o.skill_id);
    skills.push({ name: o.facility_skills.name, domain: o.facility_skills.domain, level: o.level });
  }
  const counts = {};
  for (const l of logs || []) counts[l.kind] = (counts[l.kind] || 0) + 1;
  return {
    days_in: days.length,
    days: days.sort(),
    theme: plan?.theme || null,
    activities: (plan?.activities || []).slice(0, 40).map(a => ({ day: a.day, area: a.area, title: a.title })),
    skills: skills.slice(0, 40),
    entry_ids: (entries || []).filter(e => e.shared).map(e => e.id),
    unshared_entries: (entries || []).filter(e => !e.shared).length,
    counts,
  };
}

// ── Printing ─────────────────────────────────────────────────────────────────
export function printPortfolio({ child, entries, urls, standards, skills, facilityName, roomName, range }) {
  const std = Object.fromEntries((standards || []).map(s => [s.id, s]));
  const sk = Object.fromEntries((skills || []).map(s => [s.id, s]));
  const body = entries.map(e => {
    const tags = [
      ...(e.domains || []).map(d => domainOf(d).label),
      ...(e.skill_ids || []).map(id => sk[id]?.name).filter(Boolean),
      ...(e.standard_ids || []).map(id => std[id] && stdLabel(std[id])).filter(Boolean),
    ];
    return `<div class="entry"><div class="when">${esc(fmtDate(e.observed_on))} · ${esc(kindOf(e.kind).label)}${e.created_by_name ? ` · ${esc(e.created_by_name)}` : ''}</div>
      <h2>${esc(e.title)}</h2>
      ${(e.photo_paths || []).filter(p => urls[p]).map(p => `<img src="${esc(urls[p])}">`).join('')}
      ${e.story ? `<p>${esc(e.story).replace(/\n/g, '<br>')}</p>` : ''}
      ${tags.length ? `<div class="tags">${tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
  }).join('');
  printWindow(`Portfolio: ${childName(child)}`, `
    .entry{break-inside:avoid;border-top:1px solid #e2e8f0;padding:12px 0}
    .entry h2{font-size:16px;margin:2px 0 6px}.when{font-size:11px;color:#64748b}
    .entry img{max-width:46%;max-height:240px;margin:0 8px 8px 0;border-radius:6px;vertical-align:top}
    .entry p{font-size:13px;line-height:1.5;margin:4px 0}
    .tags span{display:inline-block;font-size:10px;background:#f1f5f9;border-radius:10px;padding:2px 8px;margin:2px 4px 0 0;color:#334155}`,
    `<h1>${esc(childName(child))}'s portfolio</h1>
     <div class="sub">${esc(facilityName || '')}${roomName ? ` · ${esc(roomName)}` : ''}${range ? ` · ${esc(range)}` : ''} · ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}</div>
     ${body || '<p>No entries.</p>'}`);
}

export function printCoverage({ rows, facilityName, roomName, range }) {
  printWindow('Standards coverage', `
    table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:5px;text-align:left;vertical-align:top}
    th{background:#f1f5f9}td.n{text-align:center;width:70px}.gap{color:#b45309;font-weight:bold}`,
    `<h1>Standards coverage</h1><div class="sub">${esc(facilityName || '')}${roomName ? ` · ${esc(roomName)}` : ''} · ${esc(range)}</div>
     <table><tr><th>Standard</th><th>Area</th><th>Lesson activities</th><th>Portfolio entries</th><th>Skill observations</th></tr>
     ${rows.map(r => `<tr><td>${esc(stdLabel(r.s))}</td><td>${esc(r.s.area)}</td>
       <td class="n ${r.acts ? '' : 'gap'}">${r.acts || '—'}</td><td class="n ${r.entries ? '' : 'gap'}">${r.entries || '—'}</td><td class="n">${r.obs || '—'}</td></tr>`).join('')}
     </table>`);
}

export function printWeeklyOverview(ov, child, facilityName, roomName) {
  const s = ov.snapshot || {};
  const acts = DAYS.map(d => {
    const list = (s.activities || []).filter(a => a.day === d.n);
    return list.length ? `<div><b>${d.label}:</b> ${list.map(a => esc(a.title)).join(', ')}</div>` : '';
  }).join('');
  printWindow(`Week of ${weekText(ov.week_start)}: ${childName(child)}`, `
    h2{font-size:15px;margin:16px 0 6px;color:#334155}div,li{font-size:13px;line-height:1.5}
    .note{padding:8px 10px;background:#f8fafc;border-left:3px solid #94a3b8;white-space:pre-wrap}`,
    `<h1>${esc(childName(child))}: week of ${esc(weekText(ov.week_start))}</h1>
     <div class="sub">${esc(facilityName || '')}${roomName ? ` · ${esc(roomName)}` : ''}${ov.sent_by_name ? ` · from ${esc(ov.sent_by_name)}` : ''}</div>
     ${ov.note ? `<div class="note">${esc(ov.note)}</div>` : ''}
     <h2>At a glance</h2><div>${s.days_in || 0} day${s.days_in === 1 ? '' : 's'} at daycare${s.theme ? ` · Theme: <b>${esc(s.theme)}</b>` : ''}</div>
     ${acts ? `<h2>What we did</h2>${acts}` : ''}
     ${(s.skills || []).length ? `<h2>Skills we noticed</h2><ul>${s.skills.map(k => `<li>${esc(k.name)}: ${esc(levelOf(k.level)?.label || '')}</li>`).join('')}</ul>` : ''}`);
}

export { DOMAINS, domainOf, LEVELS, levelOf, areaOf };
