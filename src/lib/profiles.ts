"use client";

import { slugify } from "@/lib/entities";
import { supabase } from "@/lib/supabase/client";
import type { TrustLevel } from "@/lib/trust";
import { readJourneyState, type JourneyKey } from "@/lib/uniklife";
import { dedupeIdentityLines } from "@/lib/identity-lines";

export { dedupeIdentityLines };

export type PublicProfile = {
  id: string;
  handle: string;
  name: string;
  role: string;
  company: string;
  city: string;
  /** Long-form about (about column preferred, then bio). */
  bio: string;
  headline: string;
  about: string;
  avatarUrl?: string;
  coverUrl?: string;
  verified: boolean;
  trust?: number;
  trustLevel?: TrustLevel;
  website?: string;
  email?: string;
  phone?: string;
  availableForWork?: boolean;
  /** Skills / interest tags (from interests / personalization). */
  skills: string[];
  /** Onboarding goals (looking_for). */
  lookingFor: string[];
  languages: string[];
  industry?: string;
  responseTime?: string;
  /** Member since (ISO). */
  joinedAt?: string;
  /** Uniklife programme reached, null when not enrolled. */
  uniklifeJourney: JourneyKey | null;
  uniklifeEnrolled: boolean;
};

export type PublicConnectionPeer = {
  id: string;
  name: string;
  handle: string;
  role: string;
  company: string;
  city: string;
  avatarUrl?: string;
  verified: boolean;
};

export type PublicProfileNetwork = {
  connectionCount: number;
  peers: PublicConnectionPeer[];
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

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

function clampTrustLevel(n: number): TrustLevel {
  if (n <= 0) return 0;
  if (n >= 6) return 6;
  return n as TrustLevel;
}

function mapProfile(r: Row): PublicProfile {
  const about = s(r.about) || s(r.bio);
  const bio = s(r.bio) || about;
  const interests = asStringArray(r.interests);
  const lookingFor = asStringArray(r.looking_for);
  const languages = asStringArray(r.languages);
  // Prefer explicit skills if present; otherwise interests / looking_for tags
  const skillsRaw = asStringArray(r.skills);
  const skills =
    skillsRaw.length > 0
      ? skillsRaw
      : Array.from(new Set([...interests, ...lookingFor])).slice(0, 16);

  const trustRaw =
    typeof r.trust_score === "number" ? r.trust_score : Number(r.trust_score);
  const trust = Number.isFinite(trustRaw) && trustRaw > 0 ? trustRaw : undefined;
  const levelRaw =
    typeof r.trust_level === "number" ? r.trust_level : Number(r.trust_level);
  const trustLevel =
    Number.isFinite(levelRaw) && levelRaw >= 0
      ? clampTrustLevel(Math.round(levelRaw))
      : undefined;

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
    trust,
    trustLevel,
    website: s(r.website) || undefined,
    email: s(r.email) || undefined,
    phone: s(r.phone) || undefined,
    availableForWork: r.available_for_work === true,
    skills: skills ?? [],
    lookingFor: lookingFor ?? [],
    languages: languages ?? [],
    industry: s(r.industry) || undefined,
    responseTime: s(r.response_time) || undefined,
    joinedAt: s(r.created_at) || undefined,
    ...(() => {
      const j = readJourneyState(r);
      return { uniklifeJourney: j.journey, uniklifeEnrolled: j.enrolled };
    })(),
  };
}

/** Path to a person's profile page (own profile → /profile).
 * Prefer current @handle — never name-slug (those freeze after username renames).
 */
export function profilePath(opts: {
  id?: string | null;
  name?: string | null;
  handle?: string | null;
  selfId?: string | null;
  selfName?: string | null;
}): string {
  const selfId = opts.selfId || null;
  if (selfId && opts.id && selfId === opts.id) return "/profile";
  const handle = (opts.handle || "").trim().replace(/^@+/, "");
  if (handle) return `/profile/${encodeURIComponent(handle)}`;
  if (opts.id && /^[0-9a-f-]{36}$/i.test(opts.id)) return `/profile/${opts.id}`;
  // No handle/id — avoid slugify(name) which creates stale raju-style URLs
  return "/explore";
}

/**
 * Load a public profile by uuid or **current** handle only.
 * Old handles / name-slugs do not resolve (after username change only the new @handle works).
 */
export async function fetchPublicProfile(
  key: string,
): Promise<{ profile: PublicProfile | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { profile: null, error: "Service unavailable" };
  const raw = decodeURIComponent(key || "").trim();
  if (!raw) return { profile: null, error: "Missing profile" };

  // UUID — always valid permanent link
  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data, error } = await sb.from("profiles").select("*").eq("id", raw).maybeSingle();
    if (error) return { profile: null, error: error.message };
    if (!data) return { profile: null };
    return { profile: mapProfile(data as Row) };
  }

  // Canonical handle only (normalized). No name-slug / fuzzy / old-alias match.
  const { normalizeUsername } = await import("@/lib/usernames");
  const handle = normalizeUsername(raw.replace(/^@+/, ""));
  if (!handle) return { profile: null };

  const { data, error } = await sb
    .from("profiles")
    .select("*")
    .eq("handle", handle)
    .maybeSingle();

  if (error) return { profile: null, error: error.message };
  if (!data) return { profile: null };
  return { profile: mapProfile(data as Row) };
}

/**
 * Connection count + a short public sample of who they are connected with.
 * Only `connected` edges; peers are other profile rows.
 */
