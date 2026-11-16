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
 * needs a stable, finite set of buckets to tile — these, chosen to match
 * how real Indian B2B/MSME directories (IndiaMART, TradeIndia, Justdial)
 * split their own top-level categories, since that is what business owners
 * here are already used to picking from. Each bucket carries a regex that
 * classifies whatever free text a business actually has; nothing here
 * changes what an owner can type.
 *
 * ORDER MATTERS: bucketOf checks top to bottom and returns the first match,
 * so a more specific pattern has to come before a broader one — Real Estate
 * before Construction ("Real Estate & Construction"), Health before
 * Hospitality ("hospital" is inside "hospitality", hence `hospital\b`),
 * Electrical before Retail ("Electronics & Electrical Trading"), Retail
 * before Media ("Network Marketing" is direct selling), and the broad
 * "service" catch-all last. "car care" is not health (lookbehind on
 * `care`), and "digital marketing" is media, not technology. The bucket set was widened on 2026-09-28 so every
 * category the bulk import produced lands somewhere sensible. Cards show the
 * business's own category text; the bucket only drives chips, colour, icon.
 */

export type BusinessCategory = {
  key: string;
  label: string;
  /** A name for the generic AppIcon. Plain names ("home-outline") resolve
      through the generated Reicon glyphs; "reicon:<name>" names resolve to a
      direct named export of reicon-react-native (REICON_DIRECT in
      app-icon.tsx) for glyphs the generated set doesn't carry, so every
      bucket draws from one Reicon family instead of falling back to
      Ionicons. Kept a string so consumers typing it as string still work. */
  icon: string;
  color: string;
  match: RegExp;
};

