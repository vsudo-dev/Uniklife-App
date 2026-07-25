/**
 * Business insights — real, computed, on demand.
 *
 * The "Insights" button on a business profile used to call
 * toastInfo("Unik AI", "Analysing this business…") and nothing else. It analysed
 * nothing; the card around it promised "Business health, SWOT and growth
 * opportunities".
 *
 * TWO CLEARLY SEPARATED HALVES, on purpose:
 *
 *  1. Facts — computed here from the live business record, its catalogue, its
 *     reviews and its team. Deterministic and verifiable. These are the numbers
 *     shown to the user, so a number on screen can always be traced to a column.
 *
 *  2. Analysis — qualitative strengths / gaps / opportunities from Unik AI, given
 *     the facts above as context. Labelled as AI in the UI, and degrades to the
 *     offline heuristic reply when the gateway is unavailable.
 *
 * The AI is never asked to produce a metric. It cannot invent "72% response rate"
 * because every figure comes from half 1, which is why the panel stays honest even
 * when the model is wrong or offline.
 */
import { askUnikAi } from "@/lib/ai";
import {
  computeBreakdown,
  fetchBusinessReviews,
  type RatingBreakdown,
} from "@/lib/business-reviews";
import { fetchBusinessTeam } from "@/lib/businesses";
import type { DirectoryBusiness, DirectoryProduct } from "@/lib/businesses";

export type InsightMetric = {
  key: string;
  label: string;
  value: string;
  /** Short factual note; never an AI claim. */
  hint?: string;
  tone: "good" | "warn" | "neutral";
};

export type ProfileGap = {
  label: string;
  /** Which tab/section would fix it, for the owner's benefit. */
  where: string;
};

export type BusinessInsights = {
  /** 0-100, from filled profile fields. Shown as "profile strength". */
  completeness: number;
  metrics: InsightMetric[];
  gaps: ProfileGap[];
  reviews: RatingBreakdown;
  productCount: number;
  teamCount: number;
  /** AI analysis bullets. Empty when the gateway returned nothing usable. */
  analysis: string[];
  /** e.g. "OpenAI · gpt-4o" or "Offline assistant" — surfaced so the user knows. */
  providerLabel?: string;
  aiOffline: boolean;
};

/** Weighted fields that make a business profile useful to a buyer. */
const COMPLETENESS_FIELDS: { key: string; label: string; where: string; weight: number }[] = [
  { key: "blurb", label: "Business description", where: "About", weight: 14 },
  { key: "logoUrl", label: "Logo", where: "Workspace › Profile", weight: 8 },
  { key: "coverUrl", label: "Cover image", where: "Workspace › Profile", weight: 6 },
  { key: "phone", label: "Phone number", where: "Contact", weight: 12 },
  { key: "email", label: "Email address", where: "Contact", weight: 8 },
  { key: "website", label: "Website", where: "Contact", weight: 6 },
  { key: "address", label: "Street address", where: "Contact", weight: 8 },
  { key: "coords", label: "Map location", where: "Workspace › Location", weight: 10 },
  { key: "hours", label: "Opening hours", where: "Workspace › Hours", weight: 8 },
  { key: "gst", label: "GST verification", where: "Workspace › Verification", weight: 10 },
  { key: "products", label: "At least one product", where: "Catalogue", weight: 10 },
];

function has(v: unknown): boolean {
  return typeof v === "string" ? v.trim().length > 0 : !!v;
}

function hasCoords(b: DirectoryBusiness): boolean {
  return (
    typeof b.lat === "number" &&
    typeof b.lng === "number" &&
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0)
  );
}

