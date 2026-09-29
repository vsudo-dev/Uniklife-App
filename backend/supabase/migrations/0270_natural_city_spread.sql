-- 0270 — Spread approximate pins naturally across their city.
--
-- Businesses without a real address are pinned at their city/district centre
-- plus a stable offset (0264). That offset used two INDEPENDENT uniform numbers
-- for lat and lng, so every city's businesses filled a perfect ~3 km SQUARE —
-- in Hyderabad ~1,500 pins packed into one visible block on the map.
--
-- Now the offset is polar: a stable angle and a stable distance, with the
-- distance weighted towards the centre (r = R * u^0.7) so a city reads dense in
-- the middle and thinning outwards, like the real thing. R depends on the size
-- of the place, and the longitude step is corrected for latitude so the spread
-- is a circle on the ground, not an ellipse. Pins with real coordinates are
-- never touched; only rows marked metadata.location_source = 'city_centre'.

/** Spread radius in degrees of latitude for a place key. */
create or replace function public.place_spread_radius(p_city text, p_district text)
returns double precision
language sql
immutable
as $$
  select case
    when lower(btrim(coalesce(p_city, ''))) in ('hyderabad', 'secunderabad')
      or lower(btrim(coalesce(p_district, ''))) in ('hyderabad', 'rangareddy', 'ranga reddy', 'medchal', 'medchal-malkajgiri')
      then 0.10   -- ~11 km: the metro
    when lower(btrim(coalesce(p_city, ''))) in ('vijayawada', 'visakhapatnam', 'vizag', 'guntur', 'warangal', 'hanumakonda', 'tirupati', 'nellore', 'kakinada', 'rajahmundry', 'rajamahendravaram', 'kurnool')
      or lower(btrim(coalesce(p_district, ''))) in ('krishna', 'ntr', 'visakhapatnam', 'guntur', 'warangal', 'hanumakonda', 'tirupati', 'nellore', 'kakinada', 'east godavari', 'kurnool')
      then 0.055  -- ~6 km: large cities
    else 0.032    -- ~3.5 km: towns and district centres
  end;
$$;

create or replace function public.tg_business_place()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_r double precision;
  v_theta double precision;
  v_dist double precision;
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
      v_r := public.place_spread_radius(new.city, new.district);
      -- place_jitter is stable per business and in [-1, 1].
      v_theta := (public.place_jitter(new.id, 1) + 1.0) * pi();          -- 0 .. 2π
      v_dist := v_r * power((public.place_jitter(new.id, 2) + 1.0) / 2.0, 0.7);
      new.lat := v_lat + v_dist * sin(v_theta);
      new.lng := v_lng + v_dist * cos(v_theta) / cos(radians(v_lat));
      new.metadata := coalesce(new.metadata, '{}'::jsonb) || jsonb_build_object('location_source', 'city_centre');
    end if;
  end if;
  return new;
end;
$$;

-- Re-place every approximate pin with the new spread. Setting lat to NULL fires
-- the trigger; its "real coordinates set" branch drops the marker and the
-- centroid branch immediately restores it with the new position.
update public.businesses
   set lat = null
 where deleted_at is null
   and coalesce(metadata ->> 'location_source', '') = 'city_centre';
