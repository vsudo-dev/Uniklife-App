import { businessPathSlug, hasCoords, type DirectoryBusiness } from "@/lib/businesses";
import { fetchMarketplaceProducts, fetchMarketplaceRfqs } from "@/lib/marketplace";
import { fetchCommunities, communityPathSlug } from "@/lib/communities";
import { fetchEvents, eventPath } from "@/lib/events";
import { fetchPublishedCourses } from "@/lib/lms";

/* Recommendation engine for Directory → For You. Mirrors the web
   RecommendView: builds picks purely from live data with a transparent
   score and human-readable reasons. No mock seeds. */

export type RecType = "business" | "product" | "lead" | "community" | "event" | "course" | "ai";
export type RecCat = "all" | "ai" | "business" | "marketplace" | "community" | "events" | "learning";

export type DirectoryRec = {
  id: string;
  type: RecType;
  cat: RecCat;
  title: string;
  subtitle: string;
  score?: number;
  reasons: string[];
  href: string;
};

export const REC_CATS: { id: RecCat; label: string }[] = [
  { id: "all", label: "For you" },
  { id: "ai", label: "Next steps" },
  { id: "business", label: "Business" },
  { id: "marketplace", label: "Marketplace" },
  { id: "community", label: "Community" },
  { id: "events", label: "Events" },
  { id: "learning", label: "Learning" },
];

export type RecSignal = string;

export type DirectoryRecResult = { recs: DirectoryRec[]; signals: RecSignal[] };

/** Derive the viewer's own business (flagged isOwn by the directory fetch). */
function ownBusiness(businesses: DirectoryBusiness[]): DirectoryBusiness | null {
  return businesses.find((b) => b.isOwn) ?? null;
}

function firstWord(v?: string): string {
  return (v || "").toLowerCase().split(/[\s,]+/)[0] || "";
}

