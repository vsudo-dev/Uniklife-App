-- ============================================================================
--  Uniklife — 0068_storage_private_bucket.sql
--  Adds a second, PRIVATE R2 bucket to the storage gateway config.
--
--  The existing r2_bucket is public (served via r2.dev / a CDN base URL) and
--  holds all public media. Private, access-gated content — the Locker's
--  PIN-protected business files — needs a bucket with NO public access, read
--  only through short-lived presigned GET URLs minted by the `storage` edge
--  function after it re-checks the caller's unlock session.
--
--  Inert until set: while r2_private_bucket is null the gateway reports private
--  storage as unconfigured and callers (uploadLockerFile / lockerFileUrl) fall
--  back to the Supabase `locker` bucket exactly as before.
-- ============================================================================

alter table public.storage_settings
  add column if not exists r2_private_bucket text;

comment on column public.storage_settings.r2_private_bucket is
  'Name of the private (no public access) R2 bucket for Locker files. '
  'Reads are served via presigned GET from the storage edge function. '
  'Null = private content stays on Supabase private storage.';
