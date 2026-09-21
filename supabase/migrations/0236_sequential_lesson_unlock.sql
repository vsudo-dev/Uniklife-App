-- ============================================================================
--  0236 — sequential unlock: finish a lesson to open the next
--
--  An option, per course, off by default. With it on, a learner works through
--  the course in order: a lesson opens once the one before it is complete.
--  With it off — which is every existing course — nothing changes at all.
--
--  Deliberately only this. Date-based release (open section 2 in week 2,
--  everything opens on 1 March) was considered and dropped: it is a different
--  feature with its own timezone and cohort questions, and half-building it
--  beside this one would leave two overlapping ways to lock a lesson. One rule
--  that is easy to explain — "finish this to open the next" — is the whole
--  intent here.
--
--  WHY THIS IS ENFORCED IN THE DATABASE
--
--  `lessons` had `using (true)` for SELECT, so every lesson row — including
--  `content_url` and `body_md` — was readable by anyone holding the anon key,
--  enrolled or not, and regardless of the member-level audience gate. A lock
--  applied only in the app and the website would therefore have been
--  decoration: the next lesson would still come back from the API to anyone
--  who asked for it directly, which is not a lock.
--
--  So the read policy is tightened here, and the structure a learner is still
--  allowed to see — titles, order, duration, and which lesson is next — comes
--  from `course_curriculum()` and the `lesson_cards` view, neither of which
--  exposes a content column. That is what lets the curriculum keep showing
--  "Lesson 4 · locked" with the title visible while the lesson itself cannot
--  be read.
--
--  It composes with the existing level gate rather than replacing it:
--  `audience_allows` still decides whether the course is for this member at
--  all, and this decides the order they move through it.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. The option.
-- ---------------------------------------------------------------------------

alter table public.courses
  add column if not exists sequential_unlock boolean not null default false;

comment on column public.courses.sequential_unlock is
  'When true, a lesson opens only once the previous one is complete. Off by default so existing courses are unaffected. Enforced in the lessons read policy, not just in the clients. See migration 0236.';

-- ---------------------------------------------------------------------------
--  2. The one place that decides whether a lesson is open.
--
--  RLS, the curriculum, the website and the app all ask this, so what the UI
--  shows and what the API allows cannot drift apart.
-- ---------------------------------------------------------------------------

create or replace function public.lesson_access_state(p_lesson uuid, p_user uuid)
returns table (unlocked boolean, reason text, blocked_by uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_course      uuid;
  v_sequential  boolean;
  v_is_preview  boolean;
  v_enrolled    boolean;
  v_prev        uuid;
  v_prev_done   timestamptz;
begin
  select c.id, coalesce(c.sequential_unlock, false), coalesce(l.is_preview, false)
    into v_course, v_sequential, v_is_preview
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
   where l.id = p_lesson;

  if v_course is null then
    return query select false, 'no such lesson', null::uuid;
    return;
  end if;

  -- A free preview is a marketing asset: open to everybody, signed in or not,
  -- and never held back by the sequence.
  if v_is_preview then
    return query select true, 'preview', null::uuid;
    return;
  end if;

  if p_user is null then
    return query select false, 'not signed in', null::uuid;
    return;
  end if;

  select true into v_enrolled
    from public.enrollments e
   where e.course_id = v_course and e.user_id = p_user;

  if not coalesce(v_enrolled, false) then
    return query select false, 'not enrolled', null::uuid;
    return;
  end if;

  -- The option is off: the course behaves exactly as it always has.
  if not v_sequential then
    return query select true, 'open', null::uuid;
    return;
  end if;

  -- The lesson immediately before this one in course order. Course order is
  -- (module position, lesson position), so the previous lesson may well be the
  -- last one of the previous module.
  select l.id into v_prev
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
   where m.course_id = v_course
     and (m.position, l.position) <
         (select m2.position, l2.position
            from public.lessons l2
            join public.course_modules m2 on m2.id = l2.module_id
           where l2.id = p_lesson)
   order by m.position desc, l.position desc
   limit 1;

  -- Nothing before it: the first lesson of the course is always open, or the
  -- learner could never start.
  if v_prev is null then
    return query select true, 'open', null::uuid;
    return;
  end if;

  select lp.completed_at into v_prev_done
    from public.lesson_progress lp
   where lp.lesson_id = v_prev and lp.user_id = p_user;

  return query select
    v_prev_done is not null,
    case when v_prev_done is not null then 'open' else 'finish the previous lesson' end,
    case when v_prev_done is not null then null::uuid else v_prev end;
end;
$$;

-- The boolean form, for RLS. Separate so the policy stays cheap to read.
create or replace function public.lesson_unlocked(p_lesson uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select unlocked from public.lesson_access_state(p_lesson, p_user)), false);
$$;

