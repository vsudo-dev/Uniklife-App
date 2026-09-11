-- @uniklife/tracker-db — the module's whole database, in one idempotent file.
--
-- Everything lives in the `tracker` schema. The only reference into the host
-- is auth.users(id). Two functions are the seams the host overrides at install:
--
--   tracker.is_staff(uid)  → who may review, approve and read everyone's rows
--   tracker.is_admin(uid)  → who may edit program settings and the week plan
--   tracker.on_event(...)  → where approvals and logs are announced (no-op here)
--
-- The module ships them as "nobody" / "nothing". A host that installs the
-- module replaces the bodies with its own role lookup and its own event bus.
--
-- Every table is RLS-enabled in the statement that creates it. Nothing below
-- is reachable by anon. Review columns (proof_status, points, reviewer_id,
-- reviewed_at, review_note) can only change through the review RPCs, which
-- check tracker.is_staff() — a member cannot approve their own proof by
-- editing the row, whatever the client sends.

begin;

create schema if not exists tracker;
grant usage on schema tracker to authenticated, service_role;

-- ---------------------------------------------------------------- role seams

create or replace function tracker.is_staff(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select false
$$;
create or replace function tracker.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select false
$$;
create or replace function tracker.on_event(topic text, actor uuid, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Host overrides this. Default: nothing.
  return;
end $$;

revoke all on function tracker.is_staff(uuid) from public, anon;
revoke all on function tracker.is_admin(uuid) from public, anon;
revoke all on function tracker.on_event(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function tracker.is_staff(uuid) to authenticated;
grant execute on function tracker.is_admin(uuid) to authenticated;

-- ---------------------------------------------------------------- settings

create table if not exists tracker.program_settings (
  program_key           text primary key,
  title                 text not null default 'Program',
  weeks                 int  not null default 16 check (weeks between 1 and 104),
  scoring_weeks         int  not null default 14 check (scoring_weeks between 0 and 104),
  habit_days            int  not null default 90 check (habit_days between 1 and 730),
  points_weekly         int  not null default 250 check (points_weekly >= 0),
  points_habit          int  not null default 10 check (points_habit >= 0),
  start_date            date,                     -- null = each member's own enrollment date
  exemptions_per_month  int  not null default 3 check (exemptions_per_month between 0 and 31),
  steps_target          int  not null default 8000,
  water_target          int  not null default 8,
  updated_at            timestamptz not null default now()
);
alter table tracker.program_settings enable row level security;

create table if not exists tracker.program_weeks (
  program_key text not null references tracker.program_settings(program_key) on delete cascade,
  week        int  not null check (week >= 1),
  title       text not null,
  mode        text not null default 'build' check (mode in ('build','reflect')),
  summary     text,
  tasks       jsonb not null default '[]',
  primary key (program_key, week)
);
alter table tracker.program_weeks enable row level security;

create table if not exists tracker.enrollments (
  user_id     uuid not null references auth.users(id) on delete cascade,
  program_key text not null references tracker.program_settings(program_key) on delete cascade,
  start_date  date not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, program_key)
);
alter table tracker.enrollments enable row level security;

-- ---------------------------------------------------------------- habits

create table if not exists tracker.habit_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  day_no     int  not null check (day_no >= 1),
  habit_key  text not null,
  done       boolean not null default true,
  note       text,
  logged_at  timestamptz not null default now(),
  unique (user_id, day_no, habit_key)
);
alter table tracker.habit_logs enable row level security;
create index if not exists habit_logs_user_day on tracker.habit_logs (user_id, day_no);

create table if not exists tracker.daily_steps (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day_no     int  not null check (day_no >= 1),
  count      int  not null default 0 check (count >= 0),
  goal       int  not null default 8000,
  updated_at timestamptz not null default now(),
  primary key (user_id, day_no)
);
alter table tracker.daily_steps enable row level security;

create table if not exists tracker.daily_water (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day_no     int  not null check (day_no >= 1),
  glasses    int  not null default 0 check (glasses >= 0),
  goal       int  not null default 8,
  updated_at timestamptz not null default now(),
  primary key (user_id, day_no)
);
alter table tracker.daily_water enable row level security;

create table if not exists tracker.water_events (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  day_no    int  not null check (day_no >= 1),
  glasses   int  not null check (glasses between -20 and 20),
  logged_at timestamptz not null default now()
);
alter table tracker.water_events enable row level security;
create index if not exists water_events_user_day on tracker.water_events (user_id, day_no);

create table if not exists tracker.workout_logs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  day_no    int  not null check (day_no >= 1),
  kind      text not null default 'workout',
  minutes   int check (minutes is null or minutes between 1 and 600),
  note      text,
  logged_at timestamptz not null default now()
);
alter table tracker.workout_logs enable row level security;
create index if not exists workout_logs_user_day on tracker.workout_logs (user_id, day_no);

