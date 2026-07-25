"use client";

/**
 * Business Profiles — multi-business layer on top of the SAME `businesses`
 * table / directory / public profile structure already used by the app.
 * Personal profile stays separate.
 */

import { slugify } from "@/lib/entities";
import type { Business } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import type { PlanId } from "@/lib/plans";
import { markReferralActivated } from "@/lib/referrals";
import { getPlan } from "@/lib/plans";
import {
  applySessionBusiness,
  getState,
  type UserBusiness,
} from "@/lib/store";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

/** Short in-memory cache so workspace / switcher don't re-hit Supabase every open. */
let myBizCache: { uid: string; at: number; remote: MyBusiness[] } | null = null;
const MY_BIZ_CACHE_MS = 45_000;

export function invalidateMyBusinessesCache() {
  myBizCache = null;
}

/** Instant local resolve — no network. Used to paint workspace immediately. */
export function peekMyBusinessFromStore(
  slug: string,
  userId?: string | null,
): MyBusiness | null {
  try {
    const st = getState();
    const authId = userId || st.authUser?.id || null;
    const want = slug.trim().toLowerCase();
    if (!want) return null;

    if (st.userBusiness?.name?.trim()) {
      const mine = userBusinessToMine(st.userBusiness, authId, "owner");
      if (mine) {
        const sslug = (mine.slug || "").toLowerCase();
        if (
          sslug === want ||
          mine.id === slug ||
          sslug.startsWith(want) ||
          want.startsWith(sslug)
        ) {
          return mine;
        }
      }
    }
    for (const b of st.businesses || []) {
      if (!(b.isOwn || (authId && b.ownerId === authId))) continue;
      const mapped = directoryBusinessToMine(b, "owner");
      const sslug = (mapped.slug || "").toLowerCase();
      if (
        sslug === want ||
        mapped.id === slug ||
        sslug.startsWith(want) ||
        want.startsWith(sslug)
      ) {
        return mapped;
      }
    }
  } catch {
    /* store not ready */
  }
  return null;
}

function collectFromStore(uid: string | null | undefined): MyBusiness[] {
  const fromStore: MyBusiness[] = [];
  try {
    const st = getState();
    const authId = uid || st.authUser?.id;
    if (st.userBusiness?.name?.trim()) {
      const mine = userBusinessToMine(st.userBusiness, authId, "owner");
      if (mine) fromStore.push(mine);
    }
    for (const b of st.businesses || []) {
      if (b.isOwn || (authId && b.ownerId === authId)) {
        fromStore.push(directoryBusinessToMine(b, "owner"));
      }
    }
  } catch {
    /* store not ready */
  }
  return fromStore;
}

export type BusinessMemberRole =
  | "owner"
  | "co_owner"
  | "admin"
  | "manager"
  | "sales"
  | "marketing"
  | "finance"
  | "support"
  | "operations"
  | "warehouse"
  | "custom";

export type BusinessStatus = "draft" | "active" | "suspended" | "deleted";

export type MyBusiness = {
  id: string;
  slug: string;
  name: string;
  category: string;
  industry: string;
  businessType: string;
  city: string;
  blurb: string;
  logoUrl: string;
  coverUrl: string;
  website: string;
  phone: string;
  email: string;
  gst: boolean;
  msme: boolean;
  verified: boolean;
  trustScore: number;
  healthScore: number;
  followerCount: number;
  fanCount: number;
  rating: number;
  reviewCount: number;
  planKey: string;
  planValidUntil: string | null;
  status: BusinessStatus;
  published: boolean;
  role: BusinessMemberRole;
  customTitle?: string;
  ownerId?: string;
  years?: number;
  exporter?: boolean;
  address?: string;
};

export type BusinessQuota = {
  included: number;
  extra: number;
  used: number;
  remaining: number;
};

export type AddonPrice = {
  id: string;
  key: string;
  name: string;
  priceInr: number;
  period: string;
};

