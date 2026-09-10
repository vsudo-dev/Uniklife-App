-- ============================================================================
--  0188_drop_probe_oauth_trigger.sql
--
--  Removes the temporary catalog probe added by 0187. It answered its question:
--
--    trigger_exists    true
--    function_exists   true
--    auth_users_owner  supabase_auth_admin
--
--  so 0186 did create its trigger on auth.users despite that table being owned
--  by supabase_auth_admin. The behavioural test that suggested otherwise — an
--  Admin API user creation with provider google, which succeeded — was a false
--  negative: GoTrue sets app_metadata outside the INSERT the trigger inspects.
--
--  Nothing needs the probe now, and a function that reads pg_catalog has no
--  business staying in a production schema.
-- ============================================================================

drop function if exists public.__probe_oauth_trigger();
