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

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number(v);

export type ListingKind = "product" | "service";
export type PricingModel = "fixed" | "hourly" | "daily" | "monthly" | "custom";
export type DeliveryMode = "onsite" | "remote" | "hybrid";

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
  /* product-only */
  unit: string;
  moq: string;
  /* service-only */
  pricingModel: PricingModel | null;
  duration: string;
  deliveryMode: DeliveryMode | null;
  serviceArea: string;
  deliverables: string[];
};

function map(r: Record<string, unknown>): Listing {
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
    unit: s(r.unit),
    moq: s(r.moq),
    pricingModel: (r.pricing_model ? s(r.pricing_model) : null) as PricingModel | null,
    duration: s(r.duration),
    deliveryMode: (r.delivery_mode ? s(r.delivery_mode) : null) as DeliveryMode | null,
    serviceArea: s(r.service_area),
    deliverables: Array.isArray(r.deliverables) ? (r.deliverables as unknown[]).map(String) : [],
  };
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
  return (data ?? []).map((r) => map(r as Record<string, unknown>));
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

export async function deleteListing(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  const { error } = await supabase.from("products").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

export async function setListingActive(id: string, active: boolean): Promise<{ error?: string }> {
  if (!supabase) return { error: "Catalogue offline" };
  const { error } = await supabase
    .from("products")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id);
  return error ? { error: error.message } : {};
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
