-- ============================================================================
--  0228 — let an event's host actually manage their event
--
--  THE BUG
--
--  The events write policies admit `is_platform_admin()` (a hardcoded check
--  for one owner email) and staff, and nobody else. There has never been a
--  clause for the event's own host. Meanwhile the product is built as though
--  there is:
--
--    - `app/create/post.tsx` offers event creation to every member and calls
--      `createEventRow({ hostId: user.id, ... })`. The insert is rejected
--      unless that member happens to be staff, so **event creation is broken
--      for every ordinary member**.
--    - `app/event/[slug].tsx` computes `isHost` and, when true, shows cover
--      upload, logo upload and delete. All three are refused by RLS, so a
--      host taps a control that silently does nothing.
--    - `lib/events.ts:updateEventMedia` is even documented
--      "RLS lets the host write their event" — an assertion the database has
--      never implemented.
--    - `deleteEventRemote` interprets "nothing matched" as "already deleted"
--      and returns success, which is exactly what a host hits: the row is
--      still there and they are told it worked.
--
--  This predates the 0219 hardening — the previous rule was
--  `is_platform_admin() OR is_platform_staff()`, equally hostless — so 0219
--  neither caused it nor fixed it, it only made the staff half precise.
--
--  THE FIX, AND ITS LIMITS
--
--  A host may insert an event with themselves as host, and may update or
--  delete an event they host. They may NOT hand it to somebody else: the
--  update check pins `host_id` to the caller, so a host cannot reassign their
--  event to another member and cannot claim someone else's by writing their
--  own id over it. Reassignment stays a staff action, which is the right
--  place for it — it is how an event would be taken away from its owner.
--
--  Community-hosted events are deliberately NOT granted to community admins
--  here. That is a real question (should a district admin edit an event in
--  their district?) but it is a product decision, not an oversight to fix
--  silently in a bug-fix migration.
-- ============================================================================

begin;

-- Create: a member may create an event, but only with themselves as host.
drop policy if exists p_event_insert on public.events;
create policy p_event_insert on public.events for insert
  with check (
    host_id = (select auth.uid())
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

-- Update: the host may edit their own event, including the soft delete that
-- sets deleted_at. `with check` pins host_id so the row cannot be handed on.
drop policy if exists p_event_update on public.events;
create policy p_event_update on public.events for update
  using (
    host_id = (select auth.uid())
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    host_id = (select auth.uid())
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_event_delete on public.events;
create policy p_event_delete on public.events for delete
  using (
    host_id = (select auth.uid())
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

-- The host also owns the shape of their own event: ticket types and
-- occurrences are meaningless to manage if you cannot manage them alongside
-- the event itself.
drop policy if exists p_tt_write on public.event_ticket_types;
create policy p_tt_write on public.event_ticket_types for all
  using (
    exists (
      select 1 from public.events e
      where e.id = event_ticket_types.event_id
        and e.host_id = (select auth.uid())
    )
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = event_ticket_types.event_id
        and e.host_id = (select auth.uid())
    )
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_occ_write on public.event_occurrences;
create policy p_occ_write on public.event_occurrences for all
  using (
    exists (
      select 1 from public.events e
      where e.id = event_occurrences.event_id
        and e.host_id = (select auth.uid())
    )
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = event_occurrences.event_id
        and e.host_id = (select auth.uid())
    )
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

commit;
