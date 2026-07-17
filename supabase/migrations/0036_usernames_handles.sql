-- ============================================================================
--  0036_usernames_handles.sql
--  Editable personal handles (profiles.handle) + business public usernames
--  (businesses.slug). Defaults are generated; users can change later.
-- ============================================================================

-- Normalize: lowercase, strip @, collapse to [a-z0-9_-] ---------------------
create or replace function public.normalize_username(raw text)
returns text
language sql
immutable
as $$
  select nullif(
    trim(both '-' from
      regexp_replace(
        lower(trim(both from coalesce(raw, ''))),
        '[^a-z0-9_-]+',
        '-',
        'g'
      )
    ),
    ''
  );
$$;

-- Format rules: 3–30 chars, starts with letter/number, a-z0-9_- only ---------
create or replace function public.is_valid_username(u text)
returns boolean
language sql
immutable
as $$
  select
    u is not null
    and length(u) between 3 and 30
    and u ~ '^[a-z0-9][a-z0-9_-]*$'
    and u !~ '--'
    and u not in (
      'admin','administrator','api','app','auth','business','businesses',
      'community','communities','course','courses','directory','event','events',
      'help','home','login','logout','marketplace','me','messages','mod',
      'moderator','null','official','owner','post','posts','pricing','privacy',
      'product','products','profile','profiles','root','search','settings',
      'signup','staff','support','system','terms','unikbiz','user','users',
      'workspace','www'
    );
$$;

create or replace function public.generate_unique_profile_handle(base text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  root text := public.normalize_username(base);
  candidate text;
  n int := 0;
begin
  if root is null or length(root) < 3 then
    root := 'user';
  end if;
  if length(root) > 24 then
    root := left(root, 24);
  end if;
  if not public.is_valid_username(root) then
    root := 'user';
  end if;
  candidate := root;
  while exists (select 1 from public.profiles p where p.handle = candidate)
     or not public.is_valid_username(candidate)
  loop
    n := n + 1;
    candidate := left(root, 24) || n::text;
    if n > 500 then
      candidate := 'user-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit;
    end if;
  end loop;
  return candidate;
end;
$$;

create or replace function public.generate_unique_business_slug(base text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  root text := public.normalize_username(base);
  candidate text;
  n int := 0;
begin
  if root is null or length(root) < 3 then
    root := 'business';
  end if;
  if length(root) > 24 then
    root := left(root, 24);
  end if;
  if not public.is_valid_username(root) then
    root := 'business';
  end if;
  candidate := root;
  while exists (select 1 from public.businesses b where b.slug = candidate)
     or not public.is_valid_username(candidate)
  loop
    n := n + 1;
    candidate := left(root, 24) || n::text;
    if n > 500 then
      candidate := 'biz-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
      exit;
    end if;
  end loop;
  return candidate;
end;
$$;

-- Availability checks (authenticated) --------------------------------------
create or replace function public.is_profile_handle_available(
  desired text,
  exclude_user_id uuid default null
) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  h text := public.normalize_username(desired);
begin
  if not public.is_valid_username(h) then
    return false;
  end if;
  return not exists (
    select 1 from public.profiles p
    where p.handle = h
      and (exclude_user_id is null or p.id <> exclude_user_id)
  );
end;
$$;

create or replace function public.is_business_slug_available(
  desired text,
  exclude_business_id uuid default null
) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  s text := public.normalize_username(desired);
begin
  if not public.is_valid_username(s) then
    return false;
  end if;
  return not exists (
    select 1 from public.businesses b
    where b.slug = s
      and (exclude_business_id is null or b.id <> exclude_business_id)
  );
end;
$$;

grant execute on function public.normalize_username(text) to authenticated, anon;
grant execute on function public.is_valid_username(text) to authenticated, anon;
grant execute on function public.generate_unique_profile_handle(text) to authenticated;
grant execute on function public.generate_unique_business_slug(text) to authenticated;
grant execute on function public.is_profile_handle_available(text, uuid) to authenticated, anon;
grant execute on function public.is_business_slug_available(text, uuid) to authenticated, anon;

-- Signup: unique handle from email / meta ----------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base_handle text;
  final_handle text;
  display_name text;
begin
  base_handle := coalesce(
    new.raw_user_meta_data->>'handle',
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  final_handle := public.generate_unique_profile_handle(base_handle);
  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    split_part(coalesce(new.email, 'Member'), '@', 1)
  );

  insert into public.profiles (id, handle, name, email, avatar_url)
  values (
    new.id,
    final_handle,
    display_name,
    new.email,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.notification_prefs (user_id)
  values (new.id)
  on conflict do nothing;

  return new;
end;
$$;

-- Backfill empty / invalid handles ----------------------------------------
do $$
declare
  r record;
  h text;
begin
  for r in
    select id, handle, name, email
    from public.profiles
    where handle is null
       or btrim(handle) = ''
       or not public.is_valid_username(public.normalize_username(handle))
  loop
    h := public.generate_unique_profile_handle(
      coalesce(nullif(r.handle, ''), nullif(r.name, ''), split_part(coalesce(r.email, 'user'), '@', 1), 'user')
    );
    update public.profiles set handle = h where id = r.id;
  end loop;
end $$;

-- Ensure businesses with blank/invalid slugs get unique ones ---------------
do $$
declare
  r record;
  s text;
begin
  for r in
    select id, slug, name
    from public.businesses
    where slug is null
       or btrim(slug) = ''
       or not public.is_valid_username(public.normalize_username(slug))
  loop
    s := public.generate_unique_business_slug(coalesce(nullif(r.name, ''), nullif(r.slug, ''), 'business'));
    update public.businesses set slug = s where id = r.id;
  end loop;
end $$;

comment on function public.normalize_username(text) is
  'Canonical username/slug form: lowercase [a-z0-9_-]';
comment on function public.is_profile_handle_available(text, uuid) is
  'True when handle is valid and free (optionally excluding a profile id)';
comment on function public.is_business_slug_available(text, uuid) is
  'True when business slug is valid and free (optionally excluding a business id)';
