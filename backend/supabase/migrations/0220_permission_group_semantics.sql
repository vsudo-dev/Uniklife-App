-- ============================================================================
--  0220 — write down what permission groups actually are
--
--  No data changes. No policy changes. Nothing is granted or revoked by this
--  migration. It exists because the previous one (0219) nearly made a mistake
--  that the schema gave no warning about, and the next person to read these
--  tables deserves the warning.
--
--  THE TRAP
--
--  There are three tables that look like a live permission-resolution chain:
--
--      platform_permission_groups        -- "finance", "analytics", …
--      platform_permission_group_items   -- group  -> permission
--      platform_role_permission_groups   -- role   -> group
--
--  Read together they suggest that assigning a group to a role grants that
--  role the group's permissions. They do not. `has_platform_permission()`
--  never consults any of them — it reads `platform_role_permissions` and
--  `platform_staff_permission_overrides`, and nothing else.
--
--  It is tempting to "finish" that by teaching the function to resolve
--  groups. That was measured before 0219 shipped and is wrong on two counts.
--
--  First, it would widen silently and broadly: 20+ roles would gain
--  permissions at once — subscription_manager +50 finance keys,
--  analytics_manager +54, content_moderator +41, security_team +35.
--
--  Second, and the actual reason: the groups are not curated permission sets.
--  They are whole-module bundles built from the 23-module x 19-action
--  cross-product in 0029. The `analytics` group is every action on
--  `analytics` + `reports` + `dashboard` — 64 keys, of which 7 are reads and
--  9 are delete/configure/export. The `security` group is every action on
--  `security` + `audit`. Granting "the analytics group" to a role called
--  Analytics Manager would hand it `analytics.delete`, `reports.configure`
--  and `dashboard.suspend`. A bundle that coarse is not a grant unit.
--
--  WHAT THEY ARE FOR
--
--  Groups are an authoring convenience, and they already work. The role
--  builder's `toggleGroup()` (src/components/admin/staff-admin.tsx) ticks a
--  group to bulk-add its keys into the explicit permission set, which is then
--  saved as ordinary `platform_role_permissions` rows. The group is a stamp
--  applied at authoring time, not an indirection consulted at check time — so
--  "what can this role do?" is always answerable from one table, which is the
--  property that makes an audit log trustworthy.
--
--  The one caveat worth keeping in view: because the bundles are so coarse,
--  ticking a group in the role builder grants more than its name suggests.
--  That is a UI-composition problem to fix by curating the groups, not by
--  making them resolve at check time.
-- ============================================================================

begin;

comment on table public.platform_permission_groups is
  'Authoring-time permission bundles for the role builder. NOT consulted by has_platform_permission(). Groups are stamps: the role builder expands a group into explicit platform_role_permissions rows. Bundles are currently whole-module (every action on a module), so they grant more than their name suggests — curate before offering them as one-click role presets. See migration 0220.';

comment on table public.platform_permission_group_items is
  'Membership of a permission group. Read by the admin role builder to bulk-select keys; never read by has_platform_permission(). See migration 0220.';

comment on table public.platform_role_permission_groups is
  'NON-AUTHORITATIVE. Records which group was stamped onto a role by the 0031 seed. Nothing reads this table: not has_platform_permission(), not the admin UI. Its rows also disagree with reality — a role here typically holds only a fraction of the assigned group''s permissions (e.g. analytics_manager holds 10 of 64), and events_manager is stamped with the *learning* group, which is a seeding error. Do not wire this into permission resolution; see the header of migration 0220 for why.';

comment on function public.has_platform_permission(text, uuid) is
  'The single permission check. Resolution order: owner/super_admin short-circuit, then deny overrides, then platform_role_permissions, then grant overrides. Deliberately does NOT resolve permission groups — see migration 0220.';

comment on function public.is_platform_staff(uuid) is
  'Coarse gate: is there an active platform_staff row for this user. No role, no rank, no permission. Correct for "may this person open the admin console" and for read policies; NOT sufficient for writes — 0219 replaced it in 62 write policies with real permission checks. Do not use it to gate a new write policy.';

commit;
