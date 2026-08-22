import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import {
  emptyReactionCounts,
  loadReactionsForPosts,
} from "@/lib/reactions";
import {
  mapRfqRow,
  parseProductFromText,
  parseRfqFromText,
} from "@/lib/rfq";
import type { FeedEvent, FeedPost, Poll, PostMedia, Profile, ReactionKind } from "@/lib/types";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const b = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);

function asAuthor(raw: unknown): Profile | null {
  if (!raw) return null;
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== "object") return null;
  const a = row as Record<string, unknown>;
  return {
    id: s(a.id),
    name: s(a.name, "Member"),
    handle: s(a.handle) || undefined,
    role: s(a.role) || undefined,
    company: s(a.company) || undefined,
    city: s(a.city) || undefined,
    avatar_url: s(a.avatar_url) || undefined,
    verified: a.verified === true,
    trust_score: n(a.trust_score) || undefined,
  };
}

/**
 * The business a post was published as, for the byline.
 *
 * Null for the overwhelming majority of posts (personal ones), so the card falls
 * back to the author profile exactly as before.
 */
function asBusinessByline(raw: unknown): FeedPost["business"] {
  if (!raw) return null;
  const row = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null;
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

function mapMedia(raw: unknown): PostMedia[] {
  if (!Array.isArray(raw)) return [];
  return [...raw]
    .map((m) => {
      const row = m as Record<string, unknown>;
      const url = s(row.url);
      if (!url) return null;
      const kindRaw = s(row.kind, "image").toLowerCase();
      const isGif = url.toLowerCase().includes(".gif") || s(row.label).toLowerCase().includes("gif");
      const kind: PostMedia["kind"] = isGif
        ? "gif"
        : kindRaw === "video"
          ? "video"
          : kindRaw === "doc"
            ? "doc"
            : "image";
      return {
        id: s(row.id) || url,
        kind,
        url,
        label: s(row.label) || undefined,
        position: n(row.position),
      };
    })
    .filter(Boolean)
    .sort((a, b) => (a!.position ?? 0) - (b!.position ?? 0)) as PostMedia[];
}

/** Relative time like web feed. */
export function relTime(iso: string): string {
  if (!iso) return "now";
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/**
 * The feed's candidate pool, not a page size.
 *
 * Everything downstream inherits this ceiling: For You and Trending can only
 * rank what they are handed, so a small cap makes "every post gets shown" false
 * at the data layer no matter what the ranker does. Ordered newest-first, so
 * the cut always falls on the OLDEST rows — the seven-day window that owns the
 * top of the feed is never the part truncated. Kept in step with
 * INITIAL_LIMITS.posts on web.
 */
export async function fetchFeedPosts(limit = 200): Promise<FeedPost[]> {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("posts")
    .select(
      `id, text, kind, created_at, edited_at, like_count, comment_count, share_count, author_id, rfq_id, product_id, event_id, community_id, business_id,
       author:profiles!posts_author_id_fkey(id, name, handle, role, company, city, avatar_url, verified, trust_score),
       business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified),
       media:post_media(id, kind, url, label, position)`,
    )
    .is("deleted_at", null)
    // No visibility filter here on purpose: RLS already decides what this viewer may
    // see, and it now understands all four audiences. Filtering to public on top of it
    // means a post shared with your connections, your followers or a community you are
    // in never reaches your feed — the author publishes it and nobody else ever sees it.
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Fallback without media join if FK alias fails
    const { data: plain } = await supabase
      .from("posts")
      .select(
        `id, text, kind, created_at, edited_at, like_count, comment_count, share_count, author_id, rfq_id, product_id, event_id, community_id, business_id,
         author:profiles!posts_author_id_fkey(id, name, handle, role, company, city, avatar_url, verified, trust_score),
         business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified)`,
      )
      .is("deleted_at", null)
      // Same as above — RLS is the audience filter.
      .order("created_at", { ascending: false })
      .limit(limit);

    const posts = (plain ?? []).map((r) => mapPostRow(r as Record<string, unknown>));
    await attachMedia(posts);
    await enrich(posts, plain as Record<string, unknown>[] | null);
    return posts;
  }

  const posts = (data ?? []).map((r) => mapPostRow(r as Record<string, unknown>));
  await enrich(posts, data as Record<string, unknown>[] | null);
  return posts;
}

/**
 * Attach RFQs, reactions and polls concurrently.
 *
 * These three ran sequentially (`await attachRfqs; await attachReactions; await
 * attachPolls`), and each issued its own query — two of them also called
 * auth.getUser(), a network round trip each. With a measured ~195ms per round trip
 * that made a feed load 7-8 serial hops before anything rendered.
 *
 * They read different tables and never touch the same field of a post, so there is
 * no ordering requirement between them. Running them together turns those hops
 * into one wait, and the getUser() calls are gone (see lib/auth-cache).
 */
async function enrich(
  posts: FeedPost[],
  rawRows: Record<string, unknown>[] | null,
): Promise<void> {
  if (!posts.length) return;
  await Promise.all([
    attachRfqs(posts, rawRows),
    attachAttachments(posts, rawRows),
    attachReactions(posts),
    attachPolls(posts),
  ]);
}

/**
 * One post by id — what a shared /post/<id> link needs.
 *
 * There was no single-post fetch and no /post/[id] route, so a shared post link
 * fell through to the app/[feature]/[id] catch-all and rendered a placeholder
 * with the raw uuid as its title. Same select + the same attach* enrichment as
 * the feed, so a linked post looks identical to the same post in the feed.
 *
 * `null` distinguishes "no such post / not visible to me" from a load failure,
 * which the screen reports differently.
 */
export async function fetchPostById(id: string): Promise<FeedPost | null> {
  if (!supabase) return null;
  const postId = String(id ?? "").trim();
  // The route is dynamic, so anything can arrive here. A non-uuid would make
  // Postgres error on the uuid comparison rather than simply miss.
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return null;

  const { data, error } = await supabase
    .from("posts")
    .select(
      `id, text, kind, created_at, edited_at, like_count, comment_count, share_count, author_id, rfq_id, product_id, event_id, community_id, business_id,
       author:profiles!posts_author_id_fkey(id, name, handle, role, company, city, avatar_url, verified, trust_score),
       business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified),
       media:post_media(id, kind, url, label, position)`,
    )
    .is("deleted_at", null)
    .eq("id", postId)
    .maybeSingle();

  let row = data as Record<string, unknown> | null;
  if (error || !row) {
    // Mirror fetchFeedPosts: retry without the media join in case the FK alias
    // is unavailable, so a join quirk doesn't read as a missing post.
    const { data: plain } = await supabase
      .from("posts")
      .select(
        `id, text, kind, created_at, edited_at, like_count, comment_count, share_count, author_id, rfq_id, product_id, event_id, community_id, business_id,
         author:profiles!posts_author_id_fkey(id, name, handle, role, company, city, avatar_url, verified, trust_score),
         business:businesses!posts_business_id_fkey(id, name, slug, logo_url, verified)`,
      )
      .is("deleted_at", null)
      .eq("id", postId)
      .maybeSingle();
    if (!plain) return null;
    row = plain as Record<string, unknown>;
    const posts = [mapPostRow(row)];
    await attachMedia(posts);
    await enrich(posts, [row]);
    return posts[0] ?? null;
  }

  const posts = [mapPostRow(row)];
  await enrich(posts, [row]);
  return posts[0] ?? null;
}

function mapPostRow(r: Record<string, unknown>): FeedPost {
  const text = s(r.text).trim();
  const kind = s(r.kind, "update");
  const post: FeedPost = {
    id: s(r.id),
    text,
    kind,
    created_at: s(r.created_at),
    edited_at: s(r.edited_at) || null,
    like_count: n(r.like_count),
    comment_count: n(r.comment_count),
    share_count: n(r.share_count),
    author_id: s(r.author_id) || undefined,
    author: asAuthor(r.author),
    business_id: s(r.business_id) || null,
    business: asBusinessByline(r.business),
    media: mapMedia(r.media),
    my_reaction: null,
    reaction_counts: emptyReactionCounts(),
    reactors: [],
  };

  // Product-shaped update posts (mobile catalogue announce)
  if (kind === "update" || kind === "product") {
    const product = parseProductFromText(text);
    if (product) post.product = product;
  }

  // Legacy requirement body without rfq_id
  if (kind === "requirement") {
    const parsed = parseRfqFromText(text);
    if (parsed) {
      post.rfq = {
        qty: parsed.qty,
        budget: parsed.budget,
        city: parsed.city,
        responses: parsed.responses ?? 0,
        category: parsed.category,
        closes: parsed.closes,
      };
    }
  }

  return post;
}

/**
 * Hydrate what a post announces — a product, an event, or a community.
 *
 * Posts could only ever point at an RFQ, so those were the only ones the feed
 * could render as anything but text. 0147 added the other three links; this
 * fetches them the same way attachRfqs does — collect the ids across the page,
 * one query per table, then hand each post its row.
 *
 * Every query is best-effort: a post whose product was deleted, or which the
 * viewer may not read under RLS, simply keeps its text and loses the card. It
 * must never take the feed down with it.
 */
async function attachAttachments(
  posts: FeedPost[],
  rawRows: Record<string, unknown>[] | null,
) {
  if (!supabase || !posts.length || !rawRows?.length) return;

  const productByPost = new Map<string, string>();
  const eventByPost = new Map<string, string>();
  const communityByPost = new Map<string, string>();
  for (const r of rawRows) {
    const pid = s(r.id);
    if (!pid) continue;
    const prod = s(r.product_id);
    const ev = s(r.event_id);
    const com = s(r.community_id);
    if (prod) productByPost.set(pid, prod);
    if (ev) eventByPost.set(pid, ev);
    if (com) communityByPost.set(pid, com);
  }

  const ids = (m: Map<string, string>) => [...new Set(m.values())].filter(Boolean);
  const byPost = new Map(posts.map((p) => [p.id, p]));

  await Promise.all([
    (async () => {
      const want = ids(productByPost);
      if (!want.length) return;
      const { data } = await supabase!
        .from("products")
        .select("id, title, price, unit, moq, city")
        .in("id", want);
      const row = new Map((data ?? []).map((r: Record<string, unknown>) => [s(r.id), r]));
      for (const [pid, prodId] of productByPost) {
        const r = row.get(prodId);
        const post = byPost.get(pid);
        if (!r || !post) continue;
        /*
          Fills the SAME product attachment the card already renders — which until
          now was reverse-engineered out of the post text by parseProductFromText.
          Reading the catalogue row instead means the price and MOQ on the card
          are the ones in the catalogue, not whatever the wording happened to
          look like, and they stay right when the product is edited later.
        */
        post.product = {
          productId: s(r.id),
          title: s(r.title),
          price: r.price == null ? "" : String(r.price),
          unit: s(r.unit) || undefined,
          moq: s(r.moq) || undefined,
          city: s(r.city) || undefined,
        };
      }
    })().catch(() => {}),

    (async () => {
      const want = ids(eventByPost);
      if (!want.length) return;
      const { data } = await supabase!
        .from("events")
        .select("id, title, slug, starts_at, venue, city, cover_url, mode")
        .in("id", want);
      const row = new Map((data ?? []).map((r: Record<string, unknown>) => [s(r.id), r]));
      for (const [pid, evId] of eventByPost) {
        const r = row.get(evId);
        const post = byPost.get(pid);
        if (!r || !post) continue;
        post.event = {
          id: s(r.id),
          title: s(r.title),
          slug: s(r.slug) || undefined,
          startsAt: s(r.starts_at) || undefined,
          venue: s(r.venue) || undefined,
          city: s(r.city) || undefined,
          coverUrl: s(r.cover_url) || undefined,
          mode: s(r.mode) || undefined,
        };
      }
    })().catch(() => {}),

    (async () => {
      const want = ids(communityByPost);
      if (!want.length) return;
      const { data } = await supabase!
        .from("communities")
        .select("id, name, slug, member_count, avatar_url")
        .in("id", want);
      const row = new Map((data ?? []).map((r: Record<string, unknown>) => [s(r.id), r]));
      for (const [pid, comId] of communityByPost) {
        const r = row.get(comId);
        const post = byPost.get(pid);
        if (!r || !post) continue;
        post.community = {
          id: s(r.id),
          name: s(r.name),
          slug: s(r.slug) || undefined,
          memberCount: typeof r.member_count === "number" ? r.member_count : undefined,
          avatarUrl: s(r.avatar_url) || undefined,
        };
      }
    })().catch(() => {}),
  ]);
}

/** Link RFQ rows (web mapPosts + rfqById). */
async function attachRfqs(
  posts: FeedPost[],
  rawRows: Record<string, unknown>[] | null,
) {
  if (!supabase || !posts.length) return;

  const rfqIdByPost = new Map<string, string>();
  for (const r of rawRows ?? []) {
    const pid = s(r.id);
    const rid = s(r.rfq_id);
    if (pid && rid) rfqIdByPost.set(pid, rid);
  }

  // Also pull rfq ids if mapPostRow couldn't see them
  const missingIds = [...new Set([...rfqIdByPost.values()].filter(Boolean))];
  if (!missingIds.length) {
    // No linked ids — keep text-parsed rfq only
    return;
  }

  const { data } = await supabase
    .from("rfqs")
    .select(
      "id, title, category, city, budget, quantity, quote_count, closes_at, status, created_at, buyer_id, buyer:profiles!rfqs_buyer_id_fkey(id, name, handle, company, avatar_url)",
    )
    .is("deleted_at", null)
    .in("id", missingIds);

  const byId = new Map<string, ReturnType<typeof mapRfqRow>>();
  for (const row of data ?? []) {
    const mapped = mapRfqRow(row as Record<string, unknown>);
    if (mapped.rfqId) byId.set(mapped.rfqId, mapped);
  }

  for (const p of posts) {
    const rid = rfqIdByPost.get(p.id);
    if (!rid) continue;
    const rfq = byId.get(rid);
    if (!rfq) continue;
    p.kind = p.kind === "update" ? "requirement" : p.kind;
    p.rfq = {
      rfqId: rfq.rfqId,
      qty: rfq.qty,
      budget: rfq.budget,
      city: rfq.city,
      responses: rfq.responses,
      category: rfq.category,
      closes: rfq.closes,
      closesAt: rfq.closesAt,
      postedAt: rfq.postedAt,
      buyer: rfq.buyer,
      status: rfq.status,
    };
  }
}

async function attachMedia(posts: FeedPost[]) {
  if (!supabase || !posts.length) return;
  const ids = posts.map((p) => p.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;
  const { data } = await supabase
    .from("post_media")
    .select("id, post_id, kind, url, label, position")
    .in("post_id", ids)
    .order("position", { ascending: true });
  const byPost = new Map<string, PostMedia[]>();
  for (const row of data ?? []) {
    const r = row as Record<string, unknown>;
    const pid = s(r.post_id);
    const list = byPost.get(pid) ?? [];
    list.push(...mapMedia([r]));
    byPost.set(pid, list);
  }
  for (const p of posts) {
    p.media = byPost.get(p.id) ?? p.media ?? [];
  }
}

/** Attach full reaction payload (counts + reactors + my reaction) — web parity. */
async function attachReactions(posts: FeedPost[]) {
  if (!supabase || !posts.length) return;
  const uid = await currentUserId();
  const ids = posts.map((p) => p.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;

  const map = await loadReactionsForPosts(ids, uid);
  for (const p of posts) {
    const r = map.get(p.id);
    if (!r) continue;
    p.reaction_counts = r.counts;
    p.reactors = r.reactors;
    p.my_reaction = r.myReaction;
    // Keep like_count in sync with live reaction total when available
    if (r.total > 0) p.like_count = r.total;
  }
}

export async function setPostReaction(
  postId: string,
  reaction: ReactionKind | null,
): Promise<boolean> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(postId)) return false;
  const uid = await currentUserId();
  if (!uid) return false;
  if (!reaction) {
    const { error } = await supabase.from("reactions").delete().eq("post_id", postId).eq("user_id", uid);
    return !error;
  }
  const { error } = await supabase.from("reactions").upsert(
    { post_id: postId, user_id: uid, reaction },
    { onConflict: "post_id,user_id" },
  );
  return !error;
}

/** Hard-delete a post (author or admin via RLS) + purge cloud media. Local-only ids are no-ops. */
export async function deletePostRemote(postId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return {};

  let mediaUrls: string[] = [];
  try {
    const { data: media } = await supabase.from("post_media").select("url").eq("post_id", postId);
    mediaUrls = (media ?? [])
      .map((r) => (typeof (r as { url?: string }).url === "string" ? (r as { url: string }).url : ""))
      .filter(Boolean);
  } catch {
    /* ignore */
  }

  const { error } = await supabase.from("posts").delete().eq("id", postId);
  if (error) return { error: error.message };

  // Reposts may reference the original media URL. Only purge storage when no
  // remaining post uses the asset, otherwise deleting a repost would break the
  // original creator's post.
  // One query for every URL rather than one per URL. A post with ten images used to
  // fire ten sequential round trips before the delete could finish, which on a slow
  // connection is the difference between a delete that feels instant and one that
  // visibly hangs.
  const orphanedMediaUrls: string[] = [];
  if (mediaUrls.length) {
    const { data: stillUsed } = await supabase
      .from("post_media")
      .select("url")
      .in("url", mediaUrls);
    const used = new Set(
      (stillUsed ?? [])
        .map((r) => (r as { url?: string }).url)
        .filter((u): u is string => typeof u === "string"),
    );
    for (const url of mediaUrls) if (!used.has(url)) orphanedMediaUrls.push(url);
  }

  // Best-effort storage purge via edge function (R2 / Bunny / cloud storage)
  if (orphanedMediaUrls.length) {
    try {
      await supabase.functions.invoke("storage", {
        body: { action: "delete", urls: orphanedMediaUrls },
      });
    } catch {
      /* cost-saving best effort */
    }
    // Direct storage bucket fallback
    for (const url of orphanedMediaUrls) {
      try {
        const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)/);
        if (m) {
          await supabase.storage.from(decodeURIComponent(m[1])).remove([decodeURIComponent(m[2])]);
        }
      } catch {
        /* ignore */
      }
    }
  }
  return {};
}

