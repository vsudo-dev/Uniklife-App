"use client";

import { useAdminPoll } from "./use-admin-poll";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useUrlChoice } from "@/lib/url-state";
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  BadgeCheck,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Factory,
  Globe,
  Hash,
  Laptop,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Pencil,
  Radio,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  UserPlus,
  Users,
  UsersRound,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  addCommunityMember,
  communityInviteUrl,
  listCommunityMembers,
  removeCommunityMember,
  searchProfiles,
  setCommunityMemberRole,
  type ProfileHit,
} from "@/lib/community-ops";
import { communityPathSlug } from "@/lib/entities";
import type { Community } from "@/lib/mock";
import { deleteCommunity, toast, updateCommunity } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";
import { friendlyError } from "@/lib/friendly-error";

type AdminStatus = "active" | "suspended" | "archived";

type AdminCommunity = Community & {
  ownerId?: string;
  ownerName?: string;
  adminStatus: AdminStatus;
  createdAt?: string;
  memberCountNum: number;
  /** Official. Only staff can set it — enforced by a trigger, not by this screen. */
  verified?: boolean;
  /** Staff visibility switch — true = hidden from member-facing lists. */
  hidden?: boolean;
  /** The district this community is the official one for; imported users are tagged in. */
  district?: string;
};

type MemberRow = {
  userId: string;
  role: string;
  name: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  trust?: number;
};

type FilterKey = "all" | "districts" | "manufacturing" | "tech" | "trade" | "services" | "official" | "suspended";

const FILTER_TABS: { id: FilterKey; label: string; icon: typeof Globe }[] = [
  { id: "all", label: "All Channels", icon: Globe },
  { id: "districts", label: "District Hubs", icon: MapPin },
  { id: "manufacturing", label: "Manufacturing", icon: Factory },
  { id: "tech", label: "Tech & IT", icon: Laptop },
  { id: "trade", label: "Trade & Retail", icon: Store },
  { id: "services", label: "Services & Logistics", icon: Truck },
  { id: "official", label: "Official / Verified", icon: BadgeCheck },
  { id: "suspended", label: "Suspended", icon: ShieldAlert },
];

const POPULAR_DISTRICTS = [
  "Coimbatore",
  "Chennai",
  "Bengaluru",
  "Mumbai",
  "Pune",
  "Surat",
  "Tirupur",
  "Ahmedabad",
  "Hyderabad",
  "Delhi-NCR",
  "Kochi",
  "Kolkata",
  "Rajkot",
  "Ludhiana",
  "Indore",
];

const PRESET_CATEGORIES = [
  { label: "Manufacturing & Industrial", icon: Factory, defaultBlurb: "Premier industrial cluster network for manufacturers, fabrication, foundry, machinery & precision engineering." },
  { label: "Tech, IT & Software", icon: Laptop, defaultBlurb: "Official tech ecosystem channel for SaaS founders, IT services, engineers, AI & digital innovators." },
  { label: "District Business Hub", icon: MapPin, defaultBlurb: "Official verified district business council connecting local enterprises, trade chambers & suppliers." },
  { label: "Trade & Retail", icon: Store, defaultBlurb: "B2B wholesale, merchant trade, FMCG distribution & retail network." },
  { label: "Services & Logistics", icon: Truck, defaultBlurb: "Supply chain operators, freight forwarding, commercial warehousing & business services." },
];

