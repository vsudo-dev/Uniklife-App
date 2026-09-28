-- 0264_directory_scale_and_places.sql
--
-- After the bulk import (~4,500 businesses, all without coordinates) the
-- directory broke in three ways this migration addresses on the data side:
--
--   1. MAPS. Every imported business had lat/lng NULL, so both maps dropped
--      them. `place_centroids` holds the centre of every AP/TS district plus
--      common city names; a business with no coordinates is placed at its
--      city (else district) centre, spread by a small deterministic offset
--      (~≤1.5 km, stable per business) so pins cluster at "Hyderabad" /
--      "Vijayawada" instead of stacking on one point. Such placements are
--      flagged metadata.location_source = 'city_centre' so the apps can say
--      "approximate" and route directions to the city, not a fake address.
--      A trigger does the same for every future insert/update, and clears
--      the flag as soon as real coordinates are set.
--
--   2. SEARCH. `search_directory(q)` — one universal search over business
--      name, category, city, district, the business phone, and the OWNER's
--      name and mobile. Phone matching compares digits only, so "98765 43210",
--      "+91 9876543210" and "9876543210" all find the same member.
--      SECURITY INVOKER: it returns only what the caller could already read.
--
--   3. NAMES. 1,349 business names arrived ALL CAPS or all lower-case. They
--      are re-cased (initcap) with common business acronyms kept upper-case,
--      and a word typed twice in a row is removed. Mixed-case names are left
--      exactly as the owner wrote them.

begin;

-- ---------------------------------------------------------------- places
create table if not exists public.place_centroids (
  key  text primary key,          -- lower-case, en dash normalised to '-'
  name text not null,
  lat  double precision not null,
  lng  double precision not null
);

alter table public.place_centroids enable row level security;
drop policy if exists place_centroids_read on public.place_centroids;
create policy place_centroids_read on public.place_centroids for select using (true);
revoke all on public.place_centroids from anon, authenticated;
grant select on public.place_centroids to anon, authenticated;

