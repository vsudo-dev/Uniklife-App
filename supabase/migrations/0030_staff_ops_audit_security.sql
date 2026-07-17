-- ============================================================================
--  0030_staff_ops_audit_security.sql
--  §16–20: enriched audit, staff analytics, security policies,
--  device approval, approval workflows.
-- ============================================================================

-- Enrich audit_logs --------------------------------------------------------
alter table audit_logs
  add column if not exists old_value jsonb,
  add column if not exists new_value jsonb,
  add column if not exists reason text,
  add column if not exists ip_address text,
  add column if not exists device text,
  add column if not exists user_agent text,
  add column if not exists location_path text,  -- where in the product
  add column if not exists rolled_back boolean not null default false,
  add column if not exists rollback_of uuid references audit_logs(id) on delete set null;

create index if not exists audit_logs_actor_created_idx
  on audit_logs (actor_id, created_at desc);
create index if not exists audit_logs_action_created_idx
  on audit_logs (action, created_at desc);
create index if not exists audit_logs_subject_idx
  on audit_logs (subject_type, subject_id);

-- Structured write helper --------------------------------------------------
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

create or replace function public.rollback_audit_log(
  p_audit_id uuid,
  p_reason text default 'Rollback'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  src audit_logs%rowtype;
  rid uuid;
begin
  if not public.has_platform_permission('audit.configure', caller)
     and not public.has_platform_permission('security.write', caller)
     and not public.has_platform_permission('system.critical', caller) then
    -- Owner/super still ok via has_platform_permission all-true
    if not public.has_platform_permission('logs.read', caller) then
      raise exception 'Not allowed to rollback';
    end if;
  end if;

  select * into src from audit_logs where id = p_audit_id;
  if not found then raise exception 'Audit entry not found'; end if;
  if src.rolled_back then raise exception 'Already rolled back'; end if;

  update audit_logs set rolled_back = true where id = p_audit_id;

  insert into audit_logs (
    actor_id, action, subject_type, subject_id, meta,
    old_value, new_value, reason, rollback_of, location_path
  ) values (
    caller,
    'audit.rollback',
    src.subject_type,
    src.subject_id,
    jsonb_build_object('original_action', src.action),
    src.new_value,
    src.old_value,
    p_reason,
    p_audit_id,
    src.location_path
  ) returning id into rid;

  return rid;
end;
$$;

grant execute on function public.write_audit_log(text, text, text, jsonb, jsonb, jsonb, text, text, text, text, text) to authenticated;
grant execute on function public.rollback_audit_log(uuid, text) to authenticated;

-- Staff analytics counters -------------------------------------------------
create table if not exists platform_staff_metrics (
  staff_id              uuid primary key references platform_staff(id) on delete cascade,
  login_count           int not null default 0,
  total_session_minutes int not null default 0,
  tickets_closed        int not null default 0,
  communities_moderated int not null default 0,
  businesses_approved   int not null default 0,
  courses_published     int not null default 0,
  avg_response_seconds  int not null default 0,
  performance_score     numeric(5,2) not null default 0,
  last_login_at         timestamptz,
  last_logout_at        timestamptz,
  working_minutes_7d    int not null default 0,
  updated_at            timestamptz not null default now()
);

create table if not exists platform_staff_sessions (
  id           uuid primary key default gen_random_uuid(),
  staff_id     uuid not null references platform_staff(id) on delete cascade,
  user_id      uuid references profiles(id) on delete set null,
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  ip_address   text,
  device       text,
  user_agent   text,
  duration_min int
);

create index if not exists platform_staff_sessions_staff_idx
  on platform_staff_sessions (staff_id, started_at desc);

-- Staff security policy (org-wide + optional per-staff) --------------------
create table if not exists platform_security_policy (
  id                      uuid primary key default gen_random_uuid(),
  scope                   text not null default 'global'
                            check (scope in ('global', 'department', 'staff')),
  department_id           uuid references platform_departments(id) on delete cascade,
  staff_id                uuid references platform_staff(id) on delete cascade,
  require_2fa             boolean not null default true,
  allow_passkeys          boolean not null default true,
  require_device_approval boolean not null default false,
  session_timeout_min     int not null default 480,  -- 8h
  ip_allowlist            text[] not null default '{}',
  ip_blocklist            text[] not null default '{}',
  department_only         boolean not null default false, -- restrict to dept data
  force_logout_on_role_change boolean not null default true,
  updated_at              timestamptz not null default now(),
  updated_by              uuid references profiles(id) on delete set null
);

create unique index if not exists platform_security_policy_global_uidx
  on platform_security_policy ((scope))
  where scope = 'global';

insert into platform_security_policy (scope, require_2fa, allow_passkeys, require_device_approval, session_timeout_min)
select 'global', true, true, false, 480
where not exists (select 1 from platform_security_policy where scope = 'global');

-- Devices ------------------------------------------------------------------
create table if not exists platform_staff_devices (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references platform_staff(id) on delete cascade,
  user_id       uuid references profiles(id) on delete set null,
  device_label  text not null default 'Unknown device',
  device_fingerprint text,
  user_agent    text,
  ip_address    text,
  status        text not null default 'pending'
                  check (status in ('pending', 'approved', 'revoked', 'blocked')),
  last_seen_at  timestamptz not null default now(),
  approved_at   timestamptz,
  approved_by   uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists platform_staff_devices_staff_idx
  on platform_staff_devices (staff_id, status);

-- Approval workflows -------------------------------------------------------
create table if not exists platform_approval_workflows (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique,
  name         text not null,
  description  text not null default '',
  entity_type  text not null,  -- community, business, product, refund, role_change, ...
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists platform_approval_steps (
  id            uuid primary key default gen_random_uuid(),
  workflow_id   uuid not null references platform_approval_workflows(id) on delete cascade,
  step_order    int not null,
  name          text not null,
  required_role_key text,           -- e.g. community_moderator
  required_permission text,         -- e.g. communities.approve
  department_key text,
  created_at    timestamptz not null default now(),
  unique (workflow_id, step_order)
);

create table if not exists platform_approval_requests (
  id             uuid primary key default gen_random_uuid(),
  workflow_id    uuid not null references platform_approval_workflows(id),
  entity_type    text not null,
  entity_id      text not null,
  title          text not null,
  status         text not null default 'pending'
                   check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  current_step   int not null default 1,
  requested_by   uuid references profiles(id) on delete set null,
  payload        jsonb not null default '{}'::jsonb,
  reason         text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  resolved_at    timestamptz
);

create index if not exists platform_approval_requests_status_idx
  on platform_approval_requests (status, created_at desc);

create table if not exists platform_approval_actions (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid not null references platform_approval_requests(id) on delete cascade,
  step_order   int not null,
  actor_id     uuid references profiles(id) on delete set null,
  decision     text not null check (decision in ('approve', 'reject', 'comment')),
  comment      text,
  created_at   timestamptz not null default now()
);

drop trigger if exists platform_approval_requests_updated_at on platform_approval_requests;
create trigger platform_approval_requests_updated_at
  before update on platform_approval_requests
  for each row execute function set_updated_at();

-- Seed example workflow: Community Created → Moderator → Ops Manager -------
insert into platform_approval_workflows (key, name, description, entity_type) values
  ('community_created', 'Community created', 'New communities need moderation then ops sign-off.', 'community'),
  ('business_verification', 'Business verification', 'Business verification dual approval.', 'business'),
  ('refund_issued', 'Refund issued', 'Finance refund approval chain.', 'refund'),
  ('role_changed', 'Role changed', 'Elevated role changes need owner/super review.', 'staff_role'),
  ('subscription_updated', 'Subscription updated', 'Plan changes for enterprise accounts.', 'subscription')
on conflict (key) do update set
  name = excluded.name,
  description = excluded.description;

insert into platform_approval_steps (workflow_id, step_order, name, required_role_key, required_permission)
select w.id, s.step_order, s.name, s.role_key, s.perm
from platform_approval_workflows w
join (values
  ('community_created', 1, 'Community Moderator review', 'community_moderator', 'communities.approve'),
  ('community_created', 2, 'Operations Manager sign-off', 'operations_manager', 'communities.approve'),
  ('business_verification', 1, 'Verification Team', 'verification_team', 'businesses.verify'),
  ('business_verification', 2, 'Operations Manager', 'operations_manager', 'businesses.approve'),
  ('refund_issued', 1, 'Finance Manager', 'finance_manager', 'payments.approve'),
  ('refund_issued', 2, 'Platform Admin', 'platform_admin', 'payments.approve'),
  ('role_changed', 1, 'Super Admin', 'super_admin', 'staff.assign'),
  ('subscription_updated', 1, 'Subscription Manager', 'subscription_manager', 'subscriptions.edit'),
  ('subscription_updated', 2, 'Finance Manager', 'finance_manager', 'subscriptions.approve')
) as s(wf_key, step_order, name, role_key, perm) on w.key = s.wf_key
on conflict (workflow_id, step_order) do update set
  name = excluded.name,
  required_role_key = excluded.required_role_key,
  required_permission = excluded.required_permission;

-- Metrics helpers ----------------------------------------------------------
create or replace function public.bump_staff_metric(
  p_user_id uuid,
  p_field text,
  p_delta int default 1
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  sid uuid;
begin
  select id into sid from platform_staff where user_id = p_user_id and status = 'active' limit 1;
  if sid is null then return; end if;

  insert into platform_staff_metrics (staff_id)
  values (sid)
  on conflict (staff_id) do nothing;

  if p_field = 'tickets_closed' then
    update platform_staff_metrics set tickets_closed = tickets_closed + p_delta, updated_at = now() where staff_id = sid;
  elsif p_field = 'communities_moderated' then
    update platform_staff_metrics set communities_moderated = communities_moderated + p_delta, updated_at = now() where staff_id = sid;
  elsif p_field = 'businesses_approved' then
    update platform_staff_metrics set businesses_approved = businesses_approved + p_delta, updated_at = now() where staff_id = sid;
  elsif p_field = 'courses_published' then
    update platform_staff_metrics set courses_published = courses_published + p_delta, updated_at = now() where staff_id = sid;
  elsif p_field = 'login_count' then
    update platform_staff_metrics
    set login_count = login_count + p_delta, last_login_at = now(), updated_at = now()
    where staff_id = sid;
  end if;

  -- Simple performance score: weighted activity
  update platform_staff_metrics
  set performance_score = least(100, (
    tickets_closed * 2
    + communities_moderated * 3
    + businesses_approved * 4
    + courses_published * 5
    + least(login_count, 30)
  )::numeric / 2.0),
  updated_at = now()
  where staff_id = sid;
end;
$$;

create or replace function public.record_staff_login(
  p_ip text default null,
  p_device text default null,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  sid uuid;
  sess uuid;
begin
  if caller is null then return null; end if;
  select id into sid from platform_staff where user_id = caller and status = 'active' limit 1;
  if sid is null then return null; end if;

  insert into platform_staff_metrics (staff_id, login_count, last_login_at)
  values (sid, 1, now())
  on conflict (staff_id) do update set
    login_count = platform_staff_metrics.login_count + 1,
    last_login_at = now(),
    updated_at = now();

  update platform_staff set last_login_at = now(), last_active_at = now() where id = sid;

  insert into platform_staff_sessions (staff_id, user_id, ip_address, device, user_agent)
  values (sid, caller, p_ip, p_device, p_user_agent)
  returning id into sess;

  perform public.write_audit_log(
    'staff.login',
    'session',
    sess::text,
    jsonb_build_object('event', 'login'),
    null, null, null, p_ip, p_device, p_user_agent, '/admin'
  );

  return sess;
end;
$$;

create or replace function public.record_staff_logout(p_session_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  sid uuid;
  started timestamptz;
  mins int;
begin
  if caller is null then return; end if;
  select id into sid from platform_staff where user_id = caller limit 1;
  if sid is null then return; end if;

  if p_session_id is not null then
    select started_at into started from platform_staff_sessions where id = p_session_id and staff_id = sid;
    mins := greatest(0, extract(epoch from (now() - coalesce(started, now())))::int / 60);
    update platform_staff_sessions
    set ended_at = now(), duration_min = mins
    where id = p_session_id;
  else
    update platform_staff_sessions
    set ended_at = now(),
        duration_min = greatest(0, extract(epoch from (now() - started_at))::int / 60)
    where staff_id = sid and ended_at is null;
    select coalesce(sum(duration_min), 0) into mins
    from platform_staff_sessions
    where staff_id = sid and started_at > now() - interval '7 days';
  end if;

  insert into platform_staff_metrics (staff_id, last_logout_at, working_minutes_7d)
  values (sid, now(), coalesce(mins, 0))
  on conflict (staff_id) do update set
    last_logout_at = now(),
    total_session_minutes = platform_staff_metrics.total_session_minutes + coalesce(mins, 0),
    working_minutes_7d = coalesce(mins, platform_staff_metrics.working_minutes_7d),
    updated_at = now();
end;
$$;

-- Approval request actions -------------------------------------------------
create or replace function public.submit_approval_request(
  p_workflow_key text,
  p_entity_type text,
  p_entity_id text,
  p_title text,
  p_payload jsonb default '{}'::jsonb,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  wid uuid;
  rid uuid;
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Not authenticated'; end if;
  select id into wid from platform_approval_workflows where key = p_workflow_key and active limit 1;
  if wid is null then raise exception 'Unknown workflow'; end if;

  insert into platform_approval_requests (
    workflow_id, entity_type, entity_id, title, requested_by, payload, reason
  ) values (
    wid, p_entity_type, p_entity_id, p_title, caller, coalesce(p_payload, '{}'::jsonb), p_reason
  ) returning id into rid;

  perform public.write_audit_log(
    'approval.submitted',
    p_entity_type,
    p_entity_id,
    jsonb_build_object('workflow', p_workflow_key, 'request_id', rid),
    null, p_payload, p_reason, null, null, null, '/admin/staff'
  );

  return rid;
end;
$$;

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

  select * into req from platform_approval_requests where id = p_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if req.status <> 'pending' then raise exception 'Request is not pending'; end if;

  select * into step
  from platform_approval_steps
  where workflow_id = req.workflow_id and step_order = req.current_step;

  if step.required_permission is not null
     and not public.has_platform_permission(step.required_permission, caller) then
    -- allow matching role key as alternate
    select r.key into role_key
    from platform_staff s
    join platform_roles r on r.id = s.role_id
    where s.user_id = caller and s.status = 'active'
    order by r.rank desc limit 1;

    if step.required_role_key is not null
       and role_key is distinct from step.required_role_key
       and role_key not in ('platform_owner', 'super_admin', 'platform_admin') then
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

grant execute on function public.bump_staff_metric(uuid, text, int) to authenticated;
grant execute on function public.record_staff_login(text, text, text) to authenticated;
grant execute on function public.record_staff_logout(uuid) to authenticated;
grant execute on function public.submit_approval_request(text, text, text, text, jsonb, text) to authenticated;
grant execute on function public.decide_approval(uuid, text, text) to authenticated;

-- RLS ----------------------------------------------------------------------
alter table platform_staff_metrics enable row level security;
alter table platform_staff_sessions enable row level security;
alter table platform_security_policy enable row level security;
alter table platform_staff_devices enable row level security;
alter table platform_approval_workflows enable row level security;
alter table platform_approval_steps enable row level security;
alter table platform_approval_requests enable row level security;
alter table platform_approval_actions enable row level security;

create policy p_staff_metrics_read on platform_staff_metrics for select to authenticated
  using (public.is_platform_staff());
create policy p_staff_metrics_write on platform_staff_metrics for all to authenticated
  using (public.has_platform_permission('staff.write') or public.has_platform_permission('analytics.view'))
  with check (public.has_platform_permission('staff.write') or public.has_platform_permission('analytics.view'));

create policy p_staff_sessions_read on platform_staff_sessions for select to authenticated
  using (public.is_platform_staff());
create policy p_staff_sessions_write on platform_staff_sessions for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

create policy p_security_policy_read on platform_security_policy for select to authenticated
  using (public.is_platform_staff());
create policy p_security_policy_write on platform_security_policy for all to authenticated
  using (public.has_platform_permission('security.configure') or public.has_platform_permission('security.write'))
  with check (public.has_platform_permission('security.configure') or public.has_platform_permission('security.write'));

create policy p_staff_devices_read on platform_staff_devices for select to authenticated
  using (public.is_platform_staff());
create policy p_staff_devices_write on platform_staff_devices for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

create policy p_approval_wf_read on platform_approval_workflows for select to authenticated
  using (public.is_platform_staff());
create policy p_approval_steps_read on platform_approval_steps for select to authenticated
  using (public.is_platform_staff());
create policy p_approval_req_read on platform_approval_requests for select to authenticated
  using (public.is_platform_staff());
create policy p_approval_req_write on platform_approval_requests for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());
create policy p_approval_act_read on platform_approval_actions for select to authenticated
  using (public.is_platform_staff());
create policy p_approval_act_write on platform_approval_actions for all to authenticated
  using (public.is_platform_staff())
  with check (public.is_platform_staff());

grant select, insert, update, delete on
  platform_staff_metrics,
  platform_staff_sessions,
  platform_security_policy,
  platform_staff_devices,
  platform_approval_workflows,
  platform_approval_steps,
  platform_approval_requests,
  platform_approval_actions
to authenticated;

-- Ensure audit insert still works with new columns
drop policy if exists p_audit_logs_staff_insert on audit_logs;
create policy p_audit_logs_staff_insert on audit_logs
  for insert to authenticated
  with check (public.is_platform_staff() and (actor_id is null or actor_id = auth.uid()));

drop policy if exists p_audit_logs_staff_update on audit_logs;
create policy p_audit_logs_staff_update on audit_logs
  for update to authenticated
  using (public.has_platform_permission('audit.configure') or public.has_platform_permission('security.write'))
  with check (public.has_platform_permission('audit.configure') or public.has_platform_permission('security.write'));
