"use client";

/**
 * Staff analytics, enriched audit, security policy, devices, approval workflows.
 * Spec §16–20.
 */

import { supabase } from "@/lib/supabase/client";

const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type StaffMetrics = {
  staffId: string;
  loginCount: number;
  totalSessionMinutes: number;
  ticketsClosed: number;
  communitiesModerated: number;
  businessesApproved: number;
  coursesPublished: number;
  avgResponseSeconds: number;
  performanceScore: number;
  lastLoginAt: string | null;
  lastLogoutAt: string | null;
  workingMinutes7d: number;
};

export type EnrichedAudit = {
  id: string;
  action: string;
  subjectType: string | null;
  subjectId: string | null;
  meta: Record<string, unknown> | null;
  oldValue: unknown;
  newValue: unknown;
  reason: string | null;
  ipAddress: string | null;
  device: string | null;
  userAgent: string | null;
  locationPath: string | null;
  rolledBack: boolean;
  rollbackOf: string | null;
  createdAt: string;
  actorId: string | null;
  actorName?: string;
};

export type SecurityPolicy = {
  id: string;
  scope: string;
  require2fa: boolean;
  allowPasskeys: boolean;
  requireDeviceApproval: boolean;
  sessionTimeoutMin: number;
  ipAllowlist: string[];
  ipBlocklist: string[];
  departmentOnly: boolean;
  forceLogoutOnRoleChange: boolean;
};

export type StaffDevice = {
  id: string;
  staffId: string;
  deviceLabel: string;
  status: "pending" | "approved" | "revoked" | "blocked";
  ipAddress: string | null;
  userAgent: string | null;
  lastSeenAt: string;
  createdAt: string;
};

export type ApprovalWorkflow = {
  id: string;
  key: string;
  name: string;
  description: string;
  entityType: string;
  active: boolean;
  steps: ApprovalStep[];
};

export type ApprovalStep = {
  id: string;
  stepOrder: number;
  name: string;
  requiredRoleKey: string | null;
  requiredPermission: string | null;
};

export type ApprovalRequest = {
  id: string;
  workflowId: string;
  entityType: string;
  entityId: string;
  title: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  currentStep: number;
  requestedBy: string | null;
  payload: Record<string, unknown>;
  reason: string | null;
  createdAt: string;
  resolvedAt: string | null;
  workflowName?: string;
  requesterName?: string;
};

/** Named product actions — everything logged (§16). */
export const AUDIT_ACTIONS = {
  userViewed: "User Viewed",
  businessEdited: "Business Edited",
  communityApproved: "Community Approved",
  refundIssued: "Refund Issued",
  subscriptionUpdated: "Subscription Updated",
  roleChanged: "Role Changed",
} as const;

function browserDevice(): { device: string; userAgent: string } {
  if (typeof navigator === "undefined") return { device: "server", userAgent: "" };
  const ua = navigator.userAgent;
  let device = "Browser";
  if (/Mobile|Android|iPhone/i.test(ua)) device = "Mobile";
  else if (/Windows/i.test(ua)) device = "Windows";
  else if (/Mac/i.test(ua)) device = "Mac";
  else if (/Linux/i.test(ua)) device = "Linux";
  return { device, userAgent: ua };
}

export async function logAuditEvent(input: {
  action: string;
  subjectType?: string;
  subjectId?: string;
  meta?: Record<string, unknown>;
  oldValue?: unknown;
  newValue?: unknown;
  reason?: string;
  locationPath?: string;
  ipAddress?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { device, userAgent } = browserDevice();
  try {
    const { data, error } = await supabase.rpc("write_audit_log", {
      p_action: input.action,
      p_subject_type: input.subjectType ?? null,
      p_subject_id: input.subjectId ?? null,
      p_meta: input.meta ?? {},
      p_old_value: input.oldValue ?? null,
      p_new_value: input.newValue ?? null,
      p_reason: input.reason ?? null,
      p_ip: input.ipAddress ?? null,
      p_device: device,
      p_user_agent: userAgent,
      p_location_path: input.locationPath ?? (typeof window !== "undefined" ? window.location.pathname : null),
    });
    if (error) {
      // Fallback plain insert
      const { data: user } = await supabase.auth.getUser();
      const { data: row, error: e2 } = await supabase
        .from("audit_logs")
        .insert({
          actor_id: user.user?.id,
          action: input.action,
          subject_type: input.subjectType,
          subject_id: input.subjectId,
          meta: input.meta ?? {},
          old_value: input.oldValue ?? null,
          new_value: input.newValue ?? null,
          reason: input.reason ?? null,
          device,
          user_agent: userAgent,
          location_path: input.locationPath ?? null,
        })
        .select("id")
        .maybeSingle();
      if (e2) return { ok: false, error: e2.message };
      return { ok: true, id: row?.id as string };
    }
    return { ok: true, id: data as string };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Audit failed" };
  }
}

export async function listEnrichedAudit(limit = 100): Promise<EnrichedAudit[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("audit_logs")
    .select(
      "id, action, subject_type, subject_id, meta, old_value, new_value, reason, ip_address, device, user_agent, location_path, rolled_back, rollback_of, created_at, actor_id",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];

  const actorIds = [...new Set(data.map((r) => r.actor_id as string | null).filter(Boolean))] as string[];
  const names: Record<string, string> = {};
  if (actorIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, name").in("id", actorIds);
    for (const p of profs ?? []) {
      names[s((p as { id: string }).id)] = s((p as { name: string }).name, "Staff");
    }
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      action: s(row.action),
      subjectType: s(row.subject_type) || null,
      subjectId: s(row.subject_id) || null,
      meta: (row.meta as Record<string, unknown>) ?? null,
      oldValue: row.old_value ?? null,
      newValue: row.new_value ?? null,
      reason: s(row.reason) || null,
      ipAddress: s(row.ip_address) || null,
      device: s(row.device) || null,
      userAgent: s(row.user_agent) || null,
      locationPath: s(row.location_path) || null,
      rolledBack: row.rolled_back === true,
      rollbackOf: s(row.rollback_of) || null,
      createdAt: s(row.created_at),
      actorId: s(row.actor_id) || null,
      actorName: row.actor_id ? names[s(row.actor_id)] : undefined,
    };
  });
}

