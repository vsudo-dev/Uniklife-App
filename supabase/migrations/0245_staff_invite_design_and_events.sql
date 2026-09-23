-- 0245_staff_invite_design_and_events.sql
--
-- Two things, both about mail that exists but never arrives.
--
-- 1. `email.staff_invite` is redesigned in navy and gold, and given the content
--    an admin invite actually needs: which role, who added them, where to sign
--    in, and what to do if it was not expected. The old body was three lines of
--    plain text on the default shell.
--
-- 2. `email.welcome_credentials` (0244) had no `event_key`, so
--    `comm_template_for_event()` could never resolve it and `send-event` would
--    have answered "Unknown event". A matching `comm_events` row is added and
--    the template is pointed at it.
--
-- BOTH ARE TRANSACTIONAL, DELIBERATELY. Transactional mail bypasses the
-- marketing opt-out in comm-gateway, which is correct here: somebody who has
-- been made a member of staff, or had an account created for them, cannot be
-- opted out of the one message that tells them the account exists. Marking
-- them non-transactional would mean the invite is silently dropped for anyone
-- who ever unsubscribed from anything.

begin;

-- 1. The event behind the credentials email ---------------------------------

insert into public.comm_events (key, name, description, channel, group_key, is_system, is_transactional, sort_order)
values (
  'welcome_credentials',
  'Welcome with sign-in details',
  'Sent when staff create an account for someone — carries the username, a temporary password and the sign-in link.',
  'email',
  'onboarding',
  true,
  true,
  29
)
on conflict (key) do update set
  name             = excluded.name,
  description      = excluded.description,
  is_transactional = excluded.is_transactional,
  updated_at       = now();

update public.comm_templates
set event_key = 'welcome_credentials',
    is_default = true,
    updated_at = now()
where key = 'email.welcome_credentials';

-- 2. The staff invite, redesigned -------------------------------------------

update public.comm_templates
set
  subject      = 'You have been added to the {{app_name}} admin',
  preview_text = 'You have been given {{role_name}} access. Sign in with {{user_email}}.',
  body_text    = 'YOU HAVE BEEN ADDED TO THE {{APP_NAME}} ADMIN

You have been given {{role_name}} access to the {{app_name}} admin.

Sign in with: {{user_email}}
Open the admin: {{invite_url}}

Use the email address above — access is tied to it, and signing in with a different address will not find this invitation.

If you were not expecting this, tell us at {{support_email}} and do not sign in. Admin access carries real permissions over member data.',
  body_html    = '<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f5f3ee;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">You have been given {{role_name}} access to the {{app_name}} admin.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f3ee;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:20px;overflow:hidden;">
  <tr><td align="center" style="padding:30px 32px 6px;">
    <img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;height:auto;" />
  </td></tr>
  <tr><td style="padding:14px 32px 0;">
    <div style="font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#8a6a1f;">Admin access</div>
  </td></tr>
  <tr><td style="padding:8px 32px 0;">
    <h1 style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:26px;line-height:1.25;font-weight:800;color:#151a23;">You have been added to the {{app_name}} admin</h1>
  </td></tr>
  <tr><td style="padding:20px 32px 0;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf8f1;border:1px solid #8a6a1f;border-radius:14px;">
      <tr><td style="padding:18px 22px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.9;color:#151a23;">
        <div><span style="color:#6b7280;">Role</span> &nbsp;<strong>{{role_name}}</strong></div>
        <div><span style="color:#6b7280;">Sign in with</span> &nbsp;<strong>{{user_email}}</strong></div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:24px 32px 4px;">
    <a href="{{invite_url}}" style="display:inline-block;background:#14406e;color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;text-decoration:none;padding:14px 30px;border-radius:12px;">Open the admin</a>
  </td></tr>
  <tr><td style="padding:18px 32px 0;">
    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:13.5px;line-height:1.7;color:#6b7280;">Use the address above. Access is tied to it, and signing in with a different one will not find this invitation.</p>
  </td></tr>
  <tr><td style="padding:16px 32px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #ece7dc;font-size:0;line-height:0;">&nbsp;</td></tr></table>
  </td></tr>
  <tr><td style="padding:12px 32px 26px;">
    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.7;color:#6b7280;">Not expecting this? Tell us at <a href="mailto:{{support_email}}" style="color:#14406e;">{{support_email}}</a> and do not sign in — admin access carries real permissions over member data.</p>
  </td></tr>
  <tr><td style="padding:22px 32px 26px;background:#faf8f3;border-top:1px solid #ece7dc;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
    You are receiving this because someone added you to the {{app_name}} admin.<br />
    {{app_name}} &middot; India
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  variables    = '["app_name","role_name","user_email","invite_url","logo_url","support_email"]'::jsonb,
  updated_at   = now()
where key = 'email.staff_invite';

commit;
