-- Totter gap F: director-made training courses with quizzes and certificates.
--   daycare_courses           a course: who must take it, how soon, renewals, pass mark, training hours
--   daycare_course_lessons    reading + optional video link, in order
--   daycare_course_questions  multiple choice; the answer key is readable only by the director/office
--   daycare_course_attempts   each try; written only by daycare_course_submit(), which grades on the server
-- Passing (and not already holding a current pass) gives a certificate number and, when the course
-- adds training hours, a staff_training entry that the director/office verifies like any other.
-- Everyone at the daycare can take published courses; only the director/office build them.

create table if not exists public.daycare_courses (
  id            uuid primary key default gen_random_uuid(),
  facility_id   uuid not null references public.facilities(id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 120),
  summary       text check (summary is null or char_length(summary) <= 600),
  hours         numeric(4, 1) check (hours is null or (hours > 0 and hours <= 40)),
  adds_training boolean not null default true,
  approval_code text check (approval_code is null or char_length(approval_code) <= 40),
  trainer       text check (trainer is null or char_length(trainer) <= 100),
  pass_pct      smallint not null default 80 check (pass_pct between 50 and 100),
  roles         text[] not null default '{}' check (roles <@ array['director','office','teacher','cook','housekeeper']::text[]),
  due_days      smallint check (due_days is null or due_days between 1 and 365),
  renew_months  smallint check (renew_months is null or renew_months between 1 and 60),
  published     boolean not null default false,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists daycare_courses_facility on public.daycare_courses (facility_id);

create table if not exists public.daycare_course_lessons (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.daycare_courses(id) on delete cascade,
  facility_id uuid not null references public.facilities(id) on delete cascade,
  sort        integer not null default 0,
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  body        text check (body is null or char_length(body) <= 20000),
  video_url   text check (video_url is null or (video_url ~ '^https://' and char_length(video_url) <= 500))
);
create index if not exists daycare_course_lessons_course on public.daycare_course_lessons (course_id, sort);

create table if not exists public.daycare_course_questions (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.daycare_courses(id) on delete cascade,
  facility_id uuid not null references public.facilities(id) on delete cascade,
  sort        integer not null default 0,
  prompt      text not null check (char_length(btrim(prompt)) between 1 and 500),
  options     jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6),
  correct     smallint[] not null check (cardinality(correct) >= 1),
  explain     text check (explain is null or char_length(explain) <= 600)
);
create index if not exists daycare_course_questions_course on public.daycare_course_questions (course_id, sort);

alter table public.staff_training add column if not exists course_id uuid references public.daycare_courses(id) on delete set null;

create table if not exists public.daycare_course_attempts (
  id             uuid primary key default gen_random_uuid(),
  course_id      uuid not null references public.daycare_courses(id) on delete cascade,
  facility_id    uuid not null references public.facilities(id) on delete cascade,
  staff_id       uuid not null references public.facility_staff(id) on delete cascade,
  score          smallint not null,
  total          smallint not null,
  passed         boolean not null,
  answers        jsonb not null default '{}',
  certificate_no text unique,
  training_id    uuid references public.staff_training(id) on delete set null,
  course_title   text not null,
  hours          numeric(4, 1),
  created_at     timestamptz not null default now()
);
create index if not exists daycare_course_attempts_staff on public.daycare_course_attempts (staff_id, course_id, created_at desc);
create index if not exists daycare_course_attempts_course on public.daycare_course_attempts (course_id, created_at desc);

-- Children rows take their course's daycare; a course's daycare never changes.
create or replace function public.daycare_course_child_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_fac uuid;
begin
  select facility_id into v_fac from daycare_courses where id = new.course_id;
  if v_fac is null then raise exception 'Unknown course.' using errcode = '22023'; end if;
  new.facility_id := v_fac;
  if tg_table_name = 'daycare_course_questions' then
    if exists (select 1 from unnest(new.correct) c where c < 0 or c >= jsonb_array_length(new.options)) then
      raise exception 'A right answer must be one of the choices.' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(new.options) o where jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 300) then
      raise exception 'Each choice needs text (up to 300 characters).' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_daycare_course_lessons_guard on public.daycare_course_lessons;