insert into public.place_centroids (key, name, lat, lng) values
  -- Telangana
  ('adilabad','Adilabad',19.6641,78.5320),
  ('bhadradri kothagudem','Bhadradri Kothagudem',17.5500,80.6190),
  ('kothagudem','Kothagudem',17.5500,80.6190),
  ('hanumakonda','Hanumakonda',18.0072,79.5580),
  ('hyderabad','Hyderabad',17.3850,78.4867),
  ('secunderabad','Secunderabad',17.4399,78.4983),
  ('jagitial','Jagitial',18.7950,78.9120),
  ('jangaon','Jangaon',17.7240,79.1520),
  ('jayashankar bhupalpally','Jayashankar Bhupalpally',18.4386,79.8664),
  ('bhupalpally','Bhupalpally',18.4386,79.8664),
  ('jogulamba gadwal','Jogulamba Gadwal',16.2350,77.7990),
  ('gadwal','Gadwal',16.2350,77.7990),
  ('kamareddy','Kamareddy',18.3200,78.3370),
  ('karimnagar','Karimnagar',18.4386,79.1288),
  ('khammam','Khammam',17.2473,80.1514),
  ('komaram bheem asifabad','Komaram Bheem Asifabad',19.3640,79.2850),
  ('asifabad','Asifabad',19.3640,79.2850),
  ('mahabubabad','Mahabubabad',17.6000,80.0020),
  ('mahabubnagar','Mahabubnagar',16.7488,78.0035),
  ('mancherial','Mancherial',18.8710,79.4630),
  ('medak','Medak',18.0450,78.2600),
  ('medchal-malkajgiri','Medchal–Malkajgiri',17.5300,78.5000),
  ('medchal','Medchal',17.6297,78.4814),
  ('malkajgiri','Malkajgiri',17.4470,78.5270),
  ('mulugu','Mulugu',18.1910,79.9430),
  ('nagarkurnool','Nagarkurnool',16.4820,78.3100),
  ('nalgonda','Nalgonda',17.0575,79.2684),
  ('narayanpet','Narayanpet',16.7440,77.4960),
  ('nirmal','Nirmal',19.0960,78.3440),
  ('nizamabad','Nizamabad',18.6725,78.0941),
  ('peddapalli','Peddapalli',18.6140,79.3740),
  ('rajanna sircilla','Rajanna Sircilla',18.3860,78.8100),
  ('sircilla','Sircilla',18.3860,78.8100),
  ('rangareddy','Rangareddy',17.2403,78.4294),
  ('ranga reddy','Rangareddy',17.2403,78.4294),
  ('sangareddy','Sangareddy',17.6240,78.0870),
  ('siddipet','Siddipet',18.1018,78.8520),
  ('suryapet','Suryapet',17.1400,79.6200),
  ('vikarabad','Vikarabad',17.3380,77.9040),
  ('wanaparthy','Wanaparthy',16.3620,78.0620),
  ('warangal','Warangal',17.9689,79.5941),
  ('yadadri bhuvanagiri','Yadadri Bhuvanagiri',17.5110,78.8890),
  ('bhuvanagiri','Bhuvanagiri',17.5110,78.8890),
  -- Andhra Pradesh
  ('alluri sitharama raju','Alluri Sitharama Raju',18.0770,82.6680),
  ('paderu','Paderu',18.0770,82.6680),
  ('anakapalli','Anakapalli',17.6910,83.0040),
  ('ananthapuramu','Ananthapuramu',14.6819,77.6006),
  ('anantapur','Anantapur',14.6819,77.6006),
  ('annamayya','Annamayya',14.0580,78.7510),
  ('rayachoti','Rayachoti',14.0580,78.7510),
  ('bapatla','Bapatla',15.9040,80.4670),
  ('chittoor','Chittoor',13.2172,79.1003),
  ('east godavari','East Godavari',17.0005,81.8040),
  ('rajahmundry','Rajahmundry',17.0005,81.8040),
  ('rajamahendravaram','Rajamahendravaram',17.0005,81.8040),
  ('eluru','Eluru',16.7107,81.0952),
  ('guntur','Guntur',16.3067,80.4365),
  ('kakinada','Kakinada',16.9891,82.2475),
  ('konaseema','Konaseema',16.5780,82.0060),
  ('amalapuram','Amalapuram',16.5780,82.0060),
  ('krishna','Krishna',16.1875,81.1389),
  ('machilipatnam','Machilipatnam',16.1875,81.1389),
  ('kurnool','Kurnool',15.8281,78.0373),
  ('nandyal','Nandyal',15.4777,78.4873),
  ('palnadu','Palnadu',16.2350,80.0490),
  ('narasaraopet','Narasaraopet',16.2350,80.0490),
  ('parvathipuram manyam','Parvathipuram Manyam',18.7830,83.4260),
  ('parvathipuram','Parvathipuram',18.7830,83.4260),
  ('prakasam','Prakasam',15.5057,80.0499),
  ('ongole','Ongole',15.5057,80.0499),
  ('sri potti sriramulu nellore','Sri Potti Sriramulu Nellore',14.4426,79.9865),
  ('nellore','Nellore',14.4426,79.9865),
  ('srikakulam','Srikakulam',18.2949,83.8938),
  ('tirupati','Tirupati',13.6288,79.4192),
  ('vijayawada','Vijayawada',16.5062,80.6480),
  ('ntr','Vijayawada',16.5062,80.6480),
  ('visakhapatnam','Visakhapatnam',17.6868,83.2185),
  ('vizag','Visakhapatnam',17.6868,83.2185),
  ('vizianagaram','Vizianagaram',18.1067,83.3956),
  ('west godavari','West Godavari',16.5449,81.5212),
  ('bhimavaram','Bhimavaram',16.5449,81.5212),
  ('ysr kadapa','YSR Kadapa',14.4673,78.8242),
  ('kadapa','Kadapa',14.4673,78.8242),
  -- Metros members often list
  ('bengaluru','Bengaluru',12.9716,77.5946),
  ('bangalore','Bengaluru',12.9716,77.5946),
  ('chennai','Chennai',13.0827,80.2707),
  ('mumbai','Mumbai',19.0760,72.8777),
  ('pune','Pune',18.5204,73.8567),
  ('delhi','Delhi',28.6139,77.2090),
  ('new delhi','New Delhi',28.6139,77.2090),
  ('kolkata','Kolkata',22.5726,88.3639),
  ('kochi','Kochi',9.9312,76.2673)
on conflict (key) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng;

/** Centre for a city, else district. NULL when neither is known. */
create or replace function public.place_centroid(p_city text, p_district text)
returns table (lat double precision, lng double precision)
language sql
stable
set search_path = public
as $$
  select c.lat, c.lng
    from public.place_centroids c
   where c.key in (
           lower(regexp_replace(replace(btrim(coalesce(p_city, '')), '–', '-'), '\s+', ' ', 'g')),
           lower(regexp_replace(replace(btrim(coalesce(p_district, '')), '–', '-'), '\s+', ' ', 'g'))
         )
   order by (c.key = lower(regexp_replace(replace(btrim(coalesce(p_city, '')), '–', '-'), '\s+', ' ', 'g'))) desc
   limit 1;
$$;

/* A stable offset in [-1, 1] from a uuid, so the same business always lands
   on the same spot and re-running the fill moves nothing. */
create or replace function public.place_jitter(p_id uuid, p_salt int)
returns double precision
language sql
immutable
as $$
  select ((('x' || substr(md5(p_id::text || p_salt::text), 1, 8))::bit(32)::bigint % 2000) / 1000.0) - 1.0;
$$;

-- 28 bits cast to int is always non-negative; keeps the result in [-1, 1].
create or replace function public.place_jitter(p_id uuid, p_salt int)
returns double precision
language sql
immutable
as $$
  select ((('x' || substr(md5(p_id::text || p_salt::text), 1, 7))::bit(28)::int % 2001) / 1000.0) - 1.0;
