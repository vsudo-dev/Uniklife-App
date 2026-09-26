-- ============================================================================
--  0116_ai_history_retention.sql
--  Unik AI keeps 30 days of conversation, then forgets it.
--
--  Chat history is the most personal data the product holds: it is where people
--  paste their margins, their buyer names and their problems. Keeping it
--  forever because deleting is work is not a decision anyone made — so the
--  retention is written down, enforced by the database, and runs whether or not
--  anyone remembers it exists.
--
--  Deletion is real: rows are removed, not flagged. A thread that ages out
--  leaves nothing behind, and its messages go with it via the cascade below.
--
--  The sweep is also what keeps the history list cheap to read. The client only
--  ever asks for the last 30 days, and the table only ever holds the last 30
--  days, so the two agree instead of the query quietly paging over years.
-- ============================================================================

/* The history list reads "my threads, newest first" and a thread reads "its
   messages, oldest first". Neither had an index; both do now. */
create index if not exists ai_threads_user_recent_idx
  on public.ai_threads (user_id, created_at desc);

create index if not exists ai_messages_thread_time_idx
  on public.ai_messages (thread_id, created_at);

/* Deleting a thread has to take its messages. Without the cascade the sweep
   below would strand every message row it ever cleaned up. */
do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'ai_messages_thread_id_fkey'
       and confdeltype = 'c'
  ) then
    alter table public.ai_messages
      drop constraint if exists ai_messages_thread_id_fkey;
    alter table public.ai_messages
      add constraint ai_messages_thread_id_fkey
      foreign key (thread_id) references public.ai_threads(id) on delete cascade;
  end if;
end $$;

/**
 * Delete Unik AI history older than p_days. Returns how many threads went.
 *
 * A thread's age is its newest message, not its creation date: a conversation
 * someone came back to last week is a week old, however long ago it started.
 * Threads with no messages at all fall back to their own created_at, which
 * clears the empty rows a cancelled first turn can leave behind.
 */
create or replace function public.ai_history_sweep(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days    integer := greatest(1, coalesce(p_days, 30));
  v_deleted integer;
begin
  with stale as (
    select t.id
      from public.ai_threads t
      left join lateral (
        select max(m.created_at) as last_at
          from public.ai_messages m
         where m.thread_id = t.id
      ) m on true
     where coalesce(m.last_at, t.created_at) < now() - make_interval(days => v_days)
  )
  delete from public.ai_threads t
   using stale
   where t.id = stale.id;

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.ai_history_sweep(integer) is
  'Deletes Unik AI threads (and their messages) whose last activity is older than p_days. Default 30.';

revoke all on function public.ai_history_sweep(integer) from public, anon, authenticated;

/* Nightly at 03:15 UTC — quiet hours for an Indian audience, and far from the
   every-minute integrations job. Unscheduled first so re-running this
   migration cannot stack duplicate jobs. */
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('ai-history-sweep')
      where exists (select 1 from cron.job where jobname = 'ai-history-sweep');
    perform cron.schedule(
      'ai-history-sweep',
      '15 3 * * *',
      $cron$select public.ai_history_sweep(30);$cron$
    );
  end if;
end $$;
