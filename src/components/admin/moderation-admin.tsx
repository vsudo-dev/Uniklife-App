"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  Eye,
  ExternalLink,
  Flag,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShoppingBag,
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
  fetchModerationItems,
  moderateContent,
  type ModItem,
  type ModKind,
  type ModStatus,
} from "@/lib/moderation-queue";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Pill, SectionHead, type Tone } from "./widgets";

/* ========================================================================== */
/*  Shell — Content queue (live, proactive) + Reports queue (reactive)        */
/* ========================================================================== */

export function ModerationAdmin() {
  const [tab, setTab] = useState<"content" | "reports">("content");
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
      {tab === "content" ? <ContentQueue /> : <ReportsQueue />}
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

function ContentQueue() {
  const [items, setItems] = useState<ModItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState<"all" | ModKind>("all");
  const [view, setView] = useState<"all" | ModStatus | "reported">("all");
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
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
      if (needle && !`${i.title} ${i.preview} ${i.authorName}`.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [items, kind, view, q]);

  async function act(item: ModItem, action: "hide" | "unhide" | "remove" | "restore") {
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
    const nextStatus: ModStatus =
      action === "hide" ? "hidden" : action === "remove" ? "removed" : "active";
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, status: nextStatus } : x)));
    toast(
      action === "hide"
        ? "Hidden from the app"
        : action === "remove"
          ? "Removed"
          : "Restored — live again",
      action === "unhide" || action === "restore" ? "success" : "danger",
    );
  }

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
        <div className="ml-auto flex items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search content or author…"
            className="input h-8 w-48 text-[13px]"
          />
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        </div>
      </div>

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
