"use client";

/**
 * Public auth-page showcase — real counts + hub cards from Supabase only.
 * No marketing placeholders. Empty/zero values stay zero (UI shows honest zeros).
 */

import { supabase } from "@/lib/supabase/client";

export type AuthStat = {
  key: "businesses" | "members" | "cities" | "communities";
  label: string;
  value: number;
};

export type AuthHubCard = {
  /** Stable map hub id (delhi, mumbai, …) */
  hubId: string;
  city: string;
  title: string;
  sub: string;
  kind: "business" | "community" | "event" | "network";
};

export type AuthShowcase = {
  stats: AuthStat[];
  hubs: AuthHubCard[];
  /** Distinct city names that have at least one published business */
  activeCities: string[];
  loaded: boolean;
};

/* ---------------------------------------------------------------------------
   Auth map — Telangana + Andhra Pradesh, zoomed to district level.

   The map asset (public/auth/ap-ts-map.svg, built by
   scripts/build-auth-region-map.mjs) keeps the full India silhouette's
   0 0 1000 1000 grid and only narrows its viewBox to the two states, so every
   pin below is projected with the same Mercator constants the silhouette uses.
--------------------------------------------------------------------------- */

/** viewBox of public/auth/ap-ts-map.svg, in India-map units. */
export const REGION_VIEW = { x: 319, y: 565, w: 265, h: 244 } as const;

/**
 * Mercator fit of the simplemaps India silhouette — recovered from the state
 * outlines themselves (residuals < 1 unit against published state extents).
 */
const PROJ = { kx: 27.351424, bx: -1764.914143, ky: -1568.827829, by: 1139.962591 };

/** Longitude/latitude (degrees) → India-map units. */
export function projectLonLat(lon: number, lat: number): { x: number; y: number } {
  const merc = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return {
    x: +(PROJ.kx * lon + PROJ.bx).toFixed(2),
    y: +(PROJ.ky * merc + PROJ.by).toFixed(2),
  };
}

/** A district pin on the auth map. */
export type MapHub = {
  id: string;
  name: string;
  state: "TG" | "AP";
  lon: number;
  lat: number;
  /** Projected position in India-map units (viewBox 0 0 1000 1000). */
  x: number;
  y: number;
  /** Draw the district name next to the pin. */
  label?: boolean;
  /** Force which side of the pin the label sits on (default: right, until the east edge). */
  labelSide?: "left" | "right";
  /** Name matchers (lowercase) for live business.city rows. */
  aliases: string[];
};

type District = Omit<MapHub, "x" | "y">;

