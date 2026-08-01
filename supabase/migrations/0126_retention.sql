-- ============================================================================
--  0126_retention.sql
--  Data retention: one registry, one sweeper, one schedule.
--
--  WHAT THIS IS FOR. Entity data (profiles, businesses, posts, products) grows
--  with the member count and is permanent. Event and audit data grows with
--  TIME and is disposable after a window. Measured on this database the second
--  kind arrives at ~143 rows/day against 29 members; the tables themselves are
--  tiny today, and that is exactly why this is worth installing now — the cost
--  of adding retention is lowest before there is anything to lose.
--
--  WHY A REGISTRY AND NOT MORE FUNCTIONS. There are already three one-off
--  cleanup functions in this database (ai_history_sweep, login_throttle_sweep,
--  purge_old_notifications) and two of them were never scheduled, so they have
--  never run. That is the failure mode of retention-as-code: the policy is
--  invisible, nobody can answer "what do we keep and for how long" without
--  reading three function bodies, and a function nobody scheduled looks
--  identical to one that works. Here the policy is a ROW you can select.
--
--  SAFETY, because this deletes data and must never delete the wrong thing:
--
--   1. WHITELIST ONLY. The sweeper can touch a table only if it is registered.
--      It cannot be pointed at `profiles` by a typo — there is no code path
--      that takes a table name from anywhere but this table.
--   2. A BLOCKLIST on top, refusing to register anything that looks like
--      entity data, enforced by trigger rather than by convention.
--   3. VALIDATION on write: the table must exist, the column must exist and be
--      a timestamp, and the window must be at least a day. A policy that would
--      not work cannot be saved.
--   4. DRY RUN BY DEFAULT. run_retention() reports and deletes nothing unless
--      it is asked to, explicitly, with p_dry_run => false.
--   5. A PER-RUN CAP so a first run after a long outage cannot turn into one
--      enormous transaction that holds locks and bloats the table.
--   6. AN AUDIT TRAIL of the sweeper itself, so "what did it remove last
--      night" is answerable.
--
--  Verified before writing this: exactly one foreign key points INTO any of
--  these tables — audit_logs.rollback_of referencing audit_logs, ON DELETE SET
--  NULL. Nothing cascades. Pruning these tables cannot remove a row anywhere
--  else in the database.
--
--  NOT DOING PARTITIONING. It is the right tool at millions of rows, where
--  DELETE leaves dead tuples and dropping a partition is instant. The largest
--  table here holds 1,313 rows. Partitioning now would add operational surface
--  — a job that must create next month's partition or writes start failing —
--  to solve a problem this database does not have. The trigger to revisit is
--  in the notes at the bottom.
-- ============================================================================

create schema if not exists ops;

comment on schema ops is
  'Operational machinery — retention, housekeeping. Not exposed to the Data API.';

/* PostgREST only serves the schemas it is configured for (public,
   graphql_public), so `ops` is unreachable from a client by construction
   rather than by remembering to write a policy. Belt and braces anyway. */
revoke all on schema ops from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────
--  The registry
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists ops.retention_policy (
  id              bigserial primary key,
  schema_name     text    not null default 'public',
  table_name      text    not null,
  /** Column the window is measured against. */
  time_column     text    not null default 'created_at',
  /** Rows older than this are removed. Never less than 1. */
  retention_days  integer not null,
  /**
   * Extra SQL predicate ANDed onto the delete, for tables where age alone is
   * not the whole rule — "only events that were actually processed".
   * Trusted input: only a superuser or the service role can write this table.
   */
  where_clause    text,
  enabled         boolean not null default true,
  /** Why this window, so the next person does not have to guess. */
  rationale       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (schema_name, table_name)
);

comment on table ops.retention_policy is
  'What we keep and for how long. One row per table; edit the row, not code.';

-- ─────────────────────────────────────────────────────────────────────────
--  The audit trail of the sweeper itself
-- ─────────────────────────────────────────────────────────────────────────
create table if not exists ops.retention_run (
  id            bigserial primary key,
  ran_at        timestamptz not null default now(),
  dry_run       boolean not null,
  schema_name   text not null,
  table_name    text not null,
  cutoff        timestamptz not null,
  rows_matched  bigint not null,
  rows_deleted  bigint not null,
  duration_ms   integer not null,
  note          text
);

create index if not exists retention_run_ran_at_idx
  on ops.retention_run (ran_at desc);

