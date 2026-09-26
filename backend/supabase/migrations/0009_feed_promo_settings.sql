-- ============================================================================
--  Uniklife V3 — 0009_feed_promo_settings.sql
--  Public read + authenticated write for feed flip-card showcase config.
-- ============================================================================

drop policy if exists p_system_settings_feed_promo_read on system_settings;
create policy p_system_settings_feed_promo_read on system_settings
  for select
  using (key = 'feed_promo');

drop policy if exists p_system_settings_feed_promo_write on system_settings;
create policy p_system_settings_feed_promo_write on system_settings
  for all
  using (key = 'feed_promo' and auth.uid() is not null)
  with check (key = 'feed_promo' and auth.uid() is not null);

insert into system_settings (key, value)
values (
  'feed_promo',
  '{
    "enabled": true,
    "autoplayMs": 7000,
    "autoFlip": true,
    "cards": []
  }'::jsonb
)
on conflict (key) do nothing;