create trigger trg_daycare_course_lessons_guard before insert or update on public.daycare_course_lessons
  for each row execute function public.daycare_course_child_guard();
drop trigger if exists trg_daycare_course_questions_guard on public.daycare_course_questions;
create trigger trg_daycare_course_questions_guard before insert or update on public.daycare_course_questions
  for each row execute function public.daycare_course_child_guard();

create or replace function public.daycare_courses_stamp()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.facility_id := old.facility_id; new.created_by := old.created_by; new.created_at := old.created_at; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_daycare_courses_stamp on public.daycare_courses;
create trigger trg_daycare_courses_stamp before insert or update on public.daycare_courses
  for each row execute function public.daycare_courses_stamp();

-- ── Row security ──────────────────────────────────────────────────────────────
alter table public.daycare_courses          enable row level security;
alter table public.daycare_course_lessons   enable row level security;
alter table public.daycare_course_questions enable row level security;
alter table public.daycare_course_attempts  enable row level security;

drop policy if exists "courses: staff read published" on public.daycare_courses;
create policy "courses: staff read published" on public.daycare_courses for select to authenticated
  using ((published and is_facility_member(facility_id)) or is_facility_manager(facility_id));
drop policy if exists "courses: managers write" on public.daycare_courses;
create policy "courses: managers write" on public.daycare_courses for all to authenticated
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));

drop policy if exists "course lessons: staff read" on public.daycare_course_lessons;
create policy "course lessons: staff read" on public.daycare_course_lessons for select to authenticated
  using (is_facility_manager(facility_id) or exists (select 1 from daycare_courses c where c.id = course_id and c.published and is_facility_member(c.facility_id)));
drop policy if exists "course lessons: managers write" on public.daycare_course_lessons;
create policy "course lessons: managers write" on public.daycare_course_lessons for all to authenticated
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));

drop policy if exists "course questions: managers" on public.daycare_course_questions;
create policy "course questions: managers" on public.daycare_course_questions for all to authenticated
  using (is_facility_manager(facility_id)) with check (is_facility_manager(facility_id));

drop policy if exists "course attempts: managers and self read" on public.daycare_course_attempts;
create policy "course attempts: managers and self read" on public.daycare_course_attempts for select to authenticated
  using (is_facility_manager(facility_id) or is_own_staff_row(staff_id));
drop policy if exists "course attempts: managers delete" on public.daycare_course_attempts;
create policy "course attempts: managers delete" on public.daycare_course_attempts for delete to authenticated
  using (is_facility_manager(facility_id));

revoke all on public.daycare_courses, public.daycare_course_lessons, public.daycare_course_questions, public.daycare_course_attempts from anon;
grant select, insert, update, delete on public.daycare_courses, public.daycare_course_lessons, public.daycare_course_questions to authenticated;
grant select, delete on public.daycare_course_attempts to authenticated;

-- ── Taking a course ───────────────────────────────────────────────────────────
-- The quiz without its answer key, for any active staff member of the course's daycare.
create or replace function public.daycare_course_quiz(p_course uuid)
returns table (id uuid, prompt text, options jsonb, multi boolean)
language sql stable security definer set search_path to 'public' as $$
  select q.id, q.prompt, q.options, cardinality(q.correct) > 1
    from daycare_course_questions q join daycare_courses c on c.id = q.course_id
   where q.course_id = p_course and c.published
     and exists (select 1 from facility_staff s where s.facility_id = c.facility_id and s.user_id = auth.uid() and s.status = 'active')
   order by q.sort, q.id
$$;

