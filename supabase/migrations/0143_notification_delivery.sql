-- ============================================================================
--  0143_notification_delivery.sql
--  Make the notification fan-out real across all five channels.
--
--  Before this, send-notification delivered exactly two things: the in-app row,
--  and Expo push. Email, SMS and WhatsApp were status strings:
--
--      channels.email = Deno.env.get("RESEND_API_KEY") ? "queued" : "no key"
--
--  which is not a send, and read an env var that was never set — the real keys
--  live in comm_providers. A caller saw "queued" and reasonably concluded the
--  message went out.
--
--  This migration adds what the delivery code needs:
--    1. Web push subscriptions, so browsers are a real push target. `devices`
--       already holds Expo tokens; a web subscription is an endpoint plus two
--       keys, so it extends the same table rather than starting a parallel one
--       (same RLS, same per-user cleanup on delete).
--    2. A `notification` comm_event plus email/SMS/WhatsApp templates for it,
--       so a generic notification's wording is editable in the Email Studio
--       instead of hardcoded in an edge function.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Web push subscriptions live alongside Expo tokens
--    Web:  platform='web',  push_token = the endpoint URL, p256dh + auth set.
--    Expo: platform='android'|'ios', push_token = ExponentPushToken[…].
-- ---------------------------------------------------------------------------
alter table public.devices
  add column if not exists p256dh      text,
  add column if not exists auth        text,
  add column if not exists user_agent  text,
  add column if not exists last_seen_at timestamptz,
  add column if not exists failure_count int not null default 0;

comment on column public.devices.p256dh is
  'Web Push client public key (base64url). Null for Expo tokens.';
comment on column public.devices.auth is
  'Web Push auth secret (base64url). Null for Expo tokens.';
comment on column public.devices.failure_count is
  'Consecutive delivery failures; a 404/410 from the push service prunes the row.';

-- A push endpoint can be long; the existing unique(user_id, push_token) still
-- applies and is what makes re-subscribing idempotent.
create index if not exists devices_platform_idx on public.devices (user_id, platform);

-- ---------------------------------------------------------------------------
-- 1b. The browser needs the VAPID *public* key to subscribe
--
--     It is public by definition — it is shipped to every client that
--     subscribes — so it lives in system_settings rather than as a build-time
--     env var, which would need a web redeploy to rotate. The private key stays
--     an edge-function secret and never appears here.
--
--     Follows the existing per-key policy pattern (see 0006 / 0009 / 0040).
-- ---------------------------------------------------------------------------
drop policy if exists p_system_settings_webpush_read on public.system_settings;
create policy p_system_settings_webpush_read on public.system_settings
  for select to anon, authenticated
  using (key = 'web_push');

drop policy if exists p_system_settings_webpush_write on public.system_settings;
create policy p_system_settings_webpush_write on public.system_settings
  for all to authenticated
  using (key = 'web_push' and public.is_platform_staff())
  with check (key = 'web_push' and public.is_platform_staff());

-- ---------------------------------------------------------------------------
-- 2. Generic notification templates, editable in the studio
-- ---------------------------------------------------------------------------
-- channel 'any': this event carries an email, an SMS and a WhatsApp template,
-- and comm_template_for_event() selects between them by its p_channel argument.
insert into public.comm_events (key, name, description, channel, group_key, is_system, sort_order, is_transactional)
values (
  'notification',
  'In-app notification relay',
  'The wrapper used when a platform notification is mirrored to email, SMS or WhatsApp.',
  'any',
  'system',
  true,
  530,
  false
)
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description,
  channel = excluded.channel,
  group_key = excluded.group_key,
  sort_order = excluded.sort_order,
  updated_at = now();

