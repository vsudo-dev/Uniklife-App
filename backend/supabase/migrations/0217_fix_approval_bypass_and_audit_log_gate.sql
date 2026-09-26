-- ============================================================================
--  0217 — decide_approval let anyone approve anything; write_audit_log let
--  anyone (signed in) write to the audit trail
--
--  Found during a platform-wide security pass (2026-09-18) via a manual read
--  of every anon/authenticated-executable SECURITY DEFINER function.
--
--  BUG 1 — decide_approval's fallback check never actually denies
--
--  When the caller fails `has_platform_permission(step.required_permission,
--  caller)`, 0030 fell back to an "alternate role" check:
--
--    if step.required_role_key is not null
--       and role_key is distinct from step.required_role_key
--       and role_key not in ('platform_owner', 'super_admin', 'platform_admin')
--    then raise exception ...
--
--  Two independent ways this let everyone through, live, today:
--
--    1. `role_key not in (...)` is NULL, not TRUE, when role_key is NULL —
--       which it is for any caller who holds no platform_staff row at all.
--       `if NULL then raise` never raises in PL/pgSQL. So *any* signed-in
--       user — zero staff privileges — passed this check regardless of
--       required_permission or required_role_key. Verified against the
--       actual seed data in 0030 (every configured step sets both columns),
--       so any member could call decide_approval on a pending
--       community_created, business_verification, refund_issued or
--       role_changed request and approve or reject it.
--    2. Separately, a step with `required_permission` set but
--       `required_role_key` left NULL skipped the whole fallback block
--       outright — safe only because today's seed rows happen to set both
--       columns, not because the code enforced it.
--    3. If `step` itself was not found (current_step past the configured
--       steps, or a workflow with no steps row for that order), every
--       `step.*` reference is NULL, so `step.required_permission is not
--       null` is false and the whole permission check is skipped — the
--       same silent bypass by a different door.
--
--  There was also no self-approval guard: a caller could submit_approval_
--  request their own change and immediately decide_approval it themselves.
--
--  THE FIX
--
--  An unconditional "caller must be active platform_staff" check now runs
--  first, closing (3) and every other path that relied on a per-step column
--  being populated correctly. The per-step permission/role fallback is
--  rewritten to deny by default — the only ways through a failed permission
--  check are a top-tier role (owner/super admin/platform admin) or the
--  step's specific named alternate role, both checked with explicit boolean
--  logic instead of a bare `NOT IN` that a NULL silently defeats. A caller
--  can no longer decide a request they submitted.
--
--  BUG 2 — write_audit_log had no permission check
--
--  Only checked `caller is null` (i.e. "signed in"), not staff. The one
--  client caller (`src/lib/platform-staff-ops.ts`) is admin-panel-only code,
--  but the RPC itself was reachable directly by any authenticated member —
--  the UI gate was not real access control. Fixed to require staff.
-- ============================================================================

begin;

create or replace function public.decide_approval(
  p_request_id uuid,
  p_decision text,  -- approve | reject
  p_comment text default null
)
returns platform_approval_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  req platform_approval_requests%rowtype;
  step platform_approval_steps%rowtype;
  max_step int;
  role_key text;
begin
  if caller is null then raise exception 'Not authenticated'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'Invalid decision'; end if;

  -- Baseline, unconditional: whatever the per-step configuration says (or
  -- fails to say), only staff ever reach this function's effects.
  select r.key into role_key
  from platform_staff s
  join platform_roles r on r.id = s.role_id
  where s.user_id = caller and s.status = 'active'
  order by r.rank desc limit 1;
  if role_key is null then
    raise exception 'Staff only';
  end if;

  select * into req from platform_approval_requests where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if req.status <> 'pending' then raise exception 'Request is not pending'; end if;

  if req.requested_by is not null and req.requested_by = caller then
    raise exception 'You cannot decide a request you submitted';
  end if;

  select * into step
  from platform_approval_steps
  where workflow_id = req.workflow_id and step_order = req.current_step;

  if step.required_permission is not null
     and not public.has_platform_permission(step.required_permission, caller) then
    -- Deny unless the caller is explicitly a top-tier role, or the step
    -- names a specific alternate role the caller actually holds. Neither
    -- branch can pass on a NULL comparison the way `NOT IN` could.
    if not (
      role_key = any(array['platform_owner', 'super_admin', 'platform_admin'])
      or (step.required_role_key is not null and role_key = step.required_role_key)
    ) then
      raise exception 'Not allowed to act on this step';
    end if;
  end if;

  insert into platform_approval_actions (request_id, step_order, actor_id, decision, comment)
  values (p_request_id, req.current_step, caller, p_decision, p_comment);

  if p_decision = 'reject' then
    update platform_approval_requests
    set status = 'rejected', resolved_at = now(), updated_at = now()
    where id = p_request_id
    returning * into req;
  else
    select max(step_order) into max_step from platform_approval_steps where workflow_id = req.workflow_id;
    if req.current_step >= coalesce(max_step, 1) then
      update platform_approval_requests
      set status = 'approved', resolved_at = now(), updated_at = now()
      where id = p_request_id
      returning * into req;
    else
      update platform_approval_requests
      set current_step = current_step + 1, updated_at = now()
      where id = p_request_id
      returning * into req;
    end if;
  end if;

  perform public.write_audit_log(
    case when p_decision = 'approve' then 'Community Approved' else 'approval.rejected' end,
    req.entity_type,
    req.entity_id,
    jsonb_build_object('request_id', req.id, 'step', req.current_step, 'status', req.status),
    null,
    jsonb_build_object('decision', p_decision, 'comment', p_comment),
    p_comment,
    null, null, null, '/admin/staff'
  );

  return req;
end;
$$;

create or replace function public.write_audit_log(
  p_action text,
  p_subject_type text default null,
  p_subject_id text default null,
  p_meta jsonb default '{}'::jsonb,
  p_old_value jsonb default null,
  p_new_value jsonb default null,
  p_reason text default null,
  p_ip text default null,
  p_device text default null,
  p_user_agent text default null,
  p_location_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  rid uuid;
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if not exists (
    select 1 from platform_staff where user_id = caller and status = 'active'
  ) then
    raise exception 'Staff only';
  end if;
  insert into audit_logs (
    actor_id, action, subject_type, subject_id, meta,
    old_value, new_value, reason, ip_address, device, user_agent, location_path
  ) values (
    caller, p_action, p_subject_type, p_subject_id, coalesce(p_meta, '{}'::jsonb),
    p_old_value, p_new_value, p_reason, p_ip, p_device, p_user_agent, p_location_path
  ) returning id into rid;
  return rid;
end;
$$;

commit;
