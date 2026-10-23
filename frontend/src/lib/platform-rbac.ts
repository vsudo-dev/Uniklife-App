"use client";

/**
 * Platform staff RBAC — full V3 model.
 * Roles, departments, teams, granular permissions, custom role builder.
 */

import { supabase } from "@/lib/supabase/client";
import { SITE_ORIGIN } from "@/lib/site";

export type StaffStatus = "active" | "invited" | "suspended" | "revoked";

export type PlatformRole = {
  id: string;
  key: string;
  name: string;
  description: string;
  rank: number;
  isSystem: boolean;
  isTemplate: boolean;
  isCustom: boolean;
  templateKey?: string | null;
  icon?: string;
  color?: string;
  defaultDashboard?: string;
  departmentId?: string | null;
  restrictions?: Record<string, unknown>;
};

export type PlatformPermission = {
  id: string;
  key: string;
  name: string;
  description: string;
  groupKey: string;
  /** Irreversible, exfiltrating or privilege-altering — deletes, exports,
      configure, ownership transfer, refunds, bans, credential resets. These
      are deliberately excluded from permission-group bundles (migration
      0223), so they can only be granted by ticking them one at a time. */
  isDangerous: boolean;
};

export type PermissionGroup = {
  id: string;
  key: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  sortOrder: number;
  permissionKeys?: string[];
};

export type Department = {
  id: string;
  key: string;
  name: string;
  description: string;
  sortOrder: number;
};

export type PlatformTeam = {
  id: string;
  key: string;
  name: string;
  description: string;
  departmentId: string | null;
  isSystem: boolean;
  memberCount?: number;
};

export type StaffMember = {
  id: string;
  userId: string | null;
  roleId: string;
  status: StaffStatus;
  invitedEmail: string | null;
  notes: string;
  createdAt: string;
  lastActiveAt: string | null;
  lastLoginAt: string | null;
  employeeId: string | null;
  fullName: string | null;
  phone: string | null;
  photoUrl: string | null;
  designation: string | null;
  departmentId: string | null;
  managerStaffId: string | null;
  location: string | null;
  role?: PlatformRole;
  department?: Department | null;
  profile?: { id: string; name: string; email: string; avatarUrl?: string } | null;
  teamIds?: string[];
};

export type StaffAccess = {
  ok: boolean;
  loading: boolean;
  staff: StaffMember | null;
  role: PlatformRole | null;
  permissions: Set<string>;
  error?: string;
};

export type AuditEntry = {
  id: string;
  action: string;
  subjectType: string | null;
  subjectId: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
  actorId: string | null;
  actorName?: string;
};

/**
 * Admin nav slug → permission required to see the section.
 *
 * Every current section has tabs, so this is only the fail-closed default for a
 * tab missing from SLUG_TAB_PERMISSIONS, and for "" (Overview).
 */
export const SLUG_PERMISSION: Record<string, string> = {
  "": "overview.read",
};

/**
 * Tab → permission, for every admin section.
 *
 * Merging screens is a navigation change and must not become an access change.
 * The permission stays attached to the TAB, not the page: a section opens for
 * anyone holding any of its tabs' permissions, and then shows only the tabs
 * they actually hold. Staff & roles (staff.view), Auth policy (security.view)
 * and the Audit log (audit.view) sit in different sections AND stay three
 * separate grants — migrations 0219-0223 exist to keep them apart.
 *
 * This lives here rather than beside the labels in `components/admin/nav.ts`
 * because it is access control, and because `canAccessAdminSlug` has to agree
 * with the tab strip. One table, both readers. A tab missing here fails closed.
 */
