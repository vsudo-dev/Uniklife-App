"use client";

import { useAdminPoll } from "./use-admin-poll";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { lockBodyScroll } from "@/lib/dom";
import { useUrlChoice, useUrlParam, writeUrlParam } from "@/lib/url-state";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  MessageSquare,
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
  Upload,
  UserCheck,
  UserPlus,
  Globe2,
  Lock as LockIcon,
  Users,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { ViewAsButton } from "./view-as/view-as-screen";
import { Field, Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { toCsv } from "@/lib/csv";
import { toast } from "@/lib/store";
import { createMember, fetchSignupPolicy, setSignupPolicy } from "@/lib/admin-user";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { JourneyTag } from "@/components/profile/journey-rail";
import { UserDetail, download } from "./user-detail";
import { UserImportModal } from "./user-import";
import { BulkMembersModal } from "./bulk-members-modal";
import { AddToProgrammeModal } from "./special-programmes-admin";
import {
  describeBatchRules,
  fetchBatches,
  fetchTiers,
  istDay,
  monthsLabel,
  validityState,
  type MemberBatch,
  type MembershipTier,
} from "@/lib/admin-membership";
import { CourseAccessModal } from "./course-access-modal";
import { Kpi, Pill, Table, type Tone } from "./widgets";
import {
  describeAudience,
  JOURNEY_STAGES,
  journeyStage,
  parseJourney,
  DEFAULT_LEVEL,
  type JourneyKey,
} from "@/lib/uniklife";
import { type AdminCourseAccessItem, fetchAdminCoursesCatalogue, revokeCourseAccess } from "@/lib/lms-access";
import { USER_STATUS_LABEL, type AdminUser, type UserStatus } from "./data";
import { friendlyError } from "@/lib/friendly-error";

/* ---------------------------------------------------------------------------
   Status mappings
--------------------------------------------------------------------------- */

const USER_STATUS_TONE: Record<UserStatus, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "warning",
  deactivated: "muted",
  banned: "danger",
};

export function parseAccountStatus(raw: unknown): UserStatus {
  const v = typeof raw === "string" ? raw.toLowerCase() : "";
  if (v === "suspended" || v === "pending" || v === "banned" || v === "deactivated") return v;
  return "active";
}

/* ---------------------------------------------------------------------------
   Smart Segments
--------------------------------------------------------------------------- */

type UserSegment = "all" | "pending" | "owners" | "senior" | "restricted" | "ai";

/** The status and level strips, and therefore also what ?status= / ?level=
    accept. Declared once so a URL cannot be rejected for a value the screen
    plainly offers. */
const STATUS_FILTERS = ["all", "active", "pending", "suspended", "deactivated", "banned"] as const;
const LEVEL_FILTERS = ["all", ...JOURNEY_STAGES.map((st) => st.key)] as const;

/** The levels that mean someone is well into the programme. Used by the
    segment that replaced "Pro & Max VIPs" — the question behind that tab was
    always "who are our most invested members", and a plan no longer answers
    it. */
const SENIOR_LEVELS: JourneyKey[] = ["sip", "vkm"];

const SEGMENT_TABS: { id: UserSegment; label: string; icon: typeof Users; badgeKey?: "pending" }[] = [
  { id: "all", label: "All Members", icon: Users },
  { id: "pending", label: "Pending Review", icon: Clock, badgeKey: "pending" },
  { id: "owners", label: "Business Owners", icon: Building2 },
  { id: "senior", label: "SIP & VKM", icon: Award },
  { id: "restricted", label: "Restricted", icon: Ban },
  { id: "ai", label: "AI Power Users", icon: Sparkles },
];

/* ---------------------------------------------------------------------------
   One filter definition for the list, the CSV export and "select all matching".
   They used to be three copies, and the export quietly ignored some segments.
--------------------------------------------------------------------------- */

type AccessFilter = "all" | "expired" | "soon" | "unlimited";
const ACCESS_FILTERS = ["all", "expired", "soon", "unlimited"] as const;
const ACCESS_LABEL: Record<AccessFilter, string> = {
  all: "Any LMS access",
  expired: "LMS access ended",
  soon: "Ends within 30 days",
  unlimited: "No time limit",
};
const NO_BATCH = "none";

type UserFilters = {
  q: string;
  segment: UserSegment;
  statusFilter: "all" | UserStatus;
  districtFilter: string;
  levelFilter: "all" | JourneyKey;
  /** "all" | "none" (no batch) | a batch id */
  batchFilter: string;
  /** "all" | a membership key */
  tierFilter: string;
  accessFilter: AccessFilter;
};

const PROFILE_COLS =
  "id, name, email, role, trust_score, created_at, phone, city, district, industry, company, handle, avatar_url, verified, bio, website, account_status, uniklife_enrolled, uniklife_journey";
const MEMBERSHIP_EMBED = "(batch_id, membership_tier, lms_valid_until, member_batches(code, name))";
const MAX_SELECT_ALL = 20000;

function joinsMembership(f: UserFilters) {
  return f.batchFilter !== "all" || f.tierFilter !== "all" || f.accessFilter !== "all";
}

