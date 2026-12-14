// Director-made training courses (20261218_daycare_courses.sql): who has to take each course,
// when it's due, renewals, and the printable certificate. Grading happens on the server
// (daycare_course_submit); the answer key never reaches staff.
import { supabase } from '../../lib/supabase';
import { esc, printWindow } from './learning';
import { roleLabel } from './api';

export const COURSE_ROLES = ['director', 'office', 'teacher', 'cook', 'housekeeper'];
const DAY = 864e5;

const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };
export const fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';

// Status of one course for one staff member.
// -> { key: done|overdue|due|todo|optional, label, due: Date|null, expires: Date|null, pass: attempt|null, best: attempt|null }
export function courseStatus(course, staff, attempts, now = new Date()) {
  const mine = attempts.filter(a => a.course_id === course.id && a.staff_id === staff.id);
  const passes = mine.filter(a => a.passed && a.certificate_no).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pass = passes[0] || null;
  const best = mine.slice().sort((a, b) => b.score / b.total - a.score / a.total)[0] || null;
  const required = (course.roles || []).includes(staff.role);
  const expires = pass && course.renew_months ? addMonths(pass.created_at, course.renew_months) : null;
  if (pass && (!expires || expires > now)) return { key: 'done', label: 'Done', due: null, expires, pass, best };
  if (!required) return { key: 'optional', label: pass ? 'Expired' : 'Optional', due: null, expires, pass, best };
  let due = null;
  if (pass && expires) due = expires;                                    // renewal
  else if (course.due_days) {
    const start = Math.max(new Date(staff.hire_date ? staff.hire_date + 'T12:00:00' : staff.created_at).getTime(), new Date(course.created_at).getTime());
    due = new Date(start + course.due_days * DAY);
  }
  if (due && due < now) return { key: 'overdue', label: 'Overdue', due, expires, pass, best };
  if (due && due - now < 14 * DAY) return { key: 'due', label: 'Due soon', due, expires, pass, best };
  return { key: 'todo', label: pass ? 'Renew' : 'To do', due, expires, pass, best };
}

export const STATUS_COLOR = { done: '#2E8B57', overdue: '#C0392B', due: '#C77700', todo: '#2563EB', optional: '#7A7A7A' };

export const whoText = c => !c.roles?.length ? 'Optional for everyone'
  : c.roles.length === COURSE_ROLES.length ? 'Required for all staff'
  : `Required for ${c.roles.map(r => roleLabel(r).toLowerCase() + 's').join(', ').replace(/, ([^,]*)$/, ' and $1')}`;

export function videoEmbed(url) {
  if (!url) return null;
  let m = url.match(/^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = url.match(/^https:\/\/(?:www\.)?vimeo\.com\/(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return null;
}

export async function loadCourses(facilityId, manager) {
  let q = supabase.from('daycare_courses').select('*').eq('facility_id', facilityId).order('created_at');
  if (!manager) q = q.eq('published', true);
  const [{ data: courses, error }, { data: attempts }] = await Promise.all([
    q,
    supabase.from('daycare_course_attempts').select('id, course_id, staff_id, score, total, passed, certificate_no, training_id, course_title, hours, created_at')
      .eq('facility_id', facilityId).order('created_at', { ascending: false }),
  ]);
  return { courses: courses || [], attempts: attempts || [], error };
}

export function printCertificate({ attempt, staffName, facilityName, course }) {
  const css = `@page{size:landscape;margin:0}body{margin:0}
    .c{box-sizing:border-box;width:100%;height:100vh;padding:48px;display:flex}
    .b{flex:1;border:10px double #E0702B;border-radius:18px;padding:40px 56px;text-align:center;display:flex;flex-direction:column;justify-content:center}
    .k{letter-spacing:.3em;text-transform:uppercase;color:#B07800;font-size:14px;font-weight:700}
    .n{font-size:40px;font-weight:700;margin:18px 0 6px;font-family:Georgia,serif}
    .t{font-size:26px;font-weight:700;margin:10px 0;font-family:Georgia,serif}
    .s{color:#475569;font-size:15px;line-height:1.6}
    .f{display:flex;justify-content:space-between;margin-top:40px;font-size:13px;color:#475569}
    .f div{border-top:1px solid #94a3b8;padding-top:6px;min-width:220px}`;
  const hours = attempt.hours ? ` · ${Number(attempt.hours)} training hour${Number(attempt.hours) === 1 ? '' : 's'}` : '';
  printWindow(`Certificate - ${course?.title || attempt.course_title}`, css, `<div class="c"><div class="b">
    <div class="k">Certificate of completion</div>
    <div class="s" style="margin-top:22px">This certifies that</div>
    <div class="n">${esc(staffName)}</div>
    <div class="s">completed the course</div>
    <div class="t">${esc(course?.title || attempt.course_title)}</div>
    <div class="s">at ${esc(facilityName)} with a quiz score of ${attempt.score} of ${attempt.total}${hours}</div>
    <div class="f"><div>Completed ${esc(fmtDate(attempt.created_at))}</div><div>Certificate ${esc(attempt.certificate_no)}</div><div>${esc(course?.trainer || facilityName)}</div></div>
  </div></div>`);
}
