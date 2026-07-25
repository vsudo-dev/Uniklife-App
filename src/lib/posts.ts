"use client";

import type { Person, PostMediaItem } from "@/lib/mock";
import type { FeedPost } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

const GRADS = [
  "from-sky-500/30 via-indigo-500/25 to-purple-500/30",
  "from-emerald-500/25 to-teal-500/25",
  "from-amber-500/25 to-orange-600/25",
  "from-pink-500/25 to-rose-500/25",
];

const POST_KINDS = new Set(["update", "question", "requirement", "achievement", "poll"]);

/** Absolute URL for sharing (browser origin, else public site env). */
export function absoluteUrl(path: string): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${p}`;
  }
  const base =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.NEXT_PUBLIC_VERCEL_URL
      ? `https://${process.env.NEXT_PUBLIC_VERCEL_URL}`
      : "http://localhost:3000");
  return `${base.replace(/\/$/, "")}${p}`;
}

/** Canonical public share URL for a feed post (LinkedIn / FB / X style). */
export function postShareUrl(postId: string): string {
  return absoluteUrl(`/post/${encodeURIComponent(postId)}`);
}

export function postShareText(authorName: string, preview?: string): string {
  const body = (preview || "").trim();
  const clip = body.length > 160 ? `${body.slice(0, 157)}…` : body;
  return clip
    ? `${authorName} on Unikbiz:\n${clip}`
    : `Check out this post by ${authorName} on Unikbiz`;
}

