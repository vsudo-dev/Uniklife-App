-- ============================================================================
--  0192 — anon and authenticated stop holding rights on the SHAPE of tables
--
--  WHAT WAS FOUND, AND HOW
--
--  0191 created `message_reactions` and granted `select, insert, delete` to
--  authenticated. Reading the live grants afterwards showed seven privileges,
--  not three — including TRUNCATE. The grant statement had added nothing,
--  because this project carries Supabase's stock default privileges:
--
--    alter default privileges in schema public
--      grant all on tables to anon, authenticated, service_role;
--
--  so EVERY table created in `public` arrives with arwdDxtm for both roles, and
--  has done since the project was created. 152 tables for anon, 154 for
--  authenticated.
--
--  HOW BAD IT IS, HONESTLY
--
--  Not an open door today. PostgREST exposes no TRUNCATE verb, and a check of
--  `pg_proc` found no SECURITY INVOKER function in `public` containing dynamic
--  SQL that anon or authenticated may execute — so there is no path from an API
--  request to a TRUNCATE. The four DML rights are all governed by RLS, which
--  denies whatever no policy allows.
--
--  It is still wrong, for a reason worth stating: RLS does NOT apply to
--  TRUNCATE, REFERENCES, TRIGGER or MAINTAIN. Those four sit outside the
--  protection the whole schema relies on, so the day someone adds one
--  invoker-side RPC that interpolates a table name — the single most common way
--  this becomes reachable — the blast radius is every table in the database
--  rather than the one that RPC was about. Removing them costs nothing: no
--  client can use them through the API, which is exactly why nothing breaks.
--
--  WHAT IS DELIBERATELY LEFT ALONE
--
--  SELECT, INSERT, UPDATE and DELETE stay, on the tables and in the defaults.
--  They are the grants PostgREST actually needs, RLS governs them, and the
--  migrations in this repo overwhelmingly rely on the default rather than
--  granting per table. Revoking them from the defaults would leave every FUTURE
--  table unreachable until someone remembered a grant — and the failure would
--  show up as an empty list in the app, not as an error anyone could read.
--  Tightening those is a per-table job with a policy audit beside it, not a
--  sweep.
-- ============================================================================

-- ---------------------------------------------------- existing tables ------

do $$
declare r record;
begin
  for r in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v', 'm')  -- tables, partitions, views, matviews
  loop
    execute format(
      'revoke truncate, references, trigger, maintain on public.%I from anon, authenticated',
      r.relname
    );
  end loop;
end $$;

-- ------------------------------------------------------- and in future ----

/* A default privilege is recorded per (owner, schema), and this project has one
   for `postgres` and one for `supabase_admin`.

   Only the `postgres` one is changed here, because only that one can be: the
   Management API connects as `postgres`, and Postgres refuses to alter another
   role's default privileges ("42501: permission denied to change default
   privileges"). That is the right half anyway — every table this repo creates
   is created through that connection, so `postgres` is the owner whose defaults
   decide what the NEXT migration's table arrives holding.

   The `supabase_admin` default still exists and still grants all eight. It
   applies to tables created BY the platform under that role, of which there are
   none in `public` outside what Supabase itself installs. If that ever changes,
   this sweep has to be re-run for those tables — the verification query in the
   changelog entry is the way to notice. */
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger, maintain on tables from anon, authenticated;
