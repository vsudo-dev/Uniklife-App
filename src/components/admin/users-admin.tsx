"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUrlChoice, useUrlParam } from "@/lib/url-state";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Ban,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Filter,
  GraduationCap,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { toCsv } from "@/lib/csv";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { JourneyTag } from "@/components/profile/journey-rail";
import { UserDetail, download } from "./user-detail";
import { UserImportModal } from "./user-import";
import { CourseAccessModal } from "./course-access-modal";
import { Kpi, Pill, Table, type Tone } from "./widgets";
import { parseJourney, type JourneyKey } from "@/lib/uniklife";
import { type AdminCourseAccessItem, fetchAdminCoursesCatalogue, revokeCourseAccess } from "@/lib/lms-access";
import type { AdminUser, UserStatus } from "./data";

/* ---------------------------------------------------------------------------
   Status & Plan mappings
--------------------------------------------------------------------------- */

const USER_STATUS_TONE: Record<UserStatus, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "muted",
  banned: "danger",
};

export function parseAccountStatus(raw: unknown): UserStatus {
  const v = typeof raw === "string" ? raw.toLowerCase() : "";
  if (v === "suspended" || v === "pending" || v === "banned") return v;
  return "active";
}

export function PlanPill({ plan, imported }: { plan?: string; imported?: boolean }) {
  const p = (plan || "free").toLowerCase();
  if (p === "free") return <span className="text-[11.5px] font-medium text-ink-3">Free</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider",
          p === "max"
            ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
            : "bg-brand/15 text-brand dark:text-brand-light",
        )}
      >
        {p}
      </span>
      {imported && (
        <span className="rounded bg-card-2 px-1 text-[9px] font-semibold text-ink-3">grant</span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------------------
   Smart Segments
--------------------------------------------------------------------------- */

type UserSegment = "all" | "pending" | "owners" | "pro" | "restricted" | "ai";

/** The status and plan strips, and therefore also what ?status= / ?plan=
    accept. Declared once so a URL cannot be rejected for a value the screen
    plainly offers. */
const STATUS_FILTERS = ["all", "active", "pending", "suspended", "banned"] as const;
const PLAN_FILTERS = ["all", "free", "pro", "max"] as const;

const SEGMENT_TABS: { id: UserSegment; label: string; icon: typeof Users; badgeKey?: "pending" }[] = [
  { id: "all", label: "All Members", icon: Users },
  { id: "pending", label: "Pending Review", icon: Clock, badgeKey: "pending" },
  { id: "owners", label: "Business Owners", icon: Building2 },
  { id: "pro", label: "Pro & Max VIPs", icon: Award },
  { id: "restricted", label: "Restricted", icon: Ban },
  { id: "ai", label: "AI Power Users", icon: Sparkles },
];

/* ===========================================================================
   UsersAdmin Component
=========================================================================== */

export function UsersAdmin() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState("");
  const [segment, setSegment] = useState<UserSegment>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | UserStatus>("all");
  const [districtFilter, setDistrictFilter] = useState("all");
  /* Four keys, none of them "tab" — that one belongs to the admin shell and
     names the section. The segment strip also moves the status filter, so both
     writes live in one place rather than at each of the eight call sites. */
  const writeSegmentUrl = useUrlChoice(
    "segment",
    SEGMENT_TABS.map((item) => item.id),
    "all",
    (id) => setSegment(id as UserSegment),
  );
  const writeStatusUrl = useUrlChoice(
    "status",
    STATUS_FILTERS,
    "all",
    (id) => setStatusFilter(id as "all" | UserStatus),
  );
  const writePlanUrl = useUrlChoice(
    "plan",
    PLAN_FILTERS,
    "all",
    (id) => setPlanFilter(id as "all" | "free" | "pro" | "max"),
  );
  const writeDistrictUrl = useUrlParam("district", (value) => setDistrictFilter(value ?? "all"));

  function selectStatus(id: "all" | UserStatus) {
    setStatusFilter(id);
    writeStatusUrl(id);
  }

  function selectPlan(id: "all" | "free" | "pro" | "max") {
    setPlanFilter(id);
    writePlanUrl(id);
  }

  function selectDistrict(id: string) {
    setDistrictFilter(id);
    writeDistrictUrl(id === "all" ? null : id);
  }

  function selectSegment(id: UserSegment) {
    setSegment(id);
    writeSegmentUrl(id);
    if (id === "pending") selectStatus("pending");
    else if (id === "restricted") selectStatus("all");
  }
  const [planFilter, setPlanFilter] = useState<"all" | "free" | "pro" | "max">("all");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(50);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [districts, setDistricts] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [inspectorUser, setInspectorUser] = useState<AdminUser | null>(null);
  const [fullDetailUser, setFullDetailUser] = useState<AdminUser | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [aiUsageMap, setAiUsageMap] = useState<Record<string, { requests: number; tokens: number }>>({});
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [courseTargetUsers, setCourseTargetUsers] = useState<AdminUser[]>([]);

  const openCourseAccessForUser = (target: AdminUser) => {
    setCourseTargetUsers([target]);
    setCourseModalOpen(true);
  };

  const openCourseAccessForSelected = () => {
    const targets = users.filter((u) => selectedIds.has(u.id || u.email));
    if (targets.length === 0) return;
    setCourseTargetUsers(targets);
    setCourseModalOpen(true);
  };

  // Load pending count once and on reload
  const loadPendingCount = useCallback(async () => {
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { count } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("account_status", "pending");
      setPendingCount(count ?? 0);
    } catch {
      /* offline */
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      const { listAllUserAiUsage } = await import("@/lib/ai-services");
      if (!supabase) {
        setUsers([]);
        return;
      }

      let data: Record<string, unknown>[] | null = null;
      let error: { message: string } | null = null;
      let total = 0;

      const term = q.trim();
      let sel = supabase
        .from("profiles")
        .select(
          "id, name, email, role, trust_score, created_at, phone, city, district, industry, company, handle, avatar_url, verified, bio, website, account_status, uniklife_enrolled, uniklife_journey",
          { count: "exact" },
        )
        .order("created_at", { ascending: false })
        .range(page * pageSize, page * pageSize + pageSize - 1);

      if (term) {
        const safe = term.replace(/[,()]/g, " ").trim();
        if (safe) {
          sel = sel.or(
            ["name", "email", "phone", "city", "district", "company", "handle"]
              .map((c) => `${c}.ilike.%${safe}%`)
              .join(","),
          );
        }
      }

      // Segment-based or filter-based constraints
      if (segment === "pending") {
        sel = sel.eq("account_status", "pending");
      } else if (segment === "restricted") {
        sel = sel.in("account_status", ["suspended", "banned"]);
      } else if (statusFilter !== "all") {
        sel = sel.eq("account_status", statusFilter);
      }

      if (districtFilter !== "all") {
        sel = sel.eq("district", districtFilter);
      }

      const res = await sel;
      data = (res.data as Record<string, unknown>[] | null) ?? null;
      error = res.error;
      total = res.count ?? 0;

      setTotalUsers(total);
      const usage = await listAllUserAiUsage();

      // Resolve subscription plans for rows
      const planMap = new Map<string, { plan: string; imported: boolean }>();
      const ids = (data ?? []).map((r) => String(r.id || "")).filter(Boolean);
      if (ids.length) {
        const { data: subs } = await supabase
          .from("user_subscriptions")
          .select("user_id, plan_key, status, source, current_period_end")
          .in("user_id", ids);
        for (const row of subs ?? []) {
          const s2 = row as {
            user_id: string;
            plan_key?: string;
            status?: string;
            source?: string;
            current_period_end?: string | null;
          };
          const lapsed =
            !!s2.current_period_end && new Date(s2.current_period_end).getTime() < Date.now();
          const active = (s2.status === "active" || s2.status === "comp") && !lapsed;
          planMap.set(String(s2.user_id), {
            plan: active ? String(s2.plan_key || "free") : "free",
            imported: s2.source === "import",
          });
        }
      }

      if (error || !data) {
        if (error) toast(error.message, "danger");
        setUsers([]);
        return;
      }

      // Resolve business associations
      const bizCount = new Map<string, number>();
      if (ids.length) {
        const { data: owned } = await supabase
          .from("businesses")
          .select("owner_id")
          .in("owner_id", ids);
        for (const row of owned ?? []) {
          const oid = String((row as { owner_id?: string }).owner_id || "");
          if (oid) bizCount.set(oid, (bizCount.get(oid) ?? 0) + 1);
        }
        const { data: memberships } = await supabase
          .from("business_members")
          .select("user_id, business_id")
          .in("user_id", ids)
          .eq("status", "active");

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
          uniklifeJourney: parseJourney(r.uniklife_journey),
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
          district: (r.district as string) || undefined,
          businessType: (r.industry as string) || undefined,
          plan: id ? planMap.get(id)?.plan ?? "free" : "free",
          planImported: id ? planMap.get(id)?.imported === true : false,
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
      void loadPendingCount();
    }
  }, [q, segment, statusFilter, districtFilter, page, pageSize, loadPendingCount]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), q ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [loadUsers, q]);

  useEffect(() => {
    setPage(0);
  }, [q, segment, statusFilter, districtFilter, planFilter]);

  // Load distinct district options
  useEffect(() => {
    void (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data } = await supabase
        .from("profiles")
        .select("district")
        .not("district", "is", null)
        .limit(5000);
      const set = new Set<string>();
      for (const r of data ?? []) {
        const d = String((r as { district?: string }).district || "").trim();
        if (d) set.add(d);
      }
      setDistricts([...set].sort((a, b) => a.localeCompare(b)));
    })();
  }, []);

  // Supabase realtime subscription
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

  // Client-side segment filters for page (business owners, pro plan, ai users)
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (planFilter !== "all" && (u.plan ?? "free") !== planFilter) return false;
      if (segment === "owners" && (u.businessCount ?? 0) <= 0) return false;
      if (segment === "pro" && u.plan !== "pro" && u.plan !== "max") return false;
      if (segment === "ai" && (!u.id || !aiUsageMap[u.id]?.requests)) return false;
      return true;
    });
  }, [users, planFilter, segment, aiUsageMap]);

  // Status updates
  async function setStatus(email: string, status: UserStatus, msg: string) {
    const target = users.find((u) => u.email === email);
    setUsers((list) => list.map((u) => (u.email === email ? { ...u, status } : u)));
    if (inspectorUser && inspectorUser.email === email) {
      setInspectorUser({ ...inspectorUser, status });
    }
    if (fullDetailUser && fullDetailUser.email === email) {
      setFullDetailUser({ ...fullDetailUser, status });
    }

    if (target?.id) {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        const { logAuditEvent } = await import("@/lib/platform-staff-ops");
        if (supabase) {
          const { error } = await supabase
            .from("profiles")
            .update({ account_status: status, updated_at: new Date().toISOString() })
            .eq("id", target.id);
          if (error) {
            toast(error.message, "danger");
            void loadUsers();
            return;
          }
          void logAuditEvent({
            action:
              status === "banned"
                ? "User Banned"
                : status === "suspended"
                  ? "User Suspended"
                  : status === "active"
                    ? "User Approved/Activated"
                    : "User Status Updated",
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
    void loadPendingCount();
  }

  // Deletion
  async function removeUser(email: string, mode: "soft" | "hard" = "soft", reason?: string) {
    const target = users.find((u) => u.email === email);
    if (!target?.id) {
      setUsers((list) => list.filter((u) => u.email !== email));
      setInspectorUser(null);
      setFullDetailUser(null);
      toast("Removed staged row", "info");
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
    setInspectorUser(null);
    setFullDetailUser(null);
    toast(
      mode === "hard"
        ? `${target.name} profile removed`
        : `${target.name} profile suspended/banned`,
      "danger",
    );
    void loadUsers();
  }

  // Export CSV
  async function exportCsv() {
    setExporting(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const PAGE = 1000;
      const all: Record<string, unknown>[] = [];
      const term = q.trim().replace(/[,()]/g, " ").trim();

      for (let from = 0; ; from += PAGE) {
        let sel = supabase
          .from("profiles")
          .select(
            "name, email, phone, company, industry, city, district, account_status, trust_score, created_at",
          )
          .order("created_at", { ascending: false })
          .range(from, from + PAGE - 1);
        if (term) {
          sel = sel.or(
            ["name", "email", "phone", "city", "district", "company", "handle"]
              .map((c) => `${c}.ilike.%${term}%`)
              .join(","),
          );
        }
        if (segment === "pending") {
          sel = sel.eq("account_status", "pending");
        } else if (segment === "restricted") {
          sel = sel.in("account_status", ["suspended", "banned"]);
        } else if (statusFilter !== "all") {
          sel = sel.eq("account_status", statusFilter);
        }
        if (districtFilter !== "all") sel = sel.eq("district", districtFilter);

        const { data, error } = await sel;
        if (error) {
          toast(error.message, "danger");
          return;
        }
        const batch = (data as Record<string, unknown>[] | null) ?? [];
        all.push(...batch);
        if (batch.length < PAGE) break;
      }

      const cell = (v: unknown) => (v == null ? "" : String(v));
      const rows: string[][] = all.map((r) => [
        cell(r.name),
        cell(r.email),
        cell(r.phone),
        cell(r.company),
        cell(r.industry),
        cell(r.city),
        cell(r.district),
        cell(r.account_status),
        cell(r.trust_score ?? 0),
        r.created_at ? String(r.created_at).slice(0, 10) : "",
      ]);
      download(
        `unikbiz-users-${all.length}.csv`,
        toCsv(
          ["name", "email", "phone", "business_name", "business_type", "city", "district", "status", "trust", "joined"],
          rows,
        ),
        "text/csv",
      );
      toast(`Exported ${all.length.toLocaleString("en-IN")} members`, "success");
    } finally {
      setExporting(false);
    }
  }

  // Copy helper
  function copyText(val: string, label: string) {
    if (!val) return;
    void navigator.clipboard.writeText(val);
    toast(`Copied ${label} to clipboard`, "info");
  }

  // Selection toggle
  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filteredUsers.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredUsers.map((u) => u.id || u.email)));
    }
  }

  // Reset all filters
  function resetFilters() {
    setQ("");
    selectSegment("all");
    selectStatus("all");
    selectDistrict("all");
    selectPlan("all");
  }

  const hasActiveFilters = Boolean(
    q || segment !== "all" || statusFilter !== "all" || districtFilter !== "all" || planFilter !== "all",
  );

  // If Full Detail user view is requested, render UserDetail
  if (fullDetailUser) {
    return (
      <UserDetail
        user={fullDetailUser}
        onBack={() => setFullDetailUser(null)}
        onStatus={setStatus}
        onDelete={removeUser}
        onUserPatched={(patch) => {
          setUsers((list) =>
            list.map((u) =>
              u.email === fullDetailUser.email || (fullDetailUser.id && u.id === fullDetailUser.id)
                ? { ...u, ...patch }
                : u,
            ),
          );
          setFullDetailUser((sel) => (sel ? { ...sel, ...patch } : sel));
          if (inspectorUser && (inspectorUser.email === fullDetailUser.email || inspectorUser.id === fullDetailUser.id)) {
            setInspectorUser((prev) => (prev ? { ...prev, ...patch } : prev));
          }
        }}
      />
    );
  }

  const withBizCount = users.filter((u) => (u.businessCount ?? 0) > 0).length;
  const vipCount = users.filter((u) => u.plan === "pro" || u.plan === "max").length;
  const avgTrust = users.length
    ? Math.round(users.reduce((a, u) => a + u.trust, 0) / users.length)
    : 0;

  return (
    <div className="space-y-4">
      {/* Top Header & Fast Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold tracking-tight text-ink">User Management</h2>
            <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-bold text-brand">
              Directory & Roles
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            {loadingUsers ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3 animate-spin" /> Fetching members…
              </span>
            ) : (
              `${totalUsers.toLocaleString("en-IN")} members total · showing ${filteredUsers.length} on this page`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
            className={cn(btn("soft", "sm"), "h-9")}
            disabled={loadingUsers}
            title="Refresh member records"
          >
            <RefreshCw className={cn("size-3.5", loadingUsers && "animate-spin")} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className={cn(btn("primary", "sm"), "h-9 font-bold shadow-xs")}
          >
            <UserPlus className="size-3.5" />
            <span>Add Member</span>
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className={cn(btn("soft", "sm"), "h-9")}
            title="Import members from CSV"
          >
            <Upload className="size-3.5" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={() => void exportCsv()}
            disabled={exporting}
            className={cn(btn("soft", "sm"), "h-9 disabled:opacity-40")}
            title="Export filtered directory to CSV"
          >
            <Download className="size-3.5" />
            <span>{exporting ? "Exporting…" : "Export"}</span>
          </button>
        </div>
      </div>

      {/* Interactive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => {
            selectSegment("all");
            selectStatus("all");
          }}
          className={cn(
            "flex flex-col items-start rounded-2xl border bg-card p-3.5 text-left transition hover:border-brand/40 hover:shadow-sm",
            segment === "all" ? "border-brand ring-2 ring-brand/15" : "border-line",
          )}
        >
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">Total Members</span>
            <Users className="size-4 text-brand" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-ink">
            {loadingUsers ? "…" : totalUsers.toLocaleString("en-IN")}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Platform registry</span>
        </button>

        <button
          type="button"
          onClick={() => setSegment("pending")}
          className={cn(
            "flex flex-col items-start rounded-2xl border bg-card p-3.5 text-left transition hover:border-amber-400 hover:shadow-sm",
            segment === "pending" ? "border-amber-500 bg-amber-500/5 ring-2 ring-amber-500/20" : "border-line",
          )}
        >
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">
              Pending Review
            </span>
            <Clock className="size-4 text-amber-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {pendingCount}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Click to triage</span>
        </button>

        <button
          type="button"
          onClick={() => setSegment("owners")}
          className={cn(
            "flex flex-col items-start rounded-2xl border bg-card p-3.5 text-left transition hover:border-info/40 hover:shadow-sm",
            segment === "owners" ? "border-info ring-2 ring-info/20" : "border-line",
          )}
        >
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">Business Owners</span>
            <Building2 className="size-4 text-info" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-ink">
            {withBizCount}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">On this page</span>
        </button>

        <button
          type="button"
          onClick={() => setSegment("pro")}
          className={cn(
            "flex flex-col items-start rounded-2xl border bg-card p-3.5 text-left transition hover:border-brand/40 hover:shadow-sm",
            segment === "pro" ? "border-brand ring-2 ring-brand/20" : "border-line",
          )}
        >
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">VIP Pro & Max</span>
            <Award className="size-4 text-brand" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-ink">
            {vipCount}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Paid & comped</span>
        </button>

        <div className="flex flex-col items-start rounded-2xl border border-line bg-card p-3.5 text-left col-span-2 sm:col-span-1">
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">Avg Trust</span>
            <ShieldCheck className="size-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {avgTrust}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Out of 100</span>
        </div>
      </div>

      {/* Smart Segment Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-line bg-card p-1.5 shadow-2xs">
        {SEGMENT_TABS.map((t) => {
          const Icon = t.icon;
          const isActive = segment === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                selectSegment(t.id);
              }}
              className={cn(
                "flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition",
                isActive
                  ? "bg-brand text-white shadow-xs"
                  : "bg-card text-ink-2 hover:bg-card-2 hover:text-ink",
              )}
            >
              <Icon className={cn("size-3.5", isActive ? "text-white" : "text-ink-3")} />
              <span>{t.label}</span>
              {t.badgeKey === "pending" && pendingCount > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-extrabold",
                    isActive ? "bg-white text-brand" : "bg-amber-500 text-white",
                  )}
                >
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Ergonomic Search & Filter Toolbar */}
      <div className="rounded-2xl border border-line bg-card p-3 shadow-soft space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Box */}
          <div className="relative min-w-[240px] flex-1">
            <Search className="absolute left-3 top-2.5 size-4 text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, email, phone, city, company, handle…"
              className="input h-9 w-full pl-9 pr-8 text-xs placeholder:text-ink-3"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute right-2.5 top-2.5 text-ink-3 hover:text-ink"
                title="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {/* District Selector */}
          {districts.length > 0 && (
            <div className="flex items-center gap-1.5">
              <MapPin className="size-3.5 text-ink-3 shrink-0" />
              <select
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="input h-9 py-1 text-xs font-semibold"
                aria-label="Filter by district"
              >
                <option value="all">All Districts ({districts.length})</option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Plan Pills */}
          <div className="flex items-center gap-1 rounded-xl border border-line bg-card-2/60 p-1">
            <span className="px-1 text-[11px] font-semibold text-ink-3">Tier:</span>
            {PLAN_FILTERS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => selectPlan(p)}
                className={cn(
                  "rounded-lg px-2 py-0.5 text-[11px] font-bold capitalize transition",
                  planFilter === p
                    ? "bg-brand text-white shadow-2xs"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                {p === "all" ? "Any" : p}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          {segment !== "pending" && segment !== "restricted" && (
            <div className="flex items-center gap-1 rounded-xl border border-line bg-card-2/60 p-1">
              <span className="px-1 text-[11px] font-semibold text-ink-3">Status:</span>
              {STATUS_FILTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => selectStatus(s)}
                  className={cn(
                    "rounded-lg px-2 py-0.5 text-[11px] font-bold capitalize transition",
                    statusFilter === s
                      ? "bg-brand text-white shadow-2xs"
                      : "text-ink-2 hover:text-ink",
                  )}
                >
                  {s === "all" ? "All" : s}
                </button>
              ))}
            </div>
          )}

          {/* Page Size Switcher */}
          <div className="ml-auto flex items-center gap-1 text-xs text-ink-3">
            <span>Per page:</span>
            {[25, 50, 100].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPageSize(sz)}
                className={cn(
                  "rounded px-1.5 py-0.5 text-[11px] font-bold transition",
                  pageSize === sz ? "bg-card-2 text-ink font-extrabold" : "text-ink-3 hover:text-ink",
                )}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filters Ribbon with Clear Button */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-line/60 text-xs">
            <span className="text-[11px] font-semibold text-ink-3">Active filters:</span>
            {q && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Search: &quot;{q}&quot;
                <X className="size-3 cursor-pointer" onClick={() => setQ("")} />
              </span>
            )}
            {segment !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Segment: {segment}
                <X className="size-3 cursor-pointer" onClick={() => setSegment("all")} />
              </span>
            )}
            {districtFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                District: {districtFilter}
                <X className="size-3 cursor-pointer" onClick={() => setDistrictFilter("all")} />
              </span>
            )}
            {planFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Tier: {planFilter}
                <X className="size-3 cursor-pointer" onClick={() => selectPlan("all")} />
              </span>
            )}
            {statusFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Status: {statusFilter}
                <X className="size-3 cursor-pointer" onClick={() => selectStatus("all")} />
              </span>
            )}
            <button
              type="button"
              onClick={resetFilters}
              className="text-[11px] font-bold text-danger hover:underline ml-auto"
            >
              Clear all filters
            </button>
          </div>
        )}
      </div>

      {/* Batch Action Toolbar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand/30 bg-brand/5 px-4 py-2 text-xs">
          <span className="font-bold text-brand">
            {selectedIds.size} member{selectedIds.size === 1 ? "" : "s"} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 text-xs font-bold text-brand hover:bg-brand/10")}
              onClick={openCourseAccessForSelected}
            >
              <GraduationCap className="size-3.5" /> LMS Course Access ({selectedIds.size})
            </button>
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 text-xs font-semibold")}
              onClick={async () => {
                const confirmed = await confirmDialog({
                  title: `Approve ${selectedIds.size} members?`,
                  description: "Selected members will be activated on the platform.",
                  confirmLabel: "Approve all",
                  tone: "primary",
                });
                if (!confirmed) return;
                for (const id of Array.from(selectedIds)) {
                  const target = users.find((u) => u.id === id || u.email === id);
                  if (target) await setStatus(target.email, "active", `Approved ${target.name}`);
                }
                setSelectedIds(new Set());
              }}
            >
              <UserCheck className="size-3 text-emerald-600" /> Batch Approve
            </button>
            <button
              type="button"
              className={cn(btn("ghost", "sm"), "h-7 text-xs text-ink-3 hover:text-ink")}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear Selection
            </button>
          </div>
        </div>
      )}

      {/* Main Table View */}
      {loadingUsers && users.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-20 text-center">
          <Loader2 className="size-8 animate-spin text-brand" />
          <p className="mt-3 text-xs font-bold text-ink">Loading user records…</p>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="card flex flex-col items-center justify-center p-12 text-center">
          <Users className="size-10 text-ink-3/40" />
          <h3 className="mt-3 text-sm font-bold text-ink">No members found</h3>
          <p className="mt-1 text-xs text-ink-3">
            {hasActiveFilters ? "Try broadening your search or clearing filters." : "No profiles in registry yet."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className={cn(btn("soft", "sm"), "mt-3")}
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
          <Table
            head={[
              <input
                key="selAll"
                type="checkbox"
                checked={selectedIds.size > 0 && selectedIds.size === filteredUsers.length}
                onChange={toggleSelectAll}
                className="rounded border-line"
                aria-label="Select all"
              />,
              "Member",
              "Contact",
              "Business / Role",
              "City / District",
              "Plan Tier",
              "Trust",
              "AI Uses",
              "Status",
              "Joined",
              "Actions",
            ]}
          >
            {filteredUsers.map((u) => {
              const uKey = u.id || u.email;
              const isSelected = selectedIds.has(uKey);
              const ai = u.id ? aiUsageMap[u.id] : undefined;
              const isInspectActive = inspectorUser?.email === u.email;

              return (
                <tr
                  key={uKey}
                  onClick={() => setInspectorUser(u)}
                  className={cn(
                    "cursor-pointer transition hover:bg-card-2/60",
                    isInspectActive && "bg-brand/5",
                    isSelected && "bg-brand/10",
                  )}
                >
                  <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(uKey)}
                      className="rounded border-line"
                      aria-label={`Select ${u.name}`}
                    />
                  </td>

                  {/* Member Name, Avatar, Handle */}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} src={u.avatarUrl} size={32} />
                      <div className="min-w-0 max-w-[200px]">
                        <p className="flex items-center gap-1.5 truncate text-[13px] font-bold text-ink hover:text-brand">
                          <span className="truncate">{u.name}</span>
                          <JourneyTag journey={u.uniklifeJourney ?? null} />
                        </p>
                        <p className="truncate font-mono text-[11px] text-ink-3">
                          {u.handle ? `@${u.handle}` : u.email || "—"}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Contact Info */}
                  <td className="px-3 py-2.5 text-xs text-ink-2" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-col gap-0.5">
                      {u.email ? (
                        <button
                          type="button"
                          onClick={() => copyText(u.email, "Email")}
                          className="group/c inline-flex items-center gap-1 text-left text-[11px] text-ink-2 hover:text-brand"
                          title="Click to copy email"
                        >
                          <Mail className="size-3 text-ink-3 shrink-0" />
                          <span className="truncate max-w-[130px]">{u.email}</span>
                          <Copy className="size-2.5 opacity-0 group-hover/c:opacity-100 text-brand shrink-0" />
                        </button>
                      ) : (
                        <span className="text-ink-3 text-[11px]">—</span>
                      )}
                      {u.phone ? (
                        <button
                          type="button"
                          onClick={() => copyText(u.phone!, "Phone")}
                          className="group/c inline-flex items-center gap-1 text-left text-[11px] text-ink-3 hover:text-brand"
                          title="Click to copy phone"
                        >
                          <Phone className="size-3 text-ink-3 shrink-0" />
                          <span>{u.phone}</span>
                          <Copy className="size-2.5 opacity-0 group-hover/c:opacity-100 text-brand shrink-0" />
                        </button>
                      ) : null}
                    </div>
                  </td>

                  {/* Business info */}
                  <td className="px-3 py-2.5 text-xs">
                    <div className="flex flex-col">
                      <span className="font-semibold text-ink truncate max-w-[140px]">
                        {u.company || u.businessType || "—"}
                      </span>
                      {(u.businessCount ?? 0) > 0 ? (
                        <span className="text-[10.5px] font-bold text-info">
                          {u.businessCount} business{u.businessCount === 1 ? "" : "es"}
                        </span>
                      ) : (
                        <span className="text-[10px] text-ink-3">{u.role}</span>
                      )}
                    </div>
                  </td>

                  {/* City / District */}
                  <td className="px-3 py-2.5 text-xs">
                    <div className="flex flex-col">
                      <span className="text-ink-2 truncate max-w-[110px]">{u.city || "—"}</span>
                      {u.district && (
                        <span className="text-[10.5px] text-ink-3 truncate max-w-[110px]">{u.district}</span>
                      )}
                    </div>
                  </td>

                  {/* Plan */}
                  <td className="px-3 py-2.5">
                    <PlanPill plan={u.plan} imported={u.planImported} />
                  </td>

                  {/* Trust */}
                  <td className="px-3 py-2.5 font-mono text-xs font-bold text-ink">
                    {u.trust}
                  </td>

                  {/* AI Activity */}
                  <td className="px-3 py-2.5">
                    {ai?.requests ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-ai/10 px-1.5 py-0.5 text-[11px] font-bold text-ai">
                        <Sparkles className="size-3" />
                        {ai.requests} req
                      </span>
                    ) : (
                      <span className="text-xs text-ink-3">—</span>
                    )}
                  </td>

                  {/* Status */}
                  <td className="px-3 py-2.5">
                    <Pill tone={USER_STATUS_TONE[u.status]}>{u.status}</Pill>
                  </td>

                  {/* Joined */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-3">
                    {u.joined}
                  </td>

                  {/* Row Actions */}
                  <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1">
                      {/* Fast Approve if pending */}
                      {u.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => void setStatus(u.email, "active", `${u.name} approved`)}
                          className={cn(btn("primary", "sm"), "h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700")}
                          title="Approve member"
                        >
                          <Check className="size-3" /> Approve
                        </button>
                      )}

                      {/* Course Access Button */}
                      <button
                        type="button"
                        onClick={() => openCourseAccessForUser(u)}
                        className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px] text-brand hover:bg-brand/10 font-bold")}
                        title="Manage course-wise LMS access"
                      >
                        <GraduationCap className="size-3 text-brand" /> Courses
                      </button>

                      {/* Quick Inspect Button */}
                      <button
                        type="button"
                        onClick={() => setInspectorUser(u)}
                        className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
                        title="Quick inspector drawer"
                      >
                        <Eye className="size-3 text-brand" /> Inspect
                      </button>

                      {/* Full Detail Link */}
                      <button
                        type="button"
                        onClick={() => setFullDetailUser(u)}
                        className={cn(btn("ghost", "sm"), "size-7 p-0")}
                        title="Open full 360° user profile"
                      >
                        <ArrowRight className="size-3.5 text-ink-3 hover:text-ink" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      )}

      {/* Pagination Footer */}
      {totalUsers > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 text-xs">
          <span className="text-ink-3">
            Showing {(page * pageSize + 1).toLocaleString("en-IN")}–
            {Math.min((page + 1) * pageSize, totalUsers).toLocaleString("en-IN")} of{" "}
            {totalUsers.toLocaleString("en-IN")} members
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0 || loadingUsers}
              className={cn(btn("soft", "sm"), "h-8 px-3 disabled:opacity-30")}
            >
              Previous
            </button>
            <span className="px-2 font-mono font-bold text-ink">
              Page {page + 1} of {Math.ceil(totalUsers / pageSize)}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={(page + 1) * pageSize >= totalUsers || loadingUsers}
              className={cn(btn("soft", "sm"), "h-8 px-3 disabled:opacity-30")}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Quick Inspector Slide-Over Drawer */}
      {inspectorUser && (
        <UserInspectorDrawer
          user={inspectorUser}
          aiStats={inspectorUser.id ? aiUsageMap[inspectorUser.id] : undefined}
          onClose={() => setInspectorUser(null)}
          onStatus={setStatus}
          onDelete={removeUser}
          onOpenFull={() => {
            setFullDetailUser(inspectorUser);
            setInspectorUser(null);
          }}
          onCopy={copyText}
          onManageCourses={openCourseAccessForUser}
        />
      )}

      {/* Course-Wise Access Modal */}
      {courseModalOpen && (
        <CourseAccessModal
          open={courseModalOpen}
          targetUsers={courseTargetUsers}
          onClose={() => {
            setCourseModalOpen(false);
            setCourseTargetUsers([]);
          }}
          onDone={() => {
            void loadUsers();
          }}
        />
      )}

      {/* Add Member Modal */}
      {addModalOpen && (
        <AddMemberModal
          districts={districts}
          onClose={() => setAddModalOpen(false)}
          onCreated={() => {
            setAddModalOpen(false);
            void loadUsers();
          }}
        />
      )}

      {/* Import Modal */}
      <UserImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={() => void loadUsers()}
      />
    </div>
  );
}

