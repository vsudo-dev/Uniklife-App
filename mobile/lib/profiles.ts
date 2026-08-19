/* Profiles data layer — same cloud tables as web own-profile. */

import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import type { FeedPost } from "@/lib/types";
import { fetchFeedPosts } from "@/lib/feed";
import { readJourneyState, type JourneyKey } from "@/lib/uniklife";

export type PublicProfile = {
  id: string;
  handle: string;
  name: string;
  role: string;
  company: string;
  city: string;
  bio: string;
  headline: string;
  about: string;
  avatarUrl?: string;
  coverUrl?: string;
  verified: boolean;
  trust?: number;
  website?: string;
  email?: string;
  phone?: string;
  availableForWork?: boolean;
  skills: string[];
  certifications: string[];
  lookingFor: string[];
  languages: string[];
  industry?: string;
  joinedAt?: string;
  /** Uniklife programme reached, null when not enrolled. */
  uniklifeJourney: JourneyKey | null;
  uniklifeEnrolled: boolean;
};

export type ProfileBusiness = {
  id: string;
  name: string;
  slug?: string;
  category?: string;
  city?: string;
  blurb?: string;
  logoUrl?: string;
  coverUrl?: string;
  gst?: string;
  website?: string;
  phone?: string;
  email?: string;
  exporter?: boolean;
  years?: number;
  rating?: number;
  reviewCount?: number;
  isPrimary?: boolean;
};

export type ProfileProduct = {
  id: string;
  /** Routing key for /product/[key] — slug preferred, id as fallback. */
  slug: string;
  title: string;
  price: string;
  unit?: string;
  moq?: string;
  city?: string;
  imageUrl?: string;
  seller?: string;
  rating?: number;
};

