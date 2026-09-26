-- ============================================================================
--  0043_auth_otp_and_templates.sql
--  OTP challenges for communications-backed auth + seed OTP templates.
--  API keys live in comm_providers (Communications admin) — not hardcoded.
-- ============================================================================

create table if not exists public.auth_otp_challenges (
  id            uuid primary key default gen_random_uuid(),
  channel       text not null check (channel in ('email', 'sms', 'whatsapp')),
  identity      text not null,              -- email or E.164 phone
  code_hash     text not null,
  purpose       text not null default 'login'
                  check (purpose in ('login', 'signup', 'link', 'verify')),
  attempts      int not null default 0,
  max_attempts  int not null default 5,
  expires_at    timestamptz not null,
  consumed_at   timestamptz,
  user_id       uuid references public.profiles(id) on delete set null,
  meta          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists auth_otp_challenges_identity_idx
  on public.auth_otp_challenges (identity, channel, created_at desc);

create index if not exists auth_otp_challenges_expires_idx
  on public.auth_otp_challenges (expires_at)
  where consumed_at is null;

alter table public.auth_otp_challenges enable row level security;

-- No direct client access — edge functions use service role only
drop policy if exists p_auth_otp_deny on public.auth_otp_challenges;
create policy p_auth_otp_deny on public.auth_otp_challenges
  for all to authenticated, anon
  using (false)
  with check (false);

grant all on public.auth_otp_challenges to service_role;

-- Seed auth OTP templates (active). Bodies use {{otp}}, {{app_name}}, {{minutes}}.
insert into public.comm_templates (
  channel, key, name, category, subject, preview_text, body_html, body_text,
  variables, locale, status
) values
(
  'email',
  'auth.otp.email',
  'Auth · Email OTP',
  'auth',
  'Your Uniklife code: {{otp}}',
  'One-time sign-in code',
  '<p>Your Uniklife verification code is <strong>{{otp}}</strong>.</p><p>It expires in {{minutes}} minutes. If you did not request this, ignore this email.</p>',
  'Your Uniklife verification code is {{otp}}. Expires in {{minutes}} minutes.',
  '["otp","app_name","minutes"]'::jsonb,
  'en',
  'active'
),
(
  'sms',
  'auth.otp.sms',
  'Auth · SMS OTP',
  'auth',
  null,
  null,
  '',
  'Uniklife code: {{otp}}. Valid {{minutes}} min. Do not share.',
  '["otp","app_name","minutes"]'::jsonb,
  'en',
  'active'
),
(
  'whatsapp',
  'auth.otp.whatsapp',
  'Auth · WhatsApp OTP',
  'auth',
  null,
  null,
  '',
  'Your Uniklife code is *{{otp}}*. Valid for {{minutes}} minutes.',
  '["otp","app_name","minutes"]'::jsonb,
  'en',
  'active'
)
on conflict (key) do update set
  name = excluded.name,
  category = excluded.category,
  subject = excluded.subject,
  body_html = excluded.body_html,
  body_text = excluded.body_text,
  variables = excluded.variables,
  status = 'active',
  updated_at = now();
