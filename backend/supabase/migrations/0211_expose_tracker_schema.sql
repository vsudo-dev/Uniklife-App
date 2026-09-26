-- Let the API see the `tracker` schema.
--
-- Every tracker call was failing with "Invalid schema: tracker". PostgREST only
-- answers for schemas it has been told to expose, and it had only ever been
-- told about `public` and `graphql_public`, so the whole module was unreachable
-- even though its tables, policies and functions were live.
--
-- The usual way to change this is the dashboard (Settings → API → Exposed
-- schemas). PostgREST also reads its own settings out of the database, which is
-- what this does, so the fix travels with the migrations instead of living only
-- in someone's browser history.
--
-- Two things make this safe to run:
--
--   · It never replaces the list, it appends to it. The current value is read
--     first and `tracker` is added only if it is missing, so a schema someone
--     exposed earlier cannot be dropped by this migration.
--   · Exposing a schema grants nothing. Every tracker table has row-level
--     security enabled and `anon` has no privileges on any of them, so what a
--     caller may read or write is decided by the policies in 0208, exactly as
--     it was before.
--
-- It prints the old and new values as notices so the change is visible in the
-- push output rather than silent.
--
-- To undo: `alter role authenticator reset pgrst.db_schemas;` followed by
-- `notify pgrst, 'reload config';` — that returns control to the dashboard
-- setting.

do $$
declare
  current_list text;
  new_list     text;
begin
  -- Whatever PostgREST is currently reading out of the database, if anything.
  select split_part(cfg, '=', 2)
    into current_list
    from pg_roles r,
         lateral unnest(coalesce(r.rolconfig, '{}')) as cfg
   where r.rolname = 'authenticator'
     and cfg like 'pgrst.db_schemas=%'
   limit 1;

  -- No in-database override yet: start from what this project has always
  -- exposed. Matches `schemas` in supabase/config.toml.
  if current_list is null or btrim(current_list) = '' then
    current_list := 'public, graphql_public';
    raise notice 'pgrst.db_schemas was not set in-database; starting from the project default';
  end if;

  raise notice 'pgrst.db_schemas before: %', current_list;

  if exists (
    select 1
      from unnest(string_to_array(current_list, ',')) s
     where btrim(s) = 'tracker'
  ) then
    new_list := current_list;
    raise notice 'tracker was already exposed; nothing to change';
  else
    new_list := current_list || ', tracker';
  end if;

  raise notice 'pgrst.db_schemas after:  %', new_list;

  execute format('alter role authenticator set pgrst.db_schemas = %L', new_list);
end $$;

-- Pick it up without waiting for a restart.
notify pgrst, 'reload config';