/** Columns plus the embeds the filters need. The membership embed becomes an
    inner join only when a membership filter is on, so members without a row are
    never dropped from an unfiltered list. */
function withEmbeds(cols: string, f: UserFilters, withMembership: boolean) {
  let out = cols;
  if (f.segment === "owners") out += ", owned:businesses!businesses_owner_id_fkey!inner(id)";
  if (joinsMembership(f)) out += ", member_memberships!inner" + MEMBERSHIP_EMBED;
  else if (withMembership) out += ", member_memberships" + MEMBERSHIP_EMBED;
  return out;
}

// The Supabase builder's generic type is not worth threading through a shared helper.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyUserFilters(sel: any, f: UserFilters, aiIds: string[]) {
  if (f.levelFilter !== "all") sel = sel.eq("uniklife_journey", f.levelFilter);
  if (f.segment === "senior") sel = sel.in("uniklife_journey", SENIOR_LEVELS);
  if (f.segment === "ai") sel = sel.in("id", aiIds.length ? aiIds : ["00000000-0000-0000-0000-000000000000"]);

  const safe = f.q.trim().replace(/[,()]/g, " ").trim();
  if (safe) {
    sel = sel.or(
      ["name", "email", "phone", "city", "district", "company", "handle"].map((c) => `${c}.ilike.%${safe}%`).join(","),
    );
  }

  if (f.segment === "pending") sel = sel.eq("account_status", "pending");
  else if (f.segment === "restricted") sel = sel.in("account_status", ["suspended", "deactivated", "banned"]);
  else if (f.statusFilter !== "all") sel = sel.eq("account_status", f.statusFilter);

  if (f.districtFilter !== "all") sel = sel.eq("district", f.districtFilter);

  if (f.batchFilter === NO_BATCH) sel = sel.is("member_memberships.batch_id", null);
  else if (f.batchFilter !== "all") sel = sel.eq("member_memberships.batch_id", f.batchFilter);
  if (f.tierFilter !== "all") sel = sel.eq("member_memberships.membership_tier", f.tierFilter);
  if (f.accessFilter !== "all") {
    const now = new Date();
    const col = "member_memberships.lms_valid_until";
    if (f.accessFilter === "expired") sel = sel.lt(col, now.toISOString());
    else if (f.accessFilter === "soon") sel = sel.gte(col, now.toISOString()).lt(col, new Date(now.getTime() + 30 * 864e5).toISOString());
    else sel = sel.is(col, null);
  }
  return sel;
}

/** PostgREST returns a one-to-one embed as an object, but tolerate an array. */
function membershipOf(r: Record<string, unknown>) {
  const raw = r.member_memberships;
  const m = (Array.isArray(raw) ? raw[0] : raw) as
    | { batch_id?: string | null; membership_tier?: string | null; lms_valid_until?: string | null; member_batches?: { code?: string } | { code?: string }[] | null }
    | null
    | undefined;
  if (!m) return { batchId: null, batchCode: null, membershipTier: "general", lmsValidUntil: null };
  const b = Array.isArray(m.member_batches) ? m.member_batches[0] : m.member_batches;
  return {
    batchId: m.batch_id ?? null,
    batchCode: b?.code ?? null,
    membershipTier: m.membership_tier || "general",
    lmsValidUntil: m.lms_valid_until ?? null,
  };
}

