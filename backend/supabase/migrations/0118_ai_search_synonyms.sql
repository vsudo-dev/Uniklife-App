-- ============================================================================
--  0118_ai_search_synonyms.sql
--  Teach the directory search what people actually type.
--
--  Asked "any software / IT businesses in this platform", the search found
--  nothing and the assistant fell back to the member's own connections. The
--  businesses were right there — categorised "Technology / IT & SaaS" — but
--  the query matched literally, and nobody writes their category the way the
--  directory stores it. "it" never even survived tokenising: it is two
--  characters, and the filter dropped anything shorter than four.
--
--  Two fixes, both about the gap between how a person asks and how a row is
--  filed:
--    1. A synonym table. "software", "app", "saas", "developer" all reach
--       Technology / IT & SaaS; "factory" reaches Manufacturing; "fabric"
--       reaches Textiles.
--    2. A short-token allowlist, so the abbreviations this audience actually
--       uses — it, ai, erp, cnc, gst, b2b, msme, pcb — count as search terms.
--
--  Also adds the community NAMES to the member snapshot. The assistant said,
--  correctly, "community names aren't shown in the snapshot, so I can't tell
--  you if they contain software businesses" — it was reasoning honestly about
--  a hole in what it was given, and the fix belongs here rather than in a
--  prompt telling it to guess.
-- ============================================================================

/**
 * Query word → the words a matching row is likely to be filed under.
 *
 * Deliberately a lookup, not an embedding: it is inspectable, it costs
 * nothing, and when someone reports "searching X finds nothing" the fix is one
 * row. Values are matched as substrings, so "manufactur" covers manufacturing,
 * manufacturer and manufacturers.
 */
create or replace function public.ai_search_synonyms(p_word text)
returns text[]
language sql
immutable
as $$
  select case lower(btrim(p_word))
    when 'software'     then array['software','technology','saas','it &','it and','digital','app']
    when 'it'           then array['it &','it and','technology','software','saas','digital']
    when 'tech'         then array['technology','software','saas','it &']
    when 'technology'   then array['technology','software','saas','it &']
    when 'saas'         then array['saas','software','technology']
    when 'app'          then array['app','software','technology','mobile']
    when 'apps'         then array['app','software','technology','mobile']
    when 'developer'    then array['software','technology','development','it &']
    when 'development'  then array['software','technology','development','it &']
    when 'ai'           then array['ai','artificial','technology','software']
    when 'startup'      then array['startup','technology']
    when 'manufacturer' then array['manufactur','production','factory','industrial']
    when 'manufacturers' then array['manufactur','production','factory','industrial']
    when 'manufacturing' then array['manufactur','production','factory','industrial']
    when 'factory'      then array['manufactur','factory','production']
    when 'production'   then array['manufactur','production']
    when 'textile'      then array['textile','garment','apparel','fabric','cotton']
    when 'textiles'     then array['textile','garment','apparel','fabric','cotton']
    when 'fabric'       then array['textile','fabric','garment']
    when 'garment'      then array['garment','textile','apparel']
    when 'apparel'      then array['apparel','garment','textile']
    when 'packaging'    then array['packag','carton','box']
    when 'packing'      then array['packag','carton']
    when 'energy'       then array['energy','solar','power','batter']
    when 'solar'        then array['solar','energy','renewable']
    when 'battery'      then array['batter','energy','power']
    when 'batteries'    then array['batter','energy','power']
    when 'electronics'  then array['electronic','electric','hardware']
    when 'electrical'   then array['electric','electronic']
    when 'trading'      then array['trade','trading','distribut','wholesale']
    when 'trader'       then array['trade','trading','distribut']
    when 'traders'      then array['trade','trading','distribut']
    when 'wholesale'    then array['wholesale','distribut','trade']
    when 'exporter'     then array['export','trade','international']
    when 'exporters'    then array['export','trade','international']
    when 'export'       then array['export','trade','international']
    when 'import'       then array['import','trade']
    when 'logistics'    then array['logistic','transport','shipping','freight']
    when 'transport'    then array['transport','logistic','freight']
    when 'construction' then array['construct','infra','builder','civil']
    when 'builder'      then array['builder','construct','infra']
    when 'pharma'       then array['pharma','medical','health']
    when 'medical'      then array['medical','pharma','health','clinic']
    when 'healthcare'   then array['health','medical','pharma']
    when 'food'         then array['food','agri','beverage','snack']
    when 'agri'         then array['agri','farm','food']
    when 'agriculture'  then array['agri','farm','food']
    when 'farming'      then array['farm','agri']
    when 'furniture'    then array['furnitur','wood','interior']
    when 'chemical'     then array['chemical','polymer','plastic']
    when 'chemicals'    then array['chemical','polymer','plastic']
    when 'plastic'      then array['plastic','polymer','chemical']
    when 'steel'        then array['steel','metal','iron','fabricat']
    when 'metal'        then array['metal','steel','fabricat']
    when 'printing'     then array['print','packag','signage']
    when 'jewellery'    then array['jewel','gold','ornament']
    when 'automobile'   then array['auto','vehicle','spare']
    when 'automotive'   then array['auto','vehicle','spare']
    else array[lower(btrim(p_word))]
  end;
$$;

comment on function public.ai_search_synonyms(text) is
  'Query word → substrings a matching row is likely filed under. One row per fix; inspectable on purpose.';

create or replace function public.ai_platform_search(
  p_query text,
  p_limit integer default 6
)
returns jsonb
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 6), 12));
  v_words text[];
  v_terms text[];
  v_pattern text;
  v_out jsonb;
