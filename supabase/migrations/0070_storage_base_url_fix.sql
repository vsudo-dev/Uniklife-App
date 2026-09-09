-- ============================================================================
--  Uniklife — 0070_storage_base_url_fix.sql
--  Fix broken media URLs + add a private base-URL setting.
--
--  Root cause: a bare host ("storage.unikbiz.com") was saved as
--  r2_public_base_url, so uploads produced <img src="storage.unikbiz.com/…">
--  which the browser resolved RELATIVE to the page → broken images.
--
--  This migration is generic (no hardcoded domain): it adds the private
--  base-URL column, promotes any scheme-less base URL in storage_settings to
--  https://, trims the private bucket, then repairs any already-stored media
--  URL that was written with the scheme-less public host.
-- ============================================================================

/* 1) private base URL setting (for private/Locker delivery config). */
alter table public.storage_settings
  add column if not exists r2_private_base_url text;

/* 2) Normalize the stored config: ensure a scheme on every base URL, drop
      trailing slashes, and trim the private bucket name (a trailing space
      would corrupt R2 requests). */
update public.storage_settings set
  r2_public_base_url = case
    when r2_public_base_url is null or btrim(r2_public_base_url) = '' then null
    when r2_public_base_url ~* '^https?://' then rtrim(btrim(r2_public_base_url), '/')
    else 'https://' || rtrim(btrim(r2_public_base_url), '/') end,
  r2_private_base_url = case
    when r2_private_base_url is null or btrim(r2_private_base_url) = '' then null
    when r2_private_base_url ~* '^https?://' then rtrim(btrim(r2_private_base_url), '/')
    else 'https://' || rtrim(btrim(r2_private_base_url), '/') end,
  bunny_pull_zone_url = case
    when bunny_pull_zone_url is null or btrim(bunny_pull_zone_url) = '' then null
    when bunny_pull_zone_url ~* '^https?://' then rtrim(btrim(bunny_pull_zone_url), '/')
    else 'https://' || rtrim(btrim(bunny_pull_zone_url), '/') end,
  r2_private_bucket = nullif(btrim(r2_private_bucket), '')
where id = 'default';

/* 3) Repair media URLs that were stored with the scheme-less public host.
      Derives full/bare from the (now normalized) r2_public_base_url, so this
      is safe and correct for whatever domain each environment uses. Only
      touches columns that actually exist. */
do $$
declare
  full_base text;
  bare_host text;
  i int;
  t text;
  c text;
  pairs text[] := array[
    'post_media.url',
    'profiles.avatar_url', 'profiles.cover_url',
    'businesses.logo_url', 'businesses.cover_url',
    'communities.avatar_url', 'communities.cover_url',
    'courses.cover_url', 'courses.instructor_avatar_url',
    'lessons.content_url', 'lessons.poster_url',
    'lesson_resources.url', 'course_resources.url',
    'product_media.url',
    'events.cover_url', 'events.logo_url'
  ];
begin
  select r2_public_base_url into full_base from public.storage_settings where id = 'default';
  if full_base is null or full_base = '' then
    return;
  end if;
  bare_host := regexp_replace(full_base, '^https?://', '');
  if bare_host = full_base then
    return; -- no scheme to strip → nothing to repair
  end if;

  for i in 1 .. array_length(pairs, 1) loop
    t := split_part(pairs[i], '.', 1);
    c := split_part(pairs[i], '.', 2);
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = c
    ) then
      execute format(
        'update public.%I set %I = %L || substring(%I from %s) where %I like %L',
        t, c, full_base, c, length(bare_host) + 1, c, bare_host || '/%'
      );
    end if;
  end loop;
end $$;