/**
 * Author edit — updates post text and stamps edited_at (web parity: posts.edited_at).
 * Scoped to the author via author_id so RLS + the filter both enforce ownership.
 * Returns the new edited_at ISO on success so the card can show an "Edited" marker.
 */
export async function editPostRemote(
  postId: string,
  text: string,
): Promise<{ editedAt?: string; error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!/^[0-9a-f-]{36}$/i.test(postId)) return { error: "This post can’t be edited yet" };

  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to edit this post" };

  const body = text.trim();
  const editedAt = new Date().toISOString();

  const { error } = await supabase
    .from("posts")
    // Keep a single space for media-only posts so NOT NULL / non-empty checks pass.
    .update({ text: body || " ", edited_at: editedAt })
    .eq("id", postId)
    .eq("author_id", uid);

  if (error) return { error: error.message };
  return { editedAt };
}

export type ReportSubjectType =
  | "post"
  | "profile"
  | "business"
  | "product"
  | "comment"
  | "community";

/** Submit a moderation report (must be signed in). */
export async function submitReport(input: {
  subjectType: ReportSubjectType;
  subjectId: string;
  reason: string;
  detail?: string;
  subjectLabel?: string;
}): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to report content" };

  const reason = input.reason.trim();
  if (!reason) return { error: "Choose a reason" };
  if (!input.subjectId) return { error: "Missing content id" };

  const { error } = await supabase.from("reports").insert({
    reporter_id: uid,
    subject_type: input.subjectType,
    subject_id: String(input.subjectId),
    reason,
    detail: input.detail?.trim() || null,
    subject_label: input.subjectLabel?.trim() || null,
    metadata: {},
    status: "open",
  });
  if (error) return { error: error.message };
  return {};
}

