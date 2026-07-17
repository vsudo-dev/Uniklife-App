-- ============================================================================
--  0021_communications.sql — mail / WhatsApp / SMS providers, templates, logs
--  Admin → Communications (AiSensy, MSG91, Resend, SES, MailerSend, …)
-- ============================================================================

-- Providers (email, whatsapp, sms)
create table if not exists comm_providers (
  id              uuid primary key default gen_random_uuid(),
  channel         text not null check (channel in ('email', 'whatsapp', 'sms')),
  vendor          text not null,  -- resend | amazon_ses | mailersend | sendgrid | postmark | aisensy | msg91 | twilio | textlocal | gupshup | interakt | custom
  name            text not null,
  enabled         boolean not null default false,
  is_default      boolean not null default false,
  api_key         text,
  api_secret      text,
  account_id      text,           -- e.g. SES region, WABA id, sender id
  from_identity   text,           -- from email / WhatsApp number / SMS sender
  webhook_url     text,
  webhook_secret  text,
  base_url        text,
  config          jsonb not null default '{}'::jsonb,
  last_test_at    timestamptz,
  last_test_ok    boolean,
  last_test_error text,
  notes           text not null default '',
  sort_order      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- At most one default per channel
create unique index if not exists comm_providers_one_default_per_channel
  on comm_providers (channel)
  where is_default;

create index if not exists comm_providers_channel_idx
  on comm_providers (channel, enabled, sort_order);

-- Message templates (email / whatsapp / sms)
create table if not exists comm_templates (
  id              uuid primary key default gen_random_uuid(),
  channel         text not null check (channel in ('email', 'whatsapp', 'sms')),
  key             text not null unique,
  name            text not null,
  category        text not null default 'general',
  subject         text,                    -- email subject
  preview_text    text,
  body_html       text not null default '',
  body_text       text not null default '',
  variables       jsonb not null default '[]'::jsonb,  -- ["name","otp",…]
  rich_card       jsonb not null default '{}'::jsonb,  -- WhatsApp interactive / buttons
  locale          text not null default 'en',
  status          text not null default 'draft'
                  check (status in ('draft', 'active', 'archived')),
  provider_tpl_id text,                    -- external template id (AiSensy/MSG91)
  ai_generated    boolean not null default false,
  meta            jsonb not null default '{}'::jsonb,
  created_by      uuid references profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists comm_templates_channel_idx
  on comm_templates (channel, status, updated_at desc);

-- Delivery / connection logs
create table if not exists comm_logs (
  id              uuid primary key default gen_random_uuid(),
  channel         text not null check (channel in ('email', 'whatsapp', 'sms', 'system')),
  provider_id     uuid references comm_providers(id) on delete set null,
  template_id     uuid references comm_templates(id) on delete set null,
  vendor          text,
  direction       text not null default 'outbound'
                  check (direction in ('outbound', 'inbound', 'test', 'system')),
  status          text not null default 'queued'
                  check (status in ('queued', 'sent', 'delivered', 'failed', 'bounced', 'opened', 'clicked', 'test_ok', 'test_fail')),
  to_identity     text,
  from_identity   text,
  subject         text,
  body_preview    text,
  error           text,
  latency_ms      int,
  external_id     text,
  meta            jsonb not null default '{}'::jsonb,
  created_by      uuid references profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);

create index if not exists comm_logs_created_idx on comm_logs (created_at desc);
create index if not exists comm_logs_channel_idx on comm_logs (channel, status, created_at desc);
create index if not exists comm_logs_provider_idx on comm_logs (provider_id, created_at desc);

alter table comm_providers enable row level security;
alter table comm_templates enable row level security;
alter table comm_logs enable row level security;

-- Admin UI is email-gated; authenticated operators manage comms
drop policy if exists p_comm_providers_all on comm_providers;
create policy p_comm_providers_all on comm_providers
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

drop policy if exists p_comm_templates_all on comm_templates;
create policy p_comm_templates_all on comm_templates
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

drop policy if exists p_comm_logs_all on comm_logs;
create policy p_comm_logs_all on comm_logs
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

grant select, insert, update, delete on comm_providers to authenticated;
grant select, insert, update, delete on comm_templates to authenticated;
grant select, insert, update, delete on comm_logs to authenticated;

-- Touch updated_at
create or replace function public.comm_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_comm_providers_touch on comm_providers;
create trigger trg_comm_providers_touch
  before update on comm_providers
  for each row execute function public.comm_touch_updated_at();

drop trigger if exists trg_comm_templates_touch on comm_templates;
create trigger trg_comm_templates_touch
  before update on comm_templates
  for each row execute function public.comm_touch_updated_at();