export const SLUG_TAB_PERMISSIONS: Record<string, Record<string, string>> = {
  "": { overview: "overview.read", analytics: "analytics.view", reports: "reports.view" },
  /* Batches & plans is read with the same permission as the member list; every change
     goes through admin-ops, which still demands users.write. */
  people: { members: "users.view", batches: "users.view", programmes: "users.view", staff: "staff.view", crm: "crm.view" },
  /* Groups and channels are community management by another name — the same
     people run both, so they share a permission. */
  community: {
    communities: "communities.view",
    groups: "communities.view",
    moderation: "moderation.view",
    support: "support.view",
  },
  business: { businesses: "businesses.view", "district-icons": "businesses.view" },
  /* Progression holds XP rewards (learning) and the Level matrix; the matrix is
     additionally gated on settings.view inside the tab, as it was before. */
  learning: {
    courses: "learning.view",
    progression: "learning.view",
    tracker: "learning.view",
    events: "events.view",
  },
  content: { cms: "content.view", showcase: "content.view", seo: "content.view" },
  /* One permission per tab. Providers and WhatsApp/SMS templates used to be
     reachable with notifications.view, and so were email templates through an
     embedded copy — now every configuration tab is communications.read and only
     sending is notifications.view. */
  communications: {
    providers: "communications.read",
    email: "communications.read",
    templates: "communications.read",
    send: "notifications.view",
  },
  money: { gateways: "finance.view_revenue", affiliate: "finance.view_revenue", payments: "finance.view_revenue" },
  platform: {
    branding: "settings.view",
    mobile: "settings.view",
    analytics: "settings.view",
    flags: "settings.view",
    ai: "ai.view",
    storage: "settings.view",
    database: "settings.view",
    api: "api.view",
    sync: "api.view",
    automations: "api.view",
  },
  security: { auth: "security.view", devices: "security.view", audit: "audit.view" },
};

/** Every permission that can open a section: one, or one per tab. */
export function slugPermissions(slug: string): string[] {
  const tabs = SLUG_TAB_PERMISSIONS[slug];
  if (tabs) return Array.from(new Set(Object.values(tabs)));
  return [SLUG_PERMISSION[slug] ?? "overview.read"];
}

/** Permission actions shown in matrix / role builder. */
export const PERMISSION_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "reject",
  "suspend",
  "restore",
  "export",
  "import",
  "assign",
  "transfer",
  "verify",
  "publish",
  "archive",
  "feature",
  "moderate",
  "audit",
  "configure",
] as const;

export const PERMISSION_CATEGORIES = [
  "dashboard",
  "users",
  "businesses",
  "communities",
  "learning",
  "events",
  "crm",
  "subscriptions",
  "payments",
  "analytics",
  "reports",
  "notifications",
  "support",
  "content",
  "media",
  "ai",
  "settings",
  "audit",
  "security",
  "api",
  "staff",
  "moderation",
] as const;

export const ROLE_TEMPLATES = [
  { key: "super_admin", label: "Super Admin" },
  { key: "platform_admin", label: "Platform Admin" },
  { key: "support", label: "Support" },
  { key: "community", label: "Community" },
  { key: "learning", label: "Learning" },
  { key: "finance", label: "Finance" },
  { key: "analytics", label: "Analytics" },
  { key: "developer", label: "Developer" },
  { key: "read_only", label: "Read Only" },
  { key: "custom", label: "Custom" },
] as const;

export const BOOTSTRAP_OWNER_EMAIL = "unikbizpro@gmail.com";

const s = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

function mapRole(r: Record<string, unknown>): PlatformRole {
  return {
    id: s(r.id),
    key: s(r.key),
    name: s(r.name),
    description: s(r.description),
    rank: typeof r.rank === "number" ? r.rank : Number(r.rank) || 0,
    isSystem: r.is_system === true,
    isTemplate: r.is_template === true,
    isCustom: r.is_custom === true,
    templateKey: s(r.template_key) || null,
    icon: s(r.icon, "shield"),
    color: s(r.color, "#2563EB"),
    defaultDashboard: s(r.default_dashboard, "/admin"),
    departmentId: s(r.department_id) || null,
    restrictions:
      r.restrictions && typeof r.restrictions === "object"
        ? (r.restrictions as Record<string, unknown>)
        : {},
  };
}

function mapPerm(r: Record<string, unknown>): PlatformPermission {
  return {
    id: s(r.id),
    key: s(r.key),
    name: s(r.name),
    description: s(r.description),
    groupKey: s(r.group_key, "general"),
    isDangerous: r.is_dangerous === true,
  };
}

function mapDept(r: Record<string, unknown>): Department {
  return {
    id: s(r.id),
    key: s(r.key),
    name: s(r.name),
    description: s(r.description),
    sortOrder: typeof r.sort_order === "number" ? r.sort_order : 0,
  };
}