function hasHours(b: DirectoryBusiness): boolean {
  if (!b.hours) return false;
  return (["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const).some(
    (d) => b.hours?.[d] && !b.hours[d].closed && has(b.hours[d].open),
  );
}

function fieldPresent(
  key: string,
  b: DirectoryBusiness,
  productCount: number,
): boolean {
  switch (key) {
    case "coords":
      return hasCoords(b);
    case "hours":
      return hasHours(b);
    case "gst":
      return !!b.gst || !!b.verified;
    case "products":
      return productCount > 0;
    default:
      return has((b as unknown as Record<string, unknown>)[key]);
  }
}

/** Percentage of products carrying an image — a real catalogue-quality signal. */
function photoCoverage(products: DirectoryProduct[]): number {
  if (!products.length) return 0;
  const withPhoto = products.filter((p) => has(p.imageUrl)).length;
  return Math.round((withPhoto / products.length) * 100);
}

export async function loadBusinessInsights(
  business: DirectoryBusiness,
  products: DirectoryProduct[],
): Promise<BusinessInsights> {
  // Reviews and team are independent reads — fetch together, not in sequence.
  const [reviewRes, team] = await Promise.all([
    fetchBusinessReviews(business.id, 50),
    fetchBusinessTeam(business.id).catch(() => []),
  ]);
  const reviews = computeBreakdown(reviewRes.reviews);
  const productCount = products.length;
  const teamCount = team.length;

  // ---- half 1: facts ----
  let earned = 0;
  let total = 0;
  const gaps: ProfileGap[] = [];
  for (const f of COMPLETENESS_FIELDS) {
    total += f.weight;
    if (fieldPresent(f.key, business, productCount)) earned += f.weight;
    else gaps.push({ label: f.label, where: f.where });
  }
  const completeness = total > 0 ? Math.round((earned / total) * 100) : 0;

  const coverage = photoCoverage(products);
  const trust = business.trustScore ?? 0;

  const metrics: InsightMetric[] = [
    {
      key: "completeness",
      label: "Profile strength",
      value: `${completeness}%`,
      hint: `${COMPLETENESS_FIELDS.length - gaps.length} of ${COMPLETENESS_FIELDS.length} details filled`,
      tone: completeness >= 80 ? "good" : completeness >= 50 ? "warn" : "neutral",
    },
    {
      key: "trust",
      label: "Trust score",
      value: trust ? String(trust) : "—",
      hint: business.gst || business.verified ? "GST verified" : "Not GST verified",
      tone: trust >= 70 ? "good" : trust > 0 ? "warn" : "neutral",
    },
    {
      key: "reviews",
      label: "Reviews",
      value: reviews.count ? `${reviews.average.toFixed(1)} · ${reviews.count}` : "None yet",
      hint: reviews.count
        ? `${reviews.dist[0]} five-star of ${reviews.count}`
        : "Ratings build buyer confidence",
      tone: reviews.count === 0 ? "neutral" : reviews.average >= 4 ? "good" : "warn",
    },
    {
      key: "catalogue",
      label: "Catalogue",
      value: productCount ? String(productCount) : "Empty",
      hint: productCount ? `${coverage}% have photos` : "No products listed",
      tone: productCount === 0 ? "neutral" : coverage >= 80 ? "good" : "warn",
    },
    {
      key: "years",
      label: "Years active",
      value: business.years ? String(business.years) : "—",
      hint: business.years >= 10 ? "Established" : undefined,
      tone: business.years >= 5 ? "good" : "neutral",
    },
    {
      key: "team",
      label: "Team listed",
      value: teamCount ? String(teamCount) : "None",
      hint: teamCount ? undefined : "Named contacts increase replies",
      tone: teamCount > 0 ? "good" : "neutral",
    },
    {
      key: "response",
      label: "Responds in",
      value: business.response || "—",
      hint: business.response ? undefined : "Not published",
      tone: business.response ? "good" : "neutral",
    },
    {
      key: "reach",
      label: "Discoverability",
      value: hasCoords(business) ? "Mapped" : "Not mapped",
      hint: hasCoords(business) ? "Appears in map search" : "Add a pin to appear on the map",
      tone: hasCoords(business) ? "good" : "warn",
    },
  ];

  // ---- half 2: analysis ----
  // The prompt carries only the facts computed above, so the model reasons about
  // real figures rather than inventing them.
  const facts = [
    `Business: ${business.name}`,
    `Category: ${business.industry || business.category || "unspecified"}`,
    `City: ${business.city || "unspecified"}`,
    `Years active: ${business.years || "unknown"}`,
    `GST verified: ${business.gst || business.verified ? "yes" : "no"}`,
    `Exporter: ${business.exporter ? "yes" : "no"}`,
    `Trust score: ${trust || "unknown"}`,
    `Products listed: ${productCount}${productCount ? ` (${coverage}% with photos)` : ""}`,
    `Reviews: ${reviews.count}${reviews.count ? ` averaging ${reviews.average.toFixed(1)} of 5` : ""}`,
    `Team members listed: ${teamCount}`,
    `Response time published: ${business.response || "no"}`,
    `Map location set: ${hasCoords(business) ? "yes" : "no"}`,
    `Opening hours published: ${hasHours(business) ? "yes" : "no"}`,
    `Profile completeness: ${completeness}%`,
    gaps.length ? `Missing details: ${gaps.map((g) => g.label).join(", ")}` : "No missing details",
  ].join("\n");

  const res = await askUnikAi({
    prompt:
      `You are analysing a business listing on Unikbiz, an Indian B2B network. ` +
      `Using ONLY the facts below, give a short assessment for someone deciding ` +
      `whether to trade with this business. Cover: strengths, risks or gaps, and ` +
      `the highest-impact next step. Do not invent numbers or facts that are not ` +
      `listed. Reply as 4 to 6 short bullet points.\n\n${facts}`,
  });

  const analysis = res.message.bullets?.length
    ? res.message.bullets
    : res.message.text
      ? [res.message.text]
      : [];

  return {
    completeness,
    metrics,
    gaps,
    reviews,
    productCount,
    teamCount,
    analysis,
    providerLabel: res.providerLabel,
    aiOffline: !!res.offline,
  };
}
