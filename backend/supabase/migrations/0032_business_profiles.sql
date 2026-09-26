-- ============================================================================
--  0032_business_profiles.sql
--  Multi-business profiles: memberships, per-business plan, included limits,
--  addon pricing, followers/fans, status. Personal profile stays separate.
-- ============================================================================

-- Business fields for profiles module --------------------------------------
alter table businesses
  add column if not exists business_type text,
  add column if not exists industry text,
  add column if not exists status text not null default 'active'
    check (status in ('draft', 'active', 'suspended', 'deleted')),
  add column if not exists published boolean not null default false,
  add column if not exists address text,
  add column if not exists hours jsonb,
  add column if not exists health_score int not null default 0,
  add column if not exists follower_count int not null default 0,
  add column if not exists fan_count int not null default 0,
  add column if not exists plan_key text not null default 'free',
  add column if not exists plan_valid_until timestamptz;

create index if not exists businesses_owner_status_idx
  on businesses (owner_id, status) where owner_id is not null;

-- Memberships (multi-user roles per business) ------------------------------
create type business_member_role as enum (
  'owner', 'co_owner', 'admin', 'manager',
  'sales', 'marketing', 'finance', 'support', 'operations', 'warehouse', 'custom'
);

create table if not exists business_members (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references businesses(id) on delete cascade,
  user_id      uuid not null references profiles(id) on delete cascade,
  role         business_member_role not null default 'manager',
  custom_title text,
  status       text not null default 'active'
                 check (status in ('active', 'invited', 'suspended', 'left')),
  invited_email text,
  invited_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (business_id, user_id)
);

create index if not exists business_members_user_idx
  on business_members (user_id, status);

drop trigger if exists business_members_updated_at on business_members;
create trigger business_members_updated_at
  before update on business_members
  for each row execute function set_updated_at();

-- Backfill owners as members -----------------------------------------------
insert into business_members (business_id, user_id, role, status)
select b.id, b.owner_id, 'owner', 'active'
from businesses b
where b.owner_id is not null
on conflict (business_id, user_id) do nothing;

-- Included businesses by account plan --------------------------------------
create table if not exists plan_business_limits (
  plan_key           text primary key,
  included_businesses int not null,  -- -1 = unlimited
  updated_at         timestamptz not null default now()
);

insert into plan_business_limits (plan_key, included_businesses) values
  ('free', 1),
  ('starter', 1),
  ('professional', 3),
  ('business', 10),
  ('enterprise', -1)
on conflict (plan_key) do update set included_businesses = excluded.included_businesses;

-- Extra business add-on prices (admin configurable) ------------------------
create table if not exists business_addon_pricing (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null,
  price_inr   numeric(12,2) not null,
  period      text not null default 'year' check (period in ('month', 'year')),
  active      boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

insert into business_addon_pricing (key, name, price_inr, period, sort_order) values
  ('extra_biz_basic', 'Extra business · Basic', 1000, 'year', 10),
  ('extra_biz_plus', 'Extra business · Plus', 2500, 'year', 20),
  ('extra_biz_pro', 'Extra business · Pro', 5000, 'year', 30)
on conflict (key) do update set
  name = excluded.name,
  price_inr = excluded.price_inr,
  period = excluded.period,
  sort_order = excluded.sort_order;

-- Purchased extra slots per user -------------------------------------------
create table if not exists user_business_slots (
  user_id        uuid primary key references profiles(id) on delete cascade,
  extra_slots    int not null default 0,
  updated_at     timestamptz not null default now()
);

-- Active business preference -----------------------------------------------
alter table profiles
  add column if not exists active_business_id uuid references businesses(id) on delete set null;

-- Followers / fans (business-scoped, separate from personal) ---------------
create table if not exists business_followers (
  business_id uuid not null references businesses(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  kind        text not null default 'follower'
                check (kind in ('follower', 'fan', 'customer', 'partner', 'supplier')),
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id, kind)
);

-- Helpers ------------------------------------------------------------------
create or replace function public.user_business_quota(uid uuid)
returns table (included int, extra int, used int, remaining int)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  plan text := 'free';
  incl int := 1;
  ext int := 0;
  u int := 0;
begin
  select coalesce(plan_key, 'free') into plan
  from user_subscriptions
  where user_id = uid and status in ('active', 'trialing')
  order by updated_at desc nulls last
  limit 1;

  select included_businesses into incl
  from plan_business_limits where plan_key = plan;
  if incl is null then incl := 1; end if;

  select coalesce(extra_slots, 0) into ext
  from user_business_slots where user_id = uid;
  if ext is null then ext := 0; end if;

  select count(*)::int into u
  from business_members m
  join businesses b on b.id = m.business_id
  where m.user_id = uid
    and m.role in ('owner', 'co_owner')
    and m.status = 'active'
    and b.status <> 'deleted';

  return query select
    incl,
    ext,
    u,
    case when incl < 0 then -1 else greatest(0, incl + ext - u) end;
end;
$$;

create or replace function public.can_create_business(uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when uid is null then false
    when (select remaining from public.user_business_quota(uid)) = -1 then true
    when (select remaining from public.user_business_quota(uid)) > 0 then true
    else false
  end;
$$;

grant execute on function public.user_business_quota(uuid) to authenticated;
grant execute on function public.can_create_business(uuid) to authenticated;

-- RLS ----------------------------------------------------------------------
alter table business_members enable row level security;
alter table plan_business_limits enable row level security;
alter table business_addon_pricing enable row level security;
alter table user_business_slots enable row level security;
alter table business_followers enable row level security;

create policy p_biz_members_read on business_members for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from business_members m2
      where m2.business_id = business_members.business_id
        and m2.user_id = auth.uid()
        and m2.status = 'active'
    )
    or public.is_platform_staff()
  );

