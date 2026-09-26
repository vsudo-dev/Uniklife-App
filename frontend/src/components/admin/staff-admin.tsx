"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  Check,
  Clock,
  Gauge,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Undo2,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  UsersRound,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { SaveButton, useSaveState } from "./save-state";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/lib/store";
import {
  PERMISSION_ACTIONS,
  PERMISSION_CATEGORIES,
  ACCESS_HIERARCHY,
  GOLDEN_RULES,
  createCustomRole,
  createTeam,
  deleteStaff,
  displayStaffEmail,
  displayStaffName,
  inviteStaff,
  listDepartments,
  listPermissionGroups,
  listPermissions,
  listRolePermissionKeys,
  listRoles,
  listStaff,
  listStaffAudit,
  listStaffOverrides,
  listTeams,
  recordStaffAction,
  setPermissionOverride,
  setRolePermissions,
  setStaffStatus,
  setStaffTeams,
  updateStaffProfile,
  updateStaffRole,
  type AuditEntry,
  type Department,
  type PermissionGroup,
  type PlatformPermission,
  type PlatformRole,
  type PlatformTeam,
  type StaffMember,
} from "@/lib/platform-rbac";
import {
  AUDIT_ACTIONS,
  decideApproval,
  formatMinutes,
  getSecurityPolicy,
  listApprovalRequests,
  listApprovalWorkflows,
  listEnrichedAudit,
  listStaffDevices,
  listStaffMetrics,
  logAuditEvent,
  rollbackAudit,
  setDeviceStatus,
  submitApproval,
  updateSecurityPolicy,
  type ApprovalRequest,
  type ApprovalWorkflow,
  type EnrichedAudit,
  type SecurityPolicy,
  type StaffDevice,
  type StaffMetrics,
} from "@/lib/platform-staff-ops";
import { cn } from "@/lib/utils";
import { useStaffAccess } from "./staff-access";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const STATUS_TONE: Record<string, Tone> = {
  active: "success",
  invited: "warning",
  suspended: "muted",
  revoked: "danger",
};