/** Telangana (33 districts; Hanamkonda folded into Warangal — same city). */
const TG_DISTRICTS: District[] = [
  { id: "adilabad", name: "Adilabad", state: "TG", lon: 78.532, lat: 19.664, aliases: ["adilabad"] },
  { id: "asifabad", name: "Asifabad", state: "TG", lon: 79.283, lat: 19.359, aliases: ["asifabad", "komaram bheem", "kumram bheem"] },
  { id: "mancherial", name: "Mancherial", state: "TG", lon: 79.444, lat: 18.870, aliases: ["mancherial"] },
  { id: "nirmal", name: "Nirmal", state: "TG", lon: 78.344, lat: 19.096, aliases: ["nirmal"] },
  { id: "nizamabad", name: "Nizamabad", state: "TG", lon: 78.094, lat: 18.672, label: true, aliases: ["nizamabad", "bodhan"] },
  { id: "jagtial", name: "Jagtial", state: "TG", lon: 78.913, lat: 18.790, aliases: ["jagtial", "jagityal"] },
  { id: "peddapalli", name: "Peddapalli", state: "TG", lon: 79.379, lat: 18.614, aliases: ["peddapalli", "ramagundam"] },
  { id: "bhupalpally", name: "Bhupalpally", state: "TG", lon: 79.860, lat: 18.435, aliases: ["bhupalpally", "jayashankar"] },
  { id: "kothagudem", name: "Kothagudem", state: "TG", lon: 80.619, lat: 17.550, aliases: ["kothagudem", "bhadradri", "palvancha"] },
  { id: "mulugu", name: "Mulugu", state: "TG", lon: 80.055, lat: 18.192, aliases: ["mulugu"] },
  { id: "warangal", name: "Warangal", state: "TG", lon: 79.594, lat: 17.978, label: true, aliases: ["warangal", "hanamkonda", "kazipet"] },
  { id: "karimnagar", name: "Karimnagar", state: "TG", lon: 79.129, lat: 18.438, label: true, aliases: ["karimnagar"] },
  { id: "sircilla", name: "Sircilla", state: "TG", lon: 78.813, lat: 18.386, aliases: ["sircilla", "siricilla", "rajanna"] },
  { id: "kamareddy", name: "Kamareddy", state: "TG", lon: 78.335, lat: 18.320, aliases: ["kamareddy"] },
  { id: "sangareddy", name: "Sangareddy", state: "TG", lon: 78.081, lat: 17.625, aliases: ["sangareddy", "patancheru", "zaheerabad"] },
  { id: "medak", name: "Medak", state: "TG", lon: 78.264, lat: 18.043, aliases: ["medak"] },
  { id: "siddipet", name: "Siddipet", state: "TG", lon: 78.849, lat: 18.101, aliases: ["siddipet"] },
  { id: "jangaon", name: "Jangaon", state: "TG", lon: 79.180, lat: 17.723, aliases: ["jangaon"] },
  { id: "bhuvanagiri", name: "Bhuvanagiri", state: "TG", lon: 78.887, lat: 17.512, aliases: ["bhuvanagiri", "bhongir", "yadadri"] },
  { id: "medchal", name: "Medchal", state: "TG", lon: 78.481, lat: 17.629, aliases: ["medchal", "malkajgiri", "kompally", "alwal"] },
  { id: "hyderabad", name: "Hyderabad", state: "TG", lon: 78.486, lat: 17.385, label: true, aliases: ["hyderabad", "secunderabad", "gachibowli", "madhapur", "kukatpally", "hitec city"] },
  { id: "rangareddy", name: "Rangareddy", state: "TG", lon: 78.238, lat: 17.271, aliases: ["rangareddy", "ranga reddy", "shamshabad", "shadnagar"] },
  { id: "vikarabad", name: "Vikarabad", state: "TG", lon: 77.904, lat: 17.336, aliases: ["vikarabad", "tandur"] },
  { id: "mahabubnagar", name: "Mahabubnagar", state: "TG", lon: 77.985, lat: 16.748, aliases: ["mahabubnagar", "mahbubnagar"] },
  { id: "narayanpet", name: "Narayanpet", state: "TG", lon: 77.495, lat: 16.745, aliases: ["narayanpet"] },
  { id: "gadwal", name: "Gadwal", state: "TG", lon: 77.795, lat: 16.235, aliases: ["gadwal", "jogulamba"] },
  { id: "wanaparthy", name: "Wanaparthy", state: "TG", lon: 78.062, lat: 16.362, aliases: ["wanaparthy"] },
  { id: "nagarkurnool", name: "Nagarkurnool", state: "TG", lon: 78.324, lat: 16.482, aliases: ["nagarkurnool"] },
  { id: "nalgonda", name: "Nalgonda", state: "TG", lon: 79.267, lat: 17.054, aliases: ["nalgonda", "miryalaguda"] },
  { id: "suryapet", name: "Suryapet", state: "TG", lon: 79.623, lat: 17.140, aliases: ["suryapet"] },
  { id: "khammam", name: "Khammam", state: "TG", lon: 80.151, lat: 17.247, label: true, aliases: ["khammam"] },
  { id: "mahabubabad", name: "Mahabubabad", state: "TG", lon: 80.001, lat: 17.599, aliases: ["mahabubabad", "manukota"] },
];

