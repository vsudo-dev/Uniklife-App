-- ============================================================================
--  0127_retention_schedule.sql
--  Put the sweeper on a timer, and adopt the orphans.
--
--  Separate from 0126 on purpose: that migration installed machinery that
--  deleted nothing, so it could be applied and inspected with no consequence.
--  This is the one that makes it act. Splitting them means the dry run happened
--  against exactly the code that will run nightly, not an approximation of it.
--
--  Also schedules login_throttle_sweep(), which has existed in this database
--  since the login-throttle work and has never once run — nothing scheduled it.
--  A cleanup function without a schedule is indistinguishable from a broken
--  one, which is precisely the trap the registry in 0126 exists to avoid.
-- ============================================================================

/* 03:30 UTC — after ai-history-sweep at 03:15, so two sweeps never contend for
   locks on the same ai_* tables, and both land in the quiet hours for IST. */
select cron.unschedule('retention-sweep')
 where exists (select 1 from cron.job where jobname = 'retention-sweep');

select cron.schedule(
  'retention-sweep',
  '30 3 * * *',
  $$select ops.run_retention(p_dry_run => false);$$
);

/* Written, correct, and never scheduled. It expires throttle rows a day after
   the last failure, but only once any lock has lapsed — logic a plain age
   window could not express, which is why it stays a function rather than
   becoming a row in retention_policy. */
select cron.unschedule('login-throttle-sweep')
 where exists (select 1 from cron.job where jobname = 'login-throttle-sweep');

select cron.schedule(
  'login-throttle-sweep',
  '45 3 * * *',
  $$select public.login_throttle_sweep();$$
);

/* The sweeper's own audit trail is itself a log: 13 rows a night, ~4,700 a
   year. Six months is long enough to answer "when did this table start
   shrinking" and short enough that it never becomes the thing it polices. */
insert into ops.retention_policy
  (schema_name, table_name, time_column, retention_days, rationale)
values
  ('ops', 'retention_run', 'ran_at', 180,
   'The retention audit trail, retained. Six months of history at ~13 rows/night.')
on conflict (schema_name, table_name) do update set
  retention_days = excluded.retention_days,
  rationale      = excluded.rationale,
  updated_at     = now();

-- ============================================================================
--  NOTE ON purge_old_notifications()
--
--  Left in place and still unscheduled. It hard-codes a 15-day window, which
--  is a different answer from the 90 days registered in 0126, and scheduling
--  both would mean two policies fighting over one table with the shorter one
--  always winning. The registry is the single source of truth; this function
--  is superseded. It is not dropped here because dropping a function is not
--  reversible in a migration and nothing yet proves the application never
--  calls it directly. Verify that, then drop it in a later migration.
-- ============================================================================
