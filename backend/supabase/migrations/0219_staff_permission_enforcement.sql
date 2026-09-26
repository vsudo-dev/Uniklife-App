-- ============================================================================
--  0219 — staff writes are gated by permission, not by "is staff at all"
--
--  THE PROBLEM
--
--  `is_platform_staff()` answers exactly one question: is there a row in
--  platform_staff for this user with status='active'. No role. No rank. No
--  permission. Yet 122 live RLS policies were written against it, 62 of them
--  write policies covering 58 tables.
--
--  So every permission the platform models — 546 keys, 30 roles, per-staff
--  grant/deny overrides — stopped at the admin console's own nav. At the
--  database, a `read_only` auditor (rank 20, which migration 0031 goes out of
--  its way to strip of every write, delete and export grant) and
--  `platform_owner` (rank 100) were the same principal. Anyone holding an
--  active staff row could PATCH straight past PostgREST into `payments`,
--  `payment_gateways`, `billing_coupons`, `platform_auth_config`,
--  `system_settings`, the entitlement matrix, other members' private
--  `messages`, and the approval tables.
--
--  That last one mattered most: 0217 fixed `decide_approval()` so a failed
--  permission check actually denies. But `platform_approval_actions` still
--  accepted direct inserts from any staff member, so the function it was
--  guarding could simply be stepped around.
--
--  WHAT THIS DOES
--
--  Rewrites those write policies to ask for a real permission. Every clause
--  that is not the staff gate is preserved verbatim — a business owner still
--  edits their own business, a member still deletes their own message, a
--  community admin still moderates their own community. Only the staff arm of
--  each policy narrows.
--
--  Read policies are deliberately untouched. `is_platform_staff()` remains
--  the right question for "may this person see the admin console at all", and
--  63 migrations depend on it; narrowing reads is a separate exercise with a
--  much larger surface.
--
--  WHY IT IS SAFE TO DO NOW
--
--  `has_platform_permission()` short-circuits to true for `platform_owner`
--  and `super_admin`, so the owner cannot be locked out by this migration.
--  And today there is exactly one active staff row — the owner. The only
--  other row is an *invited* `learning_manager` who has not accepted yet.
--  Tightening costs nothing today; the moment that invite is accepted it
--  would have silently handed a learning manager write access to payments,
--  coupons, auth config and private DMs.
--
--  Policies are written in the `(select has_platform_permission('x'))` form
--  so Postgres treats them as an InitPlan and evaluates them once per query
--  rather than once per row — the convention 0057's policy rewriter
--  established.
--
--  DELIBERATELY NOT IN THIS MIGRATION
--
--  `platform_role_permission_groups` is seeded but never read by
--  `has_platform_permission`, so assigning a permission *group* to a role
--  still does nothing. That is left alone on purpose: switching it on would
--  silently widen 20+ roles at once (subscription_manager +50 finance keys,
--  analytics_manager +54, and events_manager is assigned the *learning*
--  group, which looks like a seeding error). Enabling group resolution needs
--  the group contents audited first — it is not a side effect a hardening
--  migration should carry.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. Two permission keys that are checked in code but were never seeded.
--
--  `billing.write` is checked by admin-ops (grant_plan) and `notifications.send`
--  by send-notification. Because neither key existed, `has_platform_permission`
--  could only ever return true for them via the owner/super_admin
--  short-circuit — the fallback key beside them was doing all the work. Seed
--  them so the check means something, and grant them where the matching
--  write key already lives.
-- ---------------------------------------------------------------------------

insert into public.platform_permissions (key, name, description, group_key)
values
  ('billing.write', 'Manage billing', 'Grant plans, adjust subscriptions and billing state for a member.', 'finance'),
  ('notifications.send', 'Send notifications', 'Dispatch push, in-app and broadcast notifications to members.', 'notifications')
on conflict (key) do nothing;

-- billing.write goes to whoever already holds finance.write.
insert into public.platform_role_permissions (role_id, permission_id)
select rp.role_id, (select id from public.platform_permissions where key = 'billing.write')
from public.platform_role_permissions rp
join public.platform_permissions p on p.id = rp.permission_id
where p.key = 'finance.write'
on conflict do nothing;

