-- Install the tracker module into Unikbiz.
--
-- 0208 created the `tracker` schema with three empty seams. This file fills
-- them in for this host and registers the flags that gate the feature:
--
--   1. tracker.is_staff  → active platform staff with the tracker.review
--                          permission (owners and super admins pass anyway).
--      tracker.is_admin  → staff with tracker.manage.
--   2. tracker.on_event  → a row in public.domain_events, so webhooks and
--                          connectors see approvals like any other event.
--   3. XP: an approved weekly proof lands in public.xp_ledger. The module's
--      own points column stays informational; the host's ledger is the one
--      the AI context and any leaderboard read. One ledger, not three.
--   4. Feature registry: `surface.tracker` is the kill-switch, on for every
--      level. Reaching VKM is checked in the client from profiles.uniklife_journey;
--      the flag is only whether the section exists at all.
--   5. The VKM week plan, seeded from VKM_PRESET so the DB and the code agree.
--
-- After applying: add `tracker` to the project's exposed API schemas
-- (Settings → API → Exposed schemas, or PATCH /v1/projects/{ref}/postgrest).
-- Without that, `.schema('tracker')` returns 406 for every call.

begin;

-- 1. Roles ------------------------------------------------------------------

create or replace function tracker.is_staff(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select uid is not null
     and public.is_platform_staff(uid)
     and public.has_platform_permission('tracker.review', uid)
$$;

create or replace function tracker.is_admin(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select uid is not null
     and public.is_platform_staff(uid)
     and public.has_platform_permission('tracker.manage', uid)
$$;

insert into public.platform_permissions (key, name, description, group_key) values
  ('tracker.review', 'Tracker review', 'Review weekly and daily proofs and exemption requests in the VKM tracker', 'platform'),
  ('tracker.manage', 'Tracker manage', 'Edit the VKM program settings and week plan', 'platform')
on conflict (key) do nothing;

-- 2 + 3. Events and XP --------------------------------------------------------

create or replace function tracker.on_event(topic text, actor uuid, payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare pts int;
begin
  insert into public.domain_events (topic, aggregate_type, aggregate_id, actor_id, payload)
  values (topic, 'tracker', coalesce(payload->>'id', actor::text), actor, payload);

  if topic = 'tracker.weekly_proof_approved' then
    pts := coalesce((payload->>'points')::int, 0);
    if pts > 0 then
      insert into public.xp_ledger (user_id, points, reason)
      values (actor, pts, 'tracker.week_' || coalesce(payload->>'week', '?'));
    end if;
  end if;
end $$;
revoke all on function tracker.on_event(text, uuid, jsonb) from public, anon, authenticated;

-- 4. Feature registry ---------------------------------------------------------

insert into public.platform_features
  (feature_key, name, description, category, global_enabled, is_metered, limit_unit, sort_order)
values
  ('surface.tracker', 'VKM tracker',
   'The habit tracker, weekly progress and proof submissions for VKM members. Off hides them platform-wide.',
   'surfaces', true, false, null, 64)
on conflict (feature_key) do nothing;

insert into public.level_entitlements (level_key, feature_key, enabled, limit_value, limit_unit)
select lvl, 'surface.tracker', true, null, null
  from unnest(array['boss','ubm','msgb','sip','vkm']) lvl
on conflict (level_key, feature_key) do nothing;

-- 5. Week plan ----------------------------------------------------------------

insert into tracker.program_weeks (program_key, week, title, mode, summary, tasks) values
  ('vkm', 1, 'Foundation', 'build', 'Set your daily rhythm and pick the one business metric you will move.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 2, 'Clarity', 'build', 'Write the one-line promise your business makes and who it is for.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 3, 'Offer', 'build', 'Shape a single offer with a price, a deadline and a reason to act.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 4, 'Reach', 'build', 'Talk to ten people who fit the offer. Record what they said.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 5, 'Systems', 'build', 'Turn the last four weeks into a repeatable weekly routine.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 6, 'Proof', 'build', 'Collect three testimonials or results you can show.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 7, 'Money', 'build', 'Close one sale from the offer. Log the numbers honestly.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 8, 'Review', 'reflect', 'Half-way. Look back at the numbers and reset the target.', '[{"key":"reflect","title":"Reflect","description":"Answer the reflection questions.","proof":true}]'::jsonb),
  ('vkm', 9, 'Scale', 'build', 'Double the reach activity from week four.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 10, 'Team', 'build', 'Delegate one recurring task to someone else.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 11, 'Brand', 'build', 'Publish something every day this week.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 12, 'Network', 'build', 'Introduce yourself to five members above your level.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 13, 'Numbers', 'build', 'Build the one-page dashboard you will run the business from.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 14, 'Pitch', 'build', 'Present the business in three minutes to your coach.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 15, 'Consolidate', 'build', 'Lock in what worked. Drop what did not.', '[{"key":"plan","title":"Plan the week","description":"Write the three outcomes for this week."},{"key":"do","title":"Do the work","description":"Complete the week''s main task.","proof":true},{"key":"report","title":"Report","description":"Share numbers and one learning."}]'::jsonb),
  ('vkm', 16, 'Graduation', 'reflect', 'Submit the final reflection and celebrate.', '[{"key":"reflect","title":"Reflect","description":"Answer the reflection questions.","proof":true}]'::jsonb)
on conflict (program_key, week) do nothing;

commit;
