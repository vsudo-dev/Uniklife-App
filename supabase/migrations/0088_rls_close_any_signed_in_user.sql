/* ============================================================================
   Close the "any signed-in user" RLS hole.

   Found while chasing a reported bug: the sidebar badge said MAX while Billing &
   plan said "Pro · ₹499/mo" for the same account. The badge was right. The billing
   page was reading SOMEBODY ELSE'S subscription row, because:

     p_subs_own  SELECT  USING ((user_id = auth.uid()) OR (auth.uid() IS NOT NULL))

   The second clause makes the first meaningless — it is true for every signed-in
   user — so user_subscriptions was world-readable to any logged-in account, and the
   billing page simply rendered the first row it got back. That is a private-data
   leak (plan, price, billing period, coupon, gateway) and it is why the two numbers
   disagreed.

   The same `OR auth.uid() IS NOT NULL` appeared on nine policies, six of them ALL
   rather than SELECT, which makes them write escalations rather than leaks:

     complimentary_memberships  any user could grant themselves a Max comp
     courses                    any user could edit or delete any course
     cms_documents              any user could rewrite the legal pages
     coupon_redemptions         any user could forge or delete redemptions
     system_settings (x2)       any user could change feed_promo, or mobile_app —
                                which carries maintenance mode and force-update, so
                                one account could take the app down for everyone

   Every replacement below keeps the legitimate path working: owners keep their own
   rows, staff keep everything through is_platform_staff(), and the service role is
   unaffected (it bypasses RLS), so the admin console and edge functions are
   untouched.

   Each policy is dropped by name before being recreated so this migration is
   re-runnable.
   ============================================================================ */

/* ---- user_subscriptions: the leak behind the reported bug ---------------- */

drop policy if exists p_subs_own on public.user_subscriptions;
create policy p_subs_own on public.user_subscriptions
  for select using (
    user_id = (select auth.uid())
    or (select public.is_platform_staff())
  );

/* ---- complimentary_memberships: was ALL to any signed-in user ----------- */

drop policy if exists p_comps_all on public.complimentary_memberships;

-- Read your own grant (matched by id or by the email it was issued to, since a comp
-- can be granted before the account exists).
drop policy if exists p_comps_read_own on public.complimentary_memberships;
create policy p_comps_read_own on public.complimentary_memberships
  for select using (
    user_id = (select auth.uid())
    or (
      -- Email comes from the JWT, NOT from auth.users. A first version selected
      -- from auth.users here, which the `authenticated` role cannot read — so the
      -- policy raised "permission denied for table users" and every read of this
      -- table threw for normal users instead of returning their own row.
      email is not null
      and lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
    or (select public.is_platform_staff())
  );

-- Granting a plan is a staff action. Nothing a user does should reach this table.
drop policy if exists p_comps_write_staff on public.complimentary_memberships;
create policy p_comps_write_staff on public.complimentary_memberships
  for all using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

/* ---- coupon_redemptions: users may record and read their own ------------ */

drop policy if exists p_coupon_red_all on public.coupon_redemptions;
drop policy if exists p_coupon_red_read on public.coupon_redemptions;
create policy p_coupon_red_read on public.coupon_redemptions
  for select using (
    user_id = (select auth.uid()) or (select public.is_platform_staff())
  );
drop policy if exists p_coupon_red_insert on public.coupon_redemptions;
create policy p_coupon_red_insert on public.coupon_redemptions
  for insert with check (
    user_id = (select auth.uid()) or (select public.is_platform_staff())
  );
-- Deliberately no user UPDATE/DELETE: a redemption is a historical fact, and
-- letting the redeemer edit it is how a single-use coupon becomes infinite.
drop policy if exists p_coupon_red_admin on public.coupon_redemptions;
create policy p_coupon_red_admin on public.coupon_redemptions
  for update using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));
drop policy if exists p_coupon_red_delete on public.coupon_redemptions;
create policy p_coupon_red_delete on public.coupon_redemptions
  for delete using ((select public.is_platform_staff()));

/* ---- courses: author or staff writes; drafts stop being public ---------- */

drop policy if exists p_course_write on public.courses;
create policy p_course_write on public.courses
  for all using (
    author_id = (select auth.uid()) or (select public.is_platform_staff())
  )
  with check (
    author_id = (select auth.uid()) or (select public.is_platform_staff())
  );

drop policy if exists p_course_read on public.courses;
create policy p_course_read on public.courses
  -- Published is public (the pricing/learning pages are read without a session).
  -- The old `OR auth.uid() IS NOT NULL` also exposed every draft and archived
  -- course to any signed-in user.
  for select using (
    status = 'published'
    or author_id = (select auth.uid())
    or (select public.is_platform_staff())
  );

/* ---- cms_documents: staff-only writes ---------------------------------- */

drop policy if exists p_cms_auth_write on public.cms_documents;
drop policy if exists p_cms_write_staff on public.cms_documents;
create policy p_cms_write_staff on public.cms_documents
  for all using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

/* ---- system_settings: staff-only writes -------------------------------- */

drop policy if exists p_system_settings_feed_promo_write on public.system_settings;
drop policy if exists p_system_settings_mobile_write on public.system_settings;

drop policy if exists p_system_settings_staff_write on public.system_settings;
create policy p_system_settings_staff_write on public.system_settings
  for all using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));
