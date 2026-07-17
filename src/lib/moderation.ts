"use client";

import { supabase } from "@/lib/supabase/client";

export type ReportSubjectType =
  | "post"
  | "profile"
  | "business"
  | "product"
  | "comment"
  | "community";

export type ReportStatus = "open" | "reviewing" | "actioned" | "dismissed";

export type SubmitReportInput = {
  subjectType: ReportSubjectType;
  subjectId: string;
  reason: string;
  detail?: string;
  subjectLabel?: string;
  metadata?: Record<string, unknown>;
};

export type ModerationReport = {
  id: string;
  subjectType: string;
  subjectId: string;
  subjectLabel: string;
  reason: string;
  detail: string;
  status: ReportStatus;
  createdAt: string;
  reporterId: string;
  reporterName: string;
  reporterEmail?: string;
  metadata: Record<string, unknown>;
};

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}

/** Submit a report (reporter must be signed in). */
export async function submitReport(
  input: SubmitReportInput,
): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Supabase is not configured" };

  const { data: auth } = await sb.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to report content" };

  const reason = input.reason.trim();
  if (!reason) return { error: "Choose a reason" };
  if (!input.subjectId) return { error: "Missing content id" };

  const { error } = await sb.from("reports").insert({
    reporter_id: uid,
    subject_type: input.subjectType,
    subject_id: String(input.subjectId),
    reason,
    detail: input.detail?.trim() || null,
    subject_label: input.subjectLabel?.trim() || null,
    metadata: input.metadata ?? {},
    status: "open",
  });

  if (error) return { error: error.message };
  return {};
}

/** Soft-remove is not available — hard delete post (author or admin) + purge cloud media. */
export async function deletePostRemote(postId: string): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Supabase is not configured" };
  if (!/^[0-9a-f-]{36}$/i.test(postId)) {
    // Local-only optimistic id — nothing remote to delete.
    return {};
  }

  // Collect media URLs before cascade deletes post_media rows
  let mediaUrls: string[] = [];
  try {
    const { data: media } = await sb.from("post_media").select("url").eq("post_id", postId);
    mediaUrls = (media ?? [])
      .map((r) => (typeof r.url === "string" ? r.url : ""))
      .filter(Boolean);
  } catch {
    /* table missing / offline */
  }

  const { error } = await sb.from("posts").delete().eq("id", postId);
  if (error) return { error: error.message };

  // Cost saving: drop images/videos/docs from Supabase / R2 / Bunny
  if (mediaUrls.length) {
    try {
      const { purgeMediaUrls } = await import("./storage-cleanup");
      await purgeMediaUrls(mediaUrls);
    } catch {
      /* best-effort — post row already gone */
    }
  }
  return {};
}

export async function fetchModerationReports(limit = 100): Promise<{
  rows: ModerationReport[];
  error?: string;
}> {
  const sb = supabase;
  if (!sb) return { rows: [], error: "Supabase is not configured" };

  const { data, error } = await sb
    .from("reports")
    .select(
      "id, reporter_id, subject_type, subject_id, subject_label, reason, detail, status, metadata, created_at, reporter:profiles!reports_reporter_id_fkey(name, email)",
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Fallback without join if FK name differs
    const fallback = await sb
      .from("reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (fallback.error || !fallback.data) {
      return { rows: [], error: error.message };
    }
    const reporterIds = [
      ...new Set(fallback.data.map((r) => s((r as { reporter_id: string }).reporter_id)).filter(Boolean)),
    ];
    const { data: profiles } = reporterIds.length
      ? await sb.from("profiles").select("id, name, email").in("id", reporterIds)
      : { data: [] as { id: string; name?: string; email?: string }[] };
    const byId = new Map(
      (profiles ?? []).map((p) => [s((p as { id: string }).id), p as { name?: string; email?: string }]),
    );
    return {
      rows: fallback.data.map((r) => mapReport(r as Record<string, unknown>, byId.get(s((r as { reporter_id: string }).reporter_id)))),
    };
  }

  return {
    rows: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      const rep = (row.reporter ?? null) as { name?: string; email?: string } | null;
      return mapReport(row, rep);
    }),
  };
}

function mapReport(
  r: Record<string, unknown>,
  reporter?: { name?: string; email?: string } | null,
): ModerationReport {
  const statusRaw = s(r.status, "open");
  const status: ReportStatus =
    statusRaw === "reviewing" || statusRaw === "actioned" || statusRaw === "dismissed"
      ? statusRaw
      : "open";
  const meta =
    r.metadata && typeof r.metadata === "object" && !Array.isArray(r.metadata)
      ? (r.metadata as Record<string, unknown>)
      : {};
  return {
    id: s(r.id),
    subjectType: s(r.subject_type, "post"),
    subjectId: s(r.subject_id),
    subjectLabel: s(r.subject_label) || s(meta.preview as string) || `${s(r.subject_type, "item")} · ${s(r.subject_id).slice(0, 8)}`,
    reason: s(r.reason),
    detail: s(r.detail),
    status,
    createdAt: s(r.created_at),
    reporterId: s(r.reporter_id),
    reporterName: s(reporter?.name, "Member"),
    reporterEmail: reporter?.email ? s(reporter.email) : undefined,
    metadata: meta,
  };
}

export async function updateReportStatus(
  id: string,
  status: ReportStatus,
): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Supabase is not configured" };
  const { error } = await sb.from("reports").update({ status }).eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export function relTimeShort(iso: string): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  return `${days}d`;
}