-- notifications.send goes to whoever already holds notifications.write.
insert into public.platform_role_permissions (role_id, permission_id)
select rp.role_id, (select id from public.platform_permissions where key = 'notifications.send')
from public.platform_role_permissions rp
join public.platform_permissions p on p.id = rp.permission_id
where p.key = 'notifications.write'
on conflict do nothing;

-- ---------------------------------------------------------------------------
--  2. Money. finance.write.
--
--  Payments, gateway credentials, coupons, plans, subscriptions and the
--  affiliate/referral ledgers. The affiliate and referral tables are included
--  because they are payout records — the admin console already files them
--  under Monetization.
-- ---------------------------------------------------------------------------

drop policy if exists p_payments_write on public.payments;
create policy p_payments_write on public.payments for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_gateways_staff on public.payment_gateways;
create policy p_gateways_staff on public.payment_gateways for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_coupons_write on public.billing_coupons;
create policy p_coupons_write on public.billing_coupons for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_plans_write on public.subscription_plans;
create policy p_plans_write on public.subscription_plans for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_usage_write on public.subscription_usage;
create policy p_usage_write on public.subscription_usage for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_subs_write on public.user_subscriptions;
create policy p_subs_write on public.user_subscriptions for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_comps_write_staff on public.complimentary_memberships;
create policy p_comps_write_staff on public.complimentary_memberships for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

-- A member still records their own redemption; only edit/delete is staff work.
drop policy if exists p_coupon_red_insert on public.coupon_redemptions;
create policy p_coupon_red_insert on public.coupon_redemptions for insert
  with check (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.write'))
  );

drop policy if exists p_coupon_red_admin on public.coupon_redemptions;
create policy p_coupon_red_admin on public.coupon_redemptions for update
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_coupon_red_delete on public.coupon_redemptions;
create policy p_coupon_red_delete on public.coupon_redemptions for delete
  using ((select public.has_platform_permission('finance.write')));

-- Already asked for finance.write OR any staff — the OR made it meaningless.
drop policy if exists p_biz_addon_write on public.business_addon_pricing;
create policy p_biz_addon_write on public.business_addon_pricing for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_clicks_staff on public.affiliate_clicks;
create policy p_aff_clicks_staff on public.affiliate_clicks for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_conv_staff on public.affiliate_conversions;
create policy p_aff_conv_staff on public.affiliate_conversions for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_enroll_staff on public.affiliate_enrollments;
create policy p_aff_enroll_staff on public.affiliate_enrollments for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_offers_staff on public.affiliate_offers;
create policy p_aff_offers_staff on public.affiliate_offers for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_partners_staff on public.affiliate_partners;
create policy p_aff_partners_staff on public.affiliate_partners for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_aff_payouts_staff on public.affiliate_payouts;
create policy p_aff_payouts_staff on public.affiliate_payouts for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_referral_codes_staff on public.referral_codes;
create policy p_referral_codes_staff on public.referral_codes for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_referral_earnings_staff on public.referral_earnings;
create policy p_referral_earnings_staff on public.referral_earnings for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_referral_invites_staff on public.referral_invites;
create policy p_referral_invites_staff on public.referral_invites for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

drop policy if exists p_referral_milestones_staff on public.referral_milestones;
create policy p_referral_milestones_staff on public.referral_milestones for all
  using ((select public.has_platform_permission('finance.write')))
  with check ((select public.has_platform_permission('finance.write')));

-- ---------------------------------------------------------------------------
--  3. Platform configuration and the entitlement matrix. settings.configure.
--
--  These decide what every member can do. `platform_features.global_enabled`
--  is the kill-switch that can take whole sections of the product offline,
--  and `user_entitlement_overrides` can hand any single account anything.
-- ---------------------------------------------------------------------------

drop policy if exists p_features_write on public.platform_features;
create policy p_features_write on public.platform_features for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

drop policy if exists level_entitlements_admin on public.level_entitlements;
create policy level_entitlements_admin on public.level_entitlements for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

drop policy if exists p_entitlements_write on public.plan_entitlements;
create policy p_entitlements_write on public.plan_entitlements for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

