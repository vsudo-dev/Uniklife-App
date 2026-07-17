-- One-off: register the already-applied migrations in Supabase's history table
-- so the CLI (`supabase db push` / `migration list`) sees them as applied and
-- never tries to re-run them. Safe to re-run (on conflict do nothing).
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version text primary key,
  statements text[],
  name text
);
insert into supabase_migrations.schema_migrations (version, name) values
  ('0001', 'init'),
  ('0002', 'security'),
  ('0003', 'architecture'),
  ('0004', 'realtime_content'),
  ('0005', 'seed_demo')
on conflict (version) do nothing;
