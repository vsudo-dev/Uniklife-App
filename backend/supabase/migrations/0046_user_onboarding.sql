-- ============================================================================
--  0046_user_onboarding.sql
--  Full business-community onboarding answers for personalization.
-- ============================================================================

create table if not exists public.user_onboarding (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null unique references public.profiles(id) on delete cascade,
  business_role         text,
  business_goals        jsonb not null default '[]'::jsonb,
  business_interests    jsonb not null default '[]'::jsonb,
  industry              text,
  business_categories   jsonb not null default '[]'::jsonb,
  business_name         text,
  products              jsonb not null default '[]'::jsonb,
  services              jsonb not null default '[]'::jsonb,
  company_size          text,
  website               text,
  social_links          jsonb not null default '{}'::jsonb,
  experience            text,
  country               text,
  state                 text,
  city                  text,
  lat                   double precision,
  lng                   double precision,
  gps_enabled           boolean not null default false,
  followed_topics       jsonb not null default '[]'::jsonb,
  followed_businesses   jsonb not null default '[]'::jsonb,
  followed_leaders      jsonb not null default '[]'::jsonb,
  expectations          jsonb not null default '[]'::jsonb,
  personalization       jsonb not null default '{}'::jsonb,
  onboarding_completed  boolean not null default false,
  completed_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists user_onboarding_user_idx on public.user_onboarding (user_id);
create index if not exists user_onboarding_incomplete_idx
  on public.user_onboarding (onboarding_completed)
  where onboarding_completed = false;

alter table public.user_onboarding enable row level security;

drop policy if exists p_user_onboarding_own on public.user_onboarding;
create policy p_user_onboarding_own on public.user_onboarding
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Staff can read for admin insights
drop policy if exists p_user_onboarding_staff on public.user_onboarding;
create policy p_user_onboarding_staff on public.user_onboarding
  for select to authenticated
  using (public.is_platform_staff());

grant select, insert, update on public.user_onboarding to authenticated;

create or replace function public.touch_user_onboarding()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_onboarding_touch on public.user_onboarding;
create trigger trg_user_onboarding_touch
  before update on public.user_onboarding
  for each row execute function public.touch_user_onboarding();

do $$
begin
  alter publication supabase_realtime add table public.user_onboarding;
exception when duplicate_object then null;
end $$;
