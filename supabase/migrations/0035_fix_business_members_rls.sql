-- ============================================================================
--  0035_fix_business_members_rls.sql
--  Fix: "infinite recursion detected in policy for relation business_members"
--
--  Policies on business_members were querying business_members under RLS,
--  which re-entered the same policy. Use SECURITY DEFINER helpers that
--  bypass RLS for membership checks, then rewrite all dependent policies.
-- ============================================================================

-- Helpers (bypass RLS — only used from policies / trusted RPCs) ------------
create or replace function public.is_business_member(
  bid uuid,
  uid uuid default auth.uid()
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members m
    where m.business_id = bid
      and m.user_id = uid
      and m.status = 'active'
  );
$$;

create or replace function public.is_business_admin(
  bid uuid,
  uid uuid default auth.uid()
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members m
    where m.business_id = bid
      and m.user_id = uid
      and m.status = 'active'
      and m.role in ('owner', 'co_owner', 'admin')
  )
  or exists (
    select 1
    from public.businesses b
    where b.id = bid
      and b.owner_id = uid
  );
$$;

create or replace function public.is_business_manager(
  bid uuid,
  uid uuid default auth.uid()
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members m
    where m.business_id = bid
      and m.user_id = uid
      and m.status = 'active'
      and m.role in ('owner', 'co_owner', 'admin', 'manager')
  )
  or exists (
    select 1
    from public.businesses b
    where b.id = bid
      and b.owner_id = uid
  );
$$;

grant execute on function public.is_business_member(uuid, uuid) to authenticated, anon;
grant execute on function public.is_business_admin(uuid, uuid) to authenticated, anon;
grant execute on function public.is_business_manager(uuid, uuid) to authenticated, anon;

-- business_members policies ------------------------------------------------
drop policy if exists p_biz_members_read on public.business_members;
drop policy if exists p_biz_members_write on public.business_members;

-- Own row, teammate (via definer fn), owner of business, or platform staff
create policy p_biz_members_read on public.business_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_business_member(business_id, auth.uid())
    or exists (
      select 1 from public.businesses b
      where b.id = business_members.business_id
        and b.owner_id = auth.uid()
    )
    or public.is_platform_staff()
  );

-- Insert: self-join (owner bootstrap / accept invite) or admin / staff
-- Update/Delete: admins or staff
create policy p_biz_members_insert on public.business_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or public.is_business_admin(business_id, auth.uid())
    or public.is_platform_staff()
  );

create policy p_biz_members_update on public.business_members
  for update to authenticated
  using (
    public.is_business_admin(business_id, auth.uid())
    or public.is_platform_staff()
  )
  with check (
    public.is_business_admin(business_id, auth.uid())
    or public.is_platform_staff()
  );

create policy p_biz_members_delete on public.business_members
  for delete to authenticated
  using (
    user_id = auth.uid()
    or public.is_business_admin(business_id, auth.uid())
    or public.is_platform_staff()
  );

-- businesses policies — no direct EXISTS on business_members under RLS -----
drop policy if exists p_biz_read on public.businesses;
drop policy if exists p_biz_read_anon on public.businesses;
drop policy if exists p_biz_insert on public.businesses;
drop policy if exists p_biz_update on public.businesses;
drop policy if exists p_biz_delete on public.businesses;

create policy p_biz_read on public.businesses
  for select to authenticated
  using (
    (status in ('active', 'draft') and (published = true or owner_id = auth.uid()))
    or owner_id = auth.uid()
    or public.is_business_member(id, auth.uid())
    or public.is_platform_staff()
  );

create policy p_biz_read_anon on public.businesses
  for select to anon
  using (status = 'active' and published = true);

create policy p_biz_insert on public.businesses
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (public.can_create_business(auth.uid()) or public.is_platform_staff())
  );

create policy p_biz_update on public.businesses
  for update to authenticated
  using (
    owner_id = auth.uid()
    or public.is_business_manager(id, auth.uid())
    or public.is_platform_staff()
  )
  with check (
    owner_id = auth.uid()
    or public.is_business_manager(id, auth.uid())
    or public.is_platform_staff()
  );

create policy p_biz_delete on public.businesses
  for delete to authenticated
  using (owner_id = auth.uid() or public.is_platform_staff());
