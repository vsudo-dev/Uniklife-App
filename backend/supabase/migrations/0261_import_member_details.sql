-- 0261_import_member_details.sql
--
-- The richer import template: profile and business-page details beyond the
-- name / phone / business / city / district that p_import_user_row takes.
--
-- A separate set-based UPDATE rather than new parameters on p_import_user_row,
-- for the same reason as import_set_member_levels (0230): that signature is
-- fixed and shared, and one statement per chunk costs the same at 200 rows as
-- at one.
--
-- THE RULE: a blank cell never overwrites anything. Re-importing a corrected
-- sheet that omits a column, or leaves one cell empty, must not wipe what the
-- member has since written on their own profile. Every assignment below is
-- coalesce(<cell>, <existing>).
--
-- Service role only. The admin-import function calls it after the account and
-- profile exist; nobody else has a reason to, and a member calling it could
-- rewrite anyone's profile. `revoke ... from public` alone does NOT stop anon
-- or authenticated on Supabase, so both are revoked by name.

begin;

create or replace function public.import_set_member_details(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;

  with src as (
    select
      (r->>'id')::uuid as id,
      nullif(btrim(r->>'state'), '')               as state,
      nullif(btrim(r->>'country'), '')             as country,
      nullif(btrim(r->>'headline'), '')            as headline,
      nullif(btrim(r->>'about'), '')               as about,
      nullif(btrim(r->>'website'), '')             as website,
      -- comma / semicolon / pipe separated, blanks dropped, de-duplicated
      nullif(array(select distinct btrim(x) from unnest(regexp_split_to_array(coalesce(r->>'languages', ''), '[,;|]')) x where btrim(x) <> ''), '{}') as languages,
      nullif(array(select distinct btrim(x) from unnest(regexp_split_to_array(coalesce(r->>'skills', ''), '[,;|]')) x where btrim(x) <> ''), '{}')    as skills,
      nullif(array(select distinct btrim(x) from unnest(regexp_split_to_array(coalesce(r->>'interests', ''), '[,;|]')) x where btrim(x) <> ''), '{}') as interests
    from jsonb_array_elements(p_rows) r
    where r ? 'id'
  )
  update public.profiles p
     set state      = coalesce(s.state, p.state),
         country    = coalesce(s.country, p.country),
         headline   = coalesce(s.headline, p.headline),
         -- The apps read `about` and fall back to `bio` (and the editor writes
         -- both), so both are filled.
         about      = coalesce(s.about, p.about),
         bio        = coalesce(s.about, p.bio),
         website    = coalesce(s.website, p.website),
         languages  = coalesce(s.languages, p.languages),
         skills     = coalesce(s.skills, p.skills),
         interests  = coalesce(to_jsonb(s.interests), p.interests),
         updated_at = now()
    from src s
   where p.id = s.id
     and (coalesce(s.state, s.country, s.headline, s.about, s.website) is not null
          or s.languages is not null or s.skills is not null or s.interests is not null);
  get diagnostics v_count = row_count;

  -- The member's own business page — the one p_import_user_row created or
  -- matched, found through active_business_id, never by name (see the
  -- idempotency note on the import).
  with src as (
    select
      (r->>'id')::uuid as id,
      nullif(btrim(r->>'business_description'), '') as blurb,
      nullif(btrim(r->>'business_address'), '')     as address,
      nullif(btrim(r->>'business_phone'), '')       as phone,
      nullif(lower(btrim(r->>'business_email')), '') as email,
      nullif(btrim(r->>'business_website'), '')     as website,
      nullif(upper(regexp_replace(coalesce(r->>'gstin', ''), '\s', '', 'g')), '') as gstin,
      case lower(btrim(coalesce(r->>'msme', '')))
        when 'yes' then true when 'y' then true when 'true' then true when '1' then true
        when 'no' then false when 'n' then false when 'false' then false when '0' then false
      end as msme,
      case lower(btrim(coalesce(r->>'exporter', '')))
        when 'yes' then true when 'y' then true when 'true' then true when '1' then true
        when 'no' then false when 'n' then false when 'false' then false when '0' then false
      end as exporter,
      case when btrim(coalesce(r->>'years_in_business', '')) ~ '^\d{1,3}$'
           then btrim(r->>'years_in_business')::integer end as years
    from jsonb_array_elements(p_rows) r
    where r ? 'id'
  )
  update public.businesses b
     set blurb      = coalesce(s.blurb, b.blurb),
         address    = coalesce(s.address, b.address),
         phone      = coalesce(s.phone, b.phone),
         email      = coalesce(s.email, b.email),
         website    = coalesce(s.website, b.website),
         gstin      = coalesce(s.gstin, b.gstin),
         gst        = case when s.gstin is not null then true else b.gst end,
         msme       = coalesce(s.msme, b.msme),
         exporter   = coalesce(s.exporter, b.exporter),
         years      = coalesce(s.years, b.years),
         updated_at = now()
    from src s
    join public.profiles p on p.id = s.id
   where b.id = p.active_business_id
     and b.deleted_at is null
     and (coalesce(s.blurb, s.address, s.phone, s.email, s.website, s.gstin) is not null
          or s.msme is not null or s.exporter is not null or s.years is not null);

  return v_count;
end;
$$;

revoke all on function public.import_set_member_details(jsonb) from public, anon, authenticated;
grant execute on function public.import_set_member_details(jsonb) to service_role;

comment on function public.import_set_member_details(jsonb) is
  'Bulk import: writes the optional profile + business-page details of the richer template. A blank cell never overwrites existing data. Service role only (admin-import). See migration 0261.';

commit;
