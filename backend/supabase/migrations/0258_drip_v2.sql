-- ============================================================================
--  0258 — Drip v2: cohort courses, chapter-by-chapter unlock, watch minimum
--
--  0236 gave "finish the previous lesson", 0252 gave the clock (drip_days /
--  drip_at). This adds the three remaining controls the course platforms
--  ship (Thinkific, Kajabi, Teachable):
--
--    * release_mode = 'cohort' + cohort_start_at: everybody starts together.
--      drip_days count from the cohort start instead of the learner's own
--      enrolment, and while the cohort has not started every non-preview
--      lesson stays closed ('scheduled', available_at = the start or the
--      later drip time). 'self_paced' (the default) behaves exactly as before.
--    * chapter_sequential: a lesson in chapter N opens only once every
--      non-preview lesson of the previous chapter (that has lessons) is
--      complete. Reason 'finish the previous chapter', blocked_by = the first
--      incomplete non-preview lesson of that chapter.
--    * min_watch_pct: how much of a video a learner must watch before the
--      apps let them mark it complete. Enforced in the apps only for now.
--
--  Rule order (lesson_access_state and course_curriculum agree):
--    preview → not signed in → author/learning staff → not enrolled →
--    scheduled (drip / cohort start) → finish the previous lesson →
--    finish the previous chapter → open.
--
--  A self-paced course without chapter_sequential returns exactly what 0254
--  returned.
-- ============================================================================

begin;

alter table public.courses
  add column if not exists release_mode text not null default 'self_paced'
    check (release_mode in ('self_paced', 'cohort')),
  add column if not exists cohort_start_at timestamptz,
  add column if not exists chapter_sequential boolean not null default false,
  add column if not exists min_watch_pct integer not null default 0
    check (min_watch_pct between 0 and 100);

comment on column public.courses.release_mode is
  'self_paced: drip_days count from each learner''s enrolment. cohort: they count from cohort_start_at and nothing opens before it. See 0258.';
comment on column public.courses.cohort_start_at is
  'Cohort courses: the moment the course starts for everyone. Null = no start gate (drip_days then fall back to enrolment). See 0258.';
comment on column public.courses.chapter_sequential is
  'A chapter opens only when every non-preview lesson of the previous chapter is complete. See 0258.';
comment on column public.courses.min_watch_pct is
  'Percent of a video lesson a learner must watch before it can be completed (app-enforced). 0 = no minimum. See 0258.';

-- ---------------------------------------------------------------------------
-- Release moment. Cohort: the base is cohort_start_at (when set) and the
-- start itself is a floor for every lesson. Self-paced: unchanged from 0252.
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
           case when m.drip_days is not null and b.base is not null
                then b.base + make_interval(days => m.drip_days)
                else '-infinity'::timestamptz end,
           case when l.drip_days is not null and b.base is not null
                then b.base + make_interval(days => l.drip_days)
                else '-infinity'::timestamptz end,
           case when b.cohort then coalesce(c.cohort_start_at, '-infinity'::timestamptz)
                else '-infinity'::timestamptz end
         ), '-infinity'::timestamptz)
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.courses c        on c.id = m.course_id
    left join public.enrollments e on e.course_id = m.course_id and e.user_id = p_user
    cross join lateral (
      select c.release_mode = 'cohort' and c.cohort_start_at is not null as cohort,
             case when c.release_mode = 'cohort' and c.cohort_start_at is not null
                  then c.cohort_start_at else e.enrolled_at end as base
    ) b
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
  v_chapter_seq boolean;
  v_is_preview  boolean;
  v_enrolled    boolean;
  v_release     timestamptz;
  v_prev        uuid;
  v_prev_done   timestamptz;
  v_mod_pos     integer;
  v_mod_id      uuid;
  v_prev_mod    uuid;
  v_block       uuid;