-- ---------------------------------------------------------------------------
--  3. What a locked-out learner may still see.
--
--  Titles, order, duration, progress and which lesson is holding things up —
--  never a content column. This is what keeps a sequential course legible:
--  somebody can see the shape of what they are working through, and exactly
--  what to finish next, without being able to read ahead.
-- ---------------------------------------------------------------------------

create or replace function public.course_curriculum(p_course uuid)
returns table (
  module_id uuid,
  module_title text,
  module_position integer,
  lesson_id uuid,
  lesson_title text,
  lesson_position integer,
  lesson_type text,
  duration_label text,
  is_preview boolean,
  unlocked boolean,
  lock_reason text,
  blocked_by uuid,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    m.id, m.title, m.position,
    l.id, l.title, l.position, l.type, l.duration_label,
    coalesce(l.is_preview, false),
    a.unlocked, a.reason, a.blocked_by,
    lp.completed_at
  from public.course_modules m
  join public.lessons l on l.module_id = m.id
  cross join lateral public.lesson_access_state(l.id, (select auth.uid())) a
  left join public.lesson_progress lp
    on lp.lesson_id = l.id and lp.user_id = (select auth.uid())
  where m.course_id = p_course
  order by m.position, l.position;
$$;

revoke all on function public.course_curriculum(uuid) from public;
grant execute on function public.course_curriculum(uuid) to anon, authenticated;
revoke all on function public.lesson_access_state(uuid, uuid) from public;
grant execute on function public.lesson_access_state(uuid, uuid) to anon, authenticated;

comment on function public.course_curriculum is
  'Course structure plus per-learner lock state. Carries no content column, so it is safe to serve to a learner who cannot open the lesson yet — which is what lets the curriculum show a locked lesson by name while the lesson row stays unreadable. See migration 0236.';

-- ---------------------------------------------------------------------------
--  4. Structure for everything that is not a learner reading a course.
--
--  Course cards, posters, search and the catalogue need lesson titles without
--  caring who is asking. This view deliberately bypasses RLS (it is not
--  `security_invoker`), which is safe only because it selects no content
--  column — that is precisely why it exists rather than widening the policy on
--  `lessons` again.
-- ---------------------------------------------------------------------------

drop view if exists public.lesson_cards;
create view public.lesson_cards as
  select l.id, l.module_id, l.title, l.position, l.type,
         l.duration_label, l.poster_url, coalesce(l.is_preview, false) as is_preview,
         m.course_id
    from public.lessons l
    join public.course_modules m on m.id = l.module_id;

grant select on public.lesson_cards to anon, authenticated;

comment on view public.lesson_cards is
  'Lesson structure with no content columns, for catalogue and poster reads. Intentionally not security_invoker: it must answer for anyone, which is acceptable only because content_url, body_md and meta are absent. See migration 0236.';

-- ---------------------------------------------------------------------------
--  5. The read policy.
--
--  Was `using (true)`.
-- ---------------------------------------------------------------------------

drop policy if exists p_les_read on public.lessons;
create policy p_les_read on public.lessons for select
  using (
    -- Free preview: open to everyone, including signed-out visitors.
    coalesce(is_preview, false)
    -- Enrolled, and this lesson has opened.
    or public.lesson_unlocked(id, (select auth.uid()))
    -- The author, working on their own course.
    or exists (
      select 1 from public.course_modules m
      join public.courses c on c.id = m.course_id
      where m.id = lessons.module_id and c.author_id = (select auth.uid())
    )
    -- Staff who run learning, who need to see a course as it really is.
    or (select public.has_platform_permission('learning.view'))
  );

commit;
