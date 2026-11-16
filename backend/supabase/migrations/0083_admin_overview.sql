/* ============================================================================
   Admin "Platform overview" — real metrics.

   The overview was a mock: every KPI was the literal string "0" or an em-dash,
   the growth chart was a hardcoded [0,0,0,...], and "System health" claimed a
   flat 100% for four services without measuring anything. The three panels that
   looked data-driven read ADMIN_REPORTS / AUDIT_LOG / ADMIN_USERS, which are
   `export const X = []` in data.ts — so they rendered their empty state by
   construction, while audit_logs alone had 127 rows.

   Why RPCs and not client queries:
   the console is a client component using the browser key, so a platform-wide
   aggregate would be filtered by RLS to whatever the staff member can personally
   see (payments, content_views and reports are all owner-scoped), producing
   numbers that are wrong rather than blocked. These run as SECURITY DEFINER
   behind is_platform_staff(), so the aggregate is both correct and authorised
   server-side, and it is one round trip instead of ~20.

   Why three functions and not one:
   a single call is marginally faster but couples every panel to every query — one
   bad CTE blanks the whole dashboard. Split as kpis / series / lists, the client
   can render what resolved and show a per-panel error for what didn't.

   Every function is read-only (`stable`), so nothing here can mutate platform
   data even if a caller is compromised.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   Shared activity definition.

   "Active user" needs a real signal, and this project has no analytics_events
   table. These six are the actions a user cannot perform without being present:
   viewing content, posting, reacting, commenting, messaging, asking the AI.
   Deliberately NOT a login/session count — auth.sessions is unreachable from
   the API schema and a session says someone opened the app, not that they used it.

   Soft-deleted rows are excluded wherever the table has deleted_at: a deleted
   post is not evidence of activity we want to keep counting forever.
   --------------------------------------------------------------------------- */
create or replace view public.admin_activity_events as
  select viewer_id as user_id, created_at from public.content_views where viewer_id is not null
  union all
  select author_id, created_at from public.posts     where author_id is not null and deleted_at is null
  union all
  select user_id,   created_at from public.reactions where user_id is not null
  union all
  select author_id, created_at from public.comments  where author_id is not null
  union all
  select sender_id, created_at from public.messages  where sender_id is not null and deleted_at is null
  union all
  select user_id,   created_at from public.ai_usage_events where user_id is not null;

comment on view public.admin_activity_events is
  'Union of user-attributable actions, used for DAU/WAU/MAU. Staff-only via the '
  'admin_overview_* functions; not granted to anon or authenticated.';

-- The view is an internal detail of the functions below. It is owned by postgres
-- and the functions are SECURITY DEFINER, so it needs no direct grants — and must
-- not have them, or any signed-in user could read every user's activity.
revoke all on public.admin_activity_events from anon, authenticated;

/* =============================== 1. KPIs =================================== */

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
    'biz_new',      (select count(*) from public.businesses where deleted_at is null and created_at > v_from),
    'products_total', (select count(*) from public.products where deleted_at is null),
    'rfqs_open',    (select count(*) from public.rfqs where deleted_at is null and status = 'open'),
    'rfqs_period',  (select count(*) from public.rfqs where deleted_at is null and created_at > v_from),
    'quotes_period',(select count(*) from public.quotes where deleted_at is null and created_at > v_from)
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

/* ============================ 2. Time series =============================== */

/* One row per day across the whole window, including days with no activity —
   generate_series then left-joins the counts, so the chart shows real gaps
   instead of silently compressing the x-axis. */