create policy p_biz_members_write on business_members for all to authenticated
  using (
    exists (
      select 1 from business_members m
      where m.business_id = business_members.business_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'co_owner', 'admin')
        and m.status = 'active'
    )
    or public.is_platform_staff()
  )
  with check (
    exists (
      select 1 from business_members m
      where m.business_id = business_members.business_id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'co_owner', 'admin')
        and m.status = 'active'
    )
    or user_id = auth.uid()  -- accept invite
    or public.is_platform_staff()
  );

create policy p_plan_biz_limits_read on plan_business_limits for select to authenticated using (true);
create policy p_plan_biz_limits_write on plan_business_limits for all to authenticated
  using (public.has_platform_permission('finance.write') or public.has_platform_permission('settings.configure'))
  with check (public.has_platform_permission('finance.write') or public.has_platform_permission('settings.configure'));

create policy p_biz_addon_read on business_addon_pricing for select to authenticated using (true);
create policy p_biz_addon_write on business_addon_pricing for all to authenticated
  using (public.has_platform_permission('finance.write') or public.is_platform_staff())
  with check (public.has_platform_permission('finance.write') or public.is_platform_staff());

create policy p_user_biz_slots_read on user_business_slots for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());
create policy p_user_biz_slots_write on user_business_slots for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

create policy p_biz_followers_read on business_followers for select to authenticated using (true);
create policy p_biz_followers_write on business_followers for all to authenticated
  using (user_id = auth.uid() or public.is_platform_staff())
  with check (user_id = auth.uid() or public.is_platform_staff());

-- Replace legacy open policies with multi-business aware ones
drop policy if exists p_biz_read on businesses;
drop policy if exists p_biz_write on businesses;
drop policy if exists p_businesses_member_read on businesses;
drop policy if exists p_businesses_owner_insert on businesses;
drop policy if exists p_businesses_member_update on businesses;

create policy p_biz_read on businesses for select to authenticated
  using (
    (status in ('active', 'draft') and (published = true or owner_id = auth.uid()))
    or owner_id = auth.uid()
    or exists (
      select 1 from business_members m
      where m.business_id = businesses.id and m.user_id = auth.uid() and m.status = 'active'
    )
    or public.is_platform_staff()
  );

-- Public directory still needs anon read of published businesses
create policy p_biz_read_anon on businesses for select to anon
  using (status = 'active' and published = true);

create policy p_biz_insert on businesses for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (public.can_create_business(auth.uid()) or public.is_platform_staff())
  );

create policy p_biz_update on businesses for update to authenticated
  using (
    owner_id = auth.uid()
    or exists (
      select 1 from business_members m
      where m.business_id = businesses.id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'co_owner', 'admin', 'manager')
        and m.status = 'active'
    )
    or public.is_platform_staff()
  )
  with check (
    owner_id = auth.uid()
    or exists (
      select 1 from business_members m
      where m.business_id = businesses.id
        and m.user_id = auth.uid()
        and m.role in ('owner', 'co_owner', 'admin', 'manager')
        and m.status = 'active'
    )
    or public.is_platform_staff()
  );

create policy p_biz_delete on businesses for delete to authenticated
  using (owner_id = auth.uid() or public.is_platform_staff());

grant select, insert, update, delete on business_members to authenticated;
grant select on plan_business_limits, business_addon_pricing to authenticated;
grant select, insert, update on user_business_slots to authenticated;
grant select, insert, update, delete on business_followers to authenticated;
