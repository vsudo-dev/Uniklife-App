-- ============================================================================
--  0050_security_hardening.sql — RLS lockdown for secret-bearing / sensitive
--  admin tables (adversarial security audit remediation).
--
--  Problem: several tables were created with the "any authenticated user = admin"
--  antipattern — policies like `for all to authenticated using (auth.uid() is
--  not null)` or `for select using (true)`. Because the public anon key lets
--  anyone sign up and obtain an authenticated JWT, this exposed provider API
--  keys / secrets and payment data to any logged-in user (and, for one
--  ai_services policy, to anonymous callers).
--
--  Fix: gate these tables behind the platform-staff RBAC helpers that the rest
--  of the admin already uses (see 0028–0031, 0042):
--     • public.is_platform_staff()            — active platform_staff member
--     • public.has_platform_permission(perm)  — fine-grained permission
--
--  Non-breaking rationale:
--   • Every edge function that needs these tables (ai-gateway, comm-gateway,
--     auth-otp, storage, payments-webhook, admin-ops) uses the SERVICE ROLE,
--     which BYPASSES RLS — unaffected.
--   • The admin console reads/writes these tables directly from the browser,
--     but the operator is a platform_staff member, so is_platform_staff() is
--     true for them — the admin UI keeps working.
--   • Regular members never legitimately read provider secrets or other users'
--     payment rows — those paths are the ones we are closing.
--
--  ASSUMPTION: the platform operator(s) have an active row in platform_staff.
--  This is already required for the existing staff / security / analytics admin
--  pages (0028–0031, 0042), so it holds for any working deployment. If an owner
--  relied ONLY on the edge-function email bootstrap (PLATFORM_OWNER_EMAIL) and
--  is NOT in platform_staff, add them there before/with this migration.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- ai_services — holds provider api_key. Previously world/anon readable.
-- CRITICAL: p_ai_services_public_default let ANON read the default row incl.
-- api_key; p_ai_services_read/write let any authenticated user read the key
-- and hijack the provider (base_url / api_key / is_default).
-- ---------------------------------------------------------------------------
drop policy if exists p_ai_services_read on public.ai_services;
drop policy if exists p_ai_services_write on public.ai_services;
drop policy if exists p_ai_services_public_default on public.ai_services;

create policy p_ai_services_staff_read on public.ai_services
  for select to authenticated
  using (public.is_platform_staff());

create policy p_ai_services_staff_write on public.ai_services
  for all to authenticated
  using (public.is_platform_staff() or public.has_platform_permission('ai.write'))
  with check (public.is_platform_staff() or public.has_platform_permission('ai.write'));

-- No anonymous access to provider config at all.
revoke select on public.ai_services from anon;

-- ai_usage_events — was readable by every authenticated user (`... or true`).
drop policy if exists p_ai_usage_read on public.ai_usage_events;
drop policy if exists p_ai_usage_self_read on public.ai_usage_events;

create policy p_ai_usage_self_or_staff_read on public.ai_usage_events
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- comm_providers — holds api_key / api_secret / webhook_secret.
-- comm_logs      — holds recipient email/phone (PII) AND body_preview, which
--                  contains live OTP codes. Any authenticated user could read
--                  another user's OTP from the log and take over the account.
-- comm_templates — message templates; write access let any user inject content
--                  (e.g. phishing links) into transactional/OTP messages.
-- ---------------------------------------------------------------------------
drop policy if exists p_comm_providers_all on public.comm_providers;
create policy p_comm_providers_staff on public.comm_providers
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists p_comm_templates_all on public.comm_templates;
create policy p_comm_templates_staff on public.comm_templates
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists p_comm_logs_all on public.comm_logs;
create policy p_comm_logs_staff on public.comm_logs
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- payment_gateways — holds secret_key / webhook_secret for Razorpay etc.
-- Previously any authenticated user could read the gateway secrets and rewrite
-- the default gateway. Lock the base table to staff only; expose a NON-SECRET
-- view for the checkout flow (which needs vendor + public_key to initialise the
-- payment SDK). NOTE: the browser checkout currently reads the base table
-- directly — point it at payment_gateways_public (see follow-up in the audit
-- report). Until then, non-staff checkout simply falls back to a "manual"
-- gateway (graceful, no crash).
-- ---------------------------------------------------------------------------
drop policy if exists p_gateways_all on public.payment_gateways;
create policy p_gateways_staff on public.payment_gateways
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

create or replace view public.payment_gateways_public as
  select id, vendor, name, enabled, is_default, mode, public_key, merchant_id, sort_order
  from public.payment_gateways
  where enabled = true;

grant select on public.payment_gateways_public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- payments — financial records. Read was `user_id = auth.uid() or auth.uid() is
-- not null` (i.e. every authenticated user could read ALL payments), and write
-- was open to any authenticated user (forge/alter arbitrary payment rows).
-- Tighten to owner-or-staff. Self-service checkout still inserts its own row
-- (user_id = auth.uid()); the webhook uses the service role (bypasses RLS).
-- ---------------------------------------------------------------------------
drop policy if exists p_payments_read on public.payments;
create policy p_payments_read on public.payments
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());

drop policy if exists p_payments_write on public.payments;
create policy p_payments_write on public.payments
  for all to authenticated
  using (user_id = auth.uid() or public.is_platform_staff())
  with check (user_id = auth.uid() or public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- user_subscriptions — write was open to any authenticated user, so a member
-- could edit ANOTHER user's subscription. Restrict writes to the owner (self
-- checkout) or staff (admin comp grants). SELECT left permissive intentionally
-- to avoid breaking plan-badge / entitlement reads (tier is low-sensitivity).
-- ---------------------------------------------------------------------------
drop policy if exists p_subs_write on public.user_subscriptions;
create policy p_subs_write on public.user_subscriptions
  for all to authenticated
  using (user_id = auth.uid() or public.is_platform_staff())
  with check (user_id = auth.uid() or public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- Config-only writes: plans and coupons should not be mutable by regular
-- members (price / discount tampering). Reads stay as-is (public/checkout).
-- ---------------------------------------------------------------------------
drop policy if exists p_plans_write on public.subscription_plans;
create policy p_plans_write on public.subscription_plans
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists p_coupons_write on public.billing_coupons;
create policy p_coupons_write on public.billing_coupons
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- reports (moderation queue) — read was `using (true)` so any authenticated
-- user could enumerate every abuse report (reporter identity, reported
-- subject); update was open so a user could resolve/dismiss reports about their
-- own content. Restrict reads to staff or the report's own author, updates to
-- staff. Reporters keep INSERT (their existing policy from the reports table).
-- ---------------------------------------------------------------------------
drop policy if exists p_report_admin_read on public.reports;
create policy p_report_admin_read on public.reports
  for select to authenticated
  using (public.is_platform_staff() or reporter_id = auth.uid());

drop policy if exists p_report_admin_update on public.reports;
create policy p_report_admin_update on public.reports
  for update to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());