export const REPORT_REASONS = [
  { id: "scam", label: "Scam or fraud", hint: "Phishing, fake payment, advance-fee scams" },
  { id: "spam", label: "Spam", hint: "Unwanted promo, repetitive, or bot content" },
  { id: "fake_business", label: "Fake business or product", hint: "Impersonation or misleading listings" },
  { id: "inappropriate", label: "Inappropriate content", hint: "Harassment, hate, or adult material" },
  { id: "copyright", label: "Copyright violation", hint: "Stolen images or brand assets" },
  { id: "other", label: "Something else", hint: "Tell us more in the details" },
] as const;

/** Load poll meta + options + current user's votes for feed posts. */
export async function loadPollsForPosts(
  postIds: string[],
  userId?: string | null,
): Promise<Map<string, Poll>> {
  const map = new Map<string, Poll>();
  if (!supabase || !postIds.length) return map;

  const [{ data: polls }, { data: options }] = await Promise.all([
    supabase.from("post_polls").select("post_id, question, allow_multiple").in("post_id", postIds),
    supabase
      .from("poll_options")
      .select("id, post_id, label, vote_count, position")
      .in("post_id", postIds)
      .order("position", { ascending: true }),
  ]);

  if (!polls?.length) return map;

  let myVotes: { post_id: string; option_id: string }[] = [];
  if (userId) {
    const { data } = await supabase
      .from("poll_votes")
      .select("post_id, option_id")
      .in("post_id", postIds)
      .eq("user_id", userId);
    myVotes = (data ?? []) as { post_id: string; option_id: string }[];
  }

  const optsByPost = new Map<string, { id: string; label: string; votes: number; position: number }[]>();
  for (const raw of options ?? []) {
    const r = raw as Record<string, unknown>;
    const pid = s(r.post_id);
    const list = optsByPost.get(pid) ?? [];
    list.push({
      id: s(r.id),
      label: s(r.label),
      votes: n(r.vote_count),
      position: n(r.position),
    });
    optsByPost.set(pid, list);
  }

  const myByPost = new Map<string, Set<string>>();
  for (const v of myVotes) {
    const set = myByPost.get(v.post_id) ?? new Set();
    set.add(v.option_id);
    myByPost.set(v.post_id, set);
  }

  for (const raw of polls) {
    const r = raw as Record<string, unknown>;
    const pid = s(r.post_id);
    const opts = (optsByPost.get(pid) ?? []).sort((a, b) => a.position - b.position);
    if (!opts.length) continue;
    const mine = myByPost.get(pid) ?? new Set();
    const myVotesIdx = opts.map((o, i) => (mine.has(o.id) ? i : -1)).filter((i) => i >= 0);
    map.set(pid, {
      question: s(r.question),
      allowMultiple: b(r.allow_multiple),
      options: opts.map((o) => ({ id: o.id, label: o.label, votes: o.votes })),
      myVotes: myVotesIdx,
    });
  }

  return map;
}

