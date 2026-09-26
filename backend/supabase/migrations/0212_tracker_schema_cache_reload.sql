-- Tell the API to re-read the table list.
--
-- 0211 exposed the `tracker` schema and PostgREST picked that up, but it then
-- answered "Could not find the table 'tracker.program_settings' in the schema
-- cache" — while helpfully suggesting the very table it could not find. Two
-- different caches: `reload config` refreshes the settings, and the list of
-- tables and functions behind them is a separate cache that only refreshes on
-- its own signal or after a DDL change. 0211 changed no DDL, so nothing told it
-- to look again.
--
-- Nothing here changes the database. It is a signal, safe to re-run, and worth
-- keeping as the written record of why exposing a schema appears not to work
-- until you do this too.

notify pgrst, 'reload config';
notify pgrst, 'reload schema';
