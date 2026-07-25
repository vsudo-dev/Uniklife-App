/**
 * Multi-business layer — web `src/lib/business-profiles.ts` parity for RN.
 * Same `businesses` + `business_members` + `profiles.active_business_id`.
 */
import { parseBusinessHours, type BusinessHours } from "@/lib/businesses";
import { markReferralActivated } from "@/lib/referrals";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

const ACTIVE_KEY = "ub-active-business";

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
  ownerId?: string;
  years?: number;
  exporter?: boolean;
  address?: string;
  /** GST identification number (shown when `gst` is on). */
  gstin?: string;
  /** Map pin. Null when the business has never been located. */
  lat?: number | null;
  lng?: number | null;
  /** Weekly opening hours (jsonb) — drives Open-now in the directory. */
  hours?: BusinessHours;
};

export type CreateBusinessInput = {
  name: string;
  slug?: string;
  businessType?: string;
  industry?: string;
  category?: string;
  city?: string;
  gst?: boolean;
  blurb?: string;
  website?: string;
  phone?: string;
  email?: string;
  published?: boolean;
};

export type BusinessEnquiry = {
  id: string;
  productId: string | null;
  businessId: string;
  fromUserId: string;
  quantity: string;
  message: string;
  status: string;
  conversationId: string | null;
  createdAt: string;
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

const PLAN_LABEL: Record<string, string> = {
  free: "Free Plan",
  starter: "Starter Plan",
  growth: "Growth Plan",
  pro: "Pro Plan",
  business: "Business Plan",
  enterprise: "Enterprise Plan",
};

/**
 * Whether this role may edit the business record.
 *
 * Mirrors the DB's `is_business_manager()` (migration 0035), which the
 * businesses UPDATE policy uses. Roles outside this set — sales, finance,
 * support, warehouse and so on — are members but cannot write the profile, so
 * the UI must not offer them an edit form that Postgres will reject.
 */
export function canEditBusiness(role: BusinessMemberRole | string): boolean {
  return role === "owner" || role === "co_owner" || role === "admin" || role === "manager";
}

export function roleLabel(role: BusinessMemberRole | string): string {
  return ROLE_LABEL[role as BusinessMemberRole] || role;
}

export function planLabel(planKey: string): string {
  return PLAN_LABEL[planKey] || `${planKey || "Free"} Plan`;
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "business"
  );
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
    planKey: s(row.plan_key, "free") || "free",
    planValidUntil: s(row.plan_valid_until) || null,
    status: (s(row.status, "active") as BusinessStatus) || "active",
    published: row.published !== false,
    role,
    ownerId: s(row.owner_id) || undefined,
    years: n(row.years) || undefined,
    exporter: row.exporter === true,
    address: s(row.address) || undefined,
    gstin: s(row.gstin) || undefined,
    // Coordinates are nullable in the DB and 0/0 is never a real pin, so keep
    // "unset" distinct from "at the origin".
    lat: typeof row.lat === "number" && Number.isFinite(row.lat) ? row.lat : null,
    lng: typeof row.lng === "number" && Number.isFinite(row.lng) ? row.lng : null,
    hours: parseBusinessHours(row.hours),
  };
}

