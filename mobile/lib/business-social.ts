/**
 * Businesses as social actors — following, followers, and business conversations.
 *
 * WHAT WAS THERE BEFORE
 *
 * `business_followers` has existed since migration 0032 with working RLS, and
 * nothing in either codebase read or wrote it. Both Follow buttons were
 * `useState(false)` plus a toast, so following persisted nothing and a refresh
 * forgot it. `businesses.follower_count` existed with no trigger behind it.
 * `conversations` had no business concept at all, and the business page's Chat
 * button navigated to the messages tab without opening anything.
 *
 * Migration 0080 added the schema and the two RPCs this module calls. Both are
 * SECURITY DEFINER for reasons that are not about convenience:
 *
 *   toggle_business_follow      one round trip instead of insert-then-select, and
 *                               no window where "following" and the count disagree
 *   open_business_conversation  has to write participant rows for people other
 *                               than the caller (every manager of the business),
 *                               which no client-side policy should ever permit
 */
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type FollowState = { following: boolean; followerCount: number };

export type BusinessFollower = {
  userId: string;
  name: string;
  handle?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  kind: string;
  since: string;
};

/** Am I following this business, and how many others are? One query. */
export async function fetchFollowState(businessId: string): Promise<FollowState> {
  const empty = { following: false, followerCount: 0 };
  if (!supabase || !businessId || !isUuid(businessId)) return empty;
  const uid = await currentUserId();
  const [{ data: biz }, mine] = await Promise.all([
    supabase.from("businesses").select("follower_count").eq("id", businessId).maybeSingle(),
    uid
      ? supabase
          .from("business_followers")
          .select("user_id")
          .eq("business_id", businessId)
          .eq("user_id", uid)
          .eq("kind", "follower")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  return {
    following: !!mine.data,
    followerCount: n((biz as { follower_count?: number } | null)?.follower_count),
  };
}

/**
 * Follow or unfollow. Returns the state the server settled on, which the caller
 * should trust over its own optimistic guess.
 */
export async function toggleFollowBusiness(
  businessId: string,
): Promise<{ state?: FollowState; error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!businessId || !isUuid(businessId)) {
    return { error: "This business isn’t synced yet" };
  }
  try {
    const { data, error } = await supabase.rpc("toggle_business_follow", {
      p_business_id: businessId,
      p_kind: "follower",
    });
    if (error) return { error: error.message };
    const row = (data ?? {}) as Record<string, unknown>;
    if (row.ok !== true) {
      return {
        error:
          row.reason === "not_authenticated"
            ? "Sign in to follow this business"
            : "Couldn’t update follow",
      };
    }
    return {
      state: {
        following: row.following === true,
        followerCount: n(row.follower_count),
      },
    };
  } catch {
    return { error: "Couldn’t update follow" };
  }
}

/** Businesses I follow — the id list the Following feed filters on. */
export async function fetchFollowedBusinessIds(): Promise<string[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data } = await supabase
    .from("business_followers")
    .select("business_id")
    .eq("user_id", uid)
    .eq("kind", "follower");
  return (data ?? [])
    .map((r) => s((r as { business_id: string }).business_id))
    .filter(Boolean);
}

/**
 * Followers of a business, for the workspace.
 *
 * business_followers is publicly readable by design (a follower count has to be),
 * so this needs no RPC — but the join is written with a fallback because the FK
 * alias is not guaranteed to be exposed.
 */
export async function fetchBusinessFollowers(
  businessId: string,
  limit = 100,
): Promise<BusinessFollower[]> {
  if (!supabase || !businessId || !isUuid(businessId)) return [];

  const map = (row: Record<string, unknown>, prof: Record<string, unknown>): BusinessFollower => ({
    userId: s(row.user_id),
    name: s(prof.name, "Member"),
    handle: s(prof.handle) || undefined,
    company: s(prof.company) || undefined,
    city: s(prof.city) || undefined,
    avatarUrl: s(prof.avatar_url) || undefined,
    kind: s(row.kind, "follower"),
    since: s(row.created_at),
  });

  const { data, error } = await supabase
    .from("business_followers")
    .select(
      "user_id, kind, created_at, profile:profiles!business_followers_user_id_fkey(name, handle, company, city, avatar_url)",
    )
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (!error && data) {
    return data.map((r) => {
      const row = r as Record<string, unknown>;
      return map(row, (row.profile ?? {}) as Record<string, unknown>);
    });
  }

  const { data: plain } = await supabase
    .from("business_followers")
    .select("user_id, kind, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!plain?.length) return [];
  const ids = [...new Set(plain.map((r) => s((r as { user_id: string }).user_id)))].filter(Boolean);
  const { data: profiles } = ids.length
    ? await supabase
        .from("profiles")
        .select("id, name, handle, company, city, avatar_url")
        .in("id", ids)
    : { data: [] };
  const byId = new Map(
    (profiles ?? []).map((p) => [s((p as { id: string }).id), p as Record<string, unknown>]),
  );
  return plain.map((r) => {
    const row = r as Record<string, unknown>;
    return map(row, byId.get(s(row.user_id)) ?? {});
  });
}

/**
 * Open (or reopen) a conversation with a business.
 *
 * Idempotent per (caller, business): a second tap returns the same thread rather
 * than splitting the history. Throws inside the RPC when the caller manages the
 * business, since that would be messaging themselves.
 */
export async function openBusinessConversation(
  businessId: string,
): Promise<{ conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!businessId || !isUuid(businessId)) {
    return { error: "This business isn’t synced yet" };
  }
  try {
    const { data, error } = await supabase.rpc("open_business_conversation", {
      p_business_id: businessId,
    });
    if (error) {
      // The RPC raises for "own business" and "sign in" — surface its wording.
      return { error: error.message.replace(/^.*?:\s*/, "") };
    }
    const id = s(data);
    return id ? { conversationId: id } : { error: "Couldn’t open the conversation" };
  } catch {
    return { error: "Couldn’t open the conversation" };
  }
}
