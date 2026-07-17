"use client";

import { slugify } from "@/lib/entities";
import type { Business } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import type { UserBusiness } from "@/lib/store";

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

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
  return {
    id: s(r.id) || s(r.slug),
    slug: s(r.slug) || undefined,
    ownerId: s(r.owner_id) || undefined,
    name: s(r.name),
    category: s(r.category),
    city: s(r.city),
    rating: n(r.rating),
    reviews: n(r.review_count),
    response: s(r.response_time, "—"),
    years: n(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    blurb: s(r.blurb),
    lat: Number.isFinite(lat) ? lat : 0,
    lng: Number.isFinite(lng) ? lng : 0,
    logoUrl: s(r.logo_url) || undefined,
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
    rating: 0,
    reviews: 0,
    response: "—",
    years: b.years || 0,
    gst: !!b.gst,
    exporter: !!b.exporter,
    blurb: b.blurb || "",
    lat: typeof b.lat === "number" && Number.isFinite(b.lat) ? b.lat : 0,
    lng: typeof b.lng === "number" && Number.isFinite(b.lng) ? b.lng : 0,
    logoUrl: b.logoUrl || undefined,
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

/** Resolve a directory business from live store + own business. */
export function findBusinessLocal(
  key: string,
  list: Business[],
  own: UserBusiness,
  ownerId?: string | null,
): Business | null {
  const raw = decodeURIComponent(key || "").trim();
  if (!raw) return null;

  const fromList = list.find((b) => businessMatchesKey(b, raw));
  if (fromList) {
    const isOwn = !!(ownerId && (fromList.ownerId === ownerId || fromList.isOwn));
    return isOwn ? { ...fromList, isOwn: true } : fromList;
  }

  const ownCard = userBusinessToBusiness(own, ownerId);
  if (ownCard && businessMatchesKey(ownCard, raw)) return ownCard;

  // Own business with only name slug in link
  if (ownCard && slugify(own.name) === slugify(raw)) return ownCard;

  return null;
}

/** Fetch business by slug, uuid, or soft name slug. */
export async function fetchBusinessByKey(
  key: string,
): Promise<{ business: Business | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { business: null, error: "Supabase is not configured" };
  const raw = decodeURIComponent(key || "").trim();
  if (!raw) return { business: null, error: "Missing business" };

  // UUID
  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data, error } = await sb.from("businesses").select("*").eq("id", raw).maybeSingle();
    if (error) return { business: null, error: error.message };
    if (data) return { business: mapBusinessRow(data as Row) };
  }

  // Exact slug
  {
    const { data, error } = await sb.from("businesses").select("*").eq("slug", raw).maybeSingle();
    if (!error && data) return { business: mapBusinessRow(data as Row) };
  }

  // Prefix slug (name-abc123)
  {
    const { data } = await sb
      .from("businesses")
      .select("*")
      .ilike("slug", `${raw}%`)
      .limit(12);
    const rows = data ?? [];
    const best =
      rows.find((r) => s((r as Row).slug) === raw) ??
      rows.find((r) => s((r as Row).slug).startsWith(`${raw}-`)) ??
      null;
    if (best) return { business: mapBusinessRow(best as Row) };
  }

  // Name soft match
  const guess = raw.replace(/-/g, " ");
  const { data: byName, error } = await sb
    .from("businesses")
    .select("*")
    .ilike("name", `%${guess}%`)
    .limit(20);
  if (error) return { business: null, error: error.message };
  const hit = (byName ?? []).find((r) => {
    const b = mapBusinessRow(r as Row);
    return businessMatchesKey(b, raw) || slugify(b.name) === slugify(raw);
  });
  return { business: hit ? hit : null };
}
