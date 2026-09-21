-- ============================================================================
--  0226 — the outbound half: a queue, and the jobs that drive both directions
--
--  0224 gave member-level changes a domain event (`user.level_changed`) so
--  that something *could* push them. This is the something.
--
--  WHY A QUEUE AND NOT JUST "POST IT FROM THE TRIGGER"
--
--  A trigger that calls out over HTTP holds a database transaction open for
--  the length of a network round trip to somebody else's server. One slow
--  partner then becomes slow writes on `profiles`, which is the whole
--  platform. So the trigger writes a row and returns, and delivery happens
--  out of band — the same shape `webhook_deliveries` already uses for the
--  public webhook fan-out.
--
--  WHY NOT REUSE `webhook_deliveries` DIRECTLY
--
--  Because that path sends *our* envelope shape. The point of this feature is
--  that the partner receives *their* field names, which means every outbound
--  record goes through the mapper first. Different payload, different
--  retry semantics, different failure handling — a separate queue is honest
--  about that rather than overloading one table with two meanings.
--
--  THE ECHO RULE LIVES HERE TOO
--
--  `user.level_changed` fires for every change including the ones a sync
--  connection made itself. That is deliberate — the history row must exist
--  either way, and a change from partner A still needs to reach partner B.
--  But it must not go back to whoever caused it, so the enqueue step skips
--  any event whose payload origin is `sync:<that connection's key>`. Together
--  with `sync_outbound_correlations` on the inbound side, that is the loop
--  closed from both ends.
-- ============================================================================

begin;

-- Where on the partner's API an outbound member change is POSTed. Their route,
-- not ours, so it is configuration rather than a constant in the function.
alter table public.sync_connections
  add column if not exists push_path text not null default '/users/sync';

create table if not exists public.sync_outbound_queue (
  id               uuid primary key default gen_random_uuid(),
  connection_id    uuid not null references public.sync_connections(id) on delete cascade,
  user_id          uuid not null references public.profiles(id) on delete cascade,
  domain_event_id  uuid,
  topic            text not null,
  payload          jsonb not null default '{}'::jsonb,
  status           text not null default 'pending'
                     check (status in ('pending','sent','failed','dead')),
  attempts         integer not null default 0,
  next_attempt_at  timestamptz not null default now(),
  response_status  integer,
  error            text,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  -- One delivery per event per connection, however many times the drain runs.
  unique (connection_id, domain_event_id)
);

create index if not exists sync_outbound_due_idx
  on public.sync_outbound_queue (next_attempt_at)
  where status in ('pending','failed');

alter table public.sync_outbound_queue enable row level security;

create policy p_sync_outbound_read on public.sync_outbound_queue for select
  using ((select public.has_platform_permission('integrations.read')));

comment on table public.sync_outbound_queue is
  'Outbound member changes awaiting delivery to a partner. Written by the drain in the user-sync function, not by a trigger: a trigger that made an HTTP call would hold a transaction open on profiles for the length of somebody else''s network round trip. Status ''dead'' is terminal — it is NOT re-selected by the due index, unlike webhook_deliveries, whose give-up path leaves rows to be retried forever. See migration 0226.';

-- ---------------------------------------------------------------------------
--  Scheduled work. Mirrors 0078's pattern: cron pokes the edge function with
--  a shared secret, the function does the work.
--
--  Two jobs, deliberately at different cadences. Inbound is latency the
--  member notices (their level changed and the app still shows the old one),
--  so it runs every minute. The pull is a safety net for anything a webhook
--  dropped, and hitting a partner's API every minute to discover nothing has
--  changed is rude, so it runs every fifteen.
-- ---------------------------------------------------------------------------

-- The URL is written out in full and the secret is read at RUN time, exactly
-- as 0078 does it: baking the secret into the job body would put it in
-- cron.job for anyone who can read that table.
do $$
begin
  perform cron.unschedule('user-sync-inbound');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('user-sync-outbound');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('user-sync-pull');
exception when others then null;
end $$;

-- Inbound is latency a member notices — their level changed and the app still
-- shows the old one — so it runs every minute.
select cron.schedule(
  'user-sync-inbound',
  '* * * * *',
  $job$
  select net.http_post(
    url     := 'https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/user-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-integrations-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'integrations_cron_secret')
    ),
    body    := jsonb_build_object('action', 'process_inbound')
  );
  $job$
);

select cron.schedule(
  'user-sync-outbound',
  '* * * * *',
  $job$
  select net.http_post(
    url     := 'https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/user-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-integrations-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'integrations_cron_secret')
    ),
    body    := jsonb_build_object('action', 'push_all')
  );
  $job$
);

-- The pull is a safety net for anything a webhook dropped. Asking a partner's
-- API every minute whether nothing has changed is rude; fifteen is plenty.
select cron.schedule(
  'user-sync-pull',
  '*/15 * * * *',
  $job$
  select net.http_post(
    url     := 'https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/user-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-integrations-cron', (select decrypted_secret from vault.decrypted_secrets where name = 'integrations_cron_secret')
    ),
    body    := jsonb_build_object('action', 'pull_all')
  );
  $job$
);

commit;