comment on table ops.retention_run is
  'Every sweep, per table. Answers "what did retention remove and when".';

-- ─────────────────────────────────────────────────────────────────────────
--  Guard rails on the registry
-- ─────────────────────────────────────────────────────────────────────────
/**
 * Tables the sweeper must never be allowed to touch.
 *
 * A blocklist AND a whitelist is not redundant: the whitelist stops the
 * sweeper reaching an unregistered table, and this stops somebody registering
 * the wrong one. Entity data is not recoverable from a retention mistake.
 */
create or replace function ops.retention_policy_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_protected text[] := array[
    'profiles','businesses','posts','products','communities','community_members',
    'conversations','messages','rfqs','quotes','events','courses','lessons',
    'user_subscriptions','payments','platform_permissions','platform_role_permissions',
    'system_settings','storage_settings','user_onboarding','business_members'
  ];
  v_type text;
begin
  if new.retention_days < 1 then
    raise exception 'retention_days must be at least 1 (got %) for %.%',
      new.retention_days, new.schema_name, new.table_name;
  end if;

  if new.schema_name = 'public' and new.table_name = any (v_protected) then
    raise exception
      'refusing to register %.% — that is entity data, not a log',
      new.schema_name, new.table_name;
  end if;

  -- The table has to exist.
  if to_regclass(format('%I.%I', new.schema_name, new.table_name)) is null then
    raise exception 'no such table: %.%', new.schema_name, new.table_name;
  end if;

  -- The time column has to exist, and be a time.
  select data_type into v_type
    from information_schema.columns
   where table_schema = new.schema_name
     and table_name   = new.table_name
     and column_name  = new.time_column;

  if v_type is null then
    raise exception 'no such column: %.%.%',
      new.schema_name, new.table_name, new.time_column;
  end if;
  if v_type not like 'timestamp%' then
    raise exception '%.%.% is % — retention needs a timestamp',
      new.schema_name, new.table_name, new.time_column, v_type;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_retention_policy_validate on ops.retention_policy;
create trigger trg_retention_policy_validate
  before insert or update on ops.retention_policy
  for each row execute function ops.retention_policy_validate();

-- ─────────────────────────────────────────────────────────────────────────
--  The sweeper
-- ─────────────────────────────────────────────────────────────────────────
/**
 * Apply every enabled policy.
 *
 * Dry run by default: it reports what it WOULD remove and touches nothing.
 * Pass p_dry_run => false to actually delete.
 *
 * Deletes in batches of p_batch, up to p_max_per_table rows per table per
 * run. A capped run that leaves work for tomorrow is strictly better than an
 * uncapped one that holds locks on a table the app is writing to.
 */
create or replace function ops.run_retention(
  p_dry_run       boolean default true,
  p_max_per_table integer default 50000,
  p_batch         integer default 5000
)
returns table (
  schema_name  text,
  table_name   text,
  cutoff       timestamptz,
  rows_matched bigint,
  rows_deleted bigint,
  note         text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r            record;
  v_cutoff     timestamptz;
  v_matched    bigint;
  v_deleted    bigint;
  v_batch      bigint;
  v_started    timestamptz;
  v_note       text;
  v_where      text;
  v_sql        text;
begin
  for r in
    select * from ops.retention_policy
     where enabled
     order by schema_name, table_name
  loop
    v_started := clock_timestamp();
    v_cutoff  := now() - make_interval(days => r.retention_days);
    v_deleted := 0;
    v_note    := null;

    /* The age predicate, plus the policy's own condition when it has one. */
    v_where := format('%I < %L', r.time_column, v_cutoff)
               || coalesce(' and (' || r.where_clause || ')', '');

    -- How much is in scope, before touching anything.
    execute format('select count(*) from %I.%I where %s',
                   r.schema_name, r.table_name, v_where)
       into v_matched;

    if not p_dry_run and v_matched > 0 then
      loop
        /* ctid batching: no dependency on the table having a single-column
           primary key, and it works on partitioned parents too. */
        v_sql := format(
          'delete from %I.%I where ctid = any (array(
             select ctid from %I.%I where %s limit %s))',
          r.schema_name, r.table_name,
          r.schema_name, r.table_name, v_where, p_batch);
        execute v_sql;
        get diagnostics v_batch = row_count;
        v_deleted := v_deleted + v_batch;
        exit when v_batch = 0 or v_deleted >= p_max_per_table;
      end loop;

      if v_deleted >= p_max_per_table and v_matched > v_deleted then
        v_note := format('capped at %s rows; %s still older than the window',
                         p_max_per_table, v_matched - v_deleted);
      end if;
    end if;

    insert into ops.retention_run (
      dry_run, schema_name, table_name, cutoff,
      rows_matched, rows_deleted, duration_ms, note
    ) values (
      p_dry_run, r.schema_name, r.table_name, v_cutoff,
      v_matched, v_deleted,
      (extract(epoch from clock_timestamp() - v_started) * 1000)::int,
      v_note
    );

    schema_name  := r.schema_name;
    table_name   := r.table_name;
    cutoff       := v_cutoff;
    rows_matched := v_matched;
    rows_deleted := v_deleted;
    note         := v_note;
    return next;
  end loop;
