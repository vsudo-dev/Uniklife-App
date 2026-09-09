-- ============================================================================
--  0031_rbac_enterprise_packs.sql
--  §21–29: Finance / AI / Support packs, permission groups, custom role
--  metadata (icon, color, dashboard, department, restrictions),
--  recommended default roles, enterprise hierarchy helpers.
--
--  Hierarchy: Platform → Department → Team → Role → Permission Group
--             → Individual overrides (platform_staff_permission_overrides)
-- ============================================================================

-- Role presentation + restrictions -----------------------------------------
alter table platform_roles
  add column if not exists icon text not null default 'shield',
  add column if not exists color text not null default '#2563EB',
  add column if not exists default_dashboard text not null default '/admin',
  add column if not exists department_id uuid references platform_departments(id) on delete set null,
  add column if not exists restrictions jsonb not null default '{}'::jsonb;
  -- restrictions e.g. { "can_export": false, "can_delete": false, "ip_allowlist": [] }

-- Permission groups (enterprise middle layer) ------------------------------
create table if not exists platform_permission_groups (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text not null default '',
  icon        text not null default 'layers',
  color       text not null default '#64748B',
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists platform_permission_group_items (
  group_id      uuid not null references platform_permission_groups(id) on delete cascade,
  permission_id uuid not null references platform_permissions(id) on delete cascade,
  primary key (group_id, permission_id)
);

create table if not exists platform_role_permission_groups (
  role_id  uuid not null references platform_roles(id) on delete cascade,
  group_id uuid not null references platform_permission_groups(id) on delete cascade,
  primary key (role_id, group_id)
);

-- Seed permission groups ---------------------------------------------------
insert into platform_permission_groups (key, name, description, icon, color, sort_order) values
  ('finance', 'Finance', 'Revenue, refunds, GST, settlements — highly restricted', 'wallet', '#059669', 10),
  ('ai', 'AI', 'AI usage, models, costs and prompt library', 'sparkles', '#7C3AED', 20),
  ('support', 'Support', 'Tickets, chat, email, knowledge base', 'life-buoy', '#0891B2', 30),
  ('marketplace', 'Marketplace', 'Products, RFQs, sellers', 'store', '#F59E0B', 40),
  ('communities', 'Communities', 'Communities and moderation', 'users', '#10B981', 50),
  ('content', 'Content', 'CMS, media, publishing', 'file-text', '#EC4899', 60),
  ('learning', 'Learning', 'Courses and curriculum', 'graduation-cap', '#6366F1', 70),
  ('security', 'Security', 'Security, audit, devices', 'shield', '#DC2626', 80),
  ('analytics', 'Analytics', 'Analytics and reports', 'bar-chart', '#0EA5E9', 90),
  ('staff', 'Staff & roles', 'Staff directory and RBAC', 'user-cog', '#475569', 100),
  ('platform', 'Platform', 'Core platform modules', 'layout', '#2563EB', 5),
  ('read_only_pack', 'Read only pack', 'View-only modules for auditors', 'eye', '#94A3B8', 110)
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon,
  color = excluded.color,
  sort_order = excluded.sort_order;

-- §21 Finance permissions (granular keys) ----------------------------------
insert into platform_permissions (key, name, description, group_key) values
  ('finance.view_revenue', 'View revenue', 'View platform revenue dashboards', 'finance'),
  ('finance.issue_refund', 'Issue refund', 'Issue customer refunds', 'finance'),
  ('finance.view_payments', 'View payments', 'View payment transactions', 'finance'),
  ('finance.export_gst', 'Export GST', 'Export GST reports', 'finance'),
  ('finance.invoices', 'Invoices', 'Manage invoices', 'finance'),
  ('finance.taxes', 'Taxes', 'Tax configuration and reports', 'finance'),
  ('finance.settlement', 'Settlement', 'Payouts and settlements', 'finance'),
  ('payments.view_revenue', 'View revenue', 'Alias revenue view', 'payments'),
  ('payments.issue_refund', 'Issue refund', 'Alias refund', 'payments'),
  ('payments.export_gst', 'Export GST', 'Alias GST export', 'payments'),
  ('payments.invoices', 'Invoices', 'Alias invoices', 'payments'),
  ('payments.taxes', 'Taxes', 'Alias taxes', 'payments'),
  ('payments.settlement', 'Settlement', 'Alias settlement', 'payments')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  group_key = excluded.group_key;

-- §22 AI permissions -------------------------------------------------------
insert into platform_permissions (key, name, description, group_key) values
  ('ai.use', 'Use AI', 'Use Unik AI features', 'ai'),
  ('ai.manage', 'Manage AI', 'Manage AI providers and routing', 'ai'),
  ('ai.prompt_library', 'Prompt library', 'Manage prompt library', 'ai'),
  ('ai.analytics', 'AI analytics', 'View AI usage analytics', 'ai'),
  ('ai.cost', 'AI cost', 'View AI spend and budgets', 'ai'),
  ('ai.settings', 'AI settings', 'AI platform settings', 'ai'),
  ('ai.model_management', 'Model management', 'Add/remove models', 'ai')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  group_key = excluded.group_key;

-- §23 Support permissions --------------------------------------------------
insert into platform_permissions (key, name, description, group_key) values
  ('support.tickets', 'Tickets', 'Handle support tickets', 'support'),
  ('support.chat', 'Chat', 'Live chat support', 'support'),
  ('support.email', 'Email', 'Email support tools', 'support'),
  ('support.calls', 'Calls', 'Call centre tools', 'support'),
  ('support.knowledge_base', 'Knowledge base', 'Manage KB articles', 'support'),
  ('support.macros', 'Macros', 'Support macros / canned replies', 'support'),
  ('support.escalations', 'Escalations', 'Escalate tickets', 'support')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  group_key = excluded.group_key;

-- Attach permissions to groups ---------------------------------------------
insert into platform_permission_group_items (group_id, permission_id)
select g.id, p.id
from platform_permission_groups g
join platform_permissions p on (
  (g.key = 'finance' and (p.group_key in ('finance','payments','subscriptions') or p.key like 'finance.%' or p.key like 'payments.%'))
  or (g.key = 'ai' and (p.group_key = 'ai' or p.key like 'ai.%'))
  or (g.key = 'support' and (p.group_key = 'support' or p.key like 'support.%'))
  or (g.key = 'marketplace' and (p.group_key = 'marketplace' or p.key like 'marketplace.%' or p.key like 'businesses.%'))
  or (g.key = 'communities' and (p.group_key in ('communities','moderation') or p.key like 'communities.%' or p.key like 'moderation.%'))
  or (g.key = 'content' and (p.group_key in ('content','media') or p.key like 'content.%' or p.key like 'media.%' or p.key in ('cms.read','cms.write','seo.read','seo.write','feed_promo.read','feed_promo.write')))
  or (g.key = 'learning' and (p.group_key in ('learning','events') or p.key like 'learning.%' or p.key like 'events.%'))
  or (g.key = 'security' and (p.group_key in ('security','audit') or p.key like 'security.%' or p.key like 'audit.%' or p.key = 'logs.read'))
  or (g.key = 'analytics' and (p.group_key in ('analytics','reports','dashboard') or p.key like 'analytics.%' or p.key like 'reports.%'))
  or (g.key = 'staff' and (p.group_key = 'staff' or p.key like 'staff.%' or p.key like 'roles.%' or p.key = 'permissions.override'))
  or (g.key = 'platform' and p.key in ('admin.access','overview.read','dashboard.view','users.view','users.read'))
  or (g.key = 'read_only_pack' and p.key like '%.view')
)
on conflict do nothing;

-- Recommended default roles (§ list) ---------------------------------------
insert into platform_roles (key, name, description, rank, is_system, is_template, template_key, icon, color, default_dashboard) values
  ('platform_owner', 'Platform Owner', 'Ultimate control of Uniklife.', 100, true, true, 'super_admin', 'crown', '#DC2626', '/admin'),
  ('super_admin', 'Super Admin', 'Only unrestricted operational role (with Owner).', 95, true, true, 'super_admin', 'shield', '#B91C1C', '/admin'),
  ('platform_admin', 'Platform Admin', 'Broad platform operations.', 90, true, true, 'platform_admin', 'gauge', '#2563EB', '/admin'),
  ('operations_admin', 'Operations Admin', 'Cross-module operations leadership.', 82, true, true, 'support', 'briefcase', '#0F766E', '/admin'),
  ('operations_manager', 'Operations Manager', 'Day-to-day ops execution.', 80, true, true, 'support', 'briefcase', '#0D9488', '/admin'),
  ('support_manager', 'Support Manager', 'Owns support team, escalations and macros.', 60, true, true, 'support', 'headset', '#0891B2', '/admin/support'),
  ('support_executive', 'Support Executive', 'Tickets and member assistance.', 55, true, true, 'support', 'message-circle', '#06B6D4', '/admin/support'),
  ('community_manager', 'Community Manager', 'Communities health and growth.', 70, true, true, 'community', 'users', '#10B981', '/admin/communities'),
  ('community_moderator', 'Community Moderator', 'Posts, comments, member safety.', 60, true, true, 'community', 'shield', '#34D399', '/admin/moderation'),
  ('marketplace_manager', 'Marketplace Manager', 'Products, categories, RFQs, sellers.', 72, true, true, 'marketplace', 'store', '#F59E0B', '/admin/marketplace'),
  ('marketplace_moderator', 'Marketplace Moderator', 'Approve/suspend listings.', 68, true, false, null, 'tag', '#FBBF24', '/admin/marketplace'),
  ('learning_manager', 'Learning Manager', 'Courses and curriculum.', 70, true, true, 'learning', 'graduation-cap', '#6366F1', '/admin/learning'),
  ('content_moderator', 'Content Moderator', 'Moderate posts and media.', 68, true, false, null, 'file-text', '#EC4899', '/admin/cms'),
  ('content_manager', 'Content Manager', 'CMS, media, publish workflows.', 72, true, true, 'content', 'pen-line', '#DB2777', '/admin/cms'),
  ('verification_officer', 'Verification Officer', 'Business and KYC verification.', 65, true, false, null, 'badge-check', '#059669', '/admin/businesses'),
  ('verification_team', 'Verification Team', 'Verification team access.', 65, true, false, null, 'badge-check', '#047857', '/admin/businesses'),
  ('finance_manager', 'Finance Manager', 'Revenue, refunds, GST — highly restricted.', 70, true, true, 'finance', 'wallet', '#059669', '/admin/finance'),
  ('subscription_manager', 'Subscription Manager', 'Plans, comps, coupons.', 68, true, true, 'finance', 'credit-card', '#10B981', '/admin/finance'),
  ('analytics_manager', 'Analytics Manager', 'Analytics and reporting.', 58, true, true, 'analytics', 'bar-chart-3', '#0EA5E9', '/admin/analytics'),
  ('marketing_manager', 'Marketing Manager', 'Campaigns and communications.', 58, true, false, null, 'megaphone', '#8B5CF6', '/admin/communications'),
  ('customer_success', 'Customer Success', 'Retention and account health.', 55, true, true, 'support', 'heart-handshake', '#14B8A6', '/admin/crm'),
  ('enterprise_account_manager', 'Enterprise Account Manager', 'Enterprise accounts and SLAs.', 62, true, false, null, 'building-2', '#4F46E5', '/admin/crm'),
  ('enterprise_manager', 'Enterprise Manager', 'Legacy key for enterprise accounts.', 62, true, false, null, 'building', '#4338CA', '/admin/crm'),
  ('security_administrator', 'Security Administrator', 'Security reviews, devices, audit.', 75, true, false, null, 'lock', '#DC2626', '/admin/security'),
  ('security_team', 'Security Team', 'Security team access.', 75, true, false, null, 'shield-alert', '#EF4444', '/admin/security'),
  ('developer', 'Developer', 'API, integrations, engineering tools.', 50, true, true, 'developer', 'code-2', '#64748B', '/admin/integrations'),
  ('qa_tester', 'QA Tester', 'Read + limited test actions.', 40, true, false, null, 'bug', '#94A3B8', '/admin'),
  ('read_only', 'Read Only', 'View only — no edit, export or delete. Ideal for auditors.', 20, true, true, 'read_only', 'eye', '#94A3B8', '/admin'),
  ('events_manager', 'Events Manager', 'Events and registrations.', 68, true, false, null, 'calendar', '#F472B6', '/admin/events'),
  ('business_verification_team', 'Business Verification Team', 'Business document verification.', 64, true, false, null, 'clipboard-check', '#16A34A', '/admin/businesses')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  rank = excluded.rank,
  icon = excluded.icon,
  color = excluded.color,
  default_dashboard = excluded.default_dashboard,
  is_template = excluded.is_template,
  template_key = excluded.template_key;

-- Link roles → permission groups (high-level assignment) -------------------
insert into platform_role_permission_groups (role_id, group_id)
select r.id, g.id
from platform_roles r
cross join platform_permission_groups g
where
  (r.key in ('platform_owner','super_admin') )
  or (r.key = 'platform_admin' and g.key <> 'read_only_pack')
  or (r.key in ('finance_manager') and g.key in ('finance','platform'))
  or (r.key in ('subscription_manager') and g.key in ('finance','platform'))
  or (r.key in ('support_manager','support_executive','customer_success') and g.key in ('support','platform'))
  or (r.key in ('community_manager','community_moderator') and g.key in ('communities','platform'))
  or (r.key in ('marketplace_manager','marketplace_moderator') and g.key in ('marketplace','platform'))
  or (r.key in ('learning_manager','events_manager') and g.key in ('learning','platform'))
  or (r.key in ('content_manager','content_moderator') and g.key in ('content','platform'))
  or (r.key in ('analytics_manager') and g.key in ('analytics','platform','read_only_pack'))
  or (r.key in ('security_administrator','security_team') and g.key in ('security','platform'))
  or (r.key in ('developer') and g.key in ('platform','ai'))
  or (r.key in ('read_only','qa_tester') and g.key = 'read_only_pack')
on conflict do nothing;

-- Grant finance pack to finance_manager (highly restricted) ----------------
select public._grant_role_perms('finance_manager', array[
  'admin.access','overview.read','dashboard.view',
  'finance.view_revenue','finance.issue_refund','finance.view_payments',
  'finance.export_gst','finance.invoices','finance.taxes','finance.settlement',
  'payments.view','payments.read','payments.view_revenue','payments.issue_refund',
  'payments.export_gst','payments.invoices','payments.taxes','payments.settlement',
  'payments.export','payments.configure','payments.write','finance.read','finance.write',
  'subscriptions.view','subscriptions.read','reports.view','reports.read','reports.export'
]);

-- Super admin + owner get new finance keys automatically via full grant
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key in ('platform_owner','super_admin')
  and (p.key like 'finance.%' or p.key like 'ai.%' or p.key like 'support.%'
       or p.key like 'payments.%')
on conflict do nothing;

-- AI pack: platform_admin + developer + dedicated grants -------------------
select public._grant_role_perms('platform_admin', array[
  'ai.use','ai.manage','ai.prompt_library','ai.analytics','ai.cost','ai.settings','ai.model_management',
  'ai.view','ai.read','ai.write','ai.configure'
]);
select public._grant_role_perms('developer', array[
  'ai.use','ai.analytics','ai.view','ai.read'
]);

-- Support packs ------------------------------------------------------------
select public._grant_role_perms('support_manager', array[
  'admin.access','overview.read','dashboard.view',
  'support.tickets','support.chat','support.email','support.calls',
  'support.knowledge_base','support.macros','support.escalations',
  'support.view','support.read','support.create','support.edit','support.write',
  'users.view','users.read','users.edit','crm.view','crm.read','crm.edit',
  'staff.reset_password','subscriptions.view','subscriptions.read'
]);
select public._grant_role_perms('support_executive', array[
  'admin.access','overview.read','dashboard.view',
  'support.tickets','support.chat','support.email','support.macros',
  'support.view','support.read','support.create','support.edit',
  'users.view','users.read','crm.view','crm.read',
  'staff.reset_password','subscriptions.view','subscriptions.read'
]);

-- Operations admin ---------------------------------------------------------
select public._grant_role_perms('operations_admin', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','users.edit','users.suspend','users.export',
  'businesses.view','businesses.read','businesses.edit','businesses.approve',
  'marketplace.view','marketplace.read','marketplace.edit','marketplace.approve',
  'communities.view','communities.read','communities.edit',
  'support.view','support.read','support.edit','support.escalations',
  'moderation.view','moderation.read','moderation.moderate',
  'crm.view','crm.read','crm.edit','reports.view','reports.read','analytics.view','analytics.read'
]);

