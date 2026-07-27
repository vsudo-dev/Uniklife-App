/* ============================================================================
   Notifications involving a deleted account silently sent nothing.

   THE BUG

   Every one of the seven triggers added in 0089 builds its text by concatenating
   notify_display_name(actor) with a phrase:

     who || ' quoted on ' || ...
     public.notify_display_name(new.follower_id) || ' started following you'

   notify_display_name is a SQL function selecting from profiles. When the actor's
   profile is gone — or the id is NULL — the subselect matches no row and the
   function returns NULL. In SQL, NULL || text is NULL, so the whole notice text
   became NULL. notifications.text is NOT NULL, so the insert raised 23502, which
   notify_user's exception handler caught and downgraded to a warning. The user's
   action still succeeded, and no notification was ever delivered.

   This is not hypothetical. public.quotes has two rows whose from_user_id,
   created_by and rfq_id are all NULL — every one of those columns is ON DELETE
   SET NULL, so the sending account and the RFQ were deleted. They are real
   quotes with real figures (₹185,000, "5000 totes 12oz", "50% advance") sitting
   in a live thread. notify_display_name returns NULL for that sender, so a status
   change on either of those quotes notifies nobody.

   THE FIX

   Make the function total: never return NULL, whatever it is handed. 'Someone' is
   already the intended fallback for a profile with a blank name and handle — the
   original just failed to apply it to the no-row case, because the coalesce was
   INSIDE the select list, where it never evaluates if there is no row. Moving it
   outside covers a missing profile, a NULL id, and a blank name alike.

   Fixing the one function fixes all seven triggers, since every one of them
   routes its actor name through here.

   Deliberately not changed: the two orphaned quote rows. They hold genuine
   commercial figures the recipient can still read, and the ON DELETE SET NULL
   behaviour that produced them is correct — losing the attribution is the right
   trade against deleting a counterparty's quote history when they close their
   account. They are unattributable, not wrong.
   ============================================================================ */

create or replace function public.notify_display_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  -- The outer coalesce is the point: a missing profile makes the subquery NULL,
  -- and that is exactly the case the previous version did not handle.
  select coalesce(
           (select coalesce(nullif(btrim(p.name), ''), nullif(p.handle, ''))
              from public.profiles p
             where p.id = p_id),
           'Someone'
         );
$$;

revoke all on function public.notify_display_name(uuid) from public, anon, authenticated;
