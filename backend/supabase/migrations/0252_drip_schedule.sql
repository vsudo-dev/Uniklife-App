-- ============================================================================
--  0252 — drip schedule: release a chapter or lesson on a timetable
--
--  0236 gave us one way to hold content back: "finish this to open the next".
--  This adds the other one every course platform ships (TagMango, Kajabi,
--  Teachable, Thinkific): time. A chapter or a lesson can open
--
--    * N days after the learner enrolled   (drip_days)   — cohort-free pacing
--    * on a fixed date and time            (drip_at)     — a launch, a live batch
--
--  Both may be set on a chapter AND on a lesson inside it; the lesson opens at
--  the LATEST of every rule that applies. Nothing set means no schedule, so
--  every existing course is unaffected.
--
--  It composes with sequential unlock rather than replacing it: a lesson must
--  be released by the clock AND (if the course is sequential) have its
--  predecessor complete. The schedule is checked first so a learner is told
--  the date — the thing they cannot change — before "finish the previous one".
--
--  Also fixed here, found while testing 0236 on the apps:
--    * The course author and learning staff saw their own course as "not
--      enrolled / locked" in the curriculum even though RLS let them read every
--      lesson. They now see it open, which is what the read policy already said.
--    * A free preview lesson blocked the lesson after it on a sequential course
--      until the learner "completed" the preview. The sequence now looks back
--      past previews to the last real lesson.
--    * course_curriculum now returns `available_at`, so the apps can say
--      "Opens in 3 days · 12 Oct" instead of a bare padlock.
-- ============================================================================

begin;

alter table public.course_modules
  add column if not exists drip_days integer check (drip_days is null or drip_days >= 0),
  add column if not exists drip_at   timestamptz;

alter table public.lessons
  add column if not exists drip_days integer check (drip_days is null or drip_days >= 0),
  add column if not exists drip_at   timestamptz;

comment on column public.course_modules.drip_days is
  'Drip: the chapter opens this many days after the learner enrolled. Null = no delay. See 0252.';
comment on column public.course_modules.drip_at is
  'Drip: the chapter opens at this moment for everybody. Null = no date. See 0252.';
comment on column public.lessons.drip_days is
  'Drip: the lesson opens this many days after the learner enrolled. Combined with its chapter''s rule by taking the later. See 0252.';
comment on column public.lessons.drip_at is
  'Drip: the lesson opens at this moment. Combined with its chapter''s rule by taking the later. See 0252.';

-- The moment a lesson is released for a learner, or null when it has no
-- schedule. Pure: no auth.uid(), so RLS and the curriculum agree.
create or replace function public.lesson_release_at(p_lesson uuid, p_user uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select nullif(greatest(
           coalesce(m.drip_at, '-infinity'::timestamptz),
           coalesce(l.drip_at, '-infinity'::timestamptz),
           case when m.drip_days is not null and e.enrolled_at is not null
                then e.enrolled_at + make_interval(days => m.drip_days)
                else '-infinity'::timestamptz end,
           case when l.drip_days is not null and e.enrolled_at is not null
                then e.enrolled_at + make_interval(days => l.drip_days)
                else '-infinity'::timestamptz end
         ), '-infinity'::timestamptz)
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    left join public.enrollments e on e.course_id = m.course_id and e.user_id = p_user
   where l.id = p_lesson;
$$;

create or replace function public.lesson_access_state(p_lesson uuid, p_user uuid)
returns table (unlocked boolean, reason text, blocked_by uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_course      uuid;
  v_author      uuid;
  v_sequential  boolean;
  v_is_preview  boolean;
  v_enrolled    boolean;
  v_release     timestamptz;
  v_prev        uuid;
  v_prev_done   timestamptz;
begin
  select c.id, c.author_id, coalesce(c.sequential_unlock, false), coalesce(l.is_preview, false)
    into v_course, v_author, v_sequential, v_is_preview
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
   where l.id = p_lesson;

  if v_course is null then
    return query select false, 'no such lesson', null::uuid;
    return;
  end if;

  if v_is_preview then
    return query select true, 'preview', null::uuid;
    return;
  end if;

  if p_user is null then
    return query select false, 'not signed in', null::uuid;
    return;
  end if;

  -- The author and learning staff see the course as it is, matching RLS.
  if p_user = v_author
     or (p_user = (select auth.uid()) and public.has_platform_permission('learning.view')) then
    return query select true, 'open', null::uuid;
    return;
  end if;

  select true into v_enrolled
    from public.enrollments e
   where e.course_id = v_course and e.user_id = p_user;

  if not coalesce(v_enrolled, false) then
    return query select false, 'not enrolled', null::uuid;
    return;
  end if;

  -- The clock first: a date is the one thing a learner cannot act on.
  v_release := public.lesson_release_at(p_lesson, p_user);
  if v_release is not null and v_release > now() then
    return query select false, 'scheduled', null::uuid;
    return;
  end if;

  if not v_sequential then
    return query select true, 'open', null::uuid;
    return;
  end if;

  -- The last non-preview lesson before this one in course order.
  select l.id into v_prev
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
   where m.course_id = v_course
     and not coalesce(l.is_preview, false)
     and (m.position, l.position) <
         (select m2.position, l2.position
            from public.lessons l2
            join public.course_modules m2 on m2.id = l2.module_id
           where l2.id = p_lesson)
   order by m.position desc, l.position desc
   limit 1;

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

-- Return shape changes (available_at), so drop and recreate.
drop function if exists public.course_curriculum(uuid);
create function public.course_curriculum(p_course uuid)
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
  completed_at timestamptz,
  available_at timestamptz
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
    lp.completed_at,
    case when coalesce(l.is_preview, false) then null
         else public.lesson_release_at(l.id, (select auth.uid())) end
  from public.course_modules m
  join public.lessons l on l.module_id = m.id
  cross join lateral public.lesson_access_state(l.id, (select auth.uid())) a
  left join public.lesson_progress lp
    on lp.lesson_id = l.id and lp.user_id = (select auth.uid())
  where m.course_id = p_course
  order by m.position, l.position;
$$;

-- Locked down per the definer-RPC rule: revoke from anon/authenticated
-- explicitly, then grant only what callers need.
revoke all on function public.lesson_release_at(uuid, uuid) from public, anon, authenticated;
revoke all on function public.course_curriculum(uuid) from public;
grant execute on function public.course_curriculum(uuid) to anon, authenticated;
revoke all on function public.lesson_access_state(uuid, uuid) from public;
grant execute on function public.lesson_access_state(uuid, uuid) to anon, authenticated;

commit;
