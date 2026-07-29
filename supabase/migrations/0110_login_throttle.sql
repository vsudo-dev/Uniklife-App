-- Cooling-off period after repeated wrong passwords.
--
-- Five wrong passwords for the same email locks sign-in for a few minutes. The
-- counter lives in Postgres, not in the browser, because a lockout kept in
-- localStorage is bypassed by clearing site data or opening a private window —
-- it stops an honest user who mistyped and nobody else.
--
-- Escalating locks: 5 min, then 10, then 20, capped at 30. A single fat-fingered
-- session costs five minutes; someone grinding a password list gets progressively
-- less throughput. Counters reset on any successful sign-in, and a failure run
-- older than the attempt window is forgotten.
--
-- SCOPE, honestly: this is enforced at the application layer. Both functions are
-- called by our own sign-in paths, and a client that talked to GoTrue's
-- /auth/v1/token directly would not pass through them — Supabase's built-in auth
-- rate limits are the backstop for that case. What this does buy: the lockout
-- survives cache clears and follows the account across devices and browsers.
--
-- The table is keyed on email alone, so an attacker who knows an address can hold
-- it locked by failing on purpose. That is the standard trade for account
-- lockout; short, self-healing locks are what keep the cost bounded. Keying on
-- (email, IP) needs the real client IP, which PostgREST cannot see — it would
-- have to come from an edge function.

create table if not exists public.auth_login_throttle (
  identifier      text primary key,
  failed_count    integer     not null default 0,
  lockout_count   integer     not null default 0,
  first_failed_at timestamptz,
  last_failed_at  timestamptz,
  locked_until    timestamptz,
  updated_at      timestamptz not null default now()
);

comment on table public.auth_login_throttle is
  'Failed password attempts per email. Written only by login_throttle_* (security definer).';

-- RLS with no policies: the table is unreachable from PostgREST for every role.
-- Only the security-definer functions below may read or write it.
alter table public.auth_login_throttle enable row level security;

revoke all on public.auth_login_throttle from anon, authenticated;

-- Lets the sweeper find stale rows without scanning the whole table.
create index if not exists auth_login_throttle_updated_idx
  on public.auth_login_throttle (updated_at);

/* Tunables, kept in one place so the two functions cannot drift. */
create or replace function public.login_throttle_max_attempts()
returns integer language sql immutable as $$ select 5 $$;

create or replace function public.login_throttle_window()
returns interval language sql immutable as $$ select interval '15 minutes' $$;

/**
 * How a lockout grows with repeated lockouts: 5 → 10 → 20 → 30 (cap).
 */
create or replace function public.login_throttle_duration(p_lockouts integer)
returns interval
language sql
immutable
as $$
  -- The exponent is clamped before it is raised: an account with a long lockout
  -- history would otherwise overflow int4 here long before the cap applied.
  select least(
    interval '30 minutes',
    interval '5 minutes' * power(2, least(greatest(coalesce(p_lockouts, 0), 0), 8))::integer
  );
$$;

/**
 * Read-only: may this email attempt a password sign-in right now?
 *
 * Answers identically for addresses that have never been seen, so it cannot be
 * used to test whether an account exists.
 */
create or replace function public.login_throttle_status(p_identifier text)
returns table (locked boolean, retry_after integer, attempts_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id  text := lower(btrim(coalesce(p_identifier, '')));
  r     public.auth_login_throttle%rowtype;
  v_max integer := public.login_throttle_max_attempts();
begin
  if v_id = '' then
    return query select false, 0, v_max;
    return;
  end if;

  select * into r from public.auth_login_throttle where identifier = v_id;

  if not found then
    return query select false, 0, v_max;
    return;
  end if;

  if r.locked_until is not null and r.locked_until > now() then
    return query
      select true,
             ceil(extract(epoch from (r.locked_until - now())))::integer,
             0;
    return;
  end if;

  -- A failure run older than the window is not held against the account.
  if r.last_failed_at is null or r.last_failed_at < now() - public.login_throttle_window() then
    return query select false, 0, v_max;
    return;
  end if;

  return query select false, 0, greatest(v_max - r.failed_count, 0);
end;
$$;

/**
 * Record the outcome of a password attempt and return the resulting state.
 *
 * Success wipes the row. The fifth consecutive failure inside the window starts
 * a lockout and resets the attempt counter, so the next lockout escalates.
 */
create or replace function public.login_throttle_record(
  p_identifier text,
  p_success    boolean
)
returns table (locked boolean, retry_after integer, attempts_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id     text := lower(btrim(coalesce(p_identifier, '')));
  r        public.auth_login_throttle%rowtype;
  v_max    integer  := public.login_throttle_max_attempts();
  v_locked timestamptz;
begin
  if v_id = '' then
    return query select false, 0, v_max;
    return;
  end if;

  if p_success then
    delete from public.auth_login_throttle where identifier = v_id;
    return query select false, 0, v_max;
    return;
  end if;

  -- Attempts made while a lock is already running are refused without being
  -- counted. Counting them would inflate failed_count during the wait, so the
  -- first attempt after the lock expired would trip the next one instantly.
  select * into r from public.auth_login_throttle where identifier = v_id;
  if found and r.locked_until is not null and r.locked_until > now() then
    return query
      select true,
             ceil(extract(epoch from (r.locked_until - now())))::integer,
             0;
    return;
  end if;

  insert into public.auth_login_throttle as t (
    identifier, failed_count, first_failed_at, last_failed_at, updated_at
  )
  values (v_id, 1, now(), now(), now())
  on conflict (identifier) do update
    set failed_count =
          case
            -- A failure run that has aged out starts over rather than stacking
            -- onto stale failures from hours ago.
            when t.last_failed_at < now() - public.login_throttle_window() then 1
            else t.failed_count + 1
          end,
        first_failed_at =
          case
            when t.last_failed_at < now() - public.login_throttle_window() then now()
            else coalesce(t.first_failed_at, now())
          end,
        last_failed_at = now(),
        updated_at     = now()
  returning * into r;

  if r.failed_count >= v_max then
    v_locked := now() + public.login_throttle_duration(r.lockout_count);
    update public.auth_login_throttle
       set locked_until   = v_locked,
           lockout_count  = lockout_count + 1,
           failed_count   = 0,
           first_failed_at = null,
           updated_at     = now()
     where identifier = v_id;

    return query
      select true,
             ceil(extract(epoch from (v_locked - now())))::integer,
             0;
    return;
  end if;

  return query select false, 0, greatest(v_max - r.failed_count, 0);
end;
$$;

/**
 * Drop rows that are past their lock and outside the attempt window. Safe to run
 * from a scheduled job; nothing depends on the history being kept.
 */
create or replace function public.login_throttle_sweep()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.auth_login_throttle
   where updated_at < now() - interval '1 day'
     and (locked_until is null or locked_until < now());
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.login_throttle_status(text)          from public;
revoke all on function public.login_throttle_record(text, boolean) from public;
revoke all on function public.login_throttle_sweep()               from public;

-- Sign-in happens before there is a session, so anon must be able to call these.
grant execute on function public.login_throttle_status(text)          to anon, authenticated;
grant execute on function public.login_throttle_record(text, boolean) to anon, authenticated;
