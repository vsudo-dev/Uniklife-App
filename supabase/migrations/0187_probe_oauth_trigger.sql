-- ============================================================================
--  0187_probe_oauth_trigger.sql   (temporary — dropped by 0188)
--
--  0186 creates its trigger inside a DO block that turns any failure into a
--  NOTICE, so "the migration succeeded" says nothing about whether the trigger
--  exists. A behavioural test through the Admin API was inconclusive: a
--  Google-shaped user was created successfully, but that could mean the trigger
--  is absent OR that GoTrue sets app_metadata after the insert the trigger
--  watches.
--
--  This reads the catalog directly and answers the question. It is dropped
--  again by 0188 immediately afterwards.
-- ============================================================================

create or replace function public.__probe_oauth_trigger()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'trigger_exists', exists (
      select 1
        from pg_catalog.pg_trigger t
        join pg_catalog.pg_class c on c.oid = t.tgrelid
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where t.tgname = 'tr_check_oauth_signup_allowed'
         and n.nspname = 'auth'
         and c.relname = 'users'
         and not t.tgisinternal
    ),
    'function_exists', exists (
      select 1
        from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'check_oauth_signup_allowed'
    ),
    'auth_users_owner', (
      select pg_catalog.pg_get_userbyid(c.relowner)
        from pg_catalog.pg_class c
        join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'auth' and c.relname = 'users'
    )
  );
$$;

-- Same rule this repo applies to every definer function: anon gets nothing.
revoke all on function public.__probe_oauth_trigger() from public, anon, authenticated;
grant execute on function public.__probe_oauth_trigger() to service_role;
