-- ============================================================================
--  0017_community_invite_policy.sql
--  Allow community owners/admins to add members (invite).
--  Members can still self-join via the existing p_cmem_join policy.
-- ============================================================================

drop policy if exists p_cmem_invite on community_members;
create policy p_cmem_invite on community_members
  for insert
  with check (
    user_id = auth.uid()
    or public.is_community_admin(community_id)
  );

-- Ensure discussion replies stream live
do $$
begin
  alter publication supabase_realtime add table public.discussion_replies;
exception when duplicate_object then
  raise notice 'discussion_replies already on realtime';
when undefined_object then
  raise notice 'realtime publication missing — skip';
end $$;
