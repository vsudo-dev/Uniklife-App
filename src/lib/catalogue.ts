"use client";

/**
 * Business catalogue — products AND services.
 *
 * A product is priced per unit (unit/MOQ, ships). A service is an engagement:
 * pricing model (fixed/hourly/daily/monthly/custom), turnaround, delivery mode
 * and deliverables. They share the `products` table via a `kind` discriminator
 * so media, specs, enquiries, marketplace and search keep working for both.
 *
 * Listings are fetched by business_id — the workspace previously matched on the
 * seller's *name*, which silently broke whenever a business was renamed or two
 * businesses shared a name.
 */

import { supabase } from "@/lib/supabase/client";
import { purgeMediaUrls } from "@/lib/storage-cleanup";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number(v);

export type ListingKind = "product" | "service";
export type PricingModel = "fixed" | "hourly" | "daily" | "monthly" | "custom";
export type DeliveryMode = "onsite" | "remote" | "hybrid";

export type ListingMedia = {
  id: string;
  url: string;
  kind: string;
  label?: string;
  position: number;
};

export type Listing = {
  id: string;
  businessId: string;
  kind: ListingKind;
  title: string;
  slug: string;
  description: string;
  price: number | null;
  currency: string;
  active: boolean;
  createdAt: string;
  city: string;
  /** Pinned product (max 2 per business) — tops business + personal profile */
  featured: boolean;
  featuredAt?: string;
  /* product-only */
  unit: string;
  moq: string;
  /* service-only */
  pricingModel: PricingModel | null;
  duration: string;
  deliveryMode: DeliveryMode | null;
  serviceArea: string;
  deliverables: string[];
  /** Gallery (images first) from product_media */
  media: ListingMedia[];
};

export const PRODUCT_IMAGE_MAX = 4;
/** Max featured products per business (enforced in DB + client). */
export const MAX_FEATURED_PRODUCTS = 2;

function map(r: Record<string, unknown>, media: ListingMedia[] = []): Listing {
  return {
    id: s(r.id),
    businessId: s(r.business_id),
    kind: (s(r.kind, "product") as ListingKind) || "product",
    title: s(r.title),
    slug: s(r.slug),
    description: s(r.description),
    price: n(r.price),
    currency: s(r.currency, "INR"),
    active: r.active !== false,
    createdAt: s(r.created_at),
    city: s(r.city),
    featured: r.featured === true,
    featuredAt: s(r.featured_at) || undefined,
    unit: s(r.unit),
    moq: s(r.moq),
    pricingModel: (r.pricing_model ? s(r.pricing_model) : null) as PricingModel | null,
    duration: s(r.duration),
    deliveryMode: (r.delivery_mode ? s(r.delivery_mode) : null) as DeliveryMode | null,
    serviceArea: s(r.service_area),
    deliverables: Array.isArray(r.deliverables) ? (r.deliverables as unknown[]).map(String) : [],
    media,
  };
}

/** Load product_media rows for one product. */
export async function loadListingMedia(productId: string): Promise<ListingMedia[]> {
  if (!supabase || !productId) return [];
  const { data } = await supabase
    .from("product_media")
    .select("id, url, kind, label, position")
    .eq("product_id", productId)
    .order("position", { ascending: true });
  return (data ?? []).map((m) => {
    const r = m as Record<string, unknown>;
    return {
      id: s(r.id),
      url: s(r.url),
      kind: s(r.kind, "image") || "image",
      label: s(r.label) || undefined,
      position: Number(r.position) || 0,
    };
  });
}

/** Listings for a business. Omit `kind` for the combined catalogue. */
export async function loadListings(businessId: string, kind?: ListingKind): Promise<Listing[]> {
  if (!supabase || !businessId) return [];
  let q = supabase
    .from("products")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false });
  if (kind) q = q.eq("kind", kind);
  const { data } = await q;
  const rows = (data ?? []) as Record<string, unknown>[];
  if (!rows.length) return [];

  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const mediaByProduct = new Map<string, ListingMedia[]>();
  if (ids.length) {
    const { data: mediaRows } = await supabase
      .from("product_media")
      .select("id, product_id, url, kind, label, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of (mediaRows ?? []) as Record<string, unknown>[]) {
      const pid = s(m.product_id);
      const url = s(m.url);
      if (!pid || !url) continue;
      const list = mediaByProduct.get(pid) ?? [];
      list.push({
        id: s(m.id),
        url,
        kind: s(m.kind, "image") || "image",
        label: s(m.label) || undefined,
        position: Number(m.position) || 0,
      });
      mediaByProduct.set(pid, list);
    }
  }

  return rows.map((r) => map(r, mediaByProduct.get(s(r.id)) ?? []));
}

function slugify(v: string): string {
  return (
    v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "listing"
  );
}

export type ServiceInput = {
  id?: string;
  businessId: string;
  title: string;
  description?: string;
  price?: number | null;
  pricingModel?: PricingModel;
  duration?: string;
  deliveryMode?: DeliveryMode;
  serviceArea?: string;
  deliverables?: string[];
  active?: boolean;
};

