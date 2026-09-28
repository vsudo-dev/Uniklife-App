"use client";

import { useCallback, useEffect, useState } from "react";
import { useUrlChoice } from "@/lib/url-state";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { deleteBusiness } from "@/lib/business-profiles";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";
import { cn } from "@/lib/utils";
import { useAdminPoll } from "./use-admin-poll";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

export type BizStatus = "draft" | "active" | "suspended" | "deleted";

/** Rows per admin page. */
const ADMIN_PAGE = 100;

/**
 * Runs an `.in()` lookup in chunks of at most 100 ids and concatenates the
 * rows. PostgREST puts the list in the URL, and a few hundred UUIDs is
 * already past what proxies accept.
 */
async function inBatches<T>(
  ids: string[],
  run: (chunk: string[]) => PromiseLike<{ data: T[] | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await run(ids.slice(i, i + 100));
    if (data) out.push(...data);
  }
  return out;
}

/** The status strip, and therefore also what ?status= accepts. One list. */
const STATUS_FILTERS = ["all", "active", "draft", "suspended", "deleted"] as const;

export type AdminBusiness = {
  id: string;
  slug: string;
  name: string;
  category: string;
  industry: string;
  businessType: string;
  city: string;
  district: string;
  blurb: string;
  logoUrl?: string;
  coverUrl?: string;
  phone?: string;
  email?: string;
  website?: string;
  address?: string;
  gst: boolean;
  gstin?: string;
  msme: boolean;
  exporter: boolean;
  verified: boolean;
  published: boolean;
  status: BizStatus;
  trustScore: number;
  healthScore: number;
  followerCount: number;
  fanCount: number;
  years: number;
  ownerId?: string;
  ownerName?: string;
  ownerEmail?: string;
  createdAt?: string;
  updatedAt?: string;
  catalogueCount?: number;
  memberCount?: number;
};

