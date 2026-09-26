-- ============================================================================
--  0234 — a reply from an unknown author still counts as a first reply
--
--  `tg_support_first_reply` (0233) decides whether a message is a staff reply
--  with:
--
--      and new.author_id is distinct from t.requester_id
--
--  which reads correctly until both sides are null. `NULL IS DISTINCT FROM
--  NULL` is false, so a message with no author on a ticket with no registered
--  requester — a ticket raised by email, answered by something automated or by
--  a staff account since deleted (`author_id` is ON DELETE SET NULL) — is not
--  counted, `first_reply_at` stays null, and the ticket drops out of the
--  "avg first reply" average entirely rather than contributing to it.
--
--  Found by testing the trigger directly rather than only through the client:
--  the app always sends `author_id`, so the normal path was correct and this
--  would have stayed invisible until an automated reply existed.
--
--  An unknown author is now treated as "not the requester". The requester
--  replying to themselves is still excluded, because that case has a non-null
--  author: the insert policy requires `author_id = auth.uid()` on the member's
--  own path, so a member's message always carries their id.
-- ============================================================================

begin;

create or replace function public.tg_support_first_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.support_tickets t
     set first_reply_at = coalesce(t.first_reply_at, new.created_at),
         updated_at = now()
   where t.id = new.ticket_id
     and new.internal = false
     -- coalesce, so an unknown author counts as a reply rather than being
     -- silently skipped when the requester is also null. See migration 0234.
     and coalesce(new.author_id <> t.requester_id, true);
  return new;
end;
$$;

commit;
