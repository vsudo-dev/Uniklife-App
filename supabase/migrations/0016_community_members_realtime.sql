-- ============================================================================
--  0016_community_members_realtime.sql — live member list on community pages
-- ============================================================================

do $$
begin
  alter publication supabase_realtime add table public.community_members;
exception when duplicate_object then
  raise notice 'community_members already on supabase_realtime';
end $$;
