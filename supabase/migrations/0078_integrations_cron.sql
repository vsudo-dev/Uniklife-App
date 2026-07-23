-- 0078_integrations_cron.sql
-- Schedule the integrations dispatcher to drain the domain_events outbox and
-- deliver webhooks/connectors every minute.
--
-- Auth: the cron job sends the shared token stored in Vault under
-- `integrations_cron_secret` (created out-of-band; matches the edge function's
-- INTEGRATIONS_CRON_SECRET env). pg_net makes the HTTP call; pg_cron schedules.
-- Both extensions are enabled separately (create extension ... pg_cron/pg_net).

do $$
begin
  perform cron.unschedule('integrations-dispatch');
exception when others then null;  -- not scheduled yet
end $$;

select cron.schedule(
  'integrations-dispatch',
  '* * * * *',
  $job$
  select net.http_post(
    url     := 'https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/integrations-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-integrations-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'integrations_cron_secret')
    ),
    body    := jsonb_build_object('mode', 'drain')
  );
  $job$
);
