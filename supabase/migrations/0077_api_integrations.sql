-- 0077_api_integrations.sql
-- API & Integrations backbone: API keys (hashed), webhooks (signed delivery),
-- connectors (n8n / email-marketing / generic), request logs, and the domain
-- event triggers that feed the outbox (domain_events) for all of the above.
--
-- All tables are service-role only (RLS on, no client policies, no grants) —
-- every read/write goes through the `integrations` / `api-gateway` /
-- `integrations-dispatch` edge functions, which gate on platform-staff perms
-- or a hashed API key. Secrets never reach the browser.

/* ------------------------------------------------------------------ api_keys */
create table if not exists public.api_keys (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  env           text not null default 'live' check (env in ('live','test')),
  key_prefix    text not null,                 -- public identifier, e.g. ub_live_a1b2
  key_hash      text not null unique,          -- sha256 hex of the full key
  last4         text not null default '',
  scopes        text[] not null default '{}',  -- e.g. businesses:read, posts:write
  created_by    uuid references public.profiles(id) on delete set null,
  last_used_at  timestamptz,
  request_count bigint not null default 0,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists api_keys_hash_idx on public.api_keys (key_hash) where revoked_at is null;
alter table public.api_keys enable row level security;

/* ---------------------------------------------------------- webhook_endpoints */
create table if not exists public.webhook_endpoints (
  id               uuid primary key default gen_random_uuid(),
  url              text not null,
  description      text not null default '',
  secret           text not null,              -- HMAC signing secret (whsec_...)
  events           text[] not null default '{}', -- topics, or {'*'} for all
  active           boolean not null default true,
  created_by       uuid references public.profiles(id) on delete set null,
  last_delivery_at timestamptz,
  failure_count    int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.webhook_endpoints enable row level security;

/* --------------------------------------------------------- webhook_deliveries */
create table if not exists public.webhook_deliveries (
  id              uuid primary key default gen_random_uuid(),
  endpoint_id     uuid references public.webhook_endpoints(id) on delete cascade,
  event_id        uuid,                         -- domain_events.id (null for tests)
  topic           text not null,
  payload         jsonb,
  status          text not null default 'pending' check (status in ('pending','success','failed')),
  attempts        int not null default 0,
  response_status int,
  response_ms     int,
  error           text,
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  delivered_at    timestamptz
);
-- At-least-once safety: one delivery per (endpoint, event) even if the drain overlaps.
create unique index if not exists webhook_deliveries_uniq
  on public.webhook_deliveries (endpoint_id, event_id) where event_id is not null;
create index if not exists webhook_deliveries_due_idx
  on public.webhook_deliveries (next_attempt_at) where status in ('pending','failed');
create index if not exists webhook_deliveries_endpoint_idx
  on public.webhook_deliveries (endpoint_id, created_at desc);
alter table public.webhook_deliveries enable row level security;

/* ------------------------------------------------------------------ connectors */
create table if not exists public.connectors (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,                    -- n8n | zapier | make | email_marketing | slack | webhook
  vendor      text not null default '',         -- email_marketing: brevo | mailchimp | sendgrid
  name        text not null,
  enabled     boolean not null default true,
  events      text[] not null default '{}',
  config      jsonb not null default '{}'::jsonb,-- list_id, data_center, base_url, …
  api_key     text,
  api_secret  text,
  webhook_url text,
  secret      text,
  last_run_at timestamptz,
  last_ok     boolean,
  last_error  text,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.connectors enable row level security;

/* ------------------------------------------------------------- api_request_logs */
create table if not exists public.api_request_logs (
  id         uuid primary key default gen_random_uuid(),
  api_key_id uuid references public.api_keys(id) on delete set null,
  method     text,
  path       text,
  status     int,
  latency_ms int,
  ip         text,
  created_at timestamptz not null default now()
);
create index if not exists api_request_logs_key_idx on public.api_request_logs (api_key_id, created_at desc);
create index if not exists api_request_logs_time_idx on public.api_request_logs (created_at desc);
alter table public.api_request_logs enable row level security;

/* --------------------------- touch updated_at (reuse comm_touch pattern) ------ */
create or replace function public.touch_integrations_updated_at() returns trigger
  language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists trg_webhook_endpoints_touch on public.webhook_endpoints;
create trigger trg_webhook_endpoints_touch before update on public.webhook_endpoints
  for each row execute function public.touch_integrations_updated_at();

drop trigger if exists trg_connectors_touch on public.connectors;
create trigger trg_connectors_touch before update on public.connectors
  for each row execute function public.touch_integrations_updated_at();

/* ------------------- domain_events: fill in the missing standard topics -------
   Existing (0003): post.created, rfq.created, quote.created.
   emit_event() uses new.id, so it works for id-tables (profiles/businesses/
   quotes). user_subscriptions has no id → dedicated emitter on user_id.        */

drop trigger if exists trg_user_created on public.profiles;
create trigger trg_user_created after insert on public.profiles
  for each row execute function public.emit_event('user.created');

drop trigger if exists trg_business_verified on public.businesses;
create trigger trg_business_verified after update on public.businesses
  for each row when (new.verified is true and (old.verified is distinct from new.verified))
  execute function public.emit_event('business.verified');

drop trigger if exists trg_quote_accepted on public.quotes;
create trigger trg_quote_accepted after update on public.quotes
  for each row when (new.accepted_at is not null and old.accepted_at is null)
  execute function public.emit_event('quote.accepted');

create or replace function public.emit_subscription_event() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into public.domain_events (topic, aggregate_type, aggregate_id, actor_id, payload)
  values ('subscription.updated', 'user_subscriptions', new.user_id::text, new.user_id, to_jsonb(new));
  return new;
end $$;

drop trigger if exists trg_subscription_updated on public.user_subscriptions;
create trigger trg_subscription_updated after insert or update on public.user_subscriptions
  for each row execute function public.emit_subscription_event();
