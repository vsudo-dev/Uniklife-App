-- ============================================================================
--  0015_community_avatar.sql — community profile photo (DP) beside cover_url
-- ============================================================================

alter table communities
  add column if not exists avatar_url text;
