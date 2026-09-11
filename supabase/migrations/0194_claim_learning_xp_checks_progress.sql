-- ============================================================================
--  0194 — XP is awarded for progress that exists, not for asking
--
--  WHAT WAS WRONG
--
--  `claim_learning_xp(p_kind, p_subject_id)` awarded points on the client's
--  word alone. It checked that the caller was signed in and that the kind was
--  one of six strings, and then inserted the event. Nothing looked at whether
--  the lesson had been opened, the chapter reached or the course finished — or
--  even whether `p_subject_id` named a lesson at all.
--
--  So any signed-in member could POST to /rest/v1/rpc/claim_learning_xp with
--  {"p_kind":"course_complete","p_subject_id":"<any course uuid>"} and take the
--  points. The `on conflict do nothing` capped it at once per (user, kind,
--  subject), so it was not unbounded — it was simply every milestone of every
--  course in the catalogue, claimable in a loop, and the learning leaderboard is
--  the sum of those events.
--
--  WHAT THIS DOES, AND WHAT IT HONESTLY CANNOT
--
--  Each kind is now checked against the progress already recorded for that
--  member, and the subject must be the right KIND of thing:
--
--    lesson_25/50/75   a lesson_views row for (this member, this lesson)
--    lesson_complete   lesson_progress, or a lesson_views row marked completed
--    chapter_50        at least half the chapter's lessons in lesson_progress
--    course_complete   every lesson of the course in lesson_progress
--
--  This makes a claim CONSISTENT WITH RECORDED PROGRESS. It does not make it
--  provable, and pretending otherwise would be the wrong note to leave here:
--  `lesson_views` and `lesson_progress` are themselves written by the client,
--  so a determined member can still forge the evidence first. What it removes
--  is the one-request shortcut, and it forces any forgery to leave the same
--  trail the analytics read — a course "finished" with no watch time is visible.
--  Real proof needs server-side playback receipts, which do not exist yet.
--
--  ORDERING NOTE FOR WHOEVER TOUCHES THE PLAYER
--
--  The client must record progress BEFORE it claims. The completion path
--  already did (markLessonComplete → recordLessonView → claim), but the
--  mid-watch milestones fired on a 90-second flush timer, so a 25% claim could
--  arrive before any lesson_views row existed. The player now writes the view
--  first whenever it is about to claim. If XP ever silently stops being
--  awarded, that is the first thing to check.
-- ============================================================================

create or replace function public.claim_learning_xp(
  p_kind text,
  p_subject_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid       uuid := auth.uid();
  v_cfg       jsonb;
  v_key       text;
  v_xp        int := 0;
  v_id        uuid;
  v_ok        boolean := false;
  v_total     int;
  v_done      int;
begin
  if v_uid is null or p_subject_id is null then
    return jsonb_build_object('awarded', false, 'xp', 0);
  end if;

  if p_kind not in (
    'lesson_25', 'lesson_50', 'lesson_75', 'lesson_complete',
    'chapter_50', 'course_complete'
  ) then
    return jsonb_build_object('awarded', false, 'xp', 0);
  end if;

  -- ------------------------------------------------- does the work exist? --

  if p_kind in ('lesson_25', 'lesson_50', 'lesson_75') then
    /* The lesson was opened and played. watched_seconds is the client's word,
       but a row only exists once the player has actually run. */
    select exists (
      select 1 from public.lesson_views v
      where v.user_id = v_uid and v.lesson_id = p_subject_id
    ) into v_ok;

  elsif p_kind = 'lesson_complete' then
    select exists (
      select 1 from public.lesson_progress lp
      where lp.user_id = v_uid and lp.lesson_id = p_subject_id
    ) or exists (
      select 1 from public.lesson_views v
      where v.user_id = v_uid and v.lesson_id = p_subject_id and v.completed
    ) into v_ok;

  elsif p_kind = 'chapter_50' then
    /* Half the chapter, by its own lesson count — and a chapter with no
       lessons cannot be half finished, which is why the total is checked. */
    select count(*) into v_total from public.lessons l where l.module_id = p_subject_id;
    select count(*) into v_done
    from public.lessons l
    join public.lesson_progress lp on lp.lesson_id = l.id and lp.user_id = v_uid
    where l.module_id = p_subject_id;
    v_ok := v_total > 0 and v_done * 2 >= v_total;

  elsif p_kind = 'course_complete' then
    select count(*) into v_total
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    where m.course_id = p_subject_id;
    select count(*) into v_done
    from public.lessons l
    join public.course_modules m on m.id = l.module_id
    join public.lesson_progress lp on lp.lesson_id = l.id and lp.user_id = v_uid
    where m.course_id = p_subject_id;
    v_ok := v_total > 0 and v_done >= v_total;
  end if;

  if not v_ok then
    /* Deliberately the same shape as "already claimed": the caller learns that
       no points were awarded, and nothing about what would have satisfied the
       check. */
    return jsonb_build_object('awarded', false, 'xp', 0);
  end if;

  -- --------------------------------------------------------- the amount ----

  select value into v_cfg from system_settings where key = 'lms_xp';
  v_key := case p_kind
    when 'lesson_25' then 'lesson25'
    when 'lesson_50' then 'lesson50'
    when 'lesson_75' then 'lesson75'
    when 'lesson_complete' then 'lessonComplete'
    when 'chapter_50' then 'chapter50'
    when 'course_complete' then 'courseComplete'
  end;
  v_xp := coalesce(nullif(v_cfg->>v_key, '')::int, 0);
  if v_xp < 0 then v_xp := 0; end if;
  if v_xp > 10000 then v_xp := 10000; end if;

  insert into learning_xp_events (user_id, kind, subject_id, xp)
  values (v_uid, p_kind, p_subject_id, v_xp)
  on conflict (user_id, kind, subject_id) do nothing
  returning id into v_id;

  if v_id is null then
    return jsonb_build_object('awarded', false, 'xp', v_xp);
  end if;

  return jsonb_build_object('awarded', true, 'xp', v_xp);
end;
$$;

/* Supabase grants EXECUTE to PUBLIC on a new function, and PUBLIC reaches anon.
   Restated after every replace, because `create or replace` keeps the old ACL
   only if one was set — and getting this wrong hands the ledger to the
   internet. */
revoke all on function public.claim_learning_xp(text, uuid) from public, anon;
grant execute on function public.claim_learning_xp(text, uuid) to authenticated;
