-- Tracker leaderboard: one aggregate every member may read.
--
-- Members cannot read each other's rows (0208: own rows or staff), so a board
-- computed on the client is impossible without opening every table. This RPC
-- is the only cross-member read in the module, and it exposes aggregates
-- only: user id, approved week points, approved week count, completed habit
-- logs. No notes, no proof text, no exemption reasons, no review notes.
--
-- Scoring is transparent and matches what the member already sees:
--   score = weekly points + done habit logs × points_habit
-- Weekly points are the reviewed `weekly_progress.points`; habit logs count
-- every done tick including today's.
--
-- ONE PROGRAM ONLY, AND NOT BY CHOICE
--
-- `mates` limits WHO is listed to the caller's own program. The scores are not
-- limited the same way, and cannot be: neither `weekly_progress` nor
-- `habit_logs` carries a program key — both are keyed on the member alone. So
-- a member who finished one program and joined a second would arrive on the
-- second board carrying the first one's entire score.
--
-- That is fine today because there is one program. It is recorded here because
-- adding a second is therefore a SCHEMA change — those two tables need a
-- program or enrollment key first — and not, as it looks from the outside,
-- just another row in `program_settings`.
--
-- To undo: `drop function tracker.leaderboard();`

begin;

create or replace function tracker.leaderboard()
returns table (
  user_id        uuid,
  points         int,
  weeks_approved int,
  habit_done     int,
  score          int
)
language sql stable security definer set search_path = '' as $$
  with me as (
    select e.program_key
      from tracker.enrollments e
     where e.user_id = auth.uid()
     order by e.created_at desc
     limit 1
  ),
  mates as (
    select e.user_id
      from tracker.enrollments e
      join me on me.program_key = e.program_key
  ),
  habit_pts as (
    select coalesce(
      (select s.points_habit
         from tracker.program_settings s
         join me on me.program_key = s.program_key), 10) as pts
  )
  select m.user_id,
         coalesce((select sum(w.points) from tracker.weekly_progress w where w.user_id = m.user_id), 0)::int as points,
         coalesce((select count(*) from tracker.weekly_progress w where w.user_id = m.user_id and w.proof_status = 'approved'), 0)::int as weeks_approved,
         coalesce((select count(*) from tracker.habit_logs h where h.user_id = m.user_id and h.done), 0)::int as habit_done,
         (coalesce((select sum(w.points) from tracker.weekly_progress w where w.user_id = m.user_id), 0)
           + coalesce((select count(*) from tracker.habit_logs h where h.user_id = m.user_id and h.done), 0)
             * (select pts from habit_pts))::int as score
    from mates m
   order by score desc, weeks_approved desc, user_id
   limit 100
$$;

revoke all on function tracker.leaderboard() from public, anon;
grant execute on function tracker.leaderboard() to authenticated;

commit;