export type CreateBusinessInput = {
  name: string;
  /** Public business username (businesses.slug) — optional; auto-generated if omitted */
  slug?: string;
  businessType?: string;
  industry?: string;
  category?: string;
  city?: string;
  gst?: boolean;
  /** Structurally verified GSTIN (see lib/gst.ts) — stored only when checks pass. */
  gstin?: string;
  msme?: boolean;
  blurb?: string;
  website?: string;
  phone?: string;
  email?: string;
  logoUrl?: string;
  coverUrl?: string;
  address?: string;
  published?: boolean;
};

const ROLE_LABEL: Record<BusinessMemberRole, string> = {
  owner: "Owner",
  co_owner: "Co-owner",
  admin: "Admin",
  manager: "Manager",
  sales: "Sales",
  marketing: "Marketing",
  finance: "Finance",
  support: "Support",
  operations: "Operations",
  warehouse: "Warehouse",
  custom: "Member",
};

/**
 * Whether this role may edit the business — and therefore publish as it.
 *
 * Mirrors mobile/lib/business-profiles.ts and the DB's is_business_manager()
 * (migration 0035), which the businesses UPDATE policy and the posts business_id
 * check both use. Sales, finance, support and warehouse are members but cannot
 * speak for the company.
 */
export function canEditBusiness(role: BusinessMemberRole | string): boolean {
  return role === "owner" || role === "co_owner" || role === "admin" || role === "manager";
}

export function roleLabel(role: BusinessMemberRole | string): string {
  return ROLE_LABEL[role as BusinessMemberRole] || role;
}

export function planLabel(planKey: string): string {
  return getPlan(planKey as PlanId).name + " Plan";
}

/** Map a directory Business (main structure) → MyBusiness card. */
export function directoryBusinessToMine(
  b: Business,
  role: BusinessMemberRole = "owner",
): MyBusiness {
  return {
    id: b.id,
    slug: b.slug || slugify(b.name),
    name: b.name,
    category: b.category || "Business",
    industry: b.category || "",
    businessType: "",
    city: b.city || "",
    blurb: b.blurb || "",
    logoUrl: b.logoUrl || "",
    coverUrl: "",
    website: b.website || "",
    phone: b.phone || "",
    email: b.email || "",
    gst: !!b.gst,
    msme: false,
    verified: b.verified === true || !!b.gst,
    trustScore: b.trustScore ?? 0,
    healthScore: 0,
    followerCount: 0,
    fanCount: 0,
    rating: b.rating || 0,
    reviewCount: b.reviews || 0,
    planKey: "free",
    planValidUntil: null,
    status: "active",
    published: true,
    role,
    ownerId: b.ownerId,
    years: b.years,
    exporter: b.exporter,
    address: b.address,
  };
}

export function userBusinessToMine(
  b: UserBusiness,
  ownerId?: string | null,
  role: BusinessMemberRole = "owner",
): MyBusiness | null {
  if (!b.name?.trim()) return null;
  return {
    id: b.id || b.slug || `own-${ownerId || "me"}`,
    slug: b.slug || slugify(b.name),
    name: b.name.trim(),
    category: b.category || "Business",
    industry: b.category || "",
    businessType: "",
    city: b.city || "",
    blurb: b.blurb || "",
    logoUrl: b.logoUrl || "",
    coverUrl: b.coverUrl || "",
    website: b.website || "",
    phone: b.phone || "",
    email: b.email || "",
    gst: !!b.gst,
    msme: false,
    verified: !!b.gst,
    trustScore: 0,
    healthScore: 0,
    followerCount: 0,
    fanCount: 0,
    rating: 0,
    reviewCount: 0,
    planKey: "free",
    planValidUntil: null,
    status: "active",
    published: true,
    role,
    ownerId: ownerId || undefined,
    years: b.years,
    exporter: b.exporter,
    address: b.address,
  };
}