-- Verification officer -----------------------------------------------------
select public._grant_role_perms('verification_officer', array[
  'admin.access','overview.read','dashboard.view',
  'businesses.view','businesses.read','businesses.verify','businesses.approve','businesses.reject',
  'users.view','users.read','users.verify'
]);

-- Security administrator ---------------------------------------------------
select public._grant_role_perms('security_administrator', array[
  'admin.access','overview.read','dashboard.view',
  'security.view','security.read','security.configure','security.write','security.audit',
  'audit.view','audit.read','audit.configure','logs.read',
  'users.view','users.read','users.suspend',
  'moderation.view','moderation.read','moderation.moderate',
  'staff.view','staff.read','staff.force_logout','staff.reset_mfa'
]);

-- Enterprise account manager -----------------------------------------------
select public._grant_role_perms('enterprise_account_manager', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','users.edit',
  'businesses.view','businesses.read','businesses.edit',
  'crm.view','crm.read','crm.edit',
  'subscriptions.view','subscriptions.read','subscriptions.edit',
  'support.view','support.read','support.escalations'
]);

-- §24 Read only: ONLY view — strip export/delete/write if previously granted
delete from platform_role_permissions rp
using platform_roles r, platform_permissions p
where rp.role_id = r.id and rp.permission_id = p.id
  and r.key = 'read_only'
  and (
    p.key like '%.export' or p.key like '%.delete' or p.key like '%.write'
    or p.key like '%.create' or p.key like '%.edit' or p.key like '%.configure'
    or p.key like '%.approve' or p.key like '%.suspend' or p.key like '%.issue_refund'
  );

