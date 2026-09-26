-- ============================================================================
--  0218 — surface.communities: hide the section, not the data
--
--  Communities is being held back for a later public launch. The ask was
--  specifically to hide the *surface* while everything backend-side keeps
--  running exactly as it does today — new members still auto-join their
--  district's community the moment their city is set (tg_autojoin_profile_city
--  / tg_autojoin_business_city, both from 0134), memberships and posts stay
--  live, nothing is deleted or paused. This migration touches none of that:
--  it only adds the kill-switch the client-side surface gates
--  (src/lib/surfaces.ts, mobile/lib/surfaces.ts) already know how to read,
--  the same mechanism `surface.tracker` uses (0209).
--
--  global_enabled = false is the actual switch. The per-level entitlement
--  rows are seeded enabled regardless — same convention as every other
--  surface flag — because the real control here, per resolve_user_access,
--  is global_enabled alone; flipping it back to true later (Admin → Member
--  levels & feature flags → Feature flags) is the entire re-launch, no code
--  change, no deploy.
--
--  `on conflict do nothing`, deliberately, matching 0209's own convention:
--  re-running this file must never clobber whatever an admin has since set
--  global_enabled to — a re-apply here should not silently undo the future
--  "open it back up" toggle.
-- ============================================================================

begin;

insert into public.platform_features
  (feature_key, name, description, category, global_enabled, is_metered, limit_unit, sort_order)
values
  ('surface.communities', 'Communities',
   'District and interest communities — the hub, a club''s own page and its threads. Off hides them platform-wide; membership, posts and the auto-join triggers on profile/business city are untouched.',
   'surfaces', false, false, null, 65)
on conflict (feature_key) do nothing;

insert into public.level_entitlements (level_key, feature_key, enabled, limit_value, limit_unit)
select lvl, 'surface.communities', true, null, null
  from unnest(array['boss','ubm','msgb','sip','vkm']) lvl
on conflict (level_key, feature_key) do nothing;

commit;