insert into public.comm_variables (scope, token, label, example, is_link, sort_order) values
  ('notification', 'notification_title', 'Title',        'New quote received',                     false, 10),
  ('notification', 'notification_text',  'Message',      'Kumar Traders sent you a quote for ₹1,24,000.', false, 20),
  ('notification', 'notification_type',  'Category',     'marketplace',                            false, 30),
  ('notification', 'action_url',         'Open link',    'https://unikbiz.com/notifications',      true,  40)
on conflict (scope, token) do update set
  label = excluded.label, example = excluded.example,
  is_link = excluded.is_link, sort_order = excluded.sort_order;

-- Email body is a block design so the studio can edit it like any other; the
-- HTML here is the compiled snapshot (see scripts/generate-email-seeds.mts for
-- why design is authoritative).
insert into public.comm_templates (
  channel, key, name, category, event_key, is_default,
  subject, preview_text, body_html, body_text, variables, design, locale, status
) values (
  'email', 'email.notification', 'Notification relay', 'system', 'notification', true,
  '{{notification_title}}',
  '{{notification_text}}',
  '<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:#f3f5fa;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;">{{notification_text}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f3f5fa;">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
<tr><td align="left" style="padding:30px 32px 6px;"><img src="{{logo_url}}" width="116" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:116px;height:auto;" /></td></tr>
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="left" style="padding:0 0 12px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:21px;line-height:1.3;font-weight:700;color:#151a23;letter-spacing:-0.02em;">{{notification_title}}</td></tr>
<tr><td align="left" style="padding:0 0 14px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#151a23;">{{notification_text}}</td></tr>
<tr><td align="left" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="#3159c8" style="border-radius:12px;border:1px solid #3159c8;">
<a href="{{action_url}}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;border-radius:12px;">Open {{app_name}}</a>
</td></tr></table></td></tr>
</table>
</td></tr>
<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:-apple-system,BlinkMacSystemFont,''Segoe UI'',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#6b7280;">
<p style="margin:0 0 6px;">You are receiving this because you have a {{app_name}} account.</p>
<p style="margin:0;"><a href="{{preferences_url}}" style="color:#6b7280;text-decoration:underline;">Email preferences</a> &nbsp;·&nbsp; <a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>',
  '{{notification_title}}

{{notification_text}}

Open {{app_name}}: {{action_url}}',
  '["notification_title","notification_text","action_url","app_name","logo_url","preferences_url","unsubscribe_url"]'::jsonb,
  '{"version":1,"theme":{"brand":"#3159c8","bg":"#f3f5fa","card":"#ffffff","ink":"#151a23","muted":"#6b7280","font":"-apple-system, BlinkMacSystemFont, ''Segoe UI'', Roboto, Helvetica, Arial, sans-serif","width":600,"radius":20,"buttonRadius":12,"logoUrl":"{{logo_url}}","logoWidth":116,"showLogo":true,"showFooter":true,"footerNote":"You are receiving this because you have a {{app_name}} account.","address":"","showUnsubscribe":true},"blocks":[{"id":"nb1","type":"heading","text":"{{notification_title}}","level":2},{"id":"nb2","type":"text","text":"{{notification_text}}"},{"id":"nb3","type":"button","text":"Open {{app_name}}","url":"{{action_url}}","variant":"solid"}]}'::jsonb,
  'en', 'active'
)
on conflict (key) do nothing;

insert into public.comm_templates (
  channel, key, name, category, event_key, is_default,
  subject, preview_text, body_html, body_text, variables, locale, status
) values
(
  'sms', 'sms.notification', 'Notification relay (SMS)', 'system', 'notification', true,
  null, null, '',
  '{{app_name}}: {{notification_text}}',
  '["app_name","notification_text"]'::jsonb, 'en', 'active'
),
(
  'whatsapp', 'whatsapp.notification', 'Notification relay (WhatsApp)', 'system', 'notification', true,
  null, null, '',
  '*{{notification_title}}*
{{notification_text}}',
  '["notification_title","notification_text"]'::jsonb, 'en', 'active'
)
on conflict (key) do nothing;