select public._grant_role_perms('read_only', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read',
  'businesses.view','businesses.read',
  'marketplace.view','marketplace.read',
  'communities.view','communities.read',
  'learning.view','learning.read',
  'events.view','events.read',
  'analytics.view','analytics.read',
  'reports.view','reports.read',
  'crm.view','crm.read',
  'support.view','support.read',
  'content.view','content.read',
  'finance.view_revenue','payments.view','payments.read',
  'subscriptions.view','subscriptions.read'
]);

-- Mark read_only restrictions
update platform_roles
set restrictions = jsonb_build_object(
  'can_export', false,
  'can_delete', false,
  'can_edit', false,
  'can_create', false,
  'auditor', true
)
where key = 'read_only';

-- Finance roles restrictions
update platform_roles
set restrictions = jsonb_build_object(
  'highly_restricted', true,
  'require_2fa', true,
  'modules', jsonb_build_array('finance','payments','subscriptions')
)
where key in ('finance_manager','subscription_manager');

-- Expand create_custom_role for icon/color/dashboard/department/restrictions
create or replace function public.create_custom_role(
  p_key text,
  p_name text,
  p_description text default '',
  p_rank int default 45,
  p_perm_keys text[] default '{}',
  p_icon text default 'shield',
  p_color text default '#2563EB',
  p_default_dashboard text default '/admin',
  p_department_id uuid default null,
  p_restrictions jsonb default '{}'::jsonb,
  p_group_keys text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
  caller uuid := auth.uid();
  gid uuid;
  gkey text;
begin
  if not public.has_platform_permission('roles.write', caller) then
    raise exception 'Not allowed to create roles';
  end if;
  if p_rank >= public.staff_rank(caller) and (
    select r.key from platform_roles r
    join platform_staff s on s.role_id = r.id
    where s.user_id = caller and s.status = 'active'
    limit 1
  ) is distinct from 'platform_owner' then
    raise exception 'Cannot create a role at or above your rank';
  end if;

  insert into platform_roles (
    key, name, description, rank, is_system, is_custom, created_by,
    icon, color, default_dashboard, department_id, restrictions
  ) values (
    lower(regexp_replace(p_key, '[^a-zA-Z0-9_]+', '_', 'g')),
    p_name,
    coalesce(p_description, ''),
    p_rank,
    false,
    true,
    caller,
    coalesce(nullif(p_icon,''), 'shield'),
    coalesce(nullif(p_color,''), '#2563EB'),
    coalesce(nullif(p_default_dashboard,''), '/admin'),
    p_department_id,
    coalesce(p_restrictions, '{}'::jsonb)
  )
  returning id into rid;

  insert into platform_role_permissions (role_id, permission_id)
  select rid, p.id from platform_permissions p where p.key = any(p_perm_keys)
  on conflict do nothing;

  -- Always ensure admin.access for custom console roles
  insert into platform_role_permissions (role_id, permission_id)
  select rid, p.id from platform_permissions p where p.key = 'admin.access'
  on conflict do nothing;

  if p_group_keys is not null then
    foreach gkey in array p_group_keys loop
      select id into gid from platform_permission_groups where key = gkey;
      if gid is not null then
        insert into platform_role_permission_groups (role_id, group_id)
        values (rid, gid) on conflict do nothing;
        insert into platform_role_permissions (role_id, permission_id)
        select rid, i.permission_id
        from platform_permission_group_items i
        where i.group_id = gid
        on conflict do nothing;
      end if;
    end loop;
  end if;

  insert into audit_logs (actor_id, action, subject_type, subject_id, meta, new_value)
  values (
    caller, 'roles.create', 'platform_roles', rid::text,
    jsonb_build_object('key', p_key, 'name', p_name),
    jsonb_build_object('icon', p_icon, 'color', p_color, 'dashboard', p_default_dashboard)
  );

  return rid;
end;
$$;

grant execute on function public.create_custom_role(text, text, text, int, text[], text, text, text, uuid, jsonb, text[]) to authenticated;

-- Fast permission check path (indexes for <5ms target) ---------------------
create index if not exists platform_role_permissions_role_perm_idx
  on platform_role_permissions (role_id, permission_id);
create index if not exists platform_staff_user_status_idx
  on platform_staff (user_id, status) where status = 'active';
create index if not exists platform_staff_overrides_staff_idx
  on platform_staff_permission_overrides (staff_id, permission_id);
create index if not exists platform_permissions_key_idx
  on platform_permissions (key);

-- Cached effective permissions view (for dashboards; not used in hot path) -
create or replace view platform_role_summary as
select
  r.id,
  r.key,
  r.name,
  r.rank,
  r.icon,
  r.color,
  r.default_dashboard,
  r.is_custom,
  r.is_system,
  count(distinct rp.permission_id) as permission_count,
  count(distinct rpg.group_id) as group_count
from platform_roles r
left join platform_role_permissions rp on rp.role_id = r.id
left join platform_role_permission_groups rpg on rpg.role_id = r.id
group by r.id;

grant select on platform_role_summary to authenticated;

-- RLS for new tables -------------------------------------------------------
alter table platform_permission_groups enable row level security;
alter table platform_permission_group_items enable row level security;
alter table platform_role_permission_groups enable row level security;

drop policy if exists p_perm_groups_read on platform_permission_groups;
create policy p_perm_groups_read on platform_permission_groups
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_perm_groups_write on platform_permission_groups;
create policy p_perm_groups_write on platform_permission_groups
  for all to authenticated
  using (public.has_platform_permission('roles.write'))
  with check (public.has_platform_permission('roles.write'));

drop policy if exists p_perm_group_items_read on platform_permission_group_items;
create policy p_perm_group_items_read on platform_permission_group_items
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_perm_group_items_write on platform_permission_group_items;
create policy p_perm_group_items_write on platform_permission_group_items
  for all to authenticated
  using (public.has_platform_permission('roles.write'))
  with check (public.has_platform_permission('roles.write'));

drop policy if exists p_role_perm_groups_read on platform_role_permission_groups;
create policy p_role_perm_groups_read on platform_role_permission_groups
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_role_perm_groups_write on platform_role_permission_groups;
create policy p_role_perm_groups_write on platform_role_permission_groups
  for all to authenticated
  using (public.has_platform_permission('roles.write'))
  with check (public.has_platform_permission('roles.write'));

grant select on platform_permission_groups, platform_permission_group_items, platform_role_permission_groups to authenticated;
grant insert, update, delete on platform_permission_groups, platform_permission_group_items, platform_role_permission_groups to authenticated;

-- Comments document golden rules for operators -----------------------------
comment on table platform_roles is
  'Golden rules: never hardcode permissions; Super Admin + Platform Owner unrestricted; every change audit-logged; custom roles expandable without code.';
comment on table platform_permission_groups is
  'Enterprise hierarchy: Platform → Department → Team → Role → Permission Group → Individual overrides.';
comment on table platform_staff_permission_overrides is
  'Optional individual overrides. Prefer role + permission groups for scale.';