/* ===========================================================================
   UserInspectorDrawer: Fast Slide-Over Inspector
=========================================================================== */

function UserInspectorDrawer({
  user,
  aiStats,
  onClose,
  onStatus,
  onDelete,
  onOpenFull,
  onCopy,
  onManageCourses,
}: {
  user: AdminUser;
  aiStats?: { requests: number; tokens: number };
  onClose: () => void;
  onStatus: (email: string, status: UserStatus, msg: string) => Promise<void>;
  onDelete: (email: string, mode: "soft" | "hard") => Promise<void>;
  onOpenFull: () => void;
  onCopy: (val: string, label: string) => void;
  onManageCourses: (user: AdminUser) => void;
}) {
  const [enrolledCourses, setEnrolledCourses] = useState<AdminCourseAccessItem[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!user.id) {
      setCoursesLoading(false);
      return;
    }
    setCoursesLoading(true);
    fetchAdminCoursesCatalogue(user.id).then(({ courses, enrolledMap }) => {
      if (cancelled) return;
      const enrolled = courses.filter((c) => enrolledMap.has(c.id));
      setEnrolledCourses(enrolled);
      setCoursesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user.id]);
  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-line bg-card shadow-2xl transition-all">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div className="flex items-center gap-2">
          <Eye className="size-4 text-brand" />
          <h3 className="text-sm font-extrabold text-ink">Member Quick Inspector</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex size-7 items-center justify-center rounded-lg text-ink-3 hover:bg-card-2 hover:text-ink"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Drawer Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        {/* Profile Card */}
        <div className="flex items-start gap-3.5 rounded-2xl border border-line bg-card-2/40 p-4">
          <Avatar name={user.name} src={user.avatarUrl} size={48} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="truncate font-extrabold text-ink text-base">{user.name}</h4>
              <Pill tone={USER_STATUS_TONE[user.status]}>{user.status}</Pill>
            </div>
            <p className="font-mono text-xs text-ink-3">
              {user.handle ? `@${user.handle}` : "No handle"} · {user.role}
            </p>
            {user.uniklifeJourney && (
              <div className="mt-1.5">
                <JourneyTag journey={user.uniklifeJourney} />
              </div>
            )}
          </div>
        </div>

        {/* Quick Contact & Action Ribbon */}
        <div className="space-y-2">
          <span className="text-xs font-bold text-ink">Contact Details</span>
          <div className="rounded-xl border border-line bg-card-2/30 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3 flex items-center gap-1.5">
                <Mail className="size-3.5" /> Email
              </span>
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <span className="truncate max-w-[180px]">{user.email || "—"}</span>
                {user.email && (
                  <button
                    type="button"
                    onClick={() => onCopy(user.email, "Email")}
                    className="text-brand hover:underline"
                    title="Copy"
                  >
                    <Copy className="size-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3 flex items-center gap-1.5">
                <Phone className="size-3.5" /> Phone
              </span>
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <span>{user.phone || "—"}</span>
                {user.phone && (
                  <button
                    type="button"
                    onClick={() => onCopy(user.phone!, "Phone")}
                    className="text-brand hover:underline"
                    title="Copy"
                  >
                    <Copy className="size-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3 flex items-center gap-1.5">
                <MapPin className="size-3.5" /> Location
              </span>
              <span className="font-semibold text-ink">
                {[user.city, user.district].filter(Boolean).join(", ") || "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Account Info & Metrics */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-line bg-card p-3">
            <span className="text-[11px] font-semibold text-ink-3">Trust Score</span>
            <p className="mt-1 font-mono text-xl font-extrabold text-emerald-600">
              {user.trust}/100
            </p>
          </div>

          <div className="rounded-xl border border-line bg-card p-3">
            <span className="text-[11px] font-semibold text-ink-3">Subscription Plan</span>
            <div className="mt-1">
              <PlanPill plan={user.plan} imported={user.planImported} />
            </div>
          </div>

          <div className="rounded-xl border border-line bg-card p-3">
            <span className="text-[11px] font-semibold text-ink-3">Businesses</span>
            <p className="mt-1 font-mono text-xl font-extrabold text-ink">
              {user.businessCount ?? 0}
            </p>
            <span className="text-[10px] text-ink-3 truncate block">
              {user.company || user.businessType || "None"}
            </span>
          </div>

          <div className="rounded-xl border border-line bg-card p-3">
            <span className="text-[11px] font-semibold text-ink-3">AI Requests</span>
            <p className="mt-1 font-mono text-xl font-extrabold text-ai">
              {aiStats?.requests ?? 0}
            </p>
            {aiStats?.tokens ? (
              <span className="text-[10px] text-ink-3">{aiStats.tokens.toLocaleString()} tokens</span>
            ) : null}
          </div>
        </div>

        {/* LMS Course Access Panel */}
        <div className="rounded-xl border border-line bg-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="size-4 text-brand" />
              <span className="text-xs font-bold text-ink">
                Course Access ({enrolledCourses.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onManageCourses(user)}
              className="text-[11px] font-bold text-brand hover:underline"
            >
              Manage Courses
            </button>
          </div>

          {coursesLoading ? (
            <div className="flex items-center gap-2 py-2 text-xs text-ink-3">
              <Loader2 className="size-3 animate-spin text-brand" /> Loading courses…
            </div>
          ) : enrolledCourses.length === 0 ? (
            <p className="text-[11.5px] text-ink-3">
              No LMS courses enrolled. Click <b className="text-ink-2">Manage Courses</b> to grant access.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {enrolledCourses.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-card-2 px-2.5 py-1.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{c.title}</p>
                    <p className="text-[10px] text-ink-3">
                      {c.category} · {c.minPlan.toUpperCase()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user.id) return;
                      const res = await revokeCourseAccess([user.id], [c.id], "Inspector fast revoke");
                      if (res.ok) {
                        toast(`Revoked access to ${c.title}`);
                        setEnrolledCourses((prev) => prev.filter((item) => item.id !== c.id));
                      } else {
                        toast(res.error || "Failed to revoke", "danger");
                      }
                    }}
                    className="rounded p-1 text-ink-3 hover:text-danger hover:bg-danger/10"
                    title="Revoke access"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onManageCourses(user)}
            className={cn(btn("soft", "sm"), "w-full justify-center text-xs font-bold text-brand hover:bg-brand/10")}
          >
            <BookOpen className="size-3.5" /> Manage & Grant Courses
          </button>
        </div>

        {/* Quick Admin Actions */}
        <div className="space-y-2 border-t border-line pt-4">
          <span className="text-xs font-bold text-ink">Quick Actions</span>
          <div className="flex flex-col gap-2">
            {user.status === "pending" && (
              <button
                type="button"
                onClick={() => void onStatus(user.email, "active", `Approved ${user.name}`)}
                className={cn(btn("primary", "md"), "w-full justify-center bg-emerald-600 hover:bg-emerald-700")}
              >
                <CheckCircle2 className="size-4" /> Approve & Activate Account
              </button>
            )}

            {user.status === "active" && (
              <button
                type="button"
                onClick={() => void onStatus(user.email, "suspended", `Suspended ${user.name}`)}
                className={cn(btn("soft", "md"), "w-full justify-center text-danger hover:bg-danger/10")}
              >
                <Ban className="size-4" /> Suspend Member
              </button>
            )}

            {(user.status === "suspended" || user.status === "banned") && (
              <button
                type="button"
                onClick={() => void onStatus(user.email, "active", `Reactivated ${user.name}`)}
                className={cn(btn("soft", "md"), "w-full justify-center text-emerald-600 hover:bg-emerald-50")}
              >
                <CheckCircle2 className="size-4" /> Reactivate Member
              </button>
            )}

            <button
              type="button"
              onClick={onOpenFull}
              className={cn(btn("primary", "md"), "w-full justify-center font-bold")}
            >
              <span>Open Full 360° Profile View</span>
              <ArrowRight className="size-4" />
            </button>

            <button
              type="button"
              onClick={async () => {
                const confirmed = await confirmDialog({
                  title: `Delete profile for ${user.name}?`,
                  description: "Their profile and auth will be removed. Businesses will be detached.",
                  confirmLabel: "Delete profile",
                  tone: "danger",
                });
                if (!confirmed) return;
                await onDelete(user.email, "soft");
              }}
              className={cn(btn("ghost", "sm"), "w-full justify-center text-xs text-danger hover:bg-danger/10")}
            >
              <Trash2 className="size-3.5" /> Remove / Ban Profile
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ===========================================================================
   AddMemberModal: Fast Staff Member Onboarding Dialog
=========================================================================== */

function AddMemberModal({
  districts,
  onClose,
  onCreated,
}: {
  districts: string[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("Member");
  const [district, setDistrict] = useState("");
  const [city, setCity] = useState("");
  const [plan, setPlan] = useState<"free" | "pro" | "max">("free");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast("Name and email are required", "danger");
      return;
    }

    setSaving(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      const { logAuditEvent } = await import("@/lib/platform-staff-ops");
      if (!supabase) throw new Error("Service unavailable");

      // Check existing email
      const { data: existing } = await supabase
        .from("profiles")
        .select("id")
        .eq("email", email.trim().toLowerCase())
        .maybeSingle();

      if (existing?.id) {
        toast("A member with this email already exists", "danger");
        setSaving(false);
        return;
      }

      // Generate handle
      const baseHandle = name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16) || "member";
      const handle = `${baseHandle}${Date.now().toString().slice(-4)}`;

      // Insert profile
      const { data: inserted, error } = await supabase
        .from("profiles")
        .insert({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || null,
          role,
          district: district || null,
          city: city.trim() || null,
          handle,
          account_status: "active",
          trust_score: 50,
          created_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (error || !inserted) throw error || new Error("Failed to insert profile");

      // If pro/max plan selected, grant subscription
      if (plan !== "free") {
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        await supabase.from("user_subscriptions").upsert({
          user_id: inserted.id,
          plan_key: plan,
          status: "active",
          source: "staff_grant",
          current_period_end: expiresAt,
        });
      }

      void logAuditEvent({
        action: "Member Created via Admin",
        subjectType: "user",
        subjectId: inserted.id,
        newValue: { name, email, role, plan },
      });

      toast(`Member ${name} added successfully!`, "success");
      onCreated();
    } catch (err: unknown) {
      toast((err as Error).message || "Could not add member", "danger");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="➕ Add New Member"
      sub="Directly create or invite a verified member to the platform directory"
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <Field label="Full Name *">
          <input
            className="input w-full font-bold"
            placeholder="e.g. Ramesh Kumar"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email Address *">
            <input
              type="email"
              className="input w-full"
              placeholder="ramesh@company.in"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <Field label="Phone Number (Optional)">
            <input
              type="tel"
              className="input w-full"
              placeholder="+91 98765 43210"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Platform Role">
            <select
              className="input w-full"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="Member">Member</option>
              <option value="Mentor">Mentor / Instructor</option>
              <option value="Founder">Founder</option>
              <option value="Staff">Staff</option>
            </select>
          </Field>

          <Field label="Initial Plan Tier">
            <select
              className="input w-full font-bold"
              value={plan}
              onChange={(e) => setPlan(e.target.value as typeof plan)}
            >
              <option value="free">Free Tier</option>
              <option value="pro">Pro Plan (Comped 30 Days)</option>
              <option value="max">Max VIP Plan (Comped 30 Days)</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="City">
            <input
              className="input w-full"
              placeholder="e.g. Coimbatore"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </Field>

          <Field label="District">
            <select
              className="input w-full"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            >
              <option value="">Select district (optional)</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim() || !email.trim()}
            className={cn(btn("primary", "md"), "font-bold")}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Create Member
          </button>
        </div>
      </form>
    </Modal>
  );
}
