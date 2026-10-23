-- 0288 — play a lesson video straight from Google Drive through our own player ("drive_stream").
--
-- WHAT THIS ADDS
--   • lessons.video_provider may now be 'drive_stream'. Such a lesson stores content_url =
--     'drive://<Drive file id>?owner=<staff user id>' (the marker keeps every "does this lesson have a video" check
--     true; the real URL is requested per play from the lesson-stream edge function, which applies the same
--     lesson_access_state() rule as every other lesson video and signs a short-lived token for the drive-proxy
--     Worker, backend/drive-proxy).
--   • table drive_stream_files — the REGISTRY of Drive files that may be streamed. A row is written only by the
--     google-drive edge function (action register_stream, requires drive.manage) when an admin chooses "Stream from
--     Drive". lesson-stream refuses to mint a token for a (file, owner) pair that is not registered. Without this a
--     staff member who may edit lessons but has no drive.manage could type `drive://<any id>?owner=<owner>` into a
--     lesson and read whatever that Google connection can reach.
--
-- DEFAULT-PRIVILEGES TRAP: Supabase grants anon/authenticated ALL on every new public table, so "enable RLS" alone is
--   not the lock — the REVOKE below is (same as 0286).
--
-- Idempotent. No transaction control inside (so it can be rehearsed wrapped in begin…rollback). NOT APPLIED by the
-- author of this file — apply with backend/scripts/apply-sql.mjs after review.

-- 1. allow the new provider value ---------------------------------------------------------
do $$
declare c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.lessons'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%video_provider%';
  if c is not null then
    execute format('alter table public.lessons drop constraint %I', c);
  end if;
  alter table public.lessons
    add constraint lessons_video_provider_check
    check (video_provider is null
           or video_provider in ('youtube', 'vimeo', 'gdrive', 'mp4', 'url', 'upload', 'secure', 'drive_stream'));
end $$;

-- 2. registry of streamable Drive files ------------------------------------------------------
create table if not exists public.drive_stream_files (
  file_id       text        not null check (file_id ~ '^[A-Za-z0-9_-]{10,128}$'),
  owner_id      uuid        not null references public.profiles(id) on delete cascade,
  name          text,
  mime_type     text,
  size_bytes    bigint,
  registered_at timestamptz not null default now(),
  primary key (file_id, owner_id)
);
comment on table public.drive_stream_files is
  'Drive files an admin chose to stream to members. Service-role only (google-drive writes, lesson-stream reads).';

alter table public.drive_stream_files enable row level security;
alter table public.drive_stream_files force row level security;
-- Deliberately no policy for anon/authenticated: default deny. service_role bypasses RLS.

revoke all on table public.drive_stream_files from public, anon, authenticated;
grant all on table public.drive_stream_files to service_role;
