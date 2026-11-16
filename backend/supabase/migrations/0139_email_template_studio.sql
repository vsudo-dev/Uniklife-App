-- ============================================================================
--  0139_email_template_studio.sql
--  Email Template Studio — taggable transactional email templates.
--
--  Before this, comm_templates was a flat list: a template existed but nothing
--  knew WHEN to send it. auth-otp was the only consumer and it hardcoded the
--  key "auth.otp.email". There was no way for an admin to say "this design is
--  the welcome email" or "this one is the password reset".
--
--  Three pieces close that:
--    comm_events     — the catalogue of moments the platform can send on
--                      (welcome, follow-up, password reset, subscription…).
--    comm_variables  — the merge tokens available per event, so the editor can
--                      offer a real palette instead of asking admins to guess.
--    comm_templates.event_key + is_default
--                    — the tag. One default template per (event, channel,
--                      locale); comm_template_for_event() resolves it at send.
--
--  comm_templates.design holds the block document the visual builder edits.
--  It is authoritative: body_html is compiled FROM it on every save, so the
--  seeded HTML below is a snapshot, not a second source of truth.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Event catalogue — what the platform can send on
-- ---------------------------------------------------------------------------
create table if not exists public.comm_events (
  key         text primary key,
  name        text not null,
  description text not null default '',
  channel     text not null default 'email'
              check (channel in ('email', 'whatsapp', 'sms', 'any')),
  group_key   text not null default 'lifecycle',
  is_system   boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists comm_events_group_idx
  on public.comm_events (group_key, sort_order);

-- ---------------------------------------------------------------------------
-- 2. Merge-variable catalogue
--    scope = 'global' (every template) or a comm_events.key (that event only).
-- ---------------------------------------------------------------------------
create table if not exists public.comm_variables (
  id          uuid primary key default gen_random_uuid(),
  scope       text not null default 'global',
  token       text not null,
  label       text not null,
  example     text not null default '',
  description text not null default '',
  is_link     boolean not null default false,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  unique (scope, token)
);

create index if not exists comm_variables_scope_idx
  on public.comm_variables (scope, sort_order);

-- ---------------------------------------------------------------------------
-- 3. Tag templates to events + carry the builder document
-- ---------------------------------------------------------------------------
alter table public.comm_templates
  add column if not exists event_key  text references public.comm_events(key) on delete set null,
  add column if not exists is_default boolean not null default false,
  add column if not exists design     jsonb   not null default '{}'::jsonb,
  add column if not exists test_data  jsonb   not null default '{}'::jsonb,
  add column if not exists from_name  text,
  add column if not exists reply_to   text,
  add column if not exists version    int     not null default 1;

create index if not exists comm_templates_event_idx
  on public.comm_templates (event_key, channel, locale, status);

-- One default per (event, channel, locale). Partial so untagged drafts are free.
create unique index if not exists comm_templates_one_default_per_event
  on public.comm_templates (event_key, channel, locale)
  where is_default and event_key is not null;

-- Promoting a template demotes its siblings, so flipping the switch in the
-- studio never trips the unique index above.
create or replace function public.comm_templates_single_default()
returns trigger
language plpgsql
as $$
begin
  if new.is_default and new.event_key is not null then
    update public.comm_templates
       set is_default = false
     where event_key = new.event_key
       and channel   = new.channel
       and locale    = new.locale
       and id       <> new.id
       and is_default;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_comm_templates_single_default on public.comm_templates;
create trigger trg_comm_templates_single_default
  before insert or update of is_default, event_key, channel, locale
  on public.comm_templates
  for each row execute function public.comm_templates_single_default();

-- ---------------------------------------------------------------------------
-- 4. Send-time resolution
--    Exact locale first, then the 'en' fallback, then any active template for
--    the event. Returns nothing rather than a wrong-language email.
-- ---------------------------------------------------------------------------
create or replace function public.comm_template_for_event(
  p_event   text,
  p_locale  text default 'en',
  p_channel text default 'email'
)
returns setof public.comm_templates
language sql
stable
security definer
set search_path = public
as $$
  select *
    from public.comm_templates
   where event_key = p_event
     and channel   = p_channel
     and status    = 'active'
   order by
     (locale = p_locale) desc,
     (locale = 'en')     desc,
     is_default          desc,
     updated_at          desc
   limit 1;
$$;

revoke all on function public.comm_template_for_event(text, text, text) from public;
grant execute on function public.comm_template_for_event(text, text, text)
  to service_role, authenticated;

-- ---------------------------------------------------------------------------
-- 5. RLS — catalogues are staff-only, same as the templates they describe
-- ---------------------------------------------------------------------------
alter table public.comm_events    enable row level security;
alter table public.comm_variables enable row level security;

drop policy if exists p_comm_events_staff on public.comm_events;
create policy p_comm_events_staff on public.comm_events
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

drop policy if exists p_comm_variables_staff on public.comm_variables;
create policy p_comm_variables_staff on public.comm_variables
  for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

grant select, insert, update, delete on public.comm_events    to authenticated;
grant select, insert, update, delete on public.comm_variables to authenticated;
grant all on public.comm_events    to service_role;
grant all on public.comm_variables to service_role;

drop trigger if exists trg_comm_events_touch on public.comm_events;
create trigger trg_comm_events_touch
  before update on public.comm_events
  for each row execute function public.comm_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 6. Seed the event catalogue
-- ---------------------------------------------------------------------------
insert into public.comm_events (key, name, description, group_key, sort_order) values
  ('welcome',               'Welcome',                 'Sent immediately after a member signs up.',                       'lifecycle',    10),
  ('follow_up',             'Follow-up',               'Nudge a few days after signup when the profile is still empty.',  'lifecycle',    20),
  ('profile_incomplete',    'Profile incomplete',      'Reminder to finish the business profile.',                        'lifecycle',    30),
  ('reengagement',          'Re-engagement',           'Win-back email after a stretch of inactivity.',                   'lifecycle',    40),
  ('account_deleted',       'Account deleted',         'Confirmation that the account and data were removed.',            'lifecycle',    50),

  ('otp_login',             'Sign-in code (OTP)',      'One-time code for email sign-in.',                                'auth',        110),
  ('email_verify',          'Verify email',            'Confirm a new or changed email address.',                         'auth',        120),
  ('password_reset',        'Password reset',          'Reset link when a member forgets their password.',                'auth',        130),
  ('password_changed',      'Password changed',        'Security confirmation after a password change.',                  'auth',        140),
  ('new_device_login',      'New device sign-in',      'Alert when the account is used from an unrecognised device.',     'auth',        150),

  ('subscription_started',  'Subscription started',    'Plan activated — the receipt-style welcome to a paid plan.',      'subscription', 210),
  ('subscription_renewed',  'Subscription renewed',    'Confirmation that the plan auto-renewed.',                        'subscription', 220),
  ('subscription_expiring', 'Subscription expiring',   'Warning before a plan lapses.',                                   'subscription', 230),
  ('subscription_cancelled','Subscription cancelled',  'Confirmation that a plan was cancelled.',                         'subscription', 240),
  ('trial_ending',          'Trial ending',            'Heads-up before a free trial converts or stops.',                 'subscription', 250),
  ('payment_succeeded',     'Payment received',        'Receipt for a successful payment.',                               'subscription', 260),
  ('payment_failed',        'Payment failed',          'Retry prompt after a failed charge.',                             'subscription', 270),
  ('invoice_receipt',       'Invoice / receipt',       'Formal invoice delivery.',                                        'subscription', 280),

  ('rfq_received',          'RFQ received',            'A buyer sent a request for quotation.',                           'marketplace',  310),
  ('quote_received',        'Quote received',          'A seller responded with a quote.',                                'marketplace',  320),
  ('order_confirmed',       'Order confirmed',         'Order placed and confirmed.',                                     'marketplace',  330),

  ('new_follower',          'New follower',            'Someone started following the member.',                           'engagement',   410),
  ('community_invite',      'Community invite',        'Invitation to join a community.',                                 'engagement',   420),
  ('event_reminder',        'Event reminder',          'Reminder before an event starts.',                                'engagement',   430),
  ('course_enrolled',       'Course enrolled',         'Confirmation of a course enrolment.',                             'engagement',   440),
  ('digest_weekly',         'Weekly digest',           'Recurring roundup of activity.',                                  'engagement',   450),

  ('staff_invite',          'Staff invite',            'Invitation to join the platform admin team.',                     'system',       510),
  ('announcement',          'Announcement',            'Broadcast to members.',                                           'system',       520)
on conflict (key) do update set
  name        = excluded.name,
  description = excluded.description,
  group_key   = excluded.group_key,
  sort_order  = excluded.sort_order,
  updated_at  = now();

-- ---------------------------------------------------------------------------
-- 7. Seed the variable palette
--    Tokens are [a-z0-9_] so they match the {{token}} regex the renderer and
--    the editor's extractVariables() already share.
-- ---------------------------------------------------------------------------
insert into public.comm_variables (scope, token, label, example, is_link, sort_order) values
  ('global', 'user_name',       'Full name',        'Ravi Kumar',                        false, 10),
  ('global', 'user_first_name', 'First name',       'Ravi',                              false, 20),
  ('global', 'user_email',      'Email',            'ravi@example.com',                  false, 30),
  ('global', 'business_name',   'Business name',    'Kumar Traders',                     false, 40),
  ('global', 'city',            'City',             'Hyderabad',                         false, 50),
  ('global', 'app_name',        'App name',         'Uniklife',                           false, 60),
  ('global', 'app_url',         'App URL',          'https://unikbiz.com',               true,  70),
  ('global', 'login_url',       'Sign-in link',     'https://unikbiz.com/login',         true,  80),
  ('global', 'logo_url',        'Logo image URL',   'https://unikbiz.com/logo.png',      true,  90),
  ('global', 'support_email',   'Support email',    'support@unikbiz.com',               false, 100),
  ('global', 'unsubscribe_url', 'Unsubscribe link', 'https://unikbiz.com/unsubscribe',   true,  110),
  ('global', 'preferences_url', 'Email settings',   'https://unikbiz.com/settings/notifications', true, 120),
  ('global', 'year',            'Current year',     '2026',                              false, 130),

  ('welcome',              'verify_url',      'Verify link',        'https://unikbiz.com/verify/abc',      true,  10),
  ('welcome',              'profile_url',     'Profile link',       'https://unikbiz.com/profile',         true,  20),
  ('follow_up',            'cta_url',         'Call-to-action URL', 'https://unikbiz.com/businesses/new',  true,  10),
  ('follow_up',            'days_since_signup','Days since signup', '3',                                   false, 20),
  ('profile_incomplete',   'profile_url',     'Profile link',       'https://unikbiz.com/profile',         true,  10),
  ('profile_incomplete',   'missing_fields',  'Missing fields',     'GST, logo, address',                  false, 20),
  ('reengagement',         'cta_url',         'Call-to-action URL', 'https://unikbiz.com/home',            true,  10),

  ('otp_login',            'otp',             'One-time code',      '482913',                              false, 10),
  ('otp_login',            'minutes',         'Valid for (minutes)','10',                                  false, 20),
  ('email_verify',         'verify_url',      'Verify link',        'https://unikbiz.com/verify/abc',      true,  10),
  ('email_verify',         'otp',             'Verification code',  '482913',                              false, 20),
  ('password_reset',       'reset_url',       'Reset link',         'https://unikbiz.com/reset/abc',       true,  10),
  ('password_reset',       'minutes',         'Link valid (minutes)','30',                                 false, 20),
  ('password_reset',       'ip_address',      'Request IP',         '103.21.44.9',                         false, 30),
  ('password_reset',       'device',          'Device',             'Chrome on Windows',                   false, 40),
  ('password_changed',     'changed_at',      'Changed at',         '17 Aug 2026, 4:12 PM',                false, 10),
  ('new_device_login',     'device',          'Device',             'Safari on iPhone',                    false, 10),
  ('new_device_login',     'ip_address',      'IP address',         '103.21.44.9',                         false, 20),
  ('new_device_login',     'secure_url',      'Secure account link','https://unikbiz.com/settings',        true,  30),

  ('subscription_started', 'plan_name',       'Plan name',          'Pro',                                 false, 10),
  ('subscription_started', 'amount',          'Amount',             '₹4,999',                              false, 20),
  ('subscription_started', 'billing_cycle',   'Billing cycle',      'yearly',                              false, 30),
  ('subscription_started', 'renewal_date',    'Renews on',          '17 Aug 2027',                         false, 40),
  ('subscription_started', 'manage_url',      'Manage plan link',   'https://unikbiz.com/settings',        true,  50),
  ('subscription_renewed', 'plan_name',       'Plan name',          'Pro',                                 false, 10),
  ('subscription_renewed', 'amount',          'Amount',             '₹4,999',                              false, 20),
  ('subscription_renewed', 'renewal_date',    'Next renewal',       '17 Aug 2027',                         false, 30),
  ('subscription_expiring','plan_name',       'Plan name',          'Pro',                                 false, 10),
  ('subscription_expiring','expiry_date',     'Expires on',         '24 Aug 2026',                         false, 20),
  ('subscription_expiring','days_left',       'Days left',          '7',                                   false, 30),
  ('subscription_expiring','renew_url',       'Renew link',         'https://unikbiz.com/pricing',         true,  40),
  ('subscription_cancelled','plan_name',      'Plan name',          'Pro',                                 false, 10),
  ('subscription_cancelled','access_until',   'Access until',       '17 Sep 2026',                         false, 20),
  ('trial_ending',         'plan_name',       'Plan name',          'Pro trial',                           false, 10),
  ('trial_ending',         'trial_end_date',  'Trial ends',         '24 Aug 2026',                         false, 20),
  ('trial_ending',         'upgrade_url',     'Upgrade link',       'https://unikbiz.com/pricing',         true,  30),
  ('payment_succeeded',    'amount',          'Amount paid',        '₹4,999',                              false, 10),
  ('payment_succeeded',    'invoice_no',      'Invoice number',     'UNK-2026-00412',                      false, 20),
  ('payment_succeeded',    'invoice_url',     'Invoice link',       'https://unikbiz.com/invoice/412',     true,  30),
  ('payment_succeeded',    'payment_method',  'Payment method',     'UPI · ****4821',                      false, 40),
  ('payment_succeeded',    'paid_at',         'Paid at',            '17 Aug 2026, 4:12 PM',                false, 50),
  ('payment_failed',       'amount',          'Amount due',         '₹4,999',                              false, 10),
  ('payment_failed',       'failure_reason',  'Reason',             'Card declined by bank',               false, 20),
  ('payment_failed',       'retry_url',       'Retry link',         'https://unikbiz.com/billing',         true,  30),
  ('invoice_receipt',      'invoice_no',      'Invoice number',     'UNK-2026-00412',                      false, 10),
  ('invoice_receipt',      'invoice_url',     'Invoice link',       'https://unikbiz.com/invoice/412',     true,  20),
  ('invoice_receipt',      'amount',          'Amount',             '₹4,999',                              false, 30),

  ('rfq_received',         'rfq_title',       'RFQ title',          '500 kg basmati rice',                 false, 10),
  ('rfq_received',         'buyer_name',      'Buyer',              'Meena Exports',                       false, 20),
  ('rfq_received',         'rfq_url',         'RFQ link',           'https://unikbiz.com/rfq/812',         true,  30),
  ('quote_received',       'seller_name',     'Seller',             'Kumar Traders',                       false, 10),
  ('quote_received',       'quote_amount',    'Quote amount',       '₹1,24,000',                           false, 20),
  ('quote_received',       'quote_url',       'Quote link',         'https://unikbiz.com/quote/91',        true,  30),
  ('order_confirmed',      'order_no',        'Order number',       'UB-40218',                            false, 10),
  ('order_confirmed',      'amount',          'Order total',        '₹1,24,000',                           false, 20),
  ('order_confirmed',      'order_url',       'Order link',         'https://unikbiz.com/orders/40218',    true,  30),

  ('new_follower',         'follower_name',   'Follower name',      'Meena Exports',                       false, 10),
  ('new_follower',         'follower_url',    'Follower profile',   'https://unikbiz.com/p/meena',         true,  20),
  ('community_invite',     'community_name',  'Community',          'Hyderabad Exporters',                 false, 10),
  ('community_invite',     'invite_url',      'Invite link',        'https://unikbiz.com/c/hyd-exp',       true,  20),
  ('event_reminder',       'event_name',      'Event',              'MSME Growth Summit',                  false, 10),
  ('event_reminder',       'event_date',      'Starts',             '24 Aug 2026, 10:00 AM',               false, 20),
  ('event_reminder',       'event_url',       'Event link',         'https://unikbiz.com/event/summit',    true,  30),
  ('course_enrolled',      'course_name',     'Course',             'Export Documentation 101',            false, 10),
  ('course_enrolled',      'course_url',      'Course link',        'https://unikbiz.com/course/exp-101',  true,  20),
  ('digest_weekly',        'highlights',      'Highlights',         '3 new RFQs · 12 profile views',       false, 10),

  ('staff_invite',         'role_name',       'Role',               'Support Executive',                   false, 10),
  ('staff_invite',         'invite_url',      'Invite link',        'https://unikbiz.com/admin',           true,  20),
  ('announcement',         'headline',        'Headline',           'New: WhatsApp quotes',                false, 10),
  ('announcement',         'cta_url',         'Call-to-action URL', 'https://unikbiz.com/home',            true,  20)
on conflict (scope, token) do update set
  label      = excluded.label,
  example    = excluded.example,
  is_link    = excluded.is_link,
  sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- 8. Tag the OTP template that already exists, so the studio opens with the
--    live auth email correctly wired rather than showing it as untagged.
-- ---------------------------------------------------------------------------
update public.comm_templates
   set event_key  = 'otp_login',
       is_default = true,
       test_data  = jsonb_build_object('otp', '482913', 'minutes', '10', 'app_name', 'Uniklife')
 where key = 'auth.otp.email'
   and event_key is null;
