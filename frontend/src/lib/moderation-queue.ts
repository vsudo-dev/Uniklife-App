"use client";

/**
 * Proactive content-moderation queue.
 *
 * Unlike reports (reactive — only flagged content), this streams EVERY post
 * and requirement so staff can review anything. Staff RLS (migration 0058)
 * lets this see hidden + removed rows that normal users can't.
 *
 * Products are gone from the queue: migration 0151 dropped the products table
 * with the rest of the marketplace, so every load was asking the database for
 * something that no longer exists — and each row it listed pointed at a
 * standalone product page that had been deleted with it.
 *
 * Requirements are still here, but they are posts now. 0151 dropped `rfqs` too,
 * while `post_kind` deliberately kept its 'requirement' member — a requirement
 * is an ordinary feed post with that kind. So both queue kinds read and write
 * `posts`, and the split exists only so staff can filter the two apart.
 *
 * "Hide"  → admin_status = 'hidden' (reversible; RLS drops it from the feed).
 * "Remove"→ deleted_at set (reversible; the app already filters soft-deletes).
 */

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";

export type ModKind = "post" | "requirement";
export type ModStatus = "active" | "hidden" | "removed";
export type ModAction = "hide" | "unhide" | "remove" | "restore";
export type ModMediaKind = "image" | "video" | "doc";
export type ModMedia = { url: string; kind: ModMediaKind; label?: string };

export type ModItem = {
  id: string;
  kind: ModKind;
  title: string;
  preview: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  status: ModStatus;
  adminNote: string;
  reported: boolean;
  reportReason?: string;
  href?: string;
  meta: string;
  media: ModMedia[];
};

const TABLE: Record<ModKind, string> = { post: "posts", requirement: "posts" };

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function statusOf(r: Record<string, unknown>): ModStatus {
  if (r.deleted_at) return "removed";
  if (s(r.admin_status, "active") === "hidden") return "hidden";
  return "active";
}

function clip(v: string, len = 160): string {
  const t = v.replace(/\s+/g, " ").trim();
  return t.length > len ? `${t.slice(0, len)}…` : t;
}

/** All content across posts / requirements, newest first. */
export async function fetchModerationItems(
  limit = 80,
): Promise<{ items: ModItem[]; error?: string }> {
  const sb = supabase;
  if (!sb) return { items: [], error: "Service unavailable" };

  const [postsRes, reportsRes] = await Promise.all([
    sb
      .from("posts")
      .select("id, text, kind, author_id, like_count, comment_count, admin_status, admin_note, deleted_at, created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
    sb.from("reports").select("subject_id, reason, status").eq("status", "open"),
  ]);

  if (postsRes.error && !postsRes.data) {
    return { items: [], error: postsRes.error.message };
  }

  const posts = (postsRes.data ?? []) as Record<string, unknown>[];

  // Reported set (any open report against this subject id).
  const reportBy = new Map<string, string>();
  for (const r of (reportsRes.data ?? []) as Record<string, unknown>[]) {
    const id = s(r.subject_id);
    if (id && !reportBy.has(id)) reportBy.set(id, s(r.reason));
  }

  // Batch author names.
  const profileIds = new Set<string>();
  posts.forEach((p) => profileIds.add(s(p.author_id)));

  const profRes = profileIds.size
    ? await sb.from("profiles").select("id, name").in("id", [...profileIds].filter(Boolean))
    : { data: [] as Record<string, unknown>[] };
  const nameById = new Map<string, string>();
  for (const p of (profRes.data ?? []) as Record<string, unknown>[]) nameById.set(s(p.id), s(p.name, "Member"));

  // Batch media (full public URLs).
  const postIds = posts.map((p) => s(p.id)).filter(Boolean);
  const postMediaRes = postIds.length
    ? await sb.from("post_media").select("post_id, url, kind, label, position").in("post_id", postIds).order("position")
    : { data: [] as Record<string, unknown>[] };
  const mediaByPost = new Map<string, ModMedia[]>();
  for (const m of (postMediaRes.data ?? []) as Record<string, unknown>[]) {
    const key = s(m.post_id);
    if (!s(m.url)) continue;
    (mediaByPost.get(key) ?? mediaByPost.set(key, []).get(key)!).push({
      url: s(m.url),
      kind: (s(m.kind, "image") as ModMediaKind) || "image",
      label: s(m.label) || undefined,
    });
  }

  const items: ModItem[] = [];

  for (const p of posts) {
    const id = s(p.id);
    const isReq = s(p.kind) === "requirement";
    items.push({
      id,
      kind: isReq ? "requirement" : "post",
      title: isReq ? "Requirement post" : "Post",
      preview: clip(s(p.text)) || "(no text)",
      authorId: s(p.author_id),
      authorName: nameById.get(s(p.author_id)) || "Member",
      createdAt: s(p.created_at),
      status: statusOf(p),
      adminNote: s(p.admin_note),
      reported: reportBy.has(id),
      reportReason: reportBy.get(id),
      href: `/post/${id}`,
      meta: `${n(p.like_count)} likes · ${n(p.comment_count)} comments`,
      media: mediaByPost.get(id) ?? [],
    });
  }

  items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  return { items };
}

/** Hide / unhide (admin_status) or remove / restore (deleted_at) a content row. */
export async function moderateContent(input: {
  kind: ModKind;
  id: string;
  action: ModAction;
  note?: string;
}): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Service unavailable" };
  const { data: auth } = await sb.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in as staff" };

  const table = TABLE[input.kind];
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { moderated_at: nowIso, moderated_by: uid };
  if (input.note !== undefined) patch.admin_note = input.note.trim() || null;

  switch (input.action) {
    case "hide":
      patch.admin_status = "hidden";
      break;
    case "unhide":
      patch.admin_status = "active";
      break;
    case "remove":
      patch.deleted_at = nowIso;
      break;
    case "restore":
      patch.deleted_at = null;
      break;
  }

  const { error } = await sb.from(table).update(patch).eq("id", input.id);
  if (error) return { error: error.message };

  void logAuditEvent({
    action: `moderation.${input.action}`,
    subjectType: input.kind,
    subjectId: input.id,
    reason: input.note?.trim() || undefined,
    meta: { table },
  });
  return {};
}

/* --------------------------------- analytics ------------------------------ */

export type ModTypeStat = {
  kind: string;
  total: number;
  active: number;
  hidden: number;
  removed: number;
};

export type ModAuthorStat = {
  id: string;
  name: string;
  total: number;
  hidden: number;
  removed: number;
};

export type ModAnalytics = {
  byType: ModTypeStat[];
  totals: { total: number; active: number; hidden: number; removed: number; reported: number };
  media: { postsWithMedia: number; images: number; videos: number };
  topAuthors: ModAuthorStat[];
  actionTotals: { hide: number; unhide: number; remove: number; restore: number };
  actionsDaily: number[];
};

/** Enterprise moderation analytics, aggregated in the DB (staff only). */
export async function fetchModerationAnalytics(): Promise<{
  data?: ModAnalytics;
  error?: string;
}> {
  const sb = supabase;
  if (!sb) return { error: "Service unavailable" };
  const { data, error } = await sb.rpc("moderation_analytics");
  if (error) return { error: error.message };
  return { data: data as ModAnalytics };
}
