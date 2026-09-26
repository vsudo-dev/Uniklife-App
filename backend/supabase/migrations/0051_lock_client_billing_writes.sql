-- 0051_lock_client_billing_writes.sql
-- ---------------------------------------------------------------------------
-- Close the free-upgrade hole.
--
-- 0050 tightened `payments` / `user_subscriptions` writes to
-- `user_id = auth.uid() OR is_platform_staff()`. That still let a regular user
-- write THEIR OWN rows — so the browser could insert a payments{status:success}
-- and upsert user_subscriptions{status:active} for itself, granting any paid
-- plan for free (the client checkout did exactly this).
--
-- Grants now flow only through:
--   • the `checkout` edge function (service role) — free/comp grants + pending
--     paid records, with server-authoritative pricing, and
--   • the `payments-webhook` (service role) — the paid grant, after a real
--     signature-verified gateway payment.
-- Both use the service role, which BYPASSES RLS, so revoking the self-write
-- policy does not affect them. Staff keep write access for the admin billing /
-- comp tooling. Regular authenticated users get read-own only.
-- ---------------------------------------------------------------------------

-- payments — remove self-write; staff-only via RLS, edge fns via service role.
drop policy if exists p_payments_write on public.payments;
create policy p_payments_write on public.payments
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- user_subscriptions — remove self-write; staff-only via RLS, edge fns via
-- service role. (Read stays owner-or-staff from 0050.)
drop policy if exists p_subs_write on public.user_subscriptions;
create policy p_subs_write on public.user_subscriptions
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());