/** Andhra Pradesh (26 districts as reorganised in 2022). */
const AP_DISTRICTS: District[] = [
  { id: "srikakulam", name: "Srikakulam", state: "AP", lon: 83.897, lat: 18.298, aliases: ["srikakulam"] },
  { id: "parvathipuram", name: "Parvathipuram", state: "AP", lon: 83.425, lat: 18.783, aliases: ["parvathipuram", "manyam"] },
  { id: "vizianagaram", name: "Vizianagaram", state: "AP", lon: 83.412, lat: 18.116, aliases: ["vizianagaram"] },
  { id: "visakhapatnam", name: "Visakhapatnam", state: "AP", lon: 83.218, lat: 17.686, label: true, aliases: ["visakhapatnam", "vishakhapatnam", "vizag", "waltair"] },
  { id: "anakapalli", name: "Anakapalli", state: "AP", lon: 82.997, lat: 17.691, aliases: ["anakapalli", "anakapalle"] },
  { id: "paderu", name: "Paderu", state: "AP", lon: 82.667, lat: 18.083, aliases: ["paderu", "alluri", "araku"] },
  { id: "kakinada", name: "Kakinada", state: "AP", lon: 82.247, lat: 16.989, label: true, aliases: ["kakinada"] },
  { id: "amalapuram", name: "Amalapuram", state: "AP", lon: 82.006, lat: 16.578, aliases: ["amalapuram", "konaseema"] },
  { id: "rajahmundry", name: "Rajahmundry", state: "AP", lon: 81.784, lat: 16.987, label: true, labelSide: "left", aliases: ["rajahmundry", "rajamahendravaram", "east godavari"] },
  { id: "bhimavaram", name: "Bhimavaram", state: "AP", lon: 81.523, lat: 16.544, aliases: ["bhimavaram", "west godavari", "palakollu"] },
  { id: "eluru", name: "Eluru", state: "AP", lon: 81.095, lat: 16.713, aliases: ["eluru", "tadepalligudem"] },
  { id: "machilipatnam", name: "Machilipatnam", state: "AP", lon: 81.136, lat: 16.190, aliases: ["machilipatnam", "gudivada"] },
  { id: "vijayawada", name: "Vijayawada", state: "AP", lon: 80.648, lat: 16.507, label: true, aliases: ["vijayawada", "bezawada", "amaravati", "tadepalli"] },
  { id: "guntur", name: "Guntur", state: "AP", lon: 80.436, lat: 16.306, label: true, aliases: ["guntur", "mangalagiri", "tenali"] },
  { id: "narasaraopet", name: "Narasaraopet", state: "AP", lon: 80.049, lat: 16.235, aliases: ["narasaraopet", "palnadu", "sattenapalli"] },
  { id: "bapatla", name: "Bapatla", state: "AP", lon: 80.467, lat: 15.904, aliases: ["bapatla", "chirala"] },
  { id: "ongole", name: "Ongole", state: "AP", lon: 80.049, lat: 15.503, aliases: ["ongole", "prakasam"] },
  { id: "nellore", name: "Nellore", state: "AP", lon: 79.986, lat: 14.443, label: true, aliases: ["nellore"] },
  { id: "kurnool", name: "Kurnool", state: "AP", lon: 78.037, lat: 15.828, label: true, aliases: ["kurnool", "adoni"] },
  { id: "nandyal", name: "Nandyal", state: "AP", lon: 78.483, lat: 15.478, aliases: ["nandyal"] },
  { id: "anantapur", name: "Anantapur", state: "AP", lon: 77.600, lat: 14.681, label: true, aliases: ["anantapur", "anantapuramu"] },
  { id: "puttaparthi", name: "Puttaparthi", state: "AP", lon: 77.812, lat: 14.165, aliases: ["puttaparthi", "sathya sai", "hindupur"] },
  { id: "kadapa", name: "Kadapa", state: "AP", lon: 78.824, lat: 14.468, aliases: ["kadapa", "cuddapah"] },
  { id: "rayachoti", name: "Rayachoti", state: "AP", lon: 78.750, lat: 14.056, aliases: ["rayachoti", "annamayya", "madanapalle"] },
  { id: "tirupati", name: "Tirupati", state: "AP", lon: 79.419, lat: 13.628, label: true, aliases: ["tirupati", "renigunta", "srikalahasti"] },
  { id: "chittoor", name: "Chittoor", state: "AP", lon: 79.100, lat: 13.217, aliases: ["chittoor"] },
];

export const MAP_HUBS: MapHub[] = [...TG_DISTRICTS, ...AP_DISTRICTS].map((d) => ({
  ...d,
  ...projectLonLat(d.lon, d.lat),
}));

/**
 * District fabric — every district wired to its nearest neighbours, so the two
 * states read as one connected network rather than a scatter of dots.
 * `maxUnits` (~2.3°) keeps sparse agency districts from throwing long strays,
 * while the closest neighbour is always kept so no district is left isolated.
 */