function relTime(iso: string): string {
  if (!iso || typeof iso !== "string") return "now";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "now";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  const d = new Date(t);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Human label for post.time (relative tokens like "now", "5m", "2h", "3d"
 * or already-formatted strings). Always returns a non-empty visible string.
 */
export function formatPostTime(time: string | null | undefined): string {
  const raw = (time ?? "").trim();
  if (!raw || raw === "now" || raw === "just now") return "just now";
  // Already has "ago" / full phrase
  if (/\bago\b/i.test(raw) || raw.toLowerCase() === "just now") return raw;
  // Relative tokens from our mappers
  if (/^\d+[smhdw]$/i.test(raw)) return `${raw} ago`;
  // ISO / parseable date.
  //
  // Must NOT recurse here. For anything older than 30 days relTime() returns an
  // absolute label like "Jan 5", which Date.parse happily parses (as Jan 5 of
  // the current year) — so re-entering would produce "Jan 5" forever and blow
  // the stack, taking the whole feed down with it. relTime already returns a
  // display string; the only thing left is to suffix bare relative tokens.
  const t = Date.parse(raw);
  if (!Number.isNaN(t)) {
    const rel = relTime(new Date(t).toISOString());
    if (!rel || rel === "now") return "just now";
    return /^\d+[smhdw]$/i.test(rel) ? `${rel} ago` : rel;
  }
  // Fallback: show as-is (e.g. "Mar 12")
  return raw;
}

function closesLabel(closesAt: unknown): string {
  if (!closesAt) return "Open";
  const closes = new Date(s(closesAt));
  if (Number.isNaN(closes.getTime())) return "Open";
  const days = Math.max(0, Math.ceil((closes.getTime() - Date.now()) / 86400000));
  if (days === 0) return "Closing today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

function mapPostRow(r: Row, comments: FeedPost["commentList"] = [], rfq?: Row | null): FeedPost | null {
  const kind = s(r.kind);
  if (!POST_KINDS.has(kind)) return null;
  const a = (r.author ?? {}) as Row;
  const authorAvatar = s(a.avatar_url).trim();
  const authorHandle = s(a.handle).trim();
  const author: Person = {
    id: s(a.id) || s(r.author_id) || undefined,
    name: s(a.name, "Member"),
    role: s(a.role),
    company: s(a.company),
    city: s(a.city),
    verified: a.verified === true,
    trust: n(a.trust_score) || undefined,
    avatarUrl: authorAvatar || undefined,
    handle: authorHandle || undefined,
  };
  const mediaRows = Array.isArray(r.media)
    ? [...(r.media as Row[])].sort((x, y) => n(x.position) - n(y.position))
    : [];
  const mediaItems: PostMediaItem[] = mediaRows
    .filter((m) => s(m.url))
    .map((m) => {
      const kindRaw = s(m.kind, "image");
      const url = s(m.url);
      const isGif = url.toLowerCase().includes(".gif") || s(m.label).toLowerCase().includes("gif");
      return {
        id: s(m.id),
        kind: (isGif ? "gif" : kindRaw === "video" ? "video" : kindRaw === "doc" ? "doc" : "image") as PostMediaItem["kind"],
        url,
        label: s(m.label) || undefined,
      };
    });
  const id = s(r.id);
  if (!id) return null;

  let attachment: FeedPost["attachment"] = undefined;
  if (kind === "requirement" && rfq) {
    attachment = {
      type: "rfq",
      qty: s(rfq.quantity) || "—",
      budget: s(rfq.budget) || "—",
      city: s(rfq.city) || "",
      responses: n(rfq.quote_count),
      rfqId: s(rfq.id) || s(r.rfq_id) || undefined,
      category: s(rfq.category) || undefined,
      closes: closesLabel(rfq.closes_at),
    };
  } else if (mediaItems.length > 0) {
    attachment = {
      type: "media" as const,
      label: mediaItems[0].label || "Media",
      grad: GRADS[n(r.like_count) % GRADS.length],
      items: mediaItems,
    };
  }

  return {
    id,
    author,
    authorId: s(r.author_id) || undefined,
    businessId: s(r.business_id) || null,
    business: businessByline(r.business),
    time: relTime(s(r.created_at)),
    kind: kind as FeedPost["kind"],
    text: s(r.text),
    likes: n(r.like_count),
    comments: Math.max(n(r.comment_count), comments.length),
    shares: n(r.share_count),
    liked: false,
    saved: false,
    visibility: (s(r.visibility) || "public") as FeedPost["visibility"],
    commentList: comments,
    attachment,
    editedAt: s(r.edited_at) || null,
  };
}

/**
 * The business a post was published as, for the byline.
 *
 * Null for personal posts, so the card falls back to the author profile exactly as
 * before.
 */
function businessByline(raw: unknown): FeedPost["business"] {
  if (!raw) return null;
  const row = (Array.isArray(raw) ? raw[0] : raw) as Row | null;
  if (!row || typeof row !== "object") return null;
  const id = s(row.id);
  if (!id) return null;
  return {
    id,
    name: s(row.name, "Business"),
    slug: s(row.slug) || undefined,
    logoUrl: s(row.logo_url) || undefined,
    verified: row.verified === true,
  };
}

/** Tooltip / accessible label for when a post was last edited. */
export function formatEditedAt(iso: string | null | undefined): string {
  if (!iso) return "Edited";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "Edited";
  try {
    return `Edited ${new Date(t).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })}`;
  } catch {
    return "Edited";
  }
}

/** Load one post by id (UUID) from Supabase for the shared post page. */
export async function fetchPostById(id: string): Promise<{ post: FeedPost | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { post: null, error: "Supabase is not configured" };
  if (!id?.trim()) return { post: null, error: "Missing post id" };

  const { data, error } = await sb
    .from("posts")
    .select(
      "*, author:profiles!posts_author_id_fkey(id, handle, name, role, company, city, verified, trust_score, avatar_url), business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified), media:post_media(id, kind, url, label, position)",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) return { post: null, error: error.message };
  if (!data) return { post: null };

  // Comments (join optional — fall back if FK name differs)
  let commentList: FeedPost["commentList"] = [];
  let commentRows: Row[] = [];
  {
    const withAuthor = await sb
      .from("comments")
      .select(
        "id, text, created_at, author_id, author:profiles!comments_author_id_fkey(id, handle, name, role, company, city, avatar_url)",
      )
      .eq("post_id", id)
      .order("created_at", { ascending: true })
      .limit(50);
    if (!withAuthor.error && withAuthor.data) {
      commentRows = withAuthor.data as Row[];
    } else {
      const plain = await sb
        .from("comments")
        .select("id, text, created_at, author_id")
        .eq("post_id", id)
        .order("created_at", { ascending: true })
        .limit(50);
      commentRows = (plain.data ?? []) as Row[];
    }
  }

  if (commentRows.length) {
    const authorIds = [...new Set(commentRows.map((c) => s(c.author_id)).filter(Boolean))];
    const needProfiles = commentRows.some((c) => !c.author);
    let profileMap = new Map<string, Row>();
    if (needProfiles && authorIds.length) {
      const { data: profiles } = await sb
        .from("profiles")
        .select("id, name, role, company, city, avatar_url")
        .in("id", authorIds);
      profileMap = new Map((profiles ?? []).map((p) => [s((p as { id: string }).id), p as Row]));
    }
    commentList = commentRows.map((row) => {
      const authorId = s(row.author_id);
      const author = ((row.author as Row | undefined) ?? profileMap.get(authorId) ?? {}) as Row;
      const av = s(author.avatar_url).trim();
      return {
        id: s(row.id),
        text: s(row.text),
        time: relTime(s(row.created_at)),
        author: {
          name: s(author.name, "Member"),
          role: s(author.role),
          company: s(author.company),
          city: s(author.city),
          avatarUrl: av || undefined,
        },
      };
    });
  }

  // Linked RFQ for requirement posts (qty / budget / city)
  let rfqRow: Row | null = null;
  const rfqId = s((data as Row).rfq_id);
  if (rfqId) {
    const { data: rfq } = await sb
      .from("rfqs")
      .select("id, title, category, city, budget, quantity, quote_count, closes_at, status")
      .eq("id", rfqId)
      .maybeSingle();
    if (rfq) rfqRow = rfq as Row;
  }

  let post = mapPostRow(data as Row, commentList, rfqRow);
  if (!post) return { post: null };

  const { data: auth } = await sb.auth.getUser();
  const userId = auth.user?.id ?? null;

  // Attach poll + current user's votes when present
  try {
    const { loadPollsForPosts } = await import("@/lib/polls");
    const polls = await loadPollsForPosts([post.id], userId);
    const poll = polls.get(post.id);
    if (poll) {
      post = {
        ...post,
        kind: "poll",
        poll,
        text: post.text || poll.question,
      };
    }
  } catch {
    /* offline */
  }

  // Reactions + who reacted
  try {
    const { loadReactionsForPost } = await import("@/lib/reactions");
    const r = await loadReactionsForPost(post.id, userId);
    post = {
      ...post,
      likes: r.total > 0 ? r.total : post.likes,
      liked: !!r.myReaction,
      reaction: r.myReaction ?? undefined,
      reactionCounts: r.counts,
      reactors: r.reactors,
    };
  } catch {
    /* offline */
  }

  return { post };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
