"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  Ban,
  BadgeCheck,
  Bell,
  Blocks,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  GitBranch,
  Layers,
  FileText,
  Flag,
  Gauge,
  Gift,
  GraduationCap,
  HardDrive,
  IndianRupee,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  UsersRound,
  Wallet,
  Webhook,
  Zap,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { StorageSection } from "@/components/admin/storage-settings";
import { Tabs } from "@/components/ui/tabs";
import {
  addCoupon,
  deleteCoupon,
  grantComp,
  revokeComp,
  toast,
  toggleCoupon,
  setDemoData,
  updatePlanPrice,
  useStore,
} from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { couponLabel, getPlan, PLAN_ORDER, PLANS as CATALOG, type PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";
import {
  ADMIN_REPORTS,
  ADMIN_USERS,
  API_KEYS,
  AUDIT_LOG,
  CORE_APIS,
  DB_SERVICES,
  DB_TABLES,
  ENDPOINT_METRICS,
  FEATURE_FLAGS,
  INDEX_KINDS,
  INTEGRATIONS,
  PARTITIONS,
  PERF_GOALS,
  PLANS,
  RATE_LIMITS,
  SCALING,
  SDKS,
  TICKETS,
  TRANSACTIONS,
  WEBHOOK_DELIVERIES,
  WEBHOOK_EVENTS,
  WEBHOOKS,
  type AdminUser,
  type UserStatus,
} from "./data";
import { UserDetail, download } from "./user-detail";
import { CommunityAdmin } from "./community-admin";
import { BusinessesAdmin } from "./businesses-admin";
import { ModerationAdmin } from "./moderation-admin";
import { MobileConfigSection } from "./mobile-config";
import { AiAdmin } from "./ai-admin";
import { CmsAdmin } from "./cms-admin";
import { SeoAdmin } from "./seo-admin";
import { CommunicationsAdmin } from "./communications-admin";
import { MonetizationAdmin } from "./monetization-admin";
import { ReferralsAdmin } from "./referrals-admin";
import { SECURITY_LEVELS } from "./data";
import { LmsAdmin } from "./lms-admin";
import { EventsAdmin } from "./events-admin";
import { StaffAdmin } from "./staff-admin";
import { SecurityAdmin } from "./security-admin";
import { useStaffAccess } from "./staff-access";
import { SLUG_PERMISSION } from "@/lib/platform-rbac";
import { EmptyState } from "@/components/ui/empty-state";
import { logAuditEvent } from "@/lib/platform-staff-ops";
import { Donut, Kpi, MiniBars, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const GROWTH = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

function SectionGuard({ slug, children }: { slug: string; children: React.ReactNode }) {
  const { canSlug, can, ready } = useStaffAccess();
  if (!ready) {
    return <div className="py-16 text-center text-sm text-ink-3">Checking permissions…</div>;
  }
  if (!canSlug(slug) && !can("*")) {
    const need = SLUG_PERMISSION[slug] ?? "admin.access";
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Access denied"
        description={`You need the “${need}” permission for this section. Ask a Platform Owner or Super Admin to update your role.`}
      />
    );
  }
  return <>{children}</>;
}

/* ============================== registry ================================== */

export function AdminSection({ slug }: { slug: string }) {
  let body: React.ReactNode;
  switch (slug) {
    case "": body = <Overview />; break;
    case "users": body = <UsersSection />; break;
    case "businesses": body = <BusinessesAdmin />; break;
    case "marketplace": body = <Marketplace />; break;
    case "communities": body = <CommunityAdmin />; break;
    case "learning": body = <LmsAdmin />; break;
    case "events": body = <EventsAdmin />; break;
    case "moderation": body = <ModerationAdmin />; break;
    case "crm": body = <Crm />; break;
    case "support": body = <Support />; break;
    case "security": body = <SecurityAdmin />; break;
    case "staff": body = <StaffAdmin />; break;
    case "logs": body = <Logs />; break;
    case "analytics": body = <Analytics />; break;
    case "ai": body = <AiAdmin />; break;
    case "communications": body = <CommunicationsAdmin />; break;
    case "finance": body = <Finance />; break;
    case "referrals": body = <ReferralsAdmin />; break;
    case "notifications": body = <Notifications />; break;
    case "mobile": body = <MobileConfigSection />; break;
    case "feed-promo": body = <CmsAdmin defaultTab="feed" />; break;
    case "flags": body = <Flags />; break;
    case "cms": body = <CmsAdmin />; break;
    case "seo": body = <SeoAdmin />; break;
    case "reports": body = <Reports />; break;
    case "integrations": body = <Integrations />; break;
    case "database": body = <DatabaseSection />; break;
    case "storage": body = <StorageSection />; break;
    default: body = <Overview />;
  }
  return <SectionGuard slug={slug === "" ? "" : slug}>{body}</SectionGuard>;
}

/* ================================ Overview ================================ */

function Overview() {
  const health = [
    { label: "API", value: 100, tone: "success" as Tone, note: "Ready" },
    { label: "Database", value: 100, tone: "success" as Tone, note: "Supabase" },
    { label: "Storage", value: 100, tone: "success" as Tone, note: "Buckets" },
    { label: "Auth", value: 100, tone: "success" as Tone, note: "Live" },
  ];
  return (
    <div className="space-y-5">
      <SectionHead
        title="Platform overview"
        sub="Clean console — metrics fill from live activity only. No demo numbers."
        actions={
          <button type="button" onClick={() => toast("Nothing to export yet", "info")} className={btn("soft", "sm")}>
            <Download className="size-3.5" /> Export
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Daily active users" value="0" icon={Users} tone="brand" />
        <Kpi label="Monthly active" value="0" icon={UsersRound} tone="info" />
        <Kpi label="Verified businesses" value="0" icon={Building2} tone="success" />
        <Kpi label="Marketplace GMV" value="—" icon={Store} tone="warning" />
        <Kpi label="MRR" value="—" icon={Wallet} tone="success" />
        <Kpi label="AI spend (mo)" value="—" icon={Sparkles} tone="ai" />
        <Kpi label="Open reports" value={String(ADMIN_REPORTS.length)} icon={ShieldAlert} tone="danger" />
        <Kpi label="Admin accounts" value={String(ADMIN_USERS.length)} icon={Activity} tone="info" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Platform growth" sub="New signups · no data yet" className="lg:col-span-2">
          <MiniBars data={[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]} tone="brand" className="h-40" />
          <p className="mt-2 text-[12px] text-ink-3">Growth chart stays flat until real signups are tracked.</p>
        </Panel>
        <Panel title="System health" sub="Services">
          <div className="grid grid-cols-2 gap-3">
            {health.map((h) => (
              <div key={h.label} className="flex flex-col items-center gap-1.5 text-center">
                <Donut value={h.value} tone={h.tone} />
                <p className="text-[12px] font-bold">{h.label}</p>
                <p className="text-[10px] text-ink-3">{h.note}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Moderation queue" sub="Needs a human" action={<a href="/admin/moderation" className="text-[11px] font-bold text-brand">Open</a>}>
          {ADMIN_REPORTS.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-3">Queue is empty — no open reports.</p>
          ) : (
            <div className="space-y-2">
              {ADMIN_REPORTS.slice(0, 4).map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl bg-card-2 px-3 py-2">
                  <ShieldAlert className="size-4 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">{r.subject}</p>
                    <p className="text-[10px] text-ink-3">{r.kind} · {r.reason}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title="Recent admin activity" sub="Audit log" action={<a href="/admin/logs" className="text-[11px] font-bold text-brand">All logs</a>}>
          {AUDIT_LOG.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No audit events yet.</p>
          ) : (
            <div className="space-y-2">
              {AUDIT_LOG.slice(0, 5).map((a, i) => (
                <div key={i} className="flex items-center gap-3 text-[12px]">
                  <span className="w-10 shrink-0 text-[10px] text-ink-3">{a.time}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <b className="font-semibold">{a.actor}</b> · {a.action}{" "}
                    <span className="text-ink-3">{a.target}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ================================= Users ================================= */

const USER_PILL: Record<UserStatus, Tone> = { active: "success", pending: "warning", suspended: "muted", banned: "danger" };

function parseAccountStatus(raw: unknown): UserStatus {
  const v = typeof raw === "string" ? raw.toLowerCase() : "";
  if (v === "suspended" || v === "pending" || v === "banned") return v;
  return "active";
}

function UsersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | UserStatus>("all");
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [loadingUsers, setLoadingUsers] = useState(false);
  /** user_id → AI request count (and tokens) for list column */
  const [aiUsageMap, setAiUsageMap] = useState<Record<string, { requests: number; tokens: number }>>({});

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      const { listAllUserAiUsage } = await import("@/lib/ai-services");
      if (!supabase) {
        setUsers([]);
        return;
      }

      // Prefer full columns; fall back if account_status migration not applied yet
      let data: Record<string, unknown>[] | null = null;
      let error: { message: string } | null = null;
      {
        const res = await supabase
          .from("profiles")
          .select(
            "id, name, email, role, trust_score, created_at, phone, city, company, handle, avatar_url, verified, bio, website, account_status",
          )
          .order("created_at", { ascending: false })
          .limit(500);
        if (res.error && /account_status/i.test(res.error.message)) {
          const fb = await supabase
            .from("profiles")
            .select(
              "id, name, email, role, trust_score, created_at, phone, city, company, handle, avatar_url, verified, bio, website",
            )
            .order("created_at", { ascending: false })
            .limit(500);
          data = (fb.data as Record<string, unknown>[] | null) ?? null;
          error = fb.error;
        } else {
          data = (res.data as Record<string, unknown>[] | null) ?? null;
          error = res.error;
        }
      }

      const usage = await listAllUserAiUsage();
      if (error || !data) {
        if (error) toast(error.message, "danger");
        setUsers([]);
        return;
      }

      const ids = data.map((r) => String(r.id || "")).filter(Boolean);
      const bizCount = new Map<string, number>();
      if (ids.length) {
        const { data: owned } = await supabase.from("businesses").select("owner_id").in("owner_id", ids);
        for (const row of owned ?? []) {
          const oid = String((row as { owner_id?: string }).owner_id || "");
          if (oid) bizCount.set(oid, (bizCount.get(oid) ?? 0) + 1);
        }
        const { data: memberships } = await supabase
          .from("business_members")
          .select("user_id, business_id")
          .in("user_id", ids)
          .eq("status", "active");
        // Union memberships with ownership (don't double-count same business if we only have counts)
        // For list KPI we use max(owned, memberships) approx — count distinct via set per user is heavy;
        // show owned count primarily, bump if memberships exist without ownership rows.
        const memberOnly = new Map<string, Set<string>>();
        for (const m of memberships ?? []) {
          const uid = String((m as { user_id: string }).user_id);
          const bid = String((m as { business_id: string }).business_id);
          if (!memberOnly.has(uid)) memberOnly.set(uid, new Set());
          memberOnly.get(uid)!.add(bid);
        }
        for (const [uid, set] of memberOnly) {
          const ownedN = bizCount.get(uid) ?? 0;
          bizCount.set(uid, Math.max(ownedN, set.size));
        }
      }

      const remote: AdminUser[] = data.map((r) => {
        const id = (r.id as string) || undefined;
        return {
          id,
          name: (r.name as string) || "Member",
          email: (r.email as string) || "",
          role: (r.role as string) || "Member",
          status: parseAccountStatus(r.account_status),
          trust: typeof r.trust_score === "number" ? r.trust_score : 0,
          joined: r.created_at
            ? new Date(String(r.created_at)).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "—",
          createdAt: r.created_at ? String(r.created_at) : undefined,
          phone: (r.phone as string) || undefined,
          city: (r.city as string) || undefined,
          company: (r.company as string) || undefined,
          handle: (r.handle as string) || undefined,
          avatarUrl: (r.avatar_url as string) || undefined,
          verified: r.verified === true,
          bio: (r.bio as string) || undefined,
          website: (r.website as string) || undefined,
          businessCount: id ? bizCount.get(id) ?? 0 : 0,
        };
      });
      setUsers(remote.filter((u) => u.email || u.name));
      if (usage.data) {
        const map: Record<string, { requests: number; tokens: number }> = {};
        for (const [uid, row] of Object.entries(usage.data)) {
          map[uid] = { requests: row.requests, tokens: row.total_tokens };
        }
        setAiUsageMap(map);
      }
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    let ch: { unsubscribe?: () => void } | null = null;
    let cancelled = false;
    (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const channel = supabase
        .channel("admin-users")
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
          void loadUsers();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "businesses" }, () => {
          void loadUsers();
        })
        .subscribe();
      ch = channel;
      // Unmounted before the async import resolved — tear the channel down now,
      // otherwise this fixed-name ("admin-users") channel is orphaned forever.
      if (cancelled) {
        ch = null;
        void supabase.removeChannel(channel as Parameters<typeof supabase.removeChannel>[0]);
      }
    })();
    return () => {
      cancelled = true;
      void (async () => {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase && ch) void supabase.removeChannel(ch as Parameters<typeof supabase.removeChannel>[0]);
      })();
    };
  }, [loadUsers]);

  const filtered = users.filter((u) => {
    if (statusFilter !== "all" && u.status !== statusFilter) return false;
    const hay = [u.name, u.email, u.role, u.phone, u.city, u.company, u.handle]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  async function setStatus(email: string, status: UserStatus, msg: string) {
    const target = users.find((u) => u.email === email);
    setUsers((list) => list.map((u) => (u.email === email ? { ...u, status } : u)));
    setSelected((sel) => (sel && sel.email === email ? { ...sel, status } : sel));

    if (target?.id) {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          const { error } = await supabase
            .from("profiles")
            .update({ account_status: status, updated_at: new Date().toISOString() })
            .eq("id", target.id);
          if (error) {
            // Revert optimistic if column/RLS blocks
            toast(error.message, "danger");
            void loadUsers();
            return;
          }
          void logAuditEvent({
            action: status === "banned" ? "User Banned" : status === "suspended" ? "User Suspended" : "User Status Updated",
            subjectType: "user",
            subjectId: target.id,
            oldValue: { status: target.status },
            newValue: { status },
          });
        }
      } catch {
        /* offline */
      }
    }
    toast(msg, status === "banned" || status === "suspended" ? "danger" : "success");
  }

  async function removeUser(email: string, mode: "soft" | "hard" = "soft", reason?: string) {
    const target = users.find((u) => u.email === email);
    if (!target?.id) {
      // Local-only staged row
      setUsers((list) => list.filter((u) => u.email !== email));
      setSelected(null);
      toast("Removed staged row (no Supabase id)", "info");
      return;
    }

    const { hardDeleteUserProfile, softDeleteUserProfile } = await import("@/lib/admin-users");
    const res =
      mode === "hard"
        ? await hardDeleteUserProfile(target.id, reason)
        : await softDeleteUserProfile(target.id, reason);

    if (!res.ok) {
      toast(res.error || "Could not delete user profile", "danger");
      return;
    }

    setUsers((list) => list.filter((u) => u.id !== target.id && u.email !== email));
    setSelected(null);
    toast(
      mode === "hard"
        ? `${target.name} profile removed (businesses kept)`
        : `${target.name} profile banned (businesses kept)`,
      "danger",
    );
  }

  function exportCsv() {
    const head = "name,email,role,status,trust,city,phone,company,businesses,joined";
    const rows = users.map((u) =>
      [u.name, u.email, u.role, u.status, u.trust, u.city ?? "", u.phone ?? "", u.company ?? "", u.businessCount ?? 0, u.joined]
        .map((c) => `"${String(c).replace(/"/g, '""')}"`)
        .join(","),
    );
    download(`unikbiz-users-${users.length}.csv`, [head, ...rows].join("\n"), "text/csv");
    toast(`Exported ${users.length} users (CSV)`, "success");
  }

  function runImport() {
    toast("Import creates local preview only — invite users via signup or staff invite for real accounts.", "info");
    const lines = importText.split("\n").map((l) => l.trim()).filter(Boolean).filter((l) => !/^name\s*,/i.test(l));
    const added: AdminUser[] = [];
    for (const line of lines) {
      const [name, email, role] = line.split(",").map((x) => x?.trim());
      if (!name || !email) continue;
      if (users.some((u) => u.email === email) || added.some((u) => u.email === email)) continue;
      added.push({ name, email, role: role || "Member", status: "pending", trust: 0, joined: "import", businessCount: 0 });
    }
    if (added.length) {
      setUsers((list) => [...added, ...list]);
      toast(`${added.length} row${added.length === 1 ? "" : "s"} staged (not written to auth)`, "info");
    } else {
      toast("No new users found in the paste", "info");
    }
    setImportText("");
    setImportOpen(false);
  }

  if (selected) {
    return (
      <UserDetail
        user={selected}
        onBack={() => setSelected(null)}
        onStatus={setStatus}
        onDelete={removeUser}
        onUserPatched={(patch) => {
          setUsers((list) =>
            list.map((u) => (u.email === selected.email || (selected.id && u.id === selected.id) ? { ...u, ...patch } : u)),
          );
          setSelected((sel) => (sel ? { ...sel, ...patch } : sel));
        }}
      />
    );
  }

  const suspendedN = users.filter((u) => u.status === "suspended" || u.status === "banned").length;
  const withBiz = users.filter((u) => (u.businessCount ?? 0) > 0).length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="User management"
        sub={
          loadingUsers
            ? "Loading every profile from Supabase…"
            : `${users.length} user${users.length === 1 ? "" : "s"} · live · ${withBiz} with businesses`
        }
        actions={
          <>
            <button type="button" onClick={() => void loadUsers()} className={btn("soft", "sm")} disabled={loadingUsers}>
              <RefreshCw className={cn("size-3.5", loadingUsers && "animate-spin")} /> Refresh
            </button>
            <button type="button" onClick={() => setImportOpen(true)} className={btn("soft", "sm")}>
              <Upload className="size-3.5" /> Import
            </button>
            <button type="button" onClick={exportCsv} className={btn("soft", "sm")}>
              <Download className="size-3.5" /> Export
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Users" value={loadingUsers ? "…" : String(users.length)} icon={Users} tone="brand" />
        <Kpi label="With businesses" value={loadingUsers ? "…" : String(withBiz)} icon={Building2} tone="info" />
        <Kpi label="Suspended / banned" value={loadingUsers ? "…" : String(suspendedN)} icon={Ban} tone="danger" />
        <Kpi
          label="Avg trust"
          value={
            loadingUsers || !users.length
              ? "…"
              : String(Math.round(users.reduce((a, u) => a + u.trust, 0) / users.length))
          }
          icon={ShieldCheck}
          tone="success"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, email, role, phone, city, company…"
          className="input w-full sm:max-w-sm"
        />
        <div className="flex flex-wrap gap-1">
          {(["all", "active", "pending", "suspended", "banned"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition",
                statusFilter === f ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:bg-card-2/80",
              )}
            >
              {f === "all" ? "All" : f}
            </button>
          ))}
        </div>
      </div>

      {loadingUsers && users.length === 0 ? (
        <div className="py-16 text-center text-sm text-ink-3">Loading users…</div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {users.length === 0 ? "No profiles in Supabase yet." : "No users match your filters."}
        </div>
      ) : (
        <Table head={["User", "Role", "Businesses", "Trust", "AI uses", "Status", "Joined", "Actions"]}>
          {filtered.map((u) => {
            const ai = u.id ? aiUsageMap[u.id] : undefined;
            const aiRequests = ai?.requests ?? 0;
            return (
              <tr
                key={u.id || u.email}
                className="cursor-pointer hover:bg-card-2/50"
                onClick={() => setSelected(u)}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={u.name} src={u.avatarUrl} size={30} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{u.name}</p>
                      <p className="truncate text-[11px] text-ink-3">{u.email || "—"}</p>
                      {u.city || u.company ? (
                        <p className="truncate text-[10px] text-ink-3">
                          {[u.company, u.city].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-ink-2">{u.role}</td>
                <td className="px-4 py-2.5 font-semibold tabular-nums">{u.businessCount ?? 0}</td>
                <td className="px-4 py-2.5 font-semibold">{u.trust}</td>
                <td className="px-4 py-2.5">
                  {aiRequests > 0 ? (
                    <span className="inline-flex flex-col">
                      <span className="inline-flex items-center gap-1 text-[13px] font-bold text-ai">
                        <Sparkles className="size-3.5" />
                        {aiRequests.toLocaleString()}
                      </span>
                      {ai?.tokens ? (
                        <span className="text-[10px] text-ink-3">{ai.tokens.toLocaleString()} tok</span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-[12px] text-ink-3">0</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <Pill tone={USER_PILL[u.status]}>{u.status}</Pill>
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{u.joined}</td>
                <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={() => setSelected(u)} className={btn("soft", "sm")}>
                      View
                    </button>
                    {u.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => void setStatus(u.email, "active", `${u.name} approved`)}
                        className={btn("primary", "sm")}
                      >
                        Approve
                      </button>
                    )}
                    {u.status !== "banned" && u.status !== "suspended" && (
                      <button
                        type="button"
                        onClick={() => void setStatus(u.email, "suspended", `${u.name} suspended`)}
                        aria-label="Suspend"
                        className={btn("soft", "sm")}
                      >
                        <Ban className="size-3.5 text-danger" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import users" sub="Paste CSV rows — name, email, role (one per line). Staged only until auth invite exists.">
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder={"name,email,role\nRavi Kumar,ravi@acme.in,Business\nSara Shaikh,sara@acme.in,Member"}
          className="min-h-36 w-full resize-y rounded-xl border border-line bg-card p-3 font-mono text-[12px] outline-none placeholder:text-ink-3 focus:border-brand/40"
        />
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={() => { setImportText("name,email,role\n"); }} className="text-[11px] font-semibold text-brand">Insert header row</button>
          <button type="button" onClick={runImport} disabled={!importText.trim()} className={btn("primary", "md", "disabled:opacity-40")}><Upload className="size-4" /> Import users</button>
        </div>
      </Modal>
    </div>
  );
}

/* ============================== Marketplace =============================== */

function Marketplace() {
  const products = useStore((s) => s.products).length;
  const rfqs = useStore((s) => s.rfqs).length;
  return (
    <div className="space-y-4">
      <SectionHead title="Marketplace management" sub="Products, RFQs, orders, payments & counterfeit detection" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Live products" value={String(products)} delta="7%" up icon={Store} tone="warning" />
        <Kpi label="Open RFQs" value={String(rfqs)} delta="11%" up icon={FileText} tone="info" />
        <Kpi label="GMV (mo)" value="—" delta="12%" up icon={IndianRupee} tone="success" />
        <Kpi label="Counterfeit flags" value="0" icon={AlertTriangle} tone="danger" />
      </div>
      <div className="card p-6 text-center text-[13px] text-ink-3">No counterfeit or spam flags.</div>
    </div>
  );
}

/* ================================== CRM ================================== */

function Crm() {
  return (
    <div className="space-y-4">
      <SectionHead title="CRM" sub="Leads, customers, pipelines & follow-ups" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open leads" value="0" delta="8%" up icon={Users} tone="brand" />
        <Kpi label="Customers" value="0" icon={BadgeCheck} tone="success" />
        <Kpi label="Win rate" value="—" delta="2%" up icon={TrendingUp} tone="info" />
        <Kpi label="Follow-ups due" value="0" icon={Clock} tone="warning" />
      </div>
      <div className="grid gap-3 lg:grid-cols-4">
        {["New", "Qualified", "Proposal", "Won"].map((stage, i) => (
          <Panel key={stage} title={stage} sub="0 leads">
            <div className="space-y-2">
              {[].map((n: string) => (
                <div key={n} className="flex items-center gap-2 rounded-lg bg-card-2 px-2.5 py-1.5 text-[12px]">
                  <Avatar name={n} size={22} /> <span className="truncate">{n}</span>
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* ================================ Support ================================ */

function Support() {
  const PRI: Record<string, Tone> = { Low: "muted", Medium: "info", High: "warning", Urgent: "danger" };
  return (
    <div className="space-y-4">
      <SectionHead title="Support" sub="Tickets, SLA, macros & knowledge base" actions={<button onClick={() => toast("Opening live chat queue…", "info")} className={btn("soft", "sm")}><MessageCircle className="size-3.5" /> Live chat</button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open tickets" value="0" icon={MessageCircle} tone="warning" />
        <Kpi label="SLA met" value="�" delta="1%" up icon={CheckCircle2} tone="success" />
        <Kpi label="Avg first reply" value="�" icon={Clock} tone="info" />
        <Kpi label="CSAT" value="�" icon={Activity} tone="brand" />
      </div>
      <Table head={["Ticket", "Subject", "User", "Priority", "SLA", "Status"]}>
        {TICKETS.map((t) => (
          <tr key={t.id}>
            <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[12px] font-semibold">{t.id}</td>
            <td className="px-4 py-2.5">{t.subject}</td>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{t.user}</td>
            <td className="px-4 py-2.5"><Pill tone={PRI[t.priority]}>{t.priority}</Pill></td>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{t.sla}</td>
            <td className="px-4 py-2.5"><Pill tone={t.status === "Resolved" ? "success" : t.status === "Pending" ? "warning" : "danger"}>{t.status}</Pill></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/* ================================= Logs ================================== */

function Logs() {
  const KIND: Record<string, Tone> = { approve: "success", delete: "danger", security: "danger", verify: "info", payment: "warning", update: "brand", system: "muted" };
  return (
    <div className="space-y-4">
      <SectionHead title="Audit logs" sub="Everything is logged — immutable & exportable" actions={<button onClick={() => toast("Logs exported (CSV)", "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> Export</button>} />
      <Table head={["Time", "Actor", "Action", "Target", "Type"]}>
        {AUDIT_LOG.map((a, i) => (
          <tr key={i}>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{a.time} ago</td>
            <td className="whitespace-nowrap px-4 py-2.5 font-semibold">{a.actor}</td>
            <td className="px-4 py-2.5">{a.action}</td>
            <td className="px-4 py-2.5 text-ink-2">{a.target}</td>
            <td className="px-4 py-2.5"><Pill tone={KIND[a.kind] ?? "muted"}>{a.kind}</Pill></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/* =============================== Analytics =============================== */

function Analytics() {
  const funnel = [
    { step: "Visited", value: 100, count: "100k" },
    { step: "Signed up", value: 46, count: "46k" },
    { step: "Completed profile", value: 34, count: "34k" },
    { step: "Posted / listed", value: 21, count: "21k" },
    { step: "First transaction", value: 9, count: "9.1k" },
  ];
  return (
    <div className="space-y-4">
      <SectionHead title="Analytics" sub="Growth, retention, funnels & engagement" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Growth (MoM)" value="�" up delta="1.4%" icon={TrendingUp} tone="success" />
        <Kpi label="D30 retention" value="�" up delta="3%" icon={RefreshCw} tone="info" />
        <Kpi label="Avg session" value="�" icon={Activity} tone="brand" />
        <Kpi label="Search / day" value="0" icon={Zap} tone="warning" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Signups" sub="Last 12 weeks"><MiniBars data={GROWTH} tone="success" className="h-40" /></Panel>
        <Panel title="Activation funnel">
          <div className="space-y-2">
            {funnel.map((f) => (
              <div key={f.step}>
                <div className="flex justify-between text-[12px]"><span>{f.step}</span><span className="font-semibold text-ink-3">{f.count}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2"><div className="h-full rounded-full bg-brand" style={{ width: `${f.value}%` }} /></div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ================================== AI =================================== */

/* ================================ Finance ================================ */

function Finance() {
  return <MonetizationAdmin />;
}

function FinRevenue() {
  const TXN: Record<string, Tone> = { Success: "success", Refunded: "muted", Failed: "danger", Disputed: "warning" };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="MRR" value="—" delta="4.8%" up icon={Wallet} tone="success" />
        <Kpi label="Settlements (mo)" value="—" icon={IndianRupee} tone="info" />
        <Kpi label="Refunds" value="—" icon={RefreshCw} tone="warning" />
        <Kpi label="Disputes" value="0" icon={AlertTriangle} tone="danger" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Revenue by plan">
          <Table head={["Plan", "Price", "Subscribers", "MRR"]}>
            {PLANS.map((p) => (
              <tr key={p.name}>
                <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                <td className="px-4 py-2.5 text-ink-2">{p.price}</td>
                <td className="px-4 py-2.5">{p.subs}</td>
                <td className="px-4 py-2.5 font-semibold">{p.mrr}</td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Recent transactions" action={<button onClick={() => toast("GST report exported", "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> GST report</button>}>
          <Table head={["ID", "User", "Amount", "Status"]}>
            {TRANSACTIONS.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 font-mono text-[11px]">{t.id}</td>
                <td className="px-4 py-2.5 text-ink-2">{t.user}</td>
                <td className="px-4 py-2.5 font-semibold">{t.amount}</td>
                <td className="px-4 py-2.5"><Pill tone={TXN[t.status]}>{t.status}</Pill></td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>
    </div>
  );
}

/* Admin edits plan pricing — flows straight to the consumer /pricing & checkout. */
function FinPlans() {
  const prices = useStore((s) => s.planPrices);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-xl bg-ai/5 px-3 py-2 text-[12px] text-ink-2">
        <Sparkles className="size-4 shrink-0 text-ai" /> Edits publish instantly to the consumer pricing page and checkout.
      </div>
      {CATALOG.map((plan) => (
        <PlanEditor key={plan.id} id={plan.id} name={plan.name} tagline={plan.tagline} aiCredits={plan.aiCredits} storage={plan.storage} monthly={prices[plan.id].monthly} yearly={prices[plan.id].yearly} />
      ))}
    </div>
  );
}

function PlanEditor({ id, name, tagline, aiCredits, storage, monthly, yearly }: { id: PlanId; name: string; tagline: string; aiCredits: string; storage: string; monthly: number | null; yearly: number | null }) {
  const custom = monthly === null;
  const [m, setM] = useState(monthly ?? 0);
  const [y, setY] = useState(yearly ?? 0);
  const dirty = m !== (monthly ?? 0) || y !== (yearly ?? 0);
  return (
    <div className="card flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-40 flex-1">
        <p className="text-[13px] font-bold">{name}</p>
        <p className="text-[11px] text-ink-3">{tagline}</p>
        <p className="mt-1 text-[11px] text-ink-3">{aiCredits} AI · {storage}</p>
      </div>
      {custom ? (
        <Pill tone="muted">Custom / contact sales</Pill>
      ) : (
        <>
          <label className="text-[12px] font-semibold text-ink-2">
            <span className="mb-1 block text-[11px] text-ink-3">₹ / month</span>
            <input type="number" value={m} onChange={(e) => setM(Number(e.target.value))} className="input h-9 w-28" />
          </label>
          <label className="text-[12px] font-semibold text-ink-2">
            <span className="mb-1 block text-[11px] text-ink-3">₹ / year</span>
            <input type="number" value={y} onChange={(e) => setY(Number(e.target.value))} className="input h-9 w-28" />
          </label>
          <button onClick={() => updatePlanPrice(id, m, y)} disabled={!dirty} className={btn("primary", "sm", "disabled:opacity-40")}>Save</button>
        </>
      )}
    </div>
  );
}

function FinCoupons() {
  const coupons = useStore((s) => s.coupons);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "flat">("percent");
  const [value, setValue] = useState(20);
  const [appliesTo, setAppliesTo] = useState<PlanId | "all">("all");

  function create() {
    if (!code.trim()) return;
    addCoupon({ code: code.trim().toUpperCase(), kind, value, appliesTo, active: true, uses: 0, maxUses: null, expiry: "No expiry" });
    setCode("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Create a coupon" sub="Discount any plan — percentage or flat ₹ off">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Code</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="FESTIVE25" className="input h-9 w-36 uppercase" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as "percent" | "flat")} className="input h-9 w-28">
              <option value="percent">% off</option>
              <option value="flat">₹ off</option>
            </select>
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Value</span>
            <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} className="input h-9 w-24" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Applies to</span>
            <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as PlanId | "all")} className="input h-9 w-36">
              <option value="all">All plans</option>
              {PLAN_ORDER.map((p) => <option key={p} value={p}>{getPlan(p).name}</option>)}
            </select>
          </label>
          <button onClick={create} disabled={!code.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Plus className="size-3.5" /> Create</button>
        </div>
      </Panel>

      <div className="space-y-2">
        {coupons.map((c) => (
          <div key={c.code} className="card flex flex-wrap items-center gap-3 p-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><Tag className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-mono text-[13px] font-bold">{c.code} <Pill tone={c.active ? "success" : "muted"}>{c.active ? "Active" : "Off"}</Pill></p>
              <p className="text-[11px] text-ink-3">{couponLabel(c)} · {c.appliesTo === "all" ? "All plans" : getPlan(c.appliesTo).name} · {c.uses}{c.maxUses ? `/${c.maxUses}` : ""} uses · {c.expiry}</p>
            </div>
            <button onClick={() => toggleCoupon(c.code)} role="switch" aria-checked={c.active} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", c.active ? "bg-brand" : "bg-card-2")}>
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", c.active ? "left-[22px]" : "left-0.5")} />
            </button>
            <button onClick={() => deleteCoupon(c.code)} aria-label="Delete" className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinComps() {
  const comps = useStore((s) => s.comps);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<PlanId>("professional");
  const [months, setMonths] = useState(12);

  function grant() {
    if (!name.trim() || !email.trim()) return;
    grantComp({ name: name.trim(), email: email.trim(), plan, months, reason: "Granted by admin" });
    setName("");
    setEmail("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Grant complimentary membership" sub="Give partners, mentors or VIPs a paid plan for free">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="input h-9 w-40" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Email</span>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.in" className="input h-9 w-48" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Plan</span>
            <select value={plan} onChange={(e) => setPlan(e.target.value as PlanId)} className="input h-9 w-36">
              {PLAN_ORDER.filter((p) => p !== "free").map((p) => <option key={p} value={p}>{getPlan(p).name}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Months</span>
            <input type="number" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="input h-9 w-20" />
          </label>
          <button onClick={grant} disabled={!name.trim() || !email.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Gift className="size-3.5" /> Grant</button>
        </div>
      </Panel>

      <div className="card divide-y divide-line overflow-hidden">
        {comps.map((c) => (
          <div key={c.email} className="flex items-center gap-3 p-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-gold"><Gift className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{c.name}</p>
              <p className="truncate text-[11px] text-ink-3">{c.email} · {c.reason}</p>
            </div>
            <Pill tone="brand">{getPlan(c.plan).name} · {c.months}mo</Pill>
            <button onClick={() => revokeComp(c.email)} className={btn("soft", "sm")}>Revoke</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinGateways() {
  const [live, setLive] = useState(true);
  const [methods, setMethods] = useState<Record<string, boolean>>({ UPI: true, Card: true, "Net Banking": true, Wallets: true, "Google Pay": true });
  const gateways = [
    { name: "Razorpay", category: "Primary · India", connected: true, icon: IndianRupee },
    { name: "Stripe", category: "International", connected: false, icon: Landmark },
  ];
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {gateways.map((g) => {
          const Icon = g.icon;
          return (
            <div key={g.name} className="card p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-card-2 text-ink-2"><Icon className="size-5" /></span>
                  <div><p className="text-[13px] font-bold">{g.name}</p><p className="text-[11px] text-ink-3">{g.category}</p></div>
                </div>
                <Pill tone={g.connected ? "success" : "muted"}>{g.connected ? "Connected" : "Not connected"}</Pill>
              </div>
              {g.connected && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2 rounded-lg bg-card-2 px-3 py-2 font-mono text-[12px]"><Lock className="size-3.5 text-ink-3" /><span className="flex-1 truncate">key_{live ? "live" : "test"}_••••••••4821</span></div>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold">{live ? "Live mode" : "Test mode"}</span>
                    <button onClick={() => { setLive((v) => !v); toast(`Razorpay switched to ${live ? "test" : "live"} mode`, "info"); }} role="switch" aria-checked={live} className={cn("relative h-6 w-11 rounded-full transition", live ? "bg-success" : "bg-card-2")}>
                      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", live ? "left-[22px]" : "left-0.5")} />
                    </button>
                  </div>
                </div>
              )}
              <button onClick={() => toast(g.connected ? `${g.name} settings saved` : `${g.name} connected`, "success")} className={btn(g.connected ? "soft" : "primary", "sm", "mt-3 w-full")}>
                {g.connected ? "Save settings" : "Connect"}
              </button>
            </div>
          );
        })}
      </div>

      <Panel title="Payment methods" sub="Toggle what customers can pay with">
        <div className="flex flex-wrap gap-2">
          {Object.keys(methods).map((label) => (
            <button
              key={label}
              onClick={() => { setMethods((s) => ({ ...s, [label]: !s[label] })); }}
              className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition", methods[label] ? "border-brand bg-brand/5 text-brand" : "border-line text-ink-3")}
            >
              {label === "UPI" || label === "Google Pay" ? <Smartphone className="size-3.5" /> : label === "Card" ? <ShieldCheck className="size-3.5" /> : label === "Net Banking" ? <Landmark className="size-3.5" /> : <Wallet className="size-3.5" />}
              {label}
            </button>
          ))}
        </div>
      </Panel>

      <Panel title="Tax & compliance">
        <div className="grid gap-3 sm:grid-cols-3 text-[12px]">
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Platform GSTIN</span><input defaultValue="" className="input h-9 w-full" /></label>
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">GST rate</span><input defaultValue="" className="input h-9 w-full" /></label>
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Invoice prefix</span><input defaultValue="" className="input h-9 w-full" /></label>
        </div>
        <button onClick={() => toast("Tax settings saved", "success")} className={btn("soft", "sm", "mt-3")}>Save tax settings</button>
      </Panel>
    </div>
  );
}

/* ============================= Notifications ============================= */

function Notifications() {
  const channels = [
    { icon: Bell, label: "Push", sent: "1.2M", rate: "42%" },
    { icon: Mail, label: "Email", sent: "840k", rate: "31%" },
    { icon: Smartphone, label: "SMS", sent: "120k", rate: "—" },
    { icon: MessageCircle, label: "WhatsApp", sent: "410k", rate: "68%" },
  ];
  return (
    <div className="space-y-4">
      <SectionHead title="Notification center" sub="Campaigns, templates & scheduling across channels" actions={<button onClick={() => toast("Draft campaign created", "success")} className={btn("primary", "sm")}><Megaphone className="size-3.5" /> New campaign</button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {channels.map((c) => {
          const Icon = c.icon;
          return (
            <Panel key={c.label}>
              <div className="flex items-center gap-2"><Icon className="size-4 text-brand" /> <span className="text-[13px] font-bold">{c.label}</span></div>
              <p className="mt-2 text-lg font-extrabold">{c.sent}</p>
              <p className="text-[11px] text-ink-3">sent · {c.rate} open</p>
            </Panel>
          );
        })}
      </div>
      <Panel title="Compose broadcast">
        <textarea placeholder="Write an announcement to send across channels…" className="min-h-24 w-full resize-y rounded-xl border border-line bg-card p-3 text-[13px] outline-none placeholder:text-ink-3 focus:border-brand/40" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {["Push", "Email", "WhatsApp"].map((c) => <Pill key={c} tone="brand">{c}</Pill>)}
          <button type="button" onClick={() => toast("No recipients yet — audience is empty", "info")} className={btn("primary", "sm", "ml-auto")}><Send className="size-3.5" /> Schedule</button>
        </div>
      </Panel>
    </div>
  );
}

/* ============================== Feature Flags =========================== */

function Flags() {
  const [flags, setFlags] = useState(FEATURE_FLAGS);
  const demoData = useStore((s) => s.demoData);

  useEffect(() => {
    // Platform is real-only — never leave demo mode on.
    if (demoData) {
      setDemoData(false);
      void refetchNow();
    }
  }, [demoData]);

  function toggle(key: string) {
    setFlags((list) => list.map((f) => (f.key === key ? { ...f, enabled: !f.enabled } : f)));
    const f = flags.find((x) => x.key === key);
    toast(`${f?.label} ${f?.enabled ? "disabled" : "enabled"}`, "info");
  }
  return (
    <div className="space-y-4">
      <SectionHead title="Feature flags" sub="Enable, disable, and roll out features without a deploy" />

      <div className="card flex flex-wrap items-center gap-3 border border-success/30 bg-success/5 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
          <Database className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            Data source
            <Pill tone="success">Real data only</Pill>
          </p>
          <p className="text-[11px] text-ink-3">
            Mock and local demo content are disabled. Admin user: unikbizpro@gmail.com only in the console seed.
          </p>
        </div>
      </div>
      <div className="space-y-2">
        {flags.map((f) => (
          <div key={f.key} className="card flex flex-wrap items-center gap-3 p-3.5">
            <Flag className={cn("size-4 shrink-0", f.enabled ? "text-success" : "text-ink-3")} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13px] font-bold">{f.label} <Pill tone={f.env === "GA" ? "success" : f.env === "Dev" ? "muted" : "warning"}>{f.env}</Pill></p>
              <p className="text-[11px] text-ink-3">{f.desc}</p>
            </div>
            <div className="hidden w-40 items-center gap-2 sm:flex">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2"><div className={cn("h-full rounded-full", f.enabled ? "bg-brand" : "bg-ink-3/40")} style={{ width: `${f.rollout}%` }} /></div>
              <span className="w-9 text-right text-[11px] font-semibold text-ink-3">{f.rollout}%</span>
            </div>
            <button
              onClick={() => toggle(f.key)}
              role="switch"
              aria-checked={f.enabled}
              className={cn("relative h-6 w-11 shrink-0 rounded-full transition", f.enabled ? "bg-brand" : "bg-card-2")}
            >
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", f.enabled ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================================ Reports =============================== */

function Reports() {
  const reports = ["User report", "Business report", "Marketplace report", "Revenue report", "AI usage report", "Community report", "Learning report", "Security report"];
  return (
    <div className="space-y-4">
      <SectionHead title="Reports" sub="Generate and export any slice — PDF, Excel or CSV" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((r) => (
          <Panel key={r} title={r} sub="Updated hourly">
            <div className="flex gap-2">
              {["PDF", "Excel", "CSV"].map((fmt) => (
                <button key={fmt} onClick={() => toast(`${r} exported (${fmt})`, "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> {fmt}</button>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* ============================= Integrations ============================= */

function Integrations() {
  return (
    <div className="space-y-4">
      <SectionHead
        title="API & Integrations"
        sub="Every feature is programmable — keys, webhooks, endpoints, SDKs & connectors."
        actions={<button onClick={() => toast("Opening developer portal…", "info")} className={btn("primary", "sm")}><Code2 className="size-3.5" /> Developer portal</button>}
      />
      <Tabs
        items={[
          { id: "overview", label: "Overview", content: <ApiOverview /> },
          { id: "keys", label: "API Keys", content: <ApiKeys /> },
          { id: "webhooks", label: "Webhooks", content: <ApiWebhooks /> },
          { id: "integrations", label: "Integrations", content: <ApiIntegrations /> },
          { id: "endpoints", label: "Endpoints", content: <ApiEndpoints /> },
          { id: "monitoring", label: "Monitoring", content: <ApiMonitoring /> },
        ]}
      />
    </div>
  );
}

const PORTAL = ["API docs", "Playground", "Sandbox", "Postman collection", "GraphQL explorer", "Status page", "Changelog"];

function ApiOverview() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="API requests (mo)" value="0" delta="16%" up icon={Zap} tone="brand" />
        <Kpi label="Avg latency" value="�" delta="6%" up icon={Gauge} tone="info" />
        <Kpi label="Error rate" value="�" icon={AlertTriangle} tone="success" />
        <Kpi label="Uptime (90d)" value="�" icon={Server} tone="success" />
        <Kpi label="Webhook success" value="�" delta="0.3%" up icon={Webhook} tone="success" />
        <Kpi label="Active keys" value={`${API_KEYS.length}`} icon={KeyRound} tone="warning" />
        <Kpi label="Connected apps" value={`${INTEGRATIONS.filter((i) => i.status === "Connected").length}`} icon={Blocks} tone="ai" />
        <Kpi label="SDKs" value={`${SDKS.length}`} icon={Code2} tone="brand" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="API traffic" sub="Requests · last 12 weeks" className="lg:col-span-2">
          <MiniBars data={[48, 52, 55, 61, 58, 67, 71, 74, 80, 78, 86, 92]} tone="brand" className="h-40" />
        </Panel>
        <Panel title="Rate limits" sub="By tier">
          <div className="space-y-2">
            {RATE_LIMITS.map((r) => (
              <div key={r.tier} className="flex items-center justify-between rounded-lg bg-card-2 px-3 py-2 text-[12px]">
                <span className="font-semibold">{r.tier}</span><span className="text-ink-3">{r.limit}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title="Developer portal" sub="Docs, playground, SDKs & status — everything a developer needs">
        <div className="flex flex-wrap gap-1.5">
          {PORTAL.map((p) => (
            <button key={p} onClick={() => toast(`Opening ${p}…`, "info")}><Pill tone="muted">{p}</Pill></button>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function ApiKeys() {
  const [keys, setKeys] = useState(API_KEYS);
  const [name, setName] = useState("");
  const [env, setEnv] = useState<"live" | "test">("test");
  const idRef = useRef(1000);

  function create() {
    if (!name.trim()) return;
    setKeys((k) => [{ id: `k${idRef.current++}`, name: name.trim(), env, scopes: "read", lastUsed: "never", created: "just now" }, ...k]);
    toast(`Key created — ub_${env}_sk_••••${idRef.current}. Copy it now, it won't be shown again.`, "success");
    setName("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Create an API key" sub="Scope it to least-privilege — rotate regularly">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Production server" className="input h-9 w-48" /></label>
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Environment</span>
            <select value={env} onChange={(e) => setEnv(e.target.value as "live" | "test")} className="input h-9 w-28"><option value="test">Test</option><option value="live">Live</option></select>
          </label>
          <button onClick={create} disabled={!name.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Plus className="size-3.5" /> Create key</button>
        </div>
      </Panel>
      <Table head={["Name", "Env", "Secret", "Scopes", "Last used", "Actions"]}>
        {keys.map((k) => (
          <tr key={k.id}>
            <td className="px-4 py-2.5 font-semibold">{k.name}</td>
            <td className="px-4 py-2.5"><Pill tone={k.env === "live" ? "success" : "muted"}>{k.env}</Pill></td>
            <td className="px-4 py-2.5 font-mono text-[11px] text-ink-3">ub_{k.env}_sk_••••{k.id.slice(-4)}</td>
            <td className="px-4 py-2.5 text-ink-2">{k.scopes}</td>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{k.lastUsed}</td>
            <td className="px-4 py-2.5">
              <div className="flex justify-end gap-1.5">
                <button onClick={() => toast("Secret copied", "success")} aria-label="Copy" className={btn("soft", "sm")}><Copy className="size-3.5" /></button>
                <button onClick={() => toast(`${k.name} rotated`, "info")} className={btn("soft", "sm")}>Rotate</button>
                <button onClick={() => { setKeys((list) => list.filter((x) => x.id !== k.id)); toast(`${k.name} revoked`, "danger"); }} aria-label="Revoke" className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /></button>
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

const DELIVERY_TONE: Record<string, Tone> = { "200 OK": "success", Failed: "danger", Retrying: "warning" };

function ApiWebhooks() {
  const [hooks, setHooks] = useState(WEBHOOKS);
  const [url, setUrl] = useState("");
  const idRef = useRef(1000);

  function add() {
    if (!url.trim()) return;
    setHooks((h) => [{ id: `w${idRef.current++}`, url: url.trim(), events: WEBHOOK_EVENTS.length, status: "active", success: "—", lastDelivery: "never" }, ...h]);
    toast("Webhook endpoint added", "success");
    setUrl("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Add a webhook endpoint" sub="Receive platform events in real time">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex-1 text-[11px] text-ink-3"><span className="mb-1 block">Endpoint URL</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-app.com/hooks/unikbiz" className="input h-9 w-full" /></label>
          <button onClick={add} disabled={!url.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Plus className="size-3.5" /> Add</button>
        </div>
      </Panel>

      <div className="space-y-2">
        {hooks.map((h) => (
          <div key={h.id} className="card flex flex-wrap items-center gap-3 p-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><Webhook className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[12px] font-semibold">{h.url}</p>
              <p className="text-[11px] text-ink-3">{h.events} events · {h.success} delivered · {h.lastDelivery}</p>
            </div>
            <Pill tone={h.status === "active" ? "success" : "muted"}>{h.status}</Pill>
            <button onClick={() => toast("Test event sent", "info")} className={btn("soft", "sm")}><Play className="size-3.5" /> Test</button>
            <button onClick={() => { setHooks((l) => l.filter((x) => x.id !== h.id)); toast("Endpoint removed", "info"); }} aria-label="Delete" className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /></button>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Event catalog" sub="Every platform action emits an event">
          <div className="flex flex-wrap gap-1.5">
            {WEBHOOK_EVENTS.map((e) => <Pill key={e} tone="muted">{e}</Pill>)}
          </div>
        </Panel>
        <Panel title="Recent deliveries">
          <div className="space-y-1.5">
            {WEBHOOK_DELIVERIES.map((d, i) => (
              <div key={i} className="flex items-center gap-2 text-[12px]">
                <span className="flex-1 truncate font-mono">{d.event}</span>
                <span className="text-ink-3">{d.time}</span>
                <Pill tone={DELIVERY_TONE[d.status]}>{d.status}</Pill>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ApiIntegrations() {
  const cats = Array.from(new Set(INTEGRATIONS.map((i) => i.category)));
  return (
    <div className="space-y-5">
      {cats.map((cat) => (
        <div key={cat}>
          <p className="mb-2 text-[11px] font-bold tracking-wide text-ink-3 uppercase">{cat}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {INTEGRATIONS.filter((i) => i.category === cat).map((it) => (
              <div key={it.name} className="card flex items-center gap-3 p-4">
                <Avatar name={it.name} size={38} shape="squircle" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{it.name}</p>
                  <p className="text-[11px] text-ink-3">{it.category}</p>
                </div>
                {it.status === "Connected" ? (
                  <button onClick={() => toast(`Managing ${it.name}…`, "info")} className={btn("soft", "sm")}>Manage</button>
                ) : (
                  <button onClick={() => toast(`${it.name} connected`, "success")} className={btn("primary", "sm")}>Connect</button>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ApiEndpoints() {
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState("/v1/businesses");
  return (
    <div className="space-y-3">
      <Panel title="Playground" sub="Try any endpoint against the sandbox">
        <div className="flex flex-wrap items-center gap-2">
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="input h-9 w-24">
            {["GET", "POST", "PATCH", "DELETE"].map((m) => <option key={m}>{m}</option>)}
          </select>
          <input value={path} onChange={(e) => setPath(e.target.value)} className="input h-9 min-w-0 flex-1 font-mono" />
          <button onClick={() => toast(`200 OK · ${method} ${path} · 124ms`, "success")} className={btn("primary", "sm")}><Play className="size-3.5" /> Send</button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-card-2 p-3 font-mono text-[11px] text-ink-2">{`{
  "data": [ /* ${path} */ ],
  "page": 1,
  "has_more": true
}`}</pre>
      </Panel>

      <Table head={["API", "Path", "Version", "Methods", "Status"]}>
        {CORE_APIS.map((a) => (
          <tr key={a.path}>
            <td className="px-4 py-2.5 font-semibold">{a.name}</td>
            <td className="px-4 py-2.5 font-mono text-[11px] text-ink-2">{a.path}</td>
            <td className="px-4 py-2.5"><Pill tone="muted">{a.version}</Pill></td>
            <td className="px-4 py-2.5 font-mono text-[11px] text-ink-3">{a.methods}</td>
            <td className="px-4 py-2.5"><Pill tone={a.status === "Stable" ? "success" : "warning"}>{a.status}</Pill></td>
          </tr>
        ))}
      </Table>

      <Panel title="SDKs" sub="Official client libraries" action={<button onClick={() => toast("Postman collection downloaded", "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> Postman</button>}>
        <div className="flex flex-wrap gap-1.5">
          {SDKS.map((s) => <button key={s} onClick={() => toast(`${s} SDK — install instructions`, "info")}><Pill tone="brand">{s}</Pill></button>)}
        </div>
      </Panel>
    </div>
  );
}

function ApiMonitoring() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Requests (24h)" value="0" delta="8%" up icon={Zap} tone="brand" />
        <Kpi label="p95 latency" value="�" icon={Gauge} tone="info" />
        <Kpi label="5xx errors" value="�" icon={AlertTriangle} tone="success" />
        <Kpi label="Webhook retries" value="0" icon={RefreshCw} tone="warning" />
      </div>
      <Panel title="Endpoint performance">
        <Table head={["Endpoint", "Calls (mo)", "Avg latency", "Errors"]}>
          {ENDPOINT_METRICS.map((m) => (
            <tr key={m.path}>
              <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{m.path}</td>
              <td className="px-4 py-2.5">{m.calls}</td>
              <td className="px-4 py-2.5">{m.latency}</td>
              <td className="px-4 py-2.5">{m.errors}</td>
            </tr>
          ))}
        </Table>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {["OpenTelemetry", "Distributed tracing", "Structured logs", "Audit logs", "Alerts"].map((o) => (
          <Pill key={o} tone="success"><CheckCircle2 className="size-3" /> {o}</Pill>
        ))}
      </div>
      </Panel>
    </div>
  );
}

/* =============================== Database ================================= */

function DatabaseSection() {
  return (
    <div className="space-y-4">
      <SectionHead
        title="Database"
        sub="PostgreSQL-first architecture — built once to scale forever. Every table has RLS."
        actions={<button onClick={() => toast("Schema lives in supabase/migrations + docs/DATABASE.md", "info")} className={btn("soft", "sm")}><Database className="size-3.5" /> Schema</button>}
      />
      <Tabs
        items={[
          { id: "overview", label: "Overview", content: <DbOverview /> },
          { id: "schema", label: "Schema", content: <DbSchema /> },
          { id: "services", label: "Services", content: <DbServices /> },
          { id: "ops", label: "Ops & scaling", content: <DbOps /> },
        ]}
      />
    </div>
  );
}

function DbOverview() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Engine" value="�" icon={Database} tone="brand" />
        <Kpi label="Database size" value="�" delta="4%" up icon={HardDrive} tone="info" />
        <Kpi label="Connections" value="�" icon={Server} tone="success" />
        <Kpi label="Cache hit" value="�" icon={Zap} tone="success" />
        <Kpi label="Replication lag" value="—" icon={GitBranch} tone="success" />
        <Kpi label="Queries / sec" value="0" delta="9%" up icon={Gauge} tone="brand" />
        <Kpi label="Slow queries (24h)" value="0" icon={Clock} tone="warning" />
        <Kpi label="Deadlocks" value="0" icon={ShieldCheck} tone="success" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Query latency" sub="p50 · last 12 windows" className="lg:col-span-2">
          <MiniBars data={[14, 12, 13, 11, 12, 10, 11, 13, 12, 11, 10, 11]} tone="success" className="h-36" />
        </Panel>
        <Panel title="Performance goals">
          <div className="space-y-2">
            {PERF_GOALS.map((g) => (
              <div key={g.label} className="flex items-center justify-between rounded-lg bg-card-2 px-3 py-2 text-[12px]">
                <span className="font-semibold">{g.label}</span>
                <span className="flex items-center gap-2"><span className="text-ink-3">{g.target}</span><Pill tone="success">{g.now}</Pill></span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function DbSchema() {
  return (
    <div className="space-y-4">
      <Panel title="Largest tables" sub="Rows & on-disk size">
        <Table head={["Table", "Rows", "Size", "Partition", "RLS"]}>
          {DB_TABLES.map((t) => (
            <tr key={t.name}>
              <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{t.name}</td>
              <td className="px-4 py-2.5">{t.rows}</td>
              <td className="px-4 py-2.5">{t.size}</td>
              <td className="px-4 py-2.5">{t.part === "—" ? <span className="text-ink-3">—</span> : <Pill tone="info">{t.part}</Pill>}</td>
              <td className="px-4 py-2.5"><Pill tone="success"><CheckCircle2 className="size-3" /> On</Pill></td>
            </tr>
          ))}
        </Table>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Index strategy">
          <div className="flex flex-wrap gap-1.5">
            {INDEX_KINDS.map((i) => <Pill key={i} tone="muted">{i}</Pill>)}
          </div>
        </Panel>
        <Panel title="Every record carries" sub="Multi-tenant + soft delete + audit">
          <div className="flex flex-wrap gap-1.5">
            {["id (UUID v7)", "organization_id", "owner_id", "created_by", "updated_by", "deleted_at", "status", "visibility", "metadata", "version"].map((c) => (
              <Pill key={c} tone="brand">{c}</Pill>
            ))}
          </div>
        </Panel>
      </div>
      <div className="card flex items-center gap-3 border-success/20 bg-success/5 p-4">
        <ShieldCheck className="size-5 shrink-0 text-success" />
        <p className="text-[13px] text-ink-2"><b className="font-bold">Row-Level Security on every table</b> — organization, business, role and user policies. The API only ever returns rows the caller may see.</p>
      </div>
    </div>
  );
}

function DbServices() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {DB_SERVICES.map((s) => (
        <div key={s.name} className="card p-4">
          <div className="flex items-center justify-between">
            <span className="flex size-10 items-center justify-center rounded-xl bg-card-2 text-ink-2"><Database className="size-5" /></span>
            <Pill tone={s.status === "Healthy" ? "success" : "muted"}>{s.status}</Pill>
          </div>
          <p className="mt-2.5 text-[13px] font-bold">{s.name}</p>
          <p className="text-[11px] font-semibold text-ink-3">{s.role}</p>
          <p className="mt-1 text-[11px] text-ink-3">{s.detail}</p>
        </div>
      ))}
    </div>
  );
}

function DbOps() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Backups & recovery">
          <div className="space-y-2">
            {[
              { label: "Hourly WAL archiving", icon: RefreshCw },
              { label: "Daily full backup", icon: Database },
              { label: "Weekly snapshot · monthly archive", icon: HardDrive },
              { label: "Point-in-time recovery (PITR)", icon: Clock },
              { label: "Cross-region replication", icon: GitBranch },
            ].map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.label} className="flex items-center gap-2.5 rounded-lg bg-card-2 px-3 py-2 text-[12px]">
                  <Icon className="size-4 shrink-0 text-ink-3" /><span className="flex-1">{b.label}</span><CheckCircle2 className="size-4 text-success" />
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Partitioning" sub="Large tables split for speed & retention">
          <Table head={["Table", "Strategy"]}>
            {PARTITIONS.map((p) => (
              <tr key={p.table}>
                <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{p.table}</td>
                <td className="px-4 py-2.5 text-ink-2">{p.by}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>

      <Panel title="Scaling plan" sub="Optimise for tomorrow's growth, never today's traffic">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          {SCALING.map((s, i) => (
            <div key={s.at} className="flex flex-1 items-center gap-2">
              <div className={cn("flex-1 rounded-xl border p-3 text-center", s.current ? "border-brand bg-brand/5" : "border-line")}>
                <p className="text-[13px] font-extrabold">{s.at}</p>
                <p className="text-[11px] text-ink-3">{s.plan}</p>
                {s.current && <Pill tone="brand" >You are here</Pill>}
              </div>
              {i < SCALING.length - 1 && <Layers className="hidden size-4 shrink-0 text-ink-3 sm:block" />}
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Observability">
        <div className="flex flex-wrap gap-1.5">
          {["Slow queries", "Locks", "Deadlocks", "Replication", "Connections", "Storage", "Vacuum", "Cache hit", "Index bloat"].map((o) => (
            <Pill key={o} tone="muted"><Gauge className="size-3" /> {o}</Pill>
          ))}
        </div>
      </Panel>
    </div>
  );
}