drop policy if exists p_overrides_write on public.user_entitlement_overrides;
create policy p_overrides_write on public.user_entitlement_overrides for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

drop policy if exists p_user_biz_slots_write on public.user_business_slots;
create policy p_user_biz_slots_write on public.user_business_slots for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

drop policy if exists p_system_settings_staff_write on public.system_settings;
create policy p_system_settings_staff_write on public.system_settings for all
  using ((select public.has_platform_permission('settings.configure')))
  with check ((select public.has_platform_permission('settings.configure')));

-- The two key-scoped settings policies keep their key filter.
drop policy if exists p_system_settings_referral_write on public.system_settings;
create policy p_system_settings_referral_write on public.system_settings for all
  using (key = 'referral_program' and (select public.has_platform_permission('finance.write')))
  with check (key = 'referral_program' and (select public.has_platform_permission('finance.write')));

drop policy if exists p_system_settings_webpush_write on public.system_settings;
create policy p_system_settings_webpush_write on public.system_settings for all
  using (key = 'web_push' and (select public.has_platform_permission('notifications.write')))
  with check (key = 'web_push' and (select public.has_platform_permission('notifications.write')));

-- ---------------------------------------------------------------------------
--  4. Security, approvals and staff session records. security.configure.
--
--  The approval tables are the point of this section. 0217 hardened
--  `decide_approval()`; leaving the tables open to any staff member left the
--  door beside the lock. Both approval functions are SECURITY DEFINER, so
--  they keep working — they run as the definer and are not subject to RLS.
-- ---------------------------------------------------------------------------

-- Already asked for security.configure OR security.write OR any staff.
drop policy if exists p_auth_config_write on public.platform_auth_config;
create policy p_auth_config_write on public.platform_auth_config for all
  using (
    (select public.has_platform_permission('security.configure'))
    or (select public.has_platform_permission('security.write'))
  )
  with check (
    (select public.has_platform_permission('security.configure'))
    or (select public.has_platform_permission('security.write'))
  );

drop policy if exists p_approval_req_write on public.platform_approval_requests;
create policy p_approval_req_write on public.platform_approval_requests for all
  using ((select public.has_platform_permission('security.configure')))
  with check ((select public.has_platform_permission('security.configure')));

drop policy if exists p_approval_act_write on public.platform_approval_actions;
create policy p_approval_act_write on public.platform_approval_actions for all
  using ((select public.has_platform_permission('security.configure')))
  with check ((select public.has_platform_permission('security.configure')));

-- Staff register their own device on sign-in (registerCurrentDevice writes this
-- table directly from the client), so self-rows must stay writable. What the
-- old policy also allowed, and this does not, is editing somebody *else's*
-- device and session records.
drop policy if exists p_staff_devices_write on public.platform_staff_devices;
create policy p_staff_devices_write on public.platform_staff_devices for all
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('security.configure'))
  )
  with check (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('security.configure'))
  );

drop policy if exists p_staff_sessions_write on public.platform_staff_sessions;
create policy p_staff_sessions_write on public.platform_staff_sessions for all
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('security.configure'))
  )
  with check (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('security.configure'))
  );

-- ---------------------------------------------------------------------------
--  5. Audit log. Append-only, and always attributed.
--
--  The old check allowed `actor_id is null`, which let a staff member file an
--  unattributed audit row. There is no legitimate caller for that: the client
--  helper always stamps the actor, and `write_audit_log()` is SECURITY DEFINER
--  so it bypasses RLS entirely. There is deliberately still no UPDATE or
--  DELETE policy — rollback goes through `rollback_audit_log()`.
-- ---------------------------------------------------------------------------

drop policy if exists p_audit_logs_staff_insert on public.audit_logs;
create policy p_audit_logs_staff_insert on public.audit_logs for insert
  with check (
    (select public.is_platform_staff())
    and actor_id = (select auth.uid())
  );

-- ---------------------------------------------------------------------------
--  6. Member data and moderation. users.write / moderation.write.
--
--  `messages` is private direct mail between two members. Staff reach into it
--  only to moderate, so it asks for the moderation permission rather than
--  membership of the staff table.
-- ---------------------------------------------------------------------------