export type ProfileMetrics = {
  productCount: number;
  reviewCount: number;
  rating: number | null;
  responseLabel: string;
  responseRate: number;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

type Row = Record<string, unknown>;

function asStringArray(v: unknown): string[] {
  if (Array.isArray(v)) {
    return v
      .map((x) => (typeof x === "string" ? x.trim() : String(x ?? "").trim()))
      .filter(Boolean);
  }
  if (typeof v === "string" && v.trim()) {
    try {
      const parsed = JSON.parse(v) as unknown;
      if (Array.isArray(parsed)) return asStringArray(parsed);
    } catch {
      return v
        .split(/[,;|]/)
        .map((x) => x.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "member"
  );
}

function mapProfile(r: Row): PublicProfile {
  const about = s(r.about) || s(r.bio);
  const bio = s(r.bio) || about;
  const interests = asStringArray(r.interests);
  const lookingFor = asStringArray(r.looking_for);
  const languages = asStringArray(r.languages);
  const skillsRaw = asStringArray(r.skills);
  const skills =
    skillsRaw.length > 0
      ? skillsRaw
      : Array.from(new Set([...interests, ...lookingFor])).slice(0, 16);
  const certifications = asStringArray(r.certifications);
  const trustRaw = n(r.trust_score);

  return {
    id: s(r.id),
    handle: s(r.handle) || slugify(s(r.name, "member")),
    name: s(r.name, "Member"),
    role: s(r.role),
    company: s(r.company),
    city: s(r.city),
    bio,
    headline: s(r.headline),
    about,
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    verified: r.verified === true,
    trust: trustRaw > 0 ? trustRaw : undefined,
    website: s(r.website) || undefined,
    email: s(r.email) || undefined,
    phone: s(r.phone) || undefined,
    availableForWork: r.available_for_work === true || r.available === true,
    skills,
    certifications,
    lookingFor,
    languages,
    industry: s(r.industry) || undefined,
    joinedAt: s(r.created_at) || undefined,
    uniklifeJourney: readJourneyState(r).journey,
    uniklifeEnrolled: readJourneyState(r).enrolled,
  };
}

function mapBusiness(row: Row): ProfileBusiness {
  return {
    id: s(row.id),
    name: s(row.name, "Business"),
    slug: s(row.slug) || undefined,
    category: s(row.category) || s(row.industry) || undefined,
    city: s(row.city) || undefined,
    blurb: s(row.blurb) || s(row.description) || undefined,
    logoUrl: s(row.logo_url) || undefined,
    coverUrl: s(row.cover_url) || undefined,
    gst: s(row.gst) || undefined,
    website: s(row.website) || undefined,
    phone: s(row.phone) || undefined,
    email: s(row.email) || undefined,
    exporter: row.exporter === true,
    years: n(row.years) || undefined,
    rating: n(row.rating) || undefined,
    reviewCount: n(row.review_count) || undefined,
    isPrimary: row.is_primary === true,
  };
}

/** Own tab → profile tab; others → /profile/handle|id */
export function profilePath(opts: {
  id?: string | null;
  handle?: string | null;
  selfId?: string | null;
}): string {
  if (opts.selfId && opts.id && opts.selfId === opts.id) return "/(tabs)/profile";
  const handle = (opts.handle || "").trim().replace(/^@+/, "");
  if (handle) return `/profile/${encodeURIComponent(handle)}`;
  if (opts.id && /^[0-9a-f-]{36}$/i.test(opts.id)) return `/profile/${opts.id}`;
  return "/(tabs)/home";
}

export async function fetchPublicProfile(
  key: string,
): Promise<{ profile: PublicProfile | null; error?: string }> {
  if (!supabase) return { profile: null, error: "Cloud is offline" };
  const raw = decodeURIComponent(key || "").trim().replace(/^@+/, "");
  if (!raw) return { profile: null, error: "Missing profile" };

  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data, error } = await supabase.from("profiles").select("*").eq("id", raw).maybeSingle();
    if (error) return { profile: null, error: error.message };
    if (!data) return { profile: null };
    return { profile: mapProfile(data as Row) };
  }

  const handle = raw.toLowerCase();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("handle", handle)
    .maybeSingle();
  if (error) return { profile: null, error: error.message };
  if (!data) {
    const { data: soft } = await supabase
      .from("profiles")
      .select("*")
      .ilike("handle", handle)
      .limit(1)
      .maybeSingle();
    if (soft) return { profile: mapProfile(soft as Row) };
    return { profile: null };
  }
  return { profile: mapProfile(data as Row) };
}

export async function fetchMyProfile(userId: string): Promise<PublicProfile | null> {
  if (!supabase || !userId) return null;
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  return data ? mapProfile(data as Row) : null;
}

export async function updateMyProfile(
  userId: string,
  patch: Partial<{
    name: string;
    handle: string;
    role: string;
    company: string;
    city: string;
    headline: string;
    about: string;
    phone: string;
    email: string;
    website: string;
    avatarUrl: string;
    coverUrl: string;
    skills: string[];
    certifications: string[];
    availableForWork: boolean;
    uniklifeEnrolled: boolean;
    uniklifeJourney: JourneyKey | null;
  }>,
): Promise<{ error?: string }> {
  if (!supabase || !userId) return { error: "Not signed in" };
  const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name != null) body.name = patch.name.trim();
  if (patch.handle != null) body.handle = patch.handle.trim().replace(/^@+/, "").toLowerCase();
  if (patch.role != null) body.role = patch.role.trim() || null;
  if (patch.company != null) body.company = patch.company.trim() || null;
  if (patch.city != null) body.city = patch.city.trim() || null;
  if (patch.headline != null) body.headline = patch.headline.trim() || null;
  if (patch.about != null) {
    body.about = patch.about.trim() || null;
    body.bio = patch.about.trim() || null;
  }
  if (patch.phone != null) body.phone = patch.phone.trim() || null;
  if (patch.email != null) body.email = patch.email.trim() || null;
  if (patch.website != null) {
    body.website = patch.website.trim().replace(/^https?:\/\//i, "") || null;
  }
  if (patch.avatarUrl != null) body.avatar_url = patch.avatarUrl || null;
  if (patch.coverUrl != null) body.cover_url = patch.coverUrl || null;
  if (patch.skills != null) body.skills = patch.skills;
  if (patch.certifications != null) body.certifications = patch.certifications;
  if (patch.availableForWork != null) {
    body.available_for_work = patch.availableForWork;
  }
  // undefined means "this edit did not touch Uniklife"; null means "clear the stage".
  if (patch.uniklifeEnrolled !== undefined) body.uniklife_enrolled = !!patch.uniklifeEnrolled;
  if (patch.uniklifeJourney !== undefined) body.uniklife_journey = patch.uniklifeJourney ?? null;

  const { error } = await supabase.from("profiles").update(body).eq("id", userId);
  return error ? { error: error.message } : {};
}

export async function fetchProfileBusinesses(userId: string): Promise<ProfileBusiness[]> {
  if (!supabase || !userId) return [];
  // Select * (like web) — an explicit column list broke the whole query when
  // any optional/legacy column (e.g. is_primary) was absent, silently emptying
  // the profile's Business tab. mapBusiness reads every field defensively.
  let { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("owner_id", userId)
    .limit(20);
  // Fall back to created_by when owner_id errors OR returns nothing (a business
  // may have been stamped with created_by only). Guarded so a missing
  // created_by column can't throw the profile into an empty state.
  if (error || !data?.length) {
    const alt = await supabase
      .from("businesses")
      .select("*")
      .eq("created_by", userId)
      .limit(20);
    if (!alt.error && alt.data?.length) data = alt.data;
  }
  const list = (data ?? []).map((r) => mapBusiness(r as Row));
  // Primary first (is_primary may be absent → stable order, first is primary).
  list.sort((a, b) => Number(!!b.isPrimary) - Number(!!a.isPrimary));
  return list;
}

export async function fetchProfilePostCount(userId: string): Promise<number> {
  if (!supabase || !userId) return 0;
  const { count } = await supabase
    .from("posts")
    .select("id", { count: "exact", head: true })
    .is("deleted_at", null)
    .eq("author_id", userId);
  return count ?? 0;
}

export async function fetchMyPosts(userId: string, limit = 30): Promise<FeedPost[]> {
  if (!userId) return [];
  // Reuse feed loader and filter (ensures media/reactions/polls)
  const all = await fetchFeedPosts(80);
  return all.filter((p) => p.author_id === userId || p.author?.id === userId).slice(0, limit);
}

export async function fetchConnectionCount(userId: string): Promise<number> {
  if (!supabase || !userId) return 0;
  // Real schema is requester_id / addressee_id / state (see fetchPublicProfileNetwork).
  // The old user_id/peer_id/status columns don't exist, so this always returned 0.
  try {
    const { count } = await supabase
      .from("connections")
      .select("id", { count: "exact", head: true })
      .eq("state", "connected")
      .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
    return count ?? 0;
  } catch {
    return 0;
  }
}

/** Same shape the marketplace shows: "₹1,200" or "On quote", never a bare number. */
function priceLabel(raw: unknown): string {
  const price = n(raw);
  if (price > 0) return `₹${price.toLocaleString("en-IN")}`;
  const str = s(raw);
  if (str && /₹|rs/i.test(str)) return str;
  return "On quote";
}

/**
 * The catalogue behind a profile's Products tab.
 *
 * WHY THIS WAS EMPTY FOR EVERYONE
 *
 * A product belongs to a BUSINESS, not to a person: products.business_id is the
 * only link, and it reaches a user through businesses.owner_id. This function
 * instead filtered on `owner_id` and fell back to string-matching a `seller`
 * column against the business names — and products has neither column, nor
 * `name`, `image_url`, `cover_url` or `seller_name`, all of which it also
 * selected. PostgREST rejects a select that names an unknown column, so the
 * query errored, the fallback selected the same missing columns and errored too,
 * and the function returned [] every time — for every user, on both the own and
 * the public profile, however many products the catalogue actually held.
 *
 * (It could not have rendered a price either: `s()` returns "" for a number, and
 * products.price is numeric, so every card would have read "—".)
 *
 * Columns below are the real ones. lib/marketplace.ts carries the same warning:
 * products has title/price/icon; photos live in product_media.
 */
export async function fetchProfileProducts(
  /** The profile's businesses — from fetchProfileBusinesses, which both callers already have. */
  businesses: { id: string; name?: string }[],
  opts?: {
    /**
     * Your own profile shows paused listings too, so a product you added cannot
     * appear to have vanished. A visitor sees only what is actually on offer.
     */
    includeInactive?: boolean;
    limit?: number;
  },
): Promise<ProfileProduct[]> {
  if (!supabase) return [];
  const bizIds = [...new Set(businesses.map((b) => b.id).filter(Boolean))];
  if (!bizIds.length) return [];

  let q = supabase
    .from("products")
    .select("id, slug, title, price, unit, moq, city, rating, business_id")
    .in("business_id", bizIds)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 40);
  if (!opts?.includeInactive) q = q.eq("active", true);

  const { data, error } = await q;
  if (error) return [];
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];

  // Cover photo per product — there is no image column on the table.
  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const covers = new Map<string, string>();
  if (ids.length) {
    const { data: media } = await supabase
      .from("product_media")
      .select("product_id, url, kind, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of (media ?? []) as Row[]) {
      const pid = s(m.product_id);
      const url = s(m.url);
      const kind = s(m.kind, "image");
      // First image wins; a video first in the row order is not a thumbnail.
      if (!pid || !url || covers.has(pid)) continue;
      if (kind === "image" || kind === "photo") covers.set(pid, url);
    }
  }

  const nameById = new Map(bizIds.map((id) => [id, ""] as [string, string]));
  for (const b of businesses) if (b.id) nameById.set(b.id, s(b.name));

  return rows.map((r) => {
    const id = s(r.id);
    return {
      id,
      slug: s(r.slug) || id,
      title: s(r.title, "Product"),
      price: priceLabel(r.price),
      unit: s(r.unit) || undefined,
      moq: s(r.moq) || undefined,
      city: s(r.city) || undefined,
      imageUrl: covers.get(id) || undefined,
      seller: nameById.get(s(r.business_id)) || undefined,
      rating: n(r.rating) || undefined,
    };
  });
}