type MemberRow = {
  userId: string;
  role: string;
  name: string;
  email?: string;
  city?: string;
  avatarUrl?: string;
  status: string;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

const STATUS_TONE: Record<BizStatus, Tone> = {
  draft: "warning",
  active: "success",
  suspended: "danger",
  deleted: "muted",
};

function mapBiz(r: Record<string, unknown>): AdminBusiness {
  const statusRaw = s(r.status, "active");
  const status: BizStatus =
    statusRaw === "draft" || statusRaw === "suspended" || statusRaw === "deleted"
      ? statusRaw
      : "active";
  return {
    id: s(r.id),
    slug: s(r.slug) || s(r.id),
    name: s(r.name, "Untitled"),
    category: s(r.category) || s(r.industry) || "Business",
    industry: s(r.industry) || s(r.category) || "",
    businessType: s(r.business_type),
    city: s(r.city),
    district: s(r.district),
    blurb: s(r.blurb),
    logoUrl: s(r.logo_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    phone: s(r.phone) || undefined,
    email: s(r.email) || undefined,
    website: s(r.website) || undefined,
    address: s(r.address) || undefined,
    gst: r.gst === true,
    gstin: s(r.gstin) || undefined,
    msme: r.msme === true,
    exporter: r.exporter === true,
    verified: r.verified === true,
    published: r.published !== false,
    status,
    trustScore: n(r.trust_score),
    healthScore: n(r.health_score),
    followerCount: n(r.follower_count),
    fanCount: n(r.fan_count),
    years: n(r.years),
    ownerId: s(r.owner_id) || undefined,
    createdAt: s(r.created_at) || undefined,
    updatedAt: s(r.updated_at) || undefined,
  };
}

function fmtDate(iso?: string) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

export function BusinessesAdmin() {
  const [rows, setRows] = useState<AdminBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<AdminBusiness | null>(null);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BizStatus>("all");
  /* "Show me the pending verifications" is the most-shared admin view here. */
  const writeStatusUrl = useUrlChoice(
    "status",
    STATUS_FILTERS,
    "all",
    (id) => setStatusFilter(id as "all" | BizStatus),
  );

  function selectStatus(id: "all" | BizStatus) {
    setStatusFilter(id);
    writeStatusUrl(id);
  }

  /* Server-paged. This read 500 rows of `*` and then `.in()`-ed all 500 ids
     three times, which with ~5,000 imported businesses both hid most of them
     and built request URLs long enough to fail. Now: pages of ADMIN_PAGE,
     status and text filters applied in SQL, lookups batched to ≤100 ids, and
     the KPI tiles counted by the database rather than from the loaded page. */
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [kpis, setKpis] = useState({ verified: 0, draft: 0, suspended: 0, active: 0, total: 0 });
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  // A new filter starts from the first page again.
  useEffect(() => setPages(1), [dq, statusFilter]);

  const load = useCallback(async () => {
    if (!supabase) {
      setRows([]);
      setLoading(false);
      return;
    }
    const sb = supabase;
    setLoading(true);
    let query = sb.from("businesses").select("*", { count: "exact" });
    if (statusFilter !== "all") query = query.eq("status", statusFilter);
    if (dq) {
      // Characters that mean something to LIKE or to PostgREST's or() list are
      // dropped rather than escaped — nobody searches a business for them.
      const like = `"%${dq.replace(/[%_",()\\]/g, " ").trim()}%"`;
      query = query.or(
        ["name", "category", "city", "district", "slug", "gstin", "phone"]
          .map((col) => `${col}.ilike.${like}`)
          .join(","),
      );
    }
    const { data, error, count } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(0, pages * ADMIN_PAGE - 1);

    if (error || !data) {
      setRows([]);
      setLoading(false);
      if (error) toast(error.message, "danger");
      return;
    }
    setTotal(count ?? null);

    const mapped = data.map((r) => mapBiz(r as Record<string, unknown>));

    const ownerIds = [...new Set(mapped.map((b) => b.ownerId).filter(Boolean))] as string[];
    const ids = mapped.map((b) => b.id).filter(Boolean);

    const head = (build: (q: ReturnType<typeof countQuery>) => ReturnType<typeof countQuery>) =>
      build(countQuery()).then((r) => r.count ?? 0);
    function countQuery() {
      return sb.from("businesses").select("id", { count: "exact", head: true });
    }

    const [profiles, catalogue, members, kTotal, kActive, kVerified, kDraft, kSuspended] =
      await Promise.all([
        inBatches(ownerIds, (chunk) => sb.from("profiles").select("id, name, email").in("id", chunk)),
        inBatches(ids, (chunk) =>
          sb.from("catalogue_items").select("business_id").in("business_id", chunk),
        ),
        inBatches(ids, (chunk) =>
          sb
            .from("business_members")
            .select("business_id")
            .in("business_id", chunk)
            .eq("status", "active"),
        ),
        head((q) => q),
        head((q) => q.eq("status", "active")),
        head((q) => q.eq("verified", true)),
        head((q) => q.eq("status", "draft")),
        head((q) => q.eq("status", "suspended")),
      ]);
    setKpis({ total: kTotal, active: kActive, verified: kVerified, draft: kDraft, suspended: kSuspended });

    const byOwner = new Map(
      profiles.map((p) => [
        String((p as { id: string }).id),
        {
          name: String((p as { name?: string }).name ?? "—"),
          email: String((p as { email?: string }).email ?? ""),
        },
      ]),
    );
    // Catalogue rows, not products: 0151 dropped the marketplace table and 0153
    // replaced it with catalogue_items, so this count is now "how much has this
    // business put in its shopfront".
    const catalogueCount = new Map<string, number>();
    for (const c of catalogue) {
      const bid = String((c as { business_id: string }).business_id);
      catalogueCount.set(bid, (catalogueCount.get(bid) ?? 0) + 1);
    }
    const memberCount = new Map<string, number>();
    for (const m of members) {
      const bid = String((m as { business_id: string }).business_id);
      memberCount.set(bid, (memberCount.get(bid) ?? 0) + 1);
    }

    for (const b of mapped) {
      if (b.ownerId) {
        const o = byOwner.get(b.ownerId);
        b.ownerName = o?.name ?? "—";
        b.ownerEmail = o?.email || undefined;
      }
      b.catalogueCount = catalogueCount.get(b.id) ?? 0;
      b.memberCount = memberCount.get(b.id) ?? (b.ownerId ? 1 : 0);
    }

    setRows(mapped);
    setSelected((sel) => (sel ? mapped.find((b) => b.id === sel.id) ?? null : null));
    setLoading(false);
  }, [pages, dq, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  // A 60s visibility-aware poll, not an unfiltered Realtime subscription to
  // every businesses/business_members change on the platform.
  useAdminPoll(load);

  // Filtering happens in the query; the table shows what was loaded.
  const filtered = rows;
  const hasMore = total != null && rows.length < total;

  if (selected) {
    return (
      <BusinessDetail
        business={selected}
        onBack={() => setSelected(null)}
        onChanged={() => void load()}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Business management"
        sub={
          loading
            ? "Loading businesses…"
            : `${rows.length.toLocaleString("en-IN")} of ${(total ?? rows.length).toLocaleString("en-IN")} shown · refreshes every minute`
        }
        actions={
          <div className="flex items-center gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Refresh
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Total" value={loading ? "…" : String(kpis.total)} icon={Building2} tone="brand" />
        <Kpi label="Active" value={loading ? "…" : String(kpis.active)} icon={CheckCircle2} tone="success" />
        <Kpi label="Verified" value={loading ? "…" : String(kpis.verified)} icon={BadgeCheck} tone="info" />
        <Kpi label="Draft / pending" value={loading ? "…" : String(kpis.draft)} icon={Clock} tone="warning" />
        <Kpi label="Suspended" value={loading ? "…" : String(kpis.suspended)} icon={ShieldAlert} tone="danger" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input input-search-sm max-w-md flex-1"
          style={{ paddingLeft: "0.875rem" }}
          placeholder="Search name, category, city, phone, GSTIN, slug…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="flex flex-wrap gap-1">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => selectStatus(f)}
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

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading businesses…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {rows.length === 0
            ? "No businesses yet. Users create them from Business Profiles."
            : "No businesses match your filters."}
        </div>
      ) : (
        <Table head={["Business", "Owner", "City / Category", "Trust", "GST", "Status", "Actions"]}>
          {filtered.map((b) => (
            <tr key={b.id} className="cursor-pointer hover:bg-card-2/50" onClick={() => setSelected(b)}>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={b.name} src={b.logoUrl} size={30} shape="squircle" />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 truncate font-semibold">
                      {b.name}
                      {b.verified && <BadgeCheck className="size-3.5 shrink-0 text-success" />}
                    </p>
                    <p className="truncate font-mono text-[10px] text-ink-3">{b.slug}</p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-2.5">
                <p className="text-[12px] font-medium text-ink-2">{b.ownerName ?? "—"}</p>
                {b.ownerEmail ? <p className="truncate text-[10px] text-ink-3">{b.ownerEmail}</p> : null}
              </td>
              <td className="px-4 py-2.5 text-[12px] text-ink-2">
                <p>{b.city || "—"}</p>
                <p className="text-[10px] text-ink-3">{b.category}</p>
              </td>
              <td className="px-4 py-2.5 font-semibold tabular-nums">{b.trustScore || "—"}</td>
              <td className="px-4 py-2.5">
                {b.gst || b.gstin ? (
                  <Pill tone="success">GST</Pill>
                ) : (
                  <Pill tone="muted">—</Pill>
                )}
              </td>
              <td className="px-4 py-2.5">
                <Pill tone={STATUS_TONE[b.status]}>{b.status}</Pill>
              </td>
              <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                <button type="button" className={btn("soft", "sm")} onClick={() => setSelected(b)}>
                  Manage
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {hasMore && !loading ? (
        <div className="flex justify-center">
          <button type="button" className={btn("outline", "sm")} onClick={() => setPages((n) => n + 1)}>
            Load more ({((total ?? 0) - rows.length).toLocaleString("en-IN")} more)
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------- detail ---------------------------------- */

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-[13px]">
      <span className="shrink-0 text-ink-3">{k}</span>
      <span className="text-right font-medium break-all">{v}</span>
    </div>
  );
}

function BusinessDetail({
  business,
  onBack,
  onChanged,
}: {
  business: AdminBusiness;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [local, setLocal] = useState(business);

  useEffect(() => {
    setLocal(business);
  }, [business]);

  const loadMembers = useCallback(async () => {
    if (!supabase || !/^[0-9a-f-]{36}$/i.test(business.id)) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    setLoadingMembers(true);
    const { data: mem } = await supabase
      .from("business_members")
      .select("user_id, role, status")
      .eq("business_id", business.id);
    if (!mem?.length) {
      // Fall back to owner only
      if (business.ownerId) {
        setMembers([
          {
            userId: business.ownerId,
            role: "owner",
            name: business.ownerName || "Owner",
            email: business.ownerEmail,
            status: "active",
          },
        ]);
      } else {
        setMembers([]);
      }
      setLoadingMembers(false);
      return;
    }
    const ids = mem.map((m) => String((m as { user_id: string }).user_id));
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, email, city, avatar_url")
      .in("id", ids);
    const byId = new Map(
      (profiles ?? []).map((p) => [String((p as { id: string }).id), p as Record<string, unknown>]),
    );
    setMembers(
      mem.map((m) => {
        const row = m as { user_id: string; role: string; status: string };
        const p = byId.get(row.user_id) ?? {};
        return {
          userId: row.user_id,
          role: row.role,
          status: row.status,
          name: String(p.name ?? "Member"),
          email: p.email ? String(p.email) : undefined,
          city: p.city ? String(p.city) : undefined,
          avatarUrl: p.avatar_url ? String(p.avatar_url) : undefined,
        };
      }),
    );
    setLoadingMembers(false);
  }, [business.id, business.ownerId, business.ownerName, business.ownerEmail]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  async function patchBusiness(
    fields: Record<string, unknown>,
    auditAction: string,
    okMsg: string,
    tone: "success" | "danger" | "info" = "success",
  ) {
    if (!supabase) {
      toast("Service unavailable", "danger");
      return false;
    }
    setBusy(true);
    const { error } = await supabase
      .from("businesses")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", local.id);
    setBusy(false);
    if (error) {
      toast(error.message, "danger");
      return false;
    }
    void logAuditEvent({
      action: auditAction,
      subjectType: "business",
      subjectId: local.id,
      oldValue: { status: local.status, verified: local.verified, published: local.published },
      newValue: fields,
    });
    setLocal((prev) => ({
      ...prev,
      ...(typeof fields.status === "string" ? { status: fields.status as BizStatus } : {}),
      ...(typeof fields.verified === "boolean" ? { verified: fields.verified } : {}),
      ...(typeof fields.published === "boolean" ? { published: fields.published } : {}),
    }));
    toast(okMsg, tone);
    onChanged();
    return true;
  }

  async function setStatus(next: BizStatus) {
    const labels: Record<BizStatus, string> = {
      active: "Activate this business? It becomes visible again when published.",
      draft: "Move back to draft? Public page stays hidden until published.",
      suspended: "Suspend this business? It will be hidden from the public directory.",
      deleted: "Soft-delete this business? Owners can no longer use it as active.",
    };
    const ok = await confirmDialog({
      title: `${next === "suspended" ? "Suspend" : next === "deleted" ? "Delete" : next === "active" ? "Activate" : "Set draft"} ${local.name}?`,
      description: labels[next],
      detail: local.name,
      tone: next === "suspended" || next === "deleted" ? "danger" : "primary",
      confirmLabel: next === "suspended" ? "Suspend" : next === "deleted" ? "Delete" : "Confirm",
    });
    if (!ok) return;
    const extra: Record<string, unknown> = { status: next };
    if (next === "suspended" || next === "deleted") {
      extra.published = false;
    }
    if (next === "active") {
      extra.published = true;
    }
    await patchBusiness(
      extra,
      next === "suspended" ? "Business Suspended" : next === "deleted" ? "Business Deleted" : "Business Status Updated",
      `${local.name} → ${next}`,
      next === "suspended" || next === "deleted" ? "danger" : "success",
    );
  }

  async function setVerified(on: boolean) {
    await patchBusiness(
      { verified: on, ...(on ? { status: "active", published: true } : {}) },
      on ? "Business Verified" : "Business Unverified",
      on ? `${local.name} verified & approved` : `${local.name} verification removed`,
    );
  }

  async function setPublished(on: boolean) {
    await patchBusiness(
      { published: on, ...(on && local.status === "draft" ? { status: "active" } : {}) },
      on ? "Business Published" : "Business Unpublished",
      on ? `${local.name} published` : `${local.name} unpublished`,
    );
  }

  /** Soft-delete business profile only (user account stays). */
  async function softDeleteBiz() {
    const ok = await confirmDialog({
      title: `Delete business “${local.name}”?`,
      description:
        "Deletes this business profile only. The owner’s user account is not affected. The listing is hidden from the directory.",
      detail: local.name,
      tone: "danger",
      confirmLabel: "Delete business",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteBusiness(local.id, { hard: false });
    setBusy(false);
    if (!res.ok) {
      toast(res.error || "Delete failed", "danger");
      return;
    }
    void logAuditEvent({
      action: "Business Soft-Deleted",
      subjectType: "business",
      subjectId: local.id,
      newValue: { status: "deleted" },
    });
    toast(`${local.name} deleted (business only)`, "danger");
    onChanged();
    onBack();
  }

  /** Permanent row delete — business only, never the user. */
  async function hardDeleteBiz() {
    const ok = await confirmDialog({
      title: `Permanently delete “${local.name}”?`,
      description:
        "Removes the business record (catalogue and members cascade). The owner user profile is kept. This cannot be undone.",
      detail: local.name,
      tone: "danger",
      confirmLabel: "Delete forever",
    });
    if (!ok) return;
    setBusy(true);
    const res = await deleteBusiness(local.id, { hard: true });
    setBusy(false);
    if (!res.ok) {
      toast(res.error || "Permanent delete failed", "danger");
      return;
    }
    void logAuditEvent({
      action: "Business Hard-Deleted",
      subjectType: "business",
      subjectId: local.id,
      oldValue: { name: local.name, ownerId: local.ownerId },
    });
    toast(`${local.name} permanently deleted`, "danger");
    onChanged();
    onBack();
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All businesses
      </button>

      <div className="card p-4">
        <div className="flex flex-wrap items-start gap-3">
          <Avatar name={local.name} src={local.logoUrl} size={56} shape="squircle" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-base font-extrabold">
              {local.name}
              <Pill tone={STATUS_TONE[local.status]}>{local.status}</Pill>
              {local.verified && (
                <Pill tone="success">
                  <BadgeCheck className="size-3" /> verified
                </Pill>
              )}
              {!local.published && <Pill tone="warning">unpublished</Pill>}
            </p>
            <p className="text-[12px] text-ink-3">
              {local.category}
              {local.city ? ` · ${local.city}` : ""}
              {local.businessType ? ` · ${local.businessType}` : ""}
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink-3">/{local.slug}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Pill tone="brand">Trust {local.trustScore}</Pill>
              {(local.gst || local.gstin) && <Pill tone="info">GST</Pill>}
              {local.msme && <Pill tone="info">MSME</Pill>}
              {local.exporter && <Pill tone="info">Exporter</Pill>}
            </div>
          </div>
          <Link
            href={`/business/${encodeURIComponent(local.slug)}`}
            target="_blank"
            className={btn("soft", "sm")}
          >
            <ExternalLink className="size-3.5" /> Public page
          </Link>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
          {!local.verified && local.status !== "deleted" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void setVerified(true)}
              className={btn("primary", "sm")}
            >
              <BadgeCheck className="size-3.5" /> Approve & verify
            </button>
          )}
          {local.verified && (
            <button type="button" disabled={busy} onClick={() => void setVerified(false)} className={btn("soft", "sm")}>
              Remove verification
            </button>
          )}
          {local.status === "draft" && (
            <button type="button" disabled={busy} onClick={() => void setStatus("active")} className={btn("primary", "sm")}>
              <CheckCircle2 className="size-3.5" /> Activate
            </button>
          )}
          {!local.published && local.status === "active" && (
            <button type="button" disabled={busy} onClick={() => void setPublished(true)} className={btn("soft", "sm")}>
              Publish
            </button>
          )}
          {local.published && local.status === "active" && (
            <button type="button" disabled={busy} onClick={() => void setPublished(false)} className={btn("soft", "sm")}>
              Unpublish
            </button>
          )}
          {local.status !== "suspended" && local.status !== "deleted" && (
            <button type="button" disabled={busy} onClick={() => void setStatus("suspended")} className={btn("soft", "sm")}>
              <Ban className="size-3.5 text-danger" /> Suspend
            </button>
          )}
          {local.status === "suspended" && (
            <button type="button" disabled={busy} onClick={() => void setStatus("active")} className={btn("primary", "sm")}>
              Reactivate
            </button>
          )}
          {local.status !== "deleted" && (
            <button type="button" disabled={busy} onClick={() => void softDeleteBiz()} className={btn("soft", "sm")}>
              <Trash2 className="size-3.5 text-danger" /> Delete business
            </button>
          )}
          {local.status === "deleted" && (
            <>
              <button type="button" disabled={busy} onClick={() => void setStatus("active")} className={btn("soft", "sm")}>
                Restore
              </button>
              <button type="button" disabled={busy} onClick={() => void hardDeleteBiz()} className={btn("soft", "sm")}>
                <Trash2 className="size-3.5 text-danger" /> Delete forever
              </button>
            </>
          )}
          {local.status !== "deleted" && (
            <button type="button" disabled={busy} onClick={() => void hardDeleteBiz()} className={btn("soft", "sm")}>
              Delete forever
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Catalogue" value={String(local.catalogueCount ?? 0)} icon={FileText} tone="warning" />
        <Kpi label="Team" value={String(local.memberCount ?? members.length)} icon={Users} tone="brand" />
        <Kpi label="Followers" value={String(local.followerCount)} icon={Building2} tone="success" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Business profile" sub="Live row from businesses">
          <Row k="Name" v={local.name} />
          <Row k="Type" v={local.businessType || "—"} />
          <Row k="Industry" v={local.industry || local.category || "—"} />
          <Row k="City" v={local.city || "—"} />
          <Row k="Address" v={local.address || "—"} />
          <Row k="Phone" v={local.phone || "—"} />
          <Row k="Email" v={local.email || "—"} />
          <Row k="Website" v={local.website || "—"} />
          <Row k="Years" v={local.years || "—"} />
          <Row k="Blurb" v={local.blurb || "—"} />
        </Panel>

        <Panel title="Owner & verification" sub="Who owns this listing">
          <Row
            k="Owner"
            v={
              local.ownerName ? (
                <span>
                  {local.ownerName}
                  {local.ownerEmail ? (
                    <span className="block text-[11px] font-normal text-ink-3">{local.ownerEmail}</span>
                  ) : null}
                </span>
              ) : (
                "—"
              )
            }
          />
          <Row k="Owner ID" v={local.ownerId ? <span className="font-mono text-[11px]">{local.ownerId.slice(0, 8)}…</span> : "—"} />
          <Row k="GST registered" v={local.gst ? "Yes" : "No"} />
          <Row k="GSTIN" v={local.gstin || "—"} />
          <Row k="MSME" v={local.msme ? "Yes" : "No"} />
          <Row k="Exporter" v={local.exporter ? "Yes" : "No"} />
          <Row k="Verified" v={local.verified ? "Yes" : "No"} />
          <Row k="Published" v={local.published ? "Yes" : "No"} />
          <Row k="Created" v={fmtDate(local.createdAt)} />
          <Row k="Updated" v={fmtDate(local.updatedAt)} />
        </Panel>
      </div>

      <Panel title="Team & roles" sub="business_members + owner">
        {loadingMembers ? (
          <div className="flex items-center gap-2 py-6 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading members…
          </div>
        ) : members.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-ink-3">No members linked.</p>
        ) : (
          <Table head={["Member", "Role", "Status", "City"]}>
            {members.map((m) => (
              <tr key={m.userId}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Avatar name={m.name} src={m.avatarUrl} size={28} />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold">{m.name}</p>
                      {m.email ? <p className="truncate text-[10px] text-ink-3">{m.email}</p> : null}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-[12px] capitalize">{m.role.replace(/_/g, " ")}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={m.status === "active" ? "success" : "muted"}>{m.status}</Pill>
                </td>
                <td className="px-4 py-2.5 text-[12px] text-ink-3">{m.city || "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      {local.status === "suspended" && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/5 p-3 text-[13px]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
          <p className="text-ink-2">
            This business is <strong>suspended</strong>. It is hidden from the public directory and cannot trade as an active listing until reactivated.
          </p>
        </div>
      )}
    </div>
  );
}
