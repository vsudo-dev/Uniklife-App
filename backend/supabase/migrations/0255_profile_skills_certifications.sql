-- ============================================================================
--  0255 — profiles.skills and profiles.certifications
--
--  The mobile Edit Profile form has Skills and Certifications and sends both on
--  every save. Neither column existed, so PostgREST rejected the WHOLE update
--  ("Could not find the 'certifications' column of 'profiles' in the schema
--  cache") and nothing saved — name, headline, city, all of it. The web
--  profile already reads `skills` when present (frontend/src/lib/profiles.ts),
--  falling back to interests.
--
--  Additive only: two empty-by-default arrays. Existing rows and the web are
--  unaffected. The existing profiles update policy (own row) already covers
--  them. `notify pgrst` reloads PostgREST's schema cache so the columns are
--  writable immediately rather than after the next automatic refresh.
-- ============================================================================

begin;

alter table public.profiles
  add column if not exists skills text[] not null default '{}',
  add column if not exists certifications text[] not null default '{}';

comment on column public.profiles.skills is
  'Member skills (free-text tags, edited on the profile). See 0255.';
comment on column public.profiles.certifications is
  'Member certifications (free-text tags, edited on the profile). See 0255.';

notify pgrst, 'reload schema';

commit;