function buildDistrictMesh(hubs: MapHub[], k = 3, maxUnits = 62): [string, string][] {
  const seen = new Set<string>();
  const links: [string, string][] = [];
  for (const a of hubs) {
    const nearest = hubs
      .filter((b) => b.id !== a.id)
      .map((b) => ({ b, d: Math.hypot(b.x - a.x, b.y - a.y) }))
      .sort((p, q) => p.d - q.d)
      .slice(0, k);
    nearest.forEach(({ b, d }, i) => {
      if (i > 0 && d > maxUnits) return;
      const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
      const key = `${x}|${y}`;
      if (seen.has(key)) return;
      seen.add(key);
      links.push([x, y]);
    });
  }
  return links;
}

const MESH: [string, string][] = buildDistrictMesh(MAP_HUBS);

/** Always-on hubs — the region's business centres. */
export const NETWORK_CITY_IDS = [
  "hyderabad",
  "warangal",
  "karimnagar",
  "nizamabad",
  "khammam",
  "vijayawada",
  "guntur",
  "visakhapatnam",
  "kakinada",
  "rajahmundry",
  "tirupati",
  "nellore",
  "kurnool",
  "anantapur",
] as const;

/** Animated trade corridors between those centres (by hub id). */
export const NETWORK_PATHS: [string, string][] = [
  ["hyderabad", "warangal"],
  ["warangal", "karimnagar"],
  ["karimnagar", "nizamabad"],
  ["nizamabad", "hyderabad"],
  ["hyderabad", "nalgonda"],
  ["nalgonda", "khammam"],
  ["warangal", "khammam"],
  ["khammam", "vijayawada"],
  ["hyderabad", "mahabubnagar"],
  ["mahabubnagar", "kurnool"],
  ["kurnool", "anantapur"],
  ["kurnool", "kadapa"],
  ["kadapa", "tirupati"],
  ["anantapur", "tirupati"],
  ["tirupati", "nellore"],
  ["nellore", "ongole"],
  ["ongole", "guntur"],
  ["guntur", "vijayawada"],
  ["vijayawada", "eluru"],
  ["eluru", "rajahmundry"],
  ["rajahmundry", "kakinada"],
  ["kakinada", "visakhapatnam"],
  ["visakhapatnam", "srikakulam"],
];

/**
 * Static district-to-district links, minus anything a corridor already draws —
 * stacking both strokes on one segment made those edges read twice as dark.
 */
const TRUNK_KEYS = new Set(NETWORK_PATHS.map(([a, b]) => [a, b].sort().join("|")));
export const DISTRICT_LINKS: [string, string][] = MESH.filter(
  ([a, b]) => !TRUNK_KEYS.has([a, b].sort().join("|")),
);

