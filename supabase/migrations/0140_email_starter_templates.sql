-- ============================================================================
--  0140_email_starter_templates.sql
--  Ten ready-to-send email templates, one per common event.
--
--  GENERATED — do not hand-edit. Produced by:
--    node --experimental-strip-types scripts/generate-email-seeds.mts
--  body_html comes from compileEmailDesign() in src/lib/email-design.ts, the
--  same compiler the studio runs on save, so seeded and edited templates are
--  byte-identical in structure.
--
--  Seeded as status='active' + is_default so each event works out of the box.
--  Existing rows with the same key are left alone: an admin's edits outrank a
--  re-run of this migration.
-- ============================================================================

insert into public.comm_templates (
  channel, key, name, category, event_key, is_default,
  subject, preview_text, body_html, body_text, variables, design, locale, status
) values
(
  'email', 'email.welcome', 'Welcome email', 'lifecycle', 'welcome', true,
  'Welcome to {{app_name}}, {{user_first_name}}', 'Your account is ready — here''s how to get your first enquiry.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Your account is ready — here''s how to get your first enquiry.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Welcome to {{app_name}}, {{user_first_name}} 👋</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Your account is ready. {{app_name}} connects Indian businesses — find buyers, send quotes and grow your network in one place.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{profile_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Complete your profile</a>
</td></tr></table></td></tr>
<tr><td style="padding:0 0 16px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td valign="top" style="padding:0 10px 8px 0;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#3159c8;">&#9679;</td><td style="padding:0 0 8px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#151a23;">Add your business and catalogue</td></tr><tr><td valign="top" style="padding:0 10px 8px 0;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#3159c8;">&#9679;</td><td style="padding:0 0 8px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#151a23;">Answer RFQs from real buyers</td></tr><tr><td valign="top" style="padding:0 10px 8px 0;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#3159c8;">&#9679;</td><td style="padding:0 0 8px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.6;color:#151a23;">Join communities in your city</td></tr></table></td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Need a hand? Just reply to this email — we read every one.</td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">You are receiving this because you have a {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>
<p style="margin:0;"><a href="{{preferences_url}}" style="color:#6b7280;text-decoration:underline;">Email preferences</a> &nbsp;·&nbsp; <a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'WELCOME TO {{APP_NAME}}, {{USER_FIRST_NAME}} 👋

Your account is ready. {{app_name}} connects Indian businesses — find buyers, send quotes and grow your network in one place.

Complete your profile: {{profile_url}}

- Add your business and catalogue
- Answer RFQs from real buyers
- Join communities in your city

Need a hand? Just reply to this email — we read every one.',
  '["app_name","user_first_name","logo_url","profile_url","preferences_url","unsubscribe_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"You are receiving this because you have a {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":true},"blocks":[{"id":"bmswsqu6b1","type":"heading","text":"Welcome to {{app_name}}, {{user_first_name}} 👋","level":1},{"id":"bmswsqu6b2","type":"text","text":"Your account is ready. {{app_name}} connects Indian businesses — find buyers, send quotes and grow your network in one place."},{"id":"bmswsqu6b3","type":"button","text":"Complete your profile","url":"{{profile_url}}"},{"id":"bmswsqu6b4","type":"list","items":["Add your business and catalogue","Answer RFQs from real buyers","Join communities in your city"]},{"id":"bmswsqu6b5","type":"text","text":"Need a hand? Just reply to this email — we read every one."}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.follow_up', 'Follow-up nudge', 'lifecycle', 'follow_up', true,
  '{{user_first_name}}, your business isn''t listed yet', 'Two minutes to set up. That''s what buyers search.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Two minutes to set up. That''s what buyers search.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Still there, {{user_first_name}}?</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">You signed up {{days_since_signup}} days ago but haven''t set up your business yet. It takes about two minutes and it''s what makes buyers find you.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{cta_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Set up my business</a>
</td></tr></table></td></tr>
<tr><td style="padding:0 0 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
<tr><td style="background:#eef2fd;border:1px solid #c9d6f8;border-radius:14px;padding:16px 18px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:14px;line-height:1.6;color:#22377c;">Businesses with a complete profile get <strong>3× more enquiries</strong> on {{app_name}}.</td></tr>
</table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">You are receiving this because you have a {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>
<p style="margin:0;"><a href="{{preferences_url}}" style="color:#6b7280;text-decoration:underline;">Email preferences</a> &nbsp;·&nbsp; <a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'STILL THERE, {{USER_FIRST_NAME}}?

You signed up {{days_since_signup}} days ago but haven''t set up your business yet. It takes about two minutes and it''s what makes buyers find you.

Set up my business: {{cta_url}}

Businesses with a complete profile get 3× more enquiries on {{app_name}}.',
  '["user_first_name","app_name","logo_url","days_since_signup","cta_url","preferences_url","unsubscribe_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"You are receiving this because you have a {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":true},"blocks":[{"id":"bmswsqu6d1d","type":"heading","text":"Still there, {{user_first_name}}?","level":1},{"id":"bmswsqu6d1e","type":"text","text":"You signed up {{days_since_signup}} days ago but haven''t set up your business yet. It takes about two minutes and it''s what makes buyers find you."},{"id":"bmswsqu6d1f","type":"button","text":"Set up my business","url":"{{cta_url}}"},{"id":"bmswsqu6d1g","type":"panel","tone":"brand","text":"Businesses with a complete profile get **3× more enquiries** on {{app_name}}."}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.password_reset', 'Password reset', 'auth', 'password_reset', true,
  'Reset your {{app_name}} password', 'This link expires in {{minutes}} minutes.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">This link expires in {{minutes}} minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Reset your password</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Hi {{user_first_name}}, we received a request to reset the password for <strong>{{user_email}}</strong>. Choose a new one below.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{reset_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Reset password</a>
</td></tr></table></td></tr>
<tr><td style="padding:0 0 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
<tr><td style="background:#fffaeb;border:1px solid #fde9b5;border-radius:14px;padding:16px 18px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:14px;line-height:1.6;color:#8a5a08;">This link expires in {{minutes}} minutes and can be used once. If you didn''t ask for it, ignore this email — your password stays unchanged.</td></tr>
</table></td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Requested from {{device}} · {{ip_address}}</td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'RESET YOUR PASSWORD

Hi {{user_first_name}}, we received a request to reset the password for {{user_email}}. Choose a new one below.

Reset password: {{reset_url}}

This link expires in {{minutes}} minutes and can be used once. If you didn''t ask for it, ignore this email — your password stays unchanged.

Requested from {{device}} · {{ip_address}}',
  '["app_name","minutes","logo_url","user_first_name","user_email","reset_url","device","ip_address"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6d2o","type":"heading","text":"Reset your password","level":1},{"id":"bmswsqu6d2p","type":"text","text":"Hi {{user_first_name}}, we received a request to reset the password for **{{user_email}}**. Choose a new one below."},{"id":"bmswsqu6d2q","type":"button","text":"Reset password","url":"{{reset_url}}"},{"id":"bmswsqu6d2r","type":"panel","tone":"warning","text":"This link expires in {{minutes}} minutes and can be used once. If you didn''t ask for it, ignore this email — your password stays unchanged."},{"id":"bmswsqu6d2s","type":"text","text":"Requested from {{device}} · {{ip_address}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.email_verify', 'Verify email', 'auth', 'email_verify', true,
  'Confirm your email for {{app_name}}', 'One click to finish setting up your account.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">One click to finish setting up your account.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Confirm your email</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Hi {{user_first_name}}, confirm <strong>{{user_email}}</strong> to finish setting up your {{app_name}} account.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{verify_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Verify email</a>
</td></tr></table></td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Or enter this code in the app:</td></tr>
<tr><td align="center" style="padding:4px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" style="background:#f4f6fb;border:1px solid #dde3ee;border-radius:14px;padding:18px 30px;font-family:''SFMono-Regular'',Consolas,''Liberation Mono'',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.32em;color:#151a23;">{{otp}}</td>
</tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'CONFIRM YOUR EMAIL

Hi {{user_first_name}}, confirm {{user_email}} to finish setting up your {{app_name}} account.

Verify email: {{verify_url}}

Or enter this code in the app:

{{otp}}',
  '["app_name","logo_url","user_first_name","user_email","verify_url","otp"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6d40","type":"heading","text":"Confirm your email","level":1},{"id":"bmswsqu6d41","type":"text","text":"Hi {{user_first_name}}, confirm **{{user_email}}** to finish setting up your {{app_name}} account."},{"id":"bmswsqu6d42","type":"button","text":"Verify email","url":"{{verify_url}}"},{"id":"bmswsqu6d43","type":"text","text":"Or enter this code in the app:"},{"id":"bmswsqu6d44","type":"otp","text":"{{otp}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.subscription_started', 'Subscription started', 'subscription', 'subscription_started', true,
  'Your {{plan_name}} plan is active', 'Every feature unlocked. Renews {{renewal_date}}.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Every feature unlocked. Renews {{renewal_date}}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">You''re on {{plan_name}} 🎉</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Thanks {{user_first_name}} — your {{plan_name}} plan is active and every feature is unlocked.</td></tr>
<tr><td style="padding:0 0 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
<tr><td style="background:#ecfdf3;border:1px solid #bbf0d2;border-radius:14px;padding:16px 18px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:14px;line-height:1.6;color:#1c6b45;"><strong>{{plan_name}}</strong> · {{amount}} billed {{billing_cycle}}&lt;br /&gt;Renews on {{renewal_date}}</td></tr>
</table></td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{manage_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Manage subscription</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'YOU''RE ON {{PLAN_NAME}} 🎉

Thanks {{user_first_name}} — your {{plan_name}} plan is active and every feature is unlocked.

{{plan_name}} · {{amount}} billed {{billing_cycle}}<br />Renews on {{renewal_date}}

Manage subscription: {{manage_url}}',
  '["plan_name","app_name","renewal_date","logo_url","user_first_name","amount","billing_cycle","manage_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6d5g","type":"heading","text":"You''re on {{plan_name}} 🎉","level":1},{"id":"bmswsqu6d5h","type":"text","text":"Thanks {{user_first_name}} — your {{plan_name}} plan is active and every feature is unlocked."},{"id":"bmswsqu6d5i","type":"panel","tone":"success","text":"**{{plan_name}}** · {{amount}} billed {{billing_cycle}}<br />Renews on {{renewal_date}}"},{"id":"bmswsqu6d5j","type":"button","text":"Manage subscription","url":"{{manage_url}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.subscription_expiring', 'Subscription expiring', 'subscription', 'subscription_expiring', true,
  '{{plan_name}} ends in {{days_left}} days', 'Renew to keep your listings live.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Renew to keep your listings live.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Your {{plan_name}} plan ends in {{days_left}} days</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Hi {{user_first_name}}, your plan expires on <strong>{{expiry_date}}</strong>. Renew now to keep your listings, quotes and analytics running without a gap.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{renew_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Renew {{plan_name}}</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'YOUR {{PLAN_NAME}} PLAN ENDS IN {{DAYS_LEFT}} DAYS

Hi {{user_first_name}}, your plan expires on {{expiry_date}}. Renew now to keep your listings, quotes and analytics running without a gap.

Renew {{plan_name}}: {{renew_url}}',
  '["plan_name","days_left","app_name","logo_url","user_first_name","expiry_date","renew_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6e6r","type":"heading","text":"Your {{plan_name}} plan ends in {{days_left}} days","level":1},{"id":"bmswsqu6e6s","type":"text","text":"Hi {{user_first_name}}, your plan expires on **{{expiry_date}}**. Renew now to keep your listings, quotes and analytics running without a gap."},{"id":"bmswsqu6e6t","type":"button","text":"Renew {{plan_name}}","url":"{{renew_url}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.payment_succeeded', 'Payment receipt', 'subscription', 'payment_succeeded', true,
  'Payment received — {{amount}}', 'Invoice {{invoice_no}} is ready.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Invoice {{invoice_no}} is ready.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">Payment received</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Thanks {{user_first_name}} — we''ve received your payment of <strong>{{amount}}</strong>.</td></tr>
<tr><td style="padding:0 0 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
<tr><td style="background:#f6f7f9;border:1px solid #e5e7eb;border-radius:14px;padding:16px 18px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:14px;line-height:1.6;color:#374151;">Invoice {{invoice_no}} · {{payment_method}}&lt;br /&gt;Paid on {{paid_at}}</td></tr>
</table></td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#ffffff" style="border-radius:12px;border:1px solid #d3dbe8;">
<a href="{{invoice_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#3159c8;text-decoration:none;border-radius:12px;">Download invoice</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'PAYMENT RECEIVED

Thanks {{user_first_name}} — we''ve received your payment of {{amount}}.

Invoice {{invoice_no}} · {{payment_method}}<br />Paid on {{paid_at}}

Download invoice: {{invoice_url}}',
  '["amount","app_name","invoice_no","logo_url","user_first_name","payment_method","paid_at","invoice_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6e81","type":"heading","text":"Payment received","level":1},{"id":"bmswsqu6e82","type":"text","text":"Thanks {{user_first_name}} — we''ve received your payment of **{{amount}}**."},{"id":"bmswsqu6e83","type":"panel","tone":"muted","text":"Invoice {{invoice_no}} · {{payment_method}}<br />Paid on {{paid_at}}"},{"id":"bmswsqu6e84","type":"button","text":"Download invoice","url":"{{invoice_url}}","variant":"outline"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.payment_failed', 'Payment failed', 'subscription', 'payment_failed', true,
  'Action needed: payment failed', 'Retry to keep your plan active.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Retry to keep your plan active.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">We couldn''t process your payment</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">Your payment of <strong>{{amount}}</strong> didn''t go through. Reason given by the bank: {{failure_reason}}.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{retry_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Retry payment</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'WE COULDN''T PROCESS YOUR PAYMENT

Your payment of {{amount}} didn''t go through. Reason given by the bank: {{failure_reason}}.

Retry payment: {{retry_url}}',
  '["app_name","logo_url","amount","failure_reason","retry_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6e9c","type":"heading","text":"We couldn''t process your payment","level":1},{"id":"bmswsqu6e9d","type":"text","text":"Your payment of **{{amount}}** didn''t go through. Reason given by the bank: {{failure_reason}}."},{"id":"bmswsqu6e9e","type":"button","text":"Retry payment","url":"{{retry_url}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.rfq_received', 'New RFQ', 'marketplace', 'rfq_received', true,
  'New RFQ from {{buyer_name}}', '{{rfq_title}} — quote before the buyer picks.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">{{rfq_title}} — quote before the buyer picks.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">New RFQ: {{rfq_title}}</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;"><strong>{{buyer_name}}</strong> is looking for what you sell. Quote early — buyers usually pick from the first few responses.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{rfq_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">View the RFQ</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">You are receiving this because you have a {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>
<p style="margin:0;"><a href="{{preferences_url}}" style="color:#6b7280;text-decoration:underline;">Email preferences</a> &nbsp;·&nbsp; <a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'NEW RFQ: {{RFQ_TITLE}}

{{buyer_name}} is looking for what you sell. Quote early — buyers usually pick from the first few responses.

View the RFQ: {{rfq_url}}',
  '["buyer_name","app_name","rfq_title","logo_url","rfq_url","preferences_url","unsubscribe_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"You are receiving this because you have a {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":true},"blocks":[{"id":"bmswsqu6eam","type":"heading","text":"New RFQ: {{rfq_title}}","level":1},{"id":"bmswsqu6ean","type":"text","text":"**{{buyer_name}}** is looking for what you sell. Quote early — buyers usually pick from the first few responses."},{"id":"bmswsqu6eao","type":"button","text":"View the RFQ","url":"{{rfq_url}}"}]}'::jsonb,
  'en', 'active'
),
(
  'email', 'email.staff_invite', 'Staff invite', 'system', 'staff_invite', true,
  'You''ve been invited to the {{app_name}} admin', 'Role: {{role_name}}.',
  '<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">Role: {{role_name}}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:27px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">You''ve been invited to the {{app_name}} admin</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;line-height:1.65;color:#151a23;">You''ve been added as <strong>{{role_name}}</strong>. Sign in with {{user_email}} to get started.</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{invite_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Open the admin</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">This is an automated message about your {{app_name}} account.</p>
<p style="margin:0 0 6px;">{{app_name}} · India</p>

</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  'YOU''VE BEEN INVITED TO THE {{APP_NAME}} ADMIN

You''ve been added as {{role_name}}. Sign in with {{user_email}} to get started.

Open the admin: {{invite_url}}',
  '["app_name","role_name","logo_url","user_email","invite_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"This is an automated message about your {{app_name}} account.","address":"{{app_name}} · India","showUnsubscribe":false},"blocks":[{"id":"bmswsqu6ebw","type":"heading","text":"You''ve been invited to the {{app_name}} admin","level":1},{"id":"bmswsqu6ebx","type":"text","text":"You''ve been added as **{{role_name}}**. Sign in with {{user_email}} to get started."},{"id":"bmswsqu6eby","type":"button","text":"Open the admin","url":"{{invite_url}}"}]}'::jsonb,
  'en', 'active'
)
on conflict (key) do nothing;
