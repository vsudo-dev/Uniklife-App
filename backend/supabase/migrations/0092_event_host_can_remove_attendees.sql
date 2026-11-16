/* ============================================================================
   An event host could see who registered, but could not remove anyone.

   p_evreg_select already lets the host read their event's registrations:

     user_id = auth.uid() OR is_platform_admin() OR is_platform_staff()
       OR EXISTS (select 1 from events e
                   where e.id = event_id and e.host_id = auth.uid()
                     and e.deleted_at is null)

   p_evreg_delete did NOT have that host clause — only the attendee themselves,
   a platform admin, or platform staff could delete a registration. So the person
   running the event could watch a list of attendees they had no power over, and
   any "remove attendee" button would have failed silently: PostgREST returns 204
   for a DELETE that RLS filtered down to zero rows, so the UI would report
   success while the row stayed.

   This aligns DELETE with SELECT — if you can see the registration list because
   it is your event, you can also strike someone off it — and adds the community
   admin case, mirroring p_event_write on events, where a community event is
   manageable by that community's admins as well as the host.

   Consciously NOT added: an UPDATE path for the host. Changing somebody's RSVP
   from "going" to "interested" on their behalf would be putting words in their
   mouth. Removing them is an act the host owns; editing their answer is not.
   p_evreg_update stays restricted to the attendee.

   attendee_count needs no attention: trg_event_attendee_count already fires
   AFTER INSERT, UPDATE and DELETE and decrements on delete, so a host removal
   keeps the public count correct with no extra work.
   ============================================================================ */

drop policy if exists p_evreg_delete on public.event_registrations;

create policy p_evreg_delete on public.event_registrations
  for delete
  using (
    -- The attendee withdrawing themselves.
    user_id = (select auth.uid())
    -- The host striking someone off their own event.
    or exists (
      select 1 from public.events e
       where e.id = event_registrations.event_id
         and e.host_id = (select auth.uid())
         and e.deleted_at is null
    )
    -- A community event is also managed by that community's admins, matching
    -- how p_event_write treats the event itself.
    or exists (
      select 1 from public.events e
       where e.id = event_registrations.event_id
         and e.community_id is not null
         and public.is_community_admin(e.community_id)
         and e.deleted_at is null
    )
    or (select public.is_platform_admin())
    or (select public.is_platform_staff())
  );