/** Create or update a service listing. */
export async function saveService(input: ServiceInput): Promise<{ error?: string; id?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  if (!input.title.trim()) return { error: "Service name is required" };

  const row = {
    business_id: input.businessId,
    kind: "service" as const,
    title: input.title.trim(),
    description: input.description?.trim() || "",
    price: input.pricingModel === "custom" ? null : (input.price ?? null),
    pricing_model: input.pricingModel ?? "fixed",
    duration: input.duration?.trim() || "",
    delivery_mode: input.deliveryMode ?? "onsite",
    service_area: input.serviceArea?.trim() || "",
    deliverables: (input.deliverables ?? []).map((d) => d.trim()).filter(Boolean),
    active: input.active !== false,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase.from("products").update(row).eq("id", input.id);
    return error ? { error: error.message } : { id: input.id };
  }

  // Slug is globally unique on products — suffix to avoid collisions.
  const slug = `${slugify(input.title)}-${Math.random().toString(36).slice(2, 7)}`;
  const { data, error } = await supabase
    .from("products")
    .insert({ ...row, slug, currency: "INR" })
    .select("id")
    .single();
  if (error) return { error: error.message };
  return { id: (data as { id: string }).id };
}

export type ProductInput = {
  id?: string;
  businessId: string;
  title: string;
  description?: string;
  price?: number | null;
  unit?: string;
  moq?: string;
  city?: string;
  active?: boolean;
  featured?: boolean;
  /**
   * Desired gallery order. Items with `id` keep the row; new urls insert.
   * Rows missing from this list are deleted and purged from storage.
   */
  media?: Array<{ id?: string; url: string }>;
};

/** Create or update a product listing (+ optional media sync). */
export async function saveProduct(input: ProductInput): Promise<{ error?: string; id?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  if (!input.title.trim()) return { error: "Product title is required" };
  if (!input.businessId) return { error: "Business required" };

  if (input.featured) {
    const count = await countFeaturedProducts(input.businessId, input.id);
    if (count >= MAX_FEATURED_PRODUCTS) {
      return {
        error: `You can feature at most ${MAX_FEATURED_PRODUCTS} products. Unfeature another first.`,
      };
    }
  }

  const row: Record<string, unknown> = {
    business_id: input.businessId,
    kind: "product" as const,
    title: input.title.trim(),
    description: input.description?.trim() || "",
    price: input.price ?? null,
    unit: input.unit?.trim() || "",
    moq: input.moq?.trim() || "",
    city: input.city?.trim() || "",
    active: input.active !== false,
    icon: "box",
    updated_at: new Date().toISOString(),
  };
  if (input.featured !== undefined) {
    row.featured = !!input.featured;
    row.featured_at = input.featured ? new Date().toISOString() : null;
  }

  let productId = input.id;

  if (productId) {
    const { error } = await supabase.from("products").update(row).eq("id", productId);
    if (error) return { error: error.message };
  } else {
    const slug = `${slugify(input.title)}-${Math.random().toString(36).slice(2, 7)}`;
    const { data, error } = await supabase
      .from("products")
      .insert({ ...row, slug, currency: "INR" })
      .select("id")
      .single();
    if (error) {
      // The catalogue cap is enforced by a trigger, which surfaces here as a raw
      // Postgres 42501. Translate it so the user reads "you've used all 3
      // catalogue items" rather than a permission error.
      const { entitlementDenial } = await import("@/lib/entitlements");
      const denial = entitlementDenial(error);
      return { error: denial?.message ?? error.message };
    }
    productId = (data as { id: string }).id;
  }

  if (input.media && productId) {
    const sync = await syncProductMedia(productId, input.media);
    if (sync.error) return { error: sync.error, id: productId };
  }

  return { id: productId };
}

/**
 * Sync gallery: keep/update existing rows, insert new, delete+purge removed.
 * First image is the marketplace cover (position 0).
 */
export async function syncProductMedia(
  productId: string,
  desired: Array<{ id?: string; url: string }>,
): Promise<{ error?: string }> {
  if (!supabase || !productId) return { error: "Catalogue offline" };

  const existing = await loadListingMedia(productId);
  const desiredUrls = desired.map((d) => d.url.trim()).filter(Boolean).slice(0, PRODUCT_IMAGE_MAX);
  const keepIds = new Set(
    desired.map((d) => d.id).filter((id): id is string => !!id && /^[0-9a-f-]{36}$/i.test(id)),
  );

  // Delete removed rows + purge storage
  const toRemove = existing.filter((m) => m.id && !keepIds.has(m.id));
  if (toRemove.length) {
    const ids = toRemove.map((m) => m.id);
    const urls = toRemove.map((m) => m.url);
    const { error } = await supabase.from("product_media").delete().in("id", ids);
    if (error) return { error: error.message };
    void purgeMediaUrls(urls);
  }

  // Upsert positions / insert new
  for (let i = 0; i < desiredUrls.length; i++) {
    const item = desired[i];
    const url = desiredUrls[i];
    if (item?.id && keepIds.has(item.id)) {
      const { error } = await supabase
        .from("product_media")
        .update({ url, position: i, kind: "image" })
        .eq("id", item.id);
      if (error) return { error: error.message };
      // If URL changed on the same row, purge the previous object
      const prev = existing.find((m) => m.id === item.id);
      if (prev && prev.url && prev.url !== url) {
        void purgeMediaUrls([prev.url]);
      }
    } else {
      const { error } = await supabase.from("product_media").insert({
        product_id: productId,
        kind: "image",
        url,
        position: i,
      });
      if (error) return { error: error.message };
    }
  }

  return {};
}