export async function rollbackAudit(
  auditId: string,
  reason = "Rollback",
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.rpc("rollback_audit_log", {
    p_audit_id: auditId,
    p_reason: reason,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listStaffMetrics(): Promise<StaffMetrics[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("platform_staff_metrics").select("*");
  if (error || !data) return [];
  return data.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      staffId: s(row.staff_id),
      loginCount: n(row.login_count),
      totalSessionMinutes: n(row.total_session_minutes),
      ticketsClosed: n(row.tickets_closed),
      communitiesModerated: n(row.communities_moderated),
      businessesApproved: n(row.businesses_approved),
      coursesPublished: n(row.courses_published),
      avgResponseSeconds: n(row.avg_response_seconds),
      performanceScore: n(row.performance_score),
      lastLoginAt: s(row.last_login_at) || null,
      lastLogoutAt: s(row.last_logout_at) || null,
      workingMinutes7d: n(row.working_minutes_7d),
    };
  });
}

export async function recordStaffLoginSession(): Promise<string | null> {
  if (!supabase) return null;
  const { device, userAgent } = browserDevice();
  const { data, error } = await supabase.rpc("record_staff_login", {
    p_ip: null,
    p_device: device,
    p_user_agent: userAgent,
  });
  if (error) return null;
  return (data as string) ?? null;
}

export async function getSecurityPolicy(): Promise<SecurityPolicy | null> {
  if (!supabase) return null;
  const { data } = await supabase
    .from("platform_security_policy")
    .select("*")
    .eq("scope", "global")
    .maybeSingle();
  if (!data) return null;
  const r = data as Record<string, unknown>;
  return {
    id: s(r.id),
    scope: s(r.scope, "global"),
    require2fa: r.require_2fa === true,
    allowPasskeys: r.allow_passkeys !== false,
    requireDeviceApproval: r.require_device_approval === true,
    sessionTimeoutMin: n(r.session_timeout_min) || 480,
    ipAllowlist: Array.isArray(r.ip_allowlist) ? (r.ip_allowlist as string[]) : [],
    ipBlocklist: Array.isArray(r.ip_blocklist) ? (r.ip_blocklist as string[]) : [],
    departmentOnly: r.department_only === true,
    forceLogoutOnRoleChange: r.force_logout_on_role_change !== false,
  };
}

export async function updateSecurityPolicy(
  patch: Partial<SecurityPolicy>,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const existing = await getSecurityPolicy();
  const body = {
    require_2fa: patch.require2fa ?? existing?.require2fa ?? true,
    allow_passkeys: patch.allowPasskeys ?? existing?.allowPasskeys ?? true,
    require_device_approval: patch.requireDeviceApproval ?? existing?.requireDeviceApproval ?? false,
    session_timeout_min: patch.sessionTimeoutMin ?? existing?.sessionTimeoutMin ?? 480,
    ip_allowlist: patch.ipAllowlist ?? existing?.ipAllowlist ?? [],
    ip_blocklist: patch.ipBlocklist ?? existing?.ipBlocklist ?? [],
    department_only: patch.departmentOnly ?? existing?.departmentOnly ?? false,
    force_logout_on_role_change:
      patch.forceLogoutOnRoleChange ?? existing?.forceLogoutOnRoleChange ?? true,
    updated_at: new Date().toISOString(),
  };

  let error;
  if (existing?.id) {
    ({ error } = await supabase.from("platform_security_policy").update(body).eq("id", existing.id));
  } else {
    ({ error } = await supabase.from("platform_security_policy").insert({ scope: "global", ...body }));
  }
  if (error) return { ok: false, error: error.message };

  await logAuditEvent({
    action: "security.policy_updated",
    subjectType: "platform_security_policy",
    subjectId: existing?.id ?? "global",
    oldValue: existing,
    newValue: body,
    locationPath: "/admin/staff",
  });
  return { ok: true };
}