$$;

create or replace function public.tg_business_place()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_approx boolean := coalesce(new.metadata ->> 'location_source', '') = 'city_centre';
begin
  if tg_op = 'UPDATE' and v_approx then
    if new.lat is distinct from old.lat or new.lng is distinct from old.lng then
      -- Someone set real coordinates: it is no longer approximate.
      new.metadata := new.metadata - 'location_source';
      v_approx := false;
    elsif new.city is distinct from old.city or new.district is distinct from old.district then
      -- An approximate pin follows the business to its new city.
      new.lat := null;
      new.lng := null;
    end if;
  end if;

  if new.lat is null or new.lng is null or (new.lat = 0 and new.lng = 0) then
    select c.lat, c.lng into v_lat, v_lng from public.place_centroid(new.city, new.district) c;
    if v_lat is not null then
      -- ≤ ~1.5 km each way: spreads pins across the city without leaving it.
      new.lat := v_lat + public.place_jitter(new.id, 1) * 0.0135;
      new.lng := v_lng + public.place_jitter(new.id, 2) * 0.0135;
      new.metadata := coalesce(new.metadata, '{}'::jsonb) || jsonb_build_object('location_source', 'city_centre');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_business_place on public.businesses;
create trigger trg_business_place
  before insert or update of lat, lng, city, district on public.businesses
  for each row execute function public.tg_business_place();

-- Fill existing rows with no coordinates. Setting lat to NULL fires the
-- trigger (update of lat) without touching anything else.
update public.businesses
   set lat = null
 where deleted_at is null
   and (lat is null or lng is null or (lat = 0 and lng = 0));

-- ----------------------------------------------------------------- names
create or replace function public.tidy_business_name(p text)
returns text
language plpgsql
immutable
as $$
declare
  v text;
  w text;
begin
  if p is null or btrim(p) = '' then return p; end if;
  v := regexp_replace(btrim(p), '\s+', ' ', 'g');
  -- Mixed case is the owner's own spelling: only spaces are touched.
  if v ~ '[a-z]' and v ~ '[A-Z]' then return v; end if;
  v := regexp_replace(v, '\m(\w+)(\s+\1\M)+', '\1', 'gi');   -- "Sai Sai" -> "Sai"
  v := initcap(v);
  foreach w in array array['LLP','OPC','NGO','LLC','HR','IT','CA','CCTV','AC','RO','LED','PCB','CNC','EV','GST','MSME','SBI','HDFC','ICICI','LIC','TV','DJ','IAS','CBSE','ICSE','USA','UK'] loop
    v := regexp_replace(v, '\m' || initcap(w) || '\M', w, 'g');
  end loop;
  return v;
end;
$$;

update public.businesses
   set name = public.tidy_business_name(name)
 where deleted_at is null
   and name is distinct from public.tidy_business_name(name);

-- ---------------------------------------------------------------- search
create index if not exists businesses_name_trgm on public.businesses using gin (lower(name) gin_trgm_ops);

/**
 * Universal directory search: business name, category, city, district,
 * business phone, and the owner's name and mobile. Digits in the query are
 * matched against digits-only phone numbers, so any spacing or +91 works.
 * Ranked: exact name start, then name contains, then everything else.
 */
create or replace function public.search_directory(p_q text, p_limit int default 30, p_offset int default 0)
returns setof public.businesses
language sql
stable
security invoker
set search_path = public
as $$
  with q as (
    select lower(btrim(coalesce(p_q, ''))) as t,
           nullif(right(regexp_replace(coalesce(p_q, ''), '\D', '', 'g'), 10), '') as d
  )
  select b.*
    from public.businesses b
    left join public.profiles o on o.id = b.owner_id
    cross join q
   where b.deleted_at is null
     and coalesce(b.published, true)
     and length(q.t) >= 2
     and (
          lower(b.name) like '%' || q.t || '%'
       or lower(coalesce(b.category, '')) like '%' || q.t || '%'
       or lower(coalesce(b.city, '')) like '%' || q.t || '%'
       or lower(coalesce(b.district, '')) like '%' || q.t || '%'
       or lower(coalesce(o.name, '')) like '%' || q.t || '%'
       or (length(q.d) >= 4 and (
              regexp_replace(coalesce(b.phone, ''), '\D', '', 'g') like '%' || q.d || '%'
           or regexp_replace(coalesce(o.phone, ''), '\D', '', 'g') like '%' || q.d || '%'))
     )
   order by (lower(b.name) like q.t || '%') desc,
            (lower(b.name) like '%' || q.t || '%') desc,
            (lower(coalesce(o.name, '')) like '%' || q.t || '%') desc,
            b.name
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_directory(text, int, int) from public;
grant execute on function public.search_directory(text, int, int) to anon, authenticated;

comment on function public.search_directory(text, int, int) is
  'Universal directory search over business name/category/city/district/phone and owner name/mobile. SECURITY INVOKER — returns only rows the caller can already read. See migration 0264.';

commit;
