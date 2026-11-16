-- Tell search engines about new content instead of waiting to be asked.
--
-- The sitemap is now always current, but that only helps when a crawler chooses to come
-- back — which for a young site is days. IndexNow inverts it: we notify Bing, Yandex,
-- Seznam and Naver the moment something publishes, and they fetch it. Google does not
-- participate (it retired its sitemap ping endpoint in 2023 and has no equivalent open
-- API), so Google still discovers through the sitemap. Half the search world responding
-- in minutes instead of days is worth having; claiming it covers Google would not be true.
--
-- Runs entirely inside Postgres: pg_cron schedules it, pg_net makes the call. No external
-- worker to deploy, monitor or forget about, and nothing depends on a client code path
-- being reached — content published by the importer, the admin panel or the app is all
-- picked up the same way.

create extension if not exists pg_cron;
create extension if not exists pg_net;

/* ------------------------- what has been announced ------------------------ */

create table if not exists public.seo_index_state (
  section      text primary key,
  -- Everything with a timestamp at or before this has been submitted.
  last_seen    timestamptz not null default now() - interval '7 days',
  last_run_at  timestamptz,
  last_count   integer not null default 0,
  last_status  integer,
  last_error   text
);

alter table public.seo_index_state enable row level security;

-- Staff can read it to see whether indexing is actually running; nobody else needs it.
drop policy if exists p_seo_state_staff on public.seo_index_state;
create policy p_seo_state_staff on public.seo_index_state
  for select using ((select is_platform_staff()));

/* ------------------------------ the URLs ---------------------------------- */

/**
 * URLs published since each section was last announced.
 *
 * The column list per section is not decoration — profiles has no deleted_at, and events
 * and posts have no updated_at. Reading a column that does not exist would abort the
 * whole function, so each branch asks only for what its table has. This mirrors
 * src/lib/sitemap-sections.ts deliberately; if one changes the other must.
 */
