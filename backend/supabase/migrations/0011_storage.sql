-- ============================================================================
--  0011_storage.sql — external object storage (Cloudflare R2 + Bunny.net)
--
--  Single-row config holding provider credentials + per-media-kind routing.
--  Secrets NEVER leave the server: RLS is enabled with NO policies, so only the
--  service_role (which bypasses RLS) can read/write. The `storage` edge function
--  is the only reader; the admin UI edits it through that function (admin-gated),
--  and secrets are returned masked.
-- ============================================================================

create table if not exists storage_settings (
  id text primary key default 'default',

  -- Cloudflare R2 (S3-compatible)
  r2_account_id        text,
  r2_access_key_id     text,
  r2_secret_access_key text,
  r2_bucket            text,
  r2_public_base_url   text,   -- e.g. https://cdn.yoursite.com  or  https://<id>.r2.dev

  -- Bunny.net Storage
  bunny_storage_zone   text,
  bunny_access_key     text,
  bunny_hostname       text default 'storage.bunnycdn.com', -- region host (ny./la./sg./…)
  bunny_pull_zone_url  text,   -- e.g. https://yourzone.b-cdn.net

  -- Routing: which provider stores each media kind
  route_image text not null default 'supabase',
  route_gif   text not null default 'supabase',
  route_video text not null default 'supabase',
  route_doc   text not null default 'supabase',

  updated_at timestamptz not null default now(),

  constraint route_image_valid check (route_image in ('supabase','r2','bunny')),
  constraint route_gif_valid   check (route_gif   in ('supabase','r2','bunny')),
  constraint route_video_valid check (route_video in ('supabase','r2','bunny')),
  constraint route_doc_valid   check (route_doc   in ('supabase','r2','bunny'))
);

insert into storage_settings (id) values ('default') on conflict (id) do nothing;

alter table storage_settings enable row level security;
-- Intentionally NO policies → anon/authenticated get nothing; only service_role reads secrets.
