/**
 * The business directory's industry taxonomy — the same idea as
 * `community-face.ts`'s per-community colour, applied to categories instead.
 *
 * WHY A TAXONOMY AT ALL
 *
 * `businesses.category` is free text a business owner typed at signup
 * ("Manufacturing", "IT Services", "textile trading" — anything), so there
 * is no fixed list to read categories off directly. Grouping the directory
 * the way the Communities hub groups districts (state → district tiles)
 * needs a stable, finite set of buckets to tile — these 13, chosen to match
 * how real Indian B2B/MSME directories (IndiaMART, TradeIndia, Justdial)
 * split their own top-level categories, since that is what business owners
 * here are already used to picking from. Each bucket carries a regex that
 * classifies whatever free text a business actually has; nothing here
 * changes what an owner can type.
 *
 * ORDER MATTERS: bucketOf checks top to bottom and returns the first match,
 * so a more specific pattern (e.g. "software" → Technology) has to come
 * before a broader catch-all (e.g. "service" → Professional Services) or
 * the broad one would swallow it first.
 */

export type BusinessCategory = {
  key: string;
  label: string;
  /** An Ionicons name — resolved through the generic AppIcon, not a named
      Reicon export, since this set needs glyphs (factory, wheat, flask…)
      the curated Reicon re-export list doesn't carry yet. */
  icon: string;
  color: string;
  match: RegExp;
};

export const BUSINESS_CATEGORIES: readonly BusinessCategory[] = [
  {
    key: "manufacturing",
    label: "Manufacturing",
    icon: "construct-outline",
    color: "#14406E",
    match: /manufactur|factory|industrial|metal|steel|forge|machin|packag|engineer/,
  },
  {
    key: "textiles",
    label: "Textiles & Apparel",
    icon: "shirt-outline",
    color: "#E11D48",
    match: /textile|garment|apparel|fabric|yarn|cloth|cotton|silk|weav/,
  },
  {
    key: "agriculture",
    label: "Agriculture & Food",
    icon: "nutrition-outline",
    color: "#16A34A",
    match: /agro|agri|farm|food|grain|fruit|spice|tea\b|coffee|dairy|poultry|fisher/,
  },
  {
    key: "technology",
    label: "Technology & IT",
    icon: "laptop-outline",
    color: "#4F46E5",
    match: /software|\btech\b|information technology|\bit\b|computer|digital|cyber|\bsaas\b|app development/,
  },
  {
    key: "construction",
    label: "Construction & Hardware",
    icon: "hammer-outline",
    color: "#D97706",
    match: /hardware|construct|cement|pipe|paint|tile|sanitary|plumb|civil/,
  },
  {
    key: "chemicals",
    label: "Chemicals & Pharma",
    icon: "flask-outline",
    color: "#7C3AED",
    match: /chem|pharma|plastic|polymer|\bdrug|fertiliz/,
  },
  {
    key: "jewellery",
    label: "Jewellery & Gems",
    icon: "diamond-outline",
    color: "#C79A2E",
    match: /jewel|gem\b|\bgold\b|\bsilver\b|diamond/,
  },
  {
    key: "automotive",
    label: "Automotive",
    icon: "car-outline",
    color: "#0891B2",
    match: /\bauto\b|automotive|\bcar\b|\bbike\b|\bmotor\b|vehicle|garage/,
  },
  {
    key: "logistics",
    label: "Logistics & Warehousing",
    icon: "cube-outline",
    color: "#78716C",
    match: /logistic|transport|freight|courier|cargo|warehouse|shipping/,
  },
  {
    key: "electronics",
    label: "Electronics & Electrical",
    icon: "flash-outline",
    color: "#CA8A04",
    match: /electron|appliance|gadget|mobile phone|semiconductor|electrical/,
  },
  {
    key: "retail",
    label: "Retail & Trading",
    icon: "storefront-outline",
    color: "#EA580C",
    match: /retail|\bstore\b|shop\b|bazaar|market|trading|wholesale|supermarket/,
  },
  {
    key: "healthcare",
    label: "Healthcare & Wellness",
    icon: "medkit-outline",
    color: "#DC2626",
    match: /health|clinic|hospital|\bcare\b|wellness|diagnostic|dental/,
  },
  {
    key: "services",
    label: "Professional Services",
    icon: "briefcase-outline",
    color: "#475569",
    match: /service|consult|agency|legal|finance|audit|\btax\b|marketing|\bdesign\b|studio|education|training|\bhr\b/,
  },
] as const;

export const OTHER_CATEGORY: BusinessCategory = {
  key: "other",
  label: "Other Businesses",
  icon: "business-outline",
  color: "#64748B",
  match: /(?:)/,
};

const BY_KEY = new Map(BUSINESS_CATEGORIES.map((c) => [c.key, c]));

/** Classifies a business's free-text category into one of the 13 buckets,
    falling back to "Other" for anything none of them recognise. */
export function bucketOf(category: string | null | undefined): BusinessCategory {
  const c = (category || "").toLowerCase();
  for (const bucket of BUSINESS_CATEGORIES) {
    if (bucket.match.test(c)) return bucket;
  }
  return OTHER_CATEGORY;
}

export function categoryByKey(key: string | null): BusinessCategory | null {
  if (!key) return null;
  return BY_KEY.get(key) ?? (key === OTHER_CATEGORY.key ? OTHER_CATEGORY : null);
}
