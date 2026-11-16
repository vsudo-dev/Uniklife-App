"use client";

/**
 * Server-driven reads for the business directory and map.
 *
 * The directory used to render the app store's `businesses` slice — the 60
 * OLDEST rows, hydrated at boot — so once ~4,900 members were bulk-imported,
 * none of them could be browsed, searched or pinned. Everything here asks the
 * database instead:
 *
 *  - `fetchDirectoryIndex` — every visible business, but only the handful of
 *    small columns the district/category tiles and the map need. Paged 1,000
 *    rows at a time and cached for the session, so tiles and pins cost one
 *    ~5k-row read, not one per screen.
 *  - `fetchDirectoryPage` — one page of full card rows, newest first, with the
 *    district / category / chip filters applied in SQL.
 *  - `searchDirectory` — the universal search box, via the `search_directory`
 *    RPC (0264): name, category, city, district, business phone and the
 *    owner's name + mobile in any format.
 */
import { bucketOf } from "@/lib/business-categories";
import { parseBusinessHours, type BusinessHours } from "@/lib/business-hours";
import { isApproximateLocation, mapBusinessRow } from "@/lib/businesses";
import type { Business } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import { createTtlCache } from "@/lib/ttl-cache";

type Row = Record<string, unknown>;

export const DIRECTORY_PAGE_SIZE = 30;

/** What a directory card reads — the same set live.ts hydrates, plus metadata. */
export const DIRECTORY_CARD_COLUMNS =
  "id, slug, owner_id, name, category, city, district, response_time, years, gst, exporter, blurb, lat, lng, logo_url, cover_url, address, hours, phone, email, website, verified, trust_score, status, published, created_at, metadata";

const INDEX_COLUMNS =
  "id, slug, owner_id, name, category, city, district, lat, lng, logo_url, verified, gst, exporter, hours, metadata";

/** Hard ceiling on the index read — far above today's ~5k, well below "hang". */
const INDEX_MAX_ROWS = 10_000;
const INDEX_BATCH = 1_000;

/** A business as the tiles and map pins need it — no blurb, hours or contact. */
export type DirectoryIndexRow = {
  id: string;
  slug?: string;
  ownerId?: string;
  name: string;
  category: string;
  city: string;
  district?: string;
  lat: number | null;
  lng: number | null;
  logoUrl?: string;
  verified: boolean;
  exporter: boolean;
  approximate: boolean;
  hours?: BusinessHours;
};

const s = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : null;
};

/**
 * Where a business sits, for browsing: its district, or its city when it has
 * no district yet.
 *
 * The fallback is not a convenience. `businesses.district` is filled by the
 * bulk importer and by the settings form, so a listing created any other way
 * has a city and nothing else — and district-only browsing would have made
 * those listings unreachable the moment the first business DID get a district,
 * because they would belong to no tile at all. Falling back to city means
 * every listing is always somewhere.
 *
 * For this member base the two mostly coincide: Hyderabad, Guntur, Kollam are
 * both the city somebody types and the district they are in.
 */
export function placeOf(b: { district?: string; city?: string }): string {
  return (b.district || b.city || "").trim();
}

