-- ===========================================================================
-- 0150 — Let platform admins read and edit automations directly
--
-- 0149 turned RLS on with no policies, reasoning that service-role-only was
-- the right blast radius. That was half right: it IS right for
-- automation_runs being written, and for the importer's map tables. But the
-- Automations screen reads and saves through the browser client, the way the
-- 26 other admin surfaces gated on is_platform_admin() do — and a table with
-- RLS on and no policy returns nothing to anyone but the service role, so the
-- canvas would have loaded an empty list forever and saved into a void.
--
-- `is_platform_admin()` checks the caller's JWT email against the admin list.
-- It is what every other staff-only policy uses, so this is the house pattern
-- rather than a new one.
--
-- Runs are read-only to admins: they are written by the executor (service
-- role) and an admin editing a run log would be editing evidence.
-- ===========================================================================

create policy automations_admin_all
  on public.automations
  for all
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy automation_runs_admin_read
  on public.automation_runs
  for select
  to authenticated
  using (public.is_platform_admin());