const PRESET_AVATARS = [
  { label: "Manufacturing", url: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=200&auto=format&fit=crop&q=80" },
  { label: "Tech & IT", url: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=200&auto=format&fit=crop&q=80" },
  { label: "District Hub", url: "https://images.unsplash.com/photo-1596176530529-78163a4f7af2?w=200&auto=format&fit=crop&q=80" },
  { label: "Trade & Retail", url: "https://images.unsplash.com/photo-1472851294608-062f824d29cc?w=200&auto=format&fit=crop&q=80" },
  { label: "Logistics", url: "https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=200&auto=format&fit=crop&q=80" },
];

function mapRow(r: Record<string, unknown>): AdminCommunity {
  const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  const meta = (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Record<string, unknown>;
  const adminStatus = (meta.admin_status === "suspended" || meta.admin_status === "archived"
    ? meta.admin_status
    : "active") as AdminStatus;
  const slug = s(r.slug) || s(r.id);
  const count = n(r.member_count);
  return {
    id: s(r.id),
    slug,
    name: s(r.name),
    members: String(count),
    memberCountNum: count,
    category: s(r.category, "Community"),
    type: s(r.type, "Industry"),
    blurb: s(r.blurb),
    grad: "from-community/30 to-msg/20",
    location: s(r.location) || undefined,
    founded: s(r.founded) || undefined,
    trust: n(r.trust_score) || undefined,
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    ownerId: s(r.owner_id) || undefined,
    adminStatus,
    verified: r.verified === true,
    hidden: r.hidden === true,
    district: s(r.district) || undefined,
    createdAt: s(r.created_at) || undefined,
    membership:
      s(r.membership) === "approval_required"
        ? "Approval Required"
        : s(r.membership) === "invite_only"
          ? "Invite Only"
          : s(r.membership) === "paid"
            ? "Paid"
            : "Public",
  };
}

const STATUS_TONE: Record<AdminStatus, Tone> = {
  active: "success",
  suspended: "danger",
  archived: "muted",
};

export function CommunityAdmin() {
  const [rows, setRows] = useState<AdminCommunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminCommunity | null>(null);
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [sortBy, setSortBy] = useState<"members" | "newest" | "name" | "trust">("members");
  /* A sort is part of "the view I am looking at" — same as a filter. */
  const writeSortUrl = useUrlChoice(
    "sort",
    ["members", "newest", "name", "trust"],
    "members",
    (id) => setSortBy(id as typeof sortBy),
  );

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    let { data, error } = await supabase
      .from("communities")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      const fallback = await supabase.from("communities").select("*").order("created_at", { ascending: false }).limit(200);
      data = fallback.data;
      error = fallback.error;
    }
    if (error || !data) {
      setRows([]);
      setLoading(false);
      if (error) toast(friendlyError(error), "danger");
      return;
    }
    const mapped = data.map((r) => mapRow(r as Record<string, unknown>));
    // Resolve owner names
    const ownerIds = [...new Set(mapped.map((c) => c.ownerId).filter(Boolean))] as string[];
    if (ownerIds.length && supabase) {
      const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ownerIds);
      const byId = new Map((profiles ?? []).map((p) => [String((p as { id: string }).id), String((p as { name?: string }).name ?? "—")]));
      for (const c of mapped) {
        if (c.ownerId) c.ownerName = byId.get(c.ownerId) ?? "—";
      }
    }
    setRows(mapped);
    setSelected((sel) => (sel ? mapped.find((c) => c.id === sel.id) ?? null : null));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A 60s visibility-aware poll rather than an unfiltered Realtime subscription.
  useAdminPoll(load);

  const isMfg = (c: AdminCommunity) =>
    /manuf|industr|textil|fabri|foundr|metal|chem|auto|machin|engineer/i.test(`${c.category} ${c.name} ${c.type}`);
  const isTech = (c: AdminCommunity) =>
    /tech|softw|it\b|digit|saas|ai\b|cloud|cyber|code|app|comput/i.test(`${c.category} ${c.name} ${c.type}`);
  const isTrade = (c: AdminCommunity) =>
    /trade|retail|wholesale|fmcg|d2c|e-comm|goods|market|distribut/i.test(`${c.category} ${c.name} ${c.type}`);
  const isServices = (c: AdminCommunity) =>
    /service|logist|freight|supply|consult|finance|legal|warehous/i.test(`${c.category} ${c.name} ${c.type}`);
  const isDistrict = (c: AdminCommunity) => Boolean(c.district) || c.type === "District";

  const tabCounts = useMemo(() => {
    return {
      all: rows.length,
      districts: rows.filter(isDistrict).length,
      manufacturing: rows.filter(isMfg).length,
      tech: rows.filter(isTech).length,
      trade: rows.filter(isTrade).length,
      services: rows.filter(isServices).length,
      official: rows.filter((c) => c.verified).length,
      suspended: rows.filter((c) => c.adminStatus !== "active").length,
    };
  }, [rows]);

  const filtered = useMemo(() => {
    let list = rows;

    if (activeFilter === "districts") {
      list = list.filter(isDistrict);
    } else if (activeFilter === "manufacturing") {
      list = list.filter(isMfg);
    } else if (activeFilter === "tech") {
      list = list.filter(isTech);
    } else if (activeFilter === "trade") {
      list = list.filter(isTrade);
    } else if (activeFilter === "services") {
      list = list.filter(isServices);
    } else if (activeFilter === "official") {
      list = list.filter((c) => c.verified);
    } else if (activeFilter === "suspended") {
      list = list.filter((c) => c.adminStatus !== "active");
    }

    const t = q.trim().toLowerCase();
    if (t) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(t) ||
          (c.slug || "").toLowerCase().includes(t) ||
          (c.category || "").toLowerCase().includes(t) ||
          (c.district || "").toLowerCase().includes(t) ||
          (c.ownerName || "").toLowerCase().includes(t) ||
          (c.location || "").toLowerCase().includes(t),
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === "members") return b.memberCountNum - a.memberCountNum;
      if (sortBy === "newest") return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "trust") return (b.trust ?? 0) - (a.trust ?? 0);
      return 0;
    });
  }, [rows, activeFilter, q, sortBy]);

  const totalMembers = rows.reduce((n, c) => n + c.memberCountNum, 0);

  if (selected) {
    return (
      <AdminCommunityDetail
        community={selected}
        onBack={() => setSelected(null)}
        onChanged={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Community & Channel Management"
        sub="Telegram-style business channels, district hubs, subscriber broadcasts, and official verifications"
        actions={
          <>
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Refresh
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => setCreateOpen(true)}>
              <BadgeCheck className="size-3.5" /> + New Official Channel
            </button>
          </>
        }
      />

      {/* KPI Dashboard */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Total Channels" value={loading ? "…" : String(rows.length)} icon={Radio} tone="brand" />
        <Kpi
          label="Memberships"
          value={loading ? "…" : totalMembers > 9999 ? `${(totalMembers / 1000).toFixed(1)}k` : String(totalMembers)}
          icon={Users}
          tone="brand"
        />
        <Kpi label="District Hubs" value={loading ? "…" : String(tabCounts.districts)} icon={MapPin} tone="info" />
        <Kpi label="Manufacturing" value={loading ? "…" : String(tabCounts.manufacturing)} icon={Factory} tone="warning" />
        <Kpi label="Tech & IT" value={loading ? "…" : String(tabCounts.tech)} icon={Laptop} tone="ai" />
        <Kpi label="Verified Official" value={loading ? "…" : String(tabCounts.official)} icon={BadgeCheck} tone="success" />
      </div>

      {/* Filter Tabs Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTER_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeFilter === tab.id;
          const count = tabCounts[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                active
                  ? "bg-brand text-white shadow-sm"
                  : "bg-card text-ink-2 hover:bg-card-2 border border-line hover:text-ink",
              )}
            >
              <Icon className="size-3.5" />
              <span>{tab.label}</span>
              <span
                className={cn(
                  "ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums",
                  active ? "bg-white/20 text-white" : "bg-card-2 text-ink-3",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[280px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" />
          <input
            className="input input-search-sm w-full pl-9"
            placeholder="Search channel name, @slug, district, category, city, owner…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink-3 hover:text-ink"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-ink-3 flex items-center gap-1">
            <ArrowUpDown className="size-3.5" /> Sort:
          </span>
          <select
            className="input py-1 text-xs"
            value={sortBy}
            onChange={(e) => {
              const next = e.target.value as typeof sortBy;
              setSortBy(next);
              writeSortUrl(next);
            }}
            aria-label="Sort communities"
          >
            <option value="members">Most Subscribers</option>
            <option value="newest">Newest First</option>
            <option value="name">Alphabetical (A-Z)</option>
            <option value="trust">Highest Trust</option>
          </select>
        </div>
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading channels…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {rows.length === 0
            ? "No channels yet. Create your first official Telegram-style business channel above."
            : "No channels match your current filter and search."}
        </div>
      ) : (
        <Table head={["Channel / DP", "Cluster / District", "Category & Type", "Subscribers", "Owner", "Status", "Actions"]}>
          {filtered.map((c) => {
            const publicHref = `/community/${communityPathSlug(c)}`;
            return (
              <tr key={c.id} className="cursor-pointer hover:bg-card-2/50 transition-colors" onClick={() => setSelected(c)}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    {/* Telegram-style Circular DP */}
                    <div className="relative shrink-0">
                      <Avatar name={c.name} src={c.avatarUrl} size={42} shape="circle" ring={c.verified} />
                      {c.verified && (
                        <div
                          className="absolute -bottom-0.5 -right-0.5 rounded-full bg-card p-0.5 shadow-sm"
                          title="Verified Official Channel"
                        >
                          <BadgeCheck className="size-3.5 fill-brand text-card" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-semibold text-ink">
                        <span className="truncate">{c.name}</span>
                        {c.hidden && <Pill tone="muted" className="text-[10px]">Hidden</Pill>}
                      </p>
                      <div className="flex items-center gap-1 text-[11px] text-ink-3">
                        <span className="font-mono text-[10px]">@{c.slug}</span>
                        <a
                          href={publicHref}
                          target="_blank"
                          rel="noreferrer"
                          className="text-ink-3 hover:text-brand"
                          onClick={(e) => e.stopPropagation()}
                          title="Open public channel"
                        >
                          <ExternalLink className="size-2.5" />
                        </a>
                      </div>
                    </div>
                  </div>
                </td>

                {/* District Badge */}
                <td className="px-4 py-2.5 text-[12px]">
                  {c.district ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                      <MapPin className="size-3" />
                      {c.district}
                    </span>
                  ) : (
                    <span className="text-[11px] text-ink-3">Multi-city / Global</span>
                  )}
                </td>

                {/* Category & Type */}
                <td className="px-4 py-2.5 text-[12px]">
                  <div>
                    <span className="font-semibold text-ink-2">{c.category}</span>
                    <p className="text-[10px] text-ink-3">{c.type || (c.district ? "District Hub" : "Channel")}</p>
                  </div>
                </td>

                {/* Subscriber Count */}
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-1 font-bold tabular-nums text-ink text-[13px]">
                    <Users className="size-3 text-ink-3" />
                    {c.memberCountNum.toLocaleString("en-IN")}
                  </span>
                </td>

                {/* Owner */}
                <td className="px-4 py-2.5 text-[12px] text-ink-2">
                  {c.verified && !c.ownerName ? (
                    <span className="text-brand font-medium">Uniklife Official</span>
                  ) : (
                    c.ownerName ?? "—"
                  )}
                </td>

                {/* Status */}
                <td className="px-4 py-2.5">
                  <Pill tone={STATUS_TONE[c.adminStatus]}>{c.adminStatus}</Pill>
                </td>

                {/* Actions */}
                <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => {
                        void navigator.clipboard?.writeText(communityInviteUrl(communityPathSlug(c)));
                        toast("Channel link copied", "success");
                      }}
                      title="Copy channel invite link"
                    >
                      <Copy className="size-3" />
                    </button>
                    <button type="button" className={btn("primary", "sm")} onClick={() => setSelected(c)}>
                      Manage
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      <NewOfficialCommunityModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void load()}
      />
    </div>
  );
}

