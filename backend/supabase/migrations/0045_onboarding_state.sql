-- State / region from business location step
alter table public.profiles
  add column if not exists state text;

comment on column public.profiles.state is 'State / emirate / region from onboarding location';
