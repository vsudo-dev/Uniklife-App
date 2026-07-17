import type { LucideIcon } from "lucide-react";
import { BadgeCheck, Rocket, Sparkles, TrendingUp } from "lucide-react";

/* ---------------------------------------------------------------------------
   Subscription & monetization catalogue — single source of truth for the
   pricing cards, feature matrix, checkout and billing screens.
--------------------------------------------------------------------------- */

export type PlanId = "free" | "starter" | "professional" | "business" | "enterprise";
export type BillingCycle = "monthly" | "yearly";

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  monthly: number | null; // null = custom (Enterprise)
  yearly: number | null; // total per-year price (already discounted)
  popular?: boolean;
  aiCredits: string;
  storage: string;
  highlights: string[];
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    tagline: "Everything to get your business online",
    monthly: 0,
    yearly: 0,
    aiCredits: "100 / mo",
    storage: "2 GB",
    highlights: [
      "1 business included",
      "Business profile & feed",
      "Marketplace & messaging",
      "Communities & basic search",
      "Limited AI (100 credits)",
    ],
  },
  {
    id: "starter",
    name: "Starter",
    tagline: "Start selling and get found",
    monthly: 499,
    yearly: 4790,
    aiCredits: "500 / mo",
    storage: "20 GB",
    highlights: [
      "1 business included",
      "Everything in Free",
      "Product catalogue",
      "Business insights + basic CRM",
      "Priority search + custom URL",
      "Verification request",
    ],
  },
  {
    id: "professional",
    name: "Professional",
    tagline: "Grow faster with AI & automation",
    monthly: 1499,
    yearly: 14390,
    popular: true,
    aiCredits: "2,000 / mo",
    storage: "100 GB",
    highlights: [
      "3 businesses included",
      "Everything in Starter",
      "Unlimited products & services",
      "AI Business Advisor",
      "Advanced analytics + reports",
      "Lead management + automation",
    ],
  },
  {
    id: "business",
    name: "Business",
    tagline: "Scale your whole team",
    monthly: 3999,
    yearly: 38390,
    aiCredits: "10,000 / mo",
    storage: "1 TB",
    highlights: [
      "10 businesses included",
      "Everything in Professional",
      "Team, roles & branches",
      "Advanced CRM + sales pipeline",
      "Workflow automation + API",
      "Premium badge & priority",
    ],
  },
  {
    id: "enterprise",
    name: "Enterprise",
    tagline: "Custom, secure and dedicated",
    monthly: null,
    yearly: null,
    aiCredits: "Unlimited",
    storage: "Unlimited",
    highlights: [
      "Unlimited businesses",
      "Everything in Business",
      "Unlimited team + SSO",
      "Private AI + custom domain",
      "Enterprise analytics + compliance",
      "Dedicated success manager",
    ],
  },
];

/** Included business profiles by account subscription (Business Profiles module). */
export const INCLUDED_BUSINESSES: Record<PlanId, number> = {
  free: 1,
  starter: 1,
  professional: 3,
  business: 10,
  enterprise: -1, // unlimited
};

export const PLAN_ORDER: PlanId[] = ["free", "starter", "professional", "business", "enterprise"];
export const planRank = (id: PlanId) => PLAN_ORDER.indexOf(id);
export const getPlan = (id: PlanId | string): Plan =>
  PLANS.find((p) => p.id === id) ?? {
    id: id as PlanId,
    name: String(id),
    tagline: "",
    monthly: 0,
    yearly: 0,
    aiCredits: "—",
    storage: "—",
    highlights: [],
  };

export function priceFor(plan: Plan, cycle: BillingCycle): { amount: number | null; per: string; sub?: string } {
  if (plan.monthly === null) return { amount: null, per: "" };
  if (plan.monthly === 0) return { amount: 0, per: "forever" };
  if (cycle === "yearly") {
    return { amount: Math.round((plan.yearly ?? 0) / 12), per: "/mo", sub: `₹${plan.yearly!.toLocaleString("en-IN")} billed yearly` };
  }
  return { amount: plan.monthly, per: "/mo", sub: "billed monthly" };
}

export function yearlySavingPct(plan: Plan): number {
  if (!plan.monthly || !plan.yearly) return 0;
  return Math.round((1 - plan.yearly / (plan.monthly * 12)) * 100);
}

/* Amount actually charged today for a cycle (yearly = full year up-front). */
export function chargeFor(plan: Plan, cycle: BillingCycle): number | null {
  if (plan.monthly === null) return null;
  return cycle === "yearly" ? plan.yearly : plan.monthly;
}

/* ------------------------------- matrix ---------------------------------- */

export type MatrixRow = { label: string; values: Record<PlanId, string | boolean> };