export async function buildDirectoryRecs(
  businesses: DirectoryBusiness[],
): Promise<DirectoryRecResult> {
  // Pull the rest of the graph in parallel — each is best-effort.
  const [products, rfqs, communities, events, courses] = await Promise.all([
    fetchMarketplaceProducts(24).catch(() => []),
    fetchMarketplaceRfqs(16).catch(() => []),
    fetchCommunities().catch(() => []),
    fetchEvents(16).catch(() => []),
    fetchPublishedCourses().catch(() => []),
  ]);

  const mine = ownBusiness(businesses);
  const myCity = firstWord(mine?.city);
  const myCat = firstWord(mine?.category);
  const myName = (mine?.name || "").toLowerCase();

  const signals: RecSignal[] = [];
  if (mine?.category) signals.push(mine.category);
  if (mine?.city) signals.push(mine.city);
  if (mine?.exporter) signals.push("Exporter");
  if (mine?.gst) signals.push("GST verified");
  if (!signals.length) signals.push("Add your business for sharper picks");

  const list: DirectoryRec[] = [];

  /* ── Next steps (AI) — nudge the operator toward a stronger listing ── */
  if (!mine) {
    list.push({
      id: "ai-setup-biz",
      type: "ai",
      cat: "ai",
      title: "Add your business to the directory",
      subtitle: "Profile → business · appears first in the directory",
      reasons: [
        "You don't have a public business listing yet",
        "Buyers search the directory for verified partners",
        "Your card can show location, hours and GST",
      ],
      href: "/(tabs)/profile",
    });
  } else if (!hasCoords(mine)) {
    list.push({
      id: "ai-pin",
      type: "ai",
      cat: "ai",
      title: "Pin your business on the map",
      subtitle: "Edit business → set location by GPS or address",
      reasons: [
        "Mapped businesses show in Directory → Map",
        "Buyers can get directions to your location",
        "Improves nearby discovery",
      ],
      href: "/(tabs)/profile",
    });
  }
  if (mine && !products.some((p) => p.seller?.toLowerCase() === myName)) {
    list.push({
      id: "ai-product",
      type: "ai",
      cat: "ai",
      title: "List your first product",
      subtitle: "Marketplace visibility · RFQs find you faster",
      reasons: [
        "Catalogue size is a trust signal",
        "Products appear in marketplace search",
        "Buyers can request quotes on listings",
      ],
      href: "/marketplace",
    });
  }

  /* ── Businesses (exclude own), scored by fit ── */
  const bizScored = businesses
    .filter((b) => !b.isOwn && b.name.toLowerCase() !== myName)
    .map((b) => {
      let score = 50;
      const reasons: string[] = [];
      if (myCity && b.city?.toLowerCase().includes(myCity)) {
        score += 20;
        reasons.push(`Same city focus as you (${b.city})`);
      }
      if (myCat && b.category?.toLowerCase().includes(myCat)) {
        score += 18;
        reasons.push(`Related category: ${b.category}`);
      }
      if (b.gst) {
        score += 8;
        reasons.push("GST verified");
      }
      if (b.exporter && mine?.exporter) {
        score += 10;
        reasons.push("Also exports — potential partner");
      }
      if (b.rating >= 4.5 && b.reviews > 0) {
        score += 6;
        reasons.push(`Strong rating ${b.rating.toFixed(1)}`);
      }
      if (!reasons.length) reasons.push("Active listing on Unikbiz");
      return { b, score: Math.min(99, score), reasons };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  for (const { b, score, reasons } of bizScored) {
    list.push({
      id: `biz-${b.id}`,
      type: "business",
      cat: "business",
      title: b.name,
      subtitle: [b.category, b.city, b.gst ? "GST" : ""].filter(Boolean).join(" · "),
      score,
      reasons,
      href: `/business/${businessPathSlug(b)}`,
    });
  }

  /* ── Products ── */
  for (const p of products.slice(0, 6)) {
    if (myName && p.seller?.toLowerCase() === myName) continue;
    const reasons = [`Sold by ${p.seller}`, p.city ? `Based in ${p.city}` : "Marketplace listing"];
    if (myCity && p.city?.toLowerCase().includes(myCity)) reasons.unshift("Near your city");
    list.push({
      id: `pr-${p.id}`,
      type: "product",
      cat: "marketplace",
      title: p.title,
      subtitle: [p.price + (p.unit || ""), p.seller].filter(Boolean).join(" · "),
      score: 70 + Math.min(20, Math.round((p.rating || 0) * 4)),
      reasons,
      href: `/product/${p.slug || p.id}`,
    });
  }

  /* ── RFQs as leads ── */
  for (const r of rfqs.slice(0, 5)) {
    list.push({
      id: `rfq-${r.id}`,
      type: "lead",
      cat: "marketplace",
      title: r.title,
      subtitle: [r.category, r.city, r.budget].filter(Boolean).join(" · "),
      score: 75,
      reasons: [
        "Open requirement on the platform",
        r.city ? `Deliver to ${r.city}` : "Check the RFQ details",
        r.closes ? `Closes: ${r.closes}` : "Still open",
      ],
      href: "/marketplace",
    });
  }

  /* ── Communities ── */
  for (const c of communities.slice(0, 5)) {
    const reasons = [
      `${c.members} members`,
      c.category ? `Category: ${c.category}` : "Industry community",
    ];
    if (myCat && c.category?.toLowerCase().includes(myCat)) reasons.unshift("Matches your industry");
    list.push({
      id: `cm-${c.id}`,
      type: "community",
      cat: "community",
      title: c.name,
      subtitle: [c.category, c.location || c.type].filter(Boolean).join(" · "),
      score: 72,
      reasons,
      href: `/community/${communityPathSlug(c)}`,
    });
  }

  /* ── Events ── */
  for (const e of events.slice(0, 5)) {
    list.push({
      id: `ev-${e.id}`,
      type: "event",
      cat: "events",
      title: e.title,
      subtitle: [e.host, e.mode, e.attendeeCount ? `${e.attendeeCount} attending` : ""]
        .filter(Boolean)
        .join(" · "),
      score: 68,
      reasons: [
        "Upcoming event on Unikbiz",
        e.mode === "Online" ? "Easy to join online" : "In-person networking",
      ],
      href: eventPath(e),
    });
  }

  /* ── Courses ── */
  for (const c of courses.slice(0, 4)) {
    list.push({
      id: `co-${c.id}`,
      type: "course",
      cat: "learning",
      title: c.title,
      subtitle: [c.level, c.duration, c.rating ? `${c.rating}★` : ""].filter(Boolean).join(" · "),
      score: 65,
      reasons: ["Skill building for operators", "Available in Learning"],
      href: `/course/${c.slug || c.id}`,
    });
  }

  return { recs: list, signals: signals.slice(0, 6) };
}