export function computeProfileMetrics(input: {
  products: ProfileProduct[];
  business?: ProfileBusiness | null;
}): ProfileMetrics {
  const productCount = input.products.length;
  const reviewCount = input.business?.reviewCount ?? 0;
  const rating =
    input.business?.rating && input.business.rating > 0
      ? input.business.rating
      : productCount > 0
        ? (() => {
            const rated = input.products.filter((p) => (p.rating || 0) > 0);
            if (!rated.length) return null;
            return rated.reduce((a, p) => a + (p.rating || 0), 0) / rated.length;
          })()
        : null;
  return {
    productCount,
    reviewCount,
    rating,
    responseLabel: "—",
    responseRate: 0,
  };
}

/** Honest profile completion 0–100 (mirrors web). */
export function profileCompletion(
  profile: PublicProfile | null,
  business: ProfileBusiness | null,
  productCount: number,
): number {
  if (!profile) return 0;
  let score = 0;
  if (profile.name.trim()) score += 5;
  if (profile.handle?.trim()) score += 5;
  if (profile.avatarUrl?.trim()) score += 6;
  if (profile.coverUrl?.trim()) score += 3;
  if (profile.role.trim()) score += 4;
  if (profile.company.trim()) score += 4;
  if (profile.city.trim()) score += 4;
  if (profile.headline.trim()) score += 5;
  if (profile.about.trim().length > 40) score += 8;
  if ((profile.phone || "").trim()) score += 4;
  if ((profile.email || "").trim()) score += 4;
  if (profile.website?.trim()) score += 2;
  if (profile.skills.length >= 1) score += 4;
  if (profile.skills.length >= 3) score += 2;
  if (profile.certifications.length >= 1) score += 4;
  if (profile.certifications.length >= 2) score += 2;
  if (business?.name?.trim()) score += 5;
  if (business?.logoUrl?.trim()) score += 4;
  if (business?.coverUrl?.trim()) score += 3;
  if ((business?.blurb || "").trim().length > 20) score += 5;
  if (business?.category?.trim()) score += 3;
  if (business?.phone?.trim() || business?.email?.trim()) score += 3;
  if (productCount > 0) score += 5;
  if (business?.gst) score += 3;
  return Math.min(100, score);
}