create or replace function public.admin_overview_series(p_days int default 30)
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
    raise exception 'admin_overview_series: platform staff only' using errcode = '42501';
  end if;

  v_from := (now() - make_interval(days => v_days - 1))::date;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'day',      d::date,
             'signups',  coalesce(s.n, 0),
             'active',   coalesce(a.n, 0),
             'posts',    coalesce(p.n, 0),
             'views',    coalesce(v.n, 0),
             'messages', coalesce(m.n, 0),
             'revenue',  coalesce(r.n, 0)
           ) order by d)
      from generate_series(v_from, now()::date, interval '1 day') d
      left join (
        select created_at::date dd, count(*) n from public.profiles
         where created_at::date >= v_from group by 1
      ) s on s.dd = d::date
      left join (
        select created_at::date dd, count(distinct user_id) n from public.admin_activity_events
         where created_at::date >= v_from group by 1
      ) a on a.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.posts
         where deleted_at is null and created_at::date >= v_from group by 1
      ) p on p.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.content_views
         where created_at::date >= v_from group by 1
      ) v on v.dd = d::date
      left join (
        select created_at::date dd, count(*) n from public.messages
         where deleted_at is null and created_at::date >= v_from group by 1
      ) m on m.dd = d::date
      left join (
        select created_at::date dd, sum(amount_inr) n from public.payments
         where status = 'success' and created_at::date >= v_from group by 1
      ) r on r.dd = d::date
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_overview_series(int) from public, anon;
grant execute on function public.admin_overview_series(int) to authenticated;

/* ============================== 3. Lists =================================== */

create or replace function public.admin_overview_lists(p_limit int default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lim int := greatest(1, least(coalesce(p_limit, 6), 50));
begin
  if not public.is_platform_staff() then
    raise exception 'admin_overview_lists: platform staff only' using errcode = '42501';
  end if;

  return jsonb_build_object(
    /* Moderation queue — the real reports table, oldest first, because the
       oldest open report is the one breaching review time. */
    'reports', coalesce((
      select jsonb_agg(x order by (x->>'created_at')) from (
        select jsonb_build_object(
                 'id', r.id, 'subject_type', r.subject_type, 'subject_id', r.subject_id,
                 'subject_label', r.subject_label, 'reason', r.reason, 'detail', r.detail,
                 'status', r.status, 'created_at', r.created_at,
                 'reporter', coalesce(p.name, p.handle)
               ) x
          from public.reports r
          left join public.profiles p on p.id = r.reporter_id
         where r.status in ('open', 'reviewing')
         order by r.created_at
         limit v_lim
      ) q
    ), '[]'::jsonb),

    /* Staff audit trail — this is what "Recent admin activity" always meant to
       show; it was reading an empty constant while the table had 127 rows. */
    'audit', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
                 'id', a.id, 'action', a.action, 'subject_type', a.subject_type,
                 'subject_id', a.subject_id, 'created_at', a.created_at,
                 'reason', a.reason, 'rolled_back', a.rolled_back,
                 'actor', coalesce(p.name, p.handle, 'system')
               ) x
          from public.audit_logs a
          left join public.profiles p on p.id = a.actor_id
         order by a.created_at desc
         limit v_lim
      ) q
    ), '[]'::jsonb),

    /* Top content by interactions, not by views — views measure distribution,
       interactions measure whether it landed. */
    'top_posts', coalesce((
      select jsonb_agg(x order by (x->>'score')::int desc) from (
        select jsonb_build_object(
                 'id', po.id,
                 'text', left(coalesce(po.text, ''), 120),
                 'kind', po.kind,
                 'author', coalesce(pr.name, pr.handle),
                 'created_at', po.created_at,
                 'likes', po.like_count, 'comments', po.comment_count, 'shares', po.share_count,
                 -- content_views.subject_id is text (it addresses several entity
                 -- types), so the uuid needs an explicit cast.
                 'views', (select count(*) from public.content_views cv
                            where cv.kind = 'post' and cv.subject_id = po.id::text),
                 'score', coalesce(po.like_count,0) + coalesce(po.comment_count,0) * 2
                          + coalesce(po.share_count,0) * 3
               ) x
          from public.posts po
          left join public.profiles pr on pr.id = po.author_id
         where po.deleted_at is null
         order by coalesce(po.like_count,0) + coalesce(po.comment_count,0) * 2
                  + coalesce(po.share_count,0) * 3 desc, po.created_at desc
         limit v_lim
      ) q
    ), '[]'::jsonb),

    /* Live platform event stream (domain_events is the same bus the webhooks and
       connectors ride, so this is what the outside world is being told). */
    'events', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
                 'id', e.id, 'topic', e.topic, 'aggregate_type', e.aggregate_type,
                 'aggregate_id', e.aggregate_id, 'created_at', e.created_at,
                 'processed', (e.processed_at is not null)
               ) x
          from public.domain_events e
         order by e.created_at desc
         limit v_lim
      ) q
    ), '[]'::jsonb),

    /* Newest accounts — the signup quality check a growth PM actually opens. */
    'new_users', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
                 'id', p.id, 'name', p.name, 'handle', p.handle, 'city', p.city,
                 'avatar_url', p.avatar_url, 'verified', p.verified,
                 'created_at', p.created_at,
                 'onboarded', (p.onboarding_completed_at is not null)
               ) x
          from public.profiles p
         order by p.created_at desc
         limit v_lim
      ) q
    ), '[]'::jsonb),

    /* What people actually look at, by surface. */
    'views_by_kind', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'n', n) order by n desc) from (
        select coalesce(kind, 'unknown') kind, count(*) n
          from public.content_views group by 1
      ) q
    ), '[]'::jsonb),

    /* Which clients are actually in the wild. Matters here specifically because
       Android updates ship through an in-app manifest rather than a store, so a
       long tail on an old app_version is the signal that the update is not
       reaching people. */
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
               'platform', platform, 'app_version', app_version, 'n', n,
               'active_24h', a24
             ) order by n desc) from (
        select coalesce(platform, 'unknown') platform,
               coalesce(app_version, 'unknown') app_version,
               count(*) n,
               count(*) filter (where last_seen > now() - interval '24 hours') a24
          from public.user_devices group by 1, 2
      ) q
    ), '[]'::jsonb),

    /* Real activation funnel. The Analytics page ships a hardcoded
       100k/46k/34k/21k/9.1k version of this; these five are computed.

       Ordered by increasing commitment — reacting or following is a lower bar than
       authoring a post, so "Engaged" sits above "Posted". These are overlapping
       populations rather than strict subsets (a user can pay without ever posting),
       so treat the widths as relative volume, not a literal drop-off chain. */
    'funnel', jsonb_build_array(
      jsonb_build_object('step', 'Signed up',      'n', (select count(*) from public.profiles)),
      jsonb_build_object('step', 'Completed setup','n', (select count(*) from public.profiles
                                                          where onboarding_completed_at is not null)),
      jsonb_build_object('step', 'Engaged',        'n', (select count(distinct user_id) from (
                                                            select user_id from public.reactions
                                                            union select author_id from public.comments
                                                            union select follower_id from public.follows) u
                                                          where user_id is not null)),
      jsonb_build_object('step', 'Posted',         'n', (select count(distinct author_id) from public.posts
                                                          where deleted_at is null)),
      jsonb_build_object('step', 'Paid',           'n', (select count(distinct user_id) from public.payments
                                                          where status = 'success'))
    )
  );
