/* Reactions — same cloud reactions table + web load shape. */

import { supabase } from "@/lib/supabase";
import type { ReactionCounts, ReactionKind, Reactor } from "@/lib/types";

export const REACTION_ORDER: ReactionKind[] = [
  "like",
  "celebrate",
  "support",
  "insightful",
  "interested",
];

export const REACTION_LABELS: Record<ReactionKind, string> = {
  like: "Like",
  celebrate: "Celebrate",
  support: "Support",
  insightful: "Insightful",
  interested: "Interested",
};

/** Emoji + brand color for chips / tray (LinkedIn-style set). */
export const REACTION_UI: {
  id: ReactionKind;
  label: string;
  emoji: string;
  color: string;
}[] = [
  { id: "like", label: "Like", emoji: "👍", color: "#1D9BF0" },
  { id: "celebrate", label: "Celebrate", emoji: "🎉", color: "#E7B008" },
  { id: "support", label: "Support", emoji: "❤️", color: "#F91880" },
  { id: "insightful", label: "Insightful", emoji: "💡", color: "#1D9BF0" },
  { id: "interested", label: "Interested", emoji: "✨", color: "#1D9BF0" },
];

export type PostReactions = {
  counts: ReactionCounts;
  total: number;
  myReaction: ReactionKind | null;
  reactors: Reactor[];
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export function emptyReactionCounts(): ReactionCounts {
  return { like: 0, celebrate: 0, support: 0, insightful: 0, interested: 0 };
}

export function emptyPostReactions(): PostReactions {
  return {
    counts: emptyReactionCounts(),
    total: 0,
    myReaction: null,
    reactors: [],
  };
}

export function isReaction(v: unknown): v is ReactionKind {
  return typeof v === "string" && (REACTION_ORDER as string[]).includes(v);
}

export function totalFromCounts(counts: ReactionCounts | undefined): number {
  if (!counts) return 0;
  return REACTION_ORDER.reduce((n, k) => n + (counts[k] || 0), 0);
}

export function topReactions(counts: ReactionCounts | undefined, limit = 3): ReactionKind[] {
  if (!counts) return [];
  return REACTION_ORDER.filter((k) => (counts[k] || 0) > 0)
    .sort((a, b) => (counts[b] || 0) - (counts[a] || 0))
    .slice(0, limit);
}

export function formatReactionCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

type Row = Record<string, unknown>;

/**
 * Load reactions for many posts (feed). Counts + reactor list + my reaction.
 */
export async function loadReactionsForPosts(
  postIds: string[],
  userId?: string | null,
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

  // B-15: the capped list above can drop the viewer's own reaction on busy
  // posts, so fetch it on its own and let it win over whatever the list says.
  const mine = new Map<string, ReactionKind>();
  if (userId) {
    const own = await supabase
      .from("reactions")
      .select("post_id, reaction")
      .eq("user_id", userId)
      .in("post_id", ids);
    for (const r of (own.data ?? []) as Row[]) {
      const pid = s(r.post_id);
      if (pid) mine.set(pid, isReaction(r.reaction) ? r.reaction : "like");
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

  for (const [pid, kind] of mine) {
    const bucket = out.get(pid);
    if (bucket) bucket.myReaction = kind;
  }

  return out;
}

export async function loadReactionsForPost(
  postId: string,
  userId?: string | null,
): Promise<PostReactions> {
  const map = await loadReactionsForPosts([postId], userId);
  return map.get(postId) ?? emptyPostReactions();
}
