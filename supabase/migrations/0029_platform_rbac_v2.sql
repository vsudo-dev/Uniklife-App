-- ============================================================================
--  0029_platform_rbac_v2.sql
--  Full V3 staff model: departments, teams, expanded roles, granular
--  permission matrix (module × action), staff profile fields, custom roles.
-- ============================================================================

-- Departments --------------------------------------------------------------
create table if not exists platform_departments (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text not null default '',
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- Teams --------------------------------------------------------------------
create table if not exists platform_teams (
  id             uuid primary key default gen_random_uuid(),
  key            text not null unique,
  name           text not null,
  description    text not null default '',
  department_id  uuid references platform_departments(id) on delete set null,
  is_system      boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists platform_team_members (
  team_id   uuid not null references platform_teams(id) on delete cascade,
  staff_id  uuid not null references platform_staff(id) on delete cascade,
  is_lead   boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (team_id, staff_id)
);

-- Expand roles -------------------------------------------------------------
alter table platform_roles
  add column if not exists is_template boolean not null default false,
  add column if not exists template_key text,
  add column if not exists is_custom boolean not null default false,
  add column if not exists created_by uuid references profiles(id) on delete set null;

-- Expand staff profile -----------------------------------------------------
alter table platform_staff
  add column if not exists employee_id text,
  add column if not exists full_name text,
  add column if not exists phone text,
  add column if not exists photo_url text,
  add column if not exists designation text,
  add column if not exists department_id uuid references platform_departments(id) on delete set null,
  add column if not exists manager_staff_id uuid references platform_staff(id) on delete set null,
  add column if not exists location text,
  add column if not exists last_login_at timestamptz;

create unique index if not exists platform_staff_employee_id_uidx
  on platform_staff (employee_id) where employee_id is not null;

create index if not exists platform_staff_department_idx on platform_staff (department_id);
create index if not exists platform_staff_manager_idx on platform_staff (manager_staff_id);

drop trigger if exists platform_teams_updated_at on platform_teams;
create trigger platform_teams_updated_at
  before update on platform_teams
  for each row execute function set_updated_at();

-- Seed departments ---------------------------------------------------------
insert into platform_departments (key, name, sort_order) values
  ('operations', 'Operations', 10),
  ('support', 'Support', 20),
  ('marketplace', 'Marketplace', 30),
  ('communities', 'Communities', 40),
  ('learning', 'Learning', 50),
  ('ai', 'AI', 60),
  ('finance', 'Finance', 70),
  ('marketing', 'Marketing', 80),
  ('security', 'Security', 90),
  ('engineering', 'Engineering', 100),
  ('customer_success', 'Customer Success', 110),
  ('enterprise', 'Enterprise', 120),
  ('legal', 'Legal', 130),
  ('content', 'Content', 140),
  ('verification', 'Verification', 150),
  ('analytics', 'Analytics', 160),
  ('hr', 'HR', 170)
on conflict (key) do update set name = excluded.name, sort_order = excluded.sort_order;

-- Seed system teams --------------------------------------------------------
insert into platform_teams (key, name, description, department_id, is_system)
select t.key, t.name, t.description, d.id, true
from (values
  ('operations', 'Operations Team', 'Day-to-day platform operations', 'operations'),
  ('support', 'Support Team', 'Member support and tickets', 'support'),
  ('content', 'Content Team', 'CMS, media and publishing', 'content'),
  ('marketplace', 'Marketplace Team', 'Catalogue, RFQs and sellers', 'marketplace'),
  ('learning', 'Learning Team', 'Courses and curriculum', 'learning'),
  ('verification', 'Verification Team', 'Business and KYC verification', 'verification'),
  ('marketing', 'Marketing Team', 'Growth and campaigns', 'marketing'),
  ('security', 'Security Team', 'Trust, abuse and security', 'security')
) as t(key, name, description, dept_key)
join platform_departments d on d.key = t.dept_key
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  department_id = excluded.department_id;

-- Expanded role hierarchy (rank) -------------------------------------------
insert into platform_roles (key, name, description, rank, is_system, is_template, template_key) values
  ('platform_owner', 'Platform Owner', 'Ultimate control of Uniklife.', 100, true, true, 'super_admin'),
  ('super_admin', 'Super Admin', 'Full admin console; cannot remove Platform Owner.', 95, true, true, 'super_admin'),
  ('platform_admin', 'Platform Admin', 'Broad platform operations.', 90, true, true, 'platform_admin'),
  ('operations_manager', 'Operations Manager', 'Cross-module day-to-day ops.', 80, true, true, 'support'),
  ('content_manager', 'Content Manager', 'CMS, media, publish workflows.', 72, true, true, 'content'),
  ('content_moderator', 'Content Moderator', 'Moderate posts and media.', 68, true, false, null),
  ('marketplace_manager', 'Marketplace Manager', 'Products, categories, RFQs, sellers.', 72, true, true, 'marketplace'),
  ('marketplace_moderator', 'Marketplace Moderator', 'Approve/suspend listings.', 68, true, false, null),
  ('verification_team', 'Verification Team', 'GST/KYC/business verification.', 65, true, false, null),
  ('business_verification_team', 'Business Verification Team', 'Business document verification.', 64, true, false, null),
  ('finance_manager', 'Finance Manager', 'Payments, refunds, settlements.', 70, true, true, 'finance'),
  ('subscription_manager', 'Subscription Manager', 'Plans, comps, coupons.', 68, true, true, 'finance'),
  ('learning_manager', 'Learning Manager', 'Courses and curriculum.', 70, true, true, 'learning'),
  ('events_manager', 'Events Manager', 'Events and registrations.', 68, true, false, null),
  ('community_manager', 'Community Manager', 'Communities health and growth.', 70, true, true, 'community'),
  ('community_moderator', 'Community Moderator', 'Posts, comments, member safety.', 60, true, true, 'community'),
  ('support_executive', 'Support Executive', 'Tickets and member assistance.', 55, true, true, 'support'),
  ('customer_success', 'Customer Success', 'Retention and account health.', 55, true, true, 'support'),
  ('enterprise_manager', 'Enterprise Manager', 'Enterprise accounts and SLAs.', 62, true, false, null),
  ('analytics_manager', 'Analytics Manager', 'Analytics and reporting.', 58, true, true, 'analytics'),
  ('marketing_manager', 'Marketing Manager', 'Campaigns and communications.', 58, true, false, null),
  ('security_team', 'Security Team', 'Security reviews and audits.', 75, true, false, null),
  ('developer', 'Developer', 'API, integrations, engineering tools.', 50, true, true, 'developer'),
  ('qa_tester', 'QA Tester', 'Read + limited test actions.', 40, true, false, null),
  ('read_only', 'Read Only', 'View-only across assigned modules.', 20, true, true, 'read_only')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  rank = excluded.rank,
  is_template = excluded.is_template,
  template_key = excluded.template_key;

-- Permission actions × modules ---------------------------------------------
-- Keep legacy keys (module.read / module.write) for nav compatibility,
-- and add granular module.action keys.

do $$
declare
  modules text[] := array[
    'dashboard','users','businesses','marketplace','communities','learning','events',
    'crm','subscriptions','payments','analytics','reports','notifications','support',
    'content','media','ai','settings','audit','security','api','staff','moderation'
  ];
  actions text[] := array[
    'view','create','edit','delete','approve','reject','suspend','restore',
    'export','import','assign','transfer','verify','publish','archive',
    'feature','moderate','audit','configure'
  ];
  m text;
  a text;
begin
  foreach m in array modules loop
    foreach a in array actions loop
      insert into platform_permissions (key, name, description, group_key)
      values (
        m || '.' || a,
        initcap(replace(m, '_', ' ')) || ' · ' || initcap(a),
        'Can ' || a || ' on ' || m,
        m
      )
      on conflict (key) do update set
        name = excluded.name,
        description = excluded.description,
        group_key = excluded.group_key;
    end loop;
    -- Legacy aliases used by admin nav / gate
    insert into platform_permissions (key, name, description, group_key) values
      (m || '.read', initcap(replace(m, '_', ' ')) || ' · Read', 'Legacy read access for ' || m, m),
      (m || '.write', initcap(replace(m, '_', ' ')) || ' · Write', 'Legacy write access for ' || m, m)
    on conflict (key) do nothing;
  end loop;

  insert into platform_permissions (key, name, description, group_key) values
    ('admin.access', 'Access admin', 'Enter the /admin console', 'settings'),
    ('overview.read', 'Overview', 'View admin overview', 'dashboard'),
    ('demo_data.toggle', 'Demo data', 'Toggle demo content', 'settings'),
    ('system.critical', 'Critical system', 'Danger-zone platform actions', 'settings'),
    ('roles.read', 'Roles read', 'View role packs', 'staff'),
    ('roles.write', 'Roles write', 'Create/edit custom roles', 'staff'),
    ('permissions.override', 'Permission overrides', 'Grant/deny per staff', 'staff'),
    ('staff.invite', 'Staff invite', 'Invite staff members', 'staff'),
    ('staff.revoke', 'Staff revoke', 'Suspend or revoke staff', 'staff'),
    ('staff.reset_password', 'Reset password', 'Trigger password reset for members/staff', 'staff'),
    ('staff.reset_mfa', 'Reset MFA', 'Reset MFA for accounts', 'staff'),
    ('staff.force_logout', 'Force logout', 'Invalidate sessions', 'staff')
  on conflict (key) do update set
    name = excluded.name,
    description = excluded.description,
    group_key = excluded.group_key;
end $$;

-- Helper: grant set of perms to a role by key pattern / list ----------------
create or replace function public._grant_role_perms(role_key text, perm_keys text[])
returns void
language plpgsql
as $$
begin
  insert into platform_role_permissions (role_id, permission_id)
  select r.id, p.id
  from platform_roles r
  cross join platform_permissions p
  where r.key = role_key and p.key = any(perm_keys)
  on conflict do nothing;
end;
$$;

create or replace function public._grant_role_module_actions(
  role_key text,
  module text,
  actions text[]
)
returns void
language plpgsql
as $$
declare
  a text;
  keys text[] := array[]::text[];
begin
  foreach a in array actions loop
    keys := array_append(keys, module || '.' || a);
  end loop;
  keys := array_cat(keys, array[module || '.read', module || '.write']);
  perform public._grant_role_perms(role_key, keys);
end;
$$;

-- Owner + Super Admin: all permissions -------------------------------------
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key in ('platform_owner', 'super_admin')
on conflict do nothing;

-- Platform Admin: all except ownership-critical
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key = 'platform_admin'
  and p.key not in ('system.critical')
on conflict do nothing;

-- Community Moderator (spec §9) --------------------------------------------
select public._grant_role_perms('community_moderator', array[
  'admin.access','overview.read','dashboard.view',
  'communities.view','communities.read','communities.moderate','communities.approve',
  'communities.suspend','moderation.view','moderation.read','moderation.moderate',
  'moderation.approve','moderation.reject','users.view','users.read','users.suspend',
  'events.view','events.read','content.view','content.moderate','media.moderate'
]);

-- Support Executive (spec §10) ---------------------------------------------
select public._grant_role_perms('support_executive', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','users.edit',
  'support.view','support.read','support.create','support.edit',
  'crm.view','crm.read','crm.edit',
  'subscriptions.view','subscriptions.read',
  'staff.reset_password','audit.view','audit.read','logs.read'
]);

-- Marketplace Manager (spec §11) -------------------------------------------
select public._grant_role_perms('marketplace_manager', array[
  'admin.access','overview.read','dashboard.view',
  'marketplace.view','marketplace.read','marketplace.create','marketplace.edit',
  'marketplace.approve','marketplace.reject','marketplace.suspend','marketplace.restore',
  'marketplace.publish','marketplace.configure','marketplace.write',
  'businesses.view','businesses.read','businesses.approve','businesses.verify','businesses.suspend',
  'users.view','users.read'
]);

-- Remaining role packs (concise defaults) ----------------------------------
select public._grant_role_perms('operations_manager', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','users.edit','users.suspend','users.export',
  'businesses.view','businesses.read','businesses.edit','businesses.suspend',
  'marketplace.view','marketplace.read','marketplace.edit','marketplace.approve',
  'communities.view','communities.read','communities.edit',
  'events.view','events.read','events.edit',
  'support.view','support.read','support.edit',
  'crm.view','crm.read','crm.edit',
  'moderation.view','moderation.read','moderation.moderate',
  'reports.view','reports.read','analytics.view','analytics.read'
]);

