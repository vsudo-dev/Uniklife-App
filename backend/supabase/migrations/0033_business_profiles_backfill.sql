-- ============================================================================
--  0033_business_profiles_backfill.sql
--  Ensure previously created businesses appear in Business Profiles:
--  status/published defaults, owner memberships, plan_key.
-- ============================================================================

-- Normalize legacy rows
update businesses
set status = 'active'
where status is null or status = '';

update businesses
set published = true
where published is null or (published = false and owner_id is not null and name is not null and name <> '');

update businesses
set plan_key = 'free'
where plan_key is null or plan_key = '';

-- Re-backfill owner memberships for every owned business
insert into business_members (business_id, user_id, role, status)
select b.id, b.owner_id, 'owner'::business_member_role, 'active'
from businesses b
where b.owner_id is not null
  and coalesce(b.status, 'active') <> 'deleted'
on conflict (business_id, user_id) do update
  set role = case
        when business_members.role = 'owner' then business_members.role
        else 'owner'::business_member_role
      end,
      status = 'active',
      updated_at = now();

-- If profile has no active business, pick oldest owned
update profiles p
set active_business_id = sub.id
from (
  select distinct on (owner_id) owner_id, id
  from businesses
  where owner_id is not null and coalesce(status, 'active') <> 'deleted'
  order by owner_id, created_at asc
) sub
where p.id = sub.owner_id
  and p.active_business_id is null;
