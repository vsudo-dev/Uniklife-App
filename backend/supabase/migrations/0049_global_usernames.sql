-- ============================================================================
--  0049_global_usernames.sql
--  One global username namespace for profiles.handle AND businesses.slug.
--  Same string cannot be a profile @handle and a business public slug at once.
-- ============================================================================

create or replace function public.normalize_username(raw text)
returns text
language sql
immutable
as $$
  select nullif(
    trim(both '-' from
      regexp_replace(
        regexp_replace(
          lower(trim(coalesce(raw, ''))),
          '[^a-z0-9_-]+', '-', 'g'
        ),
        '-{2,}', '-', 'g'
      )
    ),
    ''
  );
$$;

create or replace function public.is_valid_username(u text)
returns boolean
language plpgsql
immutable
as $$
begin
  if u is null or length(u) < 3 or length(u) > 30 then
    return false;
  end if;
  if u !~ '^[a-z0-9][a-z0-9_-]*$' then
    return false;
  end if;
  if position('--' in u) > 0 then
    return false;
  end if;
  if u in (
    'admin','administrator','api','app','auth','business','businesses',
    'community','communities','course','courses','directory','event','events',
    'help','home','login','logout','marketplace','me','messages','mod',
    'moderator','null','official','owner','post','posts','pricing','privacy',
    'product','products','profile','profiles','root','search','settings',
    'signup','staff','support','system','terms','unikbiz','user','users',
    'workspace','www','explore','notifications','refer','leaderboard','learning'
  ) then
    return false;
  end if;
  return true;
end;
$$;

-- True when username is free across BOTH profiles.handle and businesses.slug
create or replace function public.is_username_available(
  desired text,
  exclude_profile_id uuid default null,
  exclude_business_id uuid default null
)
returns boolean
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

  if exists (
    select 1 from public.profiles p
    where p.handle = h
      and (exclude_profile_id is null or p.id <> exclude_profile_id)
  ) then
    return false;
  end if;

  if exists (
    select 1 from public.businesses b
    where b.slug = h
      and (exclude_business_id is null or b.id <> exclude_business_id)
  ) then
    return false;
  end if;

  return true;
end;
$$;

-- Back-compat wrappers (same global rule)
create or replace function public.is_profile_handle_available(
  desired text,
  exclude_user_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_username_available(desired, exclude_user_id, null);
$$;

create or replace function public.is_business_slug_available(
  desired text,
  exclude_business_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_username_available(desired, null, exclude_business_id);
$$;

create or replace function public.generate_unique_username(base text)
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
  if root is null or root = '' or not public.is_valid_username(root) then
    root := 'user';
  end if;
  if length(root) < 3 then
    root := rpad(root, 3, '0');
  end if;
  if not public.is_valid_username(root) then
    root := 'user';
  end if;

  candidate := root;
  while not public.is_username_available(candidate, null, null) loop
    n := n + 1;
    candidate := left(root, 24) || n::text;
    if n > 500 then
      candidate := 'u' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
      exit;
    end if;
  end loop;
  return candidate;
end;
$$;

create or replace function public.generate_unique_profile_handle(base text)
returns text
language sql
security definer
set search_path = public
as $$
  select public.generate_unique_username(base);
$$;

create or replace function public.generate_unique_business_slug(base text)
returns text
language sql
security definer
set search_path = public
as $$
  select public.generate_unique_username(coalesce(nullif(base, ''), 'business'));
$$;

grant execute on function public.is_username_available(text, uuid, uuid) to authenticated, anon;
grant execute on function public.generate_unique_username(text) to authenticated;
grant execute on function public.is_profile_handle_available(text, uuid) to authenticated, anon;
grant execute on function public.is_business_slug_available(text, uuid) to authenticated, anon;
grant execute on function public.generate_unique_profile_handle(text) to authenticated;
grant execute on function public.generate_unique_business_slug(text) to authenticated;
grant execute on function public.normalize_username(text) to authenticated, anon;
grant execute on function public.is_valid_username(text) to authenticated, anon;

-- Resolve existing collisions: keep profile handle, rename business slug
do $$
declare
  r record;
  new_slug text;
begin
  for r in
    select b.id, b.slug, b.name
    from public.businesses b
    where b.slug is not null
      and exists (
        select 1 from public.profiles p where p.handle = b.slug
      )
  loop
    new_slug := public.generate_unique_username(
      coalesce(nullif(r.name, ''), nullif(r.slug, ''), 'business') || '-biz'
    );
    update public.businesses set slug = new_slug where id = r.id;
  end loop;
end $$;

-- Also fix blank/invalid handles & slugs under the new global rule
do $$
declare
  r record;
  h text;
  s text;
begin
  for r in
    select id, handle, name, email
    from public.profiles
    where handle is null
       or btrim(handle) = ''
       or not public.is_valid_username(public.normalize_username(handle))
       or not public.is_username_available(handle, id, null)
  loop
    h := public.generate_unique_username(
      coalesce(nullif(r.handle, ''), nullif(r.name, ''), split_part(coalesce(r.email, 'user'), '@', 1), 'user')
    );
    -- ensure free excluding self
    while not public.is_username_available(h, r.id, null) loop
      h := public.generate_unique_username(h || '1');
    end loop;
    update public.profiles set handle = h where id = r.id;
  end loop;

  for r in
    select id, slug, name
    from public.businesses
    where slug is null
       or btrim(slug) = ''
       or not public.is_valid_username(public.normalize_username(slug))
       or not public.is_username_available(slug, null, id)
  loop
    s := public.generate_unique_username(
      coalesce(nullif(r.name, ''), nullif(r.slug, ''), 'business')
    );
    while not public.is_username_available(s, null, r.id) loop
      s := public.generate_unique_username(s || '1');
    end loop;
    update public.businesses set slug = s where id = r.id;
  end loop;
end $$;

comment on function public.is_username_available(text, uuid, uuid) is
  'Global uniqueness: free across profiles.handle and businesses.slug';
comment on function public.generate_unique_username(text) is
  'Allocate a free global username for profile or business';
