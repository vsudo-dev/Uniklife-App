-- ============================================================================
--  Uniklife V3 — 0004_realtime_content.sql
--  Stream the public content tables so the app updates live: list screens
--  subscribe to postgres_changes and refetch on any insert/update/delete.
--  RLS still governs which rows each subscriber may see.
--  Run AFTER 0003_architecture.sql.
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array['businesses', 'products', 'communities', 'courses', 'events', 'rfqs', 'posts'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', t);
    exception when duplicate_object then
      raise notice '% already on the realtime publication', t;
    end;
  end loop;
end $$;
