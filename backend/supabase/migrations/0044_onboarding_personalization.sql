-- ============================================================================
--  0044_onboarding_personalization.sql
--  Business-community onboarding fields on profiles (no jobs/consumer interests).
-- ============================================================================

alter table public.profiles
  add column if not exists headline text,
  add column if not exists about text,
  add column if not exists phone text,
  add column if not exists business_role text,
  add column if not exists looking_for jsonb not null default '[]'::jsonb,
  add column if not exists interests jsonb not null default '[]'::jsonb,
  add column if not exists industry text,
  add column if not exists country text,
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists personalization jsonb not null default '{}'::jsonb;

comment on column public.profiles.looking_for is 'Business goals from onboarding multi-select';
comment on column public.profiles.interests is 'Business interest tags (max 20) from onboarding';
comment on column public.profiles.personalization is 'Derived feed/marketplace/community/AI hints';
comment on column public.profiles.onboarding_completed_at is 'Null until business personalization finished';

create index if not exists profiles_onboarding_idx
  on public.profiles (onboarding_completed_at)
  where onboarding_completed_at is null;
