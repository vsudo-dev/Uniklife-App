-- ============================================================================
--  0028_platform_rbac.sql
--  Platform staff: roles, permissions, staff membership, overrides.
--  Hierarchy (rank high → low):
--    platform_owner · super_admin · platform_admin · operations_manager
--    · support_executive · community_manager · community_moderator
--  Bootstrap owner: unikbizpro@gmail.com
-- ============================================================================

-- Roles --------------------------------------------------------------------
create table if not exists platform_roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text not null default '',
  rank        int not null,
  is_system   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Permissions --------------------------------------------------------------
create table if not exists platform_permissions (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  description text not null default '',
  group_key   text not null default 'general',
  created_at  timestamptz not null default now()
);

create table if not exists platform_role_permissions (
  role_id       uuid not null references platform_roles(id) on delete cascade,
  permission_id uuid not null references platform_permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

-- Staff --------------------------------------------------------------------
create table if not exists platform_staff (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique references profiles(id) on delete cascade,
  role_id       uuid not null references platform_roles(id),
  status        text not null default 'active'
                  check (status in ('active', 'invited', 'suspended', 'revoked')),
  invited_email text,
  invited_by    uuid references profiles(id) on delete set null,
  notes         text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_active_at timestamptz,
  constraint platform_staff_identity check (user_id is not null or invited_email is not null)
);

create unique index if not exists platform_staff_invited_email_uidx
  on platform_staff (lower(invited_email))
  where invited_email is not null and user_id is null;

create index if not exists platform_staff_status_idx on platform_staff (status);
create index if not exists platform_staff_role_idx on platform_staff (role_id);

create table if not exists platform_staff_permission_overrides (
  staff_id      uuid not null references platform_staff(id) on delete cascade,
  permission_id uuid not null references platform_permissions(id) on delete cascade,
  effect        text not null check (effect in ('grant', 'deny')),
  primary key (staff_id, permission_id)
);

drop trigger if exists platform_staff_updated_at on platform_staff;
create trigger platform_staff_updated_at
  before update on platform_staff
  for each row execute function set_updated_at();

-- Helpers ------------------------------------------------------------------
create or replace function public.is_platform_staff(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from platform_staff s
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
  );
$$;

create or replace function public.staff_rank(uid uuid default auth.uid())
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select r.rank
    from platform_staff s
    join platform_roles r on r.id = s.role_id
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
    order by r.rank desc
    limit 1
  ), 0);
$$;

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

  select exists (
    select 1
    from platform_role_permissions rp
    join platform_permissions p on p.id = rp.permission_id
    where rp.role_id = staff_row.role_id and p.key = perm
  ) into has_role;

  select exists (
    select 1
    from platform_staff_permission_overrides o
    join platform_permissions p on p.id = o.permission_id
    where o.staff_id = staff_row.id and p.key = perm and o.effect = 'deny'
  ) into denied;

  if denied then
    return false;
  end if;

  select exists (
    select 1
    from platform_staff_permission_overrides o
    join platform_permissions p on p.id = o.permission_id
    where o.staff_id = staff_row.id and p.key = perm and o.effect = 'grant'
  ) into granted;

  return has_role or granted;
end;
$$;