select public._grant_role_perms('content_manager', array[
  'admin.access','overview.read','dashboard.view',
  'content.view','content.read','content.create','content.edit','content.publish','content.archive','content.write',
  'media.view','media.read','media.create','media.edit','media.publish','media.write',
  'cms.read','cms.write','feed_promo.read','feed_promo.write','seo.read','seo.write'
]);

select public._grant_role_perms('content_moderator', array[
  'admin.access','overview.read','dashboard.view',
  'content.view','content.read','content.moderate','content.approve','content.reject',
  'media.view','media.moderate','moderation.view','moderation.read','moderation.moderate'
]);

select public._grant_role_perms('marketplace_moderator', array[
  'admin.access','overview.read','dashboard.view',
  'marketplace.view','marketplace.read','marketplace.approve','marketplace.reject',
  'marketplace.suspend','marketplace.moderate','businesses.view','businesses.read'
]);

select public._grant_role_perms('verification_team', array[
  'admin.access','overview.read','dashboard.view',
  'businesses.view','businesses.read','businesses.verify','businesses.approve','businesses.reject',
  'users.view','users.read','users.verify'
]);

select public._grant_role_perms('business_verification_team', array[
  'admin.access','overview.read','dashboard.view',
  'businesses.view','businesses.read','businesses.verify','businesses.approve','businesses.reject','businesses.export'
]);

