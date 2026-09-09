-- 0156_ai_search_without_marketplace.sql
--
-- Unik AI's platform search has been returning nothing since the marketplace
-- and reviews removals, and doing it silently.
--
-- 0151 dropped public.products and public.rfqs; 0155 dropped businesses.rating,
-- businesses.review_count and courses.rating. ai_platform_search, last defined
-- in 0118, still selected from all five. Postgres does not track column and
-- table references inside a function body, so nothing failed at migration time
-- -- the function simply started raising "relation does not exist" on every
-- call. The ai-gateway edge function catches that and returns null, so the
-- assistant lost its grounding data without ever reporting an error.
--
-- This is 0118's function with those references removed. Businesses, events,
-- courses and communities are searched exactly as before.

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
               b.verified, b.gst, b.msme, b.exporter,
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
        order by b.verified desc, b.name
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
               c.is_free, c.price, c.mentor_name
        from public.courses c
        where c.deleted_at is null
          and coalesce(c.status, 'published') = 'published'
          and (
            lower(coalesce(c.title, ''))       ~ v_pattern or
            lower(coalesce(c.category, ''))    ~ v_pattern or
            lower(coalesce(c.description, '')) ~ v_pattern
          )
        order by c.title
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
