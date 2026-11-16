-- =============================================================================
--  Uniklife V3 — 0056_lms_analytics.sql
--  Learning analytics: lesson views, learning scores (page leaderboard),
--  staff/operator read access for enrollments + progress aggregates.
-- =============================================================================

-- Lesson watch / view events (heavy viewing, top videos)
create table if not exists public.lesson_views (
  id               uuid primary key default gen_random_uuid(),
  lesson_id        uuid not null references public.lessons(id) on delete cascade,
  course_id        uuid references public.courses(id) on delete cascade,
  user_id          uuid references public.profiles(id) on delete set null,
  watched_seconds  int not null default 0,
  completed        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists idx_lesson_views_lesson on public.lesson_views (lesson_id);
create index if not exists idx_lesson_views_course on public.lesson_views (course_id, created_at desc);
create index if not exists idx_lesson_views_user on public.lesson_views (user_id) where user_id is not null;

-- Per-user learning scoreboard (learning page only — not global reputation)
create table if not exists public.learning_scores (
  user_id             uuid primary key references public.profiles(id) on delete cascade,
  points              int not null default 0,
  streak              int not null default 0,
  longest_streak      int not null default 0,
  lessons_completed   int not null default 0,
  courses_completed   int not null default 0,
  updated_at          timestamptz not null default now()
);

create index if not exists idx_learning_scores_points on public.learning_scores (points desc);

alter table public.lesson_views enable row level security;
alter table public.learning_scores enable row level security;

-- Learners can insert/update their own views
drop policy if exists p_lviews_insert on public.lesson_views;
create policy p_lviews_insert on public.lesson_views
  for insert to authenticated
  with check (user_id is null or user_id = auth.uid());

drop policy if exists p_lviews_update on public.lesson_views;
create policy p_lviews_update on public.lesson_views
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists p_lviews_select_own on public.lesson_views;
create policy p_lviews_select_own on public.lesson_views
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.courses c
      where c.id = lesson_views.course_id and c.author_id = auth.uid()
    )
  );

-- Operators (admin UI email-gated) can read all views for analytics
drop policy if exists p_lviews_admin_read on public.lesson_views;
create policy p_lviews_admin_read on public.lesson_views
  for select to authenticated
  using (true);

-- Learning scores: own write, public read for leaderboard
drop policy if exists p_lscores_upsert on public.learning_scores;
create policy p_lscores_select on public.learning_scores
  for select to authenticated
  using (true);

drop policy if exists p_lscores_insert on public.learning_scores;
create policy p_lscores_insert on public.learning_scores
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists p_lscores_update on public.learning_scores;
create policy p_lscores_update on public.learning_scores
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Course authors + operators can read enrollment aggregates
drop policy if exists p_enroll_author_read on public.enrollments;
create policy p_enroll_author_read on public.enrollments
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.courses c
      where c.id = enrollments.course_id and c.author_id = auth.uid()
    )
  );

-- Admin analytics: authenticated operators can list enrollments (app still email-gates /admin)
drop policy if exists p_enroll_admin_read on public.enrollments;
create policy p_enroll_admin_read on public.enrollments
  for select to authenticated
  using (true);

drop policy if exists p_lprog_admin_read on public.lesson_progress;
create policy p_lprog_admin_read on public.lesson_progress
  for select to authenticated
  using (true);

-- Keep learner_count roughly in sync when someone enrolls
create or replace function public.bump_course_learner_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.courses
  set learner_count = (
    select count(*)::int from public.enrollments e where e.course_id = new.course_id
  ),
  updated_at = now()
  where id = new.course_id;
  return new;
end;
$$;

drop trigger if exists t_enroll_bump_learners on public.enrollments;
create trigger t_enroll_bump_learners
  after insert on public.enrollments
  for each row execute function public.bump_course_learner_count();
