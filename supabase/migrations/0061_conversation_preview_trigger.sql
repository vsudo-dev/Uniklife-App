-- ============================================================================
--  Uniklife — 0061_conversation_preview_trigger.sql
--  Keep conversations.last_message honest after a message is deleted.
--  Deleting the newest message previously left its text sitting in the inbox
--  preview — deleted content must not linger anywhere. Doing this in the DB
--  makes it authoritative for every client (web, mobile, moderation).
--  Run AFTER 0060_message_delete.sql.
-- ============================================================================

create or replace function public.message_preview(p_kind text, p_body jsonb)
returns text
language sql
immutable
as $$
  select case
    when p_kind = 'text' and coalesce(p_body->>'audio_url','') <> '' then '🎤 Voice message'
    when p_kind = 'text'     then coalesce(p_body->>'text','')
    when p_kind = 'quote'    then 'Quotation ' || coalesce(p_body->>'ref','')
    when p_kind = 'invoice'  then 'Invoice ' || coalesce(p_body->>'ref','')
    when p_kind = 'meeting'  then 'Meeting · ' || coalesce(p_body->>'title','')
    when p_kind = 'product'  then 'Product · ' || coalesce(p_body->>'title','')
    when p_kind = 'card'     then 'Business card'
    when p_kind = 'location' then 'Location · ' || coalesce(p_body->>'place','')
    else 'Message'
  end;
$$;

create or replace function public.sync_conversation_preview()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
begin
  select kind, body, created_at into m
    from messages
   where conversation_id = old.conversation_id
   order by created_at desc
   limit 1;

  update conversations
     set last_message = case when m.kind is null then ''
                             else left(public.message_preview(m.kind::text, m.body), 280) end,
         last_message_at = m.created_at
   where id = old.conversation_id;

  return old;
end;
$$;

drop trigger if exists trg_sync_conversation_preview on public.messages;
create trigger trg_sync_conversation_preview
  after delete on public.messages
  for each row execute function public.sync_conversation_preview();