function mapStaff(row: Record<string, unknown>, extras?: Partial<StaffMember>): StaffMember {
  const roleRaw = row.role as Record<string, unknown> | Record<string, unknown>[] | null | undefined;
  const roleObj = Array.isArray(roleRaw) ? roleRaw[0] : roleRaw;
  const deptRaw = row.department as Record<string, unknown> | Record<string, unknown>[] | null | undefined;
  const deptObj = Array.isArray(deptRaw) ? deptRaw[0] : deptRaw;
  return {
    id: s(row.id),
    userId: s(row.user_id) || null,
    roleId: s(row.role_id),
    status: s(row.status, "active") as StaffStatus,
    invitedEmail: s(row.invited_email) || null,
    notes: s(row.notes),
    createdAt: s(row.created_at),
    lastActiveAt: s(row.last_active_at) || null,
    lastLoginAt: s(row.last_login_at) || null,
    employeeId: s(row.employee_id) || null,
    fullName: s(row.full_name) || null,
    phone: s(row.phone) || null,
    photoUrl: s(row.photo_url) || null,
    designation: s(row.designation) || null,
    departmentId: s(row.department_id) || null,
    managerStaffId: s(row.manager_staff_id) || null,
    location: s(row.location) || null,
    role: roleObj ? mapRole(roleObj) : undefined,
    department: deptObj ? mapDept(deptObj) : null,
    ...extras,
  };
}

/** The alias `has_platform_permission()` computes for a key: read↔view,
    write→edit. Returns "" when a key has no alias. */
function aliasOf(key: string): string {
  if (key.endsWith(".read")) return key.replace(/\.read$/, ".view");
  if (key.endsWith(".view")) return key.replace(/\.view$/, ".read");
  if (key.endsWith(".write")) return key.replace(/\.write$/, ".edit");
  if (key.endsWith(".edit")) return key.replace(/\.edit$/, ".write");
  return "";
}

export function hasPermission(perms: Set<string> | string[] | undefined, key: string): boolean {
  if (!perms) return false;
  const has = (k: string) => (perms instanceof Set ? perms.has(k) : perms.includes(k));
  if (has("*")) return true;
  if (has(key)) return true;
  // Aliases used by nav
  if (key.endsWith(".view") && has(key.replace(/\.view$/, ".read"))) return true;
  if (key.endsWith(".read") && has(key.replace(/\.read$/, ".view"))) return true;
  if (key.endsWith(".edit") && has(key.replace(/\.edit$/, ".write"))) return true;
  if (key.endsWith(".write") && has(key.replace(/\.write$/, ".edit"))) return true;
  // Finance aliases
  if (key === "finance.view_revenue" && (has("payments.view") || has("finance.read"))) return true;
  if (key === "payments.view" && has("finance.view_revenue")) return true;
  return false;
}

export function canAccessAdminSlug(slug: string, perms: Set<string>): boolean {
  if (hasPermission(perms, "*")) return true;
  if (!hasPermission(perms, "admin.access")) return false;
  // Any one of a merged section's tab permissions opens it; the tab strip then
  // filters to what is actually held.
  return slugPermissions(slug).some((need) => hasPermission(perms, need));
}

