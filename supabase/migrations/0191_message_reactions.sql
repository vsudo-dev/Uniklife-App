-- ============================================================================
--  0191 — You can react to a message
--
--  Communities are where conversation happens now: the group chat moved onto
--  the conversation spine in 0175, and the community page is becoming the place
--  you read it. A room of any size needs a way to answer without speaking —
--  fifty "👍" messages is not a conversation, it is a conversation buried.
--
--  WHY A ROW PER (message, user, emoji)
--
--  Posts use `reactions`, one row per (post, user) with a `reaction_kind` enum:
--  one reaction each, from a fixed set. Message reactions work the other way in
--  every product people already use — several people may pick the same emoji,
--  one person may add more than one, and the set is not fixed. So the key is
--  the triple, and the emoji is text rather than an enum: adding 🎉 must not be
--  a migration.
--
--  Emoji is capped at 16 characters. That is generous for a grapheme cluster
--  with modifiers (skin tone, ZWJ sequences) and mean enough that the column
--  cannot be used to smuggle a message body past the composer's rules.
--
--  ACCESS FOLLOWS THE THREAD, NOT THE MESSAGE
--
--  Both policies ask `can_access_conversation` about the message's own
--  conversation — the same function the messages policies use. A reaction is
--  part of the thread it sits in: anyone who can read the thread can see it,
--  and nobody else can. Note it deliberately does NOT use
--  `can_post_in_conversation`: in a channel only admins may post, but a member
--  who may read it may still react. That is the difference between a broadcast
--  nobody can answer and one you can applaud.
-- ============================================================================

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  emoji      text not null check (length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

/* The read path is "every reaction on these messages", so the message is the
   leading column of the primary key and no second index is needed for it. This
   one serves the other direction: everything one person reacted to, which is
   what a cascade delete of an account has to find. */
create index if not exists message_reactions_user_idx
  on public.message_reactions (user_id);

alter table public.message_reactions enable row level security;

drop policy if exists p_msgreact_read on public.message_reactions;
create policy p_msgreact_read on public.message_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.can_access_conversation(m.conversation_id)
    )
  );

/* You may only add and remove your OWN reaction, and only in a thread you are
   in. Both halves matter: without the first, anyone in the room could clear
   someone else's; without the second, a leaked message id would be enough. */
drop policy if exists p_msgreact_write on public.message_reactions;
create policy p_msgreact_write on public.message_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.can_access_conversation(m.conversation_id)
    )
  );

drop policy if exists p_msgreact_delete on public.message_reactions;
create policy p_msgreact_delete on public.message_reactions
  for delete to authenticated
  using (user_id = (select auth.uid()));

/* REVOKE FIRST, and the order is the point.
   This project has default privileges that hand `authenticated` ALL on new
   tables in `public`, so granting three verbs adds nothing — the role already
   had seven. Six of them are harmless under RLS, which denies anything no
   policy allows. TRUNCATE is not: it is a table-level right that RLS does not
   see, so any signed-in member could have emptied every reaction on the
   platform. Verified on the live table after applying, which is how it was
   found. */
revoke all on public.message_reactions from authenticated;
grant select, insert, delete on public.message_reactions to authenticated;
/* Anon never reads a conversation, so it never reads reactions on one either. */
revoke all on public.message_reactions from anon;

comment on table public.message_reactions is
  'Emoji reactions on chat messages. One row per (message, user, emoji) — unlike
   post reactions, several people may pick the same emoji and one person may add
   more than one. Visibility follows the conversation, not the message.';