-- Grade a try. p_answers: { "<question id>": [chosen indexes] }. Returns
-- { score, total, pct, passed, results: [{ id, right }], certificate_no, new_cert, explain: {id: text} (after a pass) }
create or replace function public.daycare_course_submit(p_course uuid, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  c daycare_courses; st facility_staff; q record; v_score int := 0; v_total int := 0; v_pass boolean;
  v_results jsonb := '[]'; v_explain jsonb := '{}'; chosen smallint[]; v_current boolean; v_attempt uuid; v_cert text; v_tr uuid;
begin
  select * into c from daycare_courses where id = p_course and published;
  if c.id is null then raise exception 'Course not found.' using errcode = '22023'; end if;
  select * into st from facility_staff where facility_id = c.facility_id and user_id = auth.uid() and status = 'active' limit 1;
  if st.id is null then raise exception 'Only staff at this daycare can take its courses.' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_answers, '{}')) <> 'object' then raise exception 'Bad answers.' using errcode = '22023'; end if;
  -- a little brake on guessing by script: at most 20 tries per course per day
  if (select count(*) from daycare_course_attempts where staff_id = st.id and course_id = c.id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of tries today. Read the lessons again and try tomorrow.' using errcode = '54000';
  end if;

  for q in select id, correct, explain from daycare_course_questions where course_id = c.id order by sort, id loop
    v_total := v_total + 1;
    begin
      select coalesce(array_agg(distinct x::smallint order by x::smallint), '{}') into chosen
        from jsonb_array_elements_text(coalesce(p_answers -> q.id::text, '[]')) x;
    exception when others then chosen := '{}';
    end;
    if chosen = (select array_agg(distinct v order by v) from unnest(q.correct) v) then
      v_score := v_score + 1;
      v_results := v_results || jsonb_build_object('id', q.id, 'right', true);
    else
      v_results := v_results || jsonb_build_object('id', q.id, 'right', false);
    end if;
    if q.explain is not null then v_explain := v_explain || jsonb_build_object(q.id::text, q.explain); end if;
  end loop;
  if v_total = 0 then raise exception 'This course has no quiz yet.' using errcode = '22023'; end if;
  v_pass := v_score * 100 >= c.pass_pct * v_total;

  -- Already holding a current pass? Then this is practice: no new certificate or hours.
  v_current := exists (select 1 from daycare_course_attempts a where a.staff_id = st.id and a.course_id = c.id and a.passed and a.certificate_no is not null
                         and (c.renew_months is null or a.created_at > now() - make_interval(months => c.renew_months)));

  v_attempt := gen_random_uuid();
  if v_pass and not v_current then
    v_cert := 'LL-' || upper(substr(replace(v_attempt::text, '-', ''), 1, 10));
    if c.adds_training and c.hours is not null then
      insert into staff_training (facility_id, staff_id, taken_on, title, hours, approval_code, trainer, course_id)
      values (c.facility_id, st.id, current_date, left('Course: ' || c.title, 150), c.hours, c.approval_code,
              coalesce(c.trainer, (select name from facilities where id = c.facility_id)), c.id)
      returning id into v_tr;
    end if;
  end if;
  insert into daycare_course_attempts (id, course_id, facility_id, staff_id, score, total, passed, answers, certificate_no, training_id, course_title, hours)
  values (v_attempt, c.id, c.facility_id, st.id, v_score, v_total, v_pass, coalesce(p_answers, '{}'), v_cert, v_tr, c.title, c.hours);

  return jsonb_build_object('score', v_score, 'total', v_total, 'pct', round(v_score * 100.0 / v_total), 'passed', v_pass,
    'results', v_results, 'certificate_no', v_cert, 'new_cert', v_cert is not null, 'already_current', v_current,
    'explain', case when v_pass then v_explain else '{}'::jsonb end);
end $$;

revoke execute on function public.daycare_course_quiz(uuid), public.daycare_course_submit(uuid, jsonb), public.daycare_course_child_guard() from public, anon;
grant execute on function public.daycare_course_quiz(uuid), public.daycare_course_submit(uuid, jsonb) to authenticated;
