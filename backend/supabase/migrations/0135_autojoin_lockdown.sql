-- ============================================================================
-- 0135 — Lock down the auto-join helpers, and tighten user_flags grants.
--
-- 0134 created two SECURITY DEFINER functions that take an ARBITRARY user id
-- and city — `auto_join_official_community(p_user, p_city)` and its lookup
-- `official_community_for_city(p_city)` — and left them at PostgreSQL's default
-- EXECUTE grant, which is PUBLIC. That is a privilege-escalation hole: any
-- signed-in client (or anon) could call
--
--     select auto_join_official_community('<any-user-uuid>', 'Hyderabad');
--
-- and force a stranger into a community while bumping its member_count. The
-- functions exist ONLY to be called from the profile/business city triggers,
-- which run as their own definer and keep EXECUTE regardless — so the fix is
-- simply to take the grant away from everyone else.
--
-- Also: new tables in `public` inherit a Supabase default that grants anon and
-- authenticated every privilege. user_flags is RLS-gated (anon can't satisfy
-- `user_id = auth.uid()`), so this was not exploitable, but the surface should
-- match the intent — a member reads, inserts and deletes only their own flags,
-- and anon has no business here at all.
-- ============================================================================

/* ---- 1. The escalation ---------------------------------------------------- */

revoke execute on function public.auto_join_official_community(uuid, text) from public, anon, authenticated;
revoke execute on function public.official_community_for_city(text) from public, anon, authenticated;

-- The triggers own their execution path; nothing else should reach these.
-- (service_role kept so back-office / edge code can still trigger a re-join.)
grant execute on function public.auto_join_official_community(uuid, text) to service_role;
grant execute on function public.official_community_for_city(text) to service_role;

/* ---- 2. user_flags grants ------------------------------------------------- */

revoke all on public.user_flags from anon;
revoke all on public.user_flags from authenticated;
-- Presence-only: a flag is set (insert) or cleared (delete); there is nothing
-- to update. RLS still restricts every row to its owner.
grant select, insert, delete on public.user_flags to authenticated;