/* -------------------------------- detail ---------------------------------- */

function AdminCommunityDetail({
  community,
  onBack,
  onChanged,
}: {
  community: AdminCommunity;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [status, setStatus] = useState<AdminStatus>(community.adminStatus);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [membersTotal, setMembersTotal] = useState<number | null>(null);
  const [membersHasMore, setMembersHasMore] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  /**
   * Official status and district.
   *
   * Optimistic, and reverted on failure, because the RPC can legitimately refuse — a
   * district already claimed by another official community is the common case, and it
   * comes back naming the community that holds it.
   */
  const [official, setOfficialState] = useState(community.verified === true);
  const [districtValue, setDistrictValue] = useState(community.district ?? "");
  const [districtDraft, setDistrictDraft] = useState(community.district ?? "");
  const [verifyBusy, setVerifyBusy] = useState(false);
  /** Directory visibility — same optimistic-with-revert shape as `official`. */
  const [hidden, setHiddenState] = useState(community.hidden === true);
  const [hiddenBusy, setHiddenBusy] = useState(false);

  async function setHiddenFlag(next: boolean) {
    setHiddenBusy(true);
    setHiddenState(next);
    const { setCommunityHidden } = await import("@/lib/community-official");
    const res = await setCommunityHidden(community.id, next);
    setHiddenBusy(false);
    if (res.error) {
      setHiddenState(!next);
      toast(res.error, "danger");
      return;
    }
    toast(
      next
        ? `${community.name} is hidden from members`
        : `${community.name} is visible to members`,
      "success",
    );
    onChanged();
  }

  async function setOfficial(next: boolean) {
    setVerifyBusy(true);
    setOfficialState(next);
    const { setCommunityOfficial } = await import("@/lib/community-official");
    // Turning it off clears the district too: a district held by a community nobody
    // treats as official is a claim that blocks the real one from being created.
    const res = await setCommunityOfficial(community.id, next, next ? districtValue : "");
    setVerifyBusy(false);
    if (res.error) {
      setOfficialState(!next);
      toast(res.error, "danger");
      return;
    }
    if (!next) {
      setDistrictValue("");
      setDistrictDraft("");
    }
    toast(next ? `${community.name} is now Official` : `${community.name} is no longer Official`, next ? "success" : "info");
    onChanged();
  }

  async function saveDistrict() {
    const next = districtDraft.trim();
    setVerifyBusy(true);
    const { setCommunityOfficial } = await import("@/lib/community-official");
    const res = await setCommunityOfficial(community.id, true, next);
    setVerifyBusy(false);
    if (res.error) {
      setDistrictDraft(districtValue);
      toast(res.error, "danger");
      return;
    }
    setDistrictValue(next);
    toast(next ? `Official community for ${next}` : "District cleared", "success");
    onChanged();
  }

  /* Paged — an official district community has thousands of members, and
     fetching them all (then `.in()`-ing every id) hung this screen. */
  const loadMembers = useCallback(async () => {
    setLoadingMembers(true);
    const page = await listCommunityMembers(community.id, 0);
    setMembers(page.rows);
    setMembersTotal(page.total);
    setMembersHasMore(page.hasMore);
    setLoadingMembers(false);
  }, [community.id]);

  const loadMoreMembers = useCallback(async () => {
    const page = await listCommunityMembers(community.id, members.length);
    setMembers((prev) => {
      const seen = new Set(prev.map((m) => m.userId));
      return [...prev, ...page.rows.filter((m) => !seen.has(m.userId))];
    });
    if (page.total != null) setMembersTotal(page.total);
    setMembersHasMore(page.hasMore);
  }, [community.id, members.length]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  async function setAdminStatus(next: AdminStatus) {
    if (!supabase) return;
    setBusy(true);
    const { data: cur } = await supabase.from("communities").select("metadata").eq("id", community.id).maybeSingle();
    const meta = {
      ...((cur?.metadata && typeof cur.metadata === "object" ? cur.metadata : {}) as object),
      admin_status: next,
    };
    const { error } = await supabase
      .from("communities")
      .update({ metadata: meta, updated_at: new Date().toISOString() })
      .eq("id", community.id);
    setBusy(false);
    if (error) {
      toast(friendlyError(error), "danger");
      return;
    }
    setStatus(next);
    toast(`Community ${next}`, next === "active" ? "success" : "info");
    onChanged();
  }

  async function onDelete() {
    setBusy(true);
    const ok = await deleteCommunity(community.id);
    setBusy(false);
    if (ok) {
      setDeleteOpen(false);
      onChanged();
      onBack();
    }
  }

  const publicHref = `/community/${communityPathSlug(community)}`;

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All communities & channels
      </button>

      <div className="card overflow-hidden">
        <div className="relative h-24 bg-gradient-to-r from-brand/30 via-msg/20 to-brand/10">
          {community.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={community.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}
        </div>
        <div className="p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="relative -mt-12">
              <Avatar name={community.name} src={community.avatarUrl} size={64} shape="circle" ring={official} className="ring-4 ring-card shadow-md" />
              {official && (
                <div className="absolute -bottom-1 -right-1 rounded-full bg-card p-0.5 shadow-sm">
                  <BadgeCheck className="size-4 fill-brand text-card" />
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {status === "suspended" ? (
                <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                  Unsuspend
                </button>
              ) : (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("suspended")}>
                  <Ban className="size-3.5 text-danger" /> Suspend
                </button>
              )}
              {status !== "archived" ? (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("archived")}>
                  <Archive className="size-3.5" /> Archive
                </button>
              ) : (
                <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                  Restore
                </button>
              )}
              <button type="button" className={btn("soft", "sm")} onClick={() => setEditOpen(true)}>
                <Pencil className="size-3.5" /> Edit Channel
              </button>
              <button type="button" className={btn("soft", "sm")} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="size-3.5 text-danger" />
              </button>
            </div>
          </div>
          <div className="mt-3">
            <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-ink">
              {community.name}
              {official && (
                <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                  <BadgeCheck className="size-3.5" /> Official Channel
                </span>
              )}
              <Pill tone={STATUS_TONE[status]}>{status}</Pill>
            </p>
            <p className="mt-0.5 text-[12px] font-mono text-ink-3 flex items-center gap-2">
              <span>@{community.slug}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(`@${community.slug}`);
                  toast("Handle copied", "success");
                }}
                className="text-ink-3 hover:text-brand"
                title="Copy handle"
              >
                <Copy className="size-3" />
              </button>
            </p>
            <p className="mt-1 text-[12px] text-ink-3">
              {community.category} · {community.memberCountNum.toLocaleString("en-IN")} subscribers · {community.location || "Multi-city"} · Owner:{" "}
              {community.ownerName || (official ? "Uniklife Official" : "—")}
              {districtValue ? ` · District: ${districtValue}` : ""}
            </p>
          </div>

          {/* Official + district, together, because the district only means anything
              while the community is official — that is the condition the importer
              matches on. */}
          <div className="mt-3 space-y-2 rounded-xl bg-card-2 p-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-[12px]">
                <span className="font-semibold">Official Telegram Channel</span>
                <span className="block text-[11px] text-ink-3">
                  Shows members a verified badge. Platform-run, official directory channel.
                </span>
              </span>
              <Switch
                on={official}
                disabled={verifyBusy}
                label="Official community"
                onToggle={() => void setOfficial(!official)}
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-[12px]">
                <span className="font-semibold">Visible in Channel Directory</span>
                <span className="block text-[11px] text-ink-3">
                  Off hides it from member-facing lists. Subscribers and auto-joins keep accumulating.
                </span>
              </span>
              <Switch
                on={!hidden}
                disabled={hiddenBusy}
                label="Visible to members"
                onToggle={() => void setHiddenFlag(!hidden)}
              />
            </label>
            <div className="space-y-1.5 pt-1">
              <div className="flex items-end gap-2">
                <Field
                  label="Official District Assignment"
                  hint={official ? "Members in this district automatically subscribe to this channel" : "Set once channel is official"}
                >
                  <input
                    className="input py-1.5 text-[12px]"
                    value={districtDraft}
                    disabled={!official || verifyBusy}
                    onChange={(e) => setDistrictDraft(e.target.value)}
                    placeholder="e.g. Coimbatore"
                  />
                </Field>
                <button
                  type="button"
                  className={btn("soft", "sm", "mb-0.5 disabled:opacity-40")}
                  disabled={!official || verifyBusy || districtDraft.trim() === (districtValue ?? "")}
                  onClick={() => void saveDistrict()}
                >
                  Save
                </button>
              </div>

              {/* Quick district suggestions */}
              {official && (
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <span className="text-[10px] text-ink-3 font-semibold mr-1">Quick pick:</span>
                  {POPULAR_DISTRICTS.slice(0, 8).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDistrictDraft(d)}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-medium transition",
                        districtDraft.trim().toLowerCase() === d.toLowerCase()
                          ? "bg-brand text-white"
                          : "bg-card text-ink-3 hover:bg-card-2 hover:text-ink border border-line",
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-3">
            <a href={publicHref} target="_blank" rel="noreferrer" className={btn("soft", "sm")}>
              <ExternalLink className="size-3.5" /> Open public channel
            </a>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={() => {
                void navigator.clipboard?.writeText(communityInviteUrl(communityPathSlug(community)));
                toast("Channel invite link copied", "success");
              }}
            >
              <Copy className="size-3.5" /> Copy invite link
            </button>
            <button type="button" className={btn("community", "sm")} onClick={() => setAddOpen(true)}>
              <UserPlus className="size-3.5" /> Add subscriber
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Members" value={String(membersTotal ?? (members.length || community.memberCountNum))} icon={Users} tone="brand" />
        <Kpi label="Trust" value={community.trust != null ? String(community.trust) : "—"} icon={CheckCircle2} tone="success" />
        <Kpi label="Type" value={community.type || "—"} icon={UsersRound} tone="info" />
        <Kpi
          label="Created"
          value={
            community.createdAt
              ? new Date(community.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" })
              : "—"
          }
          icon={Clock}
          tone="muted"
        />
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <div className="space-y-3">
                <Panel title="About">
                  <p className="text-[13px] leading-relaxed text-ink-2">{community.blurb || "No description."}</p>
                </Panel>
                <Panel title="Details">
                  <div className="grid gap-x-6 text-[13px] sm:grid-cols-2">
                    <DetailRow k="Slug" v={<code className="font-mono text-[11px]">{community.slug}</code>} />
                    <DetailRow k="ID" v={<code className="font-mono text-[10px] text-ink-3">{community.id}</code>} />
                    <DetailRow k="Membership" v={community.membership || "Public"} />
                    <DetailRow k="Owner" v={community.ownerName || "—"} />
                    <DetailRow k="Category" v={community.category || "—"} />
                    <DetailRow k="Location" v={community.location || "—"} />
                  </div>
                </Panel>
              </div>
            ),
          },
          {
            id: "members",
            label: "Members",
            badge: membersTotal || members.length || undefined,
            content: (
              <AdminMembers
                communityId={community.id}
                members={members}
                total={membersTotal ?? members.length}
                hasMore={membersHasMore}
                onLoadMore={loadMoreMembers}
                loading={loadingMembers}
                onAdd={() => setAddOpen(true)}
                onChanged={() => void loadMembers()}
              />
            ),
          },
          {
            id: "settings",
            label: "Settings",
            content: (
              <div className="space-y-3">
                <Panel title="Moderation">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("active")}>
                      Set active
                    </button>
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("suspended")}>
                      Suspend
                    </button>
                    <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => void setAdminStatus("archived")}>
                      Archive
                    </button>
                  </div>
                </Panel>
                <div className="card border border-danger/25 bg-danger/5 p-4">
                  <p className="text-[13px] font-bold text-danger">Danger zone</p>
                  <p className="mt-1 text-[11px] text-ink-3">Soft-delete community (hidden from public lists).</p>
                  <button type="button" className={btn("soft", "sm", "mt-2 text-danger")} onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="size-3.5" /> Delete community
                  </button>
                </div>
              </div>
            ),
          },
        ]}
      />

      <AddMemberModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        communityId={community.id}
        existing={new Set(members.map((m) => m.userId))}
        onAdded={() => {
          void loadMembers();
          onChanged();
        }}
      />

      <EditModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        community={community}
        onSaved={() => {
          onChanged();
          setEditOpen(false);
        }}
      />

      <DeleteModal
        open={deleteOpen}
        name={community.name}
        busy={busy}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void onDelete()}
      />
    </div>
  );
}