/** Replace one media row URL and purge the previous object. */
export async function replaceProductMediaUrl(
  mediaId: string,
  nextUrl: string,
  previousUrl?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  const { error } = await supabase
    .from("product_media")
    .update({ url: nextUrl })
    .eq("id", mediaId);
  if (error) return { error: error.message };
  if (previousUrl && previousUrl !== nextUrl) void purgeMediaUrls([previousUrl]);
  return {};
}

/** Delete one media row + storage object. */
export async function deleteProductMedia(
  mediaId: string,
  url?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  const { error } = await supabase.from("product_media").delete().eq("id", mediaId);
  if (error) return { error: error.message };
  if (url) void purgeMediaUrls([url]);
  return {};
}

export async function deleteListing(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  // Collect media first — cascade removes rows; we still purge storage objects
  const media = await loadListingMedia(id);
  const { error } = await supabase.from("products").delete().eq("id", id);
  if (error) return { error: error.message };
  if (media.length) void purgeMediaUrls(media.map((m) => m.url));
  return {};
}

export async function setListingActive(id: string, active: boolean): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  const { error } = await supabase
    .from("products")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id);
  return error ? { error: error.message } : {};
}

export async function countFeaturedProducts(
  businessId: string,
  excludeId?: string,
): Promise<number> {
  if (!supabase || !businessId) return 0;
  let q = supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("kind", "product")
    .eq("featured", true);
  if (excludeId) q = q.neq("id", excludeId);
  const { count } = await q;
  return count ?? 0;
}

/**
 * Feature / unfeature a product. Max 2 featured products per business.
 * Services are rejected.
 */
export async function setProductFeatured(
  id: string,
  featured: boolean,
  businessId: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  if (!id || !businessId) return { error: "Missing product" };

  if (featured) {
    const n = await countFeaturedProducts(businessId, id);
    if (n >= MAX_FEATURED_PRODUCTS) {
      return {
        error: `You can feature at most ${MAX_FEATURED_PRODUCTS} products. Unfeature another first.`,
      };
    }
  }

  const { error } = await supabase
    .from("products")
    .update({
      featured,
      featured_at: featured ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("business_id", businessId)
    .eq("kind", "product");

  if (error) {
    if (/at most 2|check_violation|featured/i.test(error.message)) {
      return {
        error: `You can feature at most ${MAX_FEATURED_PRODUCTS} products. Unfeature another first.`,
      };
    }
    return { error: error.message };
  }
  return {};
}

/** Sort listings: featured products first, then by created_at desc. */
export function sortListingsFeaturedFirst(rows: Listing[]): Listing[] {
  return [...rows].sort((a, b) => {
    const af = a.kind === "product" && a.featured ? 1 : 0;
    const bf = b.kind === "product" && b.featured ? 1 : 0;
    if (bf !== af) return bf - af;
    if (af && bf) {
      const at = a.featuredAt ? Date.parse(a.featuredAt) : 0;
      const bt = b.featuredAt ? Date.parse(b.featuredAt) : 0;
      if (bt !== at) return bt - at;
    }
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
  });
}

/** Sort marketplace Product cards: featured first. */
export function sortProductsFeaturedFirst<T extends { featured?: boolean }>(
  list: T[],
): T[] {
  return [...list].sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
}

/* --------------------------------- labels --------------------------------- */

export const PRICING_LABEL: Record<PricingModel, string> = {
  fixed: "Fixed price",
  hourly: "Per hour",
  daily: "Per day",
  monthly: "Per month (retainer)",
  custom: "Custom quote",
};

export const PRICING_SUFFIX: Record<PricingModel, string> = {
  fixed: "",
  hourly: "/hr",
  daily: "/day",
  monthly: "/mo",
  custom: "",
};

export const DELIVERY_LABEL: Record<DeliveryMode, string> = {
  onsite: "On-site",
  remote: "Remote",
  hybrid: "Hybrid",
};

/** Human price for a listing — services vary by engagement model. */
export function priceLabel(l: Listing): string {
  if (l.kind === "service") {
    if (!l.pricingModel || l.pricingModel === "custom" || l.price === null) return "Custom quote";
    return `₹${Math.round(l.price).toLocaleString("en-IN")}${PRICING_SUFFIX[l.pricingModel]}`;
  }
  if (l.price === null) return "On request";
  return `₹${Math.round(l.price).toLocaleString("en-IN")}${l.unit ? ` / ${l.unit}` : ""}`;
}
