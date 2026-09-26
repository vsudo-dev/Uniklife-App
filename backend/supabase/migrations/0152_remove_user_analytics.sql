-- ===========================================================================
-- 0152 — Members stop reading their own analytics; the platform keeps reading
--
-- The ask was to remove user-level analytics: members do not track their own
-- reach, only the admin analyses it.
--
-- WHY content_views IS NOT DROPPED
--
-- It looks like the user-analytics table — 0024 created it for exactly that
-- screen. It is also the table the ADMIN overview counts: views_period,
-- views_prev, the daily chart, active-user rollups and per-entity view counts
-- all read it (0083, eight separate places). Dropping it would delete the very
-- data the admin is supposed to keep analysing, which is the opposite of the
-- request.
--
-- So the DATA stays and the member's ACCESS goes. Views are still recorded —
-- the tracking call on profile, business and post pages is untouched — but a
-- member can no longer select their own rows, which is what powered the
-- dashboard. The admin path reads through service role and is unaffected.
-- ===========================================================================

-- Members could read every view of anything they own, and every view they made.
-- That policy WAS the user analytics feature at the database level.
drop policy if exists p_cviews_select on public.content_views;

-- Nothing else may select it. Admin analytics runs as service role, which
-- bypasses RLS; leaving no SELECT policy is what makes this member-invisible
-- rather than merely hidden in the UI.
revoke select on public.content_views from anon, authenticated;

-- Recording a view stays open: it is how the admin gets its numbers, and it
-- was never something the viewer could read back.
grant insert on public.content_views to anon, authenticated;

comment on table public.content_views is
  'View events, recorded for platform analytics. Admin-only to read (0152): members no longer see their own reach.';
