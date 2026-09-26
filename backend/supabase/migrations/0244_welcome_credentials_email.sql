-- 0244_welcome_credentials_email.sql
--
-- A welcome email that carries sign-in details, for accounts created by staff
-- (bulk import or a single internal add) rather than by the person themselves.
--
-- WHY THIS IS SEPARATE FROM `email.welcome`
--   `email.welcome` is the no-credentials welcome for someone who signed
--   themselves up and already knows how they got in. This one exists only for
--   an account its owner did not create and cannot otherwise reach: it has to
--   say who they are, how to get in, and that the password is temporary.
--   Keeping them apart means the ordinary welcome can never accidentally grow
--   a password field.
--
-- THE PASSWORD IS TEMPORARY, AND THAT IS ENFORCED, NOT ADVISED
--   `profiles.must_change_password` is set when the account is created this
--   way and cleared on the first successful password change. An emailed
--   password that stays valid is a credential sitting in an inbox forever; one
--   that must be replaced on first use is a delivery mechanism. The column is
--   the contract — the email's wording is only a description of it.
--
--   Note the import function currently generates a password it never returns
--   (`randomPassword()`), which is why nothing could be emailed before. The
--   caller now has to generate a known one and hand it to the send.
--
-- DELIVERABILITY IS A REAL CONSTRAINT HERE
--   The import function's own header warns that ten thousand unsolicited
--   emails from a domain with no sending history is how a domain gets blocked.
--   This migration only adds the template and the flag; sending stays opt-in
--   per import and throttled in the function.

begin;

-- 1. The forced-change flag --------------------------------------------------

alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

comment on column public.profiles.must_change_password is
  'True when the account was created by staff with a temporary password that was emailed to the member. Cleared on the first password change. Set 2026-09-23 by migration 0244.';

create index if not exists profiles_must_change_password_idx
  on public.profiles (must_change_password)
  where must_change_password;

-- 2. The template ------------------------------------------------------------
-- Navy (#14406e) and gold (#8a6a1f), matching 0243 and globals.css. Gold is an
-- edge and an eyebrow only; the credentials block is a warm card with a gold
-- border so it reads as the one thing to act on.

insert into public.comm_templates
  (channel, key, name, category, subject, preview_text, body_text, body_html, variables, status)
values (
  'email',
  'email.welcome_credentials',
  'Welcome — with sign-in details',
  'onboarding',
  'Your {{app_name}} account is ready, {{user_first_name}}',
  'Your sign-in details are inside. The password is temporary — you will choose your own when you first sign in.',
  'WELCOME TO {{APP_NAME}}, {{USER_FIRST_NAME}}

An account has been created for you on {{app_name}}.

YOUR SIGN-IN DETAILS
Username: {{user_username}}
Email: {{user_email}}
Temporary password: {{temp_password}}

Sign in: {{login_url}}

This password is temporary. You will be asked to choose your own the first time you sign in, and this one stops working straight away.

If you did not expect this email, please tell us at {{support_email}} and do not sign in.',
  '<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f5f3ee;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Your sign-in details are inside. The password is temporary.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f3ee;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:20px;overflow:hidden;">
  <tr><td align="center" style="padding:30px 32px 6px;">
    <img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;height:auto;" />
  </td></tr>
  <tr><td style="padding:14px 32px 0;">
    <div style="font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#8a6a1f;">Your account is ready</div>
  </td></tr>
  <tr><td style="padding:8px 32px 0;">
    <h1 style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:800;color:#151a23;">Welcome to {{app_name}}, {{user_first_name}}</h1>
  </td></tr>
  <tr><td style="padding:14px 32px 0;">
    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#374151;">An account has been created for you. Here is everything you need to sign in.</p>
  </td></tr>
  <tr><td style="padding:20px 32px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf8f1;border:1px solid #8a6a1f;border-radius:14px;">
      <tr><td style="padding:18px 22px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.9;color:#151a23;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#6f5416;padding-bottom:6px;">Sign-in details</div>
        <div><span style="color:#6b7280;">Username</span> &nbsp;<strong>{{user_username}}</strong></div>
        <div><span style="color:#6b7280;">Email</span> &nbsp;<strong>{{user_email}}</strong></div>
        <div><span style="color:#6b7280;">Temporary password</span> &nbsp;<strong style="font-family:''SFMono-Regular'',Consolas,Menlo,monospace;letter-spacing:0.06em;">{{temp_password}}</strong></div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:24px 32px 4px;">
    <a href="{{login_url}}" style="display:inline-block;background:#14406e;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:12px;">Sign in to {{app_name}}</a>
  </td></tr>
  <tr><td style="padding:18px 32px 0;">
    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:13.5px;line-height:1.7;color:#6b7280;">This password is <strong style="color:#151a23;">temporary</strong>. You will be asked to choose your own the first time you sign in, and this one stops working straight away.</p>
  </td></tr>
  <tr><td style="padding:16px 32px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #ece7dc;font-size:0;line-height:0;">&nbsp;</td></tr></table>
  </td></tr>
  <tr><td style="padding:12px 32px 26px;">
    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.7;color:#6b7280;">If you did not expect this email, please tell us at <a href="mailto:{{support_email}}" style="color:#14406e;">{{support_email}}</a> and do not sign in.</p>
  </td></tr>
  <tr><td style="padding:22px 32px 26px;background:#faf8f3;border-top:1px solid #ece7dc;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
    You are receiving this because an account was created for you on {{app_name}}.<br />
    {{app_name}} &middot; India &middot; <a href="{{preferences_url}}" style="color:#6b7280;">Email settings</a>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  '["app_name","user_first_name","user_username","user_email","temp_password","login_url","logo_url","support_email","preferences_url"]'::jsonb,
  'active'
)
on conflict (key) do update set
  subject      = excluded.subject,
  preview_text = excluded.preview_text,
  body_text    = excluded.body_text,
  body_html    = excluded.body_html,
  variables    = excluded.variables,
  status       = excluded.status,
  updated_at   = now();

-- 3. The two new tokens, so the Email Studio documents them ------------------

insert into public.comm_variables (scope, token, label, example, description, is_link, sort_order)
values
  ('global', 'user_username', 'Username',           'venu.k',        'The member''s handle, shown beside the email in the credentials email.', false, 61),
  ('global', 'temp_password', 'Temporary password', 'Kx7m-2Qp9',     'One-time password for a staff-created account. Only ever used by email.welcome_credentials, and invalid after the member sets their own.', false, 62)
on conflict (scope, token) do update set
  label       = excluded.label,
  example     = excluded.example,
  description = excluded.description;

commit;