/**
 * Only active, published listings. The same rule live.ts applied client-side;
 * here it is in the query so a page is never short because rows were dropped
 * after the fact.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function visible<Q extends { eq: any; not: any }>(q: Q): Q {
  return q.eq("status", "active").not("published", "is", false);
}

function isVisibleRow(r: Row): boolean {
  const st = s(r.status) || "active";
  return st === "active" && r.published !== false;
}

let indexPromise: Promise<DirectoryIndexRow[]> | null = null;

/** Every visible business, small columns only. Cached; `force` re-reads. */
export function fetchDirectoryIndex(force = false): Promise<DirectoryIndexRow[]> {
  if (indexPromise && !force) return indexPromise;
  const run = (async () => {
    const sb = supabase;
    if (!sb) return [];
    const out: DirectoryIndexRow[] = [];
    for (let from = 0; from < INDEX_MAX_ROWS; from += INDEX_BATCH) {
      const { data, error } = await visible(
        sb.from("businesses").select(INDEX_COLUMNS),
      )
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + INDEX_BATCH - 1);
      if (error) throw error;
      const rows = (data ?? []) as Row[];
      for (const r of rows) {
        out.push({
          id: s(r.id),
          slug: s(r.slug) || undefined,
          ownerId: s(r.owner_id) || undefined,
          name: s(r.name),
          category: s(r.category),
          city: s(r.city),
          district: s(r.district) || undefined,
          lat: num(r.lat),
          lng: num(r.lng),
          logoUrl: s(r.logo_url) || undefined,
          verified: r.verified === true || r.gst === true,
          exporter: r.exporter === true,
          approximate: isApproximateLocation(r.metadata),
          hours: r.hours && typeof r.hours === "object" ? parseBusinessHours(r.hours) : undefined,
        });
      }
      if (rows.length < INDEX_BATCH) break;
    }
    return out;
  })();
  indexPromise = run;
  // A failed read must not be cached — the next screen retries.
  run.catch(() => {
    if (indexPromise === run) indexPromise = null;
  });
  return run;
}

export type DirectoryChip = "All" | "Verified" | "Exporters" | "Mapped";

export type DirectoryPageArgs = {
  /** A place from `placeOf`, or null for everywhere. */
  place?: string | null;
  /** The exact free-text categories to include (a bucket's members). */
  categories?: string[] | null;
  chip?: DirectoryChip;
  offset: number;
  limit?: number;
};

