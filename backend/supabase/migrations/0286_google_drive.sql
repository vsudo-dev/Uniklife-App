-- 0286 — Google Drive connection for the LMS (owner / super admin only).
--
-- WHAT THIS ADDS
--   • permission `drive.manage` — connect a Google account, search Drive, link Drive videos to
--     lessons, upload to Drive and change a file's sharing. Flagged dangerous (0223), exactly like
--     users.view_as in 0283: never bundled into a permission group, must be ticked on purpose.
--     Owner and super admin hold it through has_platform_permission's short-circuit.
--   • table google_drive_connections — ONE row per staff user holding the ENCRYPTED OAuth refresh
--     token (AES-GCM, key = function secret GOOGLE_TOKEN_ENC_KEY). The browser never reads or writes
--     this table: RLS is on with NO policy, and every privilege is revoked from anon and
--     authenticated. Only the `google-drive` edge function (service role) touches it.
--
-- DEFAULT-PRIVILEGES TRAP: Supabase grants anon/authenticated ALL on every new public table, so
--   "enable RLS" alone is not the lock — the REVOKE below is. Verified in the rehearsal.
--
-- Idempotent. No transaction control inside (so it can be rehearsed wrapped in begin…rollback).

-- 1. permission ---------------------------------------------------------------------------
insert into public.platform_permissions (key, name, description, group_key)
values (
  'drive.manage',
  'Google Drive (connect, link videos, upload)',
  'Connect a Google account, search Google Drive, link Drive videos to lessons, upload videos to Drive and make a file viewable by anyone with the link. Connecting grants this platform read access to the connected Drive.',
  coalesce((select group_key from public.platform_permissions where key = 'users.write'), 'platform')
)
on conflict (key) do update
  set name = excluded.name, description = excluded.description;

update public.platform_permissions set is_dangerous = true where key = 'drive.manage';
delete from public.platform_permission_group_items i
 using public.platform_permissions p
 where p.id = i.permission_id and p.key = 'drive.manage';

-- 2. the connection ------------------------------------------------------------------------
create table if not exists public.google_drive_connections (
  user_id           uuid primary key references public.profiles(id) on delete cascade,
  email             text,
  scopes            text[] not null default '{}',
  refresh_token_enc text not null,          -- v1.<iv>.<ciphertext> base64url; never plaintext
  app_folder_id     text,                   -- "Uniklife LMS" folder created via drive.file
  connected_at      timestamptz not null default now(),
  revoked_at        timestamptz
);
comment on table public.google_drive_connections is
  'Encrypted Google OAuth refresh token per staff user. Service-role only (google-drive edge function).';

alter table public.google_drive_connections enable row level security;
alter table public.google_drive_connections force row level security;
-- Deliberately no policy for anon/authenticated: default deny. service_role bypasses RLS.

revoke all on table public.google_drive_connections from public, anon, authenticated;
grant all on table public.google_drive_connections to service_role;

-- 3. Drive → Cloudflare R2 import jobs ------------------------------------------------------
-- A Drive video watched by thousands of members can hit Google's download/view quota. Importing a
-- copy to R2 takes playback off Drive. The edge function copies it as a RESUMABLE chunked job: each
-- call moves one 8 MiB part (Drive Range read → R2 multipart UploadPart), recording progress here,
-- so no single call is long or large, a dropped browser just resumes, and a failed part just retries.
create table if not exists public.drive_r2_imports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  file_id     text not null,
  name        text not null,
  mime_type   text not null,
  size_bytes  bigint not null check (size_bytes > 0),
  r2_key      text not null,
  upload_id   text,                                  -- R2 multipart upload id
  next_offset bigint not null default 0,             -- bytes already copied
  parts       jsonb not null default '[]'::jsonb,    -- [{n, etag}]
  status      text not null default 'running' check (status in ('running', 'done', 'failed', 'cancelled')),
  error       text,
  final_url   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists drive_r2_imports_user_idx on public.drive_r2_imports (user_id, created_at desc);

alter table public.drive_r2_imports enable row level security;
alter table public.drive_r2_imports force row level security;
revoke all on table public.drive_r2_imports from public, anon, authenticated;
grant all on table public.drive_r2_imports to service_role;