drop policy if exists p_profiles_staff_update on public.profiles;
create policy p_profiles_staff_update on public.profiles for update
  using ((select public.has_platform_permission('users.write')))
  with check ((select public.has_platform_permission('users.write')));

drop policy if exists p_import_jobs_staff on public.user_import_jobs;
create policy p_import_jobs_staff on public.user_import_jobs for all
  using ((select public.has_platform_permission('users.write')))
  with check ((select public.has_platform_permission('users.write')));

drop policy if exists p_import_errors_staff on public.user_import_errors;
create policy p_import_errors_staff on public.user_import_errors for all
  using ((select public.has_platform_permission('users.write')))
  with check ((select public.has_platform_permission('users.write')));

drop policy if exists p_msg_delete on public.messages;
create policy p_msg_delete on public.messages for delete
  using (
    sender_id = (select auth.uid())
    or (select public.has_platform_permission('moderation.write'))
  );

drop policy if exists p_msg_update on public.messages;
create policy p_msg_update on public.messages for update
  using (
    sender_id = (select auth.uid())
    or (select public.has_platform_permission('moderation.write'))
  )
  with check (
    sender_id = (select auth.uid())
    or (select public.has_platform_permission('moderation.write'))
  );

drop policy if exists p_post_staff_update on public.posts;
create policy p_post_staff_update on public.posts for update
  using ((select public.has_platform_permission('moderation.write')))
  with check ((select public.has_platform_permission('moderation.write')));

drop policy if exists p_report_admin_update on public.reports;
create policy p_report_admin_update on public.reports for update
  using ((select public.has_platform_permission('moderation.write')))
  with check ((select public.has_platform_permission('moderation.write')));

-- Author and community admin keep their existing rights untouched.
drop policy if exists p_cmsg_delete on public.community_messages;
create policy p_cmsg_delete on public.community_messages for delete
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.community_channels ch
      where ch.id = community_messages.channel_id
        and public.is_community_admin(ch.community_id)
    )
    or (select public.has_platform_permission('moderation.write'))
  );

drop policy if exists p_disc_delete_mod on public.discussions;
create policy p_disc_delete_mod on public.discussions for delete
  using (
    author_id = (select auth.uid())
    or public.is_community_admin(community_id)
    or (select public.has_platform_permission('moderation.write'))
  );

drop policy if exists p_drep_delete_mod on public.discussion_replies;
create policy p_drep_delete_mod on public.discussion_replies for delete
  using (
    author_id = (select auth.uid())
    or exists (
      select 1 from public.discussions d
      where d.id = discussion_replies.discussion_id
        and public.is_community_admin(d.community_id)
    )
    or (select public.has_platform_permission('moderation.write'))
  );

-- ---------------------------------------------------------------------------
--  7. Businesses. businesses.write.
--
--  Owner, business admin and business manager clauses are preserved exactly.
-- ---------------------------------------------------------------------------

drop policy if exists p_biz_insert on public.businesses;
create policy p_biz_insert on public.businesses for insert
  with check (
    owner_id = (select auth.uid())
    and (
      public.can_create_business((select auth.uid()))
      or (select public.has_platform_permission('businesses.write'))
    )
  );

