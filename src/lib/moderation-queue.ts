"use client";

/**
 * Proactive content-moderation queue.
 *
 * Unlike reports (reactive — only flagged content), this streams EVERY post,
 * requirement (rfq) and product so staff can review anything. Staff RLS
 * (migration 0058) lets this see hidden + removed rows that normal users can't.
 *
 * "Hide"  → admin_status = 'hidden' (reversible; RLS drops it from the feed).
 * "Remove"→ deleted_at set (reversible; the app already filters soft-deletes).
 */

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";

export type ModKind = "post" | "requirement" | "product";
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

const TABLE: Record<ModKind, string> = { post: "posts", requirement: "rfqs", product: "products" };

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

/** All content across posts / requirements / products, newest first. */
export async function fetchModerationItems(
  limit = 80,
): Promise<{ items: ModItem[]; error?: string }> {
  const sb = supabase;
  if (!sb) return { items: [], error: "Supabase is not configured" };

  const [postsRes, rfqsRes, prodsRes, reportsRes] = await Promise.all([
    sb
      .from("posts")
      .select("id, text, kind, author_id, like_count, comment_count, admin_status, admin_note, deleted_at, created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
    sb
      .from("rfqs")
      .select("id, title, category, city, budget, buyer_id, admin_status, admin_note, deleted_at, created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
    sb
      .from("products")
      .select("id, title, slug, price, unit, currency, business_id, admin_status, admin_note, deleted_at, created_at")
      .order("created_at", { ascending: false })
      .limit(limit),
    sb.from("reports").select("subject_id, reason, status").eq("status", "open"),
  ]);

  const firstErr = postsRes.error || rfqsRes.error || prodsRes.error;
  if (firstErr && !postsRes.data && !rfqsRes.data && !prodsRes.data) {
    return { items: [], error: firstErr.message };
  }

  const posts = (postsRes.data ?? []) as Record<string, unknown>[];
  const rfqs = (rfqsRes.data ?? []) as Record<string, unknown>[];
  const prods = (prodsRes.data ?? []) as Record<string, unknown>[];

  // Reported set (any open report against this subject id).
  const reportBy = new Map<string, string>();
  for (const r of (reportsRes.data ?? []) as Record<string, unknown>[]) {
    const id = s(r.subject_id);
    if (id && !reportBy.has(id)) reportBy.set(id, s(r.reason));
  }

  // Batch author/owner names.
  const profileIds = new Set<string>();
  posts.forEach((p) => profileIds.add(s(p.author_id)));
  rfqs.forEach((r) => profileIds.add(s(r.buyer_id)));
  const bizIds = [...new Set(prods.map((p) => s(p.business_id)).filter(Boolean))];

  const [profRes, bizRes] = await Promise.all([
    profileIds.size
      ? sb.from("profiles").select("id, name").in("id", [...profileIds].filter(Boolean))
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    bizIds.length
      ? sb.from("businesses").select("id, name, owner_id").in("id", bizIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
  const nameById = new Map<string, string>();
  for (const p of (profRes.data ?? []) as Record<string, unknown>[]) nameById.set(s(p.id), s(p.name, "Member"));
  const bizById = new Map<string, { name: string; owner: string }>();
  for (const b of (bizRes.data ?? []) as Record<string, unknown>[]) {
    bizById.set(s(b.id), { name: s(b.name, "Business"), owner: s(b.owner_id) });
  }

  // Batch media (full public URLs) — first consumer of real product_media rows.
  const postIds = posts.map((p) => s(p.id)).filter(Boolean);
  const prodIds = prods.map((p) => s(p.id)).filter(Boolean);
  const [postMediaRes, prodMediaRes] = await Promise.all([
    postIds.length
      ? sb.from("post_media").select("post_id, url, kind, label, position").in("post_id", postIds).order("position")
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    prodIds.length
      ? sb.from("product_media").select("product_id, url, kind, label, position").in("product_id", prodIds).order("position")
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);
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
  const mediaByProd = new Map<string, ModMedia[]>();
  for (const m of (prodMediaRes.data ?? []) as Record<string, unknown>[]) {
    const key = s(m.product_id);
    if (!s(m.url)) continue;
    (mediaByProd.get(key) ?? mediaByProd.set(key, []).get(key)!).push({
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
      kind: "post",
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

  for (const r of rfqs) {
    const id = s(r.id);
    items.push({
      id,
      kind: "requirement",
      title: s(r.title) || "Requirement",
      preview: clip([s(r.category), s(r.city), s(r.budget)].filter(Boolean).join(" · ")) || "Requirement",
      authorId: s(r.buyer_id),
      authorName: nameById.get(s(r.buyer_id)) || "Member",
      createdAt: s(r.created_at),
      status: statusOf(r),
      adminNote: s(r.admin_note),
      reported: reportBy.has(id),
      reportReason: reportBy.get(id),
      meta: [s(r.category), s(r.budget)].filter(Boolean).join(" · ") || "Requirement",
      media: [],
    });
  }

  for (const p of prods) {
    const id = s(p.id);
    const biz = bizById.get(s(p.business_id));
    const price = n(p.price);
    items.push({
      id,
      kind: "product",
      title: s(p.title) || "Product",
      preview: clip(`${biz?.name ?? "Seller"} · ${price ? `₹${price.toLocaleString("en-IN")}` : "On quote"}${s(p.unit) ? ` / ${s(p.unit)}` : ""}`),
      authorId: biz?.owner ?? "",
      authorName: biz?.name ?? "Seller",
      createdAt: s(p.created_at),
      status: statusOf(p),
      adminNote: s(p.admin_note),
      reported: reportBy.has(id),
      reportReason: reportBy.get(id),
      href: s(p.slug) ? `/product/${s(p.slug)}` : undefined,
      meta: price ? `₹${price.toLocaleString("en-IN")}${s(p.unit) ? ` / ${s(p.unit)}` : ""}` : "On quote",
      media: mediaByProd.get(id) ?? [],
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
  if (!sb) return { error: "Supabase is not configured" };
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
  media: { postsWithMedia: number; productsWithMedia: number; images: number; videos: number };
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
  if (!sb) return { error: "Supabase is not configured" };
  const { data, error } = await sb.rpc("moderation_analytics");
  if (error) return { error: error.message };
  return { data: data as ModAnalytics };
}