function AdminMembers({
  communityId,
  members,
  total,
  hasMore,
  onLoadMore,
  loading,
  onAdd,
  onChanged,
}: {
  communityId: string;
  members: MemberRow[];
  total: number;
  hasMore: boolean;
  onLoadMore: () => Promise<void>;
  loading: boolean;
  onAdd: () => void;
  onChanged: () => void;
}) {
  const [loadingMore, setLoadingMore] = useState(false);
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading members…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold">{total.toLocaleString("en-IN")} members</p>
        <button type="button" className={btn("community", "sm")} onClick={onAdd}>
          <UserPlus className="size-3.5" /> Add member
        </button>
      </div>
      {members.length === 0 ? (
        <div className="card p-8 text-center text-[13px] text-ink-3">No members yet.</div>
      ) : (
        <Table head={["Member", "Role", "Trust", "Actions"]}>
          {members.map((m) => (
            <tr key={m.userId}>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={m.name} src={m.avatarUrl} size={30} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{m.name}</p>
                    <p className="truncate text-[11px] text-ink-3">{[m.company, m.city].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5">
                {m.role === "owner" ? (
                  <Pill tone="warning">owner</Pill>
                ) : (
                  <select
                    className="input h-8 w-28 py-0 text-[11px] font-semibold capitalize"
                    value={m.role === "admin" || m.role === "moderator" ? m.role : "member"}
                    onChange={async (e) => {
                      const role = e.target.value as "member" | "moderator" | "admin";
                      const { error } = await setCommunityMemberRole(communityId, m.userId, role);
                      if (error) toast(error, "danger");
                      else {
                        toast(`${m.name} → ${role}`, "success");
                        onChanged();
                      }
                    }}
                  >
                    <option value="member">member</option>
                    <option value="moderator">moderator</option>
                    <option value="admin">admin</option>
                  </select>
                )}
              </td>
              <td className="px-4 py-2.5 font-semibold">{m.trust ?? "—"}</td>
              <td className="px-4 py-2.5">
                <div className="flex justify-end gap-1.5">
                  {m.role !== "owner" ? (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: "Remove member?",
                          description: "They’ll lose access to private community content until invited again.",
                          detail: m.name,
                          confirmLabel: "Remove member",
                          tone: "danger",
                        });
                        if (!ok) return;
                        const { error } = await removeCommunityMember(communityId, m.userId);
                        if (error) toast(error, "danger");
                        else {
                          toast("Member removed", "info");
                          onChanged();
                        }
                      }}
                    >
                      <Ban className="size-3.5 text-danger" />
                    </button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {hasMore ? (
        <div className="flex justify-center">
          <button
            type="button"
            className={btn("outline", "sm")}
            disabled={loadingMore}
            onClick={() => {
              setLoadingMore(true);
              void onLoadMore().finally(() => setLoadingMore(false));
            }}
          >
            {loadingMore ? "Loading…" : `Load more (${Math.max(total - members.length, 0).toLocaleString("en-IN")} more)`}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AddMemberModal({
  open,
  onClose,
  communityId,
  existing,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  communityId: string;
  existing: Set<string>;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([]);
      return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      void searchProfiles(q).then((rows) => {
        if (!active) return;
        setHits(rows.filter((r) => !existing.has(r.id)));
        setSearching(false);
      });
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [q, open, existing]);

  return (
    <Modal open={open} onClose={onClose} title="Add member" sub="Search profiles and invite" size="lg">
      <div className="space-y-3">
        <input
          className="input"
          placeholder="Search name, email, company…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
        {searching ? <p className="text-[12px] text-ink-3">Searching…</p> : null}
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {hits.map((p) => (
            <div key={p.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <Avatar name={p.name} src={p.avatarUrl} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{p.name}</p>
                <p className="truncate text-[11px] text-ink-3">{p.email || p.company || "—"}</p>
              </div>
              <button
                type="button"
                className={btn("community", "sm")}
                onClick={async () => {
                  const { error } = await addCommunityMember(communityId, p.id);
                  if (error) toast(error, "danger");
                  else {
                    toast(`${p.name} added`, "success");
                    onAdded();
                    setHits((h) => h.filter((x) => x.id !== p.id));
                  }
                }}
              >
                <UserPlus className="size-3.5" /> Add
              </button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function EditModal({
  open,
  onClose,
  community,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  community: AdminCommunity;
  onSaved: () => void;
}) {
  const [name, setName] = useState(community.name);
  const [blurb, setBlurb] = useState(community.blurb ?? "");
  const [category, setCategory] = useState(community.category ?? "");
  const [location, setLocation] = useState(community.location ?? "");
  const [avatarUrl, setAvatarUrl] = useState(community.avatarUrl ?? "");
  const [coverUrl, setCoverUrl] = useState(community.coverUrl ?? "");
  const [type, setType] = useState(community.type ?? "Industry");

  useEffect(() => {
    if (!open) return;
    setName(community.name);
    setBlurb(community.blurb ?? "");
    setCategory(community.category ?? "");
    setLocation(community.location ?? "");
    setAvatarUrl(community.avatarUrl ?? "");
    setCoverUrl(community.coverUrl ?? "");
    setType(community.type ?? "Industry");
  }, [open, community]);

  async function handleSave() {
    updateCommunity(community.id, {
      name: name.trim(),
      blurb: blurb.trim(),
      category: category.trim(),
      location: location.trim(),
      avatarUrl: avatarUrl.trim() || undefined,
      coverUrl: coverUrl.trim() || undefined,
      type: type.trim() || undefined,
    });

    if (supabase && /^[0-9a-f-]{36}$/i.test(community.id)) {
      await supabase
        .from("communities")
        .update({
          name: name.trim(),
          blurb: blurb.trim() || null,
          category: category.trim(),
          location: location.trim() || null,
          avatar_url: avatarUrl.trim() || null,
          cover_url: coverUrl.trim() || null,
          type: type.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", community.id);
    }
    toast("Channel updated successfully", "success");
    onSaved();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit Channel Details"
      sub="Modify Telegram channel branding, DP, category, and bio"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "md", "flex-1")}
            onClick={() => void handleSave()}
          >
            Save Changes
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Live Channel Preview */}
        <div className="flex items-center gap-3 rounded-xl bg-card-2 p-3 border border-line">
          <Avatar name={name || "Channel"} src={avatarUrl} size={48} shape="circle" ring />
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate text-ink">{name || "Channel Title"}</p>
            <p className="text-[11px] text-ink-3 truncate font-mono">@{community.slug}</p>
            <p className="text-[11px] text-brand truncate font-medium">{category || "Category"}</p>
          </div>
        </div>

        <Field label="Channel Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        <Field label="Avatar / DP Image URL" hint="Direct image link (circular preview above)">
          <input
            className="input"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
          />
        </Field>

        <Field label="Cover Banner URL" hint="Optional banner image">
          <input
            className="input"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            placeholder="https://..."
          />
        </Field>

        <Field label="Category">
          <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} />
        </Field>

        <Field label="Channel Type" hint="e.g. Broadcast Channel, District Hub, Industry Network">
          <input className="input" value={type} onChange={(e) => setType(e.target.value)} />
        </Field>

        <Field label="Location / City">
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
        </Field>

        <Field label="Description / Bio">
          <textarea className="input min-h-20 resize-y" value={blurb} onChange={(e) => setBlurb(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function DeleteModal({
  open,
  name,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [confirm, setConfirm] = useState("");
  useEffect(() => {
    if (open) setConfirm("");
  }, [open]);
  const ok = confirm.trim() === name;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete community?"
      sub="Soft-deletes the community (hidden from public lists)."
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!ok || busy}
            onClick={onConfirm}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Trash2 className="size-4" /> {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      }
    >
      <Field label={`Type “${name}” to confirm`}>
        <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={name} />
      </Field>
    </Modal>
  );
}

function DetailRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line py-2 last:border-0">
      <span className="text-ink-3">{k}</span>
      <span className="max-w-[65%] text-right font-medium">{v}</span>
    </div>
  );
}

/**
 * Creates a community that is official from the moment it exists.
 *
 * The district field is the important one and the reason this dialog exists: it is
 * what binds a community to a district so the user importer can tag people into it.
 * Districts that already have an official community are listed, because the failure
 * mode here is importing 4,000 users for a district whose community was never created
 * — they import fine and simply join nothing.
 */
function NewOfficialCommunityModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [district, setDistrict] = useState("");
  const [category, setCategory] = useState("Manufacturing & Industrial");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [blurb, setBlurb] = useState("");
  const [saving, setSaving] = useState(false);
  const [taken, setTaken] = useState<{ district: string; name: string }[]>([]);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDistrict("");
    setCategory("Manufacturing & Industrial");
    setAvatarUrl(PRESET_AVATARS[0].url);
    setCoverUrl("");
    setBlurb(PRESET_CATEGORIES[0].defaultBlurb);
    void import("@/lib/community-official").then(async ({ listOfficialDistricts }) => {
      setTaken(await listOfficialDistricts());
    });
  }, [open]);

  const clash = taken.find(
    (t) => t.district.trim().toLowerCase() === district.trim().toLowerCase(),
  );

  async function save() {
    setSaving(true);
    try {
      const { createOfficialCommunity } = await import("@/lib/community-official");
      const res = await createOfficialCommunity({
        name,
        district: district.trim() || undefined,
        category,
        avatarUrl: avatarUrl.trim() || undefined,
        coverUrl: coverUrl.trim() || undefined,
        blurb,
      });
      if (res.error) {
        toast(res.error, "danger");
        return;
      }
      toast(
        district.trim()
          ? `${name} created — official channel for ${district.trim()}`
          : `${name} created as official Telegram channel`,
        "success",
      );
      onCreated();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Official Channel"
      sub="Create an official Telegram-style business channel or district community"
    >
      <div className="space-y-3.5">
        {/* Live Channel DP Preview */}
        <div className="flex items-center gap-3 rounded-xl bg-card-2 p-3 border border-line">
          <div className="relative">
            <Avatar name={name || "Channel"} src={avatarUrl} size={52} shape="circle" ring />
            <div className="absolute -bottom-0.5 -right-0.5 rounded-full bg-card p-0.5 shadow-sm">
              <BadgeCheck className="size-4 fill-brand text-card" />
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate text-ink">{name || "Official Channel Name"}</p>
            <p className="text-[11px] text-ink-3 truncate">
              {district ? `📍 ${district}` : "Multi-City"} · {category || "Category"}
            </p>
            <p className="text-[10px] text-brand font-semibold">✓ Verified Official Channel</p>
          </div>
        </div>

        {/* Quick Category Presets */}
        <div>
          <label className="text-[11px] font-bold text-ink-2 uppercase tracking-wide">
            Channel Category Presets
          </label>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {PRESET_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = category === cat.label;
              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => {
                    setCategory(cat.label);
                    if (!blurb || PRESET_CATEGORIES.some((p) => p.defaultBlurb === blurb)) {
                      setBlurb(cat.defaultBlurb);
                    }
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition",
                    active
                      ? "bg-brand text-white shadow-xs"
                      : "bg-card-2 text-ink-2 hover:bg-card border border-line",
                  )}
                >
                  <Icon className="size-3" />
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Channel Name */}
        <Field label="Channel Name">
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Coimbatore Manufacturing Network"
          />
        </Field>

        {/* DP Presets */}
        <div>
          <Field label="Display Picture (DP) URL" hint="Paste custom URL or select a preset below">
            <input
              className="input"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
            />
          </Field>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-ink-3 font-semibold mr-1">Preset DP:</span>
            {PRESET_AVATARS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setAvatarUrl(p.url)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-medium transition",
                  avatarUrl === p.url
                    ? "bg-brand text-white"
                    : "bg-card-2 text-ink-3 hover:text-ink border border-line",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* District Quick-Pick */}
        <div>
          <Field
            label="District Assignment"
            hint="Optional — users in this district automatically subscribe to this channel"
          >
            <input
              className={cn("input", clash && "border-danger/50")}
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="e.g. Coimbatore, Chennai, Bengaluru"
            />
          </Field>
          {clash && (
            <p className="text-[11px] font-semibold text-danger mt-1">
              ⚠️ {clash.name} is already the official community for {clash.district}.
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-ink-3 font-semibold mr-1">Quick pick:</span>
            {POPULAR_DISTRICTS.map((d) => {
              const isTaken = taken.some((t) => t.district.toLowerCase() === d.toLowerCase());
              const selected = district.trim().toLowerCase() === d.toLowerCase();
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDistrict(d);
                    if (!name) setName(`${d} Business Hub`);
                  }}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-medium transition",
                    selected
                      ? "bg-brand text-white font-bold"
                      : isTaken
                        ? "bg-card-2/50 text-ink-3 line-through opacity-60"
                        : "bg-card-2 text-ink-3 hover:text-ink hover:bg-card border border-line",
                  )}
                  title={isTaken ? `${d} is already claimed` : `Set district to ${d}`}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>

        <Field label="Description / Bio" hint="Optional summary visible to members">
          <textarea
            className="input min-h-20 resize-y"
            value={blurb}
            onChange={(e) => setBlurb(e.target.value)}
            placeholder="What this channel is for."
          />
        </Field>

        <Field label="Cover Banner URL" hint="Optional banner image URL">
          <input
            className="input"
            value={coverUrl}
            onChange={(e) => setCoverUrl(e.target.value)}
            placeholder="https://..."
          />
        </Field>

        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("soft", "md")} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !name.trim() || !!clash}
            className={btn("primary", "md", "disabled:opacity-40")}
          >
            {saving ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />}
            Create Official Channel
          </button>
        </div>
      </div>
    </Modal>
  );
}