export async function fetchMyStaffAccess(userId?: string | null): Promise<StaffAccess> {
  const empty: StaffAccess = { ok: false, loading: false, staff: null, role: null, permissions: new Set() };
  if (!supabase) {
    return {
      ok: true,
      loading: false,
      staff: null,
      role: {
        id: "local",
        key: "platform_owner",
        name: "Platform Owner",
        description: "Local dev",
        rank: 100,
        isSystem: true,
        isTemplate: true,
        isCustom: false,
      },
      permissions: new Set(["*"]),
    };
  }

  try {
    let uid = userId;
    let email: string | null = null;
    if (!uid) {
      const { data } = await supabase.auth.getUser();
      uid = data.user?.id ?? null;
      email = data.user?.email ?? null;
    } else {
      const { data } = await supabase.auth.getUser();
      if (data.user?.id === uid) email = data.user.email ?? null;
    }
    if (!uid) return { ...empty, error: "Not signed in" };

    const { data: isStaff } = await supabase.rpc("is_platform_staff", { uid });
    if (!isStaff) {
      if (email && email.toLowerCase() === BOOTSTRAP_OWNER_EMAIL) {
        await ensureBootstrapOwner(uid, email);
        const { data: again } = await supabase.rpc("is_platform_staff", { uid });
        if (!again) return { ...empty, error: "Not platform staff" };
      } else {
        return { ...empty, error: "Not platform staff" };
      }
    }

    void supabase
      .from("platform_staff")
      .update({
        last_active_at: new Date().toISOString(),
        last_login_at: new Date().toISOString(),
      })
      .eq("user_id", uid)
      .eq("status", "active");

    let staffQuery = supabase
      .from("platform_staff")
      .select(
        "*, role:platform_roles(*), department:platform_departments(*)",
      )
      .eq("status", "active")
      .limit(1);
    if (email) {
      staffQuery = staffQuery.or(`user_id.eq.${uid},invited_email.eq.${email.toLowerCase()}`);
    } else {
      staffQuery = staffQuery.eq("user_id", uid);
    }
    const { data: staffRows, error: staffErr } = await staffQuery;

    const row = (staffRows?.[0] ?? null) as Record<string, unknown> | null;
    let role: PlatformRole | null = null;
    let staff: StaffMember | null = null;
    const permissions = new Set<string>();

    if (row) {
      staff = mapStaff(row);
      role = staff.role ?? null;

      if (role && (role.key === "platform_owner" || role.key === "super_admin")) {
        const { data: allPerms } = await supabase.from("platform_permissions").select("key");
        for (const p of allPerms ?? []) permissions.add(s((p as { key: string }).key));
        permissions.add("admin.access");
      } else if (role) {
        const { data: rp } = await supabase
          .from("platform_role_permissions")
          .select("permission:platform_permissions(key)")
          .eq("role_id", role.id);
        for (const item of rp ?? []) {
          const perm = (item as { permission?: { key?: string } | { key?: string }[] }).permission;
          const key = Array.isArray(perm) ? perm[0]?.key : perm?.key;
          if (key) permissions.add(key);
        }
        const { data: ov } = await supabase
          .from("platform_staff_permission_overrides")
          .select("effect, permission:platform_permissions(key)")
          .eq("staff_id", staff.id);
        for (const item of ov ?? []) {
          const o = item as {
            effect: string;
            permission?: { key?: string } | { key?: string }[];
          };
          const perm = o.permission;
          const key = Array.isArray(perm) ? perm[0]?.key : perm?.key;
          if (!key) continue;
          if (o.effect === "deny") {
            /* Drop the alias too, or the deny is cosmetic. hasPermission()
               treats .read/.view and .write/.edit as interchangeable, and
               has_platform_permission() applies the same aliasing inside its
               deny check — so removing only the exact key leaves the alias
               in the set, the console keeps rendering the control, and the
               click fails against RLS. Mirror the SQL. */
            permissions.delete(key);
            permissions.delete(aliasOf(key));
          } else if (o.effect === "grant") {
            permissions.add(key);
          }
        }
      }
    }

    const { data: accessOk } = await supabase.rpc("has_platform_permission", {
      perm: "admin.access",
      uid,
    });
    if (!accessOk && permissions.size === 0) {
      return { ...empty, error: staffErr?.message || "No admin.access" };
    }
    if (accessOk) permissions.add("admin.access");

    return { ok: true, loading: false, staff, role, permissions };
  } catch (e) {
    return { ...empty, error: e instanceof Error ? e.message : "RBAC load failed" };
  }
}

async function ensureBootstrapOwner(_userId: string, email: string) {
  if (!supabase) return;
  if (email.toLowerCase() !== BOOTSTRAP_OWNER_EMAIL) return;
  try {
    await supabase.rpc("claim_platform_owner_bootstrap");
  } catch {
    /* migration not applied */
  }
}

export async function listRoles(): Promise<PlatformRole[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_roles")
    .select("*")
    .order("rank", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => mapRole(r as Record<string, unknown>));
}

export async function listPermissions(): Promise<PlatformPermission[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_permissions")
    .select("*")
    .order("group_key")
    .order("key");
  if (error || !data) return [];
  return data.map((r) => mapPerm(r as Record<string, unknown>));
}