export function StaffAdmin() {
  const { can, role: myRole, staff: me, refresh: refreshMe } = useStaffAccess();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<PlatformRole[]>([]);
  const [perms, setPerms] = useState<PlatformPermission[]>([]);
  const [permGroups, setPermGroups] = useState<PermissionGroup[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [teams, setTeams] = useState<PlatformTeam[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [enriched, setEnriched] = useState<EnrichedAudit[]>([]);
  const [metrics, setMetrics] = useState<StaffMetrics[]>([]);
  const [policy, setPolicy] = useState<SecurityPolicy | null>(null);
  const [devices, setDevices] = useState<StaffDevice[]>([]);
  const [workflows, setWorkflows] = useState<ApprovalWorkflow[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [s, r, p, pg, d, t, a, en, m, pol, dev, wf, ap] = await Promise.all([
        listStaff(),
        listRoles(),
        listPermissions(),
        listPermissionGroups(),
        listDepartments(),
        listTeams(),
        listStaffAudit(80),
        listEnrichedAudit(120),
        listStaffMetrics(),
        getSecurityPolicy(),
        listStaffDevices(),
        listApprovalWorkflows(),
        listApprovalRequests(),
      ]);
      setStaff(s);
      setRoles(r);
      setPerms(p);
      setPermGroups(pg);
      setDepartments(d);
      setTeams(t);
      setAudit(a);
      setEnriched(en);
      setMetrics(m);
      setPolicy(pol);
      setDevices(dev);
      setWorkflows(wf);
      setApprovals(ap);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!can("staff.view") && !can("staff.read") && !can("*")) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Staff directory restricted"
        description="You need staff.view permission to manage platform staff."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionHead
          title="Staff, roles & permissions"
          sub="Permission-driven multi-staff access — departments, teams, custom roles and full activity audit."
        />
        <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Refresh
        </button>
      </div>

      <Tabs
        urlKey="tab"
        defaultId="directory"
        items={[
          {
            id: "dashboard",
            label: "Dashboard",
            content: (
              <StaffDashboard staff={staff} roles={roles} teams={teams} audit={audit} loading={loading} />
            ),
          },
          {
            id: "directory",
            label: "Staff",
            content: (
              <StaffDirectory
                staff={staff}
                roles={roles}
                departments={departments}
                teams={teams}
                perms={perms}
                loading={loading}
                myRole={myRole}
                me={me}
                can={can}
                onReload={load}
                onRefreshMe={refreshMe}
              />
            ),
          },
          {
            id: "roles",
            label: "Roles & matrix",
            content: (
              <RolesMatrix
                roles={roles}
                perms={perms}
                permGroups={permGroups}
                departments={departments}
                staff={staff}
                can={can}
                onReload={load}
              />
            ),
          },
          {
            id: "teams",
            label: "Teams",
            content: (
              <TeamsPanel
                teams={teams}
                departments={departments}
                staff={staff}
                can={can}
                onReload={load}
              />
            ),
          },
          {
            id: "analytics",
            label: "Analytics",
            content: (
              <StaffAnalyticsPanel staff={staff} metrics={metrics} loading={loading} />
            ),
          },
          {
            id: "audit",
            label: "Audit logs",
            content: (
              <EnrichedAuditPanel entries={enriched} loading={loading} can={can} onReload={load} />
            ),
          },
          {
            id: "security",
            label: "Security",
            content: (
              <SecurityPanel
                policy={policy}
                devices={devices}
                can={can}
                onReload={load}
              />
            ),
          },
          {
            id: "approvals",
            label: "Approvals",
            content: (
              <ApprovalsPanel
                workflows={workflows}
                requests={approvals}
                can={can}
                onReload={load}
              />
            ),
          },
          {
            id: "activity",
            label: "Activity",
            content: <ActivityPanel audit={audit} loading={loading} />,
          },
        ]}
      />
    </div>
  );
}

/* ============================== Dashboard ============================== */

function StaffDashboard({
  staff,
  roles,
  teams,
  audit,
  loading,
}: {
  staff: StaffMember[];
  roles: PlatformRole[];
  teams: PlatformTeam[];
  audit: AuditEntry[];
  loading: boolean;
}) {
  const active = staff.filter((s) => s.status === "active").length;
  const invited = staff.filter((s) => s.status === "invited").length;
  const suspended = staff.filter((s) => s.status === "suspended").length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Active staff" value={loading ? "—" : String(active)} icon={Users} tone="success" />
        <Kpi label="Invited" value={loading ? "—" : String(invited)} icon={UserPlus} tone="warning" />
        <Kpi label="Suspended" value={loading ? "—" : String(suspended)} icon={UserMinus} tone="danger" />
        <Kpi label="Teams" value={loading ? "—" : String(teams.length)} icon={UsersRound} tone="info" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By role" sub="Assigned headcount">
          <div className="space-y-2">
            {roles
              .filter((r) => staff.some((s) => s.roleId === r.id))
              .slice(0, 12)
              .map((r) => {
                const n = staff.filter((s) => s.roleId === r.id).length;
                return (
                  <div key={r.id} className="flex items-center justify-between text-[13px]">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-ink-3">{n}</span>
                  </div>
                );
              })}
            {!loading && staff.length === 0 && (
              <p className="text-[12px] text-ink-3">No staff assigned yet.</p>
            )}
          </div>
        </Panel>
        <Panel title="Recent activity" sub="Staff & role changes">
          <div className="space-y-2">
            {audit.slice(0, 8).map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-2 text-[12px]">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{a.action}</p>
                  <p className="text-ink-3 truncate">
                    {a.actorName || "System"} · {a.subjectId || "—"}
                  </p>
                </div>
                <span className="shrink-0 text-ink-3">
                  {a.createdAt
                    ? new Date(a.createdAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : ""}
                </span>
              </div>
            ))}
            {!audit.length && <p className="text-[12px] text-ink-3">No activity yet.</p>}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ============================== Directory ============================== */

function StaffDirectory({
  staff,
  roles,
  departments,
  teams,
  perms,
  loading,
  myRole,
  me,
  can,
  onReload,
  onRefreshMe,
}: {
  staff: StaffMember[];
  roles: PlatformRole[];
  departments: Department[];
  teams: PlatformTeam[];
  perms: PlatformPermission[];
  loading: boolean;
  myRole: PlatformRole | null;
  me: StaffMember | null;
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
  onRefreshMe: () => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selected, setSelected] = useState<StaffMember | null>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return staff;
    return staff.filter((m) =>
      [displayStaffName(m), displayStaffEmail(m), m.role?.name, m.designation, m.employeeId]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }, [staff, q]);

  const assignableRoles = useMemo(() => {
    const rank = myRole?.rank ?? 0;
    return roles.filter((r) => r.rank < rank || myRole?.key === "platform_owner");
  }, [roles, myRole]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input max-w-xs"
          placeholder="Search staff…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {(can("staff.invite") || can("staff.create") || can("staff.write") || can("*")) && (
          <button type="button" className={btn("primary", "sm")} onClick={() => setInviteOpen(true)}>
            <UserPlus className="size-3.5" /> Invite / create staff
          </button>
        )}
      </div>

      <Panel title="Directory" sub={`${filtered.length} people`}>
        {loading ? (
          <div className="flex items-center gap-2 py-10 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading staff…
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No staff yet"
            description="Invite operators by email. Platform Owner is seeded for unikbizpro@gmail.com."
            action={
              <button type="button" className={btn("primary", "sm")} onClick={() => setInviteOpen(true)}>
                <Plus className="size-3.5" /> Invite
              </button>
            }
          />
        ) : (
          <Table head={["Person", "Role", "Department", "Status", "Last login", ""]}>
            {filtered.map((m) => {
              const name = displayStaffName(m);
              const email = displayStaffEmail(m);
              return (
                <tr key={m.id}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={name} src={m.photoUrl || m.profile?.avatarUrl} size={32} />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold">{name}</p>
                        <p className="truncate text-[11px] text-ink-3">
                          {email}
                          {m.employeeId ? ` · ${m.employeeId}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] font-semibold">{m.role?.name || "—"}</td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-2">
                    {m.department?.name || "—"}
                    {m.designation ? (
                      <span className="block text-[11px] text-ink-3">{m.designation}</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill tone={STATUS_TONE[m.status] ?? "muted"}>{m.status}</Pill>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
                    {(m.lastLoginAt || m.lastActiveAt)
                      ? new Date(m.lastLoginAt || m.lastActiveAt!).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <button type="button" className={btn("ghost", "sm")} onClick={() => setSelected(m)}>
                      Manage
                    </button>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roles={assignableRoles.length ? assignableRoles : roles}
        departments={departments}
        teams={teams}
        managers={staff.filter((s) => s.status === "active")}
        invitedBy={me?.userId}
        onDone={onReload}
      />

      {selected && (
        <StaffDetailModal
          member={selected}
          roles={assignableRoles.length ? assignableRoles : roles}
          departments={departments}
          teams={teams}
          managers={staff.filter((s) => s.id !== selected.id && s.status === "active")}
          perms={perms}
          can={can}
          onClose={() => setSelected(null)}
          onReload={async () => {
            await onReload();
            await onRefreshMe();
            const next = (await listStaff()).find((s) => s.id === selected.id) ?? null;
            setSelected(next);
          }}
        />
      )}
    </div>
  );
}

function InviteModal({
  open,
  onClose,
  roles,
  departments,
  teams,
  managers,
  invitedBy,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  roles: PlatformRole[];
  departments: Department[];
  teams: PlatformTeam[];
  managers: StaffMember[];
  invitedBy?: string | null;
  onDone: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [roleKey, setRoleKey] = useState("support_executive");
  const [departmentId, setDepartmentId] = useState("");
  const [designation, setDesignation] = useState("");
  const [managerId, setManagerId] = useState("");
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && roles.length) {
      const def =
        roles.find((r) => r.key === "support_executive") ??
        roles.find((r) => r.key === "read_only") ??
        roles[roles.length - 1];
      if (def) setRoleKey(def.key);
    }
  }, [open, roles]);

  async function submit() {
    setBusy(true);
    const res = await inviteStaff({
      email,
      roleKey,
      fullName: fullName || undefined,
      phone: phone || undefined,
      departmentId: departmentId || null,
      designation: designation || undefined,
      managerStaffId: managerId || null,
      teamIds,
      invitedBy,
    });
    setBusy(false);
    if (!res.ok) {
      toast(res.error || "Invite failed", "danger");
      return;
    }
    /* The access grant and the email are separate outcomes. Reporting only
       the grant is how an invitation that never arrived looked successful. */
    if (res.emailed === false) {
      toast(
        `Staff added, but the invite email did not send — ${res.emailError || "check Communications → provider"}`,
        "danger",
      );
    } else {
      toast("Staff invited — invitation emailed", "success");
    }
    setEmail("");
    setFullName("");
    onClose();
    await onDone();
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite / create staff" size="lg">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-[12px] font-semibold text-ink-2">Work email *</span>
          <input className="input mt-1.5" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ops@company.com" />
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Full name</span>
          <input className="input mt-1.5" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Phone</span>
          <input className="input mt-1.5" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Role *</span>
          <select className="input mt-1.5" value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            {roles.map((r) => (
              <option key={r.id} value={r.key}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Department</span>
          <select className="input mt-1.5" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
            <option value="">—</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Designation</span>
          <input className="input mt-1.5" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Senior Support" />
        </label>
        <label className="block">
          <span className="text-[12px] font-semibold text-ink-2">Manager</span>
          <select className="input mt-1.5" value={managerId} onChange={(e) => setManagerId(e.target.value)}>
            <option value="">—</option>
            {managers.map((m) => (
              <option key={m.id} value={m.id}>
                {displayStaffName(m)}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          <span className="text-[12px] font-semibold text-ink-2">Teams</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {teams.map((t) => {
              const on = teamIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                    on ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-2",
                  )}
                  onClick={() =>
                    setTeamIds((prev) => (on ? prev.filter((x) => x !== t.id) : [...prev, t.id]))
                  }
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink-3">
        They must sign up / log in with this email. Invited rows link automatically when a matching profile appears.
      </p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={btn("primary", "sm")} disabled={busy || !email} onClick={() => void submit()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          Invite staff
        </button>
      </div>
    </Modal>
  );
}

function StaffDetailModal({
  member,
  roles,
  departments,
  teams,
  managers,
  perms,
  can,
  onClose,
  onReload,
}: {
  member: StaffMember;
  roles: PlatformRole[];
  departments: Department[];
  teams: PlatformTeam[];
  managers: StaffMember[];
  perms: PlatformPermission[];
  can: (p: string) => boolean;
  onClose: () => void;
  onReload: () => Promise<void>;
}) {
  const [rolePerms, setRolePerms] = useState<Set<string>>(new Set());
  const [overrides, setOverrides] = useState<{ permissionKey: string; effect: "grant" | "deny" }[]>([]);
  const [form, setForm] = useState({
    fullName: member.fullName || member.profile?.name || "",
    employeeId: member.employeeId || "",
    phone: member.phone || "",
    designation: member.designation || "",
    location: member.location || "",
    notes: member.notes || "",
    departmentId: member.departmentId || "",
    managerStaffId: member.managerStaffId || "",
  });
  const [teamIds, setTeamIds] = useState<string[]>(member.teamIds ?? []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [rp, ov] = await Promise.all([
        listRolePermissionKeys(member.roleId),
        listStaffOverrides(member.id),
      ]);
      if (!active) return;
      setRolePerms(rp);
      setOverrides(ov);
    })();
    return () => {
      active = false;
    };
  }, [member.id, member.roleId]);

  const save = useSaveState();

  async function saveProfile() {
    if (!can("staff.write") && !can("staff.edit") && !can("*")) {
      toast("No permission to edit staff", "danger");
      return;
    }
    setBusy(true);
    const res = await updateStaffProfile(member.id, {
      fullName: form.fullName,
      employeeId: form.employeeId,
      phone: form.phone,
      designation: form.designation,
      location: form.location,
      notes: form.notes,
      departmentId: form.departmentId || null,
      managerStaffId: form.managerStaffId || null,
    });
    let ok = res.ok;
    if (res.ok) {
      await setStaffTeams(member.id, teamIds);
      toast("Staff profile saved", "success");
      await onReload();
    } else {
      ok = false;
      toast(res.error || "Save failed", "danger");
    }
    setBusy(false);
    return ok;
  }

  async function onRoleChange(key: string) {
    if (!can("staff.write") && !can("staff.assign") && !can("*")) return;
    const res = await updateStaffRole(member.id, key);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      toast("Role updated", "success");
      await onReload();
    }
  }

  async function onStatus(status: "active" | "suspended" | "revoked") {
    if (member.role?.key === "platform_owner") {
      toast("Platform Owner cannot be removed here", "danger");
      return;
    }
    if (status === "revoked") {
      const res = await deleteStaff(member.id);
      if (!res.ok) toast(res.error || "Failed", "danger");
      else {
        toast("Staff deleted (revoked)", "danger");
        onClose();
        await onReload();
      }
      return;
    }
    const res = await setStaffStatus(member.id, status);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      toast(`Staff ${status}`, status === "active" ? "success" : "danger");
      await onReload();
    }
  }

  async function staffAction(action: string, label: string) {
    await recordStaffAction(action, "platform_staff", member.id, {
      email: displayStaffEmail(member),
    });
    toast(`${label} — recorded in audit (hook delivery when auth admin API is wired)`, "info");
  }

  async function toggleOverride(permissionKey: string, next: "grant" | "deny" | null) {
    if (!can("permissions.override") && !can("*")) {
      toast("Cannot override permissions", "danger");
      return;
    }
    const res = await setPermissionOverride(member.id, permissionKey, next);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      setOverrides(await listStaffOverrides(member.id));
      toast("Override saved", "success");
    }
  }

  const matrixCats = useMemo(() => {
    return PERMISSION_CATEGORIES.map((cat) => ({
      cat,
      actions: PERMISSION_ACTIONS.map((a) => {
        const key = `${cat}.${a}`;
        const exists = perms.some((p) => p.key === key);
        return { action: a, key, exists };
      }).filter((x) => x.exists),
    })).filter((c) => c.actions.length > 0);
  }, [perms]);

  const name = displayStaffName(member);

  return (
    <Modal open onClose={onClose} title={`Manage · ${name}`} size="xl">
      <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar name={name} src={member.photoUrl || member.profile?.avatarUrl} size={48} />
          <div>
            <p className="font-bold">{name}</p>
            <p className="text-[12px] text-ink-3">{displayStaffEmail(member)}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Pill tone={STATUS_TONE[member.status] ?? "muted"}>{member.status}</Pill>
              <Pill tone="info">{member.role?.name}</Pill>
            </div>
          </div>
        </div>

        {/* Profile fields */}
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["fullName", "Full name"],
              ["employeeId", "Employee ID"],
              ["phone", "Phone"],
              ["designation", "Designation"],
              ["location", "Location"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="block">
              <span className="text-[12px] font-semibold text-ink-2">{label}</span>
              <input
                className="input mt-1.5"
                value={form[k]}
                onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
              />
            </label>
          ))}
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Department</span>
            <select
              className="input mt-1.5"
              value={form.departmentId}
              onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
            >
              <option value="">—</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Manager</span>
            <select
              className="input mt-1.5"
              value={form.managerStaffId}
              onChange={(e) => setForm((f) => ({ ...f, managerStaffId: e.target.value }))}
            >
              <option value="">—</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {displayStaffName(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-semibold text-ink-2">Notes</span>
            <textarea
              className="input mt-1.5 min-h-[72px]"
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </label>
        </div>

        {/* Role + teams */}
        {(can("staff.write") || can("staff.assign") || can("*")) && member.role?.key !== "platform_owner" && (
          <label className="block">
            <span className="text-[12px] font-semibold text-ink-2">Assign role</span>
            <select
              className="input mt-1.5"
              value={member.role?.key || ""}
              onChange={(e) => void onRoleChange(e.target.value)}
            >
              {roles.map((r) => (
                <option key={r.id} value={r.key}>
                  {r.name} (rank {r.rank})
                </option>
              ))}
            </select>
          </label>
        )}

        <div>
          <span className="text-[12px] font-semibold text-ink-2">Teams</span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {teams.map((t) => {
              const on = teamIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                    on ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-2",
                  )}
                  onClick={() =>
                    setTeamIds((prev) => (on ? prev.filter((x) => x !== t.id) : [...prev, t.id]))
                  }
                >
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <SaveButton
            status={save.status}
            dirty={save.dirty}
            alwaysEnabled
            onClick={() => void save.run(saveProfile)}
            label="Save profile"
            savedLabel="Profile saved"
          />
          {(can("staff.reset_password") || can("*")) && (
            <button
              type="button"
              className={btn("outline", "sm")}
              onClick={() => void staffAction("staff.reset_password", "Password reset")}
            >
              <KeyRound className="size-3.5" /> Reset password
            </button>
          )}
          {(can("staff.reset_mfa") || can("*")) && (
            <button
              type="button"
              className={btn("outline", "sm")}
              onClick={() => void staffAction("staff.reset_mfa", "MFA reset")}
            >
              <Shield className="size-3.5" /> Reset MFA
            </button>
          )}
          {(can("staff.force_logout") || can("*")) && (
            <button
              type="button"
              className={btn("outline", "sm")}
              onClick={() => void staffAction("staff.force_logout", "Force logout")}
            >
              <LogOut className="size-3.5" /> Force logout
            </button>
          )}
          {(can("staff.revoke") || can("staff.suspend") || can("*")) &&
            member.role?.key !== "platform_owner" && (
              <>
                {member.status !== "active" && (
                  <button type="button" className={btn("outline", "sm")} onClick={() => void onStatus("active")}>
                    Reactivate
                  </button>
                )}
                {member.status === "active" && (
                  <button type="button" className={btn("outline", "sm")} onClick={() => void onStatus("suspended")}>
                    Suspend
                  </button>
                )}
                <button type="button" className={btn("danger", "sm")} onClick={() => void onStatus("revoked")}>
                  Delete / revoke
                </button>
              </>
            )}
        </div>

        {/* Per-staff overrides matrix */}
        {(can("permissions.override") || can("*")) && (
          <div>
            <p className="mb-1 text-[13px] font-bold">Permission overrides</p>
            <p className="mb-3 text-[12px] text-ink-3">
              Role defaults apply first. Deny wins. Grant adds a permission the role lacks.
            </p>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[720px] text-left text-[11px]">
                <thead>
                  <tr className="border-b border-line bg-card-2">
                    <th className="px-2 py-2 font-bold">Module</th>
                    {PERMISSION_ACTIONS.slice(0, 8).map((a) => (
                      <th key={a} className="px-1 py-2 text-center font-bold capitalize">
                        {a}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {matrixCats.slice(0, 12).map(({ cat, actions }) => (
                    <tr key={cat}>
                      <td className="px-2 py-1.5 font-semibold capitalize">{cat}</td>
                      {PERMISSION_ACTIONS.slice(0, 8).map((a) => {
                        const cell = actions.find((x) => x.action === a);
                        if (!cell) return <td key={a} className="px-1 py-1.5 text-center text-ink-3">·</td>;
                        const inRole = rolePerms.has(cell.key);
                        const ov = overrides.find((o) => o.permissionKey === cell.key);
                        const effective =
                          ov?.effect === "deny" ? false : ov?.effect === "grant" ? true : inRole;
                        return (
                          <td key={a} className="px-1 py-1.5 text-center">
                            <button
                              type="button"
                              title={`${cell.key} (${ov?.effect || (inRole ? "role" : "off")})`}
                              className={cn(
                                "inline-flex size-6 items-center justify-center rounded-md text-[10px] font-bold",
                                effective ? "bg-success/15 text-success" : "bg-card-2 text-ink-3",
                              )}
                              onClick={() => {
                                if (ov) void toggleOverride(cell.key, null);
                                else if (inRole) void toggleOverride(cell.key, "deny");
                                else void toggleOverride(cell.key, "grant");
                              }}
                            >
                              {effective ? "✓" : "–"}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ============================== Roles & matrix ============================== */

function RolesMatrix({
  roles,
  perms,
  permGroups,
  departments,
  staff,
  can,
  onReload,
}: {
  roles: PlatformRole[];
  perms: PlatformPermission[];
  permGroups: PermissionGroup[];
  departments: Department[];
  staff: StaffMember[];
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<PlatformRole | null>(null);
  const [keys, setKeys] = useState<Set<string>>(new Set());
  const [builderOpen, setBuilderOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    void listRolePermissionKeys(selected.id).then((set) => {
      if (active) setKeys(set);
    });
    return () => {
      active = false;
    };
  }, [selected]);

  async function saveRolePack() {
    if (!selected || (!can("roles.write") && !can("*"))) {
      toast("Cannot edit roles", "danger");
      return;
    }
    setBusy(true);
    const res = await setRolePermissions(selected.id, [...keys]);
    setBusy(false);
    if (!res.ok) toast(res.error || "Save failed", "danger");
    else {
      toast("Role permissions saved", "success");
      await onReload();
    }
  }

  function toggleKey(key: string) {
    setKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="text-[13px] text-ink-2">
          Enterprise hierarchy: {ACCESS_HIERARCHY.join(" → ")}. Click a role to edit its matrix.
        </p>
        {(can("roles.write") || can("*")) && (
          <button type="button" className={btn("primary", "sm")} onClick={() => setBuilderOpen(true)}>
            <Plus className="size-3.5" /> Custom role
          </button>
        )}
      </div>

      {permGroups.length > 0 && (
        <Panel title="Permission groups" sub="Finance · AI · Support · … assign packs, not hundreds of checkboxes">
          <div className="flex flex-wrap gap-2">
            {permGroups.map((g) => (
              <span
                key={g.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold"
                style={{ borderColor: `${g.color}55`, color: g.color }}
                title={g.description}
              >
                <span className="size-2 rounded-full" style={{ background: g.color }} />
                {g.name}
                <span className="text-ink-3">({g.permissionKeys?.length ?? 0})</span>
              </span>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelected(r)}
            className={cn(
              "card card-hover p-3.5 text-left",
              selected?.id === r.id && "ring-2 ring-brand/40",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="flex size-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold text-white"
                  style={{ background: r.color || "#2563EB" }}
                >
                  {(r.icon || "R").slice(0, 1).toUpperCase()}
                </span>
                <p className="truncate text-[13px] font-bold">{r.name}</p>
              </div>
              <span className="text-[10px] font-bold text-ink-3">#{r.rank}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] text-ink-3">{r.description}</p>
            <p className="mt-2 text-[11px] text-ink-3">
              {staff.filter((s) => s.roleId === r.id).length} staff
              {r.isCustom ? " · custom" : r.isSystem ? " · system" : ""}
              {r.restrictions && (r.restrictions as { highly_restricted?: boolean }).highly_restricted
                ? " · restricted"
                : ""}
              {r.restrictions && (r.restrictions as { auditor?: boolean }).auditor ? " · auditor" : ""}
            </p>
          </button>
        ))}
      </div>

      {selected && (
        <Panel
          title={`Matrix · ${selected.name}`}
          sub={selected.description}
          action={
            (can("roles.write") || can("*")) && (
              <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void saveRolePack()}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Save template
              </button>
            )
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-[11px]">
              <thead>
                <tr className="border-b border-line">
                  <th className="px-2 py-2 font-bold">Category</th>
                  {PERMISSION_ACTIONS.map((a) => (
                    <th key={a} className="px-1 py-2 text-center font-bold capitalize">
                      {a}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {PERMISSION_CATEGORIES.map((cat) => (
                  <tr key={cat}>
                    <td className="px-2 py-1.5 font-semibold capitalize">{cat}</td>
                    {PERMISSION_ACTIONS.map((a) => {
                      const key = `${cat}.${a}`;
                      const perm = perms.find((p) => p.key === key);
                      if (!perm) {
                        return (
                          <td key={a} className="px-1 py-1.5 text-center text-ink-3">
                            ·
                          </td>
                        );
                      }
                      const on = keys.has(key);
                      /* Dangerous keys are excluded from the group bundles
                         (migration 0223), so reaching one is always a
                         deliberate click. Colour it like one. */
                      const risky = perm.isDangerous;
                      return (
                        <td key={a} className="px-1 py-1.5 text-center">
                          <button
                            type="button"
                            disabled={!can("roles.write") && !can("*")}
                            title={
                              risky
                                ? `${key} — irreversible or privilege-altering. Not included in any group bundle; grant deliberately.`
                                : key
                            }
                            className={cn(
                              "inline-flex size-6 items-center justify-center rounded-md text-[10px] font-bold",
                              on && risky && "bg-danger/15 text-danger ring-1 ring-danger/30",
                              on && !risky && "bg-brand/15 text-brand",
                              !on && risky && "bg-card-2 text-danger/60",
                              !on && !risky && "bg-card-2 text-ink-3",
                            )}
                            onClick={() => toggleKey(key)}
                          >
                            {on ? "✓" : "–"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <RoleBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        perms={perms}
        permGroups={permGroups}
        departments={departments}
        onDone={onReload}
      />

      <Panel title="Golden rules" sub="Non-negotiable access principles">
        <ol className="list-decimal space-y-1 pl-4 text-[12px] text-ink-2">
          {GOLDEN_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ol>
        <p className="mt-3 text-[11px] text-ink-3">
          Future: ABAC · temporary roles · time-based · location-based · AI permission suggestions · workflow automation.
        </p>
      </Panel>
    </div>
  );
}

function RoleBuilderModal({
  open,
  onClose,
  perms,
  permGroups,
  departments,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  perms: PlatformPermission[];
  permGroups: PermissionGroup[];
  departments: Department[];
  onDone: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [description, setDescription] = useState("");
  const [rank, setRank] = useState(45);
  const [icon, setIcon] = useState("shield");
  const [color, setColor] = useState("#2563EB");
  const [dashboard, setDashboard] = useState("/admin");
  const [departmentId, setDepartmentId] = useState("");
  const [groupKeys, setGroupKeys] = useState<string[]>([]);
  const [noExport, setNoExport] = useState(false);
  const [noDelete, setNoDelete] = useState(false);
  const [keys, setKeys] = useState<Set<string>>(new Set(["admin.access", "overview.read", "dashboard.view"]));
  const [busy, setBusy] = useState(false);

  function toggle(k: string) {
    setKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  function toggleGroup(gk: string) {
    const g = permGroups.find((x) => x.key === gk);
    setGroupKeys((prev) => {
      const on = prev.includes(gk);
      const next = on ? prev.filter((x) => x !== gk) : [...prev, gk];
      if (g?.permissionKeys?.length) {
        setKeys((pk) => {
          const n = new Set(pk);
          for (const k of g.permissionKeys!) {
            if (on) n.delete(k);
            else n.add(k);
          }
          n.add("admin.access");
          return n;
        });
      }
      return next;
    });
  }

  async function save() {
    if (!name.trim()) {
      toast("Name required", "danger");
      return;
    }
    setBusy(true);
    const res = await createCustomRole({
      key: key || name,
      name: name.trim(),
      description,
      rank,
      permKeys: [...keys],
      icon,
      color,
      defaultDashboard: dashboard,
      departmentId: departmentId || null,
      groupKeys,
      restrictions: {
        can_export: !noExport,
        can_delete: !noDelete,
        can_edit: true,
      },
    });
    setBusy(false);
    if (!res.ok) toast(res.error || "Create failed", "danger");
    else {
      toast("Custom role created", "success");
      onClose();
      setName("");
      setKey("");
      await onDone();
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Role builder · unlimited custom roles" size="xl">
      <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[12px] font-semibold">Name</span>
            <input className="input mt-1.5" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Key</span>
            <input
              className="input mt-1.5"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="auto from name"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-semibold">Description</span>
            <input className="input mt-1.5" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Icon key</span>
            <input className="input mt-1.5" value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="shield" />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Color</span>
            <input className="input mt-1.5" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Default dashboard</span>
            <input className="input mt-1.5" value={dashboard} onChange={(e) => setDashboard(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Department</span>
            <select className="input mt-1.5" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              <option value="">—</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Rank (lower = less power)</span>
            <input
              className="input mt-1.5"
              type="number"
              min={1}
              max={89}
              value={rank}
              onChange={(e) => setRank(Number(e.target.value) || 45)}
            />
          </label>
          <div className="flex flex-col gap-2 justify-end">
            <label className="flex items-center gap-2 text-[12px]">
              <input type="checkbox" checked={noExport} onChange={(e) => setNoExport(e.target.checked)} />
              Restrict export
            </label>
            <label className="flex items-center gap-2 text-[12px]">
              <input type="checkbox" checked={noDelete} onChange={(e) => setNoDelete(e.target.checked)} />
              Restrict delete
            </label>
          </div>
        </div>

        <div>
          <p className="text-[12px] font-semibold">Permission groups (packs)</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {permGroups.map((g) => {
              const on = groupKeys.includes(g.key);
              return (
                <button
                  key={g.id}
                  type="button"
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                    on ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-2",
                  )}
                  onClick={() => toggleGroup(g.key)}
                >
                  {g.name}
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-[12px] text-ink-3">
          Or toggle individual category × action. Future expansion needs no code change — only new permission keys.
        </p>

        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[900px] text-left text-[11px]">
            <thead>
              <tr className="border-b border-line bg-card-2">
                <th className="px-2 py-2 font-bold">Category</th>
                {PERMISSION_ACTIONS.map((a) => (
                  <th key={a} className="px-1 py-2 text-center font-bold capitalize">
                    {a}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {PERMISSION_CATEGORIES.map((cat) => (
                <tr key={cat}>
                  <td className="px-2 py-1.5 font-semibold capitalize">{cat}</td>
                  {PERMISSION_ACTIONS.map((a) => {
                    const k = `${cat}.${a}`;
                    if (!perms.some((p) => p.key === k)) {
                      return (
                        <td key={a} className="px-1 py-1.5 text-center text-ink-3">
                          ·
                        </td>
                      );
                    }
                    const on = keys.has(k);
                    return (
                      <td key={a} className="px-1 py-1.5 text-center">
                        <button
                          type="button"
                          className={cn(
                            "inline-flex size-6 items-center justify-center rounded-md text-[10px] font-bold",
                            on ? "bg-brand/15 text-brand" : "bg-card-2 text-ink-3",
                          )}
                          onClick={() => toggle(k)}
                        >
                          {on ? "✓" : "–"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void save()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            Save custom role
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ============================== Teams ============================== */

function TeamsPanel({
  teams,
  departments,
  staff,
  can,
  onReload,
}: {
  teams: PlatformTeam[];
  departments: Department[];
  staff: StaffMember[];
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [deptId, setDeptId] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (!can("staff.write") && !can("staff.assign") && !can("*")) {
      toast("Cannot create teams", "danger");
      return;
    }
    setBusy(true);
    const res = await createTeam({
      name,
      key: key || name,
      departmentId: deptId || null,
    });
    setBusy(false);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      toast("Team created", "success");
      setOpen(false);
      setName("");
      await onReload();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-2">
        <p className="text-[13px] text-ink-2">System and custom teams for ops ownership.</p>
        {(can("staff.write") || can("staff.assign") || can("*")) && (
          <button type="button" className={btn("primary", "sm")} onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> Custom team
          </button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => {
          const dept = departments.find((d) => d.id === t.departmentId);
          const members = staff.filter((s) => s.teamIds?.includes(t.id));
          return (
            <div key={t.id} className="card p-3.5">
              <div className="flex items-center gap-2">
                <Building2 className="size-4 text-brand" />
                <p className="text-[13px] font-bold">{t.name}</p>
              </div>
              <p className="mt-1 text-[11px] text-ink-3">{t.description || dept?.name || "Team"}</p>
              <p className="mt-2 text-[12px] text-ink-2">{t.memberCount ?? members.length} members</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {members.slice(0, 4).map((m) => (
                  <span key={m.id} className="rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-semibold">
                    {displayStaffName(m)}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Panel title="Departments" sub="Org structure for staff assignment">
        <div className="flex flex-wrap gap-2">
          {departments.map((d) => (
            <span key={d.id} className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold">
              {d.name}
              <span className="ml-1 text-ink-3">
                ({staff.filter((s) => s.departmentId === d.id).length})
              </span>
            </span>
          ))}
        </div>
      </Panel>

      <Modal open={open} onClose={() => setOpen(false)} title="Create team" size="md">
        <div className="space-y-3">
          <label className="block">
            <span className="text-[12px] font-semibold">Name</span>
            <input className="input mt-1.5" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Key</span>
            <input className="input mt-1.5" value={key} onChange={(e) => setKey(e.target.value)} placeholder="optional" />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Department</span>
            <select className="input mt-1.5" value={deptId} onChange={(e) => setDeptId(e.target.value)}>
              <option value="">—</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className={btn("primary", "sm")} disabled={busy || !name} onClick={() => void create()}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              Create
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/* ============================== Activity ============================== */

function ActivityPanel({ audit, loading }: { audit: AuditEntry[]; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading activity…
      </div>
    );
  }
  if (!audit.length) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="No staff activity yet"
        description="Invites, role changes, permission overrides and security actions appear here."
      />
    );
  }
  return (
    <Panel title="Activity tracking" sub="Every staff action is recorded">
      <Table head={["When", "Actor", "Action", "Subject", "Detail"]}>
        {audit.map((a) => (
          <tr key={a.id}>
            <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
              {a.createdAt ? new Date(a.createdAt).toLocaleString() : "—"}
            </td>
            <td className="px-4 py-2.5 text-[12px] font-semibold">{a.actorName || "—"}</td>
            <td className="px-4 py-2.5 font-mono text-[11px]">{a.action}</td>
            <td className="px-4 py-2.5 text-[12px]">
              {a.subjectType || "—"}
              {a.subjectId ? (
                <span className="block truncate text-[10px] text-ink-3 max-w-[160px]">{a.subjectId}</span>
              ) : null}
            </td>
            <td className="px-4 py-2.5 text-[11px] text-ink-3 max-w-[200px] truncate">
              {a.meta ? JSON.stringify(a.meta) : "—"}
            </td>
          </tr>
        ))}
      </Table>
    </Panel>
  );
}
/* ============================== Analytics §17 ============================== */

function StaffAnalyticsPanel({
  staff,
  metrics,
  loading,
}: {
  staff: StaffMember[];
  metrics: StaffMetrics[];
  loading: boolean;
}) {
  const byId = useMemo(() => {
    const m = new Map<string, StaffMetrics>();
    for (const x of metrics) m.set(x.staffId, x);
    return m;
  }, [metrics]);

  const totals = useMemo(() => {
    return metrics.reduce(
      (acc, m) => ({
        tickets: acc.tickets + m.ticketsClosed,
        communities: acc.communities + m.communitiesModerated,
        businesses: acc.businesses + m.businessesApproved,
        courses: acc.courses + m.coursesPublished,
        hours: acc.hours + m.workingMinutes7d,
      }),
      { tickets: 0, communities: 0, businesses: 0, courses: 0, hours: 0 },
    );
  }, [metrics]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading analytics…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Working hours (7d)" value={formatMinutes(totals.hours)} icon={Clock} tone="info" />
        <Kpi label="Tickets closed" value={String(totals.tickets)} icon={Check} tone="success" />
        <Kpi label="Communities moderated" value={String(totals.communities)} icon={UsersRound} tone="ai" />
        <Kpi label="Businesses approved" value={String(totals.businesses)} icon={Building2} tone="brand" />
        <Kpi label="Courses published" value={String(totals.courses)} icon={Gauge} tone="warning" />
      </div>
      <Panel title="Staff performance" sub="Login time · hours · response · score">
        <Table
          head={[
            "Staff",
            "Last login",
            "Hours (7d)",
            "Tickets",
            "Communities",
            "Businesses",
            "Courses",
            "Resp.",
            "Score",
          ]}
        >
          {staff
            .filter((s) => s.status === "active" || byId.has(s.id))
            .map((s) => {
              const m = byId.get(s.id);
              return (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 text-[13px] font-semibold">{displayStaffName(s)}</td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
                    {(m?.lastLoginAt || s.lastLoginAt)
                      ? new Date(m?.lastLoginAt || s.lastLoginAt!).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-[12px]">{m ? formatMinutes(m.workingMinutes7d) : "—"}</td>
                  <td className="px-4 py-2.5 text-[12px]">{m?.ticketsClosed ?? 0}</td>
                  <td className="px-4 py-2.5 text-[12px]">{m?.communitiesModerated ?? 0}</td>
                  <td className="px-4 py-2.5 text-[12px]">{m?.businessesApproved ?? 0}</td>
                  <td className="px-4 py-2.5 text-[12px]">{m?.coursesPublished ?? 0}</td>
                  <td className="px-4 py-2.5 text-[12px]">
                    {m?.avgResponseSeconds ? `${Math.round(m.avgResponseSeconds / 60)}m` : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill tone={((m?.performanceScore ?? 0) >= 50 ? "success" : "muted") as Tone}>
                      {m?.performanceScore?.toFixed?.(0) ?? 0}
                    </Pill>
                  </td>
                </tr>
              );
            })}
        </Table>
      </Panel>
    </div>
  );
}

/* ============================== Audit logs §18 ============================== */

function EnrichedAuditPanel({
  entries,
  loading,
  can,
  onReload,
}: {
  entries: EnrichedAudit[];
  loading: boolean;
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return entries;
    return entries.filter((e) =>
      [e.action, e.actorName, e.subjectType, e.subjectId, e.reason, e.locationPath, e.ipAddress]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(n),
    );
  }, [entries, q]);

  async function onRollback(id: string) {
    if (!can("audit.configure") && !can("security.write") && !can("*")) {
      toast("No permission to rollback", "danger");
      return;
    }
    const res = await rollbackAudit(id, "Manual rollback from admin");
    if (!res.ok) toast(res.error || "Rollback failed", "danger");
    else {
      toast("Audit entry marked rolled back", "success");
      await onReload();
    }
  }

  async function seedDemoActions() {
    await Promise.all([
      logAuditEvent({ action: AUDIT_ACTIONS.userViewed, subjectType: "user", subjectId: "demo", locationPath: "/admin/users" }),
      logAuditEvent({
        action: AUDIT_ACTIONS.businessEdited,
        subjectType: "business",
        subjectId: "demo",
        oldValue: { city: "Surat" },
        newValue: { city: "Ahmedabad" },
        reason: "Address correction",
      }),
      logAuditEvent({ action: AUDIT_ACTIONS.communityApproved, subjectType: "community", subjectId: "demo" }),
      logAuditEvent({ action: AUDIT_ACTIONS.refundIssued, subjectType: "payment", subjectId: "demo", newValue: { amount: 500 } }),
      logAuditEvent({ action: AUDIT_ACTIONS.subscriptionUpdated, subjectType: "subscription", subjectId: "demo" }),
      logAuditEvent({ action: AUDIT_ACTIONS.roleChanged, subjectType: "platform_staff", subjectId: "demo", oldValue: { role: "support_executive" }, newValue: { role: "operations_manager" } }),
    ]);
    toast("Sample audit events logged", "success");
    await onReload();
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading audit logs…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-sm" placeholder="Search who / what / where…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={btn("ghost", "sm")} onClick={() => void seedDemoActions()}>
          Log sample events
        </button>
      </div>
      <Panel title="Audit logs" sub="Who · What · When · Where · Old · New · Reason · IP · Device · Rollback">
        {!filtered.length ? (
          <EmptyState
            title="No audit entries"
            description="User Viewed, Business Edited, Community Approved, Refund Issued, Subscription Updated, Role Changed — everything is logged."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-line">
                  {["When", "Who", "What", "Where", "Old", "New", "Reason", "IP", "Device", ""].map((h) => (
                    <th key={h} className="px-3 py-2 text-[11px] font-bold uppercase text-ink-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((e) => (
                  <tr key={e.id} className={cn(e.rolledBack && "opacity-50")}>
                    <td className="px-3 py-2 whitespace-nowrap text-ink-3">
                      {e.createdAt ? new Date(e.createdAt).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-2 font-semibold">{e.actorName || "—"}</td>
                    <td className="px-3 py-2">
                      <span className="font-semibold">{e.action}</span>
                      {e.subjectType ? (
                        <span className="block text-[10px] text-ink-3">
                          {e.subjectType}:{e.subjectId}
                        </span>
                      ) : null}
                      {e.rolledBack ? <Pill tone="muted">rolled back</Pill> : null}
                    </td>
                    <td className="px-3 py-2 text-ink-3 font-mono text-[11px]">{e.locationPath || "—"}</td>
                    <td className="px-3 py-2 max-w-[120px] truncate text-[11px] text-ink-3">
                      {e.oldValue != null ? JSON.stringify(e.oldValue) : "—"}
                    </td>
                    <td className="px-3 py-2 max-w-[120px] truncate text-[11px] text-ink-3">
                      {e.newValue != null ? JSON.stringify(e.newValue) : "—"}
                    </td>
                    <td className="px-3 py-2 text-ink-3">{e.reason || "—"}</td>
                    <td className="px-3 py-2 text-ink-3">{e.ipAddress || "—"}</td>
                    <td className="px-3 py-2 text-ink-3">{e.device || "—"}</td>
                    <td className="px-3 py-2">
                      {!e.rolledBack && (can("audit.configure") || can("security.write") || can("*")) && (
                        <button type="button" className={btn("ghost", "sm")} onClick={() => void onRollback(e.id)} title="Rollback">
                          <Undo2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ============================== Security §19 ============================== */

function SecurityPanel({
  policy,
  devices,
  can,
  onReload,
}: {
  policy: SecurityPolicy | null;
  devices: StaffDevice[];
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    require2fa: policy?.require2fa ?? true,
    allowPasskeys: policy?.allowPasskeys ?? true,
    requireDeviceApproval: policy?.requireDeviceApproval ?? false,
    sessionTimeoutMin: policy?.sessionTimeoutMin ?? 480,
    ipAllowlist: (policy?.ipAllowlist ?? []).join(", "),
    ipBlocklist: (policy?.ipBlocklist ?? []).join(", "),
    departmentOnly: policy?.departmentOnly ?? false,
    forceLogoutOnRoleChange: policy?.forceLogoutOnRoleChange ?? true,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!policy) return;
    setForm({
      require2fa: policy.require2fa,
      allowPasskeys: policy.allowPasskeys,
      requireDeviceApproval: policy.requireDeviceApproval,
      sessionTimeoutMin: policy.sessionTimeoutMin,
      ipAllowlist: policy.ipAllowlist.join(", "),
      ipBlocklist: policy.ipBlocklist.join(", "),
      departmentOnly: policy.departmentOnly,
      forceLogoutOnRoleChange: policy.forceLogoutOnRoleChange,
    });
  }, [policy]);

  async function save() {
    if (!can("security.configure") && !can("security.write") && !can("*")) {
      toast("No security permission", "danger");
      return;
    }
    setBusy(true);
    const res = await updateSecurityPolicy({
      require2fa: form.require2fa,
      allowPasskeys: form.allowPasskeys,
      requireDeviceApproval: form.requireDeviceApproval,
      sessionTimeoutMin: form.sessionTimeoutMin,
      ipAllowlist: form.ipAllowlist.split(",").map((x) => x.trim()).filter(Boolean),
      ipBlocklist: form.ipBlocklist.split(",").map((x) => x.trim()).filter(Boolean),
      departmentOnly: form.departmentOnly,
      forceLogoutOnRoleChange: form.forceLogoutOnRoleChange,
    });
    setBusy(false);
    if (!res.ok) toast(res.error || "Save failed", "danger");
    else {
      toast("Security policy saved", "success");
      await onReload();
    }
  }

  return (
    <div className="space-y-4">
      <Panel title="Security policy" sub="2FA · Passkeys · Devices · IP · Session · Department">
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["require2fa", "Two-factor authentication required"],
              ["allowPasskeys", "Passkeys allowed"],
              ["requireDeviceApproval", "Device approval required"],
              ["departmentOnly", "Department data restrictions"],
              ["forceLogoutOnRoleChange", "Force logout on role change"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={form[k] as boolean}
                onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
          <label className="block">
            <span className="text-[12px] font-semibold">Session timeout (minutes)</span>
            <input
              className="input mt-1.5"
              type="number"
              min={15}
              max={10080}
              value={form.sessionTimeoutMin}
              onChange={(e) => setForm((f) => ({ ...f, sessionTimeoutMin: Number(e.target.value) || 480 }))}
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-semibold">IP allowlist (comma-separated)</span>
            <input
              className="input mt-1.5"
              value={form.ipAllowlist}
              onChange={(e) => setForm((f) => ({ ...f, ipAllowlist: e.target.value }))}
              placeholder="empty = all allowed"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-[12px] font-semibold">IP blocklist</span>
            <input
              className="input mt-1.5"
              value={form.ipBlocklist}
              onChange={(e) => setForm((f) => ({ ...f, ipBlocklist: e.target.value }))}
            />
          </label>
        </div>
        <div className="mt-4">
          <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void save()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Shield className="size-3.5" />}
            Save security policy
          </button>
        </div>
      </Panel>

      <Panel title="Device approval" sub={`${devices.length} registered devices`}>
        {!devices.length ? (
          <p className="text-[12px] text-ink-3">Devices appear when staff open the admin console.</p>
        ) : (
          <Table head={["Device", "Status", "Last seen", ""]}>
            {devices.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-[13px]">{d.deviceLabel}</p>
                  <p className="text-[10px] text-ink-3 truncate max-w-[240px]">{d.userAgent}</p>
                </td>
                <td className="px-4 py-2.5">
                  <Pill
                    tone={
                      d.status === "approved"
                        ? "success"
                        : d.status === "pending"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {d.status}
                  </Pill>
                </td>
                <td className="px-4 py-2.5 text-[12px] text-ink-3">
                  {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : "—"}
                </td>
                <td className="px-4 py-2.5">
                  <div className="flex gap-1">
                    {d.status !== "approved" && (
                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => void setDeviceStatus(d.id, "approved").then(onReload)}
                      >
                        <Check className="size-3.5" />
                      </button>
                    )}
                    {d.status !== "blocked" && (
                      <button
                        type="button"
                        className={btn("ghost", "sm")}
                        onClick={() => void setDeviceStatus(d.id, "blocked").then(onReload)}
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

/* ============================== Approvals §20 ============================== */

function ApprovalsPanel({
  workflows,
  requests,
  can,
  onReload,
}: {
  workflows: ApprovalWorkflow[];
  requests: ApprovalRequest[];
  can: (p: string) => boolean;
  onReload: () => Promise<void>;
}) {
  const [demoOpen, setDemoOpen] = useState(false);
  const [wfKey, setWfKey] = useState("community_created");
  const [title, setTitle] = useState("New community: Hyderabad Founders");
  const [entityId, setEntityId] = useState(() => `demo-${Date.now()}`);
  const [busy, setBusy] = useState(false);

  async function createDemo() {
    setBusy(true);
    const res = await submitApproval({
      workflowKey: wfKey,
      entityType: workflows.find((w) => w.key === wfKey)?.entityType || "community",
      entityId,
      title,
      reason: "Submitted for multi-step approval",
      payload: { source: "admin-demo" },
    });
    setBusy(false);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      toast("Approval request submitted", "success");
      setDemoOpen(false);
      await onReload();
    }
  }

  async function decide(id: string, decision: "approve" | "reject") {
    const res = await decideApproval(id, decision);
    if (!res.ok) toast(res.error || "Failed", "danger");
    else {
      toast(decision === "approve" ? "Step approved" : "Request rejected", decision === "approve" ? "success" : "danger");
      await onReload();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2">
        <p className="text-[13px] text-ink-2">
          Example: Community Created → Community Moderator → Operations Manager
        </p>
        <button type="button" className={btn("primary", "sm")} onClick={() => setDemoOpen(true)}>
          <Plus className="size-3.5" /> Submit request
        </button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {workflows.map((w) => (
          <div key={w.id} className="card p-3.5">
            <p className="text-[13px] font-bold">{w.name}</p>
            <p className="mt-1 text-[11px] text-ink-3">{w.description}</p>
            <ol className="mt-3 space-y-1.5">
              {w.steps.map((st) => (
                <li key={st.id} className="flex items-start gap-2 text-[12px]">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[10px] font-bold text-brand">
                    {st.stepOrder}
                  </span>
                  <span>
                    <span className="font-semibold">{st.name}</span>
                    <span className="block text-[10px] text-ink-3">
                      {st.requiredRoleKey || st.requiredPermission || "Any staff"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <Panel title="Open & recent requests" sub={`${requests.filter((r) => r.status === "pending").length} pending`}>
        {!requests.length ? (
          <EmptyState title="No approval requests" description="Submit a community, business, refund or role-change request to start a chain." />
        ) : (
          <Table head={["Request", "Workflow", "Step", "Status", "By", ""]}>
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-2.5">
                  <p className="text-[13px] font-semibold">{r.title}</p>
                  <p className="text-[10px] text-ink-3">
                    {r.entityType}:{r.entityId}
                  </p>
                </td>
                <td className="px-4 py-2.5 text-[12px]">{r.workflowName || "—"}</td>
                <td className="px-4 py-2.5 text-[12px]">Step {r.currentStep}</td>
                <td className="px-4 py-2.5">
                  <Pill
                    tone={
                      r.status === "approved"
                        ? "success"
                        : r.status === "pending"
                          ? "warning"
                          : "danger"
                    }
                  >
                    {r.status}
                  </Pill>
                </td>
                <td className="px-4 py-2.5 text-[12px]">{r.requesterName || "—"}</td>
                <td className="px-4 py-2.5">
                  {r.status === "pending" && (
                    <div className="flex gap-1">
                      <button type="button" className={btn("ghost", "sm")} onClick={() => void decide(r.id, "approve")}>
                        <Check className="size-3.5" />
                      </button>
                      <button type="button" className={btn("ghost", "sm")} onClick={() => void decide(r.id, "reject")}>
                        <X className="size-3.5" />
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Modal open={demoOpen} onClose={() => setDemoOpen(false)} title="Submit approval request" size="md">
        <div className="space-y-3">
          <label className="block">
            <span className="text-[12px] font-semibold">Workflow</span>
            <select className="input mt-1.5" value={wfKey} onChange={(e) => setWfKey(e.target.value)}>
              {workflows.map((w) => (
                <option key={w.id} value={w.key}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Title</span>
            <input className="input mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold">Entity ID</span>
            <input className="input mt-1.5" value={entityId} onChange={(e) => setEntityId(e.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => setDemoOpen(false)}>
              Cancel
            </button>
            <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void createDemo()}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              Submit
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