begin
  select c.id, c.author_id, coalesce(c.sequential_unlock, false),
         coalesce(c.chapter_sequential, false), coalesce(l.is_preview, false),
         m.position, m.id
    into v_course, v_author, v_sequential, v_chapter_seq, v_is_preview, v_mod_pos, v_mod_id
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

  v_release := public.lesson_release_at(p_lesson, p_user);
  if v_release is not null and v_release > now() then
    return query select false, 'scheduled', null::uuid;
    return;
  end if;

  if v_sequential then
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

    if v_prev is not null then
      select lp.completed_at into v_prev_done
        from public.lesson_progress lp
       where lp.lesson_id = v_prev and lp.user_id = p_user;

      if v_prev_done is null then
        return query select false, 'finish the previous lesson', v_prev;
        return;
      end if;
    end if;
  end if;

  if v_chapter_seq then
    -- The previous chapter (in course order) that has any lessons.
    select m.id into v_prev_mod
      from public.course_modules m
     where m.course_id = v_course
       and exists (select 1 from public.lessons x where x.module_id = m.id)
       and (m.position, m.id) < (v_mod_pos, v_mod_id)
     order by m.position desc, m.id desc
     limit 1;

    if v_prev_mod is not null then
      select l.id into v_block
        from public.lessons l
        left join public.lesson_progress lp
          on lp.lesson_id = l.id and lp.user_id = p_user
       where l.module_id = v_prev_mod
         and not coalesce(l.is_preview, false)
         and lp.completed_at is null
       order by l.position, l.id
       limit 1;

      if v_block is not null then
        return query select false, 'finish the previous chapter', v_block;
        return;
      end if;
    end if;
  end if;

  return query select true, 'open', null::uuid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Set-based curriculum (0254 shape and order, plus cohort + chapter rules).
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
  with me as (
    select (select auth.uid()) as uid
  ),
  c as (
    select c.id, c.author_id, coalesce(c.sequential_unlock, false) as seq,
           coalesce(c.chapter_sequential, false) as chap,
           (c.release_mode = 'cohort' and c.cohort_start_at is not null) as cohort,
           c.cohort_start_at
      from public.courses c
     where c.id = p_course
       and (c.status = 'published'
            or c.author_id = (select uid from me)
            or (select public.is_platform_staff()))
  ),
  f as (
    select
      (select uid from me) as uid,
      ((select uid from me) is not null
        and ((select uid from me) = (select author_id from c)
             or coalesce((select public.has_platform_permission('learning.view')), false))) as open_all,
      (select e.enrolled_at from public.enrollments e
        where e.course_id = p_course and e.user_id = (select uid from me)) as enrolled_at,
      (select seq from c) as seq,
      coalesce((select chap from c), false) as chap,
      coalesce((select cohort from c), false) as cohort,
      (select cohort_start_at from c) as cohort_start_at
  ),
  b as (
    -- drip_days base: the cohort start for a cohort course, else enrolment.
    select case when f.cohort then f.cohort_start_at else f.enrolled_at end as base,
           case when f.cohort then f.cohort_start_at end as floor_at
      from f
  ),
  ls as (
    select m.id as module_id, m.title as module_title, m.position as module_position,
           l.id as lesson_id, l.title as lesson_title, l.position as lesson_position,
           l.type as lesson_type, l.duration_label,
           coalesce(l.is_preview, false) as is_preview,
           -- greatest() ignores nulls: no rule at all → null (no schedule).
           greatest(m.drip_at, l.drip_at,
                    (select base from b) + make_interval(days => m.drip_days),
                    (select base from b) + make_interval(days => l.drip_days),
                    (select floor_at from b)) as release_at,
           row_number() over (order by m.position, l.position) as ord,
           dense_rank() over (order by m.position, m.id) as mod_rank
      from public.course_modules m
      join public.lessons l on l.module_id = m.id
     where m.course_id = (select id from c)
  ),
  prev as (
    select ls.*,
           max(case when not ls.is_preview then ls.ord end)
             over (order by ls.ord rows between unbounded preceding and 1 preceding) as prev_ord
      from ls
  ),
  -- Per chapter: its first incomplete non-preview lesson (null = all done).
  mi as (
    select ls.mod_rank,
           (array_agg(ls.lesson_id order by ls.lesson_position, ls.lesson_id)
              filter (where not ls.is_preview and mp.completed_at is null))[1] as first_open
      from ls
      left join public.lesson_progress mp
        on mp.lesson_id = ls.lesson_id and mp.user_id = (select uid from f)
     group by ls.mod_rank
  ),
  st as (
    select p.*, pl.lesson_id as prev_id, pp.completed_at as prev_done,
           pm.first_open as chap_block
      from prev p
      left join ls pl on pl.ord = p.prev_ord
      left join public.lesson_progress pp
        on pp.lesson_id = pl.lesson_id and pp.user_id = (select uid from f)
      left join mi pm on pm.mod_rank = p.mod_rank - 1
  ),
  decided as (
    select st.*,
      case
        when st.is_preview then 'preview'
        when f.uid is null then 'not signed in'
        when f.open_all then 'open'
        when f.enrolled_at is null then 'not enrolled'
        when st.release_at is not null and st.release_at > now() then 'scheduled'
        when f.seq and st.prev_id is not null and st.prev_done is null
          then 'finish the previous lesson'
        when f.chap and st.chap_block is not null then 'finish the previous chapter'
        else 'open'
      end as reason
    from st cross join f
  )
  select d.module_id, d.module_title, d.module_position,
         d.lesson_id, d.lesson_title, d.lesson_position, d.lesson_type, d.duration_label,
         d.is_preview,
         d.reason in ('preview', 'open') as unlocked,
         d.reason as lock_reason,
         case when d.reason = 'finish the previous lesson' then d.prev_id
              when d.reason = 'finish the previous chapter' then d.chap_block end as blocked_by,
         lp.completed_at,
         case when d.is_preview then null else d.release_at end as available_at
    from decided d
    left join public.lesson_progress lp
      on lp.lesson_id = d.lesson_id and lp.user_id = (select uid from f)
   order by d.module_position, d.lesson_position;
$$;

revoke all on function public.course_curriculum(uuid) from public;
grant execute on function public.course_curriculum(uuid) to anon, authenticated;

-- lesson_unlocked keeps 0254's caller guard (body unchanged; restated so this
-- migration is self-contained about the access surface).
create or replace function public.lesson_unlocked(p_lesson uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_user is distinct from (select auth.uid())
         and not coalesce((select public.has_platform_permission('learning.view')), false)
      then false
    else coalesce((select unlocked from public.lesson_access_state(p_lesson, p_user)), false)
  end;
$$;
revoke all on function public.lesson_unlocked(uuid, uuid) from public;
grant execute on function public.lesson_unlocked(uuid, uuid) to anon, authenticated;

-- create or replace keeps ACLs, but restate: internal only.
revoke all on function public.lesson_access_state(uuid, uuid) from public, anon, authenticated;
revoke all on function public.lesson_release_at(uuid, uuid) from public, anon, authenticated;

commit;
