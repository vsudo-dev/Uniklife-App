-- ============================================================================
--  Uniklife V3 — 0006_mobile_settings.sql
--  Expose hybrid mobile remote config via system_settings.mobile_app:
--  - public read (Expo + web can load)
--  - authenticated write (admin Publish)
-- ============================================================================

-- Public read of the mobile app config only (other keys stay service-role).
drop policy if exists p_system_settings_mobile_read on system_settings;
create policy p_system_settings_mobile_read on system_settings
  for select
  using (key = 'mobile_app');

-- Authenticated users can insert/update the mobile_app key from the admin CMS.
-- Tighten to an is_platform_admin() check when platform roles ship.
drop policy if exists p_system_settings_mobile_write on system_settings;
create policy p_system_settings_mobile_write on system_settings
  for all
  using (key = 'mobile_app' and auth.uid() is not null)
  with check (key = 'mobile_app' and auth.uid() is not null);

grant select on system_settings to anon, authenticated;
grant insert, update on system_settings to authenticated;

-- Seed default payload if missing (safe no-op when row exists).
insert into system_settings (key, value)
values (
  'mobile_app',
  '{
    "version": 1,
    "publishedAt": null,
    "branding": {
      "appName": "Uniklife",
      "tagline": "India''s Business Operating System",
      "primaryColor": "#2563EB",
      "secondaryColor": "#7C3AED",
      "iconUrl": "",
      "splashUrl": "",
      "adaptiveIconBg": "#2563EB",
      "logoLetter": "U"
    },
    "features": {
      "stories": true,
      "createFab": true,
      "heroSlideshow": true,
      "galleryStrip": true,
      "marketSearch": true,
      "pushNotifications": true,
      "haptics": true,
      "blurEffects": true,
      "liveBadge": true,
      "trustScores": true,
      "composer": true,
      "profileTrustRing": true,
      "pullToRefresh": true
    },
    "screens": { "feed": true, "market": true, "alerts": true, "profile": true },
    "heroSlides": [],
    "gallery": [],
    "minAppVersion": "3.0.0",
    "forceUpdate": false,
    "maintenanceMode": false,
    "maintenanceMessage": "We''re upgrading Uniklife. Back shortly.",
    "supportEmail": "support@unikbiz.com",
    "storeUrlIos": "https://apps.apple.com/app/unikbiz",
    "storeUrlAndroid": "https://play.google.com/store/apps/details?id=com.unikbiz.app",
    "heroAutoplayMs": 4500,
    "heroShowDots": true
  }'::jsonb
)
on conflict (key) do nothing;