export async function listPermissionGroups(): Promise<PermissionGroup[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_permission_groups")
    .select("*")
    .order("sort_order");
  if (error || !data) return [];

  const { data: items } = await supabase
    .from("platform_permission_group_items")
    .select("group_id, permission:platform_permissions(key)");

  const keysByGroup: Record<string, string[]> = {};
  for (const row of items ?? []) {
    const gid = s((row as { group_id: string }).group_id);
    const perm = (row as { permission?: { key?: string } | { key?: string }[] }).permission;
    const key = Array.isArray(perm) ? perm[0]?.key : perm?.key;
    if (!key) continue;
    if (!keysByGroup[gid]) keysByGroup[gid] = [];
    keysByGroup[gid]!.push(key);
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const id = s(row.id);
    return {
      id,
      key: s(row.key),
      name: s(row.name),
      description: s(row.description),
      icon: s(row.icon, "layers"),
      color: s(row.color, "#64748B"),
      sortOrder: typeof row.sort_order === "number" ? row.sort_order : 0,
      permissionKeys: keysByGroup[id] ?? [],
    };
  });
}

export async function listDepartments(): Promise<Department[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_departments")
    .select("*")
    .order("sort_order");
  if (error || !data) return [];
  return data.map((r) => mapDept(r as Record<string, unknown>));
}

export async function listTeams(): Promise<PlatformTeam[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("platform_teams").select("*").order("name");
  if (error || !data) return [];
  const { data: members } = await supabase.from("platform_team_members").select("team_id");
  const counts: Record<string, number> = {};
  for (const m of members ?? []) {
    const id = s((m as { team_id: string }).team_id);
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return data.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      key: s(row.key),
      name: s(row.name),
      description: s(row.description),
      departmentId: s(row.department_id) || null,
      isSystem: row.is_system === true,
      memberCount: counts[s(row.id)] ?? 0,
    };
  });
}

export async function listStaff(): Promise<StaffMember[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("platform_staff")
    .select("*, role:platform_roles(*), department:platform_departments(*)")
    .neq("status", "revoked")
    .order("created_at", { ascending: false });
  if (error || !data) return [];

  const userIds = data.map((r) => r.user_id as string | null).filter(Boolean) as string[];
  const profiles: Record<string, { id: string; name: string; email: string; avatarUrl?: string }> = {};
  if (userIds.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, name, email, avatar_url")
      .in("id", userIds);
    for (const p of profs ?? []) {
      const row = p as Record<string, unknown>;
      profiles[s(row.id)] = {
        id: s(row.id),
        name: s(row.name, "Staff"),
        email: s(row.email),
        avatarUrl: s(row.avatar_url) || undefined,
      };
    }
  }

  const staffIds = data.map((r) => s((r as { id: string }).id));
  const teamMap: Record<string, string[]> = {};
  if (staffIds.length) {
    const { data: tms } = await supabase
      .from("platform_team_members")
      .select("team_id, staff_id")
      .in("staff_id", staffIds);
    for (const tm of tms ?? []) {
      const sid = s((tm as { staff_id: string }).staff_id);
      const tid = s((tm as { team_id: string }).team_id);
      if (!teamMap[sid]) teamMap[sid] = [];
      teamMap[sid]!.push(tid);
    }
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const uid = s(row.user_id) || null;
    return mapStaff(row, {
      profile: uid ? profiles[uid] ?? null : null,
      teamIds: teamMap[s(row.id)] ?? [],
    });
  });
}

export async function inviteStaff(input: {
  email: string;
  roleKey: string;
  notes?: string;
  invitedBy?: string | null;
  departmentId?: string | null;
  designation?: string;
  fullName?: string;
  phone?: string;
  teamIds?: string[];
  managerStaffId?: string | null;
}): Promise<{ ok: boolean; error?: string; staffId?: string; emailed?: boolean; emailError?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) return { ok: false, error: "Invalid email" };

  const { data: role } = await supabase
    .from("platform_roles")
    .select("id, rank, name")
    .eq("key", input.roleKey)
    .maybeSingle();
  if (!role) return { ok: false, error: "Unknown role" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, name")
    .ilike("email", email)
    .maybeSingle();

  const payload = {
    user_id: profile?.id ?? null,
    role_id: role.id,
    status: profile?.id ? ("active" as const) : ("invited" as const),
    invited_email: email,
    invited_by: input.invitedBy ?? null,
    notes: input.notes ?? "",
    department_id: input.departmentId || null,
    designation: input.designation || null,
    full_name: input.fullName || (profile?.name as string) || null,
    phone: input.phone || null,
    manager_staff_id: input.managerStaffId || null,
  };

  const { data: inserted, error } = await supabase
    .from("platform_staff")
    .insert(payload)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };

  const staffId = inserted?.id as string | undefined;
  if (staffId && input.teamIds?.length) {
    await supabase.from("platform_team_members").insert(
      input.teamIds.map((team_id) => ({ team_id, staff_id: staffId })),
    );
  }

  await writeAudit("staff.invite", "platform_staff", email, { role: input.roleKey });

  /* Tell them. The row and the template have both existed for a while; nothing
     ever connected the two, so "Staff invited" was a toast and an audit entry
     and the person heard nothing.

     Deliberately AFTER the audit write and deliberately non-fatal: the
     invitation is the database row, not the email. If the mail provider is
     down, the staff member still has access and an admin can resend — losing
     the access grant because a send failed would be the worse outcome. The
     caller is told, so the UI can say "invited, but the email did not go". */
  const emailed = await sendStaffInviteEmail({
    to: email,
    roleName: String((role as { name?: string }).name || input.roleKey),
  });

  return { ok: true, staffId, emailed: emailed.ok, emailError: emailed.error };
}