create or replace function public.can_manage_staff(target_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  caller_rank int;
  target_rank int;
  target_role_key text;
begin
  if caller is null then return false; end if;
  if not public.has_platform_permission('staff.write', caller)
     and not public.has_platform_permission('staff.invite', caller)
     and not public.has_platform_permission('staff.revoke', caller) then
    return false;
  end if;

  caller_rank := public.staff_rank(caller);
  if caller_rank <= 0 then return false; end if;

  select r.rank, r.key into target_rank, target_role_key
  from platform_staff s
  join platform_roles r on r.id = s.role_id
  where s.user_id = target_user_id and s.status in ('active', 'invited', 'suspended')
  limit 1;

  if target_role_key = 'platform_owner' and (
    select key from platform_roles r
    join platform_staff s on s.role_id = r.id
    where s.user_id = caller and s.status = 'active'
    limit 1
  ) is distinct from 'platform_owner' then
    return false;
  end if;

  if target_rank is null then
    return caller_rank >= 70; -- ops+ can invite new staff without target
  end if;

  return caller_rank > target_rank;
end;
$$;

-- Link invite → user on profile presence -----------------------------------
create or replace function public.link_platform_staff_invite()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is not null then
    update platform_staff
    set user_id = new.id,
        status = case when status = 'invited' then 'active' else status end,
        updated_at = now()
    where user_id is null
      and invited_email is not null
      and lower(invited_email) = lower(new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists platform_staff_link_on_profile on profiles;
create trigger platform_staff_link_on_profile
  after insert or update of email on profiles
  for each row execute function public.link_platform_staff_invite();

-- Seed roles ---------------------------------------------------------------
insert into platform_roles (key, name, description, rank) values
  ('platform_owner', 'Platform Owner', 'Ultimate control of the Uniklife platform.', 100),
  ('super_admin', 'Super Admin', 'Full admin console; cannot remove Platform Owner.', 90),
  ('platform_admin', 'Platform Admin', 'Broad platform operations without staff ownership controls.', 80),
  ('operations_manager', 'Operations Manager', 'Day-to-day users, businesses, market and support ops.', 70),
  ('support_executive', 'Support Executive', 'Support tickets, user lookup, limited actions.', 50),
  ('community_manager', 'Community Manager', 'Communities, events, learning content and community health.', 40),
  ('community_moderator', 'Community Moderator', 'Moderation queues and community safety.', 30)
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  rank = excluded.rank;

-- Seed permissions ---------------------------------------------------------
insert into platform_permissions (key, name, description, group_key) values
  ('admin.access', 'Access admin', 'Enter the /admin console', 'system'),
  ('overview.read', 'Overview', 'View admin overview', 'platform'),
  ('users.read', 'Users read', 'View member directory', 'platform'),
  ('users.write', 'Users write', 'Edit member profiles / status', 'platform'),
  ('users.ban', 'Users ban', 'Suspend or ban members', 'platform'),
  ('users.delete', 'Users delete', 'Delete member accounts', 'platform'),
  ('businesses.read', 'Businesses read', 'View businesses', 'platform'),
  ('businesses.write', 'Businesses write', 'Edit businesses', 'platform'),
  ('marketplace.read', 'Marketplace read', 'View marketplace', 'platform'),
  ('marketplace.write', 'Marketplace write', 'Manage products / RFQs', 'platform'),
  ('communities.read', 'Communities read', 'View communities', 'platform'),
  ('communities.write', 'Communities write', 'Manage communities', 'platform'),
  ('learning.read', 'Learning read', 'View LMS', 'platform'),
  ('learning.write', 'Learning write', 'Manage courses', 'platform'),
  ('events.read', 'Events read', 'View events', 'platform'),
  ('events.write', 'Events write', 'Manage events', 'platform'),
  ('moderation.read', 'Moderation read', 'View reports queue', 'trust'),
  ('moderation.write', 'Moderation write', 'Action reports', 'trust'),
  ('crm.read', 'CRM read', 'View CRM', 'trust'),
  ('crm.write', 'CRM write', 'Edit CRM', 'trust'),
  ('support.read', 'Support read', 'View support', 'trust'),
  ('support.write', 'Support write', 'Handle tickets', 'trust'),
  ('security.read', 'Security read', 'View security', 'trust'),
  ('security.write', 'Security write', 'Manage security settings', 'trust'),
  ('logs.read', 'Audit logs', 'View audit logs', 'trust'),
  ('analytics.read', 'Analytics', 'View analytics', 'growth'),
  ('ai.read', 'AI read', 'View AI config', 'growth'),
  ('ai.write', 'AI write', 'Manage AI providers', 'growth'),
  ('communications.read', 'Comms read', 'View communications', 'growth'),
  ('communications.write', 'Comms write', 'Manage communications', 'growth'),
  ('finance.read', 'Finance read', 'View monetization', 'growth'),
  ('finance.write', 'Finance write', 'Manage plans / comps', 'growth'),
  ('notifications.read', 'Notifications read', 'View notification config', 'growth'),
  ('notifications.write', 'Notifications write', 'Manage notifications', 'growth'),
  ('mobile.read', 'Mobile read', 'View mobile config', 'config'),
  ('mobile.write', 'Mobile write', 'Publish mobile config', 'config'),
  ('feed_promo.read', 'Feed showcase read', 'View feed promo', 'config'),
  ('feed_promo.write', 'Feed showcase write', 'Edit feed promo', 'config'),
  ('flags.read', 'Flags read', 'View feature flags', 'config'),
  ('flags.write', 'Flags write', 'Toggle feature flags', 'config'),
  ('database.read', 'Database read', 'View database panel', 'config'),
  ('database.write', 'Database write', 'Dangerous DB actions', 'config'),
  ('storage.read', 'Storage read', 'View storage settings', 'config'),
  ('storage.write', 'Storage write', 'Manage storage providers', 'config'),
  ('cms.read', 'CMS read', 'View CMS', 'config'),
  ('cms.write', 'CMS write', 'Edit CMS', 'config'),
  ('seo.read', 'SEO read', 'View SEO', 'config'),
  ('seo.write', 'SEO write', 'Edit SEO', 'config'),
  ('reports.read', 'Reports', 'View reports', 'config'),
  ('integrations.read', 'Integrations read', 'View API & integrations', 'config'),
  ('integrations.write', 'Integrations write', 'Manage integrations', 'config'),
  ('staff.read', 'Staff read', 'View platform staff', 'staff'),
  ('staff.invite', 'Staff invite', 'Invite staff members', 'staff'),
  ('staff.write', 'Staff write', 'Change roles / overrides', 'staff'),
  ('staff.revoke', 'Staff revoke', 'Suspend or revoke staff', 'staff'),
  ('roles.read', 'Roles read', 'View role packs', 'staff'),
  ('roles.write', 'Roles write', 'Edit role packs', 'staff'),
  ('permissions.override', 'Permission overrides', 'Grant/deny per staff', 'staff'),
  ('demo_data.toggle', 'Demo data', 'Toggle demo content', 'system'),
  ('system.critical', 'Critical system', 'Danger-zone platform actions', 'system')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  group_key = excluded.group_key;

-- Role → permission packs --------------------------------------------------
-- Owner + Super Admin: all permissions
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
  and p.key not in ('system.critical', 'roles.write')
on conflict do nothing;

-- Operations Manager
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key = 'operations_manager'
  and p.key in (
    'admin.access', 'overview.read',
    'users.read', 'users.write', 'users.ban',
    'businesses.read', 'businesses.write',
    'marketplace.read', 'marketplace.write',
    'communities.read', 'communities.write',
    'learning.read', 'events.read', 'events.write',
    'moderation.read', 'moderation.write',
    'crm.read', 'crm.write',
    'support.read', 'support.write',
    'logs.read', 'analytics.read', 'reports.read',
    'notifications.read'
  )
on conflict do nothing;

-- Support Executive
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key = 'support_executive'
  and p.key in (
    'admin.access', 'overview.read',
    'users.read',
    'businesses.read',
    'support.read', 'support.write',
    'crm.read', 'crm.write',
    'logs.read'
  )
on conflict do nothing;

-- Community Manager
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key = 'community_manager'
  and p.key in (
    'admin.access', 'overview.read',
    'communities.read', 'communities.write',
    'learning.read', 'learning.write',
    'events.read', 'events.write',
    'moderation.read', 'moderation.write',
    'cms.read', 'cms.write',
    'feed_promo.read', 'feed_promo.write',
    'users.read'
  )
on conflict do nothing;

-- Community Moderator
insert into platform_role_permissions (role_id, permission_id)
select r.id, p.id
from platform_roles r
cross join platform_permissions p
where r.key = 'community_moderator'
  and p.key in (
    'admin.access', 'overview.read',
    'communities.read',
    'moderation.read', 'moderation.write',
    'users.read',
    'events.read'
  )
on conflict do nothing;

-- Bootstrap Platform Owner (by profile email) ------------------------------
insert into platform_staff (user_id, role_id, status, invited_email, notes)
select p.id, r.id, 'active', lower(p.email), 'Bootstrap Platform Owner'
from profiles p
cross join platform_roles r
where r.key = 'platform_owner'
  and lower(p.email) = 'unikbizpro@gmail.com'
on conflict (user_id) do update
  set role_id = excluded.role_id,
      status = 'active',
      updated_at = now();

-- If profile not yet present, leave an invite row for the owner email
insert into platform_staff (user_id, role_id, status, invited_email, notes)
select null, r.id, 'invited', 'unikbizpro@gmail.com', 'Bootstrap Platform Owner (pending profile)'
from platform_roles r
where r.key = 'platform_owner'
  and not exists (
    select 1 from platform_staff s
    where s.user_id is not null
      and s.user_id in (select id from profiles where lower(email) = 'unikbizpro@gmail.com')
  )
  and not exists (
    select 1 from platform_staff s
    where s.invited_email is not null and lower(s.invited_email) = 'unikbizpro@gmail.com'
  );

-- RLS ----------------------------------------------------------------------
alter table platform_roles enable row level security;
alter table platform_permissions enable row level security;
alter table platform_role_permissions enable row level security;
alter table platform_staff enable row level security;
alter table platform_staff_permission_overrides enable row level security;

drop policy if exists p_platform_roles_read on platform_roles;
create policy p_platform_roles_read on platform_roles
  for select to authenticated
  using (public.is_platform_staff());

drop policy if exists p_platform_roles_write on platform_roles;
create policy p_platform_roles_write on platform_roles
  for all to authenticated
  using (public.has_platform_permission('roles.write'))
  with check (public.has_platform_permission('roles.write'));

drop policy if exists p_platform_permissions_read on platform_permissions;
create policy p_platform_permissions_read on platform_permissions
  for select to authenticated
  using (public.is_platform_staff());

drop policy if exists p_platform_rp_read on platform_role_permissions;
create policy p_platform_rp_read on platform_role_permissions
  for select to authenticated
  using (public.is_platform_staff());

drop policy if exists p_platform_rp_write on platform_role_permissions;
create policy p_platform_rp_write on platform_role_permissions
  for all to authenticated
  using (public.has_platform_permission('roles.write'))
  with check (public.has_platform_permission('roles.write'));

drop policy if exists p_platform_staff_read on platform_staff;
create policy p_platform_staff_read on platform_staff
  for select to authenticated
  using (
    public.has_platform_permission('staff.read')
    or user_id = auth.uid()
    or (
      invited_email is not null
      and lower(invited_email) = lower(coalesce(
        (select email from profiles where id = auth.uid()), ''
      ))
    )
  );

drop policy if exists p_platform_staff_insert on platform_staff;
create policy p_platform_staff_insert on platform_staff
  for insert to authenticated
  with check (
    public.has_platform_permission('staff.invite')
    or public.has_platform_permission('staff.write')
  );

drop policy if exists p_platform_staff_update on platform_staff;
create policy p_platform_staff_update on platform_staff
  for update to authenticated
  using (
    public.has_platform_permission('staff.write')
    or public.has_platform_permission('staff.revoke')
  )
  with check (
    public.has_platform_permission('staff.write')
    or public.has_platform_permission('staff.revoke')
  );

drop policy if exists p_platform_staff_delete on platform_staff;
create policy p_platform_staff_delete on platform_staff
  for delete to authenticated
  using (public.has_platform_permission('staff.revoke'));

drop policy if exists p_platform_overrides_read on platform_staff_permission_overrides;
create policy p_platform_overrides_read on platform_staff_permission_overrides
  for select to authenticated
  using (public.is_platform_staff());

drop policy if exists p_platform_overrides_write on platform_staff_permission_overrides;
create policy p_platform_overrides_write on platform_staff_permission_overrides
  for all to authenticated
  using (public.has_platform_permission('permissions.override'))
  with check (public.has_platform_permission('permissions.override'));

-- audit_logs: staff with logs.read can select
drop policy if exists p_audit_logs_staff_read on audit_logs;
create policy p_audit_logs_staff_read on audit_logs
  for select to authenticated
  using (public.has_platform_permission('logs.read'));

drop policy if exists p_audit_logs_staff_insert on audit_logs;
create policy p_audit_logs_staff_insert on audit_logs
  for insert to authenticated
  with check (public.is_platform_staff() and actor_id = auth.uid());

grant select on platform_roles, platform_permissions, platform_role_permissions to authenticated;
grant select, insert, update, delete on platform_staff to authenticated;
grant select, insert, update, delete on platform_staff_permission_overrides to authenticated;
grant select, insert on audit_logs to authenticated;

-- Bootstrap claim: allow seed owner email to self-link once if invited/missing ---
create or replace function public.claim_platform_owner_bootstrap()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  em text;
  owner_role uuid;
begin
  if uid is null then return false; end if;
  select lower(email) into em from auth.users where id = uid;
  if em is distinct from 'unikbizpro@gmail.com' then
    return false;
  end if;

  select id into owner_role from platform_roles where key = 'platform_owner' limit 1;
  if owner_role is null then return false; end if;

  update platform_staff
  set user_id = uid, status = 'active', updated_at = now(), role_id = owner_role
  where status in ('invited', 'active')
    and (
      user_id = uid
      or (invited_email is not null and lower(invited_email) = em)
    );

  if not exists (select 1 from platform_staff where user_id = uid and status = 'active') then
    insert into platform_staff (user_id, role_id, status, invited_email, notes)
    values (uid, owner_role, 'active', em, 'Bootstrap Platform Owner')
    on conflict (user_id) do update
      set role_id = excluded.role_id, status = 'active', updated_at = now();
  end if;

  return true;
end;
$$;

grant execute on function public.is_platform_staff(uuid) to authenticated, anon;
grant execute on function public.staff_rank(uuid) to authenticated, anon;
grant execute on function public.has_platform_permission(text, uuid) to authenticated, anon;
grant execute on function public.can_manage_staff(uuid) to authenticated;
grant execute on function public.claim_platform_owner_bootstrap() to authenticated;
