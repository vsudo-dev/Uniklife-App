-- ============================================================================
--  Uniklife V3 — 0076_app_update.sql
--  In-app Android update channel.
--
--  `system_settings.app_update` (JSONB) holds the published release manifest:
--    {
--      "enabled": true,
--      "android": {
--        "versionCode": 2,               -- must exceed the installed build
--        "versionName": "1.1.0",
--        "url": "https://<r2-public>/app/android/unikbiz-1.1.0-2.apk",
--        "notes": "• Line one\n• Line two",
--        "mandatory": false,
--        "sizeMb": 121
--      }
--    }
--
--  Public READ only — every app install must see the manifest to self-update.
--  There is deliberately NO client write policy: releases are published
--  server-side with `scripts/publish-apk.mjs` (Management API → bypasses RLS),
--  so a signed-in user can never point the channel at a malicious APK.
-- ============================================================================

drop policy if exists p_system_settings_app_update_read on system_settings;
create policy p_system_settings_app_update_read on system_settings
  for select
  using (key = 'app_update');

-- Seed a benign manifest so a fresh "Check for updates" resolves to "up to date"
-- (no android.url yet) until the first real release is published.
insert into system_settings (key, value)
values ('app_update', '{"enabled": true}'::jsonb)
on conflict (key) do nothing;