/**
 * Send the staff invitation.
 *
 * `staff_invite` is a transactional event, so comm-gateway will not suppress
 * it for someone who unsubscribed from marketing — which is right: being given
 * admin access is not something a person can be opted out of hearing about.
 */
async function sendStaffInviteEmail(input: {
  to: string;
  roleName: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { ok: false, error: "Sign in required" };

  try {
    const res = await fetch(`${base}/functions/v1/comm-gateway`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey:
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
          "",
      },
      body: JSON.stringify({
        action: "send-event",
        event: "staff_invite",
        to: input.to,
        vars: {
          role_name: input.roleName,
          user_email: input.to,
          invite_url: `${SITE_ORIGIN}/admin`,
          login_url: `${SITE_ORIGIN}/login`,
        },
      }),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || json.ok !== true) {
      return { ok: false, error: String(json.error ?? `HTTP ${res.status}`) };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Send failed" };
  }
}

export async function updateStaffRole(
  staffId: string,
  roleKey: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: role } = await supabase
    .from("platform_roles")
    .select("id")
    .eq("key", roleKey)
    .maybeSingle();
  if (!role) return { ok: false, error: "Unknown role" };
  const { error } = await supabase.from("platform_staff").update({ role_id: role.id }).eq("id", staffId);
  if (error) return { ok: false, error: error.message };
  await writeAudit("staff.role_change", "platform_staff", staffId, { role: roleKey });
  return { ok: true };
}

export async function setStaffStatus(
  staffId: string,
  status: StaffStatus,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.from("platform_staff").update({ status }).eq("id", staffId);
  if (error) return { ok: false, error: error.message };
  await writeAudit(`staff.${status}`, "platform_staff", staffId, { status });
  return { ok: true };
}

export async function deleteStaff(staffId: string): Promise<{ ok: boolean; error?: string }> {
  // Soft-delete via revoke
  return setStaffStatus(staffId, "revoked");
}

export async function updateStaffProfile(
  staffId: string,
  patch: {
    employeeId?: string;
    fullName?: string;
    phone?: string;
    photoUrl?: string;
    designation?: string;
    departmentId?: string | null;
    managerStaffId?: string | null;
    location?: string;
    notes?: string;
  },
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const body: Record<string, unknown> = {};
  if (patch.employeeId !== undefined) body.employee_id = patch.employeeId;
  if (patch.fullName !== undefined) body.full_name = patch.fullName;
  if (patch.phone !== undefined) body.phone = patch.phone;
  if (patch.photoUrl !== undefined) body.photo_url = patch.photoUrl;
  if (patch.designation !== undefined) body.designation = patch.designation;
  if (patch.departmentId !== undefined) body.department_id = patch.departmentId;
  if (patch.managerStaffId !== undefined) body.manager_staff_id = patch.managerStaffId;
  if (patch.location !== undefined) body.location = patch.location;
  if (patch.notes !== undefined) body.notes = patch.notes;

  const { error: rpcErr } = await supabase.rpc("update_staff_profile", {
    p_staff_id: staffId,
    p_patch: body,
  });
  if (!rpcErr) return { ok: true };

  // Fallback direct update
  const { error } = await supabase.from("platform_staff").update(body).eq("id", staffId);
  if (error) return { ok: false, error: error.message || rpcErr.message };
  await writeAudit("staff.profile_update", "platform_staff", staffId, body);
  return { ok: true };
}