export const MATRIX: MatrixRow[] = [
  { label: "Business profile", values: { free: true, starter: true, professional: true, business: true, enterprise: true } },
  { label: "Marketplace listings", values: { free: "3", starter: "50", professional: "Unlimited", business: "Unlimited", enterprise: "Unlimited" } },
  { label: "Messages", values: { free: "Limited", starter: true, professional: true, business: true, enterprise: true } },
  { label: "AI credits / mo", values: { free: "100", starter: "500", professional: "2,000", business: "10,000", enterprise: "Unlimited" } },
  { label: "CRM", values: { free: false, starter: "Basic", professional: "Full", business: "Advanced", enterprise: "Enterprise" } },
  { label: "Analytics", values: { free: "Basic", starter: "Basic", professional: "Advanced", business: "Advanced", enterprise: "Enterprise" } },
  { label: "Automation", values: { free: false, starter: false, professional: true, business: true, enterprise: true } },
  { label: "Team members", values: { free: "1", starter: "1", professional: "3", business: "Unlimited", enterprise: "Unlimited" } },
  { label: "Storage", values: { free: "2 GB", starter: "20 GB", professional: "100 GB", business: "1 TB", enterprise: "Unlimited" } },
  { label: "API access", values: { free: false, starter: false, professional: false, business: true, enterprise: true } },
  { label: "Premium trust badge", values: { free: false, starter: false, professional: false, business: true, enterprise: true } },
  { label: "Support", values: { free: "Community", starter: "Email", professional: "Priority", business: "Priority", enterprise: "Dedicated" } },
];

/* ------------------------------- add-ons --------------------------------- */

export type Addon = { name: string; desc: string; price: string; icon: LucideIcon };

export const ADDONS: Addon[] = [
  { name: "AI credit pack", desc: "Top up 5,000 extra AI credits", price: "₹499", icon: Sparkles },
  { name: "Business verification", desc: "GST + premium trust badge review", price: "₹999", icon: BadgeCheck },
  { name: "Featured listing", desc: "Homepage + trending for 7 days", price: "₹1,499", icon: TrendingUp },
  { name: "Marketplace boost", desc: "Priority in search & RFQ matching", price: "₹799", icon: Rocket },
];

/* ------------------------- admin-managed pricing ------------------------- */
/* Admin edits these in /admin/finance; the consumer pricing/checkout read the
   overrides from the store so admin changes flow through end-to-end. */

export type PlanPrices = Record<PlanId, { monthly: number | null; yearly: number | null }>;

export const seedPlanPrices = (): PlanPrices =>
  Object.fromEntries(PLANS.map((p) => [p.id, { monthly: p.monthly, yearly: p.yearly }])) as PlanPrices;

/* Merge admin price overrides onto a static plan definition. */
export function withPrices(plan: Plan, prices: PlanPrices): Plan {
  const o = prices[plan.id];
  return o ? { ...plan, monthly: o.monthly, yearly: o.yearly } : plan;
}

/* --------------------------------- coupons -------------------------------- */

export type Coupon = {
  id?: string;
  code: string;
  kind: "percent" | "flat";
  value: number;
  appliesTo: PlanId | "all";
  active: boolean;
  uses: number;
  maxUses: number | null;
  /** Max redemptions per signed-in user (1 = one-person once). */
  maxUsesPerUser?: number;
  /** If set, only these emails can redeem. */
  allowedEmails?: string[];
  expiry: string;
};

export const SEED_COUPONS: Coupon[] = [
  { code: "GROW20", kind: "percent", value: 20, appliesTo: "all", active: true, uses: 342, maxUses: null, expiry: "31 Dec 2026" },
  { code: "STARTUP50", kind: "percent", value: 50, appliesTo: "professional", active: true, uses: 88, maxUses: 500, expiry: "30 Sep 2026" },
  { code: "FLAT500", kind: "flat", value: 500, appliesTo: "business", active: false, uses: 12, maxUses: 100, expiry: "Expired" },
];

export function couponLabel(c: Coupon): string {
  return c.kind === "percent" ? `${c.value}% off` : `₹${c.value} off`;
}

export function applyCoupon(amount: number, c: Coupon): number {
  if (c.kind === "percent") return Math.max(0, Math.round(amount * (1 - c.value / 100)));
  return Math.max(0, amount - c.value);
}

/* ----------------------- complimentary memberships ----------------------- */

export type CompMember = { name: string; email: string; plan: PlanId; months: number; reason: string };

export const SEED_COMPS: CompMember[] = [
  { name: "Ananya Iyer", email: "ananya@scaleup.studio", plan: "business", months: 12, reason: "Mentor partner" },
  { name: "Surat Textile Exporters", email: "admin@surattex.in", plan: "enterprise", months: 6, reason: "Community partner" },
];
