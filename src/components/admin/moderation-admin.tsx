"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  Eye,
  ExternalLink,
  Film,
  Flag,
  ImageIcon,
  Layers,
  Loader2,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  FileText,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import {
  deletePostRemote,
  fetchModerationReports,
  relTimeShort,
  updateReportStatus,
  type ModerationReport,
  type ReportStatus,
} from "@/lib/moderation";
import {
  fetchModerationAnalytics,
  fetchModerationItems,
  moderateContent,
  type ModAction,
  type ModAnalytics,
  type ModItem,
  type ModKind,
  type ModStatus,
} from "@/lib/moderation-queue";
import { ModerationReview } from "./moderation-review";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Donut, Kpi, MiniBars, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

/* ========================================================================== */
/*  Shell — Content queue (live, proactive) + Reports queue (reactive)        */
/* ========================================================================== */

export function ModerationAdmin() {
  const [tab, setTab] = useState<"content" | "analytics" | "reports">("content");
  return (
    <div className="space-y-4">
      <SectionHead
        title="Moderation"
        sub="Every post, requirement and product streams here live — review, hide or remove anything"
      />
      <div className="flex gap-1.5">
        {(
          [
            { id: "content" as const, label: "All content" },
            { id: "analytics" as const, label: "Analytics" },
            { id: "reports" as const, label: "Reports" },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "pill font-semibold",
              tab === t.id ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "content" ? <ContentQueue /> : tab === "analytics" ? <AnalyticsPanel /> : <ReportsQueue />}
    </div>
  );
}

/* ========================================================================== */
/*  Content queue                                                             */
/* ========================================================================== */

const KIND_META: Record<ModKind, { label: string; icon: typeof FileText; tone: Tone }> = {
  post: { label: "Post", icon: FileText, tone: "info" },
  requirement: { label: "Requirement", icon: ShoppingBag, tone: "warning" },
  product: { label: "Product", icon: Package, tone: "success" },
};

const STATUS_TONE: Record<ModStatus, Tone> = {
  active: "success",
  hidden: "warning",
  removed: "danger",
};

/** Row of media thumbnails; click any to open the review lightbox on this item. */
function MediaStrip({ item, onOpen }: { item: ModItem; onOpen: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {item.media.slice(0, 5).map((m, i) => (
        <button
          key={i}
          type="button"
          onClick={onOpen}
          className="relative size-14 overflow-hidden rounded-lg border border-line bg-card-2"
          title={m.label || m.kind}
        >
          {m.kind === "video" ? (
            <>
              <video src={m.url} className="size-full object-cover" muted preload="metadata" />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                <Play className="size-4" />
              </span>
            </>
          ) : m.kind === "doc" ? (
            <span className="flex size-full items-center justify-center text-ink-3">
              <FileText className="size-5" />
            </span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.url} alt="" className="size-full object-cover" loading="lazy" />
          )}
        </button>
      ))}
      {item.media.length > 5 && (
        <span className="flex size-14 items-center justify-center rounded-lg bg-card-2 text-[11px] font-bold text-ink-3">
          +{item.media.length - 5}
        </span>
      )}
    </div>
  );
}

type MediaFilter = "any" | "media" | "images" | "videos";

function ContentQueue() {
  const [items, setItems] = useState<ModItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<"all" | ModKind>("all");
  const [view, setView] = useState<"all" | ModStatus | "reported">("all");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("any");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewAt, setReviewAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const { items: next, error } = await fetchModerationItems(120);
    if (error) toast(error, "danger");
    else setItems(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Live — refetch (debounced) on any change to the three content tables.
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const bump = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 400);
    };
    const ch = client
      .channel("admin-content-moderation")
      .on("postgres_changes", { event: "*", schema: "public", table: "posts" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, bump)
      .on("postgres_changes", { event: "*", schema: "public", table: "rfqs" }, bump)
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      void client.removeChannel(ch);
    };
  }, [load]);

  const counts = useMemo(
    () => ({
      total: items.length,
      hidden: items.filter((i) => i.status === "hidden").length,
      removed: items.filter((i) => i.status === "removed").length,
      reported: items.filter((i) => i.reported).length,
    }),
    [items],
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => {
      if (kind !== "all" && i.kind !== kind) return false;
      if (view === "reported" && !i.reported) return false;
      if (view !== "all" && view !== "reported" && i.status !== view) return false;
      if (mediaFilter === "media" && i.media.length === 0) return false;
      if (mediaFilter === "images" && !i.media.some((m) => m.kind === "image")) return false;
      if (mediaFilter === "videos" && !i.media.some((m) => m.kind === "video")) return false;
      if (needle && !`${i.title} ${i.preview} ${i.authorName}`.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [items, kind, view, mediaFilter, q]);

  const applyStatus = useCallback((item: ModItem, action: ModAction) => {
    const nextStatus: ModStatus =
      action === "hide" ? "hidden" : action === "remove" ? "removed" : "active";
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
  }, []);

  async function act(item: ModItem, action: ModAction) {
    if (action === "remove") {
      const ok = await confirmDialog({
        title: `Remove this ${KIND_META[item.kind].label.toLowerCase()}?`,
        description:
          "It disappears from the app immediately. This is reversible — you can restore it from the Removed filter.",
        confirmLabel: "Remove",
        tone: "danger",
      });
      if (!ok) return;
    }
    setBusyId(item.id);
    const { error } = await moderateContent({ kind: item.kind, id: item.id, action });
    setBusyId(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    applyStatus(item, action);
    toast(
      action === "hide"
        ? "Hidden from the app"
        : action === "remove"
          ? "Removed"
          : "Restored — live again",
      action === "unhide" || action === "restore" ? "success" : "danger",
    );
  }

  // Review flow — no confirm dialog (the swipe buttons are the confirmation).
  const reviewAction = useCallback(
    async (item: ModItem, action: ModAction) => {
      const { error } = await moderateContent({ kind: item.kind, id: item.id, action });
      if (error) {
        toast(error, "danger");
        return;
      }
      applyStatus(item, action);
    },
    [applyStatus],
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Items" value={loading ? "…" : String(counts.total)} icon={FileText} tone="info" />
        <Kpi label="Hidden" value={loading ? "…" : String(counts.hidden)} icon={EyeOff} tone="warning" />
        <Kpi label="Removed" value={loading ? "…" : String(counts.removed)} icon={Trash2} tone="danger" />
        <Kpi label="Reported" value={loading ? "…" : String(counts.reported)} icon={Flag} tone="danger" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all" as const, label: "All types" },
              { id: "post" as const, label: "Posts" },
              { id: "requirement" as const, label: "Requirements" },
              { id: "product" as const, label: "Products" },
            ]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKind(f.id)}
              className={cn(
                "pill font-semibold",
                kind === f.id ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="h-4 w-px bg-line" aria-hidden />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all" as const, label: "All" },
              { id: "active" as const, label: "Live" },
              { id: "hidden" as const, label: "Hidden" },
              { id: "removed" as const, label: "Removed" },
              { id: "reported" as const, label: "Reported" },
            ]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setView(f.id)}
              className={cn(
                "pill font-semibold",
                view === f.id ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="h-4 w-px bg-line" aria-hidden />
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "any" as const, label: "Any", icon: Layers },
              { id: "media" as const, label: "Has media", icon: ImageIcon },
              { id: "images" as const, label: "Images", icon: ImageIcon },
              { id: "videos" as const, label: "Videos", icon: Film },
            ]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMediaFilter(f.id)}
              className={cn(
                "pill inline-flex items-center gap-1 font-semibold",
                mediaFilter === f.id ? "bg-ai text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              <f.icon className="size-3" /> {f.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search content or author…"
            className="input h-8 w-44 text-[13px]"
          />
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={() => setReviewAt(0)}
            disabled={shown.length === 0}
          >
            <Sparkles className="size-3.5" /> Review ({shown.length})
          </button>
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
      </div>

      {reviewAt !== null && shown.length > 0 && (
        <ModerationReview
          items={shown}
          startIndex={reviewAt}
          onClose={() => setReviewAt(null)}
          onAction={reviewAction}
        />
      )}

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading content…
        </div>
      ) : shown.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {items.length === 0
            ? "No content yet. Posts, requirements and products appear here the moment they’re created."
            : "Nothing matches this filter."}
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((item) => {
            const km = KIND_META[item.kind];
            const KIcon = km.icon;
            const busy = busyId === item.id;
            return (
              <div key={`${item.kind}-${item.id}`} className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl",
                    item.status === "removed"
                      ? "bg-danger/10 text-danger"
                      : item.status === "hidden"
                        ? "bg-warning/10 text-warning"
                        : "bg-card-2 text-ink-2",
                  )}
                >
                  <KIcon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-bold">{item.title}</p>
                    <Pill tone={km.tone}>{km.label}</Pill>
                    <Pill tone={STATUS_TONE[item.status]}>{item.status}</Pill>
                    {item.reported ? (
                      <Pill tone="danger">
                        <Flag className="size-3" /> reported
                      </Pill>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{item.preview}</p>
                  {item.reportReason ? (
                    <p className="mt-1 text-[11px] font-semibold text-danger">Report: {item.reportReason}</p>
                  ) : null}
                  {item.adminNote ? (
                    <p className="mt-1 text-[11px] text-ink-3">Note: {item.adminNote}</p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={item.authorName} size={18} />
                      {item.authorName}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{relTimeShort(item.createdAt)} ago</span>
                    <span aria-hidden>·</span>
                    <span>{item.meta}</span>
                  </div>
                  {item.media.length > 0 && (
                    <MediaStrip item={item} onOpen={() => setReviewAt(shown.indexOf(item))} />
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 sm:flex-col sm:items-stretch">
                  {item.href ? (
                    <a href={item.href} target="_blank" rel="noreferrer" className={btn("soft", "sm")}>
                      <ExternalLink className="size-3.5" /> View
                    </a>
                  ) : null}
                  {item.status === "removed" ? (
                    <button type="button" disabled={busy} onClick={() => void act(item, "restore")} className={btn("soft", "sm")}>
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                      Restore
                    </button>
                  ) : (
                    <>
                      {item.status === "hidden" ? (
                        <button type="button" disabled={busy} onClick={() => void act(item, "unhide")} className={btn("soft", "sm")}>
                          <Eye className="size-3.5" /> Unhide
                        </button>
                      ) : (
                        <button type="button" disabled={busy} onClick={() => void act(item, "hide")} className={btn("soft", "sm")}>
                          <EyeOff className="size-3.5" /> Hide
                        </button>
                      )}
                      <button type="button" disabled={busy} onClick={() => void act(item, "remove")} className={btn("primary", "sm")}>
                        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ========================================================================== */
/*  Analytics — aggregated in the DB (moderation_analytics RPC)               */
/* ========================================================================== */

const KIND_LABEL: Record<string, string> = {
  post: "Posts",
  requirement: "Requirements",
  product: "Products",
};

function AnalyticsPanel() {
  const [data, setData] = useState<ModAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data: d, error } = await fetchModerationAnalytics();
    if (error) setErr(error);
    else {
      setErr(null);
      setData(d ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Crunching moderation analytics…
      </div>
    );
  }
  if (err || !data) {
    return (
      <div className="card p-10 text-center text-[13px] text-ink-3">
        {err || "No analytics available."}
      </div>
    );
  }

  const { totals, byType, media, actionTotals, actionsDaily, topAuthors } = data;
  const activePct = totals.total ? Math.round((totals.active / totals.total) * 100) : 100;
  const totalMedia = media.images + media.videos;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" className={btn("ghost", "sm")} onClick={() => void load()}>
          <RefreshCw className="size-3.5" /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total content" value={String(totals.total)} icon={Layers} tone="info" />
        <Kpi label="Hidden" value={String(totals.hidden)} icon={EyeOff} tone="warning" />
        <Kpi label="Removed" value={String(totals.removed)} icon={Trash2} tone="danger" />
        <Kpi label="Reported (open)" value={String(totals.reported)} icon={Flag} tone="danger" />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Content by type" sub="Live vs moderated, per content type" className="lg:col-span-2">
          <Table head={["Type", "Total", "Live", "Hidden", "Removed"]}>
            {byType.map((t) => (
              <tr key={t.kind}>
                <td className="px-4 py-2.5 font-semibold">{KIND_LABEL[t.kind] ?? t.kind}</td>
                <td className="px-4 py-2.5 tabular-nums">{t.total}</td>
                <td className="px-4 py-2.5 tabular-nums text-success">{t.active}</td>
                <td className="px-4 py-2.5 tabular-nums text-warning">{t.hidden}</td>
                <td className="px-4 py-2.5 tabular-nums text-danger">{t.removed}</td>
              </tr>
            ))}
            {byType.length === 0 && (
              <tr>
                <td className="px-4 py-6 text-center text-ink-3" colSpan={5}>
                  No content yet.
                </td>
              </tr>
            )}
          </Table>
        </Panel>

        <Panel title="Content health" sub="Share of content live (not hidden or removed)">
          <div className="flex items-center gap-4">
            <Donut value={activePct} tone={activePct > 90 ? "success" : activePct > 70 ? "warning" : "danger"} label="live" />
            <div className="space-y-1 text-[12px]">
              <p className="flex items-center gap-1.5 text-ink-2">
                <span className="size-2 rounded-full bg-success" /> {totals.active} live
              </p>
              <p className="flex items-center gap-1.5 text-ink-2">
                <span className="size-2 rounded-full bg-warning" /> {totals.hidden} hidden
              </p>
              <p className="flex items-center gap-1.5 text-ink-2">
                <span className="size-2 rounded-full bg-danger" /> {totals.removed} removed
              </p>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel
          title="Moderation activity"
          sub="Actions taken over the last 14 days"
          className="lg:col-span-2"
          action={
            <div className="flex flex-wrap gap-1.5">
              <Pill tone="warning">{actionTotals.hide} hidden</Pill>
              <Pill tone="danger">{actionTotals.remove} removed</Pill>
              <Pill tone="success">{actionTotals.unhide + actionTotals.restore} restored</Pill>
            </div>
          }
        >
          {actionsDaily.some((d) => d > 0) ? (
            <MiniBars data={actionsDaily} tone="brand" className="h-24" />
          ) : (
            <div className="flex h-24 items-center justify-center text-[12px] text-ink-3">
              No moderation actions in the last 14 days.
            </div>
          )}
          <div className="mt-1 flex justify-between text-[10px] text-ink-3">
            <span>14d ago</span>
            <span>today</span>
          </div>
        </Panel>

        <Panel title="Media coverage" sub="Images & videos across content">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-card-2 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
                <ImageIcon className="size-3.5" /> Images
              </p>
              <p className="mt-1 text-xl font-extrabold tabular-nums">{media.images}</p>
            </div>
            <div className="rounded-xl bg-card-2 p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
                <Film className="size-3.5" /> Videos
              </p>
              <p className="mt-1 text-xl font-extrabold tabular-nums">{media.videos}</p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-ink-3">
            {media.postsWithMedia} posts · {media.productsWithMedia} products carry media
            {totalMedia > 0 ? ` · ${totalMedia} assets total` : ""}
          </p>
        </Panel>
      </div>

      <Panel title="Most active authors" sub="Top content creators and how much of theirs was moderated">
        <Table head={["Author", "Content", "Hidden", "Removed"]}>
          {topAuthors.map((a) => (
            <tr key={a.id}>
              <td className="px-4 py-2.5">
                <span className="inline-flex items-center gap-2 font-semibold">
                  <Avatar name={a.name} size={22} /> {a.name}
                </span>
              </td>
              <td className="px-4 py-2.5 tabular-nums">{a.total}</td>
              <td className="px-4 py-2.5 tabular-nums text-warning">{a.hidden}</td>
              <td className="px-4 py-2.5 tabular-nums text-danger">{a.removed}</td>
            </tr>
          ))}
          {topAuthors.length === 0 && (
            <tr>
              <td className="px-4 py-6 text-center text-ink-3" colSpan={4}>
                No authors yet.
              </td>
            </tr>
          )}
        </Table>
      </Panel>
    </div>
  );
}

/* ========================================================================== */
/*  Reports queue (existing reactive queue)                                   */
/* ========================================================================== */

const REPORT_TONE: Record<ReportStatus, Tone> = {
  open: "danger",
  reviewing: "warning",
  actioned: "success",
  dismissed: "muted",
};

function ReportsQueue() {
  const [rows, setRows] = useState<ModerationReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "open" | "reviewing" | "done">("open");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { rows: next, error } = await fetchModerationReports();
    if (error) toast(error, "danger");
    setRows(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const ch = client
      .channel("admin-reports")
      .on("postgres_changes", { event: "*", schema: "public", table: "reports" }, () => {
        void load();
      })
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [load]);

  const filtered = useMemo(() => {
    if (filter === "all") return rows;
    if (filter === "open") return rows.filter((r) => r.status === "open");
    if (filter === "reviewing") return rows.filter((r) => r.status === "reviewing");
    return rows.filter((r) => r.status === "actioned" || r.status === "dismissed");
  }, [rows, filter]);

  const openCount = rows.filter((r) => r.status === "open").length;
  const reviewingCount = rows.filter((r) => r.status === "reviewing").length;
  const actionedCount = rows.filter((r) => r.status === "actioned").length;

  async function setStatus(id: string, status: ReportStatus, msg: string) {
    setBusyId(id);
    const { error } = await updateReportStatus(id, status);
    setBusyId(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    setRows((list) => list.map((r) => (r.id === id ? { ...r, status } : r)));
    toast(msg, status === "actioned" ? "danger" : "success");
  }

  async function removeContent(r: ModerationReport) {
    if (r.subjectType !== "post") {
      await setStatus(r.id, "actioned", "Marked actioned (non-post subject)");
      return;
    }
    const ok = await confirmDialog({
      title: "Remove reported post?",
      description: "The post will be deleted and this report marked as actioned. This can’t be undone.",
      confirmLabel: "Remove post",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(r.id);
    const { error: delErr } = await deletePostRemote(r.subjectId);
    if (delErr) {
      setBusyId(null);
      toast(delErr, "danger");
      return;
    }
    const { error } = await updateReportStatus(r.id, "actioned");
    setBusyId(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    setRows((list) => list.map((x) => (x.id === r.id ? { ...x, status: "actioned" } : x)));
    toast("Post removed · report actioned", "danger");
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open" value={loading ? "…" : String(openCount)} icon={ShieldAlert} tone="danger" />
        <Kpi label="Reviewing" value={loading ? "…" : String(reviewingCount)} icon={Eye} tone="warning" />
        <Kpi label="Actioned" value={loading ? "…" : String(actionedCount)} icon={CheckCircle2} tone="success" />
        <Kpi label="Total" value={loading ? "…" : String(rows.length)} icon={Flag} tone="info" />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { id: "open" as const, label: "Open" },
            { id: "reviewing" as const, label: "Reviewing" },
            { id: "done" as const, label: "Closed" },
            { id: "all" as const, label: "All" },
          ]
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={cn(
              "pill font-semibold",
              filter === f.id ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading reports…
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {rows.length === 0
            ? "No reports yet. When users report content, it appears here instantly."
            : "Nothing in this filter."}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => {
            const busy = busyId === r.id;
            const openish = r.status === "open" || r.status === "reviewing";
            return (
              <div key={r.id} className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start sm:gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
                  <Flag className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-bold">{r.subjectLabel}</p>
                    <Pill tone={REPORT_TONE[r.status]}>{r.status}</Pill>
                    <Pill tone="muted">{r.subjectType}</Pill>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold text-ink-2">{r.reason}</p>
                  {r.detail ? <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{r.detail}</p> : null}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={r.reporterName} size={18} />
                      {r.reporterName}
                      {r.reporterEmail ? ` · ${r.reporterEmail}` : ""}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{relTimeShort(r.createdAt)} ago</span>
                    <span aria-hidden>·</span>
                    <code className="font-mono text-[10px]">{r.subjectId.slice(0, 8)}…</code>
                  </div>
                </div>
                {openish && (
                  <div className="flex flex-wrap gap-1.5 sm:flex-col sm:items-stretch">
                    <button type="button" disabled={busy} onClick={() => void setStatus(r.id, "dismissed", "Report dismissed")} className={btn("soft", "sm")}>
                      <X className="size-3.5" /> Dismiss
                    </button>
                    <button type="button" disabled={busy} onClick={() => void setStatus(r.id, "reviewing", "Marked for review")} className={btn("soft", "sm")}>
                      <Eye className="size-3.5" /> Review
                    </button>
                    <button type="button" disabled={busy} onClick={() => void removeContent(r)} className={btn("primary", "sm")}>
                      {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                      Remove
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
