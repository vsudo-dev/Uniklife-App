-- ============================================================================
--  0223 — mark the dangerous permissions, and stop groups handing them out
--
--  THE FOOTGUN
--
--  0220 established that permission groups are authoring-time stamps: the
--  role builder's toggleGroup() expands a group into explicit
--  platform_role_permissions rows. That design is right. The problem is what
--  the groups contain.
--
--  They were built from the 23-module x 19-action cross-product in 0029, so
--  a "group" is every action on a module. The `analytics` group is all 21
--  actions on analytics + reports + dashboard. Ticking it in the role
--  builder — a single click, labelled "Analytics" — grants
--  `analytics.delete`, `reports.configure` and `dashboard.suspend` along
--  with the reads somebody actually wanted.
--
--  WHY THIS IS SAFE TO CHANGE
--
--  Because groups are not resolved at check time (see 0220), editing group
--  membership grants nothing and revokes nothing. No role's effective
--  permissions change by one row. The only thing that changes is what a
--  future click in the role builder produces. This migration therefore has
--  no runtime effect on anyone signed in today.
--
--  WHAT COUNTS AS DANGEROUS
--
--  Irreversible, exfiltrating, or privilege-altering:
--
--    delete      irreversible
--    export      bulk exfiltration of member PII — the DPDP Act concern for
--                a platform holding contact details for thousands of AP/TS
--                business owners
--    configure   changes how the system behaves for everyone
--    transfer    moves ownership of a record
--
--  plus named singles: privilege escalation (permissions.override,
--  roles.write), account punishment (users.ban, users.delete), staff
--  credential reset (staff.reset_password / reset_mfa / force_logout /
--  revoke), money movement (issue_refund, settlement, export_gst) and the
--  break-glass switches (system.critical, demo_data.toggle).
--
--  `suspend` is deliberately NOT dangerous. Suspending a member is routine,
--  reversible moderation work and belongs in a community moderator's normal
--  kit; flagging it would make the flag noise.
--
--  Dangerous keys stay fully grantable — they are simply no longer bundled.
--  You may still tick `analytics.delete` for a role; you now have to mean it.
-- ============================================================================

begin;

alter table public.platform_permissions
  add column if not exists is_dangerous boolean not null default false;

-- Reset first so this migration is idempotent and the rule below is the only
-- thing that decides the flag.
update public.platform_permissions set is_dangerous = false;

update public.platform_permissions
set is_dangerous = true
where split_part(key, '.', 2) in ('delete', 'export', 'configure', 'transfer')
   or key in (
     -- privilege escalation
     'permissions.override', 'roles.write',
     -- account punishment
     'users.ban', 'users.delete',
     -- staff credential reset / eviction
     'staff.reset_password', 'staff.reset_mfa', 'staff.force_logout', 'staff.revoke',
     -- money movement
     'finance.issue_refund', 'payments.issue_refund',
     'finance.settlement', 'payments.settlement',
     'finance.export_gst', 'payments.export_gst',
     -- break glass
     'system.critical', 'demo_data.toggle'
   );

comment on column public.platform_permissions.is_dangerous is
  'Irreversible, exfiltrating or privilege-altering. Excluded from permission-group bundles so a single click in the role builder cannot grant one; must be ticked individually. Rendered with a warning in the role matrix. Set by migration 0223 — edit the rule there rather than flipping rows by hand.';

-- ---------------------------------------------------------------------------
--  Take the dangerous keys out of every bundle.
--
--  read_only_pack is unaffected in practice — it holds only view/read keys,
--  none of which are dangerous — but the delete is written against all
--  groups so the invariant holds for any group added later.
-- ---------------------------------------------------------------------------

delete from public.platform_permission_group_items i
using public.platform_permissions p
where p.id = i.permission_id
  and p.is_dangerous;

commit;
