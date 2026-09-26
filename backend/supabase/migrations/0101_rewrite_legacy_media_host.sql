-- Legacy media URLs still name the storage vendor to every visitor.
--
-- A handful of rows uploaded before the move to the custom domain still hold
--
--     https://<project-ref>.supabase.co/storage/v1/object/public/...
--
-- and those strings are rendered as image `src` attributes. Anyone who opens dev
-- tools, right-clicks "copy image address", or shares a post image sees both the
-- vendor and the project ref. Renaming the copy in the app while leaving these in the
-- DOM would only hide it from people who do not look.
--
-- Verified before writing: the same object is served byte-for-byte from the custom
-- domain (HTTP 200, image/png on both), so this is a host swap and not a migration —
-- the objects themselves are untouched and every existing URL keeps resolving.
--
-- Deliberately NOT touched: messages.body. Three message rows contain the word
-- because a user typed it in a conversation. Rewriting what people said to each other
-- to manage branding is not a thing this migration gets to do.

do $$
declare
  v_host text;
  v_new  text := 'https://api.unikbiz.com';
  n      integer;
begin
  -- Derive the old host from the data rather than hardcoding a project ref, so this
  -- stays correct if it is ever run against another environment.
  select substring(url from 'https://[a-z0-9]+\.supabase\.co')
    into v_host
    from public.post_media
   where url ilike '%supabase.co%'
   limit 1;

  if v_host is null then
    select substring(avatar_url from 'https://[a-z0-9]+\.supabase\.co')
      into v_host
      from public.profiles
     where avatar_url ilike '%supabase.co%'
     limit 1;
  end if;

  if v_host is null then
    raise notice 'no legacy storage URLs found — nothing to rewrite';
    return;
  end if;

  update public.post_media
     set url = replace(url, v_host, v_new)
   where url like v_host || '%';
  get diagnostics n = row_count;
  raise notice 'post_media: %', n;

  update public.product_media
     set url = replace(url, v_host, v_new)
   where url like v_host || '%';
  get diagnostics n = row_count;
  raise notice 'product_media: %', n;

  update public.profiles
     set avatar_url = replace(coalesce(avatar_url, ''), v_host, v_new),
         cover_url  = replace(coalesce(cover_url, ''),  v_host, v_new)
   where avatar_url like v_host || '%' or cover_url like v_host || '%';
  get diagnostics n = row_count;
  raise notice 'profiles: %', n;

  update public.businesses
     set logo_url  = replace(coalesce(logo_url, ''),  v_host, v_new),
         cover_url = replace(coalesce(cover_url, ''), v_host, v_new)
   where logo_url like v_host || '%' or cover_url like v_host || '%';
  get diagnostics n = row_count;
  raise notice 'businesses: %', n;
end $$;
