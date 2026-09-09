-- ============================================================================
--  Uniklife — 0064_learning_scores_server_derived.sql
--  Points / streak / leaderboard are now derived in the database.
--
--  Why: learning_scores was client-writable with no server derivation, so the
--  browser was the source of truth. Every row in production was points=0,
--  streak=0, lessons_completed=0 even for users with real watch history
--  (1500+ watched seconds) — a client with empty local state simply wrote
--  zeros over the server values, and the leaderboard read those zeros back.
--
--  Now lesson_views (the real, RLS-protected record of what was watched) is the
--  single source of truth. A trigger recomputes the score on every view write,
--  so points, streak and the leaderboard update themselves and cannot be
--  clobbered by any client, browser or device.
--  Run AFTER 0063_notifications_ttl.sql.
-- ============================================================================

-- Streak needs a fast per-user scan of activity days.
create index if not exists lesson_views_user_updated_idx
  on public.lesson_views (user_id, updated_at desc);

create or replace function public.recompute_learning_score(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lessons   int := 0;
  v_courses   int := 0;
  v_seconds   bigint := 0;
  v_streak    int := 0;
  v_longest   int := 0;
  v_points    int := 0;
begin
  if p_user is null then return; end if;

  select count(distinct lesson_id) filter (where completed),
         coalesce(sum(watched_seconds), 0)
    into v_lessons, v_seconds
    from lesson_views
   where user_id = p_user;

  -- A course counts as complete when it has lessons and none are unfinished.
  -- lessons hang off course_modules, not courses directly.
  select count(*) into v_courses
    from (
      select c.id
        from courses c
        join course_modules m on m.course_id = c.id
        join lessons l on l.module_id = m.id
        left join lesson_views v
               on v.lesson_id = l.id and v.user_id = p_user
       group by c.id
      having count(l.id) > 0
         and count(l.id) filter (where coalesce(v.completed, false)) = count(l.id)
    ) done;

  -- Streak: consecutive active days (gaps-and-islands over distinct dates).
  with days as (
    select distinct (updated_at at time zone 'UTC')::date as d
      from lesson_views
     where user_id = p_user
  ),
  grouped as (
    select d, d - (row_number() over (order by d))::int as grp from days
  ),
  runs as (
    select count(*)::int as len, max(d) as last_day
      from grouped group by grp
  )
  select
    coalesce((select len from runs
               where last_day >= (current_date - 1)
               order by last_day desc limit 1), 0),
    coalesce((select max(len) from runs), 0)
    into v_streak, v_longest;

  -- 10 per finished lesson, 50 per finished course, 1 per 10 minutes watched.
  v_points := (v_lessons * 10) + (v_courses * 50) + (v_seconds / 600)::int;

  insert into learning_scores as ls
        (user_id, points, streak, longest_streak, lessons_completed, courses_completed, updated_at)
  values (p_user, v_points, v_streak, greatest(v_longest, v_streak), v_lessons, v_courses, now())
  on conflict (user_id) do update
    set points            = excluded.points,
        streak            = excluded.streak,
        -- never regress a personal best
        longest_streak    = greatest(ls.longest_streak, excluded.longest_streak),
        lessons_completed = excluded.lessons_completed,
        courses_completed = excluded.courses_completed,
        updated_at        = now();
end;
$$;

create or replace function public.tg_recompute_learning_score()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.recompute_learning_score(
    coalesce(new.user_id, old.user_id)
  );
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_lesson_views_score on public.lesson_views;
create trigger trg_lesson_views_score
  after insert or update or delete on public.lesson_views
  for each row execute function public.tg_recompute_learning_score();

-- The table is server-owned now: clients read the leaderboard, they never write
-- it. This is what stops a stale browser from zeroing someone's progress.
drop policy if exists p_lscores_insert on public.learning_scores;
drop policy if exists p_lscores_update on public.learning_scores;

grant execute on function public.recompute_learning_score(uuid) to authenticated;

-- Backfill every learner whose real history was flattened to zero.
do $$
declare u uuid;
begin
  for u in select distinct user_id from lesson_views where user_id is not null loop
    perform public.recompute_learning_score(u);
  end loop;
end $$;
