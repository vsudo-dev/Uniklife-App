-- ============================================================================
--  0182 — Drop `conversations.business_id`, now that nothing reads it
--
--  0172 removed the access clause that let anyone managing a business into its
--  threads, but deliberately left the column: both clients still named it in
--  their conversation query, and dropping it then would have returned HTTP 400
--  on every inbox load — a schema change tied to a large client rewrite landing
--  in the same second.
--
--  The clients no longer select it. `src/lib/chat.ts` and `mobile/lib/chat.ts`
--  are rewritten around groups and channels, and a grep across both apps finds
--  the name only in a comment explaining its removal. So it goes.
--
--  The two threads that used it kept their titles in 0172 and their messages
--  and participants throughout. They are ordinary conversations now, which is
--  what they always were to the people in them.
-- ============================================================================

alter table public.conversations drop column if exists business_id;

/* `is_business_manager` was only reachable from the conversation access path in
   this context; it is used elsewhere for business permissions, so it stays.
   Nothing here should assume otherwise. */

comment on table public.conversations is
  'Direct threads, groups and broadcast channels. `kind` and `post_policy` decide which. No longer has any relationship to a business — see 0172 and 0182.';
