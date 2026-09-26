-- ============================================================================
--  0048_messaging_rpcs.sql
--  Reliable 1:1 DMs: security-definer RPCs so create/send never fail RLS
--  (INSERT…RETURNING on conversations requires SELECT, but participants
--  aren't added yet — the old client path returned zero rows).
-- ============================================================================

-- Realtime: full row payload for filtered INSERT subscriptions
alter table public.messages replica identity full;
alter table public.conversations replica identity full;
alter table public.conversation_participants replica identity full;

-- Ensure tables are on the realtime publication
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when others then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null; when others then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.conversation_participants;
exception when duplicate_object then null; when others then null;
end $$;

/* --------------------------------------------------------------------------
   create_or_get_dm(peer) → conversation uuid
   Reuses an existing non-group DM between auth.uid() and peer, or creates one.
--------------------------------------------------------------------------- */
create or replace function public.create_or_get_dm(peer_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  existing uuid;
  new_id uuid;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if peer_id is null then
    raise exception 'peer_id required';
  end if;
  if peer_id = me then
    raise exception 'Cannot message yourself';
  end if;
  if not exists (select 1 from profiles p where p.id = peer_id) then
    raise exception 'User not found';
  end if;

  -- Existing 1:1 where both participate and conversation is not a group
  select c.id into existing
  from conversations c
  join conversation_participants a
    on a.conversation_id = c.id and a.user_id = me
  join conversation_participants b
    on b.conversation_id = c.id and b.user_id = peer_id
  where coalesce(c.is_group, false) = false
  order by c.last_message_at desc nulls last, c.created_at desc
  limit 1;

  if existing is not null then
    return existing;
  end if;

  insert into conversations (is_group, last_message)
  values (false, 'Start the conversation')
  returning id into new_id;

  insert into conversation_participants (conversation_id, user_id, unread_count)
  values
    (new_id, me, 0),
    (new_id, peer_id, 0);

  return new_id;
end;
$$;

revoke all on function public.create_or_get_dm(uuid) from public;
grant execute on function public.create_or_get_dm(uuid) to authenticated;

/* --------------------------------------------------------------------------
   send_chat_message(conversation, kind, body) → message row
   Verifies participation; inserts as auth.uid().
--------------------------------------------------------------------------- */
create or replace function public.send_chat_message(
  p_conversation_id uuid,
  p_kind message_kind default 'text',
  p_body jsonb default '{}'::jsonb
)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  row public.messages;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_conversation_id is null then
    raise exception 'conversation required';
  end if;
  if not exists (
    select 1 from conversation_participants p
    where p.conversation_id = p_conversation_id and p.user_id = me
  ) then
    raise exception 'Not a participant of this conversation';
  end if;

  insert into messages (conversation_id, sender_id, kind, body)
  values (p_conversation_id, me, coalesce(p_kind, 'text'), coalesce(p_body, '{}'::jsonb))
  returning * into row;

  return row;
end;
$$;

revoke all on function public.send_chat_message(uuid, message_kind, jsonb) from public;
grant execute on function public.send_chat_message(uuid, message_kind, jsonb) to authenticated;

/* Allow SELECT on a conversation you just created via RPC (already participant).
   Also allow INSERT of conversations to keep the client-uuid fallback working. */
-- no policy changes required for RPC (security definer)

comment on function public.create_or_get_dm(uuid) is
  'Create or return the 1:1 DM conversation between auth.uid() and peer_id';
comment on function public.send_chat_message(uuid, message_kind, jsonb) is
  'Insert a chat message as auth.uid() when they participate in the conversation';
