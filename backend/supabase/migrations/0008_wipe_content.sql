-- ============================================================================
--  0008_wipe_content.sql  —  CLEAN SLATE
--
--  Empties ALL app content & activity so everything is recreated from the
--  user side (posts, businesses, products, communities, events, courses, RFQs,
--  messages, reviews, follows…) and the admin side.
--
--  KEEPS: the schema, RLS policies, triggers/functions, app config
--  (system_settings, feature_flags, leaderboard_settings), and — by default —
--  auth accounts + their `profiles` rows, so existing logins still work.
--
--  ⚠️  DESTRUCTIVE and IRREVERSIBLE. There is no undo. Take a backup first
--      (Supabase dashboard → Database → Backups) if you might want the seed data.
--
--  Idempotent: safe to run more than once. TRUNCATE … CASCADE clears dependents.
-- ============================================================================

do $$
declare
  r record;
  -- Tables to PRESERVE (schema config + migration history + identity).
  keep text[] := array[
    'schema_migrations',
    'system_settings',
    'feature_flags',
    'leaderboard_settings',
    'profiles'            -- keep accounts' profile rows (remove from keep[] for a full nuke)
  ];
begin
  for r in (
    select tablename
    from pg_tables
    where schemaname = 'public'
      and tablename <> all(keep)
  ) loop
    execute format('truncate table public.%I restart identity cascade;', r.tablename);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- FULL NUKE (optional) — also delete every account so the app is 100% empty and
-- everyone (including you) re-signs up from scratch. Uncomment to include:
--
--   truncate table public.profiles restart identity cascade;
--   delete from auth.users;
-- ----------------------------------------------------------------------------
