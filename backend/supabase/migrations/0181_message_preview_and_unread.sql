-- ============================================================================
--  0181 — The inbox preview, and who gets an unread badge
--
--  `on_message_inserted` dates from 0027, long before groups, channels, system
--  notes or anyone being able to leave a thread. Three things are wrong with it
--  now, and only the first is obvious.
--
--  1. A SYSTEM NOTE READS AS "New message".
--
--     The preview `case` has no branch for `kind = 'system'`, so it falls to the
--     else. "Ravi added Priya" renders correctly inside the thread and shows in
--     the inbox as "New message" — which is both wrong and slightly alarming,
--     because it looks like somebody said something you cannot see.
--
--  2. PEOPLE WHO LEFT STILL COLLECT UNREAD COUNTS.
--
--     The bump is `where user_id <> NEW.sender_id`, which predates `left_at`.
--     Someone who left a 200-member cohort group keeps accruing a badge for a
--     conversation they are no longer in and cannot open. In a platform where
--     admins add people in bulk, that is a badge you cannot clear by any action
--     available to you.
--
--  3. SYSTEM NOTES DO NOT BUMP UNREAD, BY ACCIDENT.
--
--     They already don't, but only because `sender_id` is NULL for them and
--     `user_id <> NULL` is NULL rather than true. That is the right behaviour
--     reached by an accident of three-valued logic, which means the next person
--     to "fix" the NULL comparison would silently turn it on. It is stated
--     explicitly instead: joining and leaving are not unread events.
--
--  The marketplace-era branches (quote, invoice, product) are kept. Fifteen such
--  messages exist and their previews should still read properly; nothing writes
--  new ones.
-- ============================================================================

create or replace function public.on_message_inserted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  preview text;
begin
  preview := case
    when NEW.kind = 'text' then left(coalesce(NEW.body->>'text', ''), 200)
    when NEW.kind = 'system' then left(coalesce(NEW.body->>'text', ''), 200)
    when NEW.kind = 'image' then 'Photo'
    when NEW.kind = 'file' then 'File'
    when NEW.kind = 'quote' then 'Quotation ' || coalesce(NEW.body->>'ref', '')
    when NEW.kind = 'invoice' then 'Invoice ' || coalesce(NEW.body->>'ref', '')
    when NEW.kind = 'meeting' then 'Meeting · ' || coalesce(NEW.body->>'title', '')
    when NEW.kind = 'product' then 'Shared product · ' || coalesce(NEW.body->>'title', '')
    when NEW.kind = 'card' then 'Business card'
    when NEW.kind = 'location' then 'Location · ' || coalesce(NEW.body->>'place', '')
    when NEW.kind = 'ai' then 'AI note'
    else 'New message'
  end;

  update public.conversations
  set last_message = preview,
      last_message_at = NEW.created_at
  where id = NEW.conversation_id;

  /* "Priya joined" is not something you need to come back and read. */
  if NEW.kind = 'system' then
    return NEW;
  end if;

  update public.conversation_participants
  set unread_count = coalesce(unread_count, 0) + 1
  where conversation_id = NEW.conversation_id
    and left_at is null
    and (NEW.sender_id is null or user_id <> NEW.sender_id);

  return NEW;
end;
$$;

/* Anyone who left and is carrying a badge for a room they cannot open. */
update public.conversation_participants
set unread_count = 0
where left_at is not null and coalesce(unread_count, 0) <> 0;
