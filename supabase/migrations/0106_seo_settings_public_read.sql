-- Let the public site actually read its own SEO settings.
--
-- system_settings is closed by default and opened one key at a time — feed_promo,
-- mobile_app, app_update, referral_program each have their own read policy, and billing
-- deliberately has none. 'seo' was never opened, so fetchSeoSettings() has always been
-- reading nothing and falling back to compiled-in defaults for every anonymous request.
--
-- That failure is invisible by design: a blocked read and an unconfigured row produce the
-- same result, so the admin SEO screen looks like it works while nothing it saves ever
-- reaches a crawler. It surfaced only because /indexnow-key.txt 404s when the key is
-- empty, which turned a silent fallback into an observable symptom.
--
-- Everything in this row is published in the page source anyway: site name, meta
-- description, verification tokens, analytics ids, robots directives, the IndexNow key.
-- The key is an ownership proof, not a secret — search engines must fetch it publicly for
-- submissions to be accepted at all. Read-only; writes stay staff-only under
-- p_system_settings_staff_write.

drop policy if exists p_system_settings_seo_read on public.system_settings;
create policy p_system_settings_seo_read on public.system_settings
  for select using (key = 'seo');