export function trustFromProfile(
  profile: PublicProfile | null,
  business: ProfileBusiness | null,
  metrics: ProfileMetrics,
): { score: number; level: number } {
  if (profile?.trust && profile.trust > 0) {
    const score = Math.min(99, Math.round(profile.trust));
    return { score, level: Math.min(5, Math.max(1, Math.ceil(score / 20))) };
  }
  const score = Math.min(
    99,
    40 +
      (business?.gst ? 15 : 0) +
      (business?.exporter ? 8 : 0) +
      Math.min(20, metrics.reviewCount * 4) +
      Math.min(10, metrics.productCount * 2),
  );
  return { score, level: Math.min(5, Math.max(1, Math.ceil(score / 20))) };
}

/* ── Public profile network + connections (web parity) ───────────── */

export type PublicConnectionPeer = {
  id: string;
  name: string;
  handle: string;
  role?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  verified?: boolean;
};

export type ConnState = "none" | "requested" | "incoming" | "connected";

/** Connection count + sample peers (web fetchPublicProfileNetwork). */
export async function fetchPublicProfileNetwork(
  profileId: string,
  opts?: { limit?: number },
): Promise<{ connectionCount: number; peers: PublicConnectionPeer[] }> {
  const empty = { connectionCount: 0, peers: [] as PublicConnectionPeer[] };
  if (!supabase || !profileId) return empty;
  const limit = Math.min(Math.max(opts?.limit ?? 8, 1), 24);

  try {
    // Schema A: requester_id / addressee_id / state (web)
    const [asReq, asAdd] = await Promise.all([
      supabase
        .from("connections")
        .select("requester_id, addressee_id, created_at")
        .eq("state", "connected")
        .eq("requester_id", profileId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("connections")
        .select("requester_id, addressee_id, created_at")
        .eq("state", "connected")
        .eq("addressee_id", profileId)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    let edges: Row[] = [
      ...(!asReq.error && asReq.data ? (asReq.data as Row[]) : []),
      ...(!asAdd.error && asAdd.data ? (asAdd.data as Row[]) : []),
    ];

    // Schema B fallback: user_id / peer_id / status
    if (asReq.error && asAdd.error) {
      const [a, b] = await Promise.all([
        supabase
          .from("connections")
          .select("user_id, peer_id, created_at")
          .eq("status", "connected")
          .eq("user_id", profileId)
          .limit(200),
        supabase
          .from("connections")
          .select("user_id, peer_id, created_at")
          .eq("status", "connected")
          .eq("peer_id", profileId)
          .limit(200),
      ]);
      edges = [
        ...(!a.error && a.data ? (a.data as Row[]) : []),
        ...(!b.error && b.data ? (b.data as Row[]) : []),
      ];
    }

    edges.sort((x, y) => {
      const ta = Date.parse(s(x.created_at)) || 0;
      const tb = Date.parse(s(y.created_at)) || 0;
      return tb - ta;
    });

    const otherIdsAll = [
      ...new Set(
        edges
          .map((r) => {
            const req = s(r.requester_id) || s(r.user_id);
            const add = s(r.addressee_id) || s(r.peer_id);
            if (req === profileId) return add;
            if (add === profileId) return req;
            return "";
          })
          .filter((id) => id && id !== profileId),
      ),
    ];

    const connectionCount = otherIdsAll.length;
    const otherIds = otherIdsAll.slice(0, limit);
    if (!otherIds.length) return { connectionCount, peers: [] };

    const { data: people } = await supabase
      .from("profiles")
      .select("id, handle, name, role, company, city, avatar_url, verified")
      .in("id", otherIds);

    const byId = new Map((people ?? []).map((p) => [s((p as Row).id), p as Row]));
    const peers: PublicConnectionPeer[] = [];
    for (const id of otherIds) {
      const r = byId.get(id);
      if (!r) continue;
      peers.push({
        id: s(r.id),
        name: s(r.name, "Member"),
        handle: s(r.handle) || slugify(s(r.name, "member")),
        role: s(r.role) || undefined,
        company: s(r.company) || undefined,
        city: s(r.city) || undefined,
        avatarUrl: s(r.avatar_url) || undefined,
        verified: r.verified === true,
      });
    }
    return { connectionCount, peers };
  } catch {
    return empty;
  }
}

/** Live connection status between me and target (web getConnStatus). */
export async function fetchConnectionStatus(
  myId: string,
  peerId: string,
): Promise<ConnState> {
  if (!supabase || !myId || !peerId || myId === peerId) return "none";
  try {
    const { data: a } = await supabase
      .from("connections")
      .select("id, state, requester_id, addressee_id")
      .eq("requester_id", myId)
      .eq("addressee_id", peerId)
      .maybeSingle();
    if (a) {
      const st = s((a as Row).state);
      if (st === "connected") return "connected";
      if (st === "requested") return "requested";
    }
    const { data: b } = await supabase
      .from("connections")
      .select("id, state, requester_id, addressee_id")
      .eq("requester_id", peerId)
      .eq("addressee_id", myId)
      .maybeSingle();
    if (b) {
      const st = s((b as Row).state);
      if (st === "connected") return "connected";
      if (st === "requested") return "incoming";
    }
    return "none";
  } catch {
    return "none";
  }
}

export async function requestConnectionRemote(
  myId: string,
  peerId: string,
): Promise<{ state?: ConnState; error?: string }> {
  if (!supabase) return { error: "Offline" };
  if (!myId || !peerId) return { error: "Sign in to connect" };
  if (myId === peerId) return { error: "That's you" };

  // Reverse request → auto-connect
  const { data: reverse } = await supabase
    .from("connections")
    .select("id, state")
    .eq("requester_id", peerId)
    .eq("addressee_id", myId)
    .maybeSingle();
  if (reverse?.id) {
    const { error } = await supabase
      .from("connections")
      .update({ state: "connected" })
      .eq("id", reverse.id);
    if (error) return { error: error.message };
    return { state: "connected" };
  }

  const { error } = await supabase.from("connections").upsert(
    { requester_id: myId, addressee_id: peerId, state: "requested" },
    { onConflict: "requester_id,addressee_id" },
  );
  if (error) return { error: error.message };
  return { state: "requested" };
}

export async function acceptConnectionRemote(
  myId: string,
  peerId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data } = await supabase
    .from("connections")
    .select("id")
    .eq("requester_id", peerId)
    .eq("addressee_id", myId)
    .maybeSingle();
  if (data?.id) {
    const { error } = await supabase
      .from("connections")
      .update({ state: "connected" })
      .eq("id", data.id);
    return error ? { error: error.message } : {};
  }
  const { error } = await supabase.from("connections").upsert(
    { requester_id: myId, addressee_id: peerId, state: "connected" },
    { onConflict: "requester_id,addressee_id" },
  );
  return error ? { error: error.message } : {};
}

export async function revokeConnectionRemote(
  myId: string,
  peerId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const [a, b] = await Promise.all([
    supabase.from("connections").delete().eq("requester_id", myId).eq("addressee_id", peerId),
    supabase.from("connections").delete().eq("requester_id", peerId).eq("addressee_id", myId),
  ]);
  if (a.error && b.error) return { error: a.error.message };
  return {};
}

/** Open or create DM — re-export chat helper (web ensureDmConversation). */
export { ensureDmConversation } from "@/lib/chat";

/* ---------------------------------------------------------------------------
   Identity lines, said once.

   Onboarding writes `headline` by joining role, company and industry — the same
   fields every profile surface composes its own line from. Rendering both then
   prints the same sentence twice for everyone who never hand-wrote a headline,
   which is most people:

     Business Owner · ZUNAX ENERGY PRODUCTS LLP
     Business Owner · ZUNAX ENERGY PRODUCTS LLP · Manufacturing

   Comparing the strings would not catch it — they differ by one segment. So
   compare what they SAY: reduce each line to its set of words and drop any line
   whose words are already covered by another. The richer line survives, so the
   example above keeps the one that also mentions Manufacturing.

   A genuinely written headline ("Helping MSMEs export to the Gulf") shares no
   such coverage and is always kept.
--------------------------------------------------------------------------- */

/** Words of a display line, ignoring case, separators and punctuation. */
function lineWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/i)
      .filter(Boolean),
  );
}

