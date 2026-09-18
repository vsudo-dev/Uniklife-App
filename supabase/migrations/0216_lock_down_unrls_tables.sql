-- ============================================================================
--  0216 — two tables the default-privileges trap caught again
--
--  Found during a platform-wide security pass (2026-09-18) via
--  `supabase db advisors --type security`, ERROR level:
--
--    · public.platform_features_retired  (created 0202, `LIKE ... INCLUDING
--      ALL` from platform_features — which copies constraints/defaults/
--      indexes, not row-level security or grants)
--    · public.archived_district_rooms    (created 0207, a plain `create
--      table` with no RLS/grant statements at all)
--
--  Neither ever enabled RLS, and this project's default privileges grant ALL
--  on every new relation in `public` to anon and authenticated — the exact
--  trap 0193 already documented and fixed once for `affiliate_balances`.
--  Verified live with the publishable key, signed in as nobody:
--  GET /rest/v1/platform_features_retired and
--  GET /rest/v1/archived_district_rooms both returned 200 with real rows.
--
--  Neither table is read by any client — `platform_features_retired` is a
--  pruning backup (0202's own comment: the rows it holds are "never read by
--  any trigger, edge function or screen"), and `archived_district_rooms` is
--  0207's audit trail for reversing an archive, read only by admin tooling.
--  So both get the same treatment: RLS on, staff can read (useful for
--  debugging from the admin panel), nobody else can read or write anything.
-- ============================================================================

begin;

alter table public.platform_features_retired enable row level security;
alter table public.archived_district_rooms   enable row level security;

drop policy if exists p_features_retired_staff_read on public.platform_features_retired;
create policy p_features_retired_staff_read on public.platform_features_retired
  for select to authenticated using (public.is_platform_staff());

drop policy if exists p_archived_rooms_staff_read on public.archived_district_rooms;
create policy p_archived_rooms_staff_read on public.archived_district_rooms
  for select to authenticated using (public.is_platform_staff());

-- Belt and braces, same as 0193: a narrower policy does not undo a wider
-- default-privilege grant that already exists. Revoke it explicitly.
revoke all on public.platform_features_retired from anon, authenticated;
revoke all on public.archived_district_rooms   from anon, authenticated;
grant select on public.platform_features_retired to authenticated;
grant select on public.archived_district_rooms   to authenticated;

comment on table public.platform_features_retired is
  'Pruning backup from 0202 — retired feature-registry rows, never read by
   the app. RLS is ON, staff-only: this had neither RLS nor a grant revoke
   until 0216, and default privileges had already made it world-readable.';

comment on table public.archived_district_rooms is
  '0207''s audit trail for reversing a community-room archive. RLS is ON,
   staff-only: this had no RLS at all until 0216, and default privileges
   had already made it world-readable.';

commit;
