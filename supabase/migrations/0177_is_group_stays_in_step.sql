-- ============================================================================
--  0177 — Keep the legacy `is_group` flag honest until it is removed
--
--  0172 introduced `conversations.kind` and left the old `is_group` boolean in
--  place so the clients could be rewritten without a flag day. Then 0174 and
--  0175 inserted 69 groups and channels setting only `kind` — and every one of
--  them had `is_group = false`.
--
--  That is the exact failure mode a transition period exists to avoid: anything
--  still reading the old column saw all ten programme threads and all 59
--  community chats as ordinary direct messages. It would not have thrown; it
--  would have rendered wrongly, which takes far longer to notice.
--
--  Two columns describing one fact will drift the moment a writer forgets one
--  of them. Rather than hunt every writer, the database keeps them in step
--  until the old column is dropped.
-- ============================================================================

create or replace function public.tg_conversation_is_group_sync()
returns trigger
language plpgsql
as $$
begin
  new.is_group := (new.kind <> 'direct');
  return new;
end;
$$;

drop trigger if exists trg_conversation_is_group_sync on public.conversations;
create trigger trg_conversation_is_group_sync
  before insert or update of kind on public.conversations
  for each row execute function public.tg_conversation_is_group_sync();

/* Anything written between 0172 and this migration. */
update public.conversations
set is_group = (kind <> 'direct')
where coalesce(is_group, false) <> (kind <> 'direct');

comment on column public.conversations.is_group is
  'LEGACY. Superseded by `kind`; kept in step by trg_conversation_is_group_sync until the clients stop reading it, then dropped alongside business_id.';
