import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type DirectoryBusiness = {
  id: string;
  name: string;
  category: string;
  city: string;
  rating: number;
  reviews: number;
  response: string;
  years: number;
  gst: boolean;
  exporter: boolean;
  verified: boolean;
  blurb: string;
  lat: number;
  lng: number;
  ownerId?: string;
  slug?: string;
  logoUrl?: string;
  coverUrl?: string;
  isOwn?: boolean;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  trustScore?: number;
  industry?: string;
  businessType?: string;
  status?: string;
  published?: boolean;
  /** ISO timestamp for freshness ranking / “Updated” labels */
  updatedAt?: string;
  createdAt?: string;
};

export type DirectoryProduct = {
  id: string;
  title: string;
  price: string;
  unit: string;
  moq: string;
  seller: string;
  city: string;
  rating: number;
  businessId?: string;
  updatedAt?: string;
  imageUrl?: string;
  slug?: string;
};

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function businessPathSlug(b: Pick<DirectoryBusiness, "slug" | "name" | "id">): string {
  return b.slug || slugify(b.name) || b.id;
}

function numCoord(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v != null && v !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  }
  return 0;
}

/** Map a cloud businesses row — always prefer live columns, never mock. */
export function mapBusinessRow(r: Record<string, unknown>, myId?: string | null): DirectoryBusiness {
  const ownerId = s(r.owner_id) || undefined;
  const status = s(r.status, "active") || "active";
  const published = r.published !== false; // null/legacy → treat as visible
  return {
    id: s(r.id) || s(r.slug),
    slug: s(r.slug) || undefined,
    ownerId,
    name: s(r.name),
    category: s(r.category) || s(r.industry) || "Business",
    industry: s(r.industry) || undefined,
    businessType: s(r.business_type) || undefined,
    city: s(r.city, "—"),
    rating: n(r.rating),
    reviews: n(r.review_count),
    response: s(r.response_time, "—"),
    years: n(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    verified: r.verified === true || r.gst === true,
    blurb: s(r.blurb),
    lat: numCoord(r.lat),
    lng: numCoord(r.lng),
    logoUrl: s(r.logo_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    address: s(r.address) || undefined,
    phone: s(r.phone) || undefined,
    email: s(r.email) || undefined,
    website: s(r.website) || undefined,
    trustScore: n(r.trust_score) || n(r.health_score) || undefined,
    status,
    published,
    updatedAt: s(r.updated_at) || undefined,
    createdAt: s(r.created_at) || undefined,
    isOwn: !!(myId && ownerId && ownerId === myId),
  };
}

export function hasCoords(b: DirectoryBusiness): boolean {
  return (
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0)
  );
}

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function isVisibleInDirectory(b: DirectoryBusiness, myId?: string | null): boolean {
  if (b.status === "deleted" || b.status === "suspended") return false;
  // Owner always sees their draft / unpublished listing
  if (myId && b.ownerId === myId) return true;
  // Public directory: active + published (legacy rows without published still show)
  if (b.status === "draft") return false;
  return b.published !== false;
}

/**
 * Live directory from cloud — ordered by most recently updated first
 * so edits on web appear immediately (not buried under old high ratings).
 */
export async function fetchDirectoryBusinesses(): Promise<DirectoryBusiness[]> {
  if (!supabase) return [];
  const { data: sess } = await supabase.auth.getUser();
  const myId = sess.user?.id ?? null;

  // Prefer updated_at so tracking/edits surface as the current row
  let res = await supabase
    .from("businesses")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(200);

  if (res.error) {
    res = await supabase
      .from("businesses")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
  }

  if (res.error || !res.data) return [];

  const mapped = res.data.map((r) => mapBusinessRow(r as Record<string, unknown>, myId));
  return mapped.filter((b) => isVisibleInDirectory(b, myId));
}

/** Always hit network for a single business (no stale client cache). */
export async function fetchBusinessByKey(key: string): Promise<DirectoryBusiness | null> {
  if (!supabase || !key) return null;
  const raw = decodeURIComponent(key).trim();
  const { data: sess } = await supabase.auth.getUser();
  const myId = sess.user?.id ?? null;

  const mapOne = (row: Record<string, unknown> | null) =>
    row ? mapBusinessRow(row, myId) : null;

  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data } = await supabase.from("businesses").select("*").eq("id", raw).maybeSingle();
    if (data) return mapOne(data as Record<string, unknown>);
  }

  {
    const { data } = await supabase.from("businesses").select("*").eq("slug", raw).maybeSingle();
    if (data) return mapOne(data as Record<string, unknown>);
  }

  {
    const { data } = await supabase
      .from("businesses")
      .select("*")
      .ilike("slug", `${raw}%`)
      .order("updated_at", { ascending: false })
      .limit(12);
    const rows = data ?? [];
    const best =
      rows.find((r) => s((r as { slug?: string }).slug) === raw) ??
      rows.find((r) => s((r as { slug?: string }).slug).startsWith(`${raw}-`)) ??
      null;
    if (best) return mapOne(best as Record<string, unknown>);
  }

  const guess = raw.replace(/-/g, " ");
  const { data: byName } = await supabase
    .from("businesses")
    .select("*")
    .ilike("name", `%${guess}%`)
    .order("updated_at", { ascending: false })
    .limit(20);

  const hit = (byName ?? []).find((r) => {
    const b = mapBusinessRow(r as Record<string, unknown>, myId);
    return (
      b.id === raw ||
      b.slug === raw ||
      slugify(b.name) === slugify(raw) ||
      b.name.toLowerCase().includes(guess.toLowerCase())
    );
  });
  return hit ? mapOne(hit as Record<string, unknown>) : null;
}

