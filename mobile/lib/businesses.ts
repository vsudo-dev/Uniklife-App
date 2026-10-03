import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type DirectoryBusiness = {
  id: string;
  name: string;
  category: string;
  city: string;
  /** Administrative district — what the directory browses by. */
  district?: string;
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
  /** Parsed weekly opening hours (jsonb column) — powers Open-now on the map. */
  hours?: BusinessHours;
  /**
   * Coordinates are the city (or district) centre plus a small stable offset —
   * set by the bulk import, which carried no address (metadata.location_source
   * = "city_centre"). Distances and directions must not pretend otherwise.
   */
  approxLocation?: boolean;
};

/* ----------------------------- opening hours ----------------------------- */

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type DayHours = { open: string; close: string; closed: boolean };
export type BusinessHours = Record<DayKey, DayHours> & { note?: string };

const DAY_KEYS: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export function parseBusinessHours(raw: unknown): BusinessHours | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out = {} as BusinessHours;
  let any = false;
  for (const k of DAY_KEYS) {
    const d = o[k];
    if (d && typeof d === "object" && !Array.isArray(d)) {
      const row = d as Record<string, unknown>;
      out[k] = {
        open: typeof row.open === "string" ? row.open : "09:00",
        close: typeof row.close === "string" ? row.close : "18:00",
        closed: row.closed === true,
      };
      any = true;
    } else {
      out[k] = { open: "09:00", close: "18:00", closed: false };
    }
  }
  if (typeof o.note === "string") out.note = o.note;
  return any ? out : undefined;
}

function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map((x) => Number(x));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Whether the business is open right now (device local time). null = unknown. */
export function isOpenNow(hours?: BusinessHours | null): boolean | null {
  if (!hours) return null;
  const now = new Date();
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const day = map[now.getDay()];
  const mins = now.getHours() * 60 + now.getMinutes();
  const d = hours[day];
  if (!d || d.closed) return false;
  const open = parseHm(d.open);
  const close = parseHm(d.close);
  if (close <= open) return mins >= open || mins < close; // overnight
  return mins >= open && mins < close;
}

export function todayHoursLabel(hours?: BusinessHours | null): string {
  if (!hours) return "";
  const now = new Date();
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const d = hours[map[now.getDay()]];
  if (!d || d.closed) return "Closed today";
  return `${d.open} – ${d.close}`;
}

/* ------------------------------- pin kinds ------------------------------- */

export type PinKind =
  | "manufacturer"
  | "supplier"
  | "distributor"
  | "retailer"
  | "service"
  | "warehouse";

export const KIND_META: Record<PinKind, { label: string; color: string }> = {
  manufacturer: { label: "Manufacturer", color: "#14406E" },
  supplier: { label: "Supplier", color: "#8A6A1F" },
  distributor: { label: "Distributor", color: "#14406E" },
  retailer: { label: "Retailer", color: "#8A6A1F" },
  service: { label: "Service", color: "#14406E" },
  warehouse: { label: "Warehouse", color: "#475569" },
};