select public._grant_role_perms('finance_manager', array[
  'admin.access','overview.read','dashboard.view',
  'payments.view','payments.read','payments.create','payments.edit','payments.export','payments.configure','payments.write',
  'subscriptions.view','subscriptions.read','subscriptions.edit','subscriptions.configure',
  'finance.read','finance.write','reports.view','reports.read','reports.export'
]);

select public._grant_role_perms('subscription_manager', array[
  'admin.access','overview.read','dashboard.view',
  'subscriptions.view','subscriptions.read','subscriptions.create','subscriptions.edit',
  'subscriptions.assign','subscriptions.configure','finance.read'
]);

select public._grant_role_perms('learning_manager', array[
  'admin.access','overview.read','dashboard.view',
  'learning.view','learning.read','learning.create','learning.edit','learning.publish',
  'learning.archive','learning.configure','learning.write'
]);

select public._grant_role_perms('events_manager', array[
  'admin.access','overview.read','dashboard.view',
  'events.view','events.read','events.create','events.edit','events.publish',
  'events.delete','events.configure','events.write'
]);

select public._grant_role_perms('community_manager', array[
  'admin.access','overview.read','dashboard.view',
  'communities.view','communities.read','communities.create','communities.edit',
  'communities.approve','communities.configure','communities.write',
  'moderation.view','moderation.read','moderation.moderate',
  'learning.view','learning.read','events.view','events.read','events.edit',
  'content.view','content.edit','cms.read','cms.write','users.view','users.read'
]);