-- ---------------------------------------------------------------- exemptions

create table if not exists tracker.habit_exemptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  from_day    int  not null check (from_day >= 1),
  to_day      int  not null check (to_day >= from_day and to_day - from_day < 14),
  reason      text not null check (length(reason) between 3 and 500),
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewer_id uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at  timestamptz not null default now()
);
alter table tracker.habit_exemptions enable row level security;
create index if not exists habit_exemptions_user on tracker.habit_exemptions (user_id, from_day);
create index if not exists habit_exemptions_pending on tracker.habit_exemptions (created_at) where status = 'pending';

-- ---------------------------------------------------------------- weekly

create table if not exists tracker.weekly_progress (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  week         int  not null check (week >= 1),
  task_done    boolean not null default false,
  proof_note   text,
  proof_status text check (proof_status in ('pending','approved','rejected')),
  submitted_at timestamptz,
  reviewer_id  uuid references auth.users(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text,
  points       int not null default 0 check (points >= 0),
  updated_at   timestamptz not null default now(),
  unique (user_id, week)
);
alter table tracker.weekly_progress enable row level security;
create index if not exists weekly_progress_pending on tracker.weekly_progress (submitted_at) where proof_status = 'pending';

-- ---------------------------------------------------------------- daily proof

create table if not exists tracker.daily_submissions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  day_no       int  not null check (day_no >= 1),
  habit_key    text,
  note         text,
  proof_status text not null default 'pending' check (proof_status in ('pending','approved','rejected')),
  submitted_at timestamptz not null default now(),
  reviewer_id  uuid references auth.users(id) on delete set null,
  reviewed_at  timestamptz,
  review_note  text
);
alter table tracker.daily_submissions enable row level security;
create index if not exists daily_submissions_user_day on tracker.daily_submissions (user_id, day_no);
create index if not exists daily_submissions_pending on tracker.daily_submissions (submitted_at) where proof_status = 'pending';

create table if not exists tracker.submission_files (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  scope         text not null check (scope in ('weekly','daily')),
  submission_id uuid not null,
  url           text not null,
  name          text not null,
  content_type  text not null default 'application/octet-stream',
  bytes         bigint not null default 0,
  created_at    timestamptz not null default now()
);
alter table tracker.submission_files enable row level security;
create index if not exists submission_files_submission on tracker.submission_files (scope, submission_id);

-- ---------------------------------------------------------------- grants
-- RLS decides row access; these only open the door for PostgREST.

grant select, insert, update, delete on all tables in schema tracker to authenticated;
grant all on all tables in schema tracker to service_role;

-- ---------------------------------------------------------------- helpers

-- The program a member is enrolled in. One program per host today; the
-- enrollment row is the source of truth so a second program is a data change.
create or replace function tracker.my_program(uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select e.program_key from tracker.enrollments e where e.user_id = uid order by e.created_at desc limit 1
$$;
revoke all on function tracker.my_program(uuid) from public, anon;
grant execute on function tracker.my_program(uuid) to authenticated;

create or replace function tracker.habit_days_for(uid uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select s.habit_days from tracker.program_settings s where s.program_key = tracker.my_program(uid)),
    90)
$$;
revoke all on function tracker.habit_days_for(uuid) from public, anon;
grant execute on function tracker.habit_days_for(uuid) to authenticated;

-- ---------------------------------------------------------------- policies

-- program_settings / program_weeks: everyone signed in reads; admins write.
drop policy if exists ps_read on tracker.program_settings;
create policy ps_read on tracker.program_settings for select to authenticated using (true);
drop policy if exists ps_write on tracker.program_settings;
create policy ps_write on tracker.program_settings for all to authenticated
  using (tracker.is_admin((select auth.uid()))) with check (tracker.is_admin((select auth.uid())));