function mapRow(row: Record<string, unknown>, role: BusinessMemberRole): MyBusiness {
  return {
    id: s(row.id),
    slug: s(row.slug) || slugify(s(row.name)),
    name: s(row.name),
    category: s(row.category) || s(row.industry) || "Business",
    industry: s(row.industry) || s(row.category) || "",
    businessType: s(row.business_type) || "",
    city: s(row.city),
    blurb: s(row.blurb),
    logoUrl: s(row.logo_url),
    coverUrl: s(row.cover_url),
    website: s(row.website),
    phone: s(row.phone),
    email: s(row.email),
    gst: row.gst === true,
    msme: row.msme === true,
    verified: row.verified === true || row.gst === true,
    trustScore: n(row.trust_score),
    healthScore: n(row.health_score),
    followerCount: n(row.follower_count),
    fanCount: n(row.fan_count),
    rating: n(row.rating),
    reviewCount: n(row.review_count),
    planKey: s(row.plan_key, "free"),
    planValidUntil: s(row.plan_valid_until) || null,
    status: (s(row.status, "active") as BusinessStatus) || "active",
    published: row.published !== false,
    role,
    ownerId: s(row.owner_id) || undefined,
    years: n(row.years),
    exporter: row.exporter === true,
    address: s(row.address),
  };
}

function mergeById(items: MyBusiness[]): MyBusiness[] {
  const map = new Map<string, MyBusiness>();
  for (const b of items) {
    if (!b.name?.trim()) continue;
    /* Key on SLUG first. The locally-cached copy of a business and its database
       row carry different ids (the cache may hold `own-<uid>` or a stale id),
       so keying on id listed the same business twice — and the workspace could
       then pick the non-uuid copy, breaking anything that queries by
       business_id (catalogue, enquiries). Slug is the stable public identity;
       the richer row below still wins, so the real uuid survives the merge. */
    const key = (b.slug || b.id || b.name).trim().toLowerCase();
    const prev = map.get(key);
    if (!prev) {
      map.set(key, b);
      continue;
    }
    // Prefer richer row (real uuid, more fields)
    const prefer =
      (/^[0-9a-f-]{36}$/i.test(b.id) && !/^[0-9a-f-]{36}$/i.test(prev.id)) ||
      (b.logoUrl && !prev.logoUrl) ||
      (b.blurb && !prev.blurb)
        ? b
        : prev;
    map.set(key, {
      ...prev,
      ...prefer,
      role:
        prev.role === "owner" || b.role === "owner"
          ? "owner"
          : prefer.role || prev.role,
    });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Ensure owners are on business_members (idempotent, single batched write). */
async function ensureOwnerMemberships(businessIds: string[], userId: string) {
  const ids = businessIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!supabase || ids.length === 0) return;
  try {
    await supabase.from("business_members").upsert(
      ids.map((business_id) => ({
        business_id,
        user_id: userId,
        role: "owner",
        status: "active",
      })),
      { onConflict: "business_id,user_id" },
    );
  } catch {
    /* RLS / offline */
  }
}

/**
 * All businesses for the signed-in user from the MAIN businesses structure:
 * 1) store directory (isOwn / ownerId)
 * 2) store userBusiness (profile business card)
 * 3) Supabase owner_id rows (previous + new)
 * 4) business_members roles
 */
export async function listMyBusinesses(
  userId?: string | null,
  opts?: { fresh?: boolean },
): Promise<MyBusiness[]> {
  let uid = userId;
  if (!uid && supabase) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }

  const fromStore = collectFromStore(uid);

  if (!supabase || !uid) return mergeById(fromStore);

  // Serve cache instantly when still warm (workspace open / tab switches).
  if (
    !opts?.fresh &&
    myBizCache &&
    myBizCache.uid === uid &&
    Date.now() - myBizCache.at < MY_BIZ_CACHE_MS
  ) {
    return mergeById([...fromStore, ...myBizCache.remote]);
  }

  const remote: MyBusiness[] = [];

  // Parallel fetch: owned rows + memberships (was sequential — slow).
  const [ownedRes, membershipsRes] = await Promise.all([
    supabase
      .from("businesses")
      .select("*")
      .eq("owner_id", uid)
      .order("created_at", { ascending: true }),
    supabase
      .from("business_members")
      .select("business_id, role, status")
      .eq("user_id", uid)
      .eq("status", "active"),
  ]);

  if (!ownedRes.error && ownedRes.data?.length) {
    for (const row of ownedRes.data) {
      const r = row as Record<string, unknown>;
      if (s(r.status) === "deleted") continue;
      remote.push(mapRow(r, "owner"));
    }
    void ensureOwnerMemberships(
      remote.map((b) => b.id),
      uid,
    );
  }

  const memberships = membershipsRes.data;
  if (memberships?.length) {
    const ids = memberships
      .map((m) => m.business_id as string)
      .filter((id) => !remote.some((b) => b.id === id));
    if (ids.length) {
      const { data: teamBiz } = await supabase.from("businesses").select("*").in("id", ids);
      const roleById = new Map(
        memberships.map((m) => [
          m.business_id as string,
          s(m.role, "manager") as BusinessMemberRole,
        ]),
      );
      for (const row of teamBiz ?? []) {
        const r = row as Record<string, unknown>;
        if (s(r.status) === "deleted") continue;
        remote.push(mapRow(r, roleById.get(s(r.id)) || "manager"));
      }
    }
  }

  myBizCache = { uid, at: Date.now(), remote };
  return mergeById([...fromStore, ...remote]);
}

