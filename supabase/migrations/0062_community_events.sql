-- ============================================================================
--  Uniklife — 0062_community_events.sql
--  Community-scoped events: an event may belong to a community, so it shows on
--  that community's Events tab and under "Community" on the events page.
--
--  Design:
--   • community_id is NULLABLE — an ordinary public event simply leaves it null,
--     so every existing event keeps working. Reusing `events` (rather than a new
--     table) means RSVP, media, admin_status moderation, search and the events
--     feed all keep working for both kinds.
--   • Reads are unchanged: community events stay publicly visible (tagged, not
--     hidden). Gating reads on membership would hide them from logged-out
--     visitors, SSR and the sitemap, which defeats discovery.
--   • Writes: the host still owns the event, and a community's owner/admin may
--     also manage events posted into their community.
--  Run AFTER 0061_conversation_preview_trigger.sql.
-- ============================================================================

alter table public.events
  add column if not exists community_id uuid references public.communities(id) on delete set null;

create index if not exists events_community_idx
  on public.events (community_id, starts_at)
  where community_id is not null;

-- Host keeps ownership; community admins may manage events in their community.
drop policy if exists p_event_write on public.events;
create policy p_event_write on public.events for all
  using (
    host_id = (select auth.uid())
    or (community_id is not null and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  )
  with check (
    host_id = (select auth.uid())
    or (community_id is not null and public.is_community_admin(community_id))
    or public.is_platform_admin()
    or (select public.is_platform_staff())
  );
