-- ============================================================================
--  0158_functions_without_marketplace.sql
--
--  The rest of the fallout from 0151 and 0155, found by reading every function
--  body in this tree rather than waiting for the next silent failure.
--
--  0156 and 0157 fixed the two Unik AI functions because that is where the
--  problem was noticed. They were not the only ones. Postgres records no
--  dependency between a function and the tables it names inside its body, so
--  `drop table ... cascade` took the tables, the triggers on them and the
--  policies over them, and left every function that merely READ them intact
--  and permanently broken. Each of the five below still has live callers.
--
--  WHAT WAS ACTUALLY BROKEN, AND FOR WHOM
--
--    entitlement_live_count   Worst of the five, and the least obvious.
--                             resolve_user_access calls it once per feature key
--                             in the member's plan, and `business.catalogue` is
--                             still a plan entitlement, so the products read
--                             aborted the whole call — for every signed-in
--                             member, on every plan resolve, on both clients.
--                             Not a dashboard: the thing that answers "what is
--                             this member allowed to do".
--
--    admin_overview_kpis      The admin Platform overview. Four of its ~55
--                             metrics counted products, RFQs and quotes, and one
--                             failing subquery fails the whole jsonb.
--
--    admin_analytics_kpis     The admin Analytics page, same shape, one metric.
--
--    moderation_analytics     The admin moderation dashboard. Its content CTE
--                             union-alled posts with rfqs and products, and its
--                             media CTE counted product_media.
--
--    seo_changed_urls         Feeds seo_ping_indexnow, so nothing has been
--                             submitted to IndexNow since 0151 — including
--                             businesses, profiles and posts, which are fine.
--                             One dead section stopped the whole sitemap ping.
--
--  Each function is reproduced from its newest definition with only the dropped
--  references removed. Nothing else in any of them changes.
--
--  Removed keys are removed, not zeroed. `products_total: 0` on an admin
--  dashboard is a lie that reads as a real measurement; an absent key makes the
--  reading code render an em-dash, which is the truth. The clients that still
--  name these keys are listed in CHANGELOG.md.
-- ============================================================================


/* ---- 1. entitlement_live_count -------------------------------------------
   `count` features are counted from the owning table rather than from
   subscription_usage, so that deleting an item frees the slot again. The owning
   table for business.catalogue was products; since 0153 it is catalogue_items,
   which is the shopfront that replaced it. Counting the new table keeps the
   entitlement meaning what it always meant — how many things this member has
   listed — rather than dropping the feature and silently uncapping it.
--------------------------------------------------------------------------- */

