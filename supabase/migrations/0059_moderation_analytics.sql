-- ============================================================================
--  Uniklife — 0059_moderation_analytics.sql
--  Enterprise moderation analytics, aggregated in the database (staff only).
--  Returns one jsonb blob: content mix by type & status, media coverage,
--  top authors by volume + moderation, action totals, and a 14-day action
--  timeline sourced from audit_logs (action like 'moderation.%').
--  Run AFTER 0058_content_moderation.sql.
-- ============================================================================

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
    union all
    select 'requirement', r.buyer_id, r.admin_status, r.deleted_at, r.id
      from rfqs r
    union all
    select 'product',
           (select b.owner_id from businesses b where b.id = pr.business_id),
           pr.admin_status, pr.deleted_at, pr.id
      from products pr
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
      (select count(distinct product_id) from product_media) as products_with_media,
      (select count(*) from post_media where kind = 'image')
        + (select count(*) from product_media where kind = 'image') as images,
      (select count(*) from post_media where kind = 'video')
        + (select count(*) from product_media where kind = 'video') as videos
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
        'productsWithMedia', products_with_media,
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
