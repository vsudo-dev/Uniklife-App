"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Flag,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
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
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Pill, SectionHead, type Tone } from "./widgets";

const STATUS_TONE: Record<ReportStatus, Tone> = {
  open: "danger",
  reviewing: "warning",
  actioned: "success",
  dismissed: "muted",
};

export function ModerationAdmin() {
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
      <SectionHead
        title="Moderation"
        sub="Live Trust & Safety queue — reports from the app land here in real time"
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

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
          ] as const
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
            ? "No reports yet. When users report posts, they appear here instantly."
            : "Nothing in this filter."}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => {
            const busy = busyId === r.id;
            const openish = r.status === "open" || r.status === "reviewing";
            return (
              <div
                key={r.id}
                className="card flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start sm:gap-3"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
                  <Flag className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[13px] font-bold">{r.subjectLabel}</p>
                    <Pill tone={STATUS_TONE[r.status]}>{r.status}</Pill>
                    <Pill tone="muted">{r.subjectType}</Pill>
                  </div>
                  <p className="mt-1 text-[12px] font-semibold text-ink-2">{r.reason}</p>
                  {r.detail ? (
                    <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{r.detail}</p>
                  ) : null}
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
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setStatus(r.id, "dismissed", "Report dismissed")}
                      className={btn("soft", "sm")}
                    >
                      <X className="size-3.5" /> Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setStatus(r.id, "reviewing", "Marked for review")}
                      className={btn("soft", "sm")}
                    >
                      <Eye className="size-3.5" /> Review
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeContent(r)}
                      className={btn("primary", "sm")}
                    >
                      {busy ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="size-3.5" />
                      )}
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
