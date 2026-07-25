"use client";

/**
 * Businesses as social actors — following, followers, and business conversations.
 *
 * Mirrors mobile/lib/business-social.ts so both platforms hit the same RPCs and
 * cannot drift.
 *
 * WHAT WAS THERE BEFORE
 *
 * `business_followers` has existed since migration 0032 with working RLS, and
 * nothing in either codebase read or wrote it. The Follow button in
 * business-profile.tsx was `useState(false)`, so following persisted nothing and a
 * refresh forgot it. `conversations` had no business concept at all.
 *
 * Migration 0080 added the schema and the two SECURITY DEFINER RPCs called here:
 * toggle_business_follow (one round trip, no window where the flag and the count
 * disagree) and open_business_conversation (has to write participant rows for
 * every manager of the business, which no client-side policy should permit).
 */

import { supabase } from "@/lib/supabase/client";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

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

export async function fetchFollowState(businessId: string): Promise<FollowState> {
  const empty = { following: false, followerCount: 0 };
  if (!supabase || !businessId || !isUuid(businessId)) return empty;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id ?? null;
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

export async function toggleFollowBusiness(
  businessId: string,
): Promise<{ state?: FollowState; error?: string }> {
  if (!supabase) return { error: "Supabase is not configured" };
  if (!businessId || !isUuid(businessId)) {
    return { error: "This business isn’t synced yet" };
  }
  try {
    const { data, error } = await supabase.rpc("toggle_business_follow", {
      p_business_id: businessId,
      p_kind: "follower",
    });
    if (error) return { error: error.message };
    const row = (data ?? {}) as Row;
    if (row.ok !== true) {
      return {
        error:
          row.reason === "not_authenticated"
            ? "Sign in to follow this business"
            : "Couldn’t update follow",
      };
    }
    return {
      state: { following: row.following === true, followerCount: n(row.follower_count) },
    };
  } catch {
    return { error: "Couldn’t update follow" };
  }
}

/** Businesses I follow — the id list the Following feed filters on. */
export async function fetchFollowedBusinessIds(): Promise<string[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return [];
  const { data } = await supabase
    .from("business_followers")
    .select("business_id")
    .eq("user_id", uid)
    .eq("kind", "follower");
  return (data ?? []).map((r) => s((r as Row).business_id)).filter(Boolean);
}

export async function fetchBusinessFollowers(
  businessId: string,
  limit = 100,
): Promise<BusinessFollower[]> {
  if (!supabase || !businessId || !isUuid(businessId)) return [];

  const map = (row: Row, prof: Row): BusinessFollower => ({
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
      const row = r as Row;
      return map(row, (row.profile ?? {}) as Row);
    });
  }

  const { data: plain } = await supabase
    .from("business_followers")
    .select("user_id, kind, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (!plain?.length) return [];
  const ids = [...new Set(plain.map((r) => s((r as Row).user_id)))].filter(Boolean);
  const { data: profiles } = ids.length
    ? await supabase
        .from("profiles")
        .select("id, name, handle, company, city, avatar_url")
        .in("id", ids)
    : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [s((p as Row).id), p as Row]));
  return plain.map((r) => {
    const row = r as Row;
    return map(row, byId.get(s(row.user_id)) ?? {});
  });
}

/**
 * Open (or reopen) a conversation with a business.
 *
 * Idempotent per (caller, business) so a second click returns the same thread
 * rather than splitting the history.
 */
export async function openBusinessConversation(
  businessId: string,
): Promise<{ conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Supabase is not configured" };
  if (!businessId || !isUuid(businessId)) {
    return { error: "This business isn’t synced yet" };
  }
  try {
    const { data, error } = await supabase.rpc("open_business_conversation", {
      p_business_id: businessId,
    });
    // The RPC raises for "own business" / "sign in" — surface its own wording.
    if (error) return { error: error.message.replace(/^.*?:\s*/, "") };
    const id = s(data);
    return id ? { conversationId: id } : { error: "Couldn’t open the conversation" };
  } catch {
    return { error: "Couldn’t open the conversation" };
  }
}

/** Businesses the signed-in user manages — for "Post as" and the business inbox. */
export async function fetchMyManagedBusinessIds(): Promise<string[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return [];
  const [{ data: owned }, { data: member }] = await Promise.all([
    supabase.from("businesses").select("id").eq("owner_id", uid),
    supabase
      .from("business_members")
      .select("business_id")
      .eq("user_id", uid)
      .eq("status", "active")
      .in("role", ["owner", "co_owner", "admin", "manager"]),
  ]);
  return [
    ...new Set([
      ...(owned ?? []).map((r) => s((r as Row).id)),
      ...(member ?? []).map((r) => s((r as Row).business_id)),
    ]),
  ].filter(Boolean);
}