export async function setStaffTeams(
  staffId: string,
  teamIds: string[],
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  await supabase.from("platform_team_members").delete().eq("staff_id", staffId);
  if (teamIds.length) {
    const { error } = await supabase.from("platform_team_members").insert(
      teamIds.map((team_id) => ({ team_id, staff_id: staffId })),
    );
    if (error) return { ok: false, error: error.message };
  }
  await writeAudit("staff.assign_team", "platform_staff", staffId, { teamIds });
  return { ok: true };
}

export async function createTeam(input: {
  key: string;
  name: string;
  description?: string;
  departmentId?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const key = input.key
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_|_$/g, "");
  const { error } = await supabase.from("platform_teams").insert({
    key,
    name: input.name,
    description: input.description ?? "",
    department_id: input.departmentId || null,
    is_system: false,
  });
  if (error) return { ok: false, error: error.message };
  await writeAudit("teams.create", "platform_teams", key, { name: input.name });
  return { ok: true };
}

export async function setPermissionOverride(
  staffId: string,
  permissionKey: string,
  effect: "grant" | "deny" | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: perm } = await supabase
    .from("platform_permissions")
    .select("id")
    .eq("key", permissionKey)
    .maybeSingle();
  if (!perm) return { ok: false, error: "Unknown permission" };

  if (effect === null) {
    const { error } = await supabase
      .from("platform_staff_permission_overrides")
      .delete()
      .eq("staff_id", staffId)
      .eq("permission_id", perm.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase.from("platform_staff_permission_overrides").upsert(
      { staff_id: staffId, permission_id: perm.id, effect },
      { onConflict: "staff_id,permission_id" },
    );
    if (error) return { ok: false, error: error.message };
  }
  await writeAudit("staff.permission_override", "platform_staff", staffId, {
    permission: permissionKey,
    effect,
  });
  return { ok: true };
}

export async function listRolePermissionKeys(roleId: string): Promise<Set<string>> {
  if (!supabase) return new Set();
  const { data } = await supabase
    .from("platform_role_permissions")
    .select("permission:platform_permissions(key)")
    .eq("role_id", roleId);
  const set = new Set<string>();
  for (const item of data ?? []) {
    const perm = (item as { permission?: { key?: string } | { key?: string }[] }).permission;
    const key = Array.isArray(perm) ? perm[0]?.key : perm?.key;
    if (key) set.add(key);
  }
  return set;
}

export async function listStaffOverrides(
  staffId: string,
): Promise<{ permissionKey: string; effect: "grant" | "deny" }[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("platform_staff_permission_overrides")
    .select("effect, permission:platform_permissions(key)")
    .eq("staff_id", staffId);
  const out: { permissionKey: string; effect: "grant" | "deny" }[] = [];
  for (const item of data ?? []) {
    const o = item as { effect: string; permission?: { key?: string } | { key?: string }[] };
    const perm = o.permission;
    const key = Array.isArray(perm) ? perm[0]?.key : perm?.key;
    if (key && (o.effect === "grant" || o.effect === "deny")) {
      out.push({ permissionKey: key, effect: o.effect });
    }
  }
  return out;
}

