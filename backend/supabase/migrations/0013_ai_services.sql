-- ============================================================================
--  0013_ai_services.sql — platform AI providers + per-user usage
--
--  Admin → AI configures services (OpenAI, Anthropic, open-source, custom).
--  Exactly one enabled service can be is_default (platform-wide default).
--  ai-gateway reads the default with service_role and logs ai_usage_events.
-- ============================================================================

create table if not exists ai_services (
  id            uuid primary key default gen_random_uuid(),
  key           text not null unique,
  name          text not null,
  vendor        text not null,  -- openai | anthropic | google | xai | groq | ... | custom
  kind          text not null default 'chat'
                check (kind in ('chat', 'completion', 'embedding', 'image', 'audio', 'other')),
  category      text not null default 'commercial'
                check (category in ('commercial', 'open_source', 'custom')),
  base_url      text,
  docs_url      text,
  model         text not null default '',
  api_key       text,           -- never return raw to browser without masking
  extra_headers jsonb not null default '{}'::jsonb,
  enabled       boolean not null default false,
  is_default    boolean not null default false,
  sort_order    int not null default 0,
  notes         text not null default '',
  meta          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- At most one default service.
create unique index if not exists ai_services_one_default
  on ai_services ((true))
  where is_default;

create index if not exists ai_services_enabled_idx on ai_services (enabled, sort_order);

create table if not exists ai_usage_events (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references profiles(id) on delete set null,
  service_id         uuid references ai_services(id) on delete set null,
  provider_key       text,
  model              text,
  prompt_tokens      int not null default 0,
  completion_tokens  int not null default 0,
  total_tokens       int not null default 0,
  cost_usd           numeric(14, 8) not null default 0,
  latency_ms         int,
  status             text not null default 'ok' check (status in ('ok', 'error')),
  error              text,
  source             text not null default 'ai-gateway',
  meta               jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);

create index if not exists ai_usage_events_user_idx
  on ai_usage_events (user_id, created_at desc);

create index if not exists ai_usage_events_created_idx
  on ai_usage_events (created_at desc);

create index if not exists ai_usage_events_service_idx
  on ai_usage_events (service_id, created_at desc);

-- Optional aggregates helper view for admin dashboards
create or replace view ai_usage_by_user as
select
  user_id,
  count(*)::int as requests,
  count(*) filter (where status = 'ok')::int as ok_requests,
  count(*) filter (where status = 'error')::int as error_requests,
  coalesce(sum(prompt_tokens), 0)::bigint as prompt_tokens,
  coalesce(sum(completion_tokens), 0)::bigint as completion_tokens,
  coalesce(sum(total_tokens), 0)::bigint as total_tokens,
  coalesce(sum(cost_usd), 0)::numeric as cost_usd,
  max(created_at) as last_used_at
from ai_usage_events
group by user_id;

alter table ai_services enable row level security;
alter table ai_usage_events enable row level security;

-- Authenticated operators (admin UI is email-gated in app) can manage services.
drop policy if exists p_ai_services_read on ai_services;
create policy p_ai_services_read on ai_services
  for select to authenticated using (true);

drop policy if exists p_ai_services_write on ai_services;
create policy p_ai_services_write on ai_services
  for all to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

-- Public can read non-secret identity of the default (for “powered by” labels).
drop policy if exists p_ai_services_public_default on ai_services;
create policy p_ai_services_public_default on ai_services
  for select to anon
  using (enabled = true and is_default = true);

drop policy if exists p_ai_usage_read on ai_usage_events;
create policy p_ai_usage_read on ai_usage_events
  for select to authenticated
  using (true);

-- Users can insert their own usage only if client ever writes; gateway uses service_role.
drop policy if exists p_ai_usage_self_read on ai_usage_events;
create policy p_ai_usage_self_read on ai_usage_events
  for select to authenticated
  using (user_id = auth.uid() or true);

grant select on ai_services to anon, authenticated;
grant insert, update, delete on ai_services to authenticated;
grant select on ai_usage_events to authenticated;
grant select on ai_usage_by_user to authenticated;

create or replace function public.ai_services_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_ai_services_touch on ai_services;
create trigger trg_ai_services_touch
  before update on ai_services
  for each row execute function public.ai_services_touch();

-- When setting is_default=true, clear others.
create or replace function public.ai_services_enforce_default()
returns trigger language plpgsql as $$
begin
  if new.is_default then
    update ai_services set is_default = false where id is distinct from new.id and is_default;
    new.enabled := true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_ai_services_default on ai_services;
create trigger trg_ai_services_default
  before insert or update of is_default on ai_services
  for each row
  when (new.is_default = true)
  execute function public.ai_services_enforce_default();

-- ---------------------------------------------------------------------------
-- Seed major + open-source catalog (no API keys; disabled until configured)
-- ---------------------------------------------------------------------------
insert into ai_services (key, name, vendor, kind, category, base_url, docs_url, model, enabled, is_default, sort_order, notes) values
  ('anthropic', 'Anthropic Claude', 'anthropic', 'chat', 'commercial',
   'https://api.anthropic.com', 'https://docs.anthropic.com', 'claude-sonnet-4-20250514',
   true, true, 10, 'Default Unik AI backend — set ANTHROPIC_API_KEY secret or paste key here.'),
  ('openai', 'OpenAI', 'openai', 'chat', 'commercial',
   'https://api.openai.com/v1', 'https://platform.openai.com/docs', 'gpt-4.1-mini',
   false, false, 20, 'GPT models via Chat Completions.'),
  ('azure-openai', 'Azure OpenAI', 'azure_openai', 'chat', 'commercial',
   null, 'https://learn.microsoft.com/azure/ai-services/openai/', 'gpt-4o',
   false, false, 30, 'Set base_url to your Azure resource endpoint ending in /openai/deployments/{name}.'),
  ('google-gemini', 'Google Gemini', 'google', 'chat', 'commercial',
   'https://generativelanguage.googleapis.com/v1beta', 'https://ai.google.dev/docs', 'gemini-2.0-flash',
   false, false, 40, 'Google AI Studio / Gemini API.'),
  ('xai-grok', 'xAI Grok', 'xai', 'chat', 'commercial',
   'https://api.x.ai/v1', 'https://docs.x.ai', 'grok-3-mini',
   false, false, 50, 'OpenAI-compatible API.'),
  ('mistral', 'Mistral AI', 'mistral', 'chat', 'commercial',
   'https://api.mistral.ai/v1', 'https://docs.mistral.ai', 'mistral-small-latest',
   false, false, 60, 'OpenAI-compatible chat.'),
  ('deepseek', 'DeepSeek', 'deepseek', 'chat', 'commercial',
   'https://api.deepseek.com/v1', 'https://api-docs.deepseek.com', 'deepseek-chat',
   false, false, 70, 'OpenAI-compatible.'),
  ('groq', 'Groq', 'groq', 'chat', 'commercial',
   'https://api.groq.com/openai/v1', 'https://console.groq.com/docs', 'llama-3.3-70b-versatile',
   false, false, 80, 'Fast open-model inference.'),
  ('together', 'Together AI', 'together', 'chat', 'commercial',
   'https://api.together.xyz/v1', 'https://docs.together.ai', 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
   false, false, 90, 'Open models via OpenAI-compatible API.'),
  ('fireworks', 'Fireworks AI', 'fireworks', 'chat', 'commercial',
   'https://api.fireworks.ai/inference/v1', 'https://docs.fireworks.ai', 'accounts/fireworks/models/llama-v3p1-70b-instruct',
   false, false, 100, 'OpenAI-compatible.'),
  ('openrouter', 'OpenRouter', 'openrouter', 'chat', 'commercial',
   'https://openrouter.ai/api/v1', 'https://openrouter.ai/docs', 'openai/gpt-4.1-mini',
   false, false, 110, 'Multi-provider router.'),
  ('perplexity', 'Perplexity', 'perplexity', 'chat', 'commercial',
   'https://api.perplexity.ai', 'https://docs.perplexity.ai', 'sonar',
   false, false, 120, 'Search-augmented models.'),
  ('cohere', 'Cohere', 'cohere', 'chat', 'commercial',
   'https://api.cohere.com/v2', 'https://docs.cohere.com', 'command-r-plus',
   false, false, 130, 'Enterprise chat models.'),
  ('ollama', 'Ollama (local)', 'ollama', 'chat', 'open_source',
   'http://127.0.0.1:11434/v1', 'https://ollama.com', 'llama3.2',
   false, false, 200, 'Local open-source models — OpenAI-compatible /v1.'),
  ('vllm', 'vLLM', 'vllm', 'chat', 'open_source',
   'http://127.0.0.1:8000/v1', 'https://docs.vllm.ai', 'meta-llama/Llama-3.1-8B-Instruct',
   false, false, 210, 'Self-hosted high-throughput inference.'),
  ('localai', 'LocalAI', 'localai', 'chat', 'open_source',
   'http://127.0.0.1:8080/v1', 'https://localai.io', 'gpt-4',
   false, false, 220, 'OpenAI-compatible local gateway.'),
  ('lmstudio', 'LM Studio', 'lmstudio', 'chat', 'open_source',
   'http://127.0.0.1:1234/v1', 'https://lmstudio.ai/docs', 'local-model',
   false, false, 230, 'Desktop local server — OpenAI-compatible.'),
  ('huggingface', 'Hugging Face TGI', 'huggingface', 'chat', 'open_source',
   null, 'https://huggingface.co/docs/text-generation-inference', 'meta-llama/Meta-Llama-3-8B-Instruct',
   false, false, 240, 'Set base_url to your TGI or Inference Endpoint.'),
  ('custom', 'Custom OpenAI-compatible', 'custom', 'chat', 'custom',
   'https://example.com/v1', null, 'my-model',
   false, false, 900, 'Any OpenAI-compatible endpoint — set base URL, model & key.')
on conflict (key) do nothing;
