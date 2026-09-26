-- 0250_ai_latest_models_and_asian_vendors.sql
--
-- 1. Move the configured providers off model ids that are now a generation or
--    two behind, and 2. add four OpenAI-compatible vendors that were missing:
--    Qwen (Alibaba), MiniMax, Moonshot (Kimi) and Zhipu (GLM).
--
-- ABOUT THESE IDS
--   They are starting points, not a catalogue. Any hardcoded list of "the
--   latest models" is stale within weeks, and a stale id does not fail
--   politely — the provider answers 404 at request time and the feature looks
--   broken rather than out of date.
--
--   So the model picker now has **Refresh models from provider**, which calls
--   the vendor's own /models endpoint and shows what the key can actually
--   reach. Use it after adding a key; treat what it returns as authoritative
--   and these values as a default that stops the field being empty.
--
--   Where a provider publishes a moving alias (`-latest`, or an unversioned
--   name) it is preferred over a dated snapshot, because it ages slowly.
--
-- ONLY DEFAULT-LOOKING VALUES ARE TOUCHED
--   Each update is guarded on the model still being the old seeded value. A
--   provider someone has deliberately pointed at a particular snapshot keeps
--   it: this migration is for rows nobody has made a decision about.

begin;

-- 1. Refresh the seeded defaults --------------------------------------------

update public.ai_services set model = 'claude-sonnet-5', updated_at = now()
  where vendor = 'anthropic' and model = 'claude-sonnet-4-20250514';

update public.ai_services set model = 'gpt-5-mini', updated_at = now()
  where vendor = 'openai' and model = 'gpt-4.1-mini';

update public.ai_services set model = 'gemini-2.5-flash', updated_at = now()
  where vendor = 'google' and model in ('gemini-2.0-flash', 'gemini-1.5-flash');

update public.ai_services set model = 'grok-4-fast', updated_at = now()
  where vendor = 'xai' and model = 'grok-3-mini';

update public.ai_services set model = 'meta-llama/Llama-3.3-70B-Instruct-Turbo', updated_at = now()
  where vendor = 'together' and model = 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo';

update public.ai_services set model = 'accounts/fireworks/models/llama-v3p3-70b-instruct', updated_at = now()
  where vendor = 'fireworks' and model = 'accounts/fireworks/models/llama-v3p1-70b-instruct';

update public.ai_services set model = 'anthropic/claude-sonnet-5', updated_at = now()
  where vendor = 'openrouter' and model = 'openai/gpt-4.1-mini';

update public.ai_services set model = 'sonar-pro', updated_at = now()
  where vendor = 'perplexity' and model = 'sonar';

update public.ai_services set model = 'command-a-03-2025', updated_at = now()
  where vendor = 'cohere' and model = 'command-r-plus';

-- 2. The four new vendors ----------------------------------------------------
-- Disabled and non-default, like every other seeded provider: adding a
-- provider should never change which model the platform is actually using.

insert into public.ai_services
  (key, name, vendor, kind, category, base_url, docs_url, model, enabled, is_default, sort_order, notes)
values
  ('qwen', 'Qwen (Alibaba)', 'qwen', 'chat', 'commercial',
   'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
   'https://www.alibabacloud.com/help/en/model-studio/',
   'qwen-plus', false, false, 60,
   'OpenAI-compatible. Use the dashscope-intl host outside mainland China — the domestic host rejects international keys.'),

  ('minimax', 'MiniMax', 'minimax', 'chat', 'commercial',
   'https://api.minimax.io/v1',
   'https://www.minimax.io/platform/document',
   'MiniMax-M1', false, false, 61,
   'OpenAI-compatible chat completions.'),

  ('moonshot', 'Moonshot (Kimi)', 'moonshot', 'chat', 'commercial',
   'https://api.moonshot.ai/v1',
   'https://platform.moonshot.ai/docs',
   'kimi-k2-0905-preview', false, false, 62,
   'OpenAI-compatible. Long-context models; the v1-128k variant is the safe default for large prompts.'),

  ('zhipu', 'Zhipu / Z.ai (GLM)', 'zhipu', 'chat', 'commercial',
   'https://open.bigmodel.cn/api/paas/v4',
   'https://docs.bigmodel.cn/',
   'glm-4.6', false, false, 63,
   'OpenAI-compatible, but the base path is /api/paas/v4 rather than /v1 — the gateway leaves it alone rather than appending /v1.')
on conflict (key) do update set
  name       = excluded.name,
  base_url   = excluded.base_url,
  docs_url   = excluded.docs_url,
  notes      = excluded.notes,
  updated_at = now();

commit;