export async function createCustomRole(input: {
  key: string;
  name: string;
  description?: string;
  rank?: number;
  permKeys: string[];
  icon?: string;
  color?: string;
  defaultDashboard?: string;
  departmentId?: string | null;
  restrictions?: Record<string, unknown>;
  groupKeys?: string[];
}): Promise<{ ok: boolean; error?: string; roleId?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("create_custom_role", {
    p_key: input.key,
    p_name: input.name,
    p_description: input.description ?? "",
    p_rank: input.rank ?? 45,
    p_perm_keys: input.permKeys,
    p_icon: input.icon ?? "shield",
    p_color: input.color ?? "#2563EB",
    p_default_dashboard: input.defaultDashboard ?? "/admin",
    p_department_id: input.departmentId ?? null,
    p_restrictions: input.restrictions ?? {},
    p_group_keys: input.groupKeys ?? [],
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, roleId: data as string };
}

/** Enterprise hierarchy levels for UI docs / labels. */
export const ACCESS_HIERARCHY = [
  "Platform",
  "Department",
  "Team",
  "Role",
  "Permission Group",
  "Individual User (optional overrides)",
] as const;

export const GOLDEN_RULES = [
  "Never hardcode permissions.",
  "Every permission is configurable.",
  "Every action is audit logged.",
  "Super Admin is the only unrestricted operational role (with Platform Owner).",
  "Platform Owner has ultimate control.",
  "Staff should only access the data required for their responsibilities.",
  "Every permission change requires an audit trail.",
  "Custom roles should support future platform expansion without code changes.",
] as const;

export const RECOMMENDED_DEFAULT_ROLES = [
  "Platform Owner",
  "Super Admin",
  "Platform Admin",
  "Operations Admin",
  "Support Manager",
  "Support Executive",
  "Community Manager",
  "Community Moderator",
  "Learning Manager",
  "Content Moderator",
  "Verification Officer",
  "Finance Manager",
  "Subscription Manager",
  "Analytics Manager",
  "Marketing Manager",
  "Customer Success",
  "Enterprise Account Manager",
  "Security Administrator",
  "Developer",
  "QA Tester",
  "Read Only",
  "Custom Role",
] as const;

export async function setRolePermissions(
  roleId: string,
  permKeys: string[],
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.rpc("set_role_permissions", {
    p_role_id: roleId,
    p_perm_keys: permKeys,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listStaffAudit(limit = 50): Promise<AuditEntry[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("audit_logs")
    .select("id, action, subject_type, subject_id, meta, created_at, actor_id")
    .like("action", "staff.%")
    .order("created_at", { ascending: false })
    .limit(limit);
  // Also include roles.* and teams.*
  const { data: data2 } = await supabase
    .from("audit_logs")
    .select("id, action, subject_type, subject_id, meta, created_at, actor_id")
    .or("action.like.roles.%,action.like.teams.%")
    .order("created_at", { ascending: false })
    .limit(limit);

  const merged = [...(data ?? []), ...(data2 ?? [])];
  if (error && !data2?.length) return [];

  const actorIds = [...new Set(merged.map((r) => r.actor_id as string | null).filter(Boolean))] as string[];
  const names: Record<string, string> = {};
  if (actorIds.length) {
    const { data: profs } = await supabase.from("profiles").select("id, name").in("id", actorIds);
    for (const p of profs ?? []) {
      names[s((p as { id: string }).id)] = s((p as { name: string }).name, "Staff");
    }
  }

  const seen = new Set<string>();
  const out: AuditEntry[] = [];
  for (const r of merged.sort(
    (a, b) => new Date(s(b.created_at)).getTime() - new Date(s(a.created_at)).getTime(),
  )) {
    const id = s((r as { id: string }).id);
    if (seen.has(id)) continue;
    seen.add(id);
    const row = r as Record<string, unknown>;
    out.push({
      id,
      action: s(row.action),
      subjectType: s(row.subject_type) || null,
      subjectId: s(row.subject_id) || null,
      meta: (row.meta as Record<string, unknown>) ?? null,
      createdAt: s(row.created_at),
      actorId: s(row.actor_id) || null,
      actorName: row.actor_id ? names[s(row.actor_id)] : undefined,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Staff-facing action log (reset password etc. — audit only until edge hooks). */
export async function recordStaffAction(
  action: string,
  subjectType: string,
  subjectId: string,
  meta?: Record<string, unknown>,
): Promise<void> {
  await writeAudit(action, subjectType, subjectId, meta);
}

async function writeAudit(
  action: string,
  subjectType: string,
  subjectId: string,
  meta?: Record<string, unknown>,
) {
  if (!supabase) return;
  try {
    const { data } = await supabase.auth.getUser();
    const actor = data.user?.id;
    if (!actor) return;
    await supabase.from("audit_logs").insert({
      actor_id: actor,
      action,
      subject_type: subjectType,
      subject_id: subjectId,
      meta: meta ?? {},
    });
  } catch {
    /* non-fatal */
  }
}

export async function checkPermission(perm: string, userId?: string | null): Promise<boolean> {
  if (!supabase) return true;
  try {
    let uid = userId;
    if (!uid) {
      const { data } = await supabase.auth.getUser();
      uid = data.user?.id ?? null;
    }
    if (!uid) return false;
    const { data } = await supabase.rpc("has_platform_permission", { perm, uid });
    return data === true;
  } catch {
    return false;
  }
}

export function displayStaffName(m: StaffMember): string {
  return m.fullName || m.profile?.name || m.invitedEmail || "Pending";
}

export function displayStaffEmail(m: StaffMember): string {
  return m.profile?.email || m.invitedEmail || "—";
}
