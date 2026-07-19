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

/** Geographic pins for the India map (viewBox 0 0 1000 1000). */
export type MapHub = {
  id: string;
  name: string;
  x: number;
  y: number;
  label?: boolean;
  /** City name matchers (lowercase) for live business.city rows */
  aliases: string[];
};

export const MAP_HUBS: MapHub[] = [
  { id: "delhi", name: "Delhi", x: 344, y: 320, label: true, aliases: ["delhi", "new delhi", "ncr", "gurugram", "gurgaon", "noida", "ghaziabad", "faridabad"] },
  { id: "ludhiana", name: "Ludhiana", x: 301, y: 254, aliases: ["ludhiana"] },
  { id: "jaipur", name: "Jaipur", x: 257, y: 376, aliases: ["jaipur"] },
  { id: "surat", name: "Surat", x: 210, y: 560, label: true, aliases: ["surat"] },
  { id: "mumbai", name: "Mumbai", x: 280, y: 620, label: true, aliases: ["mumbai", "bombay", "navi mumbai", "thane"] },
  { id: "pune", name: "Pune", x: 306, y: 598, aliases: ["pune"] },
  { id: "indore", name: "Indore", x: 340, y: 520, aliases: ["indore"] },
  { id: "kolkata", name: "Kolkata", x: 637, y: 486, label: true, aliases: ["kolkata", "calcutta", "howrah"] },
  { id: "hyderabad", name: "Hyderabad", x: 397, y: 642, label: true, aliases: ["hyderabad", "secunderabad"] },
  { id: "vizag", name: "Vizag", x: 470, y: 680, aliases: ["vizag", "visakhapatnam", "vishakhapatnam"] },
  { id: "bengaluru", name: "Bengaluru", x: 320, y: 760, label: true, aliases: ["bengaluru", "bangalore"] },
  { id: "chennai", name: "Chennai", x: 420, y: 820, aliases: ["chennai", "madras"] },
  { id: "coimbatore", name: "Coimbatore", x: 360, y: 836, aliases: ["coimbatore"] },
  { id: "kochi", name: "Kochi", x: 326, y: 849, aliases: ["kochi", "cochin", "ernakulam"] },
  { id: "vijayawada", name: "Vijayawada", x: 452, y: 700, label: true, aliases: ["vijayawada", "amaravati", "guntur"] },
  { id: "ahmedabad", name: "Ahmedabad", x: 220, y: 480, aliases: ["ahmedabad", "amdavad"] },
  { id: "lucknow", name: "Lucknow", x: 420, y: 380, aliases: ["lucknow"] },
  { id: "chandigarh", name: "Chandigarh", x: 310, y: 280, aliases: ["chandigarh", "mohali", "panchkula"] },
];

/** Network edges between hub indices in MAP_HUBS (geography-only). */
export const MAP_LINKS: [number, number][] = [
  [0, 1], [0, 2], [0, 16], [0, 17],
  [2, 3], [3, 4], [3, 15], [4, 5], [5, 6],
  [6, 8], [7, 8], [8, 9], [8, 10], [8, 14],
  [9, 14], [10, 11], [10, 12], [12, 13],
  [4, 8], [7, 0],
];

/**
 * Premium auth map — always-on business network cities
 * (Delhi, Mumbai, Hyderabad, Bangalore, Chennai, Pune, Ahmedabad, Kolkata).
 */
export const NETWORK_CITY_IDS = [
  "delhi",
  "mumbai",
  "hyderabad",
  "bengaluru",
  "chennai",
  "pune",
  "ahmedabad",
  "kolkata",
] as const;

/** Animated corridors between the premium network cities (by hub id). */
export const NETWORK_PATHS: [string, string][] = [
  ["delhi", "mumbai"],
  ["delhi", "kolkata"],
  ["delhi", "ahmedabad"],
  ["delhi", "hyderabad"],
  ["mumbai", "pune"],
  ["mumbai", "ahmedabad"],
  ["mumbai", "hyderabad"],
  ["pune", "hyderabad"],
  ["hyderabad", "bengaluru"],
  ["hyderabad", "chennai"],
  ["hyderabad", "kolkata"],
  ["bengaluru", "chennai"],
  ["ahmedabad", "pune"],
];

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

function matchHub(cityRaw: string): MapHub | null {
  const c = cityRaw.trim().toLowerCase();
  if (!c) return null;
  for (const h of MAP_HUBS) {
    if (h.aliases.some((a) => c === a || c.includes(a) || a.includes(c))) return h;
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
        hubId: "delhi",
        city: "India",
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
