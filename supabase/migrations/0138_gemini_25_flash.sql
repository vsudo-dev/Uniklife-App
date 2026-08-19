-- ---------------------------------------------------------------------------
-- 0138 — Gemini 2.5 Flash as the Google chat model
--
-- kie.ai cannot supply a text model. `gemini-2.5-flash` is listed there and the
-- job API even accepts the id, but every task fails immediately with
-- "generate playground failed" (422, no credits charged) on both the jobs and
-- playground endpoints. So Gemini comes from Google's own API, which this
-- gateway already speaks through its `google` vendor adapter.
--
-- Only the model id moves here. The row stays disabled and keyless: Gemini needs
-- a Google AI Studio key, either pasted in Admin → AI or set as the
-- GOOGLE_AI_API_KEY / GEMINI_API_KEY function secret. Enabling it without one
-- would only produce a confusing runtime failure.
-- ---------------------------------------------------------------------------

update ai_services
   set model = 'gemini-2.5-flash',
       notes = 'Google AI Studio / Gemini API. Add a Google key (Admin → AI or '
               'GOOGLE_AI_API_KEY secret), then enable. Set as default to make '
               'it answer chat.',
       updated_at = now()
 where key = 'google-gemini'
   -- Only if nobody has deliberately chosen a different model since the seed.
   and model in ('gemini-2.0-flash', '');
