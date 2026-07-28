/* ============================================================================
   Deleting something left it on screen for the person who deleted it.

   REPORTED: an event deleted in the mobile app is still there. Two separate
   causes, and the second turned out to affect every soft-deleting table.

   ---------------------------------------------------------------------------
   1. A "FOR ALL" policy also grants SELECT
   ---------------------------------------------------------------------------

   events has a correct read policy — p_event_read requires deleted_at IS NULL,
   so a deleted event is invisible. But p_event_write is FOR ALL, and FOR ALL
   includes SELECT. Its USING clause only asks "are you the host", with no
   deleted_at test. Policies are OR'd, so the host matched the write policy and
   kept reading their own deleted event. Measured on production: after a soft
   delete, another member saw 0 rows and anon saw 0 rows, while the host still
   saw 1 — and the host is exactly who is looking straight after pressing Delete.

   The same shape exists on all eight tables that soft-delete: communities,
   courses, events, organizations, posts, products, reviews and rfqs.

   Each FOR ALL policy is replaced by explicit INSERT, UPDATE and DELETE policies
   carrying the identical expressions, so write access is completely unchanged
   and SELECT is decided only by the read policy. Where a FOR ALL policy had no
   WITH CHECK, Postgres was using its USING expression for the check, so that is
   what the new INSERT/UPDATE policies use — preserving current behaviour rather
   than inventing a rule.

   ---------------------------------------------------------------------------
   2. Seven of the eight read policies never checked deleted_at at all
   ---------------------------------------------------------------------------

   Only events tested it. On the other seven, a soft-deleted row was readable by
   everyone, and stayed out of sight purely because some queries happened to add
   .is("deleted_at", null) by hand. Four places in the mobile client do; the rest
   do not. That is a rule enforced by remembering, which is not a rule.

   deleted_at IS NULL is now part of every one of those read policies, so a
   deleted row is gone for every caller and every query, whether or not it
   remembered to filter. Nothing in either client reads deleted rows on purpose —
   moderation works off admin_status, which is untouched.

   ---------------------------------------------------------------------------
   The trap this had to avoid
   ---------------------------------------------------------------------------

   deleteEventRemote soft-deleted the row and then asked for it back with
   .select("id"), treating an empty result as failure and falling through to a
   HARD delete. Since p_event_read already hid the row, that only worked because
   p_event_write granted SELECT as a side effect. Removing SELECT here — with
   that client code still in place — would have silently converted every event
   deletion into permanent destruction. Both clients were changed first to count
   affected rows instead of reading the row back; this migration is safe only
   alongside that change.
   ============================================================================ */

/* ---- 1. Write policies stop granting SELECT ----------------------------- */

/* communities */
drop policy if exists p_comm_write on public.communities;
create policy p_comm_write_ins on public.communities for insert
  with check (owner_id = (select auth.uid()));
create policy p_comm_write_upd on public.communities for update
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy p_comm_write_del on public.communities for delete
  using (owner_id = (select auth.uid()));

/* courses */
drop policy if exists p_course_write on public.courses;
create policy p_course_write_ins on public.courses for insert
  with check ((author_id = (select auth.uid())) or (select public.is_platform_staff()));
create policy p_course_write_upd on public.courses for update
  using ((author_id = (select auth.uid())) or (select public.is_platform_staff()))
  with check ((author_id = (select auth.uid())) or (select public.is_platform_staff()));
create policy p_course_write_del on public.courses for delete
  using ((author_id = (select auth.uid())) or (select public.is_platform_staff()));

