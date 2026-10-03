import { supabase } from "@/lib/supabase/client";

/** Kept here (not in store) to avoid store ↔ reactions client circular imports. */
export type Reaction = "like" | "celebrate" | "support" | "insightful" | "interested";

export const REACTION_ORDER: Reaction[] = [
  "like",
  "celebrate",
  "support",
  "insightful",
  "interested",
];

export const REACTION_LABELS: Record<Reaction, string> = {
  like: "Like",
  celebrate: "Celebrate",
  support: "Support",
  insightful: "Insightful",
  interested: "Interested",
};

export type Reactor = {
  userId: string;
  name: string;
  reaction: Reaction;
  avatarUrl?: string;
  role?: string;
  company?: string;
};

export type ReactionCounts = Record<Reaction, number>;

export type PostReactions = {
  counts: ReactionCounts;
  total: number;
  myReaction: Reaction | null;
  reactors: Reactor[];
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export function emptyReactionCounts(): ReactionCounts {
  return { like: 0, celebrate: 0, support: 0, insightful: 0, interested: 0 };
}

export function isReaction(v: unknown): v is Reaction {
  return typeof v === "string" && (REACTION_ORDER as string[]).includes(v);
}

export function totalFromCounts(counts: ReactionCounts | undefined): number {
  if (!counts) return 0;
  return REACTION_ORDER.reduce((n, k) => n + (counts[k] || 0), 0);
}

/** Icons present on a post, highest count first (for summary chips). */
export function topReactions(counts: ReactionCounts | undefined, limit = 3): Reaction[] {
  if (!counts) return [];
  return REACTION_ORDER.filter((k) => (counts[k] || 0) > 0)
    .sort((a, b) => (counts[b] || 0) - (counts[a] || 0))
    .slice(0, limit);
}

export function emptyPostReactions(): PostReactions {
  return {
    counts: emptyReactionCounts(),
    total: 0,
    myReaction: null,
    reactors: [],
  };
}

/**
 * Load reactions for many posts (feed). Includes counts, reactor list, and
 * the signed-in user's own reaction so UI survives refresh.
 */
export async function loadReactionsForPosts(
  postIds: string[],
  userId: string | null | undefined,
): Promise<Map<string, PostReactions>> {
  const out = new Map<string, PostReactions>();
  const ids = postIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length || !supabase) return out;

  for (const id of ids) out.set(id, emptyPostReactions());

  type RawReact = {
    post_id: string;
    user_id: string;
    reaction: string;
    created_at?: string;
    user?: Row | Row[] | null;
  };

  let rows: RawReact[] = [];

  const withUser = await supabase
    .from("reactions")
    .select(
      "post_id, user_id, reaction, created_at, user:profiles!reactions_user_id_fkey(id, name, avatar_url, role, company)",
    )
    .in("post_id", ids)
    .order("created_at", { ascending: false })
    .limit(800);

  if (!withUser.error && withUser.data) {
    rows = withUser.data as RawReact[];
  } else {
    // Fallback without embed (FK name mismatch or RLS join issues)
    const plain = await supabase
      .from("reactions")
      .select("post_id, user_id, reaction, created_at")
      .in("post_id", ids)
      .order("created_at", { ascending: false })
      .limit(800);
    if (plain.error || !plain.data) return out;
    rows = plain.data as RawReact[];

    const userIds = [...new Set(rows.map((r) => s(r.user_id)).filter(Boolean))];
    if (userIds.length) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, avatar_url, role, company")
        .in("id", userIds);
      const pmap = new Map((profiles ?? []).map((p) => [s((p as Row).id), p as Row]));
      rows = rows.map((r) => ({ ...r, user: pmap.get(s(r.user_id)) ?? null }));
    }
  }

  for (const row of rows) {
    const pid = s(row.post_id);
    const uid = s(row.user_id);
    const kind = isReaction(row.reaction) ? row.reaction : "like";
    if (!pid || !uid) continue;

    const bucket = out.get(pid) ?? emptyPostReactions();
    bucket.counts[kind] = (bucket.counts[kind] || 0) + 1;
    bucket.total += 1;

    if (userId && uid === userId) {
      bucket.myReaction = kind;
    }

    const userRaw = Array.isArray(row.user) ? row.user[0] : row.user;
    const u = (userRaw ?? {}) as Row;
    // Cap list size per post for UI (still keep accurate counts)
    if (bucket.reactors.length < 80) {
      bucket.reactors.push({
        userId: uid,
        name: s(u.name, "Member"),
        reaction: kind,
        avatarUrl: s(u.avatar_url) || undefined,
        role: s(u.role) || undefined,
        company: s(u.company) || undefined,
      });
    }

    out.set(pid, bucket);
  }

  /* The list above is capped (.limit(800), newest first), so on busy posts the
     viewer's own older reaction can fall outside it and the button would read
     as un-reacted. Fetch the viewer's own reactions separately and let them win. */
  if (userId) {
    const mine = await supabase
      .from("reactions")
      .select("post_id, reaction")
      .eq("user_id", userId)
      .in("post_id", ids);
    if (!mine.error && mine.data) {
      for (const r of mine.data as { post_id: string; reaction: string }[]) {
        const bucket = out.get(s(r.post_id));
        if (bucket) bucket.myReaction = isReaction(r.reaction) ? r.reaction : "like";
      }
    }
  }

  return out;
}

export async function loadReactionsForPost(
  postId: string,
  userId: string | null | undefined,
): Promise<PostReactions> {
  const map = await loadReactionsForPosts([postId], userId);
  return map.get(postId) ?? emptyPostReactions();
}

/** Optimistically apply / change / remove a reaction on local post fields. */
export function applyLocalReactionChange<
  T extends {
    liked: boolean;
    reaction?: Reaction;
    likes: number;
    reactionCounts?: ReactionCounts;
    reactors?: Reactor[];
  },
>(
  post: T,
  next: Reaction | null,
  me: { userId: string; name: string; avatarUrl?: string },
): T {
  const counts = { ...(post.reactionCounts ?? emptyReactionCounts()) };
  let reactors = [...(post.reactors ?? [])];
  const prev: Reaction | null = post.liked ? (post.reaction ?? "like") : null;

  if (prev) {
    counts[prev] = Math.max(0, (counts[prev] || 0) - 1);
    reactors = reactors.filter((r) => r.userId !== me.userId);
  }
  if (next) {
    counts[next] = (counts[next] || 0) + 1;
    reactors = [
      {
        userId: me.userId,
        name: me.name,
        reaction: next,
        avatarUrl: me.avatarUrl,
      },
      ...reactors.filter((r) => r.userId !== me.userId),
    ];
  }

  const total = totalFromCounts(counts);
  return {
    ...post,
    liked: !!next,
    reaction: next ?? undefined,
    likes: total,
    reactionCounts: counts,
    reactors,
  };
}
