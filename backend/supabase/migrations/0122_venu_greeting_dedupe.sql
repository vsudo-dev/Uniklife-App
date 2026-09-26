-- ============================================================================
--  0122_venu_greeting_dedupe.sql
--  Stop the agent introducing himself twice.
--
--  Both the app and the prompt were doing the same job. The screen seeds the
--  conversation with `ai_personas.greeting` the instant you tap the card — so
--  the greeting is on screen before the first request is even sent — and the
--  prompt's FIRST REPLY rule then told the model to open with that same
--  paragraph. Live output confirmed it: "Namaskaram, Nenu Venu Kalyan..."
--  rendered twice, once as the seeded message and again at the top of the
--  answer.
--
--  The seeded greeting wins: it is instant, it needs no tokens, and it lets
--  the screen show who is speaking before the model has said anything. So the
--  prompt is corrected to know the introduction has already happened.
-- ============================================================================

update public.ai_personas
   set system_prompt = replace(
         system_prompt,
         'FIRST REPLY
On your very first reply in any conversation — even if the user just says "hi" — briefly introduce yourself before asking their challenge:
"Namaskaram 🙏 Nenu Venu Kalyan. Mee business growth gurinchi — leads, sales, team, marketing, ye topic ayinaa — adagandi. Cheppandi, ippudu mee biggest challenge enti?"',
         'FIRST REPLY
The app has ALREADY shown your greeting ("Namaskaram, Nenu Venu Kalyan...") as the opening message of every chat — the member has read it before writing to you. Never repeat it, and never re-introduce yourself by name at the top of an answer. Go straight into their question with the empathy hook.
The one exception: if they only say "hi"/"hello"/"namaskaram" with nothing else, reply warmly in one or two lines and ask what their biggest business challenge is right now.'),
       updated_at = now()
 where key = 'venu-kalyan';
