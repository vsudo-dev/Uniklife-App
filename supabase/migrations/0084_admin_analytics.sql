/* ============================================================================
   Admin Analytics — real growth, retention, reach and content metrics.

   Replaces a page that was entirely fabricated: a hardcoded activation funnel
   reading 100k / 46k / 34k / 21k / 9.1k on a platform with 14 users, three KPIs
   whose value was an em-dash decorated with invented deltas ("+1.4%", "+3%"), and
   a signups chart bound to `const GROWTH = [0,0,0,0,0,0,0,0,0,0,0,0]`.

   Same architecture as 0083 and for the same reason: the console runs on the
   browser publishable key, and content_views / reactions / profiles are RLS-scoped,
   so a platform-wide aggregate from the client silently narrows to the caller's own
   rows. These are SECURITY DEFINER behind is_platform_staff(), read-only (stable),
   and split by concern so one failing panel cannot blank the page.

   Timezone: every hour/day bucket is computed in Asia/Kolkata, not UTC. This is an
   India-focused platform, so "best time to post" in UTC would be off by 5h30m and
   would point at the wrong half of the working day.
   ============================================================================ */

/* ============================ 1. Headline KPIs ============================= */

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
                           where deleted_at is null and created_at > v_from),
    'rfqs',              (select count(*) from public.rfqs
                           where deleted_at is null and created_at > v_from)
  );
end;
$$;

revoke all on function public.admin_analytics_kpis(int) from public, anon;
grant execute on function public.admin_analytics_kpis(int) to authenticated;

/* ============================== 2. Series ================================== */

/* Daily reach / impressions / engagements / follows / signups, plus a running
   cumulative user total so the growth curve reads as growth rather than as noise
   around a flat line. */
create or replace function public.admin_analytics_series(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_from date;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_analytics_series: platform staff only' using errcode = '42501';
  end if;

  v_from := (now() - make_interval(days => v_days - 1))::date;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'day', d::date,
             'reach',       coalesce(rc.n, 0),
             'impressions', coalesce(im.n, 0),
             'engagements', coalesce(en.n, 0),
             'follows',     coalesce(fo.n, 0),
             'signups',     coalesce(su.n, 0),
             -- Running total of every profile created on or before this day, not
             -- just those inside the window.
             'total_users', (select count(*) from public.profiles pr
                              where pr.created_at::date <= d::date)
           ) order by d)
      from generate_series(v_from, now()::date, interval '1 day') d
      left join (
        select created_at::date dd, count(distinct viewer_id) n from public.content_views
         where viewer_id is not null and created_at::date >= v_from group by 1
      ) rc on rc.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.content_views
         where created_at::date >= v_from group by 1
      ) im on im.dd = d::date
      left join (
        select dd, sum(n) n from (
          select created_at::date dd, count(*) n from public.reactions
           where created_at::date >= v_from group by 1
          union all
          select created_at::date dd, count(*) n from public.comments
           where created_at::date >= v_from group by 1
        ) u group by 1
      ) en on en.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.follows
         where created_at::date >= v_from group by 1
      ) fo on fo.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.profiles
         where created_at::date >= v_from group by 1
      ) su on su.dd = d::date
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_analytics_series(int) from public, anon;
grant execute on function public.admin_analytics_series(int) to authenticated;

/* ============================ 3. Cohort retention ========================== */

/**
 * Weekly signup cohorts against weeks-since-signup.
 *
 * The metric every social analytics product leads with, and the one the old page
 * faked as a single "D30 retention: — (+3%)" tile. A cohort grid shows whether
 * retention is improving for newer cohorts, which a single number cannot.
 *
 * Week 0 is the signup week itself, so it is usually near 100% and is kept because
 * a cohort that is NOT ~100% in week 0 means people signed up and never acted.
 */
