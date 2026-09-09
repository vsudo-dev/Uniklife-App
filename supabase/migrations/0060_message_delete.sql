-- ============================================================================
--  Uniklife — 0060_message_delete.sql
--  "Delete for everyone" on chat messages (WhatsApp / Hangouts style): the row
--  is removed outright, so no "this message was deleted" tombstone is shown.
--
--  • Senders may delete their own messages; platform staff may delete any
--    (moderation). messages had NO update/delete policy at all before this.
--  • REPLICA IDENTITY FULL so realtime DELETE payloads carry conversation_id —
--    without it the old record is just the primary key and a channel filtered
--    on conversation_id would never match, so peers wouldn't see the removal.
--  Run AFTER 0059_moderation_analytics.sql.
-- ============================================================================

alter table public.messages replica identity full;

drop policy if exists p_msg_delete on public.messages;
create policy p_msg_delete on public.messages for delete to authenticated
  using (
    sender_id = (select auth.uid())
    or (select public.is_platform_staff())
  );