end;
$$;

revoke all on function public.admin_overview_lists(int) from public, anon;
grant execute on function public.admin_overview_lists(int) to authenticated;

/* ---------------------------------------------------------------------------
   Health probe. Reports what can actually be measured — a DB round-trip time and
   real error rates — instead of the previous four hardcoded 100% rings labelled
   "Ready" / "Supabase" / "Buckets" / "Live", which were true no matter what the
   platform was doing. Anything this cannot observe from inside Postgres is
   reported as null so the UI can say "not measured" rather than invent a number.
   --------------------------------------------------------------------------- */
create or replace function public.admin_overview_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t0 timestamptz := clock_timestamp();
  v_probe int;
  v_now timestamptz := now();
begin
  if not public.is_platform_staff() then
    raise exception 'admin_overview_health: platform staff only' using errcode = '42501';
  end if;

  select count(*) into v_probe from public.profiles;

  return jsonb_build_object(
    'db_latency_ms', round(extract(epoch from (clock_timestamp() - v_t0)) * 1000, 1),
    'db_size_bytes', pg_database_size(current_database()),
    'connections',   (select count(*) from pg_stat_activity where datname = current_database()),
    'connection_limit', current_setting('max_connections')::int,
    'cache_hit_pct', (
      select case when sum(blks_hit) + sum(blks_read) = 0 then null
                  else round(100.0 * sum(blks_hit) / (sum(blks_hit) + sum(blks_read)), 2) end
        from pg_stat_database where datname = current_database()
    ),
    'ai_error_pct_24h', (
      select case when count(*) = 0 then null
                  else round(100.0 * count(*) filter (where status <> 'ok') / count(*), 1) end
        from public.ai_usage_events where created_at > v_now - interval '24 hours'
    ),
    'api_error_pct_24h', (
      select case when count(*) = 0 then null
                  else round(100.0 * count(*) filter (where status >= 400) / count(*), 1) end
        from public.api_request_logs where created_at > v_now - interval '24 hours'
    ),
    'webhook_fail_24h', (
      select count(*) from public.webhook_deliveries
       where created_at > v_now - interval '24 hours'
         and (response_status is null or response_status >= 400)
    ),
    'events_unprocessed', (select count(*) from public.domain_events where processed_at is null),
    'payments_pending', (select count(*) from public.payments where status = 'pending'),
    'storage_configured', (
      select coalesce((select r2_public_base_url is not null and r2_public_base_url <> ''
                         from public.storage_settings limit 1), false)
    ),
    'checked_at', v_now
  );
