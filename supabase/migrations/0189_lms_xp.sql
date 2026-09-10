-- ============================================================================
--  Uniklife — 0189_lms_xp.sql
--  Admin-configured learning XP. lesson_views stay the watch record;
--  learning_xp_events is the ledger the leaderboard actually sums.
--
--  Why a ledger: the old formula (10 per lesson + 50 per course + 1 per
--  10 minutes) was hardcoded in recompute_learning_score, so an admin could
--  not change what a lesson was worth. Events are idempotent
--  (user, kind, subject), so 50% of a lesson cannot be claimed twice.
-- ============================================================================

insert into public.system_settings (key, value)
values (
  'lms_xp',
  '{
    "lesson25": 2,
    "lesson50": 4,
    "lesson75": 6,
    "lessonComplete": 10,
    "chapter50": 8,
    "courseComplete": 50
  }'::jsonb
)
on conflict (key) do nothing;

drop policy if exists p_system_settings_lms_xp_read on public.system_settings;
create policy p_system_settings_lms_xp_read on public.system_settings
  for select
  using (key = 'lms_xp');

create table if not exists public.learning_xp_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  kind        text not null,
  subject_id  uuid not null,
  xp          int not null check (xp >= 0 and xp <= 10000),
  created_at  timestamptz not null default now(),
  unique (user_id, kind, subject_id)
);

create index if not exists learning_xp_events_user_idx
  on public.learning_xp_events (user_id, created_at desc);

alter table public.learning_xp_events enable row level security;

drop policy if exists p_lxp_select on public.learning_xp_events;
create policy p_lxp_select on public.learning_xp_events
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());

-- Clients never insert directly — claim_learning_xp is the only writer.
revoke insert, update, delete on public.learning_xp_events from authenticated, anon;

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
  v_uid uuid := auth.uid();
  v_cfg jsonb;
  v_key text;
  v_xp  int := 0;
  v_id  uuid;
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

grant execute on function public.claim_learning_xp(text, uuid) to authenticated;

create or replace function public.tg_recompute_learning_score_from_xp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.recompute_learning_score(coalesce(new.user_id, old.user_id));
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_learning_xp_score on public.learning_xp_events;
create trigger trg_learning_xp_score
  after insert or update or delete on public.learning_xp_events
  for each row execute function public.tg_recompute_learning_score_from_xp();

-- Points are the sum of claimed events. Streak / lesson / course counts
-- still come from lesson_views so the leaderboard identity stays the same.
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

  select coalesce(sum(xp), 0) into v_points
    from learning_xp_events
   where user_id = p_user;

  insert into learning_scores as ls
        (user_id, points, streak, longest_streak, lessons_completed, courses_completed, updated_at)
  values (p_user, v_points, v_streak, greatest(v_longest, v_streak), v_lessons, v_courses, now())
  on conflict (user_id) do update
    set points            = excluded.points,
        streak            = excluded.streak,
        longest_streak    = greatest(ls.longest_streak, excluded.longest_streak),
        lessons_completed = excluded.lessons_completed,
        courses_completed = excluded.courses_completed,
        updated_at        = now();
end;
$$;

-- Seed complete-lesson / complete-course events from existing views so
-- current learners are not zeroed when the formula switches to the ledger.
insert into public.learning_xp_events (user_id, kind, subject_id, xp)
select v.user_id, 'lesson_complete', v.lesson_id,
       coalesce(nullif((s.value->>'lessonComplete'), '')::int, 10)
  from (
    select distinct user_id, lesson_id
      from public.lesson_views
     where completed and user_id is not null
  ) v
  left join public.system_settings s on s.key = 'lms_xp'
on conflict (user_id, kind, subject_id) do nothing;

insert into public.learning_xp_events (user_id, kind, subject_id, xp)
select done.user_id, 'course_complete', done.course_id,
       coalesce(nullif((s.value->>'courseComplete'), '')::int, 50)
  from (
    select v.user_id, c.id as course_id
      from public.courses c
      join public.course_modules m on m.course_id = c.id
      join public.lessons l on l.module_id = m.id
      join public.lesson_views v on v.lesson_id = l.id
     where v.user_id is not null
     group by v.user_id, c.id
    having count(l.id) > 0
       and count(l.id) filter (where coalesce(v.completed, false)) = count(l.id)
  ) done
  left join public.system_settings s on s.key = 'lms_xp'
on conflict (user_id, kind, subject_id) do nothing;

do $$
declare u uuid;
begin
  for u in select distinct user_id from public.learning_xp_events loop
    perform public.recompute_learning_score(u);
  end loop;
end $$;
