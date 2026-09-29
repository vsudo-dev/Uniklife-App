-- 0268 — Remove the old "Unikbiz" name from platform-authored content.
--
-- The product is Uniklife (app.uniklife.com). Platform-owned text in the
-- database still said Unikbiz: the CMS About/FAQ/Terms/Privacy/Refund pages
-- and email bodies, the sign-in email's design, the referral page copy, a
-- feed promo card, a role description, a membership name and a plan tagline.
--
-- Deliberately NOT touched:
--   * members' own content and history (posts, messages, profiles, business
--     names, AI chats, orders, comm_logs, referral_earnings);
--   * storage_settings bucket names — they are the real R2 bucket names;
--   * system_settings.app_update — its APK URL names a real file on R2.
--
-- storage.unikbiz.com and storage.uniklife.dev serve the same bucket
-- (verified byte-identical), so image URLs move to the Uniklife host.

create or replace function pg_temp.rebrand(t text) returns text
language sql immutable as $$
  select replace(replace(replace(replace(replace(replace(replace(t,
    'support@unikbiz.com', 'info@uniklife.com'),
    'storage.unikbiz.com', 'storage.uniklife.dev'),
    'www.unikbiz.com',     'app.uniklife.com'),
    'unikbiz.com',         'app.uniklife.com'),
    'Unikbiz',             'Uniklife'),
    'UNIKBIZ',             'UNIKLIFE'),
    'unikbiz',             'uniklife')
$$;

update public.cms_documents set
  title   = pg_temp.rebrand(title),
  summary = pg_temp.rebrand(summary),
  body    = pg_temp.rebrand(body),
  slug    = pg_temp.rebrand(slug)
where coalesce(title,'') || coalesce(summary,'') || coalesce(body,'') || coalesce(slug,'') ilike '%unikbiz%';

update public.system_settings
   set value = pg_temp.rebrand(value::text)::jsonb
 where key in ('referral_program', 'feed_promo', 'branding')
   and value::text ilike '%unikbiz%';

update public.comm_templates set
  design    = pg_temp.rebrand(design::text)::jsonb,
  test_data = pg_temp.rebrand(test_data::text)::jsonb
where coalesce(design::text,'') || coalesce(test_data::text,'') ilike '%unikbiz%';

update public.platform_roles
   set description = pg_temp.rebrand(description)
 where description ilike '%unikbiz%';

update public.complimentary_memberships
   set name = pg_temp.rebrand(name)
 where name ilike '%unikbiz%';

update public.subscription_plans
   set tagline = pg_temp.rebrand(tagline)
 where tagline ilike '%unikbiz%';
