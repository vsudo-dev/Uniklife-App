-- ============================================================================
--  0034_admin_users_businesses.sql
--  Admin user management + business moderation:
--    • profiles.account_status (active / pending / suspended / banned)
--    • staff can update member profiles (status, trust) via RLS
--    • staff can read all businesses including draft / suspended / deleted
-- ============================================================================

-- Account status for platform members --------------------------------------
alter table public.profiles
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active', 'pending', 'suspended', 'banned'));

create index if not exists profiles_account_status_idx
  on public.profiles (account_status)
  where account_status <> 'active';

comment on column public.profiles.account_status is
  'Platform member lifecycle: active | pending | suspended | banned. Managed by staff.';

-- Staff may update any profile (ban / suspend / trust edits) ---------------
drop policy if exists p_profiles_staff_update on public.profiles;
create policy p_profiles_staff_update on public.profiles
  for update to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

-- Ensure platform staff always see every business row (incl. suspended) ----
-- (0032 already includes is_platform_staff() on read/update; keep idempotent)
drop policy if exists p_biz_read on public.businesses;
create policy p_biz_read on public.businesses
  for select to authenticated
  using (
    (status in ('active', 'draft') and (published = true or owner_id = auth.uid()))
    or owner_id = auth.uid()
    or exists (
      select 1 from public.business_members m
      where m.business_id = businesses.id
        and m.user_id = auth.uid()
        and m.status = 'active'
    )
    or public.is_platform_staff()
  );