export async function listStaffDevices(): Promise<StaffDevice[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_staff_devices")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !data) return [];
  return data.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      staffId: s(row.staff_id),
      deviceLabel: s(row.device_label, "Unknown"),
      status: s(row.status, "pending") as StaffDevice["status"],
      ipAddress: s(row.ip_address) || null,
      userAgent: s(row.user_agent) || null,
      lastSeenAt: s(row.last_seen_at),
      createdAt: s(row.created_at),
    };
  });
}

export async function setDeviceStatus(
  deviceId: string,
  status: StaffDevice["status"],
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: user } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("platform_staff_devices")
    .update({
      status,
      approved_at: status === "approved" ? new Date().toISOString() : null,
      approved_by: user.user?.id ?? null,
    })
    .eq("id", deviceId);
  if (error) return { ok: false, error: error.message };
  await logAuditEvent({
    action: "security.device_" + status,
    subjectType: "platform_staff_devices",
    subjectId: deviceId,
    newValue: { status },
  });
  return { ok: true };
}

export async function registerCurrentDevice(staffId: string): Promise<void> {
  if (!supabase || !staffId) return;
  const { device, userAgent } = browserDevice();
  const fingerprint = btoa(userAgent).slice(0, 64);
  const { data: existing } = await supabase
    .from("platform_staff_devices")
    .select("id")
    .eq("staff_id", staffId)
    .eq("device_fingerprint", fingerprint)
    .maybeSingle();
  if (existing?.id) {
    await supabase
      .from("platform_staff_devices")
      .update({ last_seen_at: new Date().toISOString(), user_agent: userAgent })
      .eq("id", existing.id);
    return;
  }
  const { data: user } = await supabase.auth.getUser();
  await supabase.from("platform_staff_devices").insert({
    staff_id: staffId,
    user_id: user.user?.id,
    device_label: device,
    device_fingerprint: fingerprint,
    user_agent: userAgent,
    status: "pending",
  });
}

export async function listApprovalWorkflows(): Promise<ApprovalWorkflow[]> {
  if (!supabase) return [];
  const { data: wfs } = await supabase.from("platform_approval_workflows").select("*").order("name");
  const { data: steps } = await supabase
    .from("platform_approval_steps")
    .select("*")
    .order("step_order");
  return (wfs ?? []).map((w) => {
    const row = w as Record<string, unknown>;
    const id = s(row.id);
    return {
      id,
      key: s(row.key),
      name: s(row.name),
      description: s(row.description),
      entityType: s(row.entity_type),
      active: row.active !== false,
      steps: (steps ?? [])
        .filter((st) => s((st as { workflow_id: string }).workflow_id) === id)
        .map((st) => {
          const srow = st as Record<string, unknown>;
          return {
            id: s(srow.id),
            stepOrder: n(srow.step_order),
            name: s(srow.name),
            requiredRoleKey: s(srow.required_role_key) || null,
            requiredPermission: s(srow.required_permission) || null,
          };
        }),
    };
  });
}

export async function listApprovalRequests(
  status?: "pending" | "approved" | "rejected",
): Promise<ApprovalRequest[]> {
  if (!supabase) return [];
  let q = supabase
    .from("platform_approval_requests")
    .select("*, workflow:platform_approval_workflows(name)")
    .order("created_at", { ascending: false })
    .limit(80);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error || !data) return [];

  const requesterIds = [
    ...new Set(data.map((r) => r.requested_by as string | null).filter(Boolean)),
  ] as string[];
  const names: Record<string, string> = {};
  if (requesterIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, name").in("id", requesterIds);
    for (const p of profs ?? []) {
      names[s((p as { id: string }).id)] = s((p as { name: string }).name);
    }
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const wf = row.workflow as { name?: string } | { name?: string }[] | null;
    const wfName = Array.isArray(wf) ? wf[0]?.name : wf?.name;
    return {
      id: s(row.id),
      workflowId: s(row.workflow_id),
      entityType: s(row.entity_type),
      entityId: s(row.entity_id),
      title: s(row.title),
      status: s(row.status, "pending") as ApprovalRequest["status"],
      currentStep: n(row.current_step) || 1,
      requestedBy: s(row.requested_by) || null,
      payload: (row.payload as Record<string, unknown>) ?? {},
      reason: s(row.reason) || null,
      createdAt: s(row.created_at),
      resolvedAt: s(row.resolved_at) || null,
      workflowName: wfName,
      requesterName: row.requested_by ? names[s(row.requested_by)] : undefined,
    };
  });
}

export async function submitApproval(input: {
  workflowKey: string;
  entityType: string;
  entityId: string;
  title: string;
  payload?: Record<string, unknown>;
  reason?: string;
}): Promise<{ ok: boolean; error?: string; id?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("submit_approval_request", {
    p_workflow_key: input.workflowKey,
    p_entity_type: input.entityType,
    p_entity_id: input.entityId,
    p_title: input.title,
    p_payload: input.payload ?? {},
    p_reason: input.reason ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: data as string };
}

export async function decideApproval(
  requestId: string,
  decision: "approve" | "reject",
  comment?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.rpc("decide_approval", {
    p_request_id: requestId,
    p_decision: decision,
    p_comment: comment ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export function formatMinutes(m: number): string {
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}
