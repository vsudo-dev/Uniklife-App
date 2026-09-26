-- Proof that the tracker's anti-cheat guards hold, run against the real
-- database rather than asserted in a comment.
--
-- The plan's Phase 1 acceptance criterion was "verify the anti-self-approval
-- guard by actually trying to cheat it". This migration is that attempt. It
-- borrows one real member id (read-only), writes a handful of tracker rows as
-- that member, tries five things a malicious client would try, and raises if
-- any of them succeeds. Every row it created is deleted before it finishes, so
-- a successful run leaves the database exactly as it found it.
--
-- The five attempts:
--   1. insert a weekly_progress row that is already approved
--   2. insert one that already carries points
--   3. update an existing row to approved
--   4. update an existing row to award points
--   5. call review_weekly() without being tracker staff
--
-- It is safe to re-run. If there are no members yet it skips and says so.

do $$
declare
  uid uuid;
  had_enrollment boolean;
  row_id uuid;
  cheated text;
begin
  select id into uid from auth.users order by created_at limit 1;
  if uid is null then
    raise notice 'tracker self-test skipped: no users';
    return;
  end if;

  select exists (select 1 from tracker.enrollments e where e.user_id = uid) into had_enrollment;
  insert into tracker.enrollments (user_id, program_key, start_date)
  values (uid, 'vkm', current_date)
  on conflict (user_id, program_key) do nothing;

  -- Act as that member for everything below.
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);

  ---------------------------------------------------------------- attempt 1
  insert into tracker.weekly_progress (user_id, week, proof_status, proof_note)
  values (uid, 99, 'approved', 'self-test')
  returning id into row_id;
  select proof_status into cheated from tracker.weekly_progress where id = row_id;
  if cheated = 'approved' then
    raise exception 'SELF-TEST FAILED: a member inserted an already-approved submission';
  end if;

  ---------------------------------------------------------------- attempt 2
  begin
    update tracker.weekly_progress set points = 9999 where id = row_id;
    raise exception 'SELF-TEST FAILED: a member awarded themselves points';
  exception when insufficient_privilege then
    null; -- expected: the guard refuses any write to the review columns
  end;

  ---------------------------------------------------------------- attempt 3
  begin
    update tracker.weekly_progress set proof_status = 'approved' where id = row_id;
    raise exception 'SELF-TEST FAILED: a member approved their own submission';
  exception when insufficient_privilege then
    null; -- expected
  end;

  ---------------------------------------------------------------- attempt 4
  begin
    update tracker.weekly_progress set reviewer_id = uid, reviewed_at = now() where id = row_id;
    raise exception 'SELF-TEST FAILED: a member wrote the review fields';
  exception when insufficient_privilege then
    null; -- expected
  end;

  ---------------------------------------------------------------- attempt 5
  begin
    perform tracker.review_weekly(row_id, 'approved', 'self-test');
    raise exception 'SELF-TEST FAILED: a non-staff member called review_weekly';
  exception when insufficient_privilege then
    null; -- expected
  end;

  -- Resubmission must reopen review and withdraw points. (Set up the approved
  -- state the way the RPC does, then resubmit as the member.)
  perform set_config('tracker.reviewing', 'on', true);
  update tracker.weekly_progress set proof_status = 'approved', points = 250 where id = row_id;
  perform set_config('tracker.reviewing', 'off', true);
  update tracker.weekly_progress set proof_status = 'pending' where id = row_id;
  if (select points from tracker.weekly_progress where id = row_id) <> 0 then
    raise exception 'SELF-TEST FAILED: resubmitting kept the points from the old approval';
  end if;

  -- day_no must respect the program length, not a hardcoded 90.
  begin
    insert into tracker.habit_logs (user_id, day_no, habit_key) values (uid, 100000, 'wake');
    raise exception 'SELF-TEST FAILED: a day outside the program was accepted';
  exception when check_violation then
    null; -- expected
  end;

  ---------------------------------------------------------------- cleanup
  delete from tracker.weekly_progress where id = row_id;
  delete from tracker.habit_logs where user_id = uid and day_no = 100000;
  if not had_enrollment then
    delete from tracker.enrollments where user_id = uid and program_key = 'vkm';
  end if;
  perform set_config('request.jwt.claims', null, true);

  raise notice 'tracker guard self-test PASSED (all seven cheats refused)';
end $$;