drop policy if exists pw_read on tracker.program_weeks;
create policy pw_read on tracker.program_weeks for select to authenticated using (true);
drop policy if exists pw_write on tracker.program_weeks;
create policy pw_write on tracker.program_weeks for all to authenticated
  using (tracker.is_admin((select auth.uid()))) with check (tracker.is_admin((select auth.uid())));

-- enrollments: own row, staff read all. Written by the enroll RPC only.
drop policy if exists en_read on tracker.enrollments;
create policy en_read on tracker.enrollments for select to authenticated
  using (user_id = (select auth.uid()) or tracker.is_staff((select auth.uid())));

-- The "own rows or staff read" pattern for every per-user table.
do $$
declare t text;
begin
  foreach t in array array['habit_logs','daily_steps','daily_water','water_events','workout_logs',
                           'habit_exemptions','weekly_progress','daily_submissions','submission_files']
  loop
    execute format('drop policy if exists %I_read on tracker.%I', t, t);
    execute format($p$create policy %I_read on tracker.%I for select to authenticated
      using (user_id = (select auth.uid()) or tracker.is_staff((select auth.uid())))$p$, t, t);
    execute format('drop policy if exists %I_insert on tracker.%I', t, t);
    execute format($p$create policy %I_insert on tracker.%I for insert to authenticated
      with check (user_id = (select auth.uid()))$p$, t, t);
    execute format('drop policy if exists %I_update on tracker.%I', t, t);
    execute format($p$create policy %I_update on tracker.%I for update to authenticated
      using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))$p$, t, t);
    execute format('drop policy if exists %I_delete on tracker.%I', t, t);
    execute format($p$create policy %I_delete on tracker.%I for delete to authenticated
      using (user_id = (select auth.uid()))$p$, t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- guards

-- day_no must be inside the member's program. A literal 90 lives nowhere.
create or replace function tracker.guard_day_no()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.day_no < 1 or new.day_no > tracker.habit_days_for(new.user_id) then
    raise exception 'day_no % is outside the program', new.day_no using errcode = '23514';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['habit_logs','daily_steps','daily_water','water_events','workout_logs','daily_submissions']
  loop
    execute format('drop trigger if exists trg_guard_day_no on tracker.%I', t);
    execute format('create trigger trg_guard_day_no before insert or update on tracker.%I for each row execute function tracker.guard_day_no()', t);
  end loop;
end $$;

-- Review columns are frozen for everyone except the review RPCs, which run as
-- definer and set tracker.reviewing = 'on' for the statement. A member can
-- submit (proof_status → pending) and edit their note, nothing else. Staff
-- editing a row directly are held to the same rule so approval always goes
-- through the RPC that awards points and emits the event.
create or replace function tracker.guard_weekly_progress()
returns trigger language plpgsql security definer set search_path = '' as $$
declare reviewing boolean := coalesce(current_setting('tracker.reviewing', true), '') = 'on';
begin
  if reviewing then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.proof_status := case when new.proof_status is null then null else 'pending' end;
    new.points := 0;
    new.reviewer_id := null;
    new.reviewed_at := null;
    new.review_note := null;
    if new.proof_status = 'pending' then new.submitted_at := now(); end if;
    return new;
  end if;
  -- UPDATE by a client: only the member's own fields may move.
  if new.points is distinct from old.points
     or new.reviewer_id is distinct from old.reviewer_id
     or new.reviewed_at is distinct from old.reviewed_at
     or new.review_note is distinct from old.review_note then
    raise exception 'review fields are read-only' using errcode = '42501';
  end if;
  if new.proof_status is distinct from old.proof_status then
    if new.proof_status <> 'pending' then
      raise exception 'only a review can set that status' using errcode = '42501';
    end if;
    -- Resubmission reopens review: points are withdrawn until re-approved.
    new.submitted_at := now();
    new.points := 0;
    new.reviewer_id := null;
    new.reviewed_at := null;
    new.review_note := null;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_guard_weekly on tracker.weekly_progress;
create trigger trg_guard_weekly before insert or update on tracker.weekly_progress
  for each row execute function tracker.guard_weekly_progress();

create or replace function tracker.guard_daily_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare reviewing boolean := coalesce(current_setting('tracker.reviewing', true), '') = 'on';
begin
  if reviewing then return new; end if;
  if tg_op = 'INSERT' then
    new.proof_status := 'pending';
    new.reviewer_id := null; new.reviewed_at := null; new.review_note := null;
    return new;
  end if;
  if new.reviewer_id is distinct from old.reviewer_id
     or new.reviewed_at is distinct from old.reviewed_at
     or new.review_note is distinct from old.review_note then
    raise exception 'review fields are read-only' using errcode = '42501';
  end if;
  if new.proof_status is distinct from old.proof_status then
    if new.proof_status <> 'pending' then
      raise exception 'only a review can set that status' using errcode = '42501';
    end if;
    new.submitted_at := now();
    new.reviewer_id := null; new.reviewed_at := null; new.review_note := null;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_daily on tracker.daily_submissions;
create trigger trg_guard_daily before insert or update on tracker.daily_submissions
  for each row execute function tracker.guard_daily_submission();

-- Exemptions: members create pending requests only; status moves via RPC.
create or replace function tracker.guard_exemption()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  reviewing boolean := coalesce(current_setting('tracker.reviewing', true), '') = 'on';
  lim int;
  start_d date;
  used int;
begin
  if reviewing then return new; end if;
  if tg_op = 'UPDATE' then
    if new.status is distinct from old.status
       or new.reviewer_id is distinct from old.reviewer_id
       or new.reviewed_at is distinct from old.reviewed_at
       or new.review_note is distinct from old.review_note then
      raise exception 'only a review can change status' using errcode = '42501';
    end if;
    return new;
  end if;
  new.status := 'pending';
  new.reviewer_id := null; new.reviewed_at := null; new.review_note := null;
  if new.to_day > tracker.habit_days_for(new.user_id) then
    raise exception 'days are outside the program' using errcode = '23514';
  end if;
  -- No overlap with a live request.
  if exists (select 1 from tracker.habit_exemptions e
              where e.user_id = new.user_id and e.status <> 'rejected'
                and e.from_day <= new.to_day and e.to_day >= new.from_day) then
    raise exception 'those days already have a request' using errcode = '23505';
  end if;
  -- Monthly allowance, counted by the calendar month each day falls in.
  select coalesce(s.exemptions_per_month, 3), coalesce(s.start_date, en.start_date)
    into lim, start_d
    from tracker.enrollments en
    left join tracker.program_settings s on s.program_key = en.program_key
   where en.user_id = new.user_id
   order by en.created_at desc limit 1;
  if start_d is null then
    raise exception 'not enrolled' using errcode = '42501';
  end if;
  select count(*) into used
    from tracker.habit_exemptions e, generate_series(e.from_day, e.to_day) d
   where e.user_id = new.user_id and e.status <> 'rejected'
     and date_trunc('month', start_d + (d - 1)) = any (
       select distinct date_trunc('month', start_d + (g - 1)) from generate_series(new.from_day, new.to_day) g);
  if used + (new.to_day - new.from_day + 1) > lim then
    raise exception 'only % exemption days a month', lim using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_exemption on tracker.habit_exemptions;
create trigger trg_guard_exemption before insert or update on tracker.habit_exemptions
  for each row execute function tracker.guard_exemption();

-- ---------------------------------------------------------------- RPCs

-- Enrol the caller. Idempotent. start_date: program's fixed date if set,
-- otherwise today (the member's own day zero).
create or replace function tracker.enroll(p_program text default 'vkm')
returns tracker.enrollments language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  fixed date;
  row_out tracker.enrollments;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select s.start_date into fixed from tracker.program_settings s where s.program_key = p_program;
  if not found then raise exception 'unknown program %', p_program using errcode = '22023'; end if;
  insert into tracker.enrollments (user_id, program_key, start_date)
  values (uid, p_program, coalesce(fixed, current_date))
  on conflict (user_id, program_key) do update set program_key = excluded.program_key
  returning * into row_out;
  perform tracker.on_event('tracker.enrolled', uid, jsonb_build_object('program', p_program, 'start_date', row_out.start_date));
  return row_out;
end $$;

-- Log water: appends an event and keeps the daily total in step.
create or replace function tracker.log_water(p_day int, p_glasses int)
returns tracker.daily_water language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  goal_v int;
  row_out tracker.daily_water;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_glasses = 0 or p_glasses < -20 or p_glasses > 20 then
    raise exception 'glasses out of range' using errcode = '22023';
  end if;
  if p_day < 1 or p_day > tracker.habit_days_for(uid) then
    raise exception 'day_no % is outside the program', p_day using errcode = '23514';
  end if;
  select coalesce(s.water_target, 8) into goal_v
    from tracker.program_settings s where s.program_key = tracker.my_program(uid);
  insert into tracker.water_events (user_id, day_no, glasses) values (uid, p_day, p_glasses);
  insert into tracker.daily_water (user_id, day_no, glasses, goal)
  values (uid, p_day, greatest(0, p_glasses), coalesce(goal_v, 8))
  on conflict (user_id, day_no) do update
    set glasses = greatest(0, tracker.daily_water.glasses + p_glasses),
        updated_at = now()
  returning * into row_out;
  return row_out;
end $$;

-- Submit (or resubmit) the weekly proof. The guard trigger forces pending.
create or replace function tracker.submit_weekly(p_week int, p_note text default null, p_task_done boolean default true)
returns tracker.weekly_progress language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  weeks_v int;
  row_out tracker.weekly_progress;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select s.weeks into weeks_v from tracker.program_settings s where s.program_key = tracker.my_program(uid);
  if weeks_v is null then raise exception 'not enrolled' using errcode = '42501'; end if;
  if p_week < 1 or p_week > weeks_v then raise exception 'week out of range' using errcode = '22023'; end if;
  insert into tracker.weekly_progress (user_id, week, task_done, proof_note, proof_status)
  values (uid, p_week, p_task_done, p_note, 'pending')
  on conflict (user_id, week) do update
    set task_done = excluded.task_done,
        proof_note = excluded.proof_note,
        proof_status = 'pending'
  returning * into row_out;
  perform tracker.on_event('tracker.weekly_submitted', uid, jsonb_build_object('week', p_week, 'id', row_out.id));
  return row_out;
end $$;

create or replace function tracker.submit_daily(p_day int, p_habit text default null, p_note text default null)
returns tracker.daily_submissions language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  row_out tracker.daily_submissions;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  insert into tracker.daily_submissions (user_id, day_no, habit_key, note)
  values (uid, p_day, p_habit, p_note)
  returning * into row_out;
  perform tracker.on_event('tracker.daily_submitted', uid, jsonb_build_object('day', p_day, 'habit', p_habit, 'id', row_out.id));
  return row_out;
end $$;

-- Staff review. Points are computed here, from settings and the week plan,
-- never trusted from the client. Approval of a non-scoring week awards 0.
create or replace function tracker.review_weekly(p_id uuid, p_status text, p_note text default null)
returns tracker.weekly_progress language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r tracker.weekly_progress;
  s tracker.program_settings;
  mode_v text;
  pts int := 0;
begin
  if uid is null or not tracker.is_staff(uid) then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if p_status not in ('approved','rejected') then
    raise exception 'status must be approved or rejected' using errcode = '22023';
  end if;
  select * into r from tracker.weekly_progress where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if r.proof_status <> 'pending' then
    raise exception 'only a pending submission can be reviewed' using errcode = '42501';
  end if;
  if r.user_id = uid then
    raise exception 'you cannot review your own submission' using errcode = '42501';
  end if;
  select * into s from tracker.program_settings where program_key = tracker.my_program(r.user_id);
  select w.mode into mode_v from tracker.program_weeks w where w.program_key = s.program_key and w.week = r.week;
  if p_status = 'approved' and r.week <= s.scoring_weeks and coalesce(mode_v, 'build') <> 'reflect' then
    pts := s.points_weekly;
  end if;
  perform set_config('tracker.reviewing', 'on', true);
  update tracker.weekly_progress
     set proof_status = p_status, points = pts, reviewer_id = uid, reviewed_at = now(),
         review_note = p_note, updated_at = now()
   where id = p_id
   returning * into r;
  perform set_config('tracker.reviewing', 'off', true);
  perform tracker.on_event(
    case when p_status = 'approved' then 'tracker.weekly_proof_approved' else 'tracker.weekly_proof_rejected' end,
    r.user_id,
    jsonb_build_object('week', r.week, 'points', pts, 'id', r.id, 'reviewer', uid));
  return r;
end $$;

create or replace function tracker.review_daily(p_id uuid, p_status text, p_note text default null)
returns tracker.daily_submissions language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r tracker.daily_submissions;
begin
  if uid is null or not tracker.is_staff(uid) then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('approved','rejected') then raise exception 'bad status' using errcode = '22023'; end if;
  select * into r from tracker.daily_submissions where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if r.proof_status <> 'pending' then raise exception 'not pending' using errcode = '42501'; end if;
  if r.user_id = uid then raise exception 'you cannot review your own submission' using errcode = '42501'; end if;
  perform set_config('tracker.reviewing', 'on', true);
  update tracker.daily_submissions
     set proof_status = p_status, reviewer_id = uid, reviewed_at = now(), review_note = p_note
   where id = p_id returning * into r;
  perform set_config('tracker.reviewing', 'off', true);
  perform tracker.on_event(
    case when p_status = 'approved' then 'tracker.daily_proof_approved' else 'tracker.daily_proof_rejected' end,
    r.user_id, jsonb_build_object('day', r.day_no, 'habit', r.habit_key, 'id', r.id, 'reviewer', uid));
  return r;
end $$;

create or replace function tracker.review_exemption(p_id uuid, p_status text, p_note text default null)
returns tracker.habit_exemptions language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  r tracker.habit_exemptions;
begin
  if uid is null or not tracker.is_staff(uid) then raise exception 'staff only' using errcode = '42501'; end if;
  if p_status not in ('approved','rejected') then raise exception 'bad status' using errcode = '22023'; end if;
  select * into r from tracker.habit_exemptions where id = p_id for update;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  if r.status <> 'pending' then raise exception 'not pending' using errcode = '42501'; end if;
  if r.user_id = uid then raise exception 'you cannot review your own request' using errcode = '42501'; end if;
  perform set_config('tracker.reviewing', 'on', true);
  update tracker.habit_exemptions
     set status = p_status, reviewer_id = uid, reviewed_at = now(), review_note = p_note
   where id = p_id returning * into r;
  perform set_config('tracker.reviewing', 'off', true);
  perform tracker.on_event('tracker.exemption_' || p_status, r.user_id,
    jsonb_build_object('from_day', r.from_day, 'to_day', r.to_day, 'id', r.id, 'reviewer', uid));
  return r;
end $$;

-- One round trip for the member's home card.
create or replace function tracker.my_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  en tracker.enrollments;
  s tracker.program_settings;
begin
  if uid is null then return null; end if;
  select * into en from tracker.enrollments where user_id = uid order by created_at desc limit 1;
  if not found then return jsonb_build_object('enrolled', false); end if;
  select * into s from tracker.program_settings where program_key = en.program_key;
  return jsonb_build_object(
    'enrolled', true,
    'program', en.program_key,
    'start_date', en.start_date,
    'settings', to_jsonb(s),
    'points', (select coalesce(sum(points), 0) from tracker.weekly_progress where user_id = uid),
    'weeks_approved', (select count(*) from tracker.weekly_progress where user_id = uid and proof_status = 'approved'),
    'weeks_pending', (select count(*) from tracker.weekly_progress where user_id = uid and proof_status = 'pending'),
    'habit_logs', (select count(*) from tracker.habit_logs where user_id = uid and done)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'tracker.enroll(text)', 'tracker.log_water(int,int)', 'tracker.submit_weekly(int,text,boolean)',
    'tracker.submit_daily(int,text,text)', 'tracker.review_weekly(uuid,text,text)',
    'tracker.review_daily(uuid,text,text)', 'tracker.review_exemption(uuid,text,text)', 'tracker.my_summary()']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------- realtime

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['habit_logs','daily_steps','daily_water','weekly_progress','daily_submissions','habit_exemptions']
    loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'tracker' and tablename = t) then
        execute format('alter publication supabase_realtime add table tracker.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------- seed

insert into tracker.program_settings (program_key, title)
values ('vkm', 'VKM 90-day program')
on conflict (program_key) do nothing;

commit;
