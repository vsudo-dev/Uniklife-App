"use client";

import { parseBusinessHours } from "@/lib/business-hours";
import { slugify } from "@/lib/entities";
import type { Business } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import type { UserBusiness } from "@/lib/store";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

/** Imported businesses carry a city-centre pin, not a real address (0264). */
export function isApproximateLocation(metadata: unknown): boolean {
  return (
    !!metadata &&
    typeof metadata === "object" &&
    (metadata as Row).location_source === "city_centre"
  );
}

/** Map a Supabase `businesses` row → UI Business (real fields only). */
export function mapBusinessRow(r: Row): Business {
  const latRaw = r.lat;
  const lngRaw = r.lng;
  const lat =
    typeof latRaw === "number" && Number.isFinite(latRaw)
      ? latRaw
      : latRaw != null && latRaw !== ""
        ? Number(latRaw)
        : 0;
  const lng =
    typeof lngRaw === "number" && Number.isFinite(lngRaw)
      ? lngRaw
      : lngRaw != null && lngRaw !== ""
        ? Number(lngRaw)
        : 0;
  const hours =
    r.hours && typeof r.hours === "object" ? parseBusinessHours(r.hours) : undefined;

  return {
    id: s(r.id) || s(r.slug),
    slug: s(r.slug) || undefined,
    ownerId: s(r.owner_id) || undefined,
    name: s(r.name),
    category: s(r.category),
    city: s(r.city),
    district: s(r.district) || undefined,
    response: s(r.response_time, "—"),
    years: n(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    blurb: s(r.blurb),
    lat: Number.isFinite(lat) ? lat : 0,
    lng: Number.isFinite(lng) ? lng : 0,
    logoUrl: s(r.logo_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    address: s(r.address) || undefined,
    hours,
    phone: s(r.phone) || undefined,
    email: s(r.email) || undefined,
    website: s(r.website) || undefined,
    verified: r.verified === true || r.gst === true,
    trustScore: n(r.trust_score) || undefined,
    approximate: isApproximateLocation(r.metadata),
  };
}

export function userBusinessToBusiness(
  b: UserBusiness,
  ownerId?: string | null,
): Business | null {
  if (!b.name?.trim()) return null;
  return {
    id: b.id || b.slug || `own-${ownerId || "me"}`,
    slug: b.slug || slugify(b.name),
    ownerId: ownerId || undefined,
    name: b.name.trim(),
    category: b.category || "Business",
    city: b.city || b.address || "—",
    response: "—",
    years: b.years || 0,
    gst: !!b.gst,
    exporter: !!b.exporter,
    blurb: b.blurb || "",
    lat: typeof b.lat === "number" && Number.isFinite(b.lat) ? b.lat : 0,
    lng: typeof b.lng === "number" && Number.isFinite(b.lng) ? b.lng : 0,
    logoUrl: b.logoUrl || undefined,
    coverUrl: b.coverUrl || undefined,
    address: b.address || undefined,
    hours: b.hours,
    phone: b.phone || undefined,
    email: b.email || undefined,
    website: b.website || undefined,
    isOwn: true,
  };
}

export function businessMatchesKey(b: Business, key: string): boolean {
  const k = decodeURIComponent(key || "").trim().toLowerCase();
  if (!k) return false;
  if (b.id?.toLowerCase() === k) return true;
  if (b.slug?.toLowerCase() === k) return true;
  if (slugify(b.name) === k) return true;
  if (b.slug?.toLowerCase().startsWith(`${k}-`)) return true;
  return false;
}

/** Resolve from live store + own business (never mock seeds). */
export function findBusinessLocal(
  key: string,
  list: Business[],
  own: UserBusiness,
  ownerId?: string | null,
): Business | null {
  const raw = decodeURIComponent(key || "").trim();
  if (!raw) return null;

  // Prefer real UUID rows from the cloud list
  const fromList = list.find((b) => businessMatchesKey(b, raw));
  if (fromList) {
    const isOwn = !!(ownerId && (fromList.ownerId === ownerId || fromList.isOwn));
    return isOwn ? { ...fromList, isOwn: true } : fromList;
  }

  const ownCard = userBusinessToBusiness(own, ownerId);
  if (ownCard && businessMatchesKey(ownCard, raw)) return ownCard;
  if (ownCard && slugify(own.name) === slugify(raw)) return ownCard;

  return null;
}

/** Lightweight owner card for business contact section. */
export type BusinessOwnerPublic = {
  id: string;
  name: string;
  handle: string;
  role: string;
  company: string;
  city: string;
  avatarUrl?: string;
  verified: boolean;
  headline?: string;
};

/** Load the profile of the business owner (public fields only). */
export async function fetchBusinessOwner(
  ownerId: string | null | undefined,
): Promise<{ owner: BusinessOwnerPublic | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { owner: null, error: "Service unavailable" };
  const id = (ownerId || "").trim();
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return { owner: null };

  const { data, error } = await sb
    .from("profiles")
    .select("id, handle, name, role, company, city, avatar_url, verified, headline")
    .eq("id", id)
    .maybeSingle();

  if (error) return { owner: null, error: error.message };
  if (!data) return { owner: null };

  const r = data as Row;
  const name = s(r.name, "Member");
  return {
    owner: {
      id: s(r.id) || id,
      name,
      handle: s(r.handle) || slugify(name),
      role: s(r.role),
      company: s(r.company),
      city: s(r.city),
      avatarUrl: s(r.avatar_url) || undefined,
      verified: r.verified === true,
      headline: s(r.headline) || undefined,
    },
  };
}

/**
 * Fetch business by uuid or **current** public slug only.
 * Old slugs / name-based URLs do not resolve after a rename.
 */
export async function fetchBusinessByKey(
  key: string,
): Promise<{ business: Business | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { business: null, error: "Service unavailable" };
  const raw = decodeURIComponent(key || "").trim();
  if (!raw) return { business: null, error: "Missing business" };

  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data, error } = await sb.from("businesses").select("*").eq("id", raw).maybeSingle();
    if (error) return { business: null, error: error.message };
    if (data) return { business: mapBusinessRow(data as Row) };
    return { business: null };
  }

  const { normalizeUsername } = await import("@/lib/usernames");
  const slug = normalizeUsername(raw.replace(/^@+/, ""));
  if (!slug) return { business: null };

  const { data, error } = await sb
    .from("businesses")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) return { business: null, error: error.message };
  if (!data) return { business: null };
  return { business: mapBusinessRow(data as Row) };
}
