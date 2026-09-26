-- ============================================================================
--  0024_user_analytics.sql — profile/business/post/product views + owner analytics
-- ============================================================================

create table if not exists content_views (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('profile', 'business', 'post', 'product')),
  subject_id   text not null,
  owner_id     uuid not null references profiles(id) on delete cascade,
  viewer_id    uuid references profiles(id) on delete set null,
  viewer_key   text,
  meta         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists content_views_owner_created_idx
  on content_views (owner_id, created_at desc);

create index if not exists content_views_kind_subject_idx
  on content_views (kind, subject_id, created_at desc);

create index if not exists content_views_owner_kind_idx
  on content_views (owner_id, kind, created_at desc);

-- Viewer lookup helpers (dedupe is handled client-side hourly)
create index if not exists content_views_viewer_idx
  on content_views (viewer_id, created_at desc)
  where viewer_id is not null;

alter table content_views enable row level security;

drop policy if exists p_cviews_insert on content_views;
create policy p_cviews_insert on content_views for insert
  with check (
    (viewer_id is null or viewer_id = auth.uid())
    and owner_id is not null
  );

drop policy if exists p_cviews_select on content_views;
create policy p_cviews_select on content_views for select
  using (owner_id = auth.uid() or viewer_id = auth.uid());

grant select, insert on content_views to anon, authenticated;

-- Allow authenticated users to write/read own analytics_events
drop policy if exists p_analytics_insert on analytics_events;
create policy p_analytics_insert on analytics_events for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists p_analytics_select_own on analytics_events;
create policy p_analytics_select_own on analytics_events for select to authenticated
  using (user_id = auth.uid());

grant insert, select on analytics_events to authenticated;

do $$
begin
  alter publication supabase_realtime add table content_views;
exception when duplicate_object then null;
when others then null;
end $$;
