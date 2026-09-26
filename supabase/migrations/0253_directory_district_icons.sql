-- ============================================================================
--  0253 — custom icons for the directory's district tiles
--
--  The business directory opens on "Browse by district". Every tile used the
--  same map-pin glyph. Staff can now give each district its own icon from
--  Admin → Business management → District icons, and web and the app both
--  draw it in the same 36 × 36 tile.
--
--  One `system_settings` row, `directory_districts`:
--    { "icons": { "<official district name>": "<https R2 url>" } }
--  Keyed by the official name from the district registry (src/lib/districts.ts,
--  mirrored in mobile/lib/districts.ts); a district with no entry keeps the pin.
--
--  Read: everyone (the directory is browsed signed out too, and it is only
--  image URLs). Write: the existing staff policy from 0219
--  (`settings.configure`) already covers every key — nothing added here.
-- ============================================================================

begin;

insert into public.system_settings (key, value)
values ('directory_districts', '{"icons": {}}'::jsonb)
on conflict (key) do nothing;

drop policy if exists p_system_settings_directory_districts_read on public.system_settings;
create policy p_system_settings_directory_districts_read on public.system_settings
  for select
  using (key = 'directory_districts');

commit;
