-- ============================================================================
--  0221 — narrow the reads that expose member privacy and money
--
--  0219 dealt with writes: 62 policies that let any active staff row modify
--  payments, auth config, entitlements and private mail. Reads were left
--  alone on purpose, because over-narrowing a read breaks the admin console
--  in ways that are only discovered by the person who can no longer do their
--  job. This migration takes the subset where the read itself is the risk.
--
--  WHAT IS NARROWED, AND WHY ONLY THIS
--
--  Of the 54 SELECT policies still gated on `is_platform_staff()`, most are
--  operational — businesses, events, courses, posts, teams, the RBAC
--  catalogue. Staff broadly need those, they are largely public or
--  semi-public already, and narrowing them buys privacy nothing while
--  risking a console that renders empty tables. They stay.
--
--  What changes is the material where *reading it* is the harm:
--
--    private mail   conversations, conversation_participants
--    accusations    reports
--    money          payments, coupons and redemptions, subscriptions and
--                   their audit trail and usage, complimentary memberships,
--                   event orders / tickets / payment events, the affiliate
--                   ledger
--    member records user_settings, user_onboarding, entitlement_denials
--
--  This is the distinction every comparable platform draws. Mighty Networks'
--  Network Moderator cannot see member emails or export members; Disciple
--  restricts member export to Manager alone and puts member private messages
--  out of reach of every admin role. For a platform holding contact details
--  for thousands of Andhra Pradesh and Telangana business owners, "any
--  active staff row can read every private conversation" is also a DPDP
--  Act exposure, not only a product concern.
--
--  EVERY NON-STAFF CLAUSE IS PRESERVED
--
--  A member still reads their own payments, their own settings, their own
--  subscription, their own onboarding row. A conversation participant still
--  reads their own thread via can_access_conversation(). An affiliate
--  partner still reads their own conversions and payouts. An event host and
--  event staff still read their own orders and tickets. A reporter still
--  reads the report they filed. Only the staff arm of each policy narrows.
--
--  DELIBERATELY NOT NARROWED HERE
--
--  platform_staff_devices / _sessions / _metrics / _permission_overrides and
--  platform_security_policy hold staff PII (IP addresses, device
--  fingerprints) and deserve the same treatment, but they are read by the
--  staff console's own panels. Narrowing them without exercising that UI
--  risks blanking it for exactly the roles meant to use it. Left for a pass
--  that can be tested against the console.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
--  1. Private mail. moderation.read.
--
--  can_access_conversation() is what gives a participant their own thread and
--  is untouched. Reaching into somebody else's conversation is a moderation
--  act, so it now asks for the moderation permission instead of mere staff
--  membership.
-- ---------------------------------------------------------------------------

drop policy if exists p_conv_read on public.conversations;
create policy p_conv_read on public.conversations for select
  using (
    public.can_access_conversation(id)
    or (select public.has_platform_permission('moderation.read'))
  );

drop policy if exists p_part_read on public.conversation_participants;
create policy p_part_read on public.conversation_participants for select
  using (
    public.can_access_conversation(conversation_id)
    or (select public.has_platform_permission('moderation.read'))
  );

-- A report names a member and makes an accusation. The reporter keeps sight
-- of what they filed.
drop policy if exists p_report_admin_read on public.reports;
create policy p_report_admin_read on public.reports for select
  using (
    reporter_id = (select auth.uid())
    or (select public.has_platform_permission('moderation.read'))
  );

-- ---------------------------------------------------------------------------
--  2. Money. finance.read.
-- ---------------------------------------------------------------------------

drop policy if exists p_payments_read on public.payments;
create policy p_payments_read on public.payments for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_coupons_read on public.billing_coupons;
create policy p_coupons_read on public.billing_coupons for select
  using ((select public.has_platform_permission('finance.read')));

drop policy if exists p_coupon_red_read on public.coupon_redemptions;
create policy p_coupon_red_read on public.coupon_redemptions for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_sub_audit_read on public.subscription_audit_logs;
create policy p_sub_audit_read on public.subscription_audit_logs for select
  using ((select public.has_platform_permission('finance.read')));

drop policy if exists p_usage_read on public.subscription_usage;
create policy p_usage_read on public.subscription_usage for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_subs_own on public.user_subscriptions;
create policy p_subs_own on public.user_subscriptions for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

-- A complimentary membership can be addressed to an email before that person
-- has an account, so the email match stays.
drop policy if exists p_comps_read_own on public.complimentary_memberships;
create policy p_comps_read_own on public.complimentary_memberships for select
  using (
    user_id = (select auth.uid())
    or (
      email is not null
      and lower(email) = lower(coalesce((select auth.jwt() ->> 'email'), ''))
    )
    or (select public.has_platform_permission('finance.read'))
  );

-- Event money. The buyer, the event's own staff and the legacy owner-email
-- check all keep their access.
drop policy if exists p_order_read on public.event_orders;
create policy p_order_read on public.event_orders for select
  using (
    user_id = (select auth.uid())
    or public.is_event_staff(event_id)
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_evpay_read on public.event_payment_events;
create policy p_evpay_read on public.event_payment_events for select
  using (
    (select public.is_platform_admin())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_ticket_read on public.event_tickets;
create policy p_ticket_read on public.event_tickets for select
  using (
    public.owns_event_order(order_id)
    or public.is_event_staff(event_id)
    or (select public.is_platform_admin())
    or (select public.has_platform_permission('finance.read'))
  );

-- Affiliate ledger. A partner keeps sight of their own row throughout.
drop policy if exists p_aff_partners_read on public.affiliate_partners;
create policy p_aff_partners_read on public.affiliate_partners for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_aff_conv_read on public.affiliate_conversions;
create policy p_aff_conv_read on public.affiliate_conversions for select
  using (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_conversions.partner_id
        and p.user_id = (select auth.uid())
    )
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_aff_enroll_read on public.affiliate_enrollments;
create policy p_aff_enroll_read on public.affiliate_enrollments for select
  using (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_enrollments.partner_id
        and p.user_id = (select auth.uid())
    )
    or (select public.has_platform_permission('finance.read'))
  );

drop policy if exists p_aff_payouts_read on public.affiliate_payouts;
create policy p_aff_payouts_read on public.affiliate_payouts for select
  using (
    exists (
      select 1 from public.affiliate_partners p
      where p.id = affiliate_payouts.partner_id
        and p.user_id = (select auth.uid())
    )
    or (select public.has_platform_permission('finance.read'))
  );

-- An active offer is meant to be discoverable by members; only the inactive
-- ones are staff-only.
drop policy if exists p_aff_offers_read on public.affiliate_offers;
create policy p_aff_offers_read on public.affiliate_offers for select
  using (
    active = true
    or (select public.has_platform_permission('finance.read'))
  );

-- ---------------------------------------------------------------------------
--  3. Member records. users.read.
--
--  Both of these tables carry a separate `_own` policy granting the member
--  ALL on their own row, so narrowing the staff-only SELECT policy does not
--  affect anyone reading their own settings or onboarding state.
-- ---------------------------------------------------------------------------

drop policy if exists p_user_settings_staff on public.user_settings;
create policy p_user_settings_staff on public.user_settings for select
  using ((select public.has_platform_permission('users.read')));

drop policy if exists p_user_onboarding_staff on public.user_onboarding;
create policy p_user_onboarding_staff on public.user_onboarding for select
  using ((select public.has_platform_permission('users.read')));

-- What a member was blocked from doing is a record about that member.
drop policy if exists p_denials_read on public.entitlement_denials;
create policy p_denials_read on public.entitlement_denials for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('users.read'))
  );

commit;
