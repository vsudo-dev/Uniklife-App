-- ============================================================================
--  Uniklife V3 — 0130_landing_page_builder.sql
--
--  The public homepage becomes editable from Admin → CMS → Landing page.
--
--  TWO KEYS, ON PURPOSE:
--    landing_page        the published layout. Public select policy, because
--                        the anon-rendered homepage reads it on every request.
--    landing_page_draft  work in progress. NO select policy, so it is reachable
--                        only through the staff policy below. Unpublished
--                        marketing copy should not be readable by anyone who
--                        can query system_settings.
--
--  Writes to both are already covered by p_system_settings_staff_write from
--  0088_rls_close_any_signed_in_user.sql (`for all`, is_platform_staff()), so
--  no write policy is added here — adding a second one would only widen access.
--
--  No seed row. An absent landing_page is the signal "never published", and the
--  app renders the layout compiled into src/lib/landing.ts, which is the page
--  exactly as it shipped. Seeding a copy here would create a second source of
--  truth for the homepage that drifts the first time the code default changes.
-- ============================================================================

drop policy if exists p_system_settings_landing_read on public.system_settings;
create policy p_system_settings_landing_read on public.system_settings
  for select
  using (key = 'landing_page');