function mergeById(items: MyBusiness[]): MyBusiness[] {
  const map = new Map<string, MyBusiness>();
  for (const b of items) {
    if (!b.name?.trim()) continue;
    const key = (b.slug || b.id || b.name).trim().toLowerCase();
    const prev = map.get(key);
    if (!prev) {
      map.set(key, b);
      continue;
    }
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

/** All businesses the signed-in user owns or is a member of. */
export async function listMyBusinesses(userId?: string | null): Promise<MyBusiness[]> {
  if (!supabase) return [];
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return [];

  const remote: MyBusiness[] = [];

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

  return mergeById(remote);
}

export async function resolveMyBusiness(
  slugOrId: string,
  userId?: string | null,
): Promise<MyBusiness | null> {
  const want = slugOrId.trim();
  if (!want) return null;
  const list = await listMyBusinesses(userId);
  const matches = list.filter(
    (x) =>
      x.slug === want ||
      x.id === want ||
      x.slug.toLowerCase() === want.toLowerCase() ||
      x.slug.toLowerCase().startsWith(want.toLowerCase()),
  );
  return (
    matches.find((x) => /^[0-9a-f-]{36}$/i.test(x.id)) ?? matches[0] ?? null
  );
}

export async function getActiveBusinessId(userId?: string | null): Promise<string | null> {
  const stored = storage.getString(ACTIVE_KEY);
  if (stored) return stored;
  if (!supabase) return null;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return null;
  const { data } = await supabase
    .from("profiles")
    .select("active_business_id")
    .eq("id", uid)
    .maybeSingle();
  return s((data as { active_business_id?: string } | null)?.active_business_id) || null;
}

/** Switch active business (local + profiles.active_business_id). */
export async function setActiveBusinessId(
  businessId: string | null,
  userId?: string | null,
): Promise<void> {
  if (!businessId) {
    storage.remove(ACTIVE_KEY);
    return;
  }
  storage.setString(ACTIVE_KEY, businessId);
  if (!supabase) return;
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid || !/^[0-9a-f-]{36}$/i.test(businessId)) return;
  await supabase
    .from("profiles")
    .update({ active_business_id: businessId })
    .eq("id", uid);
}

export async function createBusiness(
  input: CreateBusinessInput,
  userId?: string | null,
): Promise<{ ok: boolean; business?: MyBusiness; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  let uid = userId;
  if (!uid) {
    const { data } = await supabase.auth.getUser();
    uid = data.user?.id ?? null;
  }
  if (!uid) return { ok: false, error: "Sign in required" };

  const name = input.name.trim();
  if (!name) return { ok: false, error: "Business name required" };

  const baseSlug = (input.slug?.trim() || slugify(name)).slice(0, 40);
  const slug = `${baseSlug}-${uid.slice(0, 6)}`;

  const { data, error } = await supabase
    .from("businesses")
    .insert({
      owner_id: uid,
      name,
      slug,
      category: input.category?.trim() || input.industry?.trim() || "General",
      industry: input.industry?.trim() || input.category?.trim() || null,
      business_type: input.businessType?.trim() || null,
      city: input.city?.trim() || null,
      blurb: input.blurb?.trim() || null,
      website: input.website?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      gst: input.gst === true,
      published: input.published !== false,
      status: "active",
      plan_key: "free",
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message || "Could not create business" };
  }

  const biz = mapRow(data as Record<string, unknown>, "owner");
  try {
    await supabase.from("business_members").upsert(
      {
        business_id: biz.id,
        user_id: uid,
        role: "owner",
        status: "active",
      },
      { onConflict: "business_id,user_id" },
    );
  } catch {
    /* optional */
  }
  await setActiveBusinessId(biz.id, uid);
  // Creating a business profile is the referral program's "activated" event — the
  // second, larger half of the referrer's reward. No-ops when this user was never
  // referred or was already credited.
  void markReferralActivated();
  return { ok: true, business: biz };
}

export async function updateMyBusiness(
  businessId: string,
  patch: Partial<{
    name: string;
    category: string;
    industry: string;
    businessType: string;
    city: string;
    blurb: string;
    website: string;
    phone: string;
    email: string;
    address: string;
    published: boolean;
    gst: boolean;
    gstin: string;
    msme: boolean;
    exporter: boolean;
    years: number;
    logoUrl: string;
    coverUrl: string;
    /** Map pin — pass null to clear it. */
    lat: number | null;
    lng: number | null;
    hours: BusinessHours;
  }>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  if (!/^[0-9a-f-]{36}$/i.test(businessId)) return { error: "Invalid business" };

  const body: Record<string, unknown> = {};
  if (patch.name != null) body.name = patch.name.trim();
  if (patch.category != null) body.category = patch.category.trim() || null;
  if (patch.industry != null) body.industry = patch.industry.trim() || null;
  if (patch.city != null) body.city = patch.city.trim() || null;
  if (patch.blurb != null) body.blurb = patch.blurb.trim() || null;
  if (patch.website != null) body.website = patch.website.trim() || null;
  if (patch.phone != null) body.phone = patch.phone.trim() || null;
  if (patch.email != null) body.email = patch.email.trim() || null;
  if (patch.address != null) body.address = patch.address.trim() || null;
  if (patch.businessType != null) body.business_type = patch.businessType.trim() || null;
  if (patch.published != null) body.published = patch.published;
  if (patch.gst != null) body.gst = patch.gst;
  if (patch.gstin != null) body.gstin = patch.gstin.trim().toUpperCase() || null;
  if (patch.msme != null) body.msme = patch.msme;
  if (patch.exporter != null) body.exporter = patch.exporter;
  // `years` is NOT NULL in the DB, so coerce rather than writing null.
  if (patch.years != null) {
    body.years = Number.isFinite(patch.years) ? Math.max(0, Math.round(patch.years)) : 0;
  }
  if (patch.logoUrl != null) body.logo_url = patch.logoUrl || null;
  if (patch.coverUrl != null) body.cover_url = patch.coverUrl || null;
  // Coordinates are explicitly nullable: `null` clears the pin, so the check is
  // `!== undefined` rather than the `!= null` used above.
  if (patch.lat !== undefined) body.lat = patch.lat;
  if (patch.lng !== undefined) body.lng = patch.lng;
  if (patch.hours != null) body.hours = patch.hours;

  const { error } = await supabase.from("businesses").update(body).eq("id", businessId);
  return error ? { error: error.message } : {};
}

export async function loadBusinessEnquiries(
  businessId: string,
): Promise<BusinessEnquiry[]> {
  if (!supabase || !businessId) return [];
  const { data } = await supabase
    .from("product_enquiries")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      productId: row.product_id ? s(row.product_id) : null,
      businessId: s(row.business_id),
      fromUserId: s(row.from_user_id),
      quantity: s(row.quantity),
      message: s(row.message),
      status: s(row.status, "new") || "new",
      conversationId: row.conversation_id ? s(row.conversation_id) : null,
      createdAt: s(row.created_at),
    };
  });
}

export async function loadBusinessProducts(businessId: string): Promise<
  {
    id: string;
    title: string;
    price: string;
    unit?: string;
    moq?: string;
    city?: string;
    imageUrl?: string;
  }[]
> {
  if (!supabase || !businessId) return [];
  const { data } = await supabase
    .from("products")
    .select("id, title, name, price, unit, moq, city, image_url, cover_url")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false })
    .limit(40);

  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    const price = n(row.price);
    return {
      id: s(row.id),
      title: s(row.title) || s(row.name, "Product"),
      price: price > 0 ? `₹${price.toLocaleString("en-IN")}` : s(row.price) || "On quote",
      unit: s(row.unit) || undefined,
      moq: s(row.moq) || undefined,
      city: s(row.city) || undefined,
      imageUrl: s(row.image_url) || s(row.cover_url) || undefined,
    };
  });
}

export function workspacePath(slug: string, tab?: string): string {
  if (!tab || tab === "dashboard") return `/businesses/${slug}/workspace`;
  return `/businesses/${slug}/workspace?tab=${tab}`;
}
