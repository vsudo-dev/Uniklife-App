-- ============================================================================
--  0063_notifications_ttl.sql
--  Notifications auto-expire after 15 days.
--  - purge_old_notifications() deletes rows older than 15 days
--  - Daily schedule via pg_cron when the extension is available
--  - Clients also purge on load (user-scoped DELETE under RLS)
-- ============================================================================

create or replace function public.purge_old_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.notifications
  where created_at < (now() - interval '15 days');
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

comment on function public.purge_old_notifications() is
  'Deletes in-app notifications older than 15 days. Safe to call often.';

revoke all on function public.purge_old_notifications() from public;
-- Cron / service role only — clients purge their own rows under RLS.
grant execute on function public.purge_old_notifications() to service_role;

-- Partial index keeps the 15-day window scans / purges cheap.
create index if not exists notifications_created_at_idx
  on public.notifications (created_at);

-- Schedule nightly cleanup when pg_cron is installed (Supabase Pro+ often has it).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- Unschedule prior job if re-running migration
    begin
      perform cron.unschedule('purge-old-notifications');
    exception
      when others then null;
    end;
    perform cron.schedule(
      'purge-old-notifications',
      '15 3 * * *', -- 03:15 UTC daily
      $cron$ select public.purge_old_notifications(); $cron$
    );
  end if;
exception
  when others then
    -- Extension missing or insufficient privileges — client-side purge still works.
    null;
end $$;