drop policy if exists p_biz_update on public.businesses;
create policy p_biz_update on public.businesses for update
  using (
    owner_id = (select auth.uid())
    or public.is_business_manager(id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  )
  with check (
    owner_id = (select auth.uid())
    or public.is_business_manager(id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  );

drop policy if exists p_biz_delete on public.businesses;
create policy p_biz_delete on public.businesses for delete
  using (
    owner_id = (select auth.uid())
    or (select public.has_platform_permission('businesses.write'))
  );

drop policy if exists p_biz_members_insert on public.business_members;
create policy p_biz_members_insert on public.business_members for insert
  with check (
    user_id = (select auth.uid())
    or public.is_business_admin(business_id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  );

drop policy if exists p_biz_members_update on public.business_members;
create policy p_biz_members_update on public.business_members for update
  using (
    public.is_business_admin(business_id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  )
  with check (
    public.is_business_admin(business_id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  );

drop policy if exists p_biz_members_delete on public.business_members;
create policy p_biz_members_delete on public.business_members for delete
  using (
    user_id = (select auth.uid())
    or public.is_business_admin(business_id, (select auth.uid()))
    or (select public.has_platform_permission('businesses.write'))
  );

drop policy if exists p_biz_followers_write on public.business_followers;
create policy p_biz_followers_write on public.business_followers for all
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('businesses.write'))
  )
  with check (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('businesses.write'))
  );

-- ---------------------------------------------------------------------------
--  8. Communities, learning, events and content.
-- ---------------------------------------------------------------------------

drop policy if exists p_comm_staff on public.communities;
create policy p_comm_staff on public.communities for all
  using ((select public.has_platform_permission('communities.write')))
  with check ((select public.has_platform_permission('communities.write')));

-- A course author keeps their own course.
drop policy if exists p_course_write on public.courses;
create policy p_course_write on public.courses for all
  using (
    author_id = (select auth.uid())
    or (select public.has_platform_permission('learning.write'))
  )
  with check (
    author_id = (select auth.uid())
    or (select public.has_platform_permission('learning.write'))
  );

-- `is_platform_admin()` is the legacy hardcoded owner-email check. Kept so the
-- owner's existing path is undisturbed; it grants nobody else.
drop policy if exists p_event_insert on public.events;
create policy p_event_insert on public.events for insert
  with check (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_event_update on public.events;
create policy p_event_update on public.events for update
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_event_delete on public.events;
create policy p_event_delete on public.events for delete
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_occ_write on public.event_occurrences;
create policy p_occ_write on public.event_occurrences for all
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_tt_write on public.event_ticket_types;
create policy p_tt_write on public.event_ticket_types for all
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_event_staff_write on public.event_staff;
create policy p_event_staff_write on public.event_staff for all
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  )
  with check (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

-- Attendee, event host and community admin all keep their existing rights.
drop policy if exists p_evreg_delete on public.event_registrations;
create policy p_evreg_delete on public.event_registrations for delete
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.events e
      where e.id = event_registrations.event_id
        and e.host_id = (select auth.uid())
        and e.deleted_at is null
    )
    or exists (
      select 1 from public.events e
      where e.id = event_registrations.event_id
        and e.community_id is not null
        and public.is_community_admin(e.community_id)
        and e.deleted_at is null
    )
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('events.write'))
  );

drop policy if exists p_cms_write_staff on public.cms_documents;
create policy p_cms_write_staff on public.cms_documents for all
  using ((select public.has_platform_permission('cms.write')))
  with check ((select public.has_platform_permission('cms.write')));

drop policy if exists p_comm_logs_staff on public.comm_logs;
create policy p_comm_logs_staff on public.comm_logs for all
  using ((select public.has_platform_permission('communications.write')))
  with check ((select public.has_platform_permission('communications.write')));

drop policy if exists p_comm_providers_staff on public.comm_providers;
create policy p_comm_providers_staff on public.comm_providers for all
  using ((select public.has_platform_permission('communications.write')))
  with check ((select public.has_platform_permission('communications.write')));

drop policy if exists p_comm_templates_staff on public.comm_templates;
create policy p_comm_templates_staff on public.comm_templates for all
  using ((select public.has_platform_permission('communications.write')))
  with check ((select public.has_platform_permission('communications.write')));

drop policy if exists p_comm_events_staff on public.comm_events;
create policy p_comm_events_staff on public.comm_events for all
  using ((select public.has_platform_permission('communications.write')))
  with check ((select public.has_platform_permission('communications.write')));

drop policy if exists p_comm_variables_staff on public.comm_variables;
create policy p_comm_variables_staff on public.comm_variables for all
  using ((select public.has_platform_permission('communications.write')))
  with check ((select public.has_platform_permission('communications.write')));

-- Already asked for ai.write OR any staff.
drop policy if exists p_ai_services_staff_write on public.ai_services;
create policy p_ai_services_staff_write on public.ai_services for all
  using ((select public.has_platform_permission('ai.write')))
  with check ((select public.has_platform_permission('ai.write')));

commit;