/** Resolve one business by slug/id for workspace — prefers cache / store. */
export async function resolveMyBusiness(
  slugOrId: string,
  userId?: string | null,
): Promise<MyBusiness | null> {
  const want = slugOrId.trim();
  if (!want) return null;

  const peek = peekMyBusinessFromStore(want, userId);
  const list = await listMyBusinesses(userId);
  const matches = list.filter(
    (x) =>
      x.slug === want ||
      x.id === want ||
      x.slug.toLowerCase() === want.toLowerCase() ||
      x.slug.toLowerCase().startsWith(want.toLowerCase()),
  );
  const b =
    matches.find((x) => /^[0-9a-f-]{36}$/i.test(x.id)) ??
    matches[0] ??
    peek;
  return b ?? null;
}

export async function getBusinessQuota(userId?: string | null): Promise<BusinessQuota> {
  const empty: BusinessQuota = { included: 1, extra: 0, used: 0, remaining: 1 };
  if (!supabase) return empty;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return empty;

  const { data, error } = await supabase.rpc("user_business_quota", { uid });
  if (!error && data) {
    const row = Array.isArray(data) ? data[0] : data;
    const r = row as Record<string, unknown>;
    return {
      included: n(r.included),
      extra: n(r.extra),
      used: n(r.used),
      remaining: n(r.remaining),
    };
  }

  const list = await listMyBusinesses(uid);
  const owned = list.filter((b) => b.role === "owner" || b.role === "co_owner").length;
  return { included: 1, extra: 0, used: owned, remaining: Math.max(0, 1 - owned) };
}

export async function listAddonPricing(): Promise<AddonPrice[]> {
  if (!supabase) {
    // No fabricated catalogue offline — empty until Supabase is configured.
    return [];
  }
  const { data } = await supabase
    .from("business_addon_pricing")
    .select("*")
    .eq("active", true)
    .order("sort_order");
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      key: s(row.key),
      name: s(row.name),
      priceInr: n(row.price_inr),
      period: s(row.period, "year"),
    };
  });
}

