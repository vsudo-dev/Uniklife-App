-- ============================================================================
--  0027_chat_realtime.sql — WhatsApp-speed DMs: peer add, last msg trigger, realtime
-- ============================================================================

-- Participants: allow adding a peer once you are already in the conversation
drop policy if exists p_part_write on conversation_participants;
create policy p_part_self on conversation_participants for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists p_part_insert_peer on conversation_participants;
create policy p_part_insert_peer on conversation_participants for insert
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from conversation_participants p
      where p.conversation_id = conversation_id
        and p.user_id = auth.uid()
    )
  );

-- Conversations: participants can update last_message / last_message_at
drop policy if exists p_conv_update on conversations;
create policy p_conv_update on conversations for update
  using (is_conversation_participant(id))
  with check (is_conversation_participant(id));

-- Unread counters: allow updating any participant row in your conversations
drop policy if exists p_part_update_peer on conversation_participants;
create policy p_part_update_peer on conversation_participants for update
  using (is_conversation_participant(conversation_id))
  with check (is_conversation_participant(conversation_id));

-- Keep conversation preview in sync on every message (security definer)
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
    when NEW.kind = 'quote' then 'Quotation ' || coalesce(NEW.body->>'ref', '')
    when NEW.kind = 'invoice' then 'Invoice ' || coalesce(NEW.body->>'ref', '')
    when NEW.kind = 'meeting' then 'Meeting · ' || coalesce(NEW.body->>'title', '')
    when NEW.kind = 'product' then 'Shared product · ' || coalesce(NEW.body->>'title', '')
    when NEW.kind = 'card' then 'Business card'
    when NEW.kind = 'location' then 'Location · ' || coalesce(NEW.body->>'place', '')
    when NEW.kind = 'ai' then 'AI note'
    else 'New message'
  end;

  update conversations
  set last_message = preview,
      last_message_at = NEW.created_at
  where id = NEW.conversation_id;

  -- Bump unread for everyone except sender
  update conversation_participants
  set unread_count = coalesce(unread_count, 0) + 1
  where conversation_id = NEW.conversation_id
    and user_id <> NEW.sender_id;

  return NEW;
end;
$$;

drop trigger if exists trg_message_inserted on messages;
create trigger trg_message_inserted
  after insert on messages
  for each row execute function public.on_message_inserted();

-- Realtime (idempotent)
do $$
begin
  alter publication supabase_realtime add table messages;
exception when duplicate_object then null; when others then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table conversations;
exception when duplicate_object then null; when others then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table conversation_participants;
exception when duplicate_object then null; when others then null;
end $$;

grant select, insert, update on conversations to authenticated;
grant select, insert, update, delete on conversation_participants to authenticated;
grant select, insert on messages to authenticated;
