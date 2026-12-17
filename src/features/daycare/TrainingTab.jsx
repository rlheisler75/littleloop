// Training: courses the director/office write (lessons + a quiz), taken by staff in the app.
// Passing gives a printable certificate and, when the course says so, training hours in the
// Compliance file (verified there like any other training).
// Course titles, lessons and quiz text are the daycare's own words; the certificate stays English.
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import Spinner from '../../components/ui/Spinner';
import { Confirm } from '../../components/ui/Modal';
import { errText, roleLabel } from './api';
import { COURSE_ROLES, courseStatus, STATUS_COLOR, videoEmbed, loadCourses, printCertificate } from './courses';
import { useT, tc, dateLocale } from '../../lib/i18n';

const small = { fontSize: 12, padding: '5px 10px' };
const fmtD = d => d ? new Date(d).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const roleGroup = (t, r) => t('{role}s', { role: t(roleLabel(r)) });
function whoT(t, c) {
  if (!c.roles?.length) return t('Optional for everyone');
  if (c.roles.length === COURSE_ROLES.length) return t('Required for all staff');
  const names = c.roles.map(r => roleGroup(t, r).toLowerCase());
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${t('and')} ${names[names.length - 1]}` : names[0];
  return t('Required for {list}', { list });
}

function Chip({ st }) {
  const t = useT();
  return (
    <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
      color: STATUS_COLOR[st.key], background: `${STATUS_COLOR[st.key]}1a`, border: `1px solid ${STATUS_COLOR[st.key]}40` }}>
      {tc('comp', st.label)}{st.key === 'done' && st.expires ? ` · ${t('until {date}', { date: fmtD(st.expires) })}` : st.due && st.key !== 'done' ? ` · ${fmtD(st.due)}` : ''}
    </span>
  );
}

export default function TrainingTab({ facility, facilityId, me, manager }) {
  const t = useT();
  const [d, setD] = useState(null);
  const [staff, setStaff] = useState([]);
  const [view, setView] = useState('mine');
  const [taking, setTaking] = useState(null);     // course
  const [editing, setEditing] = useState(null);   // course | 'new'
  const [err, setErr] = useState('');
  const [mine, setMine] = useState(null);         // my hire date (for "due within N days of hire")

  const load = useCallback(async () => {
    const [r, { data: self }] = await Promise.all([
      loadCourses(facilityId, manager),
      supabase.from('facility_staff').select('hire_date, created_at').eq('id', me.id).maybeSingle(),
    ]);
    if (r.error) setErr(errText(r.error));
    setMine(self || {});
    setD(r);
    if (manager) {
      const { data } = await supabase.from('facility_staff').select('id, name, email, role, hire_date, created_at')
        .eq('facility_id', facilityId).eq('status', 'active').order('name');
      setStaff(data || []);
    }
  }, [facilityId, manager, me.id]);
  useEffect(() => { load(); }, [load]);

  if (!d || !mine) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;
  if (taking) return <CoursePlayer course={taking} me={me} facility={facility} onClose={() => { setTaking(null); load(); }}/>;
  if (editing) return <CourseEditor course={editing === 'new' ? null : editing} facilityId={facilityId}
    onClose={() => { setEditing(null); load(); }} onTry={c => { setEditing(null); setTaking(c); }}/>;

  const meRow = { ...me, hire_date: mine.hire_date || null, created_at: mine.created_at || new Date().toISOString() };
  const published = d.courses.filter(c => c.published);
  const views = [{ id: 'mine', label: t('My training') }, ...(manager ? [{ id: 'courses', label: t('Courses') }, { id: 'progress', label: t('Staff progress') }] : [])];

  return (
    <div style={{ maxWidth: 820 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600 }}>{t('Training')}</div>
        {views.length > 1 && <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {views.map(v => <button key={v.id} className="chip" onClick={() => setView(v.id)}
            style={{ cursor: 'pointer', fontSize: 12, fontWeight: 700, background: view === v.id ? 'var(--accent)' : undefined, color: view === v.id ? '#fff' : undefined }}>{v.label}</button>)}
        </div>}
      </div>
      {err && <div className="al al-e" onClick={() => setErr('')}>{err}</div>}

      {view === 'mine' && <MyTraining courses={published} attempts={d.attempts.filter(a => a.staff_id === me.id)} me={meRow}
        facility={facility} onTake={setTaking} manager={manager} onBuild={() => setView('courses')}/>}
      {view === 'courses' && <CourseList d={d} staff={staff} onEdit={setEditing}/>}
      {view === 'progress' && <Progress d={d} staff={staff} facility={facility}/>}
    </div>
  );
}

// ── Everyone: my courses and certificates ────────────────────────────────────
function MyTraining({ courses, attempts, me, facility, onTake, manager, onBuild }) {
  const t = useT();
  const rows = courses.map(c => ({ c, st: courseStatus(c, me, attempts) }));
  const order = { overdue: 0, due: 1, todo: 2, optional: 3, done: 4 };
  rows.sort((a, b) => order[a.st.key] - order[b.st.key]);
  const certs = attempts.filter(a => a.passed && a.certificate_no);
  if (!courses.length) return (
    <div className="es"><div className="ic">🎓</div><h3>{t('No courses yet')}</h3>
      <p>{manager ? t('Write a course for your staff: a few short lessons and a quiz. Passing gives a certificate and training hours.') : t('When your director adds training courses, they show up here.')}</p>
      {manager && <button className="bp" onClick={onBuild}>{t('Build a course')}</button>}</div>
  );
  return (
    <>
      {rows.map(({ c, st }) => (
        <div key={c.id} className="card" style={{ padding: '12px 14px', marginBottom: 8, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{c.title}</div>
            {c.summary && <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 2 }}>{c.summary}</div>}
            <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 4 }}>
              {c.hours ? `${Number(c.hours)} h · ` : ''}{t('Pass at {pct}%', { pct: c.pass_pct })}{c.renew_months ? ` · ${t('renew every {n} months', { n: c.renew_months })}` : ''}
              {st.best ? ` · ${t('best try {score}/{total}', { score: st.best.score, total: st.best.total })}` : ''}
            </div>
          </div>
          <Chip st={st}/>
          <button className={st.key === 'done' ? 'bg' : 'bp'} style={small} onClick={() => onTake(c)}>{st.key === 'done' ? t('Review') : st.best ? t('Try again') : t('Start')}</button>
        </div>
      ))}
      {certs.length > 0 && <>
        <div style={{ fontSize: 13, fontWeight: 800, margin: '18px 0 6px' }}>{t('My certificates')}</div>
        {certs.map(a => (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 0', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 160 }}>🎓 {a.course_title}</span>
            <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{fmtD(a.created_at)} · {a.certificate_no}</span>
            <button className="bg" style={small} onClick={() => printCertificate({ attempt: a, staffName: me.name, facilityName: facility.name, course: courses.find(c => c.id === a.course_id) })}>🖨️ {t('Print')}</button>
          </div>
        ))}
      </>}
    </>
  );
}

// ── Taking a course: lessons, then the quiz ──────────────────────────────────
function CoursePlayer({ course, me, facility, onClose }) {
  const t = useT();
  const [lessons, setLessons] = useState(null);
  const [quiz, setQuiz] = useState(null);
  const [step, setStep] = useState(0);            // 0..lessons.length-1 = lesson, lessons.length = quiz
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      const [{ data: l, error: e1 }, { data: q, error: e2 }] = await Promise.all([
        supabase.from('daycare_course_lessons').select('*').eq('course_id', course.id).order('sort').order('id'),
        supabase.rpc('daycare_course_quiz', { p_course: course.id }),
      ]);
      if (e1 || e2) setErr(errText(e1 || e2));
      setLessons(l || []); setQuiz(q || []);
    })();
  }, [course.id]);

  if (!lessons || !quiz) return <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>;
  const atQuiz = step >= lessons.length;
  const pick = (qid, i, multi) => setAnswers(a => {
    const cur = a[qid] || [];
    return { ...a, [qid]: multi ? (cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]) : [i] };
  });
  const unanswered = quiz.filter(q => !(answers[q.id] || []).length).length;

  async function submit() {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('daycare_course_submit', { p_course: course.id, p_answers: answers });
    setBusy(false);
    if (error) { setErr(errText(error)); return; }
    setResult(data); window.scrollTo?.(0, 0);
  }
  const rightOf = id => result?.results?.find(r => r.id === id)?.right;
  const hrs = Number(course.hours);

  return (
    <div style={{ maxWidth: 760 }}>
      <button className="bg" style={{ ...small, marginBottom: 10 }} onClick={onClose}>← {t('Back to training')}</button>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600 }}>{course.title}</div>
      <div style={{ display: 'flex', gap: 4, margin: '10px 0 14px', flexWrap: 'wrap' }}>
        {lessons.map((l, i) => <button key={l.id} className="chip" onClick={() => setStep(i)}
          style={{ cursor: 'pointer', fontSize: 11, fontWeight: 700, background: step === i ? 'var(--accent)' : undefined, color: step === i ? '#fff' : undefined }}>{i + 1}. {l.title}</button>)}
        {quiz.length > 0 && <button className="chip" onClick={() => setStep(lessons.length)}
          style={{ cursor: 'pointer', fontSize: 11, fontWeight: 700, background: atQuiz ? 'var(--accent)' : undefined, color: atQuiz ? '#fff' : undefined }}>✏️ {t('Quiz')}</button>}
      </div>
      {err && <div className="al al-e">{err}</div>}

      {!atQuiz && lessons[step] && (() => {
        const l = lessons[step], emb = videoEmbed(l.video_url);
        return (
          <div className="card" style={{ padding: '16px 18px' }}>
            <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 8 }}>{l.title}</div>
            {emb && <div style={{ position: 'relative', paddingTop: '56.25%', marginBottom: 12, borderRadius: 12, overflow: 'hidden', background: '#000' }}>
              <iframe src={emb} title={l.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}/></div>}
            {l.video_url && !emb && <a href={l.video_url} target="_blank" rel="noopener noreferrer" className="bg" style={{ ...small, display: 'inline-block', marginBottom: 10, textDecoration: 'none' }}>▶ {t('Open the video or page')}</a>}
            {l.body && <div style={{ fontSize: 14, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{l.body}</div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
              <button className="bg" style={small} disabled={step === 0} onClick={() => setStep(s => s - 1)}>← {t('Back')}</button>
              <button className="bp" style={small} onClick={() => setStep(s => s + 1)} disabled={step === lessons.length - 1 && !quiz.length}>
                {step === lessons.length - 1 ? (quiz.length ? `${t('Take the quiz')} →` : t('Done')) : `${t('Next')} →`}</button>
            </div>
          </div>
        );
      })()}
      {!lessons.length && !atQuiz && <div className="al al-i">{t('This course has no lessons yet.')}</div>}

      {atQuiz && (
        <div>
          {result && (
            <div className={`al ${result.passed ? 'al-s' : 'al-w'}`} style={{ fontSize: 14 }}>
              <b>{result.passed ? `🎉 ${t('You passed!')}` : t('Not quite yet.')}</b> {t('{score} of {total} right ({pct}%). You need {need}%.', { score: result.score, total: result.total, pct: result.pct, need: course.pass_pct })}
              {result.passed && result.new_cert && <> {t('Certificate {no}', { no: result.certificate_no })}{course.adds_training && course.hours
                ? `; ${hrs === 1 ? t('1 training hour added to your file for your director to verify') : t('{n} training hours added to your file for your director to verify', { n: hrs })}` : ''}.</>}
              {result.passed && result.already_current && ` ${t('You already have a current certificate, so this counted as practice.')}`}
              {!result.passed && ` ${t('The questions marked ✗ need another look. Read the lessons again, then retry.')}`}
              {result.passed && result.new_cert && <div style={{ marginTop: 8 }}>
                <button className="bp" style={small} onClick={() => printCertificate({ attempt: { ...result, created_at: new Date().toISOString(), course_title: course.title, hours: course.hours }, staffName: me.name, facilityName: facility.name, course })}>🖨️ {t('Print certificate')}</button></div>}
            </div>
          )}
          {quiz.map((q, n) => {
            const r = rightOf(q.id);
            return (
              <div key={q.id} className="card" style={{ padding: '12px 14px', marginBottom: 8, borderLeft: r === undefined ? undefined : `4px solid ${r ? '#2E8B57' : '#C0392B'}` }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6 }}>{r === undefined ? '' : r ? '✓ ' : '✗ '}{n + 1}. {q.prompt}
                  {q.multi && <span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-faint)' }}> ({t('pick all that apply')})</span>}</div>
                {q.options.map((o, i) => (
                  <label key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, padding: '4px 0', cursor: result ? 'default' : 'pointer' }}>
                    <input type={q.multi ? 'checkbox' : 'radio'} name={q.id} disabled={!!result} checked={(answers[q.id] || []).includes(i)}
                      onChange={() => pick(q.id, i, q.multi)} style={{ marginTop: 3, width: 16, height: 16 }}/>
                    <span>{o}</span>
                  </label>
                ))}
                {result?.explain?.[q.id] && <div style={{ fontSize: 12, color: 'var(--text-dim)', marginTop: 4 }}>💡 {result.explain[q.id]}</div>}
              </div>
            );
          })}
          {!result ? (
            <button className="bp" onClick={submit} disabled={busy || unanswered > 0}>{busy ? <Spinner/> : unanswered ? t('Answer all questions ({n} left)', { n: unanswered }) : t('Submit answers')}</button>
          ) : !result.passed ? (
            <button className="bp" onClick={() => { setResult(null); setAnswers({}); setStep(0); }}>{t('Read the lessons and try again')}</button>
          ) : <button className="bg" onClick={onClose}>{t('Back to training')}</button>}
        </div>
      )}
    </div>
  );
}

// ── Director/office: course list ─────────────────────────────────────────────
function CourseList({ d, staff, onEdit }) {
  const t = useT();
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', maxWidth: 520 }}>{t('Write short lessons (text and a video link), add a quiz, then publish. Staff take it under My training.')}</div>
        <button className="bp" style={small} onClick={() => onEdit('new')}>+ {t('New course')}</button>
      </div>
      {!d.courses.length && <div className="al al-i">{t('No courses yet. Start with something you already train on, like safe sleep, handwashing or your emergency plan.')}</div>}
      {d.courses.map(c => {
        const req = staff.filter(s => (c.roles || []).includes(s.role));
        const done = req.filter(s => courseStatus(c, s, d.attempts).key === 'done').length;
        return (
          <div key={c.id} className="card" style={{ padding: '12px 14px', marginBottom: 8, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontWeight: 800 }}>{c.title} {!c.published && <span style={{ fontSize: 11, color: '#C77700', fontWeight: 700 }}>· {t('Draft')}</span>}</div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{whoT(t, c)}{c.due_days ? ` · ${t('within {n} days', { n: c.due_days })}` : ''}{c.renew_months ? ` · ${t('renew every {n} months', { n: c.renew_months })}` : ''}{c.hours ? ` · ${Number(c.hours)} h` : ''}</div>
            </div>
            {c.published && req.length > 0 && <span style={{ fontSize: 12, fontWeight: 700 }}>{t('{done} of {due} done', { done, due: req.length })}</span>}
            <button className="bg" style={small} onClick={() => onEdit(c)}>{t('Edit')}</button>
          </div>
        );
      })}
    </>
  );
}

// ── Director/office: who has done what ───────────────────────────────────────
function Progress({ d, staff, facility }) {
  const t = useT();
  const courses = d.courses.filter(c => c.published);
  const [open, setOpen] = useState(null);
  if (!courses.length) return <div className="al al-i">{t('Publish a course to see who has taken it.')}</div>;
  return courses.map(c => {
    const rows = staff.map(s => ({ s, st: courseStatus(c, s, d.attempts), tries: d.attempts.filter(a => a.course_id === c.id && a.staff_id === s.id).length }))
      .filter(r => r.st.key !== 'optional' || r.tries);
    const late = rows.filter(r => r.st.key === 'overdue').length;
    const isOpen = open === c.id;
    return (
      <div key={c.id} className="card" style={{ padding: '10px 14px', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : c.id)}>
          <span style={{ flex: 1, fontWeight: 800 }}>{c.title}</span>
          <span style={{ fontSize: 12 }}>{t('{done} of {due} done', { done: rows.filter(r => r.st.key === 'done').length, due: rows.length })}</span>
          {late > 0 && <span style={{ fontSize: 12, color: STATUS_COLOR.overdue, fontWeight: 700 }}>{t('{n} overdue', { n: late })}</span>}
          <span>{isOpen ? '▾' : '▸'}</span>
        </div>
        {isOpen && <div style={{ marginTop: 8 }}>
          {!rows.length && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t("Nobody has to take this yet (it's optional and no one has tried it).")}</div>}
          {rows.map(({ s, st, tries }) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <span style={{ flex: 1, minWidth: 140 }}>{s.name || s.email} <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>{t(roleLabel(s.role))}</span></span>
              <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>{tries
                ? `${tries === 1 ? t('1 try') : t('{n} tries', { n: tries })}${st.best ? ` · ${t('best {score}/{total}', { score: st.best.score, total: st.best.total })}` : ''}`
                : t('not started')}</span>
              <Chip st={st}/>
              {st.pass && <button className="bg" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => printCertificate({ attempt: st.pass, staffName: s.name || s.email, facilityName: facility.name, course: c })} aria-label={t('Print certificate')}>🖨️</button>}
            </div>
          ))}
        </div>}
      </div>
    );
  });
}

// ── Director/office: build a course ──────────────────────────────────────────
const blankCourse = { title: '', summary: '', hours: '', adds_training: true, approval_code: '', trainer: '', pass_pct: 80, roles: ['director', 'office', 'teacher'], due_days: 30, renew_months: '', published: false };

function CourseEditor({ course, facilityId, onClose, onTry }) {
  const t = useT();
  const [c, setC] = useState(course ? { ...blankCourse, ...course, hours: course.hours ?? '', renew_months: course.renew_months ?? '', due_days: course.due_days ?? '', approval_code: course.approval_code || '', trainer: course.trainer || '', summary: course.summary || '' } : blankCourse);
  const [id, setId] = useState(course?.id || null);
  const [lessons, setLessons] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [del, setDel] = useState(false);

  const loadParts = useCallback(async () => {
    if (!id) return;
    const [{ data: l }, { data: q }] = await Promise.all([
      supabase.from('daycare_course_lessons').select('*').eq('course_id', id).order('sort').order('id'),
      supabase.from('daycare_course_questions').select('*').eq('course_id', id).order('sort').order('id'),
    ]);
    setLessons(l || []); setQuestions(q || []);
  }, [id]);
  useEffect(() => { loadParts(); }, [loadParts]);

  const set = (k, v) => setC(x => ({ ...x, [k]: v }));
  async function save(extra = {}) {
    setErr(''); setMsg('');
    if (!c.title.trim()) { setErr(t('Give the course a title.')); return null; }
    const row = {
      title: c.title.trim(), summary: c.summary.trim() || null, hours: c.hours === '' ? null : Number(c.hours), adds_training: !!c.adds_training,
      approval_code: c.approval_code.trim() || null, trainer: c.trainer.trim() || null, pass_pct: Number(c.pass_pct) || 80,
      roles: c.roles, due_days: c.due_days === '' ? null : Number(c.due_days), renew_months: c.renew_months === '' ? null : Number(c.renew_months),
      published: c.published, ...extra,
    };
    setBusy(true);
    const res = id ? await supabase.from('daycare_courses').update(row).eq('id', id).select().single()
                   : await supabase.from('daycare_courses').insert({ ...row, facility_id: facilityId }).select().single();
    setBusy(false);
    if (res.error) { setErr(errText(res.error)); return null; }
    setId(res.data.id); setC(x => ({ ...x, published: res.data.published })); setMsg(t('Saved.'));
    return res.data;
  }
  async function publish(on) {
    if (on && (!lessons.length || !questions.length)) { setErr(t('Add at least one lesson and one quiz question before publishing.')); return; }
    await save({ published: on });
  }
  async function remove() {
    setDel(false);
    const { error } = await supabase.from('daycare_courses').delete().eq('id', id);
    if (error) setErr(errText(error)); else onClose();
  }

  return (
    <div style={{ maxWidth: 780 }}>
      <button className="bg" style={{ ...small, marginBottom: 10 }} onClick={onClose}>← {t('All courses')}</button>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 21, fontWeight: 600, marginBottom: 10 }}>{id ? t('Edit course') : t('New course')}
        {id && <span style={{ fontSize: 12, fontWeight: 700, marginLeft: 8, color: c.published ? 'var(--ok-text)' : '#C77700' }}>{c.published ? t('Published') : t('Draft')}</span>}</div>
      {err && <div className="al al-e">{err}</div>}
      {msg && <div className="al al-s" onClick={() => setMsg('')}>{msg}</div>}

      <div className="card" style={{ padding: '12px 14px', marginBottom: 12 }}>
        <label className="fl" htmlFor="co-title">{t('Title')}</label>
        <input id="co-title" className="fi" maxLength={120} value={c.title} onChange={e => set('title', e.target.value)} placeholder={t('Safe sleep for infants')}/>
        <label className="fl" htmlFor="co-sum">{t('What it covers (optional)')}</label>
        <textarea id="co-sum" className="fi" rows={2} maxLength={600} value={c.summary} onChange={e => set('summary', e.target.value)}/>
        <div className="fl">{t('Who has to take it')}</div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 10, fontSize: 13 }}>
          {COURSE_ROLES.map(r => <label key={r} style={{ display: 'flex', gap: 5, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={c.roles.includes(r)} onChange={e => set('roles', e.target.checked ? [...c.roles, r] : c.roles.filter(x => x !== r))}/>{roleGroup(t, r)}</label>)}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: -6, marginBottom: 10 }}>{t('Nobody ticked = optional for everyone.')}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div><label className="fl" htmlFor="co-due">{t('Due within (days of hire)')}</label>
            <input id="co-due" className="fi" type="number" min="1" max="365" value={c.due_days} onChange={e => set('due_days', e.target.value)} style={{ width: 120 }} placeholder={t('none')}/></div>
          <div><label className="fl" htmlFor="co-renew">{t('Renew every (months)')}</label>
            <input id="co-renew" className="fi" type="number" min="1" max="60" value={c.renew_months} onChange={e => set('renew_months', e.target.value)} style={{ width: 120 }} placeholder={t('never')}/></div>
          <div><label className="fl" htmlFor="co-pass">{t('Pass mark (%)')}</label>
            <input id="co-pass" className="fi" type="number" min="50" max="100" value={c.pass_pct} onChange={e => set('pass_pct', e.target.value)} style={{ width: 100 }}/></div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div><label className="fl" htmlFor="co-hours">{t('Training hours')}</label>
            <input id="co-hours" className="fi" type="number" step="0.5" min="0.5" max="40" value={c.hours} onChange={e => set('hours', e.target.value)} style={{ width: 100 }} placeholder={t('none')}/></div>
          <div style={{ flex: 1, minWidth: 140 }}><label className="fl" htmlFor="co-trainer">{t('Trainer (on the certificate)')}</label>
            <input id="co-trainer" className="fi" maxLength={100} value={c.trainer} onChange={e => set('trainer', e.target.value)} placeholder={t('Your name or the daycare')}/></div>
          <div><label className="fl" htmlFor="co-code">{t('State approval code')}</label>
            <input id="co-code" className="fi" maxLength={40} value={c.approval_code} onChange={e => set('approval_code', e.target.value)} style={{ width: 140 }} placeholder={t('if approved')}/></div>
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, cursor: 'pointer', marginBottom: 4 }}>
          <input type="checkbox" checked={c.adds_training} onChange={e => set('adds_training', e.target.checked)}/>
          {t("Passing adds the hours to the person's training in Compliance (you verify them there)")}
        </label>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 10 }}>{t('In-house training only counts toward licensing hours if your licensing office accepts it. Check with them, and add the approval code if they gave you one.')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="bp" style={small} onClick={() => save()} disabled={busy}>{busy ? <Spinner size={10}/> : id ? t('Save details') : t('Create course')}</button>
          {id && (c.published
            ? <button className="bg" style={small} onClick={() => publish(false)}>{t('Unpublish')}</button>
            : <button className="bp" style={small} onClick={() => publish(true)}>{t('Publish')}</button>)}
          {id && c.published && <button className="bg" style={small} onClick={() => onTry({ ...course, ...c, id })}>{t('Preview as staff')}</button>}
          {id && <button className="bg" style={small} onClick={() => setDel(true)}>{t('Delete')}</button>}
        </div>
      </div>

      {id ? <>
        <Lessons courseId={id} lessons={lessons} onChanged={loadParts} setErr={setErr}/>
        <Questions courseId={id} questions={questions} onChanged={loadParts} setErr={setErr}/>
      </> : <div className="al al-i">{t('Create the course, then add its lessons and quiz.')}</div>}
      <Confirm open={del} danger title={t('Delete this course?')} message={t("Its lessons, quiz and everyone's tries go too. Certificates already printed stay valid on paper, and training hours already added stay in Compliance.")}
        onConfirm={remove} onCancel={() => setDel(false)}/>
    </div>
  );
}

function Lessons({ courseId, lessons, onChanged, setErr }) {
  const t = useT();
  const [edit, setEdit] = useState(null);   // lesson or {} for new
  async function save(l) {
    const row = { title: l.title.trim(), body: l.body?.trim() || null, video_url: l.video_url?.trim() || null };
    if (!row.title) { setErr(t('Give the lesson a title.')); return; }
    if (row.video_url && !/^https:\/\//.test(row.video_url)) { setErr(t('A video link starts with https://')); return; }
    const { error } = l.id ? await supabase.from('daycare_course_lessons').update(row).eq('id', l.id)
      : await supabase.from('daycare_course_lessons').insert({ ...row, course_id: courseId, sort: lessons.length });
    if (error) { setErr(errText(error)); return; }
    setEdit(null); onChanged();
  }
  async function move(i, dir) {
    const a = lessons[i], b = lessons[i + dir]; if (!b) return;
    await Promise.all([supabase.from('daycare_course_lessons').update({ sort: i + dir }).eq('id', a.id), supabase.from('daycare_course_lessons').update({ sort: i }).eq('id', b.id)]);
    onChanged();
  }
  async function remove(l) { const { error } = await supabase.from('daycare_course_lessons').delete().eq('id', l.id); if (error) setErr(errText(error)); else onChanged(); }
  return (
    <div className="card" style={{ padding: '12px 14px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ flex: 1, fontWeight: 800 }}>📖 {t('Lessons')}</span>
        {!edit && <button className="bg" style={small} onClick={() => setEdit({ title: '', body: '', video_url: '' })}>+ {t('Lesson')}</button>}
      </div>
      {lessons.map((l, i) => edit?.id === l.id ? <LessonForm key={l.id} l={edit} onSave={save} onCancel={() => setEdit(null)}/> : (
        <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ flex: 1 }}>{i + 1}. {l.title} <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>{l.video_url ? `▶ ${t('video')}` : ''}{l.body ? ` · ${t('{n} characters', { n: l.body.length })}` : ''}</span></span>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => move(i, -1)} disabled={!i} aria-label={t('Move up')}>↑</button>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => move(i, 1)} disabled={i === lessons.length - 1} aria-label={t('Move down')}>↓</button>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => setEdit({ ...l, body: l.body || '', video_url: l.video_url || '' })}>{t('Edit')}</button>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => remove(l)} aria-label={t('Delete lesson')}>✕</button>
        </div>
      ))}
      {edit && !edit.id && <LessonForm l={edit} onSave={save} onCancel={() => setEdit(null)}/>}
      {!lessons.length && !edit && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('No lessons yet.')}</div>}
    </div>
  );
}
function LessonForm({ l: init, onSave, onCancel }) {
  const t = useT();
  const [l, setL] = useState(init);
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4 }}>
      <input className="fi" aria-label={t('Lesson title')} maxLength={120} value={l.title} onChange={e => setL({ ...l, title: e.target.value })} placeholder={t('Lesson title')}/>
      <input className="fi" aria-label={t('Video link')} maxLength={500} value={l.video_url} onChange={e => setL({ ...l, video_url: e.target.value })} placeholder={t('Video link (YouTube or Vimeo plays here; other links open in a new tab)')}/>
      <textarea className="fi" aria-label={t('Lesson text')} rows={8} maxLength={20000} value={l.body} onChange={e => setL({ ...l, body: e.target.value })} placeholder={t('What staff should read. Short paragraphs work best.')}/>
      <div style={{ display: 'flex', gap: 6 }}><button className="bp" style={small} onClick={() => onSave(l)}>{t('Save lesson')}</button><button className="bg" style={small} onClick={onCancel}>{t('Cancel')}</button></div>
    </div>
  );
}

function Questions({ courseId, questions, onChanged, setErr }) {
  const t = useT();
  const [edit, setEdit] = useState(null);
  async function save(q) {
    const options = q.options.map(o => o.trim()).filter(Boolean);
    const keep = q.options.map((o, i) => o.trim() ? i : -1).filter(i => i >= 0);
    const correct = q.correct.filter(i => keep.includes(i)).map(i => keep.indexOf(i));
    if (!q.prompt.trim()) { setErr(t('Write the question.')); return; }
    if (options.length < 2) { setErr(t('Give at least two choices.')); return; }
    if (!correct.length) { setErr(t('Tick the right answer (or answers).')); return; }
    const row = { prompt: q.prompt.trim(), options, correct, explain: q.explain?.trim() || null };
    const { error } = q.id ? await supabase.from('daycare_course_questions').update(row).eq('id', q.id)
      : await supabase.from('daycare_course_questions').insert({ ...row, course_id: courseId, sort: questions.length });
    if (error) { setErr(errText(error)); return; }
    setEdit(null); onChanged();
  }
  async function remove(q) { const { error } = await supabase.from('daycare_course_questions').delete().eq('id', q.id); if (error) setErr(errText(error)); else onChanged(); }
  return (
    <div className="card" style={{ padding: '12px 14px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
        <span style={{ flex: 1, fontWeight: 800 }}>✏️ {t('Quiz')}</span>
        {!edit && <button className="bg" style={small} onClick={() => setEdit({ prompt: '', options: ['', '', '', ''], correct: [], explain: '' })}>+ {t('Question')}</button>}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>{t('Staff never see the answers until they pass. Tick more than one right answer to make it "pick all that apply".')}</div>
      {questions.map((q, i) => edit?.id === q.id ? <QuestionForm key={q.id} q={edit} onSave={save} onCancel={() => setEdit(null)}/> : (
        <div key={q.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
          <span style={{ flex: 1 }}>{i + 1}. {q.prompt} <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>· {t('{n} choices', { n: q.options.length })}</span></span>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => setEdit({ ...q, options: [...q.options, ...Array(Math.max(0, 4 - q.options.length)).fill('')], explain: q.explain || '' })}>{t('Edit')}</button>
          <button className="bg" style={{ fontSize: 11, padding: '2px 7px' }} onClick={() => remove(q)} aria-label={t('Delete question')}>✕</button>
        </div>
      ))}
      {edit && !edit.id && <QuestionForm q={edit} onSave={save} onCancel={() => setEdit(null)}/>}
      {!questions.length && !edit && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t('No questions yet.')}</div>}
    </div>
  );
}
function QuestionForm({ q: init, onSave, onCancel }) {
  const t = useT();
  const [q, setQ] = useState(init);
  const setOpt = (i, v) => setQ(x => ({ ...x, options: x.options.map((o, j) => j === i ? v : o) }));
  const toggle = i => setQ(x => ({ ...x, correct: x.correct.includes(i) ? x.correct.filter(c => c !== i) : [...x.correct, i] }));
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4 }}>
      <textarea className="fi" aria-label={t('Question')} rows={2} maxLength={500} value={q.prompt} onChange={e => setQ({ ...q, prompt: e.target.value })} placeholder={t('Question')}/>
      {q.options.map((o, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
          <input type="checkbox" checked={q.correct.includes(i)} onChange={() => toggle(i)} aria-label={t('Choice {n} is right', { n: i + 1 })} title={t('Right answer')} style={{ width: 18, height: 18 }}/>
          <input className="fi" aria-label={t('Choice {n}', { n: i + 1 })} maxLength={300} value={o} onChange={e => setOpt(i, e.target.value)} placeholder={t('Choice {n}', { n: i + 1 })} style={{ marginBottom: 0 }}/>
        </div>
      ))}
      {q.options.length < 6 && <button className="bg" style={{ fontSize: 11, padding: '3px 8px', marginBottom: 6 }} onClick={() => setQ({ ...q, options: [...q.options, ''] })}>+ {t('Choice')}</button>}
      <input className="fi" aria-label={t('Explanation')} maxLength={600} value={q.explain} onChange={e => setQ({ ...q, explain: e.target.value })} placeholder={t('Why (shown after they pass, optional)')}/>
      <div style={{ display: 'flex', gap: 6 }}><button className="bp" style={small} onClick={() => onSave(q)}>{t('Save question')}</button><button className="bg" style={small} onClick={onCancel}>{t('Cancel')}</button></div>
    </div>
  );
}
