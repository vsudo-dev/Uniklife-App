-- 0242_email_templates_uniklife.sql
--
-- Rebrand the communication templates and their editor examples: Unikbiz ->
-- Uniklife, unikbiz.com -> app.uniklife.com.
--
-- WHY THIS IS A MIGRATION AND NOT AN EDIT TO 0139/0140
--   Those seeds have already run against the live database. Editing them would
--   change history without changing a single live row. The rows are the thing
--   that sends mail, so the rows are what this updates.
--
-- WHAT IS DELIBERATELY NOT TOUCHED
--   · The OTP *sender* address, `no-reply@unikbiz.com` in the auth-otp function.
--     uniklife.com is not confirmed verified with the mail provider, and a
--     sending domain that is not verified does not bounce — it silently stops
--     delivering, which here means nobody can sign in. That one moves only
--     after the domain is verified.
--   · `unikbizpro@gmail.com` as BOOTSTRAP_OWNER_EMAIL, which is an auth
--     identity rather than a display string.
--
-- ORDER MATTERS. The email address is rewritten before the bare domain,
-- otherwise `support@unikbiz.com` would become `support@app.uniklife.com`
-- rather than the real support address. Every statement is a plain `replace`,
-- so re-running this migration is a no-op.

begin;

-- 1. The templates themselves ------------------------------------------------

update public.comm_templates
set
  subject      = replace(replace(coalesce(subject, ''),      'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife'),
  preview_text = replace(replace(coalesce(preview_text, ''), 'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife'),
  body_text    = replace(replace(coalesce(body_text, ''),    'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife'),
  body_html    = replace(replace(coalesce(body_html, ''),    'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife'),
  name         = replace(replace(name,                       'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife'),
  updated_at   = now()
where
  coalesce(subject, '')      ilike '%unikbiz%'
  or coalesce(preview_text, '') ilike '%unikbiz%'
  or coalesce(body_text, '')    ilike '%unikbiz%'
  or coalesce(body_html, '')    ilike '%unikbiz%'
  or name                       ilike '%unikbiz%';

-- Any absolute link that survived in a template body.
update public.comm_templates
set
  body_html  = replace(body_html, 'https://unikbiz.com', 'https://app.uniklife.com'),
  body_text  = replace(body_text, 'https://unikbiz.com', 'https://app.uniklife.com'),
  updated_at = now()
where body_html like '%https://unikbiz.com%'
   or body_text like '%https://unikbiz.com%';

-- 2. The editor's example values ---------------------------------------------
-- Not used when sending; they are what an admin sees beside each token in the
-- Email Studio and copies into new templates, so a stale brand here becomes a
-- stale brand in tomorrow's template.

update public.comm_variables
set example = replace(example, 'support@unikbiz.com', 'info@uniklife.com')
where example like '%support@unikbiz.com%';

update public.comm_variables
set example = replace(example, 'https://unikbiz.com', 'https://app.uniklife.com')
where example like '%https://unikbiz.com%';

update public.comm_variables
set example = replace(example, 'unikbiz.com', 'app.uniklife.com')
where example like '%unikbiz.com%';

update public.comm_variables
set example = replace(replace(example, 'Unikbiz', 'Uniklife'), 'unikbiz', 'uniklife')
where example ilike '%unikbiz%';

commit;