create or replace function public.entitlement_live_count(p_user_id uuid, p_feature text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_n bigint;
begin
  if p_user_id is null then return 0; end if;

  case p_feature
    when 'business.catalogue' then
      select count(*) into v_n
        from public.catalogue_items ci
        join public.businesses b on b.id = ci.business_id
       where b.owner_id = p_user_id;
    when 'business.profiles' then
      select count(*) into v_n
        from public.businesses where owner_id = p_user_id;
    when 'communities.create' then
      select count(*) into v_n
        from public.communities where owner_id = p_user_id and deleted_at is null;
    else
      return null;   -- not a live-counted feature
  end case;

  return coalesce(v_n, 0);
end;
$$;


/* ---- 2. admin_overview_kpis ----------------------------------------------
   products_total, rfqs_open, rfqs_period and quotes_period are gone. The
   commerce group keeps revenue, payments and businesses, which are all still
   real numbers about a platform that still sells something.
--------------------------------------------------------------------------- */

create or replace function public.admin_overview_kpis(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_now  timestamptz := now();
  v_from timestamptz;
  v_prev timestamptz;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_overview_kpis: platform staff only' using errcode = '42501';
  end if;

  v_from := v_now - make_interval(days => v_days);
  v_prev := v_from - make_interval(days => v_days);

  /* Built in groups and concatenated, not as one call: jsonb_build_object takes
     key and value as separate arguments, so 55 metrics is 110 arguments and
     Postgres caps a function call at 100 (SQLSTATE 54023). The keys stay flat for
     the client either way. */
  return jsonb_build_object(
    'range_days', v_days,
    'generated_at', v_now,

    /* ----- audience ----- */
    'dau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '1 day'),
    'wau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '7 days'),
    'mau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '30 days'),
    'active_period', (select count(distinct user_id) from public.admin_activity_events
                       where created_at > v_from),
    'active_prev',   (select count(distinct user_id) from public.admin_activity_events
                       where created_at > v_prev and created_at <= v_from),

    'users_total',  (select count(*) from public.profiles),
    'users_new',    (select count(*) from public.profiles where created_at > v_from),
    'users_new_prev', (select count(*) from public.profiles
                        where created_at > v_prev and created_at <= v_from),
    'users_verified', (select count(*) from public.profiles where verified),
    'users_onboarded', (select count(*) from public.profiles where onboarding_completed_at is not null),

    /* Retention: of the users who joined in the PREVIOUS window, how many did
       anything at all in this one. Null (not zero) when that cohort is empty —
       0% retention of nobody is a fabricated number. */
    'retention_pct', (
      with cohort as (
        select id from public.profiles where created_at > v_prev and created_at <= v_from
      ), retained as (
        select distinct a.user_id from public.admin_activity_events a
          join cohort c on c.id = a.user_id
         where a.created_at > v_from
      )
      select case when (select count(*) from cohort) = 0 then null
                  else round(100.0 * (select count(*) from retained)
                                   / (select count(*) from cohort), 1) end
    )
  ) || jsonb_build_object(

    /* ----- content & engagement ----- */
    'posts_total',  (select count(*) from public.posts where deleted_at is null),
    'posts_period', (select count(*) from public.posts where deleted_at is null and created_at > v_from),
    'posts_prev',   (select count(*) from public.posts where deleted_at is null
                      and created_at > v_prev and created_at <= v_from),
    'reactions_period', (select count(*) from public.reactions where created_at > v_from),
    'comments_period',  (select count(*) from public.comments  where created_at > v_from),
    'views_period',     (select count(*) from public.content_views where created_at > v_from),
    'views_prev',       (select count(*) from public.content_views
                          where created_at > v_prev and created_at <= v_from),
    'shares_period', (select coalesce(sum(share_count), 0) from public.posts
                       where deleted_at is null and created_at > v_from),

    /* Interactions per view. Null when nothing was viewed — a rate with an empty
       denominator is not 0%. */
    'engagement_pct', (
      select case when v.c = 0 then null else round(100.0 * i.c / v.c, 1) end
      from (select count(*) c from public.content_views where created_at > v_from) v,
           (select (select count(*) from public.reactions where created_at > v_from)
                 + (select count(*) from public.comments  where created_at > v_from) c) i
    ),

    /* ----- social graph ----- */
    'follows_period',  (select count(*) from public.follows where created_at > v_from),
    'biz_followers',   (select count(*) from public.business_followers),
    'conversations',   (select count(*) from public.conversations),
    'messages_period', (select count(*) from public.messages
                         where deleted_at is null and created_at > v_from)
  ) || jsonb_build_object(

    /* ----- trust & safety ----- */
    'reports_open',    (select count(*) from public.reports where status = 'open'),
    'reports_period',  (select count(*) from public.reports where created_at > v_from),
    'reports_oldest_hours', (
      select round(extract(epoch from (v_now - min(created_at))) / 3600.0, 1)
        from public.reports where status = 'open'
    ),
    'posts_flagged', (select count(*) from public.posts
                       where deleted_at is null and admin_status is not null
                         and admin_status not in ('active')),

    /* ----- commerce ----- */
    'revenue_period', (select coalesce(sum(amount_inr), 0) from public.payments
                        where status = 'success' and created_at > v_from),
    'revenue_prev',   (select coalesce(sum(amount_inr), 0) from public.payments
                        where status = 'success' and created_at > v_prev and created_at <= v_from),
    'revenue_total',  (select coalesce(sum(amount_inr), 0) from public.payments where status = 'success'),
    'payments_pending', (select count(*) from public.payments where status = 'pending'),
    'payments_pending_value', (select coalesce(sum(amount_inr), 0) from public.payments where status = 'pending'),
    'plans_active', (select count(*) from public.businesses
                      where deleted_at is null and plan_valid_until > v_now),

    'biz_total',    (select count(*) from public.businesses where deleted_at is null),
    'biz_verified', (select count(*) from public.businesses where deleted_at is null and verified),
    'biz_new',      (select count(*) from public.businesses where deleted_at is null and created_at > v_from)
  ) || jsonb_build_object(

    /* ----- AI cost & reliability ----- */
    'ai_requests', (select count(*) from public.ai_usage_events where created_at > v_from),
    'ai_cost_usd', (select coalesce(sum(cost_usd), 0) from public.ai_usage_events where created_at > v_from),
    'ai_tokens',   (select coalesce(sum(total_tokens), 0) from public.ai_usage_events where created_at > v_from),
    'ai_error_pct', (
      select case when count(*) = 0 then null
                  else round(100.0 * count(*) filter (where status <> 'ok') / count(*), 1) end
        from public.ai_usage_events where created_at > v_from
    ),
    'ai_p95_ms', (
      select round(percentile_cont(0.95) within group (order by latency_ms))
        from public.ai_usage_events where created_at > v_from and latency_ms is not null
    ),

    /* ----- API gateway ----- */
    'api_requests', (select count(*) from public.api_request_logs where created_at > v_from),
    'api_error_pct', (
      select case when count(*) = 0 then null
                  else round(100.0 * count(*) filter (where status >= 400) / count(*), 1) end
        from public.api_request_logs where created_at > v_from
    ),
    'api_p95_ms', (
      select round(percentile_cont(0.95) within group (order by latency_ms))
        from public.api_request_logs where created_at > v_from and latency_ms is not null
    ),

    /* ----- other surfaces ----- */
    'communities',  (select count(*) from public.communities where deleted_at is null),
    'events',       (select count(*) from public.events where deleted_at is null),
    'courses',      (select count(*) from public.courses where deleted_at is null),
    'enrollments',  (select count(*) from public.enrollments),
    'devices',      (select count(*) from public.user_devices),
    'notifications_period', (select count(*) from public.notifications where created_at > v_from)
  );
end;
$$;

revoke all on function public.admin_overview_kpis(int) from public, anon;
grant execute on function public.admin_overview_kpis(int) to authenticated;



/* ---- 3. admin_analytics_kpis ---------------------------------------------
   Drops the `rfqs` count from the "other surfaces" group. Lessons, enrollments,
   community joins and messages are what those surfaces now are.
--------------------------------------------------------------------------- */

create or replace function public.admin_analytics_kpis(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_now  timestamptz := now();
  v_from timestamptz;
  v_prev timestamptz;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_analytics_kpis: platform staff only' using errcode = '42501';
  end if;

  v_from := v_now - make_interval(days => v_days);
  v_prev := v_from - make_interval(days => v_days);

  return jsonb_build_object(
    'range_days', v_days,
    'generated_at', v_now,

    /* Reach = distinct people who saw something; impressions = total views.
       Kept separate because one post shown five times to one person is five
       impressions and a reach of one, and conflating them overstates audience. */
    'reach',        (select count(distinct viewer_id) from public.content_views
                      where viewer_id is not null and created_at > v_from),
    'reach_prev',   (select count(distinct viewer_id) from public.content_views
                      where viewer_id is not null and created_at > v_prev and created_at <= v_from),
    'impressions',      (select count(*) from public.content_views where created_at > v_from),
    'impressions_prev', (select count(*) from public.content_views
                          where created_at > v_prev and created_at <= v_from),

    'engagements', (
      (select count(*) from public.reactions where created_at > v_from)
    + (select count(*) from public.comments  where created_at > v_from)
    ),
    'engagements_prev', (
      (select count(*) from public.reactions where created_at > v_prev and created_at <= v_from)
    + (select count(*) from public.comments  where created_at > v_prev and created_at <= v_from)
    ),

    /* Engagement per impression. Null, not zero, when nothing was seen. */
    'engagement_pct', (
      select case when v.c = 0 then null else round(100.0 * i.c / v.c, 1) end
        from (select count(*) c from public.content_views where created_at > v_from) v,
             (select (select count(*) from public.reactions where created_at > v_from)
                   + (select count(*) from public.comments  where created_at > v_from) c) i
    ),

    /* Views per unique viewer — how deep the average session goes. */
    'views_per_viewer', (
      select case when count(distinct viewer_id) = 0 then null
                  else round(count(*)::numeric / count(distinct viewer_id), 1) end
        from public.content_views where viewer_id is not null and created_at > v_from
    ),

    'follows',      (select count(*) from public.follows where created_at > v_from),
    'follows_prev', (select count(*) from public.follows
                      where created_at > v_prev and created_at <= v_from),
    'biz_follows',  (select count(*) from public.business_followers where created_at > v_from),

    'signups',      (select count(*) from public.profiles where created_at > v_from),
    'signups_prev', (select count(*) from public.profiles
                      where created_at > v_prev and created_at <= v_from),

    /* Creators = people who published, not people who exist. The share of the
       audience that creates is the health metric for a social network. */
    'creators',     (select count(distinct author_id) from public.posts
                      where deleted_at is null and created_at > v_from),
    'creator_pct', (
      select case when (select count(*) from public.profiles) = 0 then null
             else round(100.0 * (select count(distinct author_id) from public.posts
                                  where deleted_at is null and created_at > v_from)
                              / (select count(*) from public.profiles), 1) end
    ),

    'posts',        (select count(*) from public.posts where deleted_at is null and created_at > v_from),
    'posts_prev',   (select count(*) from public.posts where deleted_at is null
                      and created_at > v_prev and created_at <= v_from),

    /* Average interactions per post published in the window. */
    'per_post', (
      select case when count(*) = 0 then null
                  else round(avg(coalesce(like_count,0) + coalesce(comment_count,0)
                                 + coalesce(share_count,0)), 1) end
        from public.posts where deleted_at is null and created_at > v_from
    ),

    'dau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '1 day'),
    'wau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '7 days'),
    'mau', (select count(distinct user_id) from public.admin_activity_events
             where created_at > v_now - interval '30 days'),

    /* Other surfaces — a business network is not only a feed. */
    'lesson_views',      (select count(*) from public.lesson_views where created_at > v_from),
    'enrollments',       (select count(*) from public.enrollments where enrolled_at > v_from),
    'community_joins',   (select count(*) from public.community_members where joined_at > v_from),
    'messages',          (select count(*) from public.messages
                           where deleted_at is null and created_at > v_from)
  );
end;
$$;

revoke all on function public.admin_analytics_kpis(int) from public, anon;
grant execute on function public.admin_analytics_kpis(int) to authenticated;



/* ---- 4. moderation_analytics ---------------------------------------------
   The content CTE was a three-way union of posts, rfqs and products. Posts are
   now the only member content there is to moderate, so it is a plain select and
   `byType` returns the one kind. The media counts lose product_media, and the
   `productsWithMedia` key goes with them.
--------------------------------------------------------------------------- */

create or replace function public.moderation_analytics()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_platform_staff() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  with content as (
    select 'post'::text as kind, p.author_id as author_id, p.admin_status, p.deleted_at,
           p.id as cid
      from posts p
  ),
  by_type as (
    select kind,
      count(*) as total,
      count(*) filter (where deleted_at is null and admin_status = 'active') as active,
      count(*) filter (where deleted_at is null and admin_status = 'hidden') as hidden,
      count(*) filter (where deleted_at is not null) as removed
    from content
    group by kind
  ),
  authors as (
    select c.author_id,
      count(*) as total,
      count(*) filter (where c.admin_status = 'hidden' and c.deleted_at is null) as hidden,
      count(*) filter (where c.deleted_at is not null) as removed
    from content c
    where c.author_id is not null
    group by c.author_id
    order by count(*) desc
    limit 10
  ),
  reported as (
    select count(distinct subject_id) as n
      from reports where status = 'open'
  ),
  media as (
    select
      (select count(distinct post_id) from post_media) as posts_with_media,
      (select count(*) from post_media where kind = 'image') as images,
      (select count(*) from post_media where kind = 'video') as videos
  ),
  actions as (
    select
      count(*) filter (where action = 'moderation.hide') as hide,
      count(*) filter (where action = 'moderation.unhide') as unhide,
      count(*) filter (where action = 'moderation.remove') as remove,
      count(*) filter (where action = 'moderation.restore') as restore
    from audit_logs
    where action like 'moderation.%'
  ),
  timeline as (
    select d::date as day,
      (select count(*) from audit_logs a
         where a.action like 'moderation.%' and a.created_at::date = d::date) as cnt
    from generate_series((current_date - 13), current_date, interval '1 day') as d
    order by d
  )
  select jsonb_build_object(
    'byType', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', kind, 'total', total, 'active', active, 'hidden', hidden, 'removed', removed
      ) order by kind) from by_type), '[]'::jsonb),
    'totals', jsonb_build_object(
        'total',    (select coalesce(sum(total),0)  from by_type),
        'active',   (select coalesce(sum(active),0) from by_type),
        'hidden',   (select coalesce(sum(hidden),0) from by_type),
        'removed',  (select coalesce(sum(removed),0) from by_type),
        'reported', (select n from reported)
      ),
    'media', (select jsonb_build_object(
        'postsWithMedia', posts_with_media,
        'images', images, 'videos', videos) from media),
    'topAuthors', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.author_id,
        'name', coalesce(pr.name, 'Member'),
        'total', a.total, 'hidden', a.hidden, 'removed', a.removed
      ) order by a.total desc) from authors a
      left join profiles pr on pr.id = a.author_id), '[]'::jsonb),
    'actionTotals', (select jsonb_build_object(
        'hide', hide, 'unhide', unhide, 'remove', remove, 'restore', restore) from actions),
    'actionsDaily', coalesce((select jsonb_agg(cnt order by day) from timeline), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

grant execute on function public.moderation_analytics() to authenticated;


/* ---- 5. seo_changed_urls -------------------------------------------------
   The /product/<slug> section is removed. Those URLs 404 now, so submitting
   them to IndexNow would have been asking search engines to index dead pages
   even if the function had still worked.
--------------------------------------------------------------------------- */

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

revoke all on function public.seo_changed_urls(integer) from public, anon, authenticated;

-- The watermark row for a section nobody emits any more. Left in place it is a
-- permanent "products last submitted at ..." that can never move again.
delete from public.seo_index_state where section = 'products';