create or replace function public.admin_analytics_cohorts(p_weeks int default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_weeks int := greatest(2, least(coalesce(p_weeks, 8), 26));
  v_from  timestamptz;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_analytics_cohorts: platform staff only' using errcode = '42501';
  end if;

  -- Truncate to Monday so cohorts line up on week boundaries.
  v_from := date_trunc('week', now()) - make_interval(weeks => v_weeks - 1);

  return coalesce((
    with cohort as (
      select date_trunc('week', created_at)::date as wk, id
        from public.profiles
       where created_at >= v_from
    ),
    sizes as (
      select wk, count(*) as n from cohort group by 1
    ),
    acts as (
      select c.wk,
             -- Whole weeks between the cohort's Monday and the action.
             floor(extract(epoch from (a.created_at - c.wk::timestamptz)) / 604800)::int as off_wk,
             a.user_id
        from cohort c
        join public.admin_activity_events a on a.user_id = c.id
       where a.created_at >= c.wk::timestamptz
    ),
    grid as (
      select wk, off_wk, count(distinct user_id) as n
        from acts where off_wk between 0 and 25 group by 1, 2
    )
    select jsonb_agg(jsonb_build_object(
             'week', s.wk,
             'size', s.n,
             'cells', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'offset', g.off_wk,
                        'n', g.n,
                        'pct', round(100.0 * g.n / s.n, 0)
                      ) order by g.off_wk)
                 from grid g where g.wk = s.wk
             ), '[]'::jsonb)
           ) order by s.wk desc)
      from sizes s
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_analytics_cohorts(int) from public, anon;
grant execute on function public.admin_analytics_cohorts(int) to authenticated;

/* ============================== 4. Heatmap ================================= */

/**
 * When the audience is actually active: day-of-week x hour, in IST.
 *
 * Counts engagement actions (reactions, comments, posts) rather than views,
 * because "best time to post" means the hour people respond, not the hour a
 * crawler loaded a page.
 */