async function getAiIds(): Promise<string[]> {
  const { listAllUserAiUsage } = await import("@/lib/ai-services");
  const usage = await listAllUserAiUsage();
  return Object.entries(usage.data ?? {})
    .filter(([, row]) => row.requests > 0)
    .map(([uid]) => uid)
    .slice(0, 200);
}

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
  const writeLevelUrl = useUrlChoice(
    "level",
    LEVEL_FILTERS,
    "all",
    (id) => setLevelFilter(id as "all" | JourneyKey),
  );
  const writeDistrictUrl = useUrlParam("district", (value) => setDistrictFilter(value ?? "all"));

  function selectStatus(id: "all" | UserStatus) {
    setStatusFilter(id);
    writeStatusUrl(id);
  }

  function selectLevel(id: "all" | JourneyKey) {
    setLevelFilter(id);
    writeLevelUrl(id);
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
  const [levelFilter, setLevelFilter] = useState<"all" | JourneyKey>("all");
  const [batchFilter, setBatchFilter] = useState("all");
  const [tierFilter, setTierFilter] = useState("all");
  const [accessFilter, setAccessFilter] = useState<AccessFilter>("all");
  const writeBatchUrl = useUrlParam("batch", (value) => setBatchFilter(value ?? "all"));
  const writeTierUrl = useUrlParam("membership", (value) => setTierFilter(value ?? "all"));
  const writeAccessUrl = useUrlChoice("access", ACCESS_FILTERS, "all", (id) => setAccessFilter(id as AccessFilter));
  function selectBatch(id: string) {
    setBatchFilter(id);
    writeBatchUrl(id === "all" ? null : id);
  }
  function selectTier(id: string) {
    setTierFilter(id);
    writeTierUrl(id === "all" ? null : id);
  }
  function selectAccess(id: AccessFilter) {
    setAccessFilter(id);
    writeAccessUrl(id);
  }
  const [batches, setBatches] = useState<MemberBatch[]>([]);
  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [programmeOpen, setProgrammeOpen] = useState(false);
  const [selectingAll, setSelectingAll] = useState(false);
  const loadMembershipLists = useCallback(async () => {
    const [b, t] = await Promise.all([fetchBatches(), fetchTiers()]);
    setBatches(b);
    setTiers(t);
  }, []);
  useEffect(() => {
    void loadMembershipLists();
  }, [loadMembershipLists]);
  const tierName = (key: string | undefined) => tiers.find((t) => t.key === key)?.name ?? (key ? key.charAt(0).toUpperCase() + key.slice(1) : "General");
  const filters = useMemo<UserFilters>(
    () => ({ q, segment, statusFilter, districtFilter, levelFilter, batchFilter, tierFilter, accessFilter }),
    [q, segment, statusFilter, districtFilter, levelFilter, batchFilter, tierFilter, accessFilter],
  );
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

  /* Deep links from the command palette and from other screens: ?q= pre-fills the search, and
     ?action= opens a dialog. The action is removed from the address once used so a refresh does not
     reopen it. */
  useUrlParam("q", (v) => {
    if (v) setQ(v);
  });
  useUrlParam("action", (v) => {
    if (v === "add-member") setAddModalOpen(true);
    else if (v === "import") setImportOpen(true);
    if (v) writeUrlParam("action", null);
  });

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

  /* Platform-wide numbers for the cards (migration 0274). These used to be
     counted from the page of members on screen, so with 4,914 members the
     cards read "49 owners" and "5 senior". `pendingCount` keeps its name
     because the segment badge reads it too. */
  const [stats, setStats] = useState<{ total: number; owners: number; senior: number; avgTrust: number } | null>(null);
  const loadPendingCount = useCallback(async () => {
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data } = await supabase.rpc("admin_people_stats");
      const s = data as { total?: number; pending?: number; owners?: number; senior?: number; avg_trust?: number } | null;
      if (!s) return;
      setPendingCount(s.pending ?? 0);
      setStats({ total: s.total ?? 0, owners: s.owners ?? 0, senior: s.senior ?? 0, avgTrust: s.avg_trust ?? 0 });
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

      /* Every segment, the level strip and the batch / membership / LMS filters are
         applied in the query. They used to filter only the 50 rows already loaded,
         so "Business Owners" or "SIP" showed whichever of this page's members
         happened to match. One definition (applyUserFilters) serves the list, the
         export and "select all matching". */
      const usageAll = await listAllUserAiUsage();
      const aiIds = Object.entries(usageAll.data ?? {})
        .filter(([, row]) => row.requests > 0)
        .map(([uid]) => uid)
        .slice(0, 200);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let sel: any = supabase
        .from("profiles")
        .select(withEmbeds(PROFILE_COLS, filters, true), { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id")
        .range(page * pageSize, page * pageSize + pageSize - 1);
      sel = applyUserFilters(sel, filters, aiIds);

      const res = await sel;
      data = (res.data as Record<string, unknown>[] | null) ?? null;
      error = res.error;
      total = res.count ?? 0;

      setTotalUsers(total);
      const usage = usageAll;

      if (error || !data) {
        if (error) toast(friendlyError(error), "danger");
        setUsers([]);
        return;
      }

      // The ids on this page, used by every lookup below.
      const ids = data.map((r) => String(r.id || "")).filter(Boolean);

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
        const mem = membershipOf(r);
        return {
          ...mem,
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
          district: (r.district as string) || undefined,
          businessType: (r.industry as string) || undefined,
          uniklifeJourney: parseJourney(r.uniklife_journey) ?? DEFAULT_LEVEL,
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
  }, [filters, page, pageSize, loadPendingCount]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadUsers(), q ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [loadUsers, q]);

  useEffect(() => {
    setPage(0);
    // A selection made under one filter must not be applied under another.
    setSelectedIds(new Set());
  }, [filters]);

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

  // A 60s visibility-aware poll. This was an unfiltered Realtime subscription
  // to every profiles and businesses change on the platform.
  useAdminPoll(loadUsers);

  // Segments and the level strip are filtered by the query, so the page is shown as loaded.
  const filteredUsers = users;

  // Status updates
  /* Hold / deactivate / ban / restore. Goes through admin-ops, which also sets
     the auth-level ban; the list is only updated once the server has accepted,
     so the screen never claims a member is blocked when they are not. Returns
     whether it worked so callers can close their dialogs. */
  async function setStatus(email: string, status: UserStatus, msg: string, reason?: string): Promise<boolean> {
    const target = users.find((u) => u.email === email) ?? (fullDetailUser?.email === email ? fullDetailUser : null);
    if (!target?.id) {
      toast("This member has no linked account id yet.", "danger");
      return false;
    }
    const { setUserAccountStatus } = await import("@/lib/admin-users");
    const res = await setUserAccountStatus(target.id, status, reason);
    if (!res.ok) {
      toast(res.error || "Could not change the account status", "danger");
      return false;
    }
    setUsers((list) => list.map((u) => (u.email === email ? { ...u, status } : u)));
    setInspectorUser((cur) => (cur && cur.email === email ? { ...cur, status } : cur));
    setFullDetailUser((cur) => (cur && cur.email === email ? { ...cur, status } : cur));
    toast(msg, status === "active" || status === "pending" ? "success" : "danger");
    void loadPendingCount();
    return true;
  }

  // Permanent deletion (typed-email confirmation checked again on the server).
  async function removeUser(email: string, reason: string, confirmEmail: string): Promise<boolean> {
    const target = users.find((u) => u.email === email) ?? (fullDetailUser?.email === email ? fullDetailUser : null);
    if (!target?.id) {
      toast("This member has no linked account id yet.", "danger");
      return false;
    }
    const { hardDeleteUserProfile } = await import("@/lib/admin-users");
    const res = await hardDeleteUserProfile(target.id, reason, confirmEmail);
    if (!res.ok) {
      toast(res.error || "Could not delete the member", "danger");
      return false;
    }
    setUsers((list) => list.filter((u) => u.id !== target.id));
    setInspectorUser(null);
    setFullDetailUser(null);
    toast(`${target.name} deleted`, "danger");
    void loadUsers();
    return true;
  }

  // Export CSV
  async function exportCsv() {
    setExporting(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const PAGE = 1000;
      const all: Record<string, unknown>[] = [];
      const aiIds = filters.segment === "ai" ? await getAiIds() : [];

      for (let from = 0; ; from += PAGE) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let sel: any = supabase
          .from("profiles")
          .select(
            withEmbeds(
              "name, email, phone, company, industry, city, district, uniklife_journey, account_status, trust_score, created_at",
              filters,
              true,
            ),
          )
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + PAGE - 1);
        sel = applyUserFilters(sel, filters, aiIds);

        const { data, error } = await sel;
        if (error) {
          toast(friendlyError(error), "danger");
          return;
        }
        const batch = (data as Record<string, unknown>[] | null) ?? [];
        all.push(...batch);
        if (batch.length < PAGE) break;
      }

      const cell = (v: unknown) => (v == null ? "" : String(v));
      const ymd = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");
      const rows: string[][] = all.map((r) => {
        const mem = membershipOf(r);
        return [
        cell(r.name),
        cell(r.email),
        cell(r.phone),
        cell(r.company),
        cell(r.industry),
        cell(r.city),
        cell(r.district),
        /* Upper-cased because that is how members say it and how the importer
           reads it back — an exported sheet round-trips into an import without
           anybody editing the column. */
        (parseJourney(r.uniklife_journey) ?? DEFAULT_LEVEL).toUpperCase(),
        mem.batchCode ?? "",
        mem.membershipTier,
        ymd(mem.lmsValidUntil),
        cell(r.account_status),
        cell(r.trust_score ?? 0),
        r.created_at ? String(r.created_at).slice(0, 10) : "",
      ];
      });
      download(
        `uniklife-users-${all.length}.csv`,
        toCsv(
          ["name", "email", "phone", "business_name", "business_type", "city", "district", "level", "batch", "membership_tier", "valid_until", "status", "trust", "joined"],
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

  const pageAllSelected = filteredUsers.length > 0 && filteredUsers.every((x) => selectedIds.has(x.id || x.email));
  const selectedOnPage = filteredUsers.filter((x) => selectedIds.has(x.id || x.email)).length;

  function toggleSelectAll() {
    if (pageAllSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredUsers.map((x) => x.id || x.email)));
    }
  }

  /** Every member matching the current filters, across all pages, so a bulk update can cover
      a whole batch or level in one go. */
  async function selectAllMatching() {
    setSelectingAll(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const aiIds = filters.segment === "ai" ? await getAiIds() : [];
      const ids: string[] = [];
      for (let from = 0; from < MAX_SELECT_ALL; from += 1000) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let sel: any = supabase
          .from("profiles")
          .select(withEmbeds("id", filters, false))
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, from + 999);
        sel = applyUserFilters(sel, filters, aiIds);
        const { data, error } = await sel;
        if (error) {
          toast(friendlyError(error), "danger");
          return;
        }
        const rows = (data as { id: string }[] | null) ?? [];
        for (const r of rows) ids.push(r.id);
        if (rows.length < 1000) break;
      }
      setSelectedIds(new Set(ids));
      if (ids.length >= MAX_SELECT_ALL) toast(`Selected the first ${MAX_SELECT_ALL.toLocaleString("en-IN")} — narrow the filters to reach the rest.`, "info");
    } finally {
      setSelectingAll(false);
    }
  }

  // Reset all filters
  function resetFilters() {
    setQ("");
    selectSegment("all");
    selectStatus("all");
    selectDistrict("all");
    selectLevel("all");
    selectBatch("all");
    selectTier("all");
    selectAccess("all");
  }

  const hasActiveFilters = Boolean(
    q ||
      segment !== "all" ||
      statusFilter !== "all" ||
      districtFilter !== "all" ||
      levelFilter !== "all" ||
      batchFilter !== "all" ||
      tierFilter !== "all" ||
      accessFilter !== "all",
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

  const n = (v: number | undefined) => (v === undefined ? "…" : v.toLocaleString("en-IN"));

  return (
    <div className="space-y-4">
      <SignupPolicyPanel />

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
            {n(stats?.total)}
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
            {n(stats?.owners)}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Own a business</span>
        </button>

        <button
          type="button"
          onClick={() => setSegment("senior")}
          className={cn(
            "flex flex-col items-start rounded-2xl border bg-card p-3.5 text-left transition hover:border-brand/40 hover:shadow-sm",
            segment === "senior" ? "border-brand ring-2 ring-brand/20" : "border-line",
          )}
        >
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">SIP &amp; VKM</span>
            <Award className="size-4 text-brand" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-ink">
            {n(stats?.senior)}
          </p>
          <span className="mt-1 text-[10px] text-ink-3">Senior levels</span>
        </button>

        <div className="flex flex-col items-start rounded-2xl border border-line bg-card p-3.5 text-left col-span-2 sm:col-span-1">
          <div className="flex w-full items-center justify-between text-ink-3">
            <span className="text-[11.5px] font-semibold">Avg Trust</span>
            <ShieldCheck className="size-4 text-emerald-500" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {n(stats?.avgTrust)}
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
              className="input input-search-sm h-9 w-full pl-9 pr-8 text-xs placeholder:text-ink-3"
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

          {/* Level Pills */}
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line bg-card-2/60 p-1">
            <span className="px-1 text-[11px] font-semibold text-ink-3">Level:</span>
            {LEVEL_FILTERS.map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => selectLevel(lv)}
                className={cn(
                  "rounded-lg px-2 py-0.5 text-[11px] font-bold transition",
                  levelFilter === lv
                    ? "bg-brand text-white shadow-2xs"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                {lv === "all" ? "Any" : journeyStage(lv)?.code}
              </button>
            ))}
          </div>

          {/* Batch / membership / LMS access */}
          <select
            value={batchFilter}
            onChange={(e) => selectBatch(e.target.value)}
            className="input h-9 py-1 text-xs font-semibold" style={{ width: "auto", maxWidth: 200 }}
            aria-label="Filter by batch"
          >
            <option value="all">All batches</option>
            <option value={NO_BATCH}>No batch</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
                {b.active ? "" : " (inactive)"}
              </option>
            ))}
          </select>
          <select
            value={tierFilter}
            onChange={(e) => selectTier(e.target.value)}
            className="input h-9 py-1 text-xs font-semibold" style={{ width: "auto", maxWidth: 200 }}
            aria-label="Filter by membership"
          >
            <option value="all">All memberships</option>
            {tiers.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={accessFilter}
            onChange={(e) => selectAccess(e.target.value as AccessFilter)}
            className="input h-9 py-1 text-xs font-semibold" style={{ width: "auto", maxWidth: 200 }}
            aria-label="Filter by LMS access"
          >
            {ACCESS_FILTERS.map((a) => (
              <option key={a} value={a}>
                {ACCESS_LABEL[a]}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          {segment !== "pending" && segment !== "restricted" && (
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-line bg-card-2/60 p-1">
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
                  {s === "all" ? "All" : USER_STATUS_LABEL[s]}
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
            {levelFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Level: {journeyStage(levelFilter)?.code}
                <X className="size-3 cursor-pointer" onClick={() => selectLevel("all")} />
              </span>
            )}
            {batchFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Batch: {batchFilter === NO_BATCH ? "none" : batches.find((b) => b.id === batchFilter)?.code ?? "…"}
                <X className="size-3 cursor-pointer" onClick={() => selectBatch("all")} />
              </span>
            )}
            {tierFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                Membership: {tierName(tierFilter)}
                <X className="size-3 cursor-pointer" onClick={() => selectTier("all")} />
              </span>
            )}
            {accessFilter !== "all" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                {ACCESS_LABEL[accessFilter]}
                <X className="size-3 cursor-pointer" onClick={() => selectAccess("all")} />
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
          <div className="flex flex-wrap items-center gap-2">
            {pageAllSelected && totalUsers > filteredUsers.length && selectedIds.size < totalUsers && (
              <button
                type="button"
                disabled={selectingAll}
                className={cn(btn("soft", "sm"), "h-7 text-xs font-bold disabled:opacity-50")}
                onClick={() => void selectAllMatching()}
              >
                {selectingAll && <Loader2 className="size-3 animate-spin" />}
                Select all {totalUsers.toLocaleString("en-IN")} matching
              </button>
            )}
            <button
              type="button"
              className={cn(btn("primary", "sm"), "h-7 text-xs font-bold")}
              onClick={() => setBulkOpen(true)}
              title="Change level, batch, membership or LMS end date for the selected members"
            >
              <Layers className="size-3.5" /> Level / Batch / Membership
            </button>
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 text-xs font-bold")}
              onClick={() => setProgrammeOpen(true)}
              title="Give the selected members access to a special programme, with a valid-till date"
            >
              <GraduationCap className="size-3.5" /> Add to special programme…
            </button>
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 text-xs font-bold text-brand hover:bg-brand/10")}
              onClick={openCourseAccessForSelected}
              disabled={selectedOnPage === 0}
              title={selectedIds.size > selectedOnPage ? "Course access applies to the selected members on this page" : undefined}
            >
              <GraduationCap className="size-3.5" /> LMS Course Access ({selectedOnPage})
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
        <div className="sticky-actions overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
          <Table
            head={[
              <input
                key="selAll"
                type="checkbox"
                checked={pageAllSelected}
                onChange={toggleSelectAll}
                className="rounded border-line"
                aria-label="Select all"
              />,
              "Member",
              "Contact",
              "Business / Role",
              "City / District",
              "Level",
              "Batch / Membership",
              "LMS access",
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

                  {/* Level */}
                  <td className="px-3 py-2.5">
                    <JourneyTag journey={u.uniklifeJourney ?? DEFAULT_LEVEL} />
                  </td>

                  {/* Batch / membership */}
                  <td className="px-3 py-2.5 text-xs">
                    <div className="flex flex-col">
                      {u.batchCode ? (
                        <span className="max-w-[120px] truncate text-[11px] font-bold text-ink">{u.batchCode}</span>
                      ) : (
                        <span className="text-[11px] text-ink-3">No batch</span>
                      )}
                      <span className="text-[10.5px] text-ink-3">{tierName(u.membershipTier)}</span>
                    </div>
                  </td>

                  {/* LMS access */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs">
                    {(() => {
                      const st = validityState(u.lmsValidUntil);
                      if (st === "none") return <span className="text-ink-3">No limit</span>;
                      return (
                        <span
                          className={cn(
                            "text-[11px] font-bold",
                            st === "expired" ? "text-danger" : st === "soon" ? "text-warning" : "text-ink-2",
                          )}
                        >
                          {st === "expired" ? "Ended " : "Until "}
                          {istDay(u.lmsValidUntil)}
                        </span>
                      );
                    })()}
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
                    <Pill tone={USER_STATUS_TONE[u.status]}>{USER_STATUS_LABEL[u.status]}</Pill>
                  </td>

                  {/* Joined */}
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-3">
                    {u.joined}
                  </td>

                  {/* Row Actions */}
                  <td className="w-px whitespace-nowrap px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    {/* No wrap, no shrink: the cell sizes to its buttons. Below xl the
                        Courses / Login as / Inspect labels collapse to icons (tooltips keep the names). */}
                    <div className="flex flex-nowrap items-center justify-end gap-1 [&>button]:shrink-0">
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
                        <GraduationCap className="size-3 shrink-0 text-brand" /> <span className="hidden xl:inline">Courses</span>
                      </button>

                      {/* Read-only "Login as" preview (users.view_as only) */}
                      <ViewAsButton
                        userId={u.id}
                        adminUser={u}
                        label="Login as"
                        labelClassName="hidden xl:inline"
                        variant="soft"
                        className="h-7 px-2 text-[11px]"
                      />

                      {/* Quick Inspect Button */}
                      <button
                        type="button"
                        onClick={() => setInspectorUser(u)}
                        className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
                        title="Quick inspector drawer"
                      >
                        <Eye className="size-3 shrink-0 text-brand" /> <span className="hidden xl:inline">Inspect</span>
                      </button>

                      {/* Full Detail Link */}
                      <button
                        type="button"
                        onClick={() => setFullDetailUser(u)}
                        className={cn(btn("ghost", "sm"), "size-7 shrink-0 p-0")}
                        title="Open full 360° user profile"
                        aria-label="Open full user profile"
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
          batches={batches}
          tiers={tiers}
          onClose={() => setAddModalOpen(false)}
          onCreated={() => {
            setAddModalOpen(false);
            void loadUsers();
            void loadMembershipLists();
          }}
        />
      )}

      {/* Bulk level / batch / membership / validity */}
      {bulkOpen && (
        <BulkMembersModal
          ids={Array.from(selectedIds).filter((id) => /^[0-9a-f-]{36}$/i.test(id))}
          batches={batches}
          tiers={tiers}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            setBulkOpen(false);
            setSelectedIds(new Set());
            void loadUsers();
            void loadMembershipLists();
          }}
        />
      )}

      {programmeOpen && (
        <AddToProgrammeModal
          ids={Array.from(selectedIds).filter((id) => /^[0-9a-f-]{36}$/i.test(id))}
          onClose={() => setProgrammeOpen(false)}
          onDone={() => {
            setProgrammeOpen(false);
            setSelectedIds(new Set());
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
  onOpenFull,
  onCopy,
  onManageCourses,
}: {
  user: AdminUser;
  aiStats?: { requests: number; tokens: number };
  onClose: () => void;
  onStatus: (email: string, status: UserStatus, msg: string) => Promise<boolean>;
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
  // Escape closes, like the backdrop click below. The page behind stops
  // scrolling while the panel is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const unlock = lockBodyScroll();
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock();
    };
  }, [onClose]);

  const phoneDigits = (user.phone || "").replace(/[^\d+]/g, "");
  const waDigits = phoneDigits.replace(/^\+/, "");
  const waNumber = waDigits.length === 10 ? `91${waDigits}` : waDigits;

  /* Portaled to <body> like Modal: rendered in place, the admin's sticky top
     bar and sidebar sat above the panel and hid its Back button and title. */
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {/* Click anywhere outside the panel to close it. */}
      <button
        type="button"
        aria-label="Close quick view"
        onClick={onClose}
        className="fixed inset-0 z-[90] cursor-default bg-overlay/60 backdrop-blur-[2px]"
      />
    <div
      role="dialog"
      aria-label="Member quick view"
      className="fixed inset-y-0 right-0 z-[91] flex w-full max-w-md flex-col border-l border-line bg-card shadow-2xl transition-all"
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className={cn(btn("soft", "sm"), "h-8 shrink-0 px-2.5")}
            title="Back to the member list"
          >
            <ArrowLeft className="size-3.5" /> Back
          </button>
          <h3 className="flex items-center gap-1.5 truncate text-sm font-extrabold text-ink">
            <Eye className="size-4 shrink-0 text-brand" /> Quick view
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-3 hover:bg-card-2 hover:text-ink"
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
              <Pill tone={USER_STATUS_TONE[user.status]}>{USER_STATUS_LABEL[user.status]}</Pill>
            </div>
            <p className="font-mono text-xs text-ink-3">
              {user.handle ? `@${user.handle}` : "No handle"} · {user.role}
            </p>
          </div>
        </div>

        {/* Reach out / copy shortcuts */}
        <div className="grid grid-cols-4 gap-2">
          {[
            {
              label: "Email",
              icon: Mail,
              href: user.email ? `mailto:${user.email}` : undefined,
            },
            {
              label: "Call",
              icon: Phone,
              href: phoneDigits ? `tel:${phoneDigits}` : undefined,
            },
            {
              label: "WhatsApp",
              icon: MessageSquare,
              href: waNumber ? `https://wa.me/${waNumber}` : undefined,
            },
          ].map((a) => {
            const Icon = a.icon;
            return a.href ? (
              <a
                key={a.label}
                href={a.href}
                target={a.href.startsWith("http") ? "_blank" : undefined}
                rel="noreferrer"
                className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card py-2.5 text-[11px] font-semibold text-ink-2 transition hover:border-brand/40 hover:text-brand"
              >
                <Icon className="size-4" />
                {a.label}
              </a>
            ) : (
              <span
                key={a.label}
                className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card-2/40 py-2.5 text-[11px] font-semibold text-ink-3 opacity-50"
              >
                <Icon className="size-4" />
                {a.label}
              </span>
            );
          })}
          <button
            type="button"
            disabled={!user.id}
            onClick={() => user.id && onCopy(user.id, "Member ID")}
            className="flex flex-col items-center gap-1 rounded-xl border border-line bg-card py-2.5 text-[11px] font-semibold text-ink-2 transition hover:border-brand/40 hover:text-brand disabled:opacity-50"
          >
            <Copy className="size-4" />
            Copy ID
          </button>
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

            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3 flex items-center gap-1.5">
                <Building2 className="size-3.5" /> Business
              </span>
              <span className="max-w-[210px] truncate text-right font-semibold text-ink">
                {[user.company, user.businessType].filter(Boolean).join(" · ") || "—"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-3 flex items-center gap-1.5">
                <Clock className="size-3.5" /> Joined
              </span>
              <span className="font-semibold text-ink">{user.joined}</span>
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
            <span className="text-[11px] font-semibold text-ink-3">Member level</span>
            <div className="mt-1">
              <JourneyTag journey={user.uniklifeJourney ?? DEFAULT_LEVEL} />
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
                      {c.category} · {describeAudience(c.audience)}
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

            <button
              type="button"
              onClick={onOpenFull}
              className={cn(btn("primary", "md"), "w-full justify-center font-bold")}
            >
              <span>Open Full 360° Profile View</span>
              <ArrowRight className="size-4" />
            </button>

            <p className="text-center text-[11px] text-ink-3">
              Hold, deactivate, ban or delete this member from the <b className="text-ink-2">Account control</b> tab
              of the full profile.
            </p>
          </div>
        </div>
      </div>
    </div>
    </>,
    document.body,
  );
}

/* ===========================================================================
   AddMemberModal: Fast Staff Member Onboarding Dialog
=========================================================================== */

function AddMemberModal({
  districts,
  batches,
  tiers,
  onClose,
  onCreated,
}: {
  districts: string[];
  batches: MemberBatch[];
  tiers: MembershipTier[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("Member");
  const [district, setDistrict] = useState("");
  const [city, setCity] = useState("");
  /* Mandatory, and pre-set to BOSS rather than blank: every member holds a
     level, and the database would default it anyway. Showing the default is
     honest about what will be saved; an empty select would pretend otherwise. */
  const [level, setLevel] = useState<JourneyKey>(DEFAULT_LEVEL);
  /* Batch and membership are optional: a member with neither is General with no time limit. */
  const [batchPick, setBatchPick] = useState("");
  const [newBatch, setNewBatch] = useState("");
  const [tier, setTier] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      toast("Name and email are required", "danger");
      return;
    }

    setSaving(true);
    /* Goes through admin-ops rather than inserting a profile from here.
       The previous version wrote straight to `profiles` and never created an
       auth account, which failed twice over: `profiles.id` is a NOT NULL
       primary key with no default, so the insert was rejected outright —
       this button had never once added a member — and even had it succeeded,
       the row would have had no `auth.users` behind it, so the "member"
       could never have signed in.

       The server path creates the account, marks it `created_by_admin` (the
       marker that lets an invited person through while public signup is
       closed) and sets must_set_password so they choose their own credential
       on first sign-in. */
    const res = await createMember({
      email: email.trim(),
      name: name.trim(),
      phone: phone.trim(),
      level,
      batch: batchPick === "__new__" ? newBatch.trim() || undefined : batchPick || undefined,
      createBatch: batchPick === "__new__",
      membershipTier: tier || undefined,
      validUntil: validUntil || undefined,
    });
    setSaving(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }

    /* District, city and role are not part of the account the server creates,
       so they are written here, after it exists. A failure leaves a usable
       member rather than losing the whole invite. */
    if (district || city.trim() || role !== "Member") {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase && res.data?.userId) {
        await supabase
          .from("profiles")
          .update({
            district: district || null,
            city: city.trim() || null,
            role,
          })
          .eq("id", res.data.userId);
      }
    }

    toast(`${name} can now sign in with ${email.trim()}`, "success");
    if (res.data?.note) toast(res.data.note, "info");
    onCreated();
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

          <Field label="Member Level *">
            <select
              className="input w-full font-bold"
              value={level}
              onChange={(e) => setLevel(e.target.value as JourneyKey)}
            >
              {JOURNEY_STAGES.map((st) => (
                <option key={st.key} value={st.key}>
                  {st.code}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Batch (optional)">
            <select className="input w-full" value={batchPick} onChange={(e) => setBatchPick(e.target.value)}>
              <option value="">No batch</option>
              {batches
                .filter((b) => b.active)
                .map((b) => (
                  <option key={b.id} value={b.code}>
                    {b.code} · {describeBatchRules(b)}
                  </option>
                ))}
              <option value="__new__">+ New batch…</option>
            </select>
          </Field>
          <Field label="Membership (optional)">
            <select className="input w-full" value={tier} onChange={(e) => setTier(e.target.value)}>
              <option value="">General</option>
              {tiers
                .filter((t) => t.active && t.key !== "general")
                .map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name} ({monthsLabel(t.validityMonths)})
                  </option>
                ))}
            </select>
          </Field>
        </div>
        {batchPick === "__new__" && (
          <Field label="New batch code">
            <input className="input w-full" placeholder="e.g. Batch 14" value={newBatch} onChange={(e) => setNewBatch(e.target.value)} />
          </Field>
        )}
        <Field label="LMS access ends on (optional — overrides the batch / membership period)">
          <input type="date" className="input w-full" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </Field>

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

/* ===========================================================================
   Public signup policy + adding a member by hand

   These sit at the top of User Management rather than in Security, because
   the consequence of closing signup lands here: once the front door is shut,
   this screen is the only way anybody gets in.
=========================================================================== */

function SignupPolicyPanel() {
  const [open, setOpen] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await fetchSignupPolicy();
    if (error) return;
    setOpen(data?.publicSignupEnabled ?? true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle() {
    if (open === null) return;
    const next = !open;
    setSaving(true);
    const { error } = await setSignupPolicy(next);
    setSaving(false);
    if (error) return toast(error, "danger");
    setOpen(next);
    toast(
      next ? "Anyone can now create an account" : "Public signup closed — only staff can add members",
      next ? "info" : "success",
    );
  }

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[12px]",
            open === false ? "bg-success/10 text-success" : "bg-warning/10 text-warning",
          )}
        >
          {open === false ? <LockIcon className="size-5" /> : <Globe2 className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-bold">
            {open === null ? "Checking signup…" : open ? "Anyone can sign up" : "Invitation only"}
          </p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">
            {open === false
              ? "New people cannot register themselves. Add them here, and they sign in with that email — by code or with Google."
              : "Anyone who can receive email at an address can create an account and join the platform."}
          </p>
        </div>

        {open === null ? (
          <Loader2 className="size-4 animate-spin text-ink-3" />
        ) : saving ? (
          <Loader2 className="size-4 animate-spin text-ink-3" />
        ) : (
          <Switch on={open} onToggle={() => void toggle()} label="Allow public signup" />
        )}
      </div>

    </section>
  );
}