/* events */
drop policy if exists p_event_write on public.events;
create policy p_event_write_ins on public.events for insert
  with check (
    (host_id = (select auth.uid()))
    or ((community_id is not null) and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  );
create policy p_event_write_upd on public.events for update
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
create policy p_event_write_del on public.events for delete
  using (
    (host_id = (select auth.uid()))
    or ((community_id is not null) and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  );

/* organizations — the original had no WITH CHECK, so USING served as both. */
drop policy if exists p_org_write on public.organizations;
create policy p_org_write_ins on public.organizations for insert
  with check (exists (
    select 1 from public.organization_members m
     where m.organization_id = organizations.id
       and m.user_id = (select auth.uid())
       and m.role = any (array['owner'::public.org_role, 'admin'::public.org_role])
  ));
create policy p_org_write_upd on public.organizations for update
  using (exists (
    select 1 from public.organization_members m
     where m.organization_id = organizations.id
       and m.user_id = (select auth.uid())
       and m.role = any (array['owner'::public.org_role, 'admin'::public.org_role])
  ));
create policy p_org_write_del on public.organizations for delete
  using (exists (
    select 1 from public.organization_members m
     where m.organization_id = organizations.id
       and m.user_id = (select auth.uid())
       and m.role = any (array['owner'::public.org_role, 'admin'::public.org_role])
  ));

/* posts */
drop policy if exists p_post_write on public.posts;
create policy p_post_write_ins on public.posts for insert
  with check ((author_id = (select auth.uid()))
              and ((business_id is null) or public.is_business_manager(business_id)));
create policy p_post_write_upd on public.posts for update
  using ((author_id = (select auth.uid()))
         and ((business_id is null) or public.is_business_manager(business_id)))
  with check ((author_id = (select auth.uid()))
              and ((business_id is null) or public.is_business_manager(business_id)));
create policy p_post_write_del on public.posts for delete
  using ((author_id = (select auth.uid()))
         and ((business_id is null) or public.is_business_manager(business_id)));

/* products */
drop policy if exists p_prod_write on public.products;
create policy p_prod_write_ins on public.products for insert
  with check (public.owns_business(business_id));
create policy p_prod_write_upd on public.products for update
  using (public.owns_business(business_id))
  with check (public.owns_business(business_id));
create policy p_prod_write_del on public.products for delete
  using (public.owns_business(business_id));

/* reviews */
drop policy if exists p_review_write on public.reviews;
create policy p_review_write_upd on public.reviews for update
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy p_review_write_del on public.reviews for delete
  using (author_id = (select auth.uid()));
/* No INSERT here on purpose: reviews already has its own p_review_insert. */

/* rfqs */
drop policy if exists p_rfq_write on public.rfqs;
create policy p_rfq_write_ins on public.rfqs for insert
  with check (buyer_id = (select auth.uid()));
create policy p_rfq_write_upd on public.rfqs for update
  using (buyer_id = (select auth.uid()))
  with check (buyer_id = (select auth.uid()));
create policy p_rfq_write_del on public.rfqs for delete
  using (buyer_id = (select auth.uid()));

/* ---- 2. Read policies hide soft-deleted rows ---------------------------- */

drop policy if exists p_comm_read on public.communities;
create policy p_comm_read on public.communities for select
  using (deleted_at is null);

drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses for select
  using (
    deleted_at is null
    and ((status = 'published')
         or (author_id = (select auth.uid()))
         or (select public.is_platform_staff()))
  );

drop policy if exists p_org_read on public.organizations;
create policy p_org_read on public.organizations for select
  using (deleted_at is null and public.is_org_member(id));

drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts for select
  using (
    deleted_at is null
    and ((admin_status = 'active')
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
  using (
    deleted_at is null
    and ((admin_status = 'active')
         or (select public.is_platform_staff())
         or public.owns_business(business_id))
  );

drop policy if exists p_review_read on public.reviews;
create policy p_review_read on public.reviews for select
  using (deleted_at is null);

drop policy if exists p_rfq_read on public.rfqs;
create policy p_rfq_read on public.rfqs for select
  using (
    deleted_at is null
    and ((admin_status = 'active')
         or (buyer_id = (select auth.uid()))
         or (select public.is_platform_staff()))
  );

/* events already tested deleted_at — left exactly as it was. */
