-- 0267_public_community_stats.sql
--
-- Feeds the "Trusted by N+ business owners" banner on the public login page.
--
-- Honest by construction: the number is the real member count, rounded DOWN
-- to the hundred ("4,900+" while there are 4,910), so the banner can never
-- claim more than is true and grows by itself. The avatar circles use two-
-- letter initials of randomly chosen real members — initials only, no names,
-- no photos, nothing that identifies a person — instead of stock faces.
--
-- Callable by anon (the page renders before sign-in). SECURITY DEFINER so it
-- can count without exposing the table; it returns only these aggregates.

begin;

create or replace function public.public_community_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'members', (floor((select count(*) from public.profiles) / 100.0) * 100)::bigint,
    'initials', coalesce((
      select jsonb_agg(i)
        from (
          select upper(left(split_part(btrim(name), ' ', 1), 1) ||
                       left(nullif(split_part(btrim(name), ' ', 2), ''), 1)) as i
            from public.profiles
           where coalesce(btrim(name), '') ~ '^[A-Za-z]'
           order by random()
           limit 12
        ) x
       where i <> ''
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.public_community_stats() from public;
grant execute on function public.public_community_stats() to anon, authenticated;

comment on function public.public_community_stats() is
  'Login-page banner: member count rounded down to the hundred, and 12 random two-letter initials. No names, photos or ids. See migration 0267.';

commit;
