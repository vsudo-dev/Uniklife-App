-- ============================================================================
--  0222 — the staff console's own records
--
--  The last group 0219 and 0221 left on the coarse gate. These five tables
--  hold staff PII rather than member PII — IP addresses, device
--  fingerprints, session histories, per-person performance figures and the
--  security policy itself — and every active staff row could read all of it
--  about every colleague.
--
--  WHY THEY WERE HELD BACK, AND WHAT CHANGED
--
--  0221 left these alone because they back the staff console's own panels,
--  and narrowing them blind risks blanking the UI for exactly the roles
--  meant to use it. That worry is resolved by reading the console instead of
--  guessing: `StaffAdmin()` already refuses to render at all unless the
--  viewer holds `staff.view` / `staff.read`
--  (src/components/admin/staff-admin.tsx:156). Gating these tables on
--  `staff.read` therefore matches the gate that is already on the door —
--  anyone who can open the panel can read what it shows, and anyone who
--  cannot open it loses nothing they could reach.
--
--  `has_platform_permission()` aliases `.read` to `.view`, so a role holding
--  `staff.view` satisfies `staff.read` without needing both rows.
--
--  THE ONE PATH THAT IS NOT THE CONSOLE
--
--  `registerCurrentDevice()` (src/lib/platform-staff-ops.ts:383) runs for
--  every staff member on sign-in, whatever their role, and SELECTs its own
--  device row by fingerprint to decide between update and insert. If that
--  read were gated on `staff.read`, a staffer without it would silently fail
--  the lookup and insert a fresh device row on every single login. So the
--  device and session policies keep a self-clause, mirroring the write
--  policies 0219 gave them.
--
--  Checked before writing this: the permission bootstrap itself
--  (`fetchMyStaffAccess`) reads only platform_staff, platform_permissions
--  and platform_role_permissions. It does not touch any table below, so
--  there is no circular dependency where loading your permissions requires a
--  permission.
-- ============================================================================

begin;

-- Sign-in device registration must keep working for every role, so self-rows
-- stay readable. What narrows is reading a colleague's devices.
drop policy if exists p_staff_devices_read on public.platform_staff_devices;
create policy p_staff_devices_read on public.platform_staff_devices for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('staff.read'))
  );

drop policy if exists p_staff_sessions_read on public.platform_staff_sessions;
create policy p_staff_sessions_read on public.platform_staff_sessions for select
  using (
    user_id = (select auth.uid())
    or (select public.has_platform_permission('staff.read'))
  );

-- Per-person performance figures. Only ever rendered by the console's
-- Analytics panel, which is already behind the staff.read gate.
drop policy if exists p_staff_metrics_read on public.platform_staff_metrics;
create policy p_staff_metrics_read on public.platform_staff_metrics for select
  using ((select public.has_platform_permission('staff.read')));

-- Read by the staff detail modal. `has_platform_permission()` also reads this
-- table, but it is SECURITY DEFINER and so is not subject to this policy —
-- permission resolution is unaffected.
drop policy if exists p_platform_overrides_read on public.platform_staff_permission_overrides;
create policy p_platform_overrides_read on public.platform_staff_permission_overrides for select
  using ((select public.has_platform_permission('staff.read')));

-- The security policy is read by the console's Security panel, so staff.read
-- is the consistent gate; security.read is accepted too, for a security role
-- that has no business in staff administration.
drop policy if exists p_security_policy_read on public.platform_security_policy;
create policy p_security_policy_read on public.platform_security_policy for select
  using (
    (select public.has_platform_permission('security.read'))
    or (select public.has_platform_permission('staff.read'))
  );

commit;
