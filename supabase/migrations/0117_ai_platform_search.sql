-- ============================================================================
--  0117_ai_platform_search.sql
--  What Unik AI can see of the platform, not just of you.
--
--  Migration 0113 gave the assistant the member's own account. That answers
--  "how is my business doing" and nothing else: asked "who makes packaging in
--  Hyderabad" or "show me open requirements in textiles", it had no rows to
--  answer from and could only speak in generalities — or worse, invent a
--  supplier.
--
--  This returns real, already-public rows for a question: businesses and their
--  owners, catalogue items, open requirements, upcoming events and courses.
--  The gateway folds the result into the snapshot so answers cite real
--  listings, and hands the same rows back to the client, which renders them as
--  cards with a link straight to the page.
--
--  SCOPE, deliberately narrow:
--    · businesses: published, not deleted — the same rows the directory shows
--    · products: active, not deleted
--    · rfqs: open only, and never rejected by moderation
--    · events: upcoming only
--    · courses: published
--  Owner names come from profiles, which are public pages on this platform.
--  Nothing private (phone, email, GST number, member counts) is returned:
--  every field here is already visible to anyone browsing the site.
-- ============================================================================

create index if not exists businesses_name_trgm_idx
  on public.businesses using gin (lower(name) gin_trgm_ops)
  where deleted_at is null;

create index if not exists products_title_trgm_idx
  on public.products using gin (lower(title) gin_trgm_ops)
  where deleted_at is null;

/**
 * Directory lookup for the assistant.
 *
 * `p_query` is the member's question verbatim; the useful words are pulled out
 * of it here rather than asking the model to produce a search string it might
 * hallucinate. Words shorter than four characters and a small stop list are
 * dropped, so "who are the manufacturers in hyderabad" searches for
 * manufacturers and hyderabad.
 */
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
  v_terms text[];
  v_pattern text;
  v_out jsonb;
begin
  select array_agg(w)
    into v_terms
  from (
    select distinct lower(btrim(w)) as w
    from unnest(regexp_split_to_array(coalesce(p_query, ''), '[^A-Za-z0-9]+')) as w
    where length(btrim(w)) > 3
      and lower(btrim(w)) not in (
        'what','which','where','when','show','list','give','tell','from','they','them','their',
        'about','have','with','that','this','than','your','yours','mine','please','need','want',
        'find','some','more','most','best','good','near','around','details','detail','info',
        'information','business','businesses','owner','owners','category','categories','platform'
      )
  ) t;

  -- Nothing searchable in the question: return an empty envelope rather than
  -- the whole directory.
  if v_terms is null or array_length(v_terms, 1) is null then
    return jsonb_build_object('query', p_query, 'terms', '[]'::jsonb);
  end if;

  v_pattern := '(' || array_to_string(v_terms, '|') || ')';

  select jsonb_strip_nulls(jsonb_build_object(
    'query', p_query,
    'terms', to_jsonb(v_terms),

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
      ) x), '[]'::jsonb)
  ))
  into v_out;

  return v_out;
end;
$$;

comment on function public.ai_platform_search(text, integer) is
  'Public directory rows matching a question — businesses/owners, products, open RFQs, upcoming events, courses. Used to ground Unik AI.';

revoke all on function public.ai_platform_search(text, integer) from public, anon;
grant execute on function public.ai_platform_search(text, integer) to authenticated, service_role;
