-- ============================================================================
--  Uniklife — 0066_message_soft_delete.sql
--  WhatsApp / Hangouts style delete-for-everyone:
--  keep the row, set deleted_at + body.deleted so clients show
--  “This message was deleted” instead of removing the bubble.
--
--  • UPDATE policy for senders (and platform staff)
--  • deleted_at column for reliable filtering / realtime
--  Hard DELETE policy from 0060 remains for moderation purge.
-- ============================================================================

alter table public.messages
  add column if not exists deleted_at timestamptz;

create index if not exists messages_conversation_deleted_idx
  on public.messages (conversation_id, created_at desc)
  where deleted_at is null;

drop policy if exists p_msg_update on public.messages;
create policy p_msg_update on public.messages for update to authenticated
  using (
    sender_id = (select auth.uid())
    or (select public.is_platform_staff())
  )
  with check (
    sender_id = (select auth.uid())
    or (select public.is_platform_staff())
  );

grant update on public.messages to authenticated;