select public._grant_role_perms('customer_success', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','crm.view','crm.read','crm.edit',
  'support.view','support.read','support.edit',
  'subscriptions.view','subscriptions.read','businesses.view','businesses.read'
]);

select public._grant_role_perms('enterprise_manager', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','users.edit','businesses.view','businesses.read','businesses.edit',
  'crm.view','crm.read','crm.edit','subscriptions.view','subscriptions.read','subscriptions.edit',
  'support.view','support.read'
]);

select public._grant_role_perms('analytics_manager', array[
  'admin.access','overview.read','dashboard.view',
  'analytics.view','analytics.read','analytics.export','analytics.configure',
  'reports.view','reports.read','reports.export','reports.create'
]);

select public._grant_role_perms('marketing_manager', array[
  'admin.access','overview.read','dashboard.view',
  'notifications.view','notifications.read','notifications.create','notifications.edit','notifications.write',
  'communications.read','communications.write','content.view','content.edit','content.publish',
  'analytics.view','analytics.read'
]);

select public._grant_role_perms('security_team', array[
  'admin.access','overview.read','dashboard.view',
  'security.view','security.read','security.configure','security.write','security.audit',
  'audit.view','audit.read','logs.read','users.view','users.read','users.suspend',
  'moderation.view','moderation.read','moderation.moderate'
]);