export const BUSINESS_CATEGORIES: readonly BusinessCategory[] = [
  {
    key: "realestate",
    label: "Real Estate",
    icon: "home-outline",
    color: "#0F766E",
    match: /real estate|realty|\bpropert(?:y|ies)\b|\bplots?\b/,
  },
  {
    key: "healthcare",
    label: "Health, Beauty & Wellness",
    icon: "reicon:hospital",
    color: "#DC2626",
    match: /hospital\b|hospitals|pharmacy|clinic|health|wellness|beauty|salon|\bspa\b|cosmetic|dental|diagnostic|(?<!\bcar )\bcare\b|ayurved|fitness|\bgym\b/,
  },
  {
    key: "education",
    label: "Education & Training",
    icon: "school-outline",
    color: "#2563EB",
    match: /educat|school|college|coaching|training|tuition|academy|institut/,
  },
  {
    key: "finance",
    label: "Finance & Insurance",
    icon: "wallet-outline",
    color: "#059669",
    match: /insurance|financ|invest|\bbank|\bloans?\b|\bcapital\b|\btax\b|audit|accountin|chartered/,
  },
  {
    key: "automotive",
    label: "Automotive",
    icon: "car-outline",
    color: "#0891B2",
    match: /\bauto\b|automobile|automotive|\bcars?\b|\bbikes?\b|\bmotors?\b|vehicle|garage|tyre/,
  },
  {
    key: "electronics",
    label: "Electrical, Electronics & Energy",
    icon: "flash-outline",
    color: "#CA8A04",
    match: /electr|appliance|gadget|mobile phone|semiconductor|solar|energy|\bpower\b|renewable|utilit/,
  },
  {
    key: "technology",
    label: "Technology & IT",
    icon: "laptop-outline",
    color: "#4F46E5",
    match: /software|\btech\b|information technology|\bit\b|computer|digital(?! marketing)|cyber|\bsaas\b|app development|telecom|networking/,
  },
  {
    key: "jewellery",
    label: "Jewellery & Gems",
    icon: "reicon:diamonds",
    color: "#C79A2E",
    match: /jewel|\bgems?\b|\bgold\b|\bsilver\b|diamond/,
  },
  {
    key: "textiles",
    label: "Textiles & Apparel",
    icon: "reicon:tshirt",
    color: "#E11D48",
    match: /textile|garment|apparel|fabric|yarn|cloth|cotton|silk|weav|saree|boutique/,
  },
  {
    key: "manufacturing",
    label: "Manufacturing & Industrial",
    icon: "reicon:industry",
    color: "#14406E",
    match: /manufactur|factory|industrial|metal|steel|mining|forge|machin|packag|engineer|handicraft|\bmsme\b/,
  },
  {
    key: "chemicals",
    label: "Chemicals & Pharma",
    icon: "reicon:flask",
    color: "#7C3AED",
    match: /chem|pharmaceut|\bpharma\b|plastic|polymer|\bdrugs?\b|fertiliz/,
  },
  {
    key: "agriculture",
    label: "Agriculture & Food",
    icon: "reicon:leaf",
    color: "#16A34A",
    match: /agro|agri|farm|food|beverage|grain|fruit|spice|\btea\b|coffee|dairy|poultry|fisher|cold storage|bakery|sweets/,
  },
  {
    key: "construction",
    label: "Construction & Interiors",
    icon: "reicon:ruler",
    color: "#D97706",
    match: /construct|infrastructure|hardware|building material|cement|pipe|paint|tile|sanitary|plumb|civil|interior|furniture|architect/,
  },
  {
    key: "logistics",
    label: "Logistics & Warehousing",
    icon: "reicon:truck",
    color: "#78716C",
    match: /logistic|transport|freight|courier|cargo|warehouse|shipping|supply chain/,
  },
  {
    key: "hospitality",
    label: "Hospitality & Travel",
    icon: "reicon:airplane",
    color: "#DB2777",
    match: /hotel|hospitality|touris|travel|\bvisa\b|restaurant|resort|catering/,
  },
  {
    key: "retail",
    label: "Retail & Trading",
    icon: "storefront-outline",
    color: "#EA580C",
    match: /retail|\bstores?\b|\bshops?\b|bazaar|\bmarket\b|marketplace|trading|trader|wholesale|distribut|supermarket|fmcg|consumer goods|e-?commerce|online business|direct selling|network marketing|export|import/,
  },
  {
    key: "media",
    label: "Media, Marketing & Events",
    icon: "megaphone-outline",
    color: "#9333EA",
    match: /media|advertis|content|photo|video|event|printing|branding|influencer|marketing|\bsales\b/,
  },
  {
    key: "services",
    label: "Professional Services",
    icon: "briefcase-outline",
    color: "#475569",
    match: /service|consult|agency|legal|professional|freelanc|repair|maintenance|cleaning|security|facility|pest|co-?working|business cent|\bngo\b|social enterprise|tender|government|astro|numerolog|occult|\bhr\b|\bdesign\b|studio/,
  },
] as const;

export const OTHER_CATEGORY: BusinessCategory = {
  key: "other",
  label: "Other Businesses",
  icon: "business-outline",
  color: "#64748B",
  match: /(?:)/,
};

/* A category that says nothing — the importer's "Others", a bare "Service" —
   is "Other", not whichever bucket its one generic word happens to hit. */
const GENERIC = /^(?:others?|misc(?:ellaneous)?|general|services?|business|na|n\/a|-)?$/;

const BY_KEY = new Map(BUSINESS_CATEGORIES.map((c) => [c.key, c]));

/** Classifies a business's free-text category into one of the buckets,
    falling back to "Other" for anything none of them recognise. */
export function bucketOf(category: string | null | undefined): BusinessCategory {
  const c = (category || "").trim().toLowerCase();
  if (GENERIC.test(c)) return OTHER_CATEGORY;
  for (const bucket of BUSINESS_CATEGORIES) {
    if (bucket.match.test(c)) return bucket;
  }
  return OTHER_CATEGORY;
}

export function categoryByKey(key: string | null): BusinessCategory | null {
  if (!key) return null;
  return BY_KEY.get(key) ?? (key === OTHER_CATEGORY.key ? OTHER_CATEGORY : null);
}
