-- 0266_directory_facets.sql
--
-- "Browse by district" showed "Hyderabad · 20 businesses" when Hyderabad has
-- hundreds: the web counted only the 60 businesses it had loaded. These two
-- functions count on the server, across every published business, so the
-- tiles show real numbers however many rows exist.
--
-- District is the business's own `district`, falling back to its city when
-- the city is itself a district name (imports often fill only one of them).
-- Security invoker: counts only what the caller could read anyway.

begin;

create or replace function public.directory_district_counts()
returns table (district text, businesses bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select d, count(*)::bigint
    from (
      select coalesce(nullif(btrim(b.district), ''), nullif(btrim(b.city), '')) as d
        from public.businesses b
       where b.deleted_at is null and coalesce(b.published, true)
    ) x
   where d is not null
   group by d
   order by count(*) desc, d;
$$;

create or replace function public.directory_category_counts(p_district text default null)
returns table (category text, businesses bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(nullif(btrim(b.category), ''), 'Others') as c, count(*)::bigint
    from public.businesses b
   where b.deleted_at is null and coalesce(b.published, true)
     and (p_district is null
          or lower(coalesce(nullif(btrim(b.district), ''), btrim(b.city))) = lower(btrim(p_district)))
   group by 1
   order by count(*) desc, 1;
$$;

revoke all on function public.directory_district_counts() from public;
revoke all on function public.directory_category_counts(text) from public;
grant execute on function public.directory_district_counts() to anon, authenticated;
grant execute on function public.directory_category_counts(text) to anon, authenticated;

create index if not exists businesses_district_lower_idx on public.businesses (lower(district)) where deleted_at is null;
create index if not exists businesses_created_at_idx on public.businesses (created_at desc) where deleted_at is null;

commit;
