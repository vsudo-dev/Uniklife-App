-- ============================================================================
--  Business location address + weekly hours for directory map & public profile
-- ============================================================================

alter table public.businesses
  add column if not exists address text,
  add column if not exists hours jsonb not null default '{}'::jsonb;

comment on column public.businesses.address is 'Human-readable pin address / area';
comment on column public.businesses.hours is 'Weekly hours: { mon: {open,close,closed}, …, note }';