export function kindOf(cat: string): PinKind {
  const c = (cat || "").toLowerCase();
  if (/logistic|freight|warehouse|storage/.test(c)) return "warehouse";
  if (/distribut|wholesale|trader/.test(c)) return "distributor";
  if (/packag|engineer|textile|food|manufact|apparel|steel|chemical|pharma/.test(c))
    return "manufacturer";
  if (/decor|retail|store|shop|boutique/.test(c)) return "retailer";
  if (/service|consult|agency|studio|design|market|software|it\b/.test(c)) return "service";
  return "supplier";
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function businessPathSlug(b: Pick<DirectoryBusiness, "slug" | "name" | "id">): string {
  return b.slug || slugify(b.name) || b.id;
}

/** A finite number, or null for null / blank / non-numeric. */
function coordOrNull(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v == null || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

/**
 * B-11: a pin needs BOTH coordinates. Previously each side fell back to 0 on
 * its own, so a row with a lat but a null lng became a pin on longitude 0 (off
 * the coast of Africa). Now a half-missing or out-of-range pair collapses to
 * 0,0, which hasCoords() treats as "no location".
 */
function coordPair(latRaw: unknown, lngRaw: unknown): { lat: number; lng: number } {
  const lat = coordOrNull(latRaw);
  const lng = coordOrNull(lngRaw);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { lat: 0, lng: 0 };
  }
  return { lat, lng };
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
    district: s(r.district) || undefined,
    response: s(r.response_time).trim(),
    years: n(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    verified: r.verified === true || r.gst === true,
    blurb: s(r.blurb),
    ...coordPair(r.lat, r.lng),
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
    hours: parseBusinessHours(r.hours),
    approxLocation:
      s(r.location_source) === "city_centre" ||
      (!!r.metadata &&
        typeof r.metadata === "object" &&
        (r.metadata as Record<string, unknown>).location_source === "city_centre"),
    isOwn: !!(myId && ownerId && ownerId === myId),
  };
}

export function hasCoords(b: DirectoryBusiness): boolean {
  return (
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    Math.abs(b.lat) <= 90 &&
    Math.abs(b.lng) <= 180 &&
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
 * Columns a directory card needs — never `select("*")`.
 *
 * Since the bulk import there are ~5,000 businesses; full rows (metadata,
 * descriptions, every jsonb) were fetched 200 at a time, persisted to disk on
 * each refresh and re-parsed on every cold start. `location_source` is lifted
 * out of metadata so the whole jsonb never travels.
 */
export const DIRECTORY_INDEX_COLUMNS =
  "id, slug, name, category, city, district, lat, lng, logo_url, owner_id, status, published, verified, gst, exporter, hours, updated_at, location_source:metadata->>location_source";

export const DIRECTORY_CARD_COLUMNS = `${DIRECTORY_INDEX_COLUMNS}, industry, business_type, blurb, cover_url, phone, years, response_time, trust_score, created_at`;

/**
 * A small, recent slice of the live directory — for the rails on Home and
 * Explore. The directory screen itself pages through `fetchDirectoryIndex` +
 * `fetchBusinessesByIds` instead. The viewer's own listings are always merged
 * in, so `isOwn` lookups keep working with a bounded query.
 */
export async function fetchDirectoryBusinesses(limit = 60): Promise<DirectoryBusiness[]> {
  if (!supabase) return [];
  try {
    const myId = await currentUserId();
    const [recent, own] = await Promise.all([
      supabase
        .from("businesses")
        .select(DIRECTORY_CARD_COLUMNS)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(limit),
      myId
        ? supabase.from("businesses").select(DIRECTORY_CARD_COLUMNS).eq("owner_id", myId).limit(10)
        : Promise.resolve({ data: [] as unknown[] }),
    ]);
    const seen = new Set<string>();
    const out: DirectoryBusiness[] = [];
    for (const r of [...((own.data ?? []) as unknown[]), ...((recent.data ?? []) as unknown[])]) {
      const b = mapBusinessRow(r as Record<string, unknown>, myId);
      if (!b.id || seen.has(b.id) || !isVisibleInDirectory(b, myId)) continue;
      seen.add(b.id);
      out.push(b);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Every visible business, lightweight columns only, newest-first.
 *
 * Drives the district/category tile counts, the map pins and the ordering of
 * the paged list. PostgREST caps a response at 1,000 rows, so the pages are
 * requested in parallel and stitched; stops at `max`.
 */
export async function fetchDirectoryIndex(max = 20000): Promise<DirectoryBusiness[]> {
  if (!supabase) return [];
  const client = supabase;
  const myId = await currentUserId().catch(() => null);
  const PAGE = 1000;
  /* Ask how many there are first, so the directory never silently stops at a
     fixed page count as it grows (it was 5,000 with 4,908 already live) and
     never fires requests for pages that are empty. */
  let total = max;
  try {
    const { count } = await client
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null);
    if (typeof count === "number") total = Math.min(count, max);
  } catch {
    /* fall back to max */
  }
  const pages = Math.max(1, Math.ceil(total / PAGE));
  let failed = 0;
  const results = await Promise.all(
    Array.from({ length: pages }, async (_, i) => {
      try {
        const r = await client
          .from("businesses")
          .select(DIRECTORY_INDEX_COLUMNS)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
          .order("id", { ascending: true })
          .range(i * PAGE, i * PAGE + PAGE - 1);
        if (r.error) {
          failed += 1;
          return [] as unknown[];
        }
        return (r.data ?? []) as unknown[];
      } catch {
        failed += 1;
        return [] as unknown[];
      }
    }),
  );
  /* Every page failed: throw so the screen can show an error + Retry rather
     than an empty directory (useCached keeps any cached copy on screen). */
  if (failed === pages) throw new Error("Could not load the directory.");
  const seen = new Set<string>();
  const out: DirectoryBusiness[] = [];
  for (const page of results) {
    for (const r of page) {
      const b = mapBusinessRow(r as Record<string, unknown>, myId);
      if (!b.id || seen.has(b.id) || !isVisibleInDirectory(b, myId)) continue;
      seen.add(b.id);
      out.push(b);
    }
  }
  // Own listings first; the rest keep the newest-first order (sort is stable).
  return out.sort((a, b) => Number(!!b.isOwn) - Number(!!a.isOwn));
}

/** Card rows for one page of ids — order follows `ids`. */
export async function fetchBusinessesByIds(ids: string[]): Promise<DirectoryBusiness[]> {
  if (!supabase || !ids.length) return [];
  try {
    const myId = await currentUserId().catch(() => null);
    const byId = new Map<string, DirectoryBusiness>();
    for (let i = 0; i < ids.length; i += 50) {
      const { data } = await supabase
        .from("businesses")
        .select(DIRECTORY_CARD_COLUMNS)
        .in("id", ids.slice(i, i + 50));
      for (const r of (data ?? []) as unknown[]) {
        const b = mapBusinessRow(r as Record<string, unknown>, myId);
        if (b.id) byId.set(b.id, b);
      }
    }
    return ids.map((id) => byId.get(id)).filter((b): b is DirectoryBusiness => !!b);
  } catch {
    return [];
  }
}

/**
 * The one universal directory search (RPC `search_directory`, 0264): business
 * name, category, city, district, business phone, and the OWNER's name and
 * mobile — digits match in any format. Deliberately not scoped by any category
 * chip or district. Queries shorter than 2 characters return nothing.
 */
export async function searchDirectory(
  q: string,
  limit = 30,
  offset = 0,
): Promise<DirectoryBusiness[]> {
  const term = q.trim();
  if (!supabase || term.length < 2) return [];
  try {
    const myId = await currentUserId().catch(() => null);
    const { data, error } = await supabase.rpc("search_directory", {
      p_q: term,
      p_limit: limit,
      p_offset: offset,
    });
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[])
      .map((r) => mapBusinessRow(r, myId))
      .filter((b) => b.id && isVisibleInDirectory(b, myId));
  } catch {
    return [];
  }
}

/**
 * A maps link that never lies about where a business is.
 *
 * Imported listings sit on their city centre (plus a small offset) because no
 * real address came with them — routing someone to that point would send them
 * to the middle of town. For those, and for anything with no coordinates, ask
 * Maps to search "<name>, <city>" instead. Never emits `0,0`.
 */
export function directionsUrl(
  b: Pick<DirectoryBusiness, "name" | "city" | "district" | "lat" | "lng" | "approxLocation">,
): string {
  const exact =
    !b.approxLocation &&
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0);
  if (exact) return `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`;
  const place = [b.name, b.city && b.city !== "—" ? b.city : b.district].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

/** "+918184839498" → "+91 81848 39498"; anything else is returned trimmed. */
export function formatPhone(raw?: string | null): string {
  const v = (raw || "").trim();
  if (!v) return "";
  const digits = v.replace(/\D/g, "");
  const local =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 10
        ? digits
        : "";
  if (local) return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  return v;
}

/** Distance for a card/badge — approximate listings say so, or fall back to the city. */
export function distanceLabel(
  b: Pick<DirectoryBusiness, "approxLocation" | "city" | "district">,
  km: number | null,
): string {
  const place = b.city && b.city !== "—" ? b.city : b.district || "";
  if (km == null || !Number.isFinite(km) || km >= 1000) return b.approxLocation ? place : "";
  const n = km < 10 ? km.toFixed(1) : String(Math.round(km));
  if (b.approxLocation) return place ? `~${n} km · ${place}` : `~${n} km`;
  if (km < 0.05) return "";
  return `${n} km`;
}

/** Always hit network for a single business (no stale client cache). */
export async function fetchBusinessByKey(key: string): Promise<DirectoryBusiness | null> {
  if (!supabase || !key) return null;
  const raw = decodeURIComponent(key).trim();
  const myId = await currentUserId();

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

/**
 * Rank: own first, then recency (updated_at), then what was verified.
 * Prevents old high-rated seed rows from burying freshly updated businesses.
 */
export function rankBusinesses(list: DirectoryBusiness[]): DirectoryBusiness[] {
  return [...list].sort((a, b) => {
    if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
    const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    const score = (x: DirectoryBusiness) => (x.gst ? 5 : 0) + (x.verified ? 3 : 0);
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

export type MapPinLite = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: PinKind;
  color: string;
  verified: boolean;
  open: boolean | null;
  logoUrl?: string;
  city?: string;
  /** Pin sits on the city centre, not the real address. */
  approx?: boolean;
};

/**
 * Directory map page (Leaflet in a WebView) — built ONCE.
 *
 * The old page inlined every pin and was rebuilt (a full WebView reload) on
 * each search keystroke and GPS fix, and drew each pin as an image-bearing
 * divIcon with a drop-shadow. With thousands of imported businesses that was
 * thousands of composited DOM nodes, which is what ran the WebView out of
 * memory. Now pins arrive through `window.__setPins(rows)` (see
 * `mapPinsScript`), are clustered by Leaflet.markercluster, and are plain
 * dots; the logo only appears in the popup. The user dot moves through
 * `window.__setMe`. (The old stylesheet also never closed `@keyframes pulse`,
 * which swallowed the dark-mode tile rule after it.)
 *
 * Pin wire format (compact): [id, name, lat, lng, color, verified, approx, city, logo].
 */
export function buildMapHtml(
  center: { lat: number; lng: number },
  mode: "standard" | "dark",
): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" />
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css" />
<style>
  html,body,#map{margin:0;height:100%;width:100%;overflow:hidden;background:#E8EEF6}
  .leaflet-container{background:#E8EEF6}
  .dot{width:16px;height:16px;border-radius:50%;background:var(--c);border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 3px rgba(15,23,42,.45)}
  .dot.v{box-shadow:0 0 0 2px #14406E}
  .dot.sel{width:24px;height:24px;margin:-4px 0 0 -4px;border-width:3px}
  .me{width:18px;height:18px;border-radius:50%;background:#14406E;border:3px solid #fff;box-sizing:border-box;box-shadow:0 0 0 4px rgba(20,64,110,.28);position:relative}
  .me .ring{position:absolute;left:-11px;top:-11px;width:40px;height:40px;border-radius:50%;background:rgba(20,64,110,.2);animation:pulse 2s ease-out infinite}
  .dark-mode .leaflet-tile{filter:invert(100%) hue-rotate(180deg) brightness(88%) contrast(90%)}
  @keyframes pulse {
    0% { transform: scale(.4); opacity: .9; }
    100% { transform: scale(1.6); opacity: 0; }
  }
  .pop{font:13px -apple-system,system-ui,sans-serif;display:flex;gap:8px;align-items:center;min-width:150px}
  .pop img{width:32px;height:32px;border-radius:8px;object-fit:cover}
  .pop b{display:block;font-size:13px}
  .pop small{color:#64748B}
  .marker-cluster-small,.marker-cluster-medium,.marker-cluster-large{background-color:rgba(20,64,110,.25)}
  .marker-cluster-small div,.marker-cluster-medium div,.marker-cluster-large div{background-color:rgba(20,64,110,.85);color:#fff;font-weight:700}
</style>
</head>
<body class="${mode === "dark" ? "dark-mode" : ""}">
<div id="map"></div>
<script>
  /* Defined before Leaflet so a failed CDN load can still reach the app. */
  var post = function(o){ if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
</script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" onerror="post({ type: 'libfail' })"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
<script>
  window.onerror = function(msg){ post({ type: 'error', message: String(msg) }); };
  if (!window.L) post({ type: 'libfail' });
  var map = L.map('map', { zoomControl: false, attributionControl: true })
    .setView([${center.lat}, ${center.lng}], 5);
  map.attributionControl.setPrefix(false);
  /* OSM tiles (the WebView baseUrl supplies the Referer OSM requires). CARTO
     needs an API key now and watermarks keyless tiles, so dark is a CSS filter. */
  var tile = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);
  /* Many failed tiles and no successes = tiles are unreachable; tell the app once. */
  var tileErrors = 0, tileOk = 0, tileFailSent = false;
  tile.on('tileload', function(){ tileOk++; });
  tile.on('tileerror', function(){
    tileErrors++;
    if (!tileFailSent && tileErrors >= 6 && tileOk === 0) { tileFailSent = true; post({ type: 'tilefail', count: tileErrors }); }
  });
  var cluster = L.markerClusterGroup
    ? L.markerClusterGroup({ chunkedLoading: true, showCoverageOnHover: false, maxClusterRadius: 45, removeOutsideVisibleBounds: true, spiderfyOnMaxZoom: true })
    : L.layerGroup();
  map.addLayer(cluster);

  var markers = {};
  var selId = null;
  var meMarker = null;
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return ESC[c]; }); }
  function iconFor(p, sel){
    return L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8],
      html: '<div class="dot' + (p[5] ? ' v' : '') + (sel ? ' sel' : '') + '" style="--c:' + esc(p[4]) + '"></div>' });
  }
  function popupFor(p){
    var img = p[8] ? '<img src="' + esc(p[8]) + '"/>' : '';
    var sub = p[6] ? 'Approximate location' + (p[7] ? ' \\u2014 ' + esc(p[7]) : '') : esc(p[7] || '');
    return '<div class="pop">' + img + '<div><b>' + esc(p[1]) + '</b><small>' + sub + '</small></div></div>';
  }
  function bindClick(m, id){
    m.on('click', function(){ selectPin(id, false); post({ type: 'select', id: id }); });
  }

  /* Fit to where the businesses actually are, not every outlier: the 5th–95th
     percentile box of the pins. With a Delhi or Kolkata member in the list, a
     plain fitBounds zoomed out to all of India and merged 4,900 pins into one
     bubble; this lands on the Telangana/AP spread so clusters split by city. */
  var lastBounds = [];
  function fitCore(){
    var b = lastBounds;
    if (!b.length) return;
    if (b.length === 1) { map.setView(b[0], 12); return; }
    var la = b.map(function(x){ return x[0]; }).sort(function(p,q){ return p-q; });
    var ln = b.map(function(x){ return x[1]; }).sort(function(p,q){ return p-q; });
    var lo = Math.floor(b.length * 0.05), hi = Math.max(lo, Math.ceil(b.length * 0.95) - 1);
    map.fitBounds([[la[lo], ln[lo]], [la[hi], ln[hi]]], { padding: [30, 30], maxZoom: 12 });
  }
  /* Leaflet measures its box once at start; if that happens before the
     screen has its final size it draws into a strip. Re-measure on every
     size change, and let the app ask for it when the map tab is shown. */
  window.__refresh = function(refit){
    map.invalidateSize(false);
    if (refit) fitCore();
  };
  if (window.ResizeObserver) {
    new ResizeObserver(function(){ map.invalidateSize(false); }).observe(document.getElementById('map'));
  }
  window.addEventListener('resize', function(){ map.invalidateSize(false); });

  window.__setPins = function(list, fit){
    try {
      cluster.clearLayers();
      markers = {};
      var layers = [];
      var bounds = [];
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!isFinite(p[2]) || !isFinite(p[3])) continue;
        var m = L.marker([p[2], p[3]], { icon: iconFor(p, p[0] === selId) });
        m.bindPopup(popupFor(p), { closeButton: false, offset: [0, -4] });
        bindClick(m, p[0]);
        markers[p[0]] = { m: m, p: p };
        layers.push(m);
        bounds.push([p[2], p[3]]);
      }
      if (cluster.addLayers) cluster.addLayers(layers);
      else layers.forEach(function(l){ cluster.addLayer(l); });
      lastBounds = bounds;
      if (fit) fitCore();
    } catch (e) { post({ type: 'error', message: String((e && e.message) || e) }); }
  };

  window.__setMe = function(lat, lng){
    if (meMarker) { meMarker.setLatLng([lat, lng]); return; }
    meMarker = L.marker([lat, lng], {
      icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="me"><div class="ring"></div></div>' }),
      interactive: false, zIndexOffset: -100
    }).addTo(map);
  };

  function selectPin(id, fly){
    if (selId && markers[selId]) markers[selId].m.setIcon(iconFor(markers[selId].p, false));
    selId = id;
    var it = markers[id];
    if (!it) return;
    it.m.setIcon(iconFor(it.p, true));
    if (fly) {
      if (cluster.zoomToShowLayer) cluster.zoomToShowLayer(it.m, function(){ it.m.openPopup(); });
      else map.flyTo(it.m.getLatLng(), Math.max(map.getZoom(), 13), { duration: 0.45 });
    }
  }

  window.__recenter = function(lat, lng, zoom){ map.flyTo([lat, lng], zoom || 11, { duration: 0.5 }); };
  window.__setMode = function(newMode){
    if (newMode === 'dark') document.body.classList.add('dark-mode');
    else document.body.classList.remove('dark-mode');
  };
  window.__select = function(id){ selectPin(id, true); };
  post({ type: 'ready' });
</script>
</body>
</html>`;
}

/** Compact wire form for `window.__setPins` — see `buildMapHtml`. */
export function mapPinsScript(pins: MapPinLite[], fit: boolean): string {
  const rows = pins.map((p) => [
    p.id,
    p.name,
    Math.round(p.lat * 1e5) / 1e5,
    Math.round(p.lng * 1e5) / 1e5,
    p.color,
    p.verified ? 1 : 0,
    p.approx ? 1 : 0,
    p.city ?? "",
    p.logoUrl ?? "",
  ]);
  // JSON is valid JS, except U+2028/2029 inside strings on older engines.
  const json = JSON.stringify(rows).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  return `window.__setPins&&window.__setPins(${json},${fit ? "true" : "false"});true;`;
}

/**
 * Single-pin picker map for the business location editor.
 *
 * Distinct from `buildMapHtml`, which renders many read-only directory pins.
 * Here there is exactly one draggable marker: tapping the map moves it, and
 * dragging it fine-tunes the position. Both post `{ type:'pin', lat, lng }` so
 * the RN side can reverse-geocode the new spot.
 *
 * `window.__setPin(lat, lng)` lets the RN side push a pin set by GPS or address
 * search back into the map without a reload.
 */
export function buildPinPickerHtml(
  pin: { lat: number; lng: number } | null,
  mode: "standard" | "dark",
): string {
  // No pin yet → frame the whole country so the first tap is easy to aim.
  const start = pin ?? { lat: 20.5937, lng: 78.9629 };
  const zoom = pin ? 15 : 4;
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{margin:0;height:100%;width:100%}
  body{background:${mode === "dark" ? "#0C0C0E" : "#E8EEF6"}}
  .leaflet-container{background:${mode === "dark" ? "#0C0C0E" : "#E8EEF6"}}
  .pin{width:34px;height:34px;position:relative}
  .pin .dot{position:absolute;inset:0;border-radius:50% 50% 50% 0;transform:rotate(-45deg);
    background:#8A6A1F;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35)}
  .pin .hole{position:absolute;left:11px;top:11px;width:12px;height:12px;border-radius:50%;background:#fff}
  .hint{position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:500;
    font:600 12px -apple-system,system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.62);
    padding:7px 12px;border-radius:999px;pointer-events:none}
</style>
</head>
<body>
<div id="map"></div>
<div class="hint" id="hint">Tap the map to place the pin</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var TILES = {
    standard: { url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', filter:'' },
    dark: { url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', filter:'invert(100%) hue-rotate(180deg) brightness(88%) contrast(90%)' }
  };
  var map = L.map('map', { zoomControl: false, attributionControl: false })
    .setView([${start.lat}, ${start.lng}], ${zoom});
  var tile = L.tileLayer(TILES['${mode}'].url, { maxZoom: 19 }).addTo(map);
  tile.getContainer().style.filter = TILES['${mode}'].filter;
  var post = function(o){ if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  var icon = L.divIcon({ className:'', iconSize:[34,34], iconAnchor:[17,34],
    html:'<div class="pin"><div class="dot"></div><div class="hole"></div></div>' });
  var marker = ${pin ? "L.marker([" + pin.lat + "," + pin.lng + "], { icon: icon, draggable: true }).addTo(map)" : "null"};
  var hint = document.getElementById('hint');

  function hideHint(){ if (hint) hint.style.display = 'none'; }
  if (marker) hideHint();

  function bind(m){
    m.on('dragend', function(){
      var ll = m.getLatLng();
      post({ type:'pin', lat: ll.lat, lng: ll.lng });
    });
  }
  if (marker) bind(marker);

  function place(lat, lng, silent){
    if (marker) { marker.setLatLng([lat, lng]); }
    else { marker = L.marker([lat, lng], { icon: icon, draggable: true }).addTo(map); bind(marker); }
    hideHint();
    if (!silent) post({ type:'pin', lat: lat, lng: lng });
  }

  map.on('click', function(e){ place(e.latlng.lat, e.latlng.lng, false); });

  // Pushed in from RN after a GPS fix or an address search.
  window.__setPin = function(lat, lng, zoomTo){
    place(lat, lng, true);
    map.flyTo([lat, lng], zoomTo || Math.max(map.getZoom(), 15), { duration:.5 });
  };
  window.__setMode = function(m){ tile.getContainer().style.filter = TILES[m].filter; };
  post({ type:'ready' });
</script>
</body>
</html>`;
}

/* ---------------------------- directory facets ---------------------------- */

export type FacetCount = { name: string; count: number };

/**
 * Real per-district counts from the server (0266) — district, falling back to
 * city — biggest first. Empty on error so the caller can fall back to counting
 * its own index.
 */
export async function fetchDistrictCounts(): Promise<FacetCount[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc("directory_district_counts");
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[])
      .map((r) => ({ name: s(r.district).trim(), count: n(r.businesses) }))
      .filter((r) => r.name && r.count > 0);
  } catch {
    return [];
  }
}

/** Raw free-text category counts (0266), optionally within one district. */
export async function fetchCategoryCounts(district?: string | null): Promise<FacetCount[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc(
      "directory_category_counts",
      district ? { p_district: district } : {},
    );
    if (error || !Array.isArray(data)) return [];
    return (data as Record<string, unknown>[])
      .map((r) => ({ name: s(r.category).trim() || "Others", count: n(r.businesses) }))
      .filter((r) => r.count > 0);
  } catch {
    return [];
  }
}

/** The signed-in member's own district (profile), or "" — never throws. */
export async function fetchMyDistrict(): Promise<string> {
  if (!supabase) return "";
  try {
    const uid = await currentUserId();
    if (!uid) return "";
    const { data } = await supabase
      .from("profiles")
      .select("district, city")
      .eq("id", uid)
      .maybeSingle();
    const row = (data ?? {}) as Record<string, unknown>;
    return s(row.district).trim();
  } catch {
    return "";
  }
}