const covers = (outer: Set<string>, inner: Set<string>) =>
  inner.size > 0 && [...inner].every((w) => outer.has(w));

/**
 * Drop lines that say nothing another line doesn't already say, keeping the
 * richer wording and the original order.
 */
export function dedupeIdentityLines(input: (string | null | undefined)[]): string[] {
  const items = input
    .map((s) => (s ?? "").trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((text) => ({ text, words: lineWords(text) }));

  const kept: typeof items = [];
  for (const item of items) {
    if (kept.some((k) => covers(k.words, item.words))) continue;
    // This line covers earlier, thinner ones — they go, it stays.
    for (let i = kept.length - 1; i >= 0; i--) {
      if (covers(item.words, kept[i].words)) kept.splice(i, 1);
    }
    kept.push(item);
  }
  return kept.map((k) => k.text);
}

/** Factual summary bullets (web buildPublicProfileSummary). */
export function buildPublicProfileSummary(
  profile: PublicProfile,
  opts?: {
    businessCount?: number;
    avgRating?: number | null;
    reviewCount?: number;
    connectionCount?: number;
  },
): string[] {
  const role = profile.role || "Business professional";
  const where = [profile.company, profile.industry, profile.city].filter(Boolean);
  const identity = where.length ? `${role} · ${where.join(" · ")}` : `${role} on Unikbiz`;

  // The headline only earns a bullet when it adds something the identity line
  // does not already carry; otherwise the summary opens by repeating itself.
  const lines: string[] = dedupeIdentityLines([identity, profile.headline]);

  if (lines.length === 1 && profile.about?.trim()) {
    const snippet = profile.about.trim().replace(/\s+/g, " ");
    lines.push(snippet.length > 140 ? `${snippet.slice(0, 137)}…` : snippet);
  }

  const signals: string[] = [];
  if (opts?.businessCount && opts.businessCount > 0) {
    signals.push(
      opts.businessCount === 1
        ? "1 business on Unikbiz"
        : `${opts.businessCount} businesses on Unikbiz`,
    );
  }
  if (opts?.avgRating != null && (opts.reviewCount ?? 0) > 0) {
    signals.push(
      `${opts.avgRating.toFixed(1)}★ avg from ${opts.reviewCount} review${opts.reviewCount === 1 ? "" : "s"}`,
    );
  }
  if (opts?.connectionCount && opts.connectionCount > 0) {
    signals.push(
      `${opts.connectionCount.toLocaleString("en-IN")} connection${opts.connectionCount === 1 ? "" : "s"}`,
    );
  }
  if (profile.availableForWork) signals.push("Open to opportunities");
  if (profile.lookingFor?.length) {
    signals.push(`Looking for: ${profile.lookingFor.slice(0, 3).join(", ")}`);
  }
  if (signals.length) lines.push(signals.join(" · "));
  return lines.slice(0, 5);
}

export function formatJoined(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
}

export function websiteHref(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

export function avgBusinessRating(businesses: ProfileBusiness[]): {
  rating: number | null;
  reviewCount: number;
} {
  let weighted = 0;
  let reviews = 0;
  for (const b of businesses) {
    const nRev = b.reviewCount || 0;
    if (nRev > 0 && (b.rating || 0) > 0) {
      weighted += (b.rating || 0) * nRev;
      reviews += nRev;
    }
  }
  if (reviews === 0) {
    const rated = businesses.filter((b) => (b.rating || 0) > 0);
    if (!rated.length) return { rating: null, reviewCount: 0 };
    const sum = rated.reduce((a, b) => a + (b.rating || 0), 0);
    return { rating: sum / rated.length, reviewCount: 0 };
  }
  return { rating: weighted / reviews, reviewCount: reviews };
}

/** All connected user ids for the "Following" feed tab (both schemas). */
export async function fetchConnectionIds(userId: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (!supabase || !userId) return out;
  try {
    const [asReq, asAdd] = await Promise.all([
      supabase.from("connections").select("addressee_id").eq("state", "connected").eq("requester_id", userId).limit(500),
      supabase.from("connections").select("requester_id").eq("state", "connected").eq("addressee_id", userId).limit(500),
    ]);
    if (!asReq.error) for (const r of asReq.data ?? []) { const id = s((r as Row).addressee_id); if (id) out.add(id); }
    if (!asAdd.error) for (const r of asAdd.data ?? []) { const id = s((r as Row).requester_id); if (id) out.add(id); }
    if (asReq.error && asAdd.error) {
      // Schema B fallback: user_id / peer_id / status
      const [a, b] = await Promise.all([
        supabase.from("connections").select("peer_id").eq("status", "connected").eq("user_id", userId).limit(500),
        supabase.from("connections").select("user_id").eq("status", "connected").eq("peer_id", userId).limit(500),
      ]);
      for (const r of a.data ?? []) { const id = s((r as Row).peer_id); if (id) out.add(id); }
      for (const r of b.data ?? []) { const id = s((r as Row).user_id); if (id) out.add(id); }
    }
  } catch {
    /* ignore — empty set */
  }
  return out;
}

/* ── People to know ───────────────────────────────────────────────── */

export type SuggestedPerson = {
  id: string;
  name: string;
  handle?: string;
  role?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
  verified: boolean;
  trust?: number;
};

/**
 * "People to know" — suggested profiles (verified / high-trust first),
 * excluding yourself and anyone you're already connected to.
 */
export async function fetchSuggestedPeople(limit = 6): Promise<SuggestedPerson[]> {
  if (!supabase) return [];
  const myId = await currentUserId();

  let q = supabase
    .from("profiles")
    .select("id, name, handle, role, company, city, avatar_url, verified, trust_score")
    .order("trust_score", { ascending: false, nullsFirst: false })
    .limit(limit + 12);
  if (myId) q = q.neq("id", myId);

  const { data, error } = await q;
  if (error || !data) return [];

  const connected = myId ? await fetchConnectionIds(myId) : new Set<string>();
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

  return (data as Row[])
    .filter((r) => {
      const id = s(r.id);
      return id && !connected.has(id) && s(r.name).trim().length > 0;
    })
    .slice(0, limit)
    .map((r) => ({
      id: s(r.id),
      name: s(r.name, "Member"),
      handle: s(r.handle) || undefined,
      role: s(r.role) || undefined,
      company: s(r.company) || undefined,
      city: s(r.city) || undefined,
      avatarUrl: s(r.avatar_url) || undefined,
      verified: r.verified === true,
      trust: n(r.trust_score) || undefined,
    }));
}

/* ── Local post bookmarks ─────────────────────────────────────────── */

const SAVE_KEY = "ub-saved-posts-v1";

export async function loadSavedPostIds(): Promise<Set<string>> {
  try {
    const { storage } = await import("@/lib/storage");
    const raw = storage.getString(SAVE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export async function toggleSavedPost(postId: string): Promise<boolean> {
  const set = await loadSavedPostIds();
  const next = !set.has(postId);
  if (next) set.add(postId);
  else set.delete(postId);
  try {
    const { storage } = await import("@/lib/storage");
    storage.setString(SAVE_KEY, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
  return next;
}