end;
$$;

revoke all on function public.admin_overview_health() from public, anon;
grant execute on function public.admin_overview_health() to authenticated;

/* ---------------------------------------------------------------------------
   Paged audit log for /admin/logs.

   That page rendered `AUDIT_LOG.map(...)` over an empty constant — an always-blank
   table — while its Export button called toast("Logs exported (CSV)") and wrote no
   file, which is worse than an inert button because it reports success. The
   overview's "All logs" link points here, so it has to show something real.
   --------------------------------------------------------------------------- */
create or replace function public.admin_audit_logs(
  p_limit  int default 100,
  p_offset int default 0,
  p_search text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lim int := greatest(1, least(coalesce(p_limit, 100), 500));
  v_off int := greatest(0, coalesce(p_offset, 0));
  v_q   text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not public.is_platform_staff() then
    raise exception 'admin_audit_logs: platform staff only' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'total', (
      select count(*) from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
       where v_q is null
          or a.action ilike '%' || v_q || '%'
          or coalesce(a.subject_type, '') ilike '%' || v_q || '%'
          or coalesce(p.name, '')  ilike '%' || v_q || '%'
          or coalesce(p.handle,'') ilike '%' || v_q || '%'
    ),
    'rows', coalesce((
      select jsonb_agg(x order by (x->>'created_at') desc) from (
        select jsonb_build_object(
                 'id', a.id, 'action', a.action,
                 'subject_type', a.subject_type, 'subject_id', a.subject_id,
                 'created_at', a.created_at, 'reason', a.reason,
                 'rolled_back', a.rolled_back,
                 'ip', a.ip_address, 'device', a.device,
                 'path', a.location_path,
                 'actor', coalesce(p.name, p.handle, 'system')
               ) x
          from public.audit_logs a
          left join public.profiles p on p.id = a.actor_id
         where v_q is null
            or a.action ilike '%' || v_q || '%'
            or coalesce(a.subject_type, '') ilike '%' || v_q || '%'
            or coalesce(p.name, '')  ilike '%' || v_q || '%'
            or coalesce(p.handle,'') ilike '%' || v_q || '%'
         order by a.created_at desc
         limit v_lim offset v_off
      ) q
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_audit_logs(int, int, text) from public, anon;
grant execute on function public.admin_audit_logs(int, int, text) to authenticated;

/* Indexes for the date-bucketed scans above. All are covering the same shape:
   "rows since a timestamp", which is every query on this dashboard. */
create index if not exists content_views_created_idx   on public.content_views (created_at desc);
create index if not exists content_views_viewer_idx    on public.content_views (viewer_id, created_at desc);
create index if not exists content_views_subject_idx   on public.content_views (kind, subject_id);
create index if not exists reactions_created_idx       on public.reactions (created_at desc);
create index if not exists comments_created_idx        on public.comments (created_at desc);
create index if not exists ai_usage_created_idx        on public.ai_usage_events (created_at desc);
create index if not exists audit_logs_created_idx      on public.audit_logs (created_at desc);
create index if not exists reports_status_created_idx  on public.reports (status, created_at);
create index if not exists payments_status_created_idx on public.payments (status, created_at desc);
create index if not exists profiles_created_idx        on public.profiles (created_at desc);