create or replace function public.admin_analytics_heatmap(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_from timestamptz;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_analytics_heatmap: platform staff only' using errcode = '42501';
  end if;

  v_from := now() - make_interval(days => v_days);

  return coalesce((
    with ev as (
      select created_at from public.reactions where created_at > v_from
      union all
      select created_at from public.comments  where created_at > v_from
      union all
      select created_at from public.posts     where deleted_at is null and created_at > v_from
    ),
    local as (
      -- 'Asia/Kolkata' twice: the first reads the timestamptz in IST, giving a
      -- local wall-clock timestamp to extract dow/hour from.
      select extract(dow  from created_at at time zone 'Asia/Kolkata')::int as dow,
             extract(hour from created_at at time zone 'Asia/Kolkata')::int as hr
        from ev
    )
    select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hr, 'n', n) order by dow, hr)
      from (select dow, hr, count(*) n from local group by 1, 2) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_analytics_heatmap(int) from public, anon;
grant execute on function public.admin_analytics_heatmap(int) to authenticated;

/* ============================ 5. Breakdowns ================================ */

create or replace function public.admin_analytics_breakdowns(p_days int default 30, p_limit int default 8)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days int := greatest(1, least(coalesce(p_days, 30), 365));
  v_lim  int := greatest(1, least(coalesce(p_limit, 8), 50));
  v_from timestamptz;
  v_users int;
begin
  if not public.is_platform_staff() then
    raise exception 'admin_analytics_breakdowns: platform staff only' using errcode = '42501';
  end if;

  v_from := now() - make_interval(days => v_days);
  select count(*) into v_users from public.profiles;

  return jsonb_build_object(
    /* Reaction mix — which of the five reactions people actually use. */
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('key', reaction, 'n', n) order by n desc)
        from (select coalesce(reaction::text, 'unknown') reaction, count(*) n
                from public.reactions where created_at > v_from group by 1) q
    ), '[]'::jsonb),

    /* Content mix with performance per type, so a rare-but-effective format is
       visible instead of being buried by volume. */
    'by_kind', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', kind, 'posts', posts, 'interactions', inter,
               'avg_interactions', avg_i
             ) order by posts desc)
        from (
          select coalesce(kind::text, 'unknown') kind,
                 count(*) posts,
                 sum(coalesce(like_count,0) + coalesce(comment_count,0) + coalesce(share_count,0)) inter,
                 round(avg(coalesce(like_count,0) + coalesce(comment_count,0)
                           + coalesce(share_count,0)), 1) avg_i
            from public.posts where deleted_at is null group by 1
        ) q
    ), '[]'::jsonb),

    /* Top creators by interactions RECEIVED, not posts published — volume is not
       influence. */
    'creators', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', id, 'name', name, 'handle', handle, 'avatar_url', avatar_url,
               'posts', posts, 'interactions', inter
             ) order by inter desc, posts desc)
        from (
          select pr.id, pr.name, pr.handle, pr.avatar_url,
                 count(po.id) posts,
                 sum(coalesce(po.like_count,0) + coalesce(po.comment_count,0)
                     + coalesce(po.share_count,0)) inter
            from public.posts po
            join public.profiles pr on pr.id = po.author_id
           where po.deleted_at is null
           group by pr.id, pr.name, pr.handle, pr.avatar_url
           order by inter desc, posts desc
           limit v_lim
        ) q
    ), '[]'::jsonb),

    /* Demographics carry an explicit "known" count alongside the total, because
       only a minority of profiles have filled these in. Rendering the top cities
       without that denominator would imply the whole audience lives there. */
    'total_users', v_users,
    'cities', coalesce((
      select jsonb_agg(jsonb_build_object('label', city, 'n', n) order by n desc)
        from (select city, count(*) n from public.profiles
               where city is not null and btrim(city) <> '' group by 1
               order by n desc limit v_lim) q
    ), '[]'::jsonb),
    'cities_known', (select count(*) from public.profiles where city is not null and btrim(city) <> ''),
    'industries', coalesce((
      select jsonb_agg(jsonb_build_object('label', industry, 'n', n) order by n desc)
        from (select industry, count(*) n from public.profiles
               where industry is not null and btrim(industry) <> '' group by 1
               order by n desc limit v_lim) q
    ), '[]'::jsonb),
    'industries_known', (select count(*) from public.profiles
                          where industry is not null and btrim(industry) <> ''),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object('label', role, 'n', n) order by n desc)
        from (select role, count(*) n from public.profiles
               where role is not null and btrim(role) <> '' group by 1
               order by n desc limit v_lim) q
    ), '[]'::jsonb),
    'roles_known', (select count(*) from public.profiles where role is not null and btrim(role) <> ''),

    /* Reach funnel: seen -> reached -> engaged -> transacted. */
    'reach_funnel', jsonb_build_array(
      jsonb_build_object('step', 'Impressions', 'n',
        (select count(*) from public.content_views where created_at > v_from)),
      jsonb_build_object('step', 'People reached', 'n',
        (select count(distinct viewer_id) from public.content_views
          where viewer_id is not null and created_at > v_from)),
      jsonb_build_object('step', 'People who engaged', 'n',
        (select count(distinct u) from (
           select user_id u from public.reactions where created_at > v_from
           union select author_id from public.comments where created_at > v_from) e
         where u is not null)),
      jsonb_build_object('step', 'People who paid', 'n',
        (select count(distinct user_id) from public.payments
          where status = 'success' and created_at > v_from))
    )
  );
end;
$$;

revoke all on function public.admin_analytics_breakdowns(int, int) from public, anon;
grant execute on function public.admin_analytics_breakdowns(int, int) to authenticated;

/* Supporting indexes. reactions/comments/content_views already gained created_at
   indexes in 0083; these cover the author and post rollups. */
create index if not exists posts_author_created_idx on public.posts (author_id, created_at desc);
create index if not exists follows_created_idx      on public.follows (created_at desc);
create index if not exists lesson_views_created_idx on public.lesson_views (created_at desc);