export async function fetchProductsForBusiness(
  business: DirectoryBusiness,
): Promise<DirectoryProduct[]> {
  if (!supabase) return [];
  if (!/^[0-9a-f-]{36}$/i.test(business.id)) return [];

  let res = await supabase
    .from("products")
    .select("*")
    .eq("business_id", business.id)
    .order("updated_at", { ascending: false })
    .limit(40);

  if (res.error) {
    res = await supabase
      .from("products")
      .select("*")
      .eq("business_id", business.id)
      .order("created_at", { ascending: false })
      .limit(40);
  }

  const rows = (res.data ?? []) as Record<string, unknown>[];

  // Real cover photos (first image per product) — never invent media.
  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const cover = new Map<string, string>();
  if (ids.length) {
    const { data: media } = await supabase
      .from("product_media")
      .select("product_id, url, kind, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of media ?? []) {
      const row = m as Record<string, unknown>;
      const pid = s(row.product_id);
      const url = s(row.url);
      const kind = s(row.kind, "image");
      if (!pid || !url || cover.has(pid)) continue;
      if (kind && kind !== "image" && kind !== "photo") continue;
      cover.set(pid, url);
    }
  }

  return rows.map((r) => {
    const id = s(r.id);
    const price = n(r.price);
    const topCover = s(r.image_url) || s(r.cover_url) || s(r.thumbnail_url);
    return {
      id,
      title: s(r.title),
      price: price > 0 ? `₹${price.toLocaleString("en-IN")}` : "On quote",
      unit: s(r.unit) ? `/${s(r.unit)}` : "",
      moq: s(r.moq) ? `MOQ ${s(r.moq)}` : "",
      seller: business.name,
      city: s(r.city, business.city),
      rating: n(r.rating),
      businessId: s(r.business_id) || undefined,
      updatedAt: s(r.updated_at) || undefined,
      imageUrl: cover.get(id) || topCover || undefined,
      slug: s(r.slug) || undefined,
    };
  });
}

/**
 * Rank: own first, then recency (updated_at), then trust/rating.
 * Prevents old high-rated seed rows from burying freshly updated businesses.
 */
export function rankBusinesses(list: DirectoryBusiness[]): DirectoryBusiness[] {
  return [...list].sort((a, b) => {
    if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
    const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    const score = (x: DirectoryBusiness) =>
      (x.rating || 0) * 20 +
      (x.reviews || 0) * 2 +
      (x.gst ? 5 : 0) +
      (x.verified ? 3 : 0);
    return score(b) - score(a);
  });
}

export function filterDirectory(
  list: DirectoryBusiness[],
  query: string,
  filter: string,
): DirectoryBusiness[] {
  const q = query.trim().toLowerCase();
  const filtered = list.filter((b) => {
    const matchesQuery =
      !q ||
      b.name.toLowerCase().includes(q) ||
      (b.category || "").toLowerCase().includes(q) ||
      (b.industry || "").toLowerCase().includes(q) ||
      (b.city || "").toLowerCase().includes(q) ||
      (b.blurb || "").toLowerCase().includes(q) ||
      (b.address || "").toLowerCase().includes(q);
    const matchesFilter =
      filter === "All" ||
      (filter === "Verified" && (b.gst || b.verified)) ||
      (filter === "Exporters" && b.exporter) ||
      (filter === "Top rated" && b.rating >= 4.0 && b.reviews > 0) ||
      (filter === "With reviews" && b.reviews > 0) ||
      (filter === "Mapped" && hasCoords(b));
    return matchesQuery && matchesFilter;
  });
  return rankBusinesses(filtered);
}

export function relativeUpdated(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `Updated ${days}d ago`;
  return `Updated ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

export function buildMapHtml(
  pins: { id: string; name: string; lat: number; lng: number; verified?: boolean }[],
  center: { lat: number; lng: number },
): string {
  const data = JSON.stringify(pins);
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{margin:0;height:100%;background:#E8EEF6}
  .popup{font-family:system-ui,sans-serif;font-size:13px;font-weight:700}
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var pins = ${data};
  var map = L.map('map', { zoomControl: true }).setView([${center.lat}, ${center.lng}], pins.length ? 5 : 4);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);
  var bounds = [];
  pins.forEach(function(p) {
    var m = L.marker([p.lat, p.lng]).addTo(map);
    m.bindPopup('<div class="popup">' + p.name + (p.verified ? ' ✓' : '') + '</div>');
    m.on('click', function() {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', id: p.id }));
      }
    });
    bounds.push([p.lat, p.lng]);
  });
  if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40] });
  else if (bounds.length === 1) map.setView(bounds[0], 12);
</script>
</body>
</html>`;
}
