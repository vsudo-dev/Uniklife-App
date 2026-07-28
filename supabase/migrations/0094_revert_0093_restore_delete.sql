/* ============================================================================
   Revert 0093. It broke soft delete on every table it touched.

   WHAT WENT WRONG

   0093 split each FOR ALL write policy into INSERT/UPDATE/DELETE so that write
   access would stop granting SELECT, and added `deleted_at IS NULL` to the read
   policies. Both halves are individually reasonable. Together they make a soft
   delete impossible.

   PostgreSQL requires the NEW row of an UPDATE to remain visible under the
   table's SELECT policies. Marking a row deleted makes it fail
   `deleted_at IS NULL`, so the UPDATE is rejected outright:

     ERROR: new row violates row-level security policy for table "posts"

   Before 0093 this worked by accident. The FOR ALL policy covered SELECT as
   well, and its USING had no deleted_at test, so the newly-deleted row still had
   a policy under which it was visible. Removing SELECT from that policy — the
   very thing that fixed the "deleted event still shows for its host" bug — is
   also what removed the escape hatch that let the delete happen.

   Measured after applying 0093: the host could no longer delete an event and an
   author could no longer delete a post. That is strictly worse than the bug
   being fixed, so this restores the previous state exactly.

   THE REAL FIX, FOR NEXT TIME

   Plain RLS cannot express "the owner may hide this row and then not see it",
   because the updater must still be able to see what they wrote. The correct
   shape is a SECURITY DEFINER function that checks permission itself and then
   sets deleted_at with RLS out of the way, with the clients calling that instead
   of issuing a bare UPDATE. That needs both clients changed in step, so it is
   not something to land in the same breath as a revert.

   Definitions below are copied from the live catalogue as it was before 0093.
   ============================================================================ */

/* ---- write policies: back to FOR ALL ------------------------------------ */

drop policy if exists p_comm_write_ins on public.communities;
drop policy if exists p_comm_write_upd on public.communities;
drop policy if exists p_comm_write_del on public.communities;
create policy p_comm_write on public.communities for all
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists p_course_write_ins on public.courses;
drop policy if exists p_course_write_upd on public.courses;
drop policy if exists p_course_write_del on public.courses;
create policy p_course_write on public.courses for all
  using ((author_id = (select auth.uid())) or (select public.is_platform_staff()))
  with check ((author_id = (select auth.uid())) or (select public.is_platform_staff()));

drop policy if exists p_event_write_ins on public.events;
drop policy if exists p_event_write_upd on public.events;
drop policy if exists p_event_write_del on public.events;
create policy p_event_write on public.events for all
  using (
    (host_id = (select auth.uid()))
    or ((community_id is not null) and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  )
  with check (
    (host_id = (select auth.uid()))
    or ((community_id is not null) and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  );

drop policy if exists p_org_write_ins on public.organizations;
drop policy if exists p_org_write_upd on public.organizations;
drop policy if exists p_org_write_del on public.organizations;
create policy p_org_write on public.organizations for all
  using (exists (
    select 1 from public.organization_members m
     where m.organization_id = organizations.id
       and m.user_id = (select auth.uid())
       and m.role = any (array['owner'::public.org_role, 'admin'::public.org_role])
  ));

drop policy if exists p_post_write_ins on public.posts;
drop policy if exists p_post_write_upd on public.posts;
drop policy if exists p_post_write_del on public.posts;
create policy p_post_write on public.posts for all
  using ((author_id = (select auth.uid()))
         and ((business_id is null) or public.is_business_manager(business_id)))
  with check ((author_id = (select auth.uid()))
              and ((business_id is null) or public.is_business_manager(business_id)));

drop policy if exists p_prod_write_ins on public.products;
drop policy if exists p_prod_write_upd on public.products;
drop policy if exists p_prod_write_del on public.products;
create policy p_prod_write on public.products for all
  using (public.owns_business(business_id))
  with check (public.owns_business(business_id));

drop policy if exists p_review_write_upd on public.reviews;
drop policy if exists p_review_write_del on public.reviews;
create policy p_review_write on public.reviews for all
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

drop policy if exists p_rfq_write_ins on public.rfqs;
drop policy if exists p_rfq_write_upd on public.rfqs;
drop policy if exists p_rfq_write_del on public.rfqs;
create policy p_rfq_write on public.rfqs for all
  using (buyer_id = (select auth.uid()))
  with check (buyer_id = (select auth.uid()));

/* ---- read policies: back to their pre-0093 expressions ------------------ */

drop policy if exists p_comm_read on public.communities;
create policy p_comm_read on public.communities for select using (true);

drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses for select
  using ((status = 'published')
         or (author_id = (select auth.uid()))
         or (select public.is_platform_staff()));

drop policy if exists p_org_read on public.organizations;
create policy p_org_read on public.organizations for select
  using (public.is_org_member(id));

drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts for select
  using (
    ((admin_status = 'active')
     or (author_id = (select auth.uid()))
     or (select public.is_platform_staff()))
    and ((visibility = 'public'::public.visibility)
         or (author_id = (select auth.uid()))
         or ((visibility = any (array['connections'::public.visibility,
                                      'followers'::public.visibility,
                                      'communities'::public.visibility]))
             and public.is_connected(author_id))
         or (select public.is_platform_staff()))
  );

drop policy if exists p_prod_read on public.products;
create policy p_prod_read on public.products for select
  using ((admin_status = 'active')
         or (select public.is_platform_staff())
         or public.owns_business(business_id));

drop policy if exists p_review_read on public.reviews;
create policy p_review_read on public.reviews for select using (true);

drop policy if exists p_rfq_read on public.rfqs;
create policy p_rfq_read on public.rfqs for select
  using ((admin_status = 'active')
         or (buyer_id = (select auth.uid()))
         or (select public.is_platform_staff()));

/* events' read policy was never modified by 0093 and stays as it is. */