select public._grant_role_perms('developer', array[
  'admin.access','overview.read','dashboard.view',
  'api.view','api.read','api.configure','api.write',
  'integrations.read','integrations.write','settings.view','settings.read',
  'database.read','storage.read','flags.read'
]);

select public._grant_role_perms('qa_tester', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','businesses.view','businesses.read',
  'marketplace.view','marketplace.read','communities.view','communities.read',
  'learning.view','learning.read','events.view','events.read'
]);

select public._grant_role_perms('read_only', array[
  'admin.access','overview.read','dashboard.view',
  'users.view','users.read','businesses.view','businesses.read',
  'marketplace.view','marketplace.read','communities.view','communities.read',
  'learning.view','learning.read','events.view','events.read',
  'analytics.view','analytics.read','reports.view','reports.read',
  'crm.view','crm.read','support.view','support.read'
]);

-- Map legacy nav modules to granular packs for roles that got module.view ---
-- Ensure staff.* for high ranks
select public._grant_role_perms('platform_admin', array[
  'staff.view','staff.read','staff.create','staff.edit','staff.invite','staff.assign',
  'staff.reset_password','staff.reset_mfa','staff.force_logout','roles.read','roles.write',
  'permissions.override'
]);

-- RPC: create custom role --------------------------------------------------
create or replace function public.create_custom_role(
  p_key text,
  p_name text,
  p_description text default '',
  p_rank int default 45,
  p_perm_keys text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
  caller uuid := auth.uid();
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

  insert into platform_roles (key, name, description, rank, is_system, is_custom, created_by)
  values (
    lower(regexp_replace(p_key, '[^a-zA-Z0-9_]+', '_', 'g')),
    p_name,
    coalesce(p_description, ''),
    p_rank,
    false,
    true,
    caller
  )
  returning id into rid;

  insert into platform_role_permissions (role_id, permission_id)
  select rid, p.id from platform_permissions p where p.key = any(p_perm_keys)
  on conflict do nothing;

  insert into audit_logs (actor_id, action, subject_type, subject_id, meta)
  values (caller, 'roles.create', 'platform_roles', rid::text, jsonb_build_object('key', p_key, 'name', p_name));

  return rid;
end;
$$;

create or replace function public.set_role_permissions(
  p_role_id uuid,
  p_perm_keys text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  is_sys boolean;
begin
  if not public.has_platform_permission('roles.write', caller) then
    raise exception 'Not allowed';
  end if;
  select is_system into is_sys from platform_roles where id = p_role_id;
  if is_sys and (
    select r.key from platform_roles r
    join platform_staff s on s.role_id = r.id
    where s.user_id = caller and s.status = 'active' limit 1
  ) not in ('platform_owner', 'super_admin') then
    raise exception 'Only owner/super admin can edit system role packs';
  end if;

  delete from platform_role_permissions where role_id = p_role_id;
  insert into platform_role_permissions (role_id, permission_id)
  select p_role_id, p.id from platform_permissions p where p.key = any(p_perm_keys)
  on conflict do nothing;

  insert into audit_logs (actor_id, action, subject_type, subject_id, meta)
  values (caller, 'roles.permissions_set', 'platform_roles', p_role_id::text,
          jsonb_build_object('count', coalesce(array_length(p_perm_keys, 1), 0)));
end;
$$;

-- Update staff profile helper ----------------------------------------------
create or replace function public.update_staff_profile(
  p_staff_id uuid,
  p_patch jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if not public.has_platform_permission('staff.write', caller)
     and not public.has_platform_permission('staff.edit', caller) then
    raise exception 'Not allowed';
  end if;

  update platform_staff set
    employee_id = coalesce(p_patch->>'employee_id', employee_id),
    full_name = coalesce(p_patch->>'full_name', full_name),
    phone = coalesce(p_patch->>'phone', phone),
    photo_url = coalesce(p_patch->>'photo_url', photo_url),
    designation = coalesce(p_patch->>'designation', designation),
    department_id = case when p_patch ? 'department_id' then nullif(p_patch->>'department_id','')::uuid else department_id end,
    manager_staff_id = case when p_patch ? 'manager_staff_id' then nullif(p_patch->>'manager_staff_id','')::uuid else manager_staff_id end,
    location = coalesce(p_patch->>'location', location),
    notes = coalesce(p_patch->>'notes', notes),
    updated_at = now()
  where id = p_staff_id;

  insert into audit_logs (actor_id, action, subject_type, subject_id, meta)
  values (caller, 'staff.profile_update', 'platform_staff', p_staff_id::text, p_patch);
end;
$$;

-- RLS for new tables -------------------------------------------------------
alter table platform_departments enable row level security;
alter table platform_teams enable row level security;
alter table platform_team_members enable row level security;

drop policy if exists p_platform_departments_read on platform_departments;
create policy p_platform_departments_read on platform_departments
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_platform_departments_write on platform_departments;
create policy p_platform_departments_write on platform_departments
  for all to authenticated
  using (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.configure'))
  with check (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.configure'));

drop policy if exists p_platform_teams_read on platform_teams;
create policy p_platform_teams_read on platform_teams
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_platform_teams_write on platform_teams;
create policy p_platform_teams_write on platform_teams
  for all to authenticated
  using (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.assign'))
  with check (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.assign'));

drop policy if exists p_platform_team_members_read on platform_team_members;
create policy p_platform_team_members_read on platform_team_members
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_platform_team_members_write on platform_team_members;
create policy p_platform_team_members_write on platform_team_members
  for all to authenticated
  using (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.assign'))
  with check (public.has_platform_permission('staff.write') or public.has_platform_permission('staff.assign'));

grant select on platform_departments, platform_teams, platform_team_members to authenticated;
grant insert, update, delete on platform_departments, platform_teams, platform_team_members to authenticated;
grant execute on function public.create_custom_role(text, text, text, int, text[]) to authenticated;
grant execute on function public.set_role_permissions(uuid, text[]) to authenticated;
grant execute on function public.update_staff_profile(uuid, jsonb) to authenticated;

-- Expand has_platform_permission: treat .view as satisfying .read for nav ----
create or replace function public.has_platform_permission(
  perm text,
  uid uuid default auth.uid()
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  staff_row platform_staff%rowtype;
  role_key text;
  has_role boolean := false;
  denied boolean := false;
  granted boolean := false;
  alt text;
begin
  if uid is null or perm is null or perm = '' then
    return false;
  end if;

  select s.* into staff_row
  from platform_staff s
  where s.status = 'active'
    and (
      s.user_id = uid
      or (
        s.user_id is null
        and s.invited_email is not null
        and lower(s.invited_email) = lower(coalesce(
          (select email from profiles where id = uid),
          (select email from auth.users where id = uid)
        ))
      )
    )
  order by (select rank from platform_roles where id = s.role_id) desc
  limit 1;

  if not found then
    return false;
  end if;

  select key into role_key from platform_roles where id = staff_row.role_id;
  if role_key in ('platform_owner', 'super_admin') then
    return true;
  end if;

  -- Alias: module.read ↔ module.view for console nav
  if perm like '%.read' then
    alt := regexp_replace(perm, '\.read$', '.view');
  elsif perm like '%.view' then
    alt := regexp_replace(perm, '\.view$', '.read');
  elsif perm like '%.write' then
    alt := regexp_replace(perm, '\.write$', '.edit');
  else
    alt := null;
  end if;

  select exists (
    select 1 from platform_staff_permission_overrides o
    join platform_permissions p on p.id = o.permission_id
    where o.staff_id = staff_row.id and o.effect = 'deny'
      and (p.key = perm or (alt is not null and p.key = alt))
  ) into denied;
  if denied then return false; end if;

  select exists (
    select 1 from platform_role_permissions rp
    join platform_permissions p on p.id = rp.permission_id
    where rp.role_id = staff_row.role_id
      and (p.key = perm or (alt is not null and p.key = alt))
  ) into has_role;

  select exists (
    select 1 from platform_staff_permission_overrides o
    join platform_permissions p on p.id = o.permission_id
    where o.staff_id = staff_row.id and o.effect = 'grant'
      and (p.key = perm or (alt is not null and p.key = alt))
  ) into granted;

  return has_role or granted;
end;
$$;
