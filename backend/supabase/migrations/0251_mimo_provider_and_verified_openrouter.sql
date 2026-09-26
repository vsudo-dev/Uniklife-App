-- 0251_mimo_provider_and_verified_openrouter.sql
--
-- 1. A MiMo (Xiaomi) provider row, and 2. OpenRouter defaults taken from the
--    provider instead of from memory.
--
-- WHY MiMo IS `vendor = 'openrouter'`
--   Xiaomi publishes MiMo's weights rather than selling inference, so there is
--   no Xiaomi API to point a base URL at. OpenRouter hosts the models —
--   `xiaomi/mimo-v2.6-pro` and friends, confirmed against OpenRouter's own
--   catalogue — so this row is a preset over the OpenRouter adapter: same
--   endpoint, same `OPENROUTER_API_KEY`, a model id that happens to be MiMo.
--
--   It is a separate row rather than a note on the OpenRouter one because the
--   admin list is where someone looks to answer "can we use MiMo", and the
--   answer should be visible there. The same pattern the three kie.ai rows
--   already use: one vendor, several rows, one model each.
--
--   Inventing a `xiaomi` vendor with a plausible-looking base URL would read
--   better in the list and fail at the first request.
--
-- WHY THE OPENROUTER DEFAULT MOVES
--   `openai/gpt-4.1-mini`, then `anthropic/claude-sonnet-5` from 0250, were
--   both written from training knowledge. Reading OpenRouter's public /models
--   endpoint showed how far that had drifted — it serves `openai/gpt-6-luna`,
--   `anthropic/claude-opus-5.5`, `google/gemini-3.8-flash`, `x-ai/grok-4.7`.
--   These two ids are copied from that response, so they are the only model
--   ids in this repo that have actually been verified against a provider.
--
--   NOTE THE SLUG IS NOT THE FIRST-PARTY ID: OpenRouter writes
--   `anthropic/claude-fable-5.1` where Anthropic's API wants
--   `claude-fable-5-1`. These ids are correct for OpenRouter only.
--
--   The other providers' defaults are deliberately left alone. They are almost
--   certainly stale too, but guessing a first-party id is how this got wrong
--   the first time; the model picker's **Refresh models from provider** button
--   asks each vendor directly, and that is the answer to trust.

begin;

insert into public.ai_services
  (key, name, vendor, kind, category, base_url, docs_url, model, enabled, is_default, sort_order, notes)
values
  ('mimo', 'MiMo (Xiaomi, via OpenRouter)', 'openrouter', 'chat', 'commercial',
   'https://openrouter.ai/api/v1',
   'https://openrouter.ai/xiaomi',
   'xiaomi/mimo-v2.6-pro', false, false, 64,
   'Xiaomi sells no first-party inference for MiMo, so this routes over OpenRouter and uses OPENROUTER_API_KEY. Other ids: xiaomi/mimo-v2.6-flash (cheaper), xiaomi/mimo-v2.5-pro. Press Refresh models to see the current list.')
on conflict (key) do update set
  name       = excluded.name,
  vendor     = excluded.vendor,
  base_url   = excluded.base_url,
  docs_url   = excluded.docs_url,
  notes      = excluded.notes,
  updated_at = now();

-- Only if it is still the value a migration put there, never a human choice.
update public.ai_services
set model = 'openai/gpt-6-luna', updated_at = now()
where key = 'openrouter'
  and model in ('anthropic/claude-sonnet-5', 'openai/gpt-4.1-mini');

commit;
