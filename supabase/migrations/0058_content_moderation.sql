-- ============================================================================
--  Uniklife — 0058_content_moderation.sql
--  Proactive content moderation. Staff can review EVERY post, requirement (rfq)
--  and product from the admin Moderation queue — not only reported ones.
--
--  Model:
--   • admin_status 'active' | 'hidden'  — reversible take-down. 'hidden' rows
--     disappear from the public feed / marketplace via RLS, but stay visible to
--     their author/owner and to platform staff.
--   • "Remove" reuses the existing deleted_at soft-delete (already filtered by
--     the app everywhere and reversible by clearing it).
--   • moderated_at / moderated_by record who acted and when.
--
--  posts / products / rfqs are already on the supabase_realtime publication
--  (0004_realtime_content.sql), so the admin queue streams changes live.
--  Run AFTER 0057_db_performance.sql.
-- ============================================================================

-- 1. Moderation columns ------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['posts','products','rfqs'] loop
    execute format($f$
      alter table public.%1$I
        add column if not exists admin_status text not null default 'active'
          check (admin_status in ('active','hidden')),
        add column if not exists admin_note  text,
        add column if not exists moderated_at timestamptz,
        add column if not exists moderated_by uuid references public.profiles(id) on delete set null;
    $f$, t);
    execute format(
      'create index if not exists %1$I on public.%2$I (admin_status) where admin_status <> ''active'';',
      t || '_admin_status_idx', t);
  end loop;
end $$;

-- 2. Public reads exclude hidden content; owner + staff still see it ----------
drop policy if exists p_post_read on public.posts;
create policy p_post_read on public.posts for select using (
  (admin_status = 'active'
    or author_id = (select auth.uid())
    or (select public.is_platform_staff()))
  and (
    visibility = 'public'
    or author_id = (select auth.uid())
    or (visibility in ('connections','followers','communities')
        and public.is_connected(author_id))
    or (select public.is_platform_staff())
  )
);

drop policy if exists p_prod_read on public.products;
create policy p_prod_read on public.products for select using (
  admin_status = 'active'
  or (select public.is_platform_staff())
  or public.owns_business(business_id)
);

drop policy if exists p_rfq_read on public.rfqs;
create policy p_rfq_read on public.rfqs for select using (
  admin_status = 'active'
  or buyer_id = (select auth.uid())
  or (select public.is_platform_staff())
);

-- 3. Staff may write moderation state on any row -----------------------------
--    (composes as OR with the existing author/owner write policies)
drop policy if exists p_post_staff_update on public.posts;
create policy p_post_staff_update on public.posts for update to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_prod_staff_update on public.products;
create policy p_prod_staff_update on public.products for update to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));

drop policy if exists p_rfq_staff_update on public.rfqs;
create policy p_rfq_staff_update on public.rfqs for update to authenticated
  using ((select public.is_platform_staff()))
  with check ((select public.is_platform_staff()));