async function attachPolls(posts: FeedPost[]) {
  if (!supabase || !posts.length) return;
  const ids = posts.map((p) => p.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;

  const uid = await currentUserId();
  const pollMap = await loadPollsForPosts(ids, uid);
  if (!pollMap.size) return;

  for (const p of posts) {
    const poll = pollMap.get(p.id);
    if (!poll) continue;
    p.poll = poll;
    p.kind = "poll";
    if (!p.text?.trim()) p.text = poll.question;
  }
}

/**
 * Persist a vote action (matches web polls.ts).
 * - single: replace previous selection with optionId
 * - multi: toggle optionId on/off
 */
export async function persistPollVote(input: {
  postId: string;
  optionId: string;
  allowMultiple: boolean;
  select: boolean;
  previousOptionIds: string[];
}): Promise<{ error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to vote" };

  const { postId, optionId, allowMultiple, select, previousOptionIds } = input;

  try {
    if (allowMultiple) {
      if (select) {
        const { error } = await sb.from("poll_votes").upsert(
          { post_id: postId, user_id: uid, option_id: optionId },
          { onConflict: "post_id,user_id,option_id" },
        );
        if (error) return { error: error.message };
      } else {
        const { error } = await sb
          .from("poll_votes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", uid)
          .eq("option_id", optionId);
        if (error) return { error: error.message };
      }
      return {};
    }

    const sameOnly =
      previousOptionIds.length === 1 && previousOptionIds[0] === optionId && !select;

    if (previousOptionIds.length) {
      const { error: delErr } = await sb
        .from("poll_votes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", uid);
      if (delErr) return { error: delErr.message };
    }

    if (!sameOnly && select) {
      const { error } = await sb.from("poll_votes").insert({
        post_id: postId,
        user_id: uid,
        option_id: optionId,
      });
      if (error) return { error: error.message };
    }
    return {};
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Vote failed" };
  }
}

/**
 * Optimistic vote on a poll option. Returns updated poll or null on hard failure (e.g. not signed in).
 * Callers should keep previous poll for rollback when error is returned after optimistic apply.
 */
export function applyLocalPollVote(
  poll: Poll,
  optionIndex: number,
): { poll: Poll; select: boolean; previousOptionIds: string[]; optionId?: string } | null {
  const opts = poll.options;
  if (optionIndex < 0 || optionIndex >= opts.length) return null;

  const allowMultiple = !!poll.allowMultiple;
  const prev = poll.myVotes ?? [];
  const already = prev.includes(optionIndex);
  const optionId = opts[optionIndex]?.id;
  const previousOptionIds = prev.map((i) => opts[i]?.id).filter((x): x is string => !!x);

  let nextVotes: number[];
  const nextOptions = opts.map((o) => ({ ...o }));

  if (allowMultiple) {
    if (already) {
      nextVotes = prev.filter((i) => i !== optionIndex);
      nextOptions[optionIndex] = {
        ...nextOptions[optionIndex],
        votes: Math.max(0, nextOptions[optionIndex].votes - 1),
      };
    } else {
      nextVotes = [...prev, optionIndex].sort((a, b) => a - b);
      nextOptions[optionIndex] = {
        ...nextOptions[optionIndex],
        votes: nextOptions[optionIndex].votes + 1,
      };
    }
  } else {
    if (already && prev.length === 1) {
      // Re-tap same option keeps selection (no unvote on single)
      return null;
    }
    for (const i of prev) {
      if (nextOptions[i]) {
        nextOptions[i] = { ...nextOptions[i], votes: Math.max(0, nextOptions[i].votes - 1) };
      }
    }
    nextVotes = [optionIndex];
    nextOptions[optionIndex] = {
      ...nextOptions[optionIndex],
      votes: nextOptions[optionIndex].votes + 1,
    };
  }

  return {
    poll: {
      ...poll,
      allowMultiple,
      myVotes: nextVotes,
      options: nextOptions,
    },
    select: allowMultiple ? !already : true,
    previousOptionIds,
    optionId,
  };
}

export async function savePostPoll(input: {
  postId: string;
  question: string;
  options: string[];
  allowMultiple: boolean;
}): Promise<{ error?: string; optionIds?: string[] }> {
  const sb = supabase;
  if (!sb) return { error: "Cloud is offline" };

  const { error: pe } = await sb.from("post_polls").insert({
    post_id: input.postId,
    question: input.question,
    allow_multiple: input.allowMultiple,
  });
  if (pe) return { error: pe.message };

  const rows = input.options.map((label, i) => ({
    post_id: input.postId,
    label,
    vote_count: 0,
    position: i,
  }));
  const { data, error: oe } = await sb.from("poll_options").insert(rows).select("id, position");
  if (oe) return { error: oe.message };

  const sorted = [...(data ?? [])].sort(
    (a, b) => n((a as Record<string, unknown>).position) - n((b as Record<string, unknown>).position),
  );
  return { optionIds: sorted.map((r) => s((r as Record<string, unknown>).id)) };
}

export async function fetchUpcomingEvents(limit = 8): Promise<FeedEvent[]> {
  if (!supabase) return [];
  // Only events that haven't started yet — "upcoming" must exclude past dates.
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("events")
    .select("id, title, host_name, city, mode, starts_at, cover_url, attendee_count, slug")
    .is("deleted_at", null)
    .gte("starts_at", nowIso)
    .order("starts_at", { ascending: true })
    .limit(limit);
  if (error) {
    // column may not exist
    const { data: plain } = await supabase
      .from("events")
      .select("id, title, host_name, city, mode, starts_at, cover_url, attendee_count, slug")
      .is("deleted_at", null)
      .gte("starts_at", nowIso)
      .order("starts_at", { ascending: true })
      .limit(limit);
    return (plain ?? []).map(mapEvent);
  }
  return (data ?? []).map(mapEvent);
}

function mapEvent(r: Record<string, unknown>): FeedEvent {
  return {
    id: s(r.id),
    title: s(r.title),
    host_name: s(r.host_name) || undefined,
    city: s(r.city) || undefined,
    mode: s(r.mode) || undefined,
    starts_at: s(r.starts_at) || undefined,
    cover_url: s(r.cover_url) || undefined,
    attendee_count: n(r.attendee_count) || undefined,
    slug: s(r.slug) || undefined,
  };
}

/** @deprecated use REACTION_UI from @/lib/reactions */
export { REACTION_UI as REACTION_META } from "@/lib/reactions";