export async function createBusiness(
  input: CreateBusinessInput,
  userId?: string | null,
): Promise<{ ok: boolean; business?: MyBusiness; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return { ok: false, error: "Sign in required" };

  const name = input.name.trim();
  if (!name) return { ok: false, error: "Business name required" };

  const { data: can } = await supabase.rpc("can_create_business", { uid });
  // If RPC missing, still try insert (legacy single business may work)
  if (can === false) {
    return {
      ok: false,
      error: "Business limit reached for your plan. Upgrade or purchase an extra business slot.",
    };
  }

  const { generateBusinessSlug } = await import("@/lib/usernames");
  const slug = await generateBusinessSlug(name);

  const payload = {
    owner_id: uid,
    name,
    slug,
    category: input.category || input.industry || "Business",
    industry: input.industry || input.category || null,
    business_type: input.businessType || null,
    city: input.city || null,
    blurb: input.blurb || null,
    website: input.website || null,
    phone: input.phone || null,
    email: input.email || null,
    logo_url: input.logoUrl || null,
    cover_url: input.coverUrl || null,
    address: input.address || null,
    gst: !!input.gst,
    gstin: input.gstin || null,
    msme: !!input.msme,
    status: input.published === false ? "draft" : "active",
    published: input.published !== false,
    plan_key: "free",
    verified: !!input.gst,
  };

  const { data: row, error } = await supabase.from("businesses").insert(payload).select("*").maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!row) return { ok: false, error: "Create failed" };

  const id = s((row as { id: string }).id);
  await ensureOwnerMemberships([id], uid);
  invalidateMyBusinessesCache();
  await activateBusinessInApp(mapRow(row as Record<string, unknown>, "owner"), uid);
  // Creating a business profile is what the referral program means by "activated"
  // — it's the second, larger half of the referrer's reward (perActivatedInr).
  // No-ops when this user was never referred, or was already credited.
  void markReferralActivated();

  return { ok: true, business: mapRow(row as Record<string, unknown>, "owner") };
}

export async function updateBusiness(
  businessId: string,
  patch: Partial<CreateBusinessInput> & { status?: BusinessStatus; planKey?: string },
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.businessType !== undefined) body.business_type = patch.businessType;
  if (patch.industry !== undefined) body.industry = patch.industry;
  if (patch.category !== undefined) body.category = patch.category;
  if (patch.city !== undefined) body.city = patch.city;
  if (patch.gst !== undefined) body.gst = patch.gst;
  if (patch.msme !== undefined) body.msme = patch.msme;
  if (patch.blurb !== undefined) body.blurb = patch.blurb;
  if (patch.website !== undefined) body.website = patch.website;
  if (patch.phone !== undefined) body.phone = patch.phone;
  if (patch.email !== undefined) body.email = patch.email;
  if (patch.logoUrl !== undefined) body.logo_url = patch.logoUrl;
  if (patch.coverUrl !== undefined) body.cover_url = patch.coverUrl;
  if (patch.address !== undefined) body.address = patch.address;
  if (patch.published !== undefined) {
    body.published = patch.published;
    if (patch.published) body.status = "active";
  }
  if (patch.status !== undefined) body.status = patch.status;
  if (patch.planKey !== undefined) body.plan_key = patch.planKey;
  if (patch.slug !== undefined) {
    const { normalizeUsername, validateUsername } = await import("@/lib/usernames");
    const raw = normalizeUsername(String(patch.slug || ""));
    const v = validateUsername(raw);
    if (!v.ok) return { ok: false, error: v.error };
    body.slug = v.value;
  }

  const { error } = await supabase.from("businesses").update(body).eq("id", businessId);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Delete a business profile only (never touches the user account).
 * - soft (default): status = deleted, published = false — hidden from directory & lists
 * - hard: permanent row delete (cascade products/members); owner profile stays
 */
