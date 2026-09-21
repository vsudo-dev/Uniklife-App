-- ============================================================================
--  0235 — platform staff can actually manage community membership
--
--  The admin console's community detail page has Promote and Remove buttons on
--  the member roster. They were `toast("<name> promoted to moderator")` with no
--  write behind them, and wiring them to the existing
--  `setCommunityMemberRole` / `removeCommunityMember` helpers was not enough:
--
--      UPDATE  p_cmem_admin   using (is_community_admin(community_id))
--      DELETE  p_cmem_leave   using (user_id = auth.uid()
--                                    or is_community_admin(community_id))
--
--  Both ask whether the caller runs THAT COMMUNITY. A Platform Owner does not,
--  so the update matched zero rows — and PostgREST answers 204 for an UPDATE
--  that changed nothing, exactly as it does for one that worked. The helper
--  returns `{ error: null }` and the console says "promoted". Swapping a toast
--  with no write for a toast with a write that silently does nothing is no
--  improvement.
--
--  Proven before writing this: signed in as the Platform Owner, PATCHing a
--  member's role returned 204 and the role stayed `member`. The DELETE appeared
--  to work only because the test removed the caller's own row, which
--  `user_id = auth.uid()` allows — a staff member removing anybody else would
--  have failed the same silent way.
--
--  This is the same shape as the `deleteEventRemote` bug already recorded in
--  the changelog (reported success on a silent RLS failure) and as migration
--  0228, where the events policies had no host clause though the UI assumed one.
--
--  The community's own admins keep every power they had; a staff clause is
--  added beside them, not in place of them. Role changes need
--  `communities.write`, removals `communities.delete` — removing somebody from
--  a community is the destructive one and is not implied by being able to edit.
-- ============================================================================

begin;

drop policy if exists p_cmem_admin on public.community_members;
create policy p_cmem_admin on public.community_members for update
  using (
    is_community_admin(community_id)
    or (select public.has_platform_permission('communities.write'))
  )
  with check (
    is_community_admin(community_id)
    or (select public.has_platform_permission('communities.write'))
  );

drop policy if exists p_cmem_leave on public.community_members;
create policy p_cmem_leave on public.community_members for delete
  using (
    -- Anyone may leave a community they are in.
    user_id = (select auth.uid())
    or is_community_admin(community_id)
    or (select public.has_platform_permission('communities.delete'))
  );

comment on policy p_cmem_admin on public.community_members is
  'Community admins and platform staff holding communities.write may change a member role. The staff clause was added in 0235: without it the admin console''s Promote button updated zero rows and PostgREST answered 204, so the UI reported success.';

commit;
