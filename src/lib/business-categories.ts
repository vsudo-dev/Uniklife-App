/**
 * The business directory's industry taxonomy — the web twin of
 * `mobile/lib/business-categories.ts`. Same 13 buckets, same colours, same
 * match order, so a category tile means the same thing on both platforms;
 * only the icon *component* differs, because this file draws from the
 * generated `@/components/ui/icons` re-export instead of a raw Ionicons
 * name string. See the mobile file for why the taxonomy is 13 fixed
 * buckets over free-text `category` rather than reading categories
 * straight from the data.
 */
import {
  Briefcase,
  Car,
  Droplet,
  Factory,
  Gem,
  HeartPulse,
  Laptop,
  Package,
  Shirt,
  ShoppingBasket,
  Store,
  Wrench,
  Zap,
  type LucideIcon,
} from "@/components/ui/icons";

export type BusinessCategory = {
  key: string;
  label: string;
  icon: LucideIcon;
  color: string;
  match: RegExp;
};

export const BUSINESS_CATEGORIES: readonly BusinessCategory[] = [
  {
    key: "manufacturing",
    label: "Manufacturing",
    icon: Factory,
    color: "#14406E",
    match: /manufactur|factory|industrial|metal|steel|forge|machin|packag|engineer/,
  },
  {
    key: "textiles",
    label: "Textiles & Apparel",
    icon: Shirt,
    color: "#E11D48",
    match: /textile|garment|apparel|fabric|yarn|cloth|cotton|silk|weav/,
  },
  {
    key: "agriculture",
    label: "Agriculture & Food",
    icon: ShoppingBasket,
    color: "#16A34A",
    match: /agro|agri|farm|food|grain|fruit|spice|tea\b|coffee|dairy|poultry|fisher/,
  },
  {
    key: "technology",
    label: "Technology & IT",
    icon: Laptop,
    color: "#4F46E5",
    match: /software|\btech\b|information technology|\bit\b|computer|digital|cyber|\bsaas\b|app development/,
  },
  {
    key: "construction",
    label: "Construction & Hardware",
    icon: Wrench,
    color: "#D97706",
    match: /hardware|construct|cement|pipe|paint|tile|sanitary|plumb|civil/,
  },
  {
    key: "chemicals",
    label: "Chemicals & Pharma",
    icon: Droplet,
    color: "#7C3AED",
    match: /chem|pharma|plastic|polymer|\bdrug|fertiliz/,
  },
  {
    key: "jewellery",
    label: "Jewellery & Gems",
    icon: Gem,
    color: "#C79A2E",
    match: /jewel|gem\b|\bgold\b|\bsilver\b|diamond/,
  },
  {
    key: "automotive",
    label: "Automotive",
    icon: Car,
    color: "#0891B2",
    match: /\bauto\b|automotive|\bcar\b|\bbike\b|\bmotor\b|vehicle|garage/,
  },
  {
    key: "logistics",
    label: "Logistics & Warehousing",
    icon: Package,
    color: "#78716C",
    match: /logistic|transport|freight|courier|cargo|warehouse|shipping/,
  },
  {
    key: "electronics",
    label: "Electronics & Electrical",
    icon: Zap,
    color: "#CA8A04",
    match: /electron|appliance|gadget|mobile phone|semiconductor|electrical/,
  },
  {
    key: "retail",
    label: "Retail & Trading",
    icon: Store,
    color: "#EA580C",
    match: /retail|\bstore\b|shop\b|bazaar|market|trading|wholesale|supermarket/,
  },
  {
    key: "healthcare",
    label: "Healthcare & Wellness",
    icon: HeartPulse,
    color: "#DC2626",
    match: /health|clinic|hospital|\bcare\b|wellness|diagnostic|dental/,
  },
  {
    key: "services",
    label: "Professional Services",
    icon: Briefcase,
    color: "#475569",
    match: /service|consult|agency|legal|finance|audit|\btax\b|marketing|\bdesign\b|studio|education|training|\bhr\b/,
  },
] as const;

export const OTHER_CATEGORY: BusinessCategory = {
  key: "other",
  label: "Other Businesses",
  icon: Store,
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
