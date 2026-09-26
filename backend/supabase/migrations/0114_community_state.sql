-- ============================================================================
--  0114_community_state.sql
--  Give every district community its state, as a column.
--
--  The directory groups and filters by state, and until now that had to be
--  inferred from the community's name at render time. Inference is fine as a
--  fallback and wrong as a foundation: "Hanumakonda", "Krishna" and "Jagitial"
--  all failed to match the old city-keyed list, so three real districts drew as
--  stateless. A column cannot drift like that, and it lets the create form
--  record the state a member picks rather than guess it back later.
--
--  Names below are the official district list Uniklife recognises: Andhra
--  Pradesh 25 (24 districts plus Vijayawada, carried as a city) and Telangana
--  33. They match src/lib/districts.ts row for row — if one changes, change
--  both.
-- ============================================================================

alter table public.communities
  add column if not exists state text;

comment on column public.communities.state is
  'State the community belongs to (e.g. Telangana). Set for district communities; optional for topic groups.';

create index if not exists communities_state_idx
  on public.communities (state)
  where deleted_at is null;

/* Backfill by district name, then by community name for the rows where the
   district column was never filled in. Only touches rows with no state yet, so
   re-running it cannot overwrite a value somebody set by hand. */
with registry(name, code) as (
  values
  ('Alluri Sitharama Raju', 'AP'),
  ('Anakapalli', 'AP'),
  ('Annamayya', 'AP'),
  ('Ananthapuramu', 'AP'),
  ('Bapatla', 'AP'),
  ('Chittoor', 'AP'),
  ('East Godavari', 'AP'),
  ('Eluru', 'AP'),
  ('Guntur', 'AP'),
  ('Kakinada', 'AP'),
  ('Konaseema', 'AP'),
  ('Krishna', 'AP'),
  ('Kurnool', 'AP'),
  ('Nandyal', 'AP'),
  ('Palnadu', 'AP'),
  ('Parvathipuram Manyam', 'AP'),
  ('Prakasam', 'AP'),
  ('Sri Potti Sriramulu Nellore', 'AP'),
  ('Srikakulam', 'AP'),
  ('Tirupati', 'AP'),
  ('Visakhapatnam', 'AP'),
  ('Vijayawada', 'AP'),
  ('Vizianagaram', 'AP'),
  ('West Godavari', 'AP'),
  ('YSR Kadapa', 'AP'),
  ('Adilabad', 'TG'),
  ('Bhadradri Kothagudem', 'TG'),
  ('Hanumakonda', 'TG'),
  ('Hyderabad', 'TG'),
  ('Jagitial', 'TG'),
  ('Jangaon', 'TG'),
  ('Jayashankar Bhupalpally', 'TG'),
  ('Jogulamba Gadwal', 'TG'),
  ('Kamareddy', 'TG'),
  ('Karimnagar', 'TG'),
  ('Khammam', 'TG'),
  ('Komaram Bheem Asifabad', 'TG'),
  ('Mahabubabad', 'TG'),
  ('Mahabubnagar', 'TG'),
  ('Mancherial', 'TG'),
  ('Medak', 'TG'),
  ('Medchal–Malkajgiri', 'TG'),
  ('Mulugu', 'TG'),
  ('Nagarkurnool', 'TG'),
  ('Nalgonda', 'TG'),
  ('Narayanpet', 'TG'),
  ('Nirmal', 'TG'),
  ('Nizamabad', 'TG'),
  ('Peddapalli', 'TG'),
  ('Rajanna Sircilla', 'TG'),
  ('Rangareddy', 'TG'),
  ('Sangareddy', 'TG'),
  ('Siddipet', 'TG'),
  ('Suryapet', 'TG'),
  ('Vikarabad', 'TG'),
  ('Wanaparthy', 'TG'),
  ('Warangal', 'TG'),
  ('Yadadri Bhuvanagiri', 'TG')
)
update public.communities c
   set state = case r.code when 'TG' then 'Telangana' else 'Andhra Pradesh' end,
       district = coalesce(nullif(btrim(c.district), ''), r.name)
  from registry r
 where c.state is null
   and c.deleted_at is null
   and lower(btrim(coalesce(nullif(c.district, ''), c.name))) = lower(r.name);