const empty: AuthShowcase = {
  stats: [
    { key: "businesses", label: "Businesses", value: 0 },
    { key: "members", label: "Members", value: 0 },
    { key: "cities", label: "Cities", value: 0 },
    { key: "communities", label: "Communities", value: 0 },
  ],
  hubs: [],
  activeCities: [],
  loaded: false,
};

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function n(v: unknown) {
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

export function formatCount(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "0";
  return v.toLocaleString("en-IN");
}

/**
 * Resolve a free-text city/location to a district pin.
 * Exact alias hits win outright; substring hits need at least 4 characters so
 * short place names can't collide across districts.
 */
export function matchHub(cityRaw: string): MapHub | null {
  const c = cityRaw.trim().toLowerCase();
  if (!c) return null;
  for (const h of MAP_HUBS) {
    if (h.aliases.some((a) => a === c)) return h;
  }
  if (c.length < 4) return null;
  for (const h of MAP_HUBS) {
    if (h.aliases.some((a) => a.length >= 4 && (c.includes(a) || a.includes(c)))) return h;
  }
  return null;
}

let cache: AuthShowcase | null = null;
let inflight: Promise<AuthShowcase> | null = null;

export async function fetchAuthShowcase(): Promise<AuthShowcase> {
  if (cache?.loaded) return cache;
  if (inflight) return inflight;

  inflight = loadAuthShowcase().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function loadAuthShowcase(): Promise<AuthShowcase> {
  const sb = supabase;
  if (!sb) {
    cache = { ...empty, loaded: true };
    return cache;
  }

  try {
    const [
      bizCountRes,
      memberCountRes,
      communityCountRes,
      bizRowsRes,
      communityRowsRes,
      eventRowsRes,
    ] = await Promise.all([
      sb
        .from("businesses")
        .select("id", { count: "exact", head: true })
        .eq("status", "active")
        .eq("published", true),
      sb.from("profiles").select("id", { count: "exact", head: true }),
      sb.from("communities").select("id", { count: "exact", head: true }),
      sb
        .from("businesses")
        .select("id, name, city, category, industry, verified, gst, trust_score, rating, review_count")
        .eq("status", "active")
        .eq("published", true)
        .order("trust_score", { ascending: false })
        .limit(200),
      sb
        .from("communities")
        .select("id, name, location, category, member_count, trust_score")
        .order("member_count", { ascending: false })
        .limit(40),
      sb
        .from("events")
        .select("id, title, city, starts_at, attendee_count")
        .gte("starts_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(20),
    ]);

    // Counts may be null if a table/policy fails — treat as 0, never invent
    const businesses = bizCountRes.error ? 0 : (bizCountRes.count ?? 0);
    const members = memberCountRes.error ? 0 : (memberCountRes.count ?? 0);
    const communities = communityCountRes.error ? 0 : (communityCountRes.count ?? 0);

    const bizRows = (bizRowsRes.error ? [] : (bizRowsRes.data ?? [])) as Record<string, unknown>[];
    const communityRows = (communityRowsRes.error ? [] : (communityRowsRes.data ?? [])) as Record<
      string,
      unknown
    >[];
    const eventRows = (eventRowsRes.error ? [] : (eventRowsRes.data ?? [])) as Record<
      string,
      unknown
    >[];

    // Distinct cities from live businesses
    const citySet = new Set<string>();
    for (const r of bizRows) {
      const city = s(r.city).trim();
      if (city) citySet.add(city);
    }
    // If head-count is larger than sample, still use distinct from sample for city count
    // Prefer a dedicated city query when sample is full
    let cityCount = citySet.size;
    if (bizRows.length >= 200) {
      const { data: cityOnly } = await sb
        .from("businesses")
        .select("city")
        .eq("status", "active")
        .eq("published", true)
        .not("city", "is", null)
        .limit(2000);
      const all = new Set<string>();
      for (const r of cityOnly ?? []) {
        const city = s((r as { city?: string }).city).trim();
        if (city) all.add(city);
      }
      cityCount = all.size;
      all.forEach((c) => citySet.add(c));
    }

    // Per-hub business counts + best business for cards
    type HubAgg = {
      hub: MapHub;
      count: number;
      best?: {
        name: string;
        category: string;
        verified: boolean;
        gst: boolean;
        trust: number;
        rating: number;
        reviews: number;
      };
    };
    const byHub = new Map<string, HubAgg>();

    for (const r of bizRows) {
      const city = s(r.city);
      const hub = matchHub(city);
      if (!hub) continue;
      const cur = byHub.get(hub.id) ?? { hub, count: 0 };
      cur.count += 1;
      const trust = n(r.trust_score);
      const rating = n(r.rating);
      const reviews = n(r.review_count);
      const candidate = {
        name: s(r.name, "Business"),
        category: s(r.industry) || s(r.category) || "Business",
        verified: r.verified === true,
        gst: r.gst === true,
        trust,
        rating,
        reviews,
      };
      if (
        !cur.best ||
        candidate.trust > cur.best.trust ||
        (candidate.trust === cur.best.trust && candidate.reviews > cur.best.reviews)
      ) {
        cur.best = candidate;
      }
      byHub.set(hub.id, cur);
    }

    const hubs: AuthHubCard[] = [];
    const usedHubs = new Set<string>();

    // Prefer hubs with the most real businesses
    const rankedHubs = [...byHub.values()].sort((a, b) => b.count - a.count);

    for (const h of rankedHubs) {
      if (hubs.length >= 6) break;
      if (!h.best) continue;
      const bits: string[] = [];
      if (h.best.gst) bits.push("GST verified");
      if (h.best.verified) bits.push("Verified");
      if (h.best.trust > 0) bits.push(`Trust ${h.best.trust}`);
      if (h.best.reviews > 0 && h.best.rating > 0) {
        bits.push(`${h.best.rating.toFixed(1)}★ · ${h.best.reviews} reviews`);
      }
      bits.push(`${h.count} business${h.count === 1 ? "" : "es"} in ${h.hub.name}`);
      hubs.push({
        hubId: h.hub.id,
        city: h.hub.name,
        title: h.best.name,
        sub: bits.join(" · "),
        kind: "business",
      });
      usedHubs.add(h.hub.id);
    }

    // Real communities (with members)
    for (const r of communityRows) {
      if (hubs.length >= 8) break;
      const membersN = n(r.member_count);
      if (membersN <= 0) continue;
      const loc = s(r.location) || s(r.category) || "India";
      const hub = matchHub(loc);
      const hubId = hub && !usedHubs.has(hub.id) ? hub.id : hub?.id || rankedHubs[0]?.hub.id;
      if (!hubId) continue;
      hubs.push({
        hubId,
        city: hub?.name || loc,
        title: s(r.name, "Community"),
        sub: `${formatCount(membersN)} members · ${loc}`,
        kind: "community",
      });
      usedHubs.add(hubId);
    }

    // Upcoming events with real dates
    for (const r of eventRows) {
      if (hubs.length >= 10) break;
      const title = s(r.title);
      if (!title) continue;
      const city = s(r.city) || s(r.location);
      const hub = matchHub(city);
      const hubId = hub?.id || rankedHubs.find((x) => !usedHubs.has(x.hub.id))?.hub.id;
      if (!hubId) continue;
      const when = s(r.starts_at);
      let whenLabel = city || "India";
      if (when) {
        const d = new Date(when);
        if (!Number.isNaN(d.getTime())) {
          whenLabel = `${d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
          })}${city ? ` · ${city}` : ""}`;
        }
      }
      const attendees = n(r.attendee_count);
      hubs.push({
        hubId,
        city: hub?.name || city || "India",
        title,
        sub:
          attendees > 0
            ? `${whenLabel} · ${formatCount(attendees)} registered`
            : whenLabel,
        kind: "event",
      });
      usedHubs.add(hubId);
    }

    // Network snapshot if still thin
    if (hubs.length === 0 && (businesses > 0 || members > 0)) {
      hubs.push({
        hubId: "hyderabad",
        city: "Telangana · Andhra Pradesh",
        title: "Unikbiz network",
        sub: [
          businesses > 0 ? `${formatCount(businesses)} businesses` : null,
          members > 0 ? `${formatCount(members)} members` : null,
          cityCount > 0 ? `${formatCount(cityCount)} cities` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        kind: "network",
      });
    }

    cache = {
      stats: [
        { key: "businesses", label: "Businesses", value: businesses },
        { key: "members", label: "Members", value: members },
        { key: "cities", label: "Cities", value: cityCount },
        { key: "communities", label: "Communities", value: communities },
      ],
      hubs,
      activeCities: [...citySet],
      loaded: true,
    };
    return cache;
  } catch {
    cache = { ...empty, loaded: true };
    return cache;
  }
}

/** Hero lines that never invent metrics — optional real stats injected. */
export function buildAuthHeroLines(stats: AuthStat[]): { title: string; sub: string }[] {
  const biz = stats.find((s) => s.key === "businesses")?.value ?? 0;
  const mem = stats.find((s) => s.key === "members")?.value ?? 0;
  const cities = stats.find((s) => s.key === "cities")?.value ?? 0;
  const comm = stats.find((s) => s.key === "communities")?.value ?? 0;

  const lines: { title: string; sub: string }[] = [
    {
      title: "Grow your business",
      sub: "India's Business Operating System — network, trade, learn and scale.",
    },
    {
      title: "Find real partners",
      sub:
        biz > 0
          ? `${formatCount(biz)} published businesses you can discover, message and trade with.`
          : "Discover manufacturers, suppliers and buyers as the network grows.",
    },
    {
      title: "Build your network",
      sub:
        mem > 0
          ? `${formatCount(mem)} members building trust on Unikbiz.`
          : "Connect with founders and operators who verify what they claim.",
    },
    {
      title: "Trade across India",
      sub:
        cities > 0
          ? `Active businesses across ${formatCount(cities)} cities — compare trust before you deal.`
          : "City by city, verified companies join the map.",
    },
    {
      title: "Join communities",
      sub:
        comm > 0
          ? `${formatCount(comm)} communities for industry conversations that convert.`
          : "Industry groups that work like associations — not random chat rooms.",
    },
    {
      title: "AI business advisor",
      sub: "Leads, pricing and growth guidance grounded in your catalogue and market.",
    },
  ];
  return lines;
}