export async function fetchPublicProfileNetwork(
  profileId: string,
  opts?: { limit?: number },
): Promise<PublicProfileNetwork> {
  const empty: PublicProfileNetwork = { connectionCount: 0, peers: [] };
  const sb = supabase;
  if (!sb || !profileId) return empty;

  const limit = Math.min(Math.max(opts?.limit ?? 8, 1), 24);

  try {
    // Two simple eq filters instead of one OR + HEAD count.
    // Avoids flaky 503s on PostgREST `or=(requester_id…,addressee_id…)` HEAD.
    const [asReq, asAdd] = await Promise.all([
      sb
        .from("connections")
        .select("requester_id, addressee_id, created_at")
        .eq("state", "connected")
        .eq("requester_id", profileId)
        .order("created_at", { ascending: false })
        .limit(200),
      sb
        .from("connections")
        .select("requester_id, addressee_id, created_at")
        .eq("state", "connected")
        .eq("addressee_id", profileId)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    // Soft-fail: if one side 503s, still use the other
    const edges = [
      ...(!asReq.error && asReq.data ? asReq.data : []),
      ...(!asAdd.error && asAdd.data ? asAdd.data : []),
    ] as Row[];

    if (asReq.error && asAdd.error) return empty;

    // Newest first across both directions
    edges.sort((a, b) => {
      const ta = Date.parse(s(a.created_at)) || 0;
      const tb = Date.parse(s(b.created_at)) || 0;
      return tb - ta;
    });

    const otherIdsAll = [
      ...new Set(
        edges
          .map((r) => {
            const req = s(r.requester_id);
            const add = s(r.addressee_id);
            if (req === profileId) return add;
            if (add === profileId) return req;
            return "";
          })
          .filter((id) => id && id !== profileId),
      ),
    ];

    const connectionCount = otherIdsAll.length;
    const otherIds = otherIdsAll.slice(0, limit);

    if (!otherIds.length) {
      return { connectionCount, peers: [] };
    }

    const { data: people } = await sb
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
        role: s(r.role),
        company: s(r.company),
        city: s(r.city),
        avatarUrl: s(r.avatar_url) || undefined,
        verified: r.verified === true,
      });
    }

    return { connectionCount, peers };
  } catch {
    return empty;
  }
}

/** Build short factual summary bullets from profile + business signals (no invented claims). */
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
  const lookingFor = profile.lookingFor ?? [];
  if (lookingFor.length > 0) {
    signals.push(`Looking for: ${lookingFor.slice(0, 3).join(", ")}`);
  }
  if (signals.length) lines.push(signals.join(" · "));

  return lines.slice(0, 4);
}

/* ------------------------------------------------------------------ */
/* Catalogue behind a profile's Products section                       */
/* ------------------------------------------------------------------ */

export type ProfileProduct = {
  id: string;
  /** Routing key for /product/[slug] — slug preferred, id as fallback. */
  slug: string;
  title: string;
  /** Display-ready: "₹12,344" or "On quote", never a bare number. */
  price: string;
  unit?: string;
  moq?: string;
  city?: string;
  imageUrl?: string;
  seller?: string;
  rating?: number;
};

function productPrice(raw: unknown): string {
  const price = Number(raw ?? 0) || 0;
  if (price > 0) return `₹${price.toLocaleString("en-IN")}`;
  const str = s(raw);
  if (str && /₹|rs/i.test(str)) return str;
  return "On quote";
}

/**
 * A profile's catalogue, read straight from the database.
 *
 * NOT from the store. `useStore(s => s.products)` holds the OLDEST 60 products on
 * the platform (live.ts orders by created_at ascending under a global limit), so
 * filtering it for one person's listings works only while the whole platform has
 * fewer than 60 — past that, a newly added product is never in the slice being
 * filtered and the owner's own profile shows a catalogue missing its newest
 * entries. A profile asks for its own rows instead.
 *
 * Products belong to a BUSINESS: products.business_id is the only link back to a
 * person, via businesses.owner_id. There is no owner_id or seller column on
 * products, and no image column either — photos come from product_media.
 */
export async function fetchProfileProducts(
  businesses: { id: string; name?: string }[],
  opts?: { includeInactive?: boolean; limit?: number },
): Promise<ProfileProduct[]> {
  const sb = supabase;
  if (!sb) return [];
  const bizIds = [...new Set(businesses.map((b) => b.id).filter(Boolean))];
  if (!bizIds.length) return [];

  let q = sb
    .from("products")
    .select("id, slug, title, price, unit, moq, city, rating, business_id")
    .in("business_id", bizIds)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(opts?.limit ?? 40);
  // A visitor sees only what is on offer; your own profile also shows paused
  // listings, so a product you added cannot appear to have vanished.
  if (!opts?.includeInactive) q = q.eq("active", true);

  const { data, error } = await q;
  if (error) return [];
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];

  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const covers = new Map<string, string>();
  if (ids.length) {
    const { data: media } = await sb
      .from("product_media")
      .select("product_id, url, kind, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of (media ?? []) as Row[]) {
      const pid = s(m.product_id);
      const url = s(m.url);
      const kind = s(m.kind, "image");
      // First image wins — a video leading the row order is not a thumbnail.
      if (!pid || !url || covers.has(pid)) continue;
      if (kind === "image" || kind === "photo") covers.set(pid, url);
    }
  }

  const nameById = new Map<string, string>();
  for (const b of businesses) if (b.id) nameById.set(b.id, s(b.name));

  return rows.map((r) => {
    const id = s(r.id);
    return {
      id,
      slug: s(r.slug) || id,
      title: s(r.title, "Product"),
      price: productPrice(r.price),
      unit: s(r.unit) || undefined,
      moq: s(r.moq) || undefined,
      city: s(r.city) || undefined,
      imageUrl: covers.get(id) || undefined,
      seller: nameById.get(s(r.business_id)) || undefined,
      rating: Number(r.rating ?? 0) || undefined,
    };
  });
}