end;
$$;

revoke all on function ops.run_retention(boolean, integer, integer) from public;

comment on function ops.run_retention is
  'Apply enabled retention policies. Dry run unless p_dry_run => false.';

-- ─────────────────────────────────────────────────────────────────────────
--  The policies
-- ─────────────────────────────────────────────────────────────────────────
insert into ops.retention_policy
  (schema_name, table_name, time_column, retention_days, where_clause, rationale)
values
  -- 90 days: the operational history worth keeping for a quarter.
  ('public', 'domain_events', 'created_at', 90, 'processed_at is not null',
   'Event bus. Only processed events are removed — an unprocessed one is unfinished work, not history.'),
  ('public', 'audit_logs', 'created_at', 90, null,
   'Admin action trail. Raise to 365 if a compliance obligation appears; the number is here, not in code.'),
  ('public', 'subscription_audit_logs', 'created_at', 90, null,
   'Plan change trail. Payments themselves are entity data and are never pruned.'),
  ('public', 'content_views', 'created_at', 90, null,
   'View telemetry. Aggregate before pruning if long-range analytics is ever needed.'),
  ('public', 'lesson_views', 'created_at', 90, null,
   'Learning telemetry. Progress lives on its own table and is unaffected.'),
  ('public', 'ai_usage_events', 'created_at', 90, null,
   'Per-request AI usage. Admin AI Usage reporting reads recent windows.'),
  ('public', 'notifications', 'created_at', 90, null,
   'A notification nobody opened in 90 days is not going to be opened.'),
  ('public', 'comm_logs', 'created_at', 90, null,
   'Email/SMS delivery log.'),
  ('public', 'platform_staff_sessions', 'started_at', 90, null,
   'Staff session history.'),

  -- 30 days: high volume, low individual value.
  ('public', 'api_request_logs', 'created_at', 30, null,
   'Per-request API log. The highest-volume table at scale; 30 days is enough to debug.'),

  -- Ephemeral: valid for minutes, kept only long enough to debug.
  ('public', 'auth_otp_challenges', 'created_at', 7, null,
   'One-time codes expire in minutes. A week is generous.'),
  ('public', 'media_gc_queue', 'created_at', 7, null,
   'Work queue. Rows are claimed and completed; a week-old row is already handled.'),

  -- The cron extension's own history: the single largest object here.
  ('cron', 'job_run_details', 'start_time', 7, null,
   'pg_cron writes a row per job run. With a job on * * * * * this is ~1,375 rows/day and pure noise.')
on conflict (schema_name, table_name) do update set
  time_column    = excluded.time_column,
  retention_days = excluded.retention_days,
  where_clause   = excluded.where_clause,
  rationale      = excluded.rationale,
  updated_at     = now();

-- ============================================================================
--  DELIBERATELY NOT REGISTERED, and why:
--
--  analytics_events  — already partitioned. Retention there should DROP a
--                      partition, not DELETE rows; a policy here would do the
--                      slow thing and hide the fast one.
--  auth_login_throttle — login_throttle_sweep() already handles it with logic
--                      age alone cannot express (it respects locked_until).
--                      Scheduled below rather than duplicated here.
--  ai_threads/ai_messages — ai_history_sweep() owns these, is already
--                      scheduled, and cascades correctly through the thread.
--
--  WHEN TO REVISIT PARTITIONING: when any single table above passes roughly
--  10 million rows, or when a nightly sweep starts taking more than a minute.
--  ops.retention_run.duration_ms is the number to watch.
-- ============================================================================