/** PostgREST value quoting for use inside an `or=(...)` expression. */
function pgq(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** One page of full directory cards, newest first, filtered in SQL. */
export async function fetchDirectoryPage(
  args: DirectoryPageArgs,
): Promise<{ rows: Business[]; total: number | null; error?: string }> {
  const sb = supabase;
  if (!sb) return { rows: [], total: 0, error: "Service unavailable" };
  const limit = args.limit ?? DIRECTORY_PAGE_SIZE;

  let q = visible(sb.from("businesses").select(DIRECTORY_CARD_COLUMNS, { count: "exact" }));

  /* One `or` only: a place and a chip both needing OR-logic are folded into
     a single and(...) tree rather than relying on repeated `or` params. */
  const ors: string[] = [];
  if (args.place) {
    const p = pgq(args.place);
    ors.push(`or(district.eq.${p},and(district.is.null,city.eq.${p}),and(district.eq."",city.eq.${p}))`);
  }
  if (args.chip === "Verified") ors.push("or(verified.is.true,gst.is.true)");
  if (ors.length === 1) q = q.or(ors[0].slice(3, -1));
  else if (ors.length > 1) q = q.or(`and(${ors.join(",")})`);

  if (args.chip === "Exporters") q = q.eq("exporter", true);
  if (args.chip === "Mapped") q = q.not("lat", "is", null).not("lng", "is", null);
  if (args.categories) {
    if (args.categories.length === 0) return { rows: [], total: 0 };
    q = q.in("category", args.categories);
  }

  const { data, error, count } = await q
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(args.offset, args.offset + limit - 1);
  if (error) return { rows: [], total: null, error: error.message };
  return { rows: ((data ?? []) as Row[]).map(mapBusinessRow), total: count ?? null };
}

/** The universal search box — one page of `search_directory` results. */
export async function searchDirectory(
  query: string,
  offset: number,
  limit = DIRECTORY_PAGE_SIZE,
): Promise<{ rows: Business[]; hasMore: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { rows: [], hasMore: false, error: "Service unavailable" };
  const { data, error } = await sb.rpc("search_directory", {
    p_q: query,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) return { rows: [], hasMore: false, error: error.message };
  const raw = (data ?? []) as Row[];
  return {
    rows: raw.filter(isVisibleRow).map(mapBusinessRow),
    // Page fullness is judged before the visibility filter, or a page with
    // one hidden row would read as the last page.
    hasMore: raw.length >= limit,
  };
}

/** Full card row for one business — the map's side panel reads this on select. */
export async function fetchDirectoryCard(id: string): Promise<Business | null> {
  const sb = supabase;
  if (!sb || !id) return null;
  const { data } = await sb.from("businesses").select(DIRECTORY_CARD_COLUMNS).eq("id", id).maybeSingle();
  return data ? mapBusinessRow(data as Row) : null;
}

/* ------------------------------ display helpers ------------------------------ */

/**
 * "+918184839498" → "+91 81848 39498". Indian mobiles get the 5-5 grouping
 * people read them in; anything else is returned as stored.
 */
export function formatPhone(raw: string | null | undefined): string {
  const v = (raw || "").trim();
  if (!v) return "";
  const digits = v.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10 && !v.startsWith("+")) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return v;
}

/**
 * A distance a member can trust. An approximate (city-centre) pin never
 * claims precision: "~12 km", or just "In Guntur" when it is that close,
 * since a 1 km figure would only be measuring the jitter.
 */
export function distanceLabel(km: number, approximate: boolean | undefined, city?: string): string {
  if (!approximate) return `${km} km`;
  if (km < 5) return city ? `In ${city}` : "Nearby";
  return `~${km} km`;
}

/**
 * Directions that don't lie. A real pin routes to its coordinates; an
 * approximate one searches the business by name and city instead, so Google
 * can find the real place (or at least the right town) rather than sending
 * somebody to an arbitrary point near the city centre.
 */
export function directionsHref(b: {
  name: string;
  city?: string;
  lat?: number | null;
  lng?: number | null;
  approximate?: boolean;
}): string {
  const hasPoint =
    typeof b.lat === "number" && typeof b.lng === "number" && !(b.lat === 0 && b.lng === 0);
  if (!b.approximate && hasPoint) {
    return `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`;
  }
  const q = [b.name, b.city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

/* ------------------------------ browse counts ------------------------------ */

export type CountRow = { name: string; count: number };

/**
 * Real per-district listing counts (0266 `directory_district_counts`,
 * district falling back to city), biggest first. The tiles used to count the
 * loaded store slice, which is how Hyderabad read "20 businesses" with 1,261.
 */
/* Public aggregates (same for every viewer): served from a 5-minute SWR cache
   so re-opening Directory / Explore doesn't re-run the count RPCs each time. */
const countsCache = createTtlCache<CountRow[]>(5 * 60_000, 64);

export async function fetchDistrictCounts(): Promise<CountRow[]> {
  const sb = supabase;
  if (!sb) return [];
  return countsCache.get("district", async () => {
    const { data, error } = await sb.rpc("directory_district_counts");
    if (error) throw error;
    return ((data ?? []) as Row[])
      .map((r) => ({ name: s(r.district).trim(), count: Number(r.businesses) || 0 }))
      .filter((r) => r.name && r.count > 0);
  });
}

/** Raw free-text category counts, optionally within one district (0266). */
export async function fetchCategoryCounts(district: string | null): Promise<CountRow[]> {
  const sb = supabase;
  if (!sb) return [];
  return countsCache.get(`category:${district ?? ""}`, async () => {
    const { data, error } = await sb.rpc("directory_category_counts", { p_district: district });
    if (error) throw error;
    return ((data ?? []) as Row[])
      .map((r) => ({ name: s(r.category), count: Number(r.businesses) || 0 }))
      .filter((r) => r.count > 0);
  });
}

/**
 * The signed-in member's own district: their profile's, else their business's.
 * Used only to pin their tile first, so any failure just means no pin.
 */
export async function fetchOwnDistrict(userId: string | null | undefined): Promise<string | null> {
  const sb = supabase;
  if (!sb || !userId) return null;
  try {
    const { data: p } = await sb.from("profiles").select("district").eq("id", userId).maybeSingle();
    const fromProfile = s((p as Row | null)?.district).trim();
    if (fromProfile) return fromProfile;
    const { data: b } = await sb
      .from("businesses")
      .select("district, city")
      .eq("owner_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    return placeOf({ district: s((b as Row | null)?.district), city: s((b as Row | null)?.city) }) || null;
  } catch {
    return null;
  }
}