export async function deleteBusiness(
  businessId: string,
  opts?: { hard?: boolean },
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  if (!businessId || !/^[0-9a-f-]{36}$/i.test(businessId)) {
    return { ok: false, error: "Invalid business id" };
  }

  if (opts?.hard) {
    const { error } = await supabase.from("businesses").delete().eq("id", businessId);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabase
      .from("businesses")
      .update({
        status: "deleted",
        published: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", businessId);
    if (error) return { ok: false, error: error.message };
  }

  invalidateMyBusinessesCache();

  // Clear local session / directory card if this was the active business
  try {
    const { clearSessionBusiness } = await import("@/lib/store");
    clearSessionBusiness(businessId);
  } catch {
    try {
      if (typeof window !== "undefined") {
        const active = window.localStorage.getItem("ub-active-business");
        if (active === businessId) window.localStorage.removeItem("ub-active-business");
      }
    } catch {
      /* ignore */
    }
  }

  return { ok: true };
}

/** Push selected business into the main app store (userBusiness + directory). */
export async function activateBusinessInApp(
  business: MyBusiness,
  userId?: string | null,
): Promise<void> {
  if (typeof window !== "undefined") {
    window.localStorage.setItem("ub-active-business", business.id);
  }

  // Same shape the rest of the app already uses for "your business"
  applySessionBusiness({
    id: business.id,
    slug: business.slug,
    name: business.name,
    category: business.category || business.industry,
    city: business.city,
    blurb: business.blurb,
    years: business.years ?? 0,
    website: business.website,
    phone: business.phone,
    email: business.email,
    gst: business.gst,
    exporter: business.exporter ?? false,
    logo_url: business.logoUrl,
    cover_url: business.coverUrl,
    address: business.address,
    verified: business.verified,
    trust_score: business.trustScore,
  });

  if (!supabase) return;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid || !/^[0-9a-f-]{36}$/i.test(business.id)) return;
  try {
    await supabase.from("profiles").update({ active_business_id: business.id }).eq("id", uid);
  } catch {
    /* column may not exist yet on some envs */
  }
}

export async function getActiveBusinessId(userId?: string | null): Promise<string | null> {
  if (typeof window !== "undefined") {
    const local = window.localStorage.getItem("ub-active-business");
    if (local) return local;
  }
  const st = getState();
  if (st.userBusiness?.id) return st.userBusiness.id;
  if (!supabase) return null;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return null;
  const { data } = await supabase.from("profiles").select("active_business_id").eq("id", uid).maybeSingle();
  return s((data as { active_business_id?: string } | null)?.active_business_id) || null;
}

export async function setActiveBusinessId(
  businessId: string | null,
  userId?: string | null,
): Promise<void> {
  if (!businessId) {
    if (typeof window !== "undefined") window.localStorage.removeItem("ub-active-business");
    return;
  }
  const list = await listMyBusinesses(userId);
  const b = list.find((x) => x.id === businessId);
  if (b) await activateBusinessInApp(b, userId);
  else if (typeof window !== "undefined") {
    window.localStorage.setItem("ub-active-business", businessId);
  }
}

/**
 * Alias — “primary” is the business shown on the personal profile header.
 * Stored as profiles.active_business_id.
 */
export async function setPrimaryBusinessId(
  businessId: string,
  userId?: string | null,
): Promise<{ ok: boolean; error?: string }> {
  if (!businessId || !/^[0-9a-f-]{36}$/i.test(businessId)) {
    return { ok: false, error: "Invalid business" };
  }
  try {
    await setActiveBusinessId(businessId, userId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Businesses owned by a profile (public + self). Primary = active_business_id. */
export async function listProfileBusinesses(userId: string): Promise<{
  primary: MyBusiness | null;
  others: MyBusiness[];
  all: MyBusiness[];
  primaryId: string | null;
}> {
  const empty = { primary: null, others: [] as MyBusiness[], all: [] as MyBusiness[], primaryId: null as string | null };
  if (!userId || !supabase) return empty;

  const [{ data: rows }, { data: pref }] = await Promise.all([
    supabase
      .from("businesses")
      .select("*")
      .eq("owner_id", userId)
      .order("created_at", { ascending: true }),
    supabase.from("profiles").select("active_business_id").eq("id", userId).maybeSingle(),
  ]);

  const all = (rows ?? [])
    .map((r) => mapRow(r as Record<string, unknown>, "owner"))
    .filter((b) => b.status !== "deleted");

  const primaryId =
    s((pref as { active_business_id?: string } | null)?.active_business_id) ||
    all[0]?.id ||
    null;

  const primary = primaryId ? all.find((b) => b.id === primaryId) || all[0] || null : null;
  const others = all.filter((b) => b.id !== primary?.id);

  return { primary, others, all, primaryId: primary?.id ?? null };
}

export const WORKSPACE_NAV: {
  id: string;
  label: string;
  href: (slug: string) => string;
  group: string;
}[] = [
  { id: "dashboard", label: "Dashboard", href: (sl) => `/businesses/${sl}/workspace`, group: "Main" },
  { id: "feed", label: "Feed", href: (sl) => `/businesses/${sl}/workspace?tab=feed`, group: "Main" },
  { id: "public", label: "Public page", href: (sl) => `/business/${sl}`, group: "Main" },
  { id: "marketplace", label: "Marketplace", href: () => `/marketplace`, group: "Commerce" },
  { id: "products", label: "Products", href: (sl) => `/businesses/${sl}/workspace?tab=products`, group: "Commerce" },
  { id: "services", label: "Services", href: (sl) => `/businesses/${sl}/workspace?tab=services`, group: "Commerce" },
  { id: "catalogues", label: "Catalogues", href: (sl) => `/businesses/${sl}/workspace?tab=catalogues`, group: "Commerce" },
  { id: "crm", label: "CRM", href: (sl) => `/businesses/${sl}/workspace?tab=crm`, group: "CRM" },
  { id: "leads", label: "Leads", href: (sl) => `/businesses/${sl}/workspace?tab=leads`, group: "CRM" },
  { id: "customers", label: "Customers", href: (sl) => `/businesses/${sl}/workspace?tab=customers`, group: "CRM" },
  { id: "deals", label: "Deals", href: (sl) => `/businesses/${sl}/workspace?tab=deals`, group: "CRM" },
  { id: "orders", label: "Orders", href: (sl) => `/businesses/${sl}/workspace?tab=orders`, group: "CRM" },
  { id: "rfqs", label: "RFQs", href: (sl) => `/businesses/${sl}/workspace?tab=rfqs`, group: "CRM" },
  { id: "quotes", label: "Quotes", href: (sl) => `/businesses/${sl}/workspace?tab=quotes`, group: "CRM" },
  { id: "communities", label: "Communities", href: () => "/communities", group: "Grow" },
  { id: "events", label: "Events", href: () => "/events", group: "Grow" },
  { id: "learning", label: "Learning", href: () => "/learning", group: "Grow" },
  { id: "directory", label: "Directory", href: () => "/directory", group: "Grow" },
  { id: "analytics", label: "Analytics", href: () => "/analytics", group: "Insights" },
  { id: "ai", label: "AI Assistant", href: () => "/ai", group: "Insights" },
  { id: "documents", label: "Documents", href: (sl) => `/businesses/${sl}/workspace?tab=documents`, group: "Ops" },
  { id: "team", label: "Team", href: (sl) => `/businesses/${sl}/workspace?tab=team`, group: "Ops" },
  { id: "billing", label: "Billing", href: () => "/settings/billing", group: "Account" },
  { id: "subscription", label: "Subscription", href: (sl) => `/businesses/${sl}/workspace?tab=subscription`, group: "Account" },
  { id: "settings", label: "Edit business", href: (sl) => `/businesses/${sl}/workspace?tab=edit`, group: "Account" },
];