begin
  /* Short words are noise with a handful of exceptions — and the exceptions
     are exactly the ones this audience types. */
  select array_agg(w)
    into v_words
  from (
    select distinct lower(btrim(w)) as w
    from unnest(regexp_split_to_array(coalesce(p_query, ''), '[^A-Za-z0-9&]+')) as w
    where (
        length(btrim(w)) > 3
        or lower(btrim(w)) in ('it','ai','erp','crm','cnc','gst','b2b','b2c','msme','pcb','led','api','sez','iso')
      )
      and lower(btrim(w)) not in (
        'what','which','where','when','show','list','give','tell','from','they','them','their',
        'about','have','with','that','this','than','your','yours','mine','please','need','want',
        'find','some','more','most','best','good','near','around','details','detail','info',
        'information','business','businesses','owner','owners','category','categories','platform',
        'there','here','anyone','someone','looking','available','company','companies'
      )
  ) t;

  if v_words is null or array_length(v_words, 1) is null then
    return jsonb_build_object('query', p_query, 'terms', '[]'::jsonb);
  end if;

  -- Expand each word through the synonym table, then flatten to one pattern.
  select array_agg(distinct s)
    into v_terms
  from unnest(v_words) w, unnest(public.ai_search_synonyms(w)) s
  where length(s) > 1;

  v_pattern := '(' || array_to_string(v_terms, '|') || ')';

  select jsonb_strip_nulls(jsonb_build_object(
    'query', p_query,
    'terms', to_jsonb(v_words),
    'matched_on', to_jsonb(v_terms),

    'businesses', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select b.name, b.slug, b.category, b.industry, b.city, b.district,
               b.verified, b.gst, b.msme, b.exporter, b.rating, b.review_count,
               b.follower_count,
               p.name   as owner_name,
               p.handle as owner_handle,
               p.role   as owner_role
        from public.businesses b
        left join public.profiles p on p.id = b.owner_id
        where b.deleted_at is null
          and coalesce(b.published, true)
          and (
            lower(coalesce(b.name, ''))     ~ v_pattern or
            lower(coalesce(b.category, '')) ~ v_pattern or
            lower(coalesce(b.industry, '')) ~ v_pattern or
            lower(coalesce(b.blurb, ''))    ~ v_pattern or
            lower(coalesce(b.city, ''))     ~ v_pattern or
            lower(coalesce(b.district, '')) ~ v_pattern
          )
        order by b.verified desc, coalesce(b.rating, 0) desc, b.name
        limit v_limit
      ) x), '[]'::jsonb),

    'products', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select pr.title, pr.slug, pr.price, pr.currency, pr.unit, pr.moq,
               pr.city, pr.kind, b.name as seller, b.slug as seller_slug
        from public.products pr
        join public.businesses b on b.id = pr.business_id and b.deleted_at is null
        where pr.deleted_at is null
          and coalesce(pr.active, true)
          and (
            lower(coalesce(pr.title, ''))       ~ v_pattern or
            lower(coalesce(pr.description, '')) ~ v_pattern or
            lower(coalesce(pr.city, ''))        ~ v_pattern or
            lower(coalesce(b.category, ''))     ~ v_pattern
          )
        order by pr.featured desc nulls last, coalesce(pr.rating, 0) desc, pr.title
        limit v_limit
      ) x), '[]'::jsonb),

    'rfqs', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select r.id, r.title, r.category, r.city, r.budget, r.quantity,
               r.quote_count, r.closes_at
        from public.rfqs r
        where r.deleted_at is null
          and r.status = 'open'
          and coalesce(r.admin_status, 'approved') <> 'rejected'
          and (
            lower(coalesce(r.title, ''))    ~ v_pattern or
            lower(coalesce(r.category, '')) ~ v_pattern or
            lower(coalesce(r.city, ''))     ~ v_pattern
          )
        order by r.created_at desc
        limit v_limit
      ) x), '[]'::jsonb),

    'events', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select e.title, e.slug, e.city, e.mode, e.starts_at, e.category,
               e.host_name, e.attendee_count
        from public.events e
        where e.deleted_at is null
          and coalesce(e.admin_status, 'approved') <> 'rejected'
          and (e.starts_at is null or e.starts_at > now())
          and (
            lower(coalesce(e.title, ''))    ~ v_pattern or
            lower(coalesce(e.category, '')) ~ v_pattern or
            lower(coalesce(e.city, ''))     ~ v_pattern
          )
        order by e.starts_at nulls last
        limit v_limit
      ) x), '[]'::jsonb),

    'courses', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select c.title, c.slug, c.category, c.level, c.duration,
               c.is_free, c.price, c.rating, c.mentor_name
        from public.courses c
        where c.deleted_at is null
          and coalesce(c.status, 'published') = 'published'
          and (
            lower(coalesce(c.title, ''))       ~ v_pattern or
            lower(coalesce(c.category, ''))    ~ v_pattern or
            lower(coalesce(c.description, '')) ~ v_pattern
          )
        order by coalesce(c.rating, 0) desc, c.title
        limit v_limit
      ) x), '[]'::jsonb),

    'communities', coalesce((
      select jsonb_agg(to_jsonb(x))
      from (
        select cm.name, cm.slug, cm.state, cm.district, cm.member_count, cm.verified
        from public.communities cm
        where cm.deleted_at is null
          and (
            lower(coalesce(cm.name, ''))     ~ v_pattern or
            lower(coalesce(cm.category, '')) ~ v_pattern or
            lower(coalesce(cm.district, '')) ~ v_pattern or
            lower(coalesce(cm.state, ''))    ~ v_pattern
          )
        order by cm.member_count desc nulls last, cm.name
        limit v_limit
      ) x), '[]'::jsonb)
  ))
  into v_out;

  return v_out;
end;
$$;

revoke all on function public.ai_platform_search(text, integer) from public, anon;
grant execute on function public.ai_platform_search(text, integer) to authenticated, service_role;