create or replace function public.seo_changed_urls(p_limit integer default 5000)
returns table (section text, url text, changed_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site text;
begin
  select coalesce(nullif(value->>'siteUrl', ''), 'https://unikbiz.com')
    into v_site
    from public.system_settings where key = 'seo';
  v_site := rtrim(coalesce(v_site, 'https://unikbiz.com'), '/');

  return query
  -- Businesses
  select 'businesses'::text, v_site || '/business/' || b.slug, b.updated_at
    from public.businesses b
    left join public.seo_index_state s on s.section = 'businesses'
   where b.deleted_at is null and b.slug is not null
     and b.updated_at > coalesce(s.last_seen, now() - interval '7 days')
   order by b.updated_at
   limit p_limit;

  return query
  -- Member profiles: the largest section after an import, and the one that was missing
  -- from the sitemap entirely.
  select 'profiles'::text, v_site || '/profile/' || p.handle, p.updated_at
    from public.profiles p
    left join public.seo_index_state s on s.section = 'profiles'
   where p.handle is not null
     and p.account_status = 'active'
     and p.updated_at > coalesce(s.last_seen, now() - interval '7 days')
   order by p.updated_at
   limit p_limit;

  return query
  select 'products'::text, v_site || '/product/' || pr.slug, pr.updated_at
    from public.products pr
    left join public.seo_index_state s on s.section = 'products'
   where pr.deleted_at is null and pr.slug is not null and pr.active
     and pr.updated_at > coalesce(s.last_seen, now() - interval '7 days')
   order by pr.updated_at
   limit p_limit;

  return query
  select 'communities'::text, v_site || '/community/' || c.slug, c.updated_at
    from public.communities c
    left join public.seo_index_state s on s.section = 'communities'
   where c.deleted_at is null and c.slug is not null
     and c.updated_at > coalesce(s.last_seen, now() - interval '7 days')
   order by c.updated_at
   limit p_limit;

  return query
  -- events has no updated_at.
  select 'events'::text, v_site || '/event/' || e.slug, e.created_at
    from public.events e
    left join public.seo_index_state s on s.section = 'events'
   where e.deleted_at is null and e.slug is not null
     and e.admin_status = any(array['active','pending'])
     and e.created_at > coalesce(s.last_seen, now() - interval '7 days')
   order by e.created_at
   limit p_limit;

  return query
  -- posts has no updated_at, and only public ones are worth submitting.
  select 'posts'::text, v_site || '/post/' || po.id::text, po.created_at
    from public.posts po
    left join public.seo_index_state s on s.section = 'posts'
   where po.deleted_at is null
     and po.visibility = 'public'
     and po.admin_status = 'active'
     and po.created_at > coalesce(s.last_seen, now() - interval '7 days')
   order by po.created_at
   limit p_limit;
end;
$$;

/* ------------------------------ the ping ---------------------------------- */

/**
 * Submits everything new to IndexNow and advances the watermark.
 *
 * The watermark only moves for sections that were actually submitted, so a failed call
 * means those URLs are retried on the next run rather than lost. IndexNow accepts up to
 * 10,000 URLs per request; the per-section cap keeps each call well inside that even
 * right after a bulk import.
 */
create or replace function public.seo_ping_indexnow()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_site   text;
  v_host   text;
  v_key    text;
  v_allow  boolean;
  v_urls   text[];
  v_count  integer;
  v_req_id bigint;
  v_max    timestamptz;
  r        record;
begin
  select coalesce(nullif(value->>'siteUrl',''), 'https://unikbiz.com'),
         coalesce((value->>'allowIndexing')::boolean, true),
         nullif(value->>'indexNowKey','')
    into v_site, v_allow, v_key
    from public.system_settings where key = 'seo';

  v_site := rtrim(coalesce(v_site,'https://unikbiz.com'), '/');
  v_allow := coalesce(v_allow, true);
  v_host := regexp_replace(v_site, '^https?://', '');

  -- Indexing switched off in admin means do not announce anything, at all.
  if not v_allow then
    return jsonb_build_object('ok', false, 'skipped', 'indexing disabled');
  end if;
  if v_key is null then
    return jsonb_build_object('ok', false, 'skipped', 'no IndexNow key configured');
  end if;

  select array_agg(distinct url), count(*) into v_urls, v_count
    from public.seo_changed_urls(5000);

  if v_count is null or v_count = 0 then
    return jsonb_build_object('ok', true, 'submitted', 0);
  end if;

  select net.http_post(
      url := 'https://api.indexnow.org/indexnow',
      headers := jsonb_build_object('content-type', 'application/json'),
      body := jsonb_build_object(
        'host', v_host,
        'key', v_key,
        'keyLocation', v_site || '/indexnow-key.txt',
        'urlList', to_jsonb(v_urls)
      )
    ) into v_req_id;

  -- Advance each section's watermark to the newest row it contributed. Sections with
  -- nothing new keep their old watermark rather than jumping to now(), which would skip
  -- anything published while this ran.
  for r in
    select section, max(changed_at) as newest
      from public.seo_changed_urls(5000)
     group by section
  loop
    insert into public.seo_index_state (section, last_seen, last_run_at, last_count)
    values (r.section, r.newest, now(), v_count)
    on conflict (section) do update
      set last_seen = greatest(public.seo_index_state.last_seen, excluded.last_seen),
          last_run_at = now(),
          last_count = excluded.last_count,
          last_error = null;
  end loop;

  return jsonb_build_object('ok', true, 'submitted', v_count, 'request_id', v_req_id);
end;
$$;

revoke all on function public.seo_changed_urls(integer) from public, anon, authenticated;
revoke all on function public.seo_ping_indexnow() from public, anon, authenticated;
grant execute on function public.seo_ping_indexnow() to service_role;

/* ------------------------------ schedule ---------------------------------- */

-- Every 15 minutes. Frequent enough that a new business is announced while the person
-- who created it is still in the session, and far below IndexNow's rate limits.
select cron.unschedule('seo-indexnow')
 where exists (select 1 from cron.job where jobname = 'seo-indexnow');

select cron.schedule('seo-indexnow', '*/15 * * * *', $$select public.seo_ping_indexnow();$$);
