import type { LucideIcon } from "lucide-react";
import { BadgeCheck, Rocket, Sparkles, TrendingUp } from "lucide-react";

/* ---------------------------------------------------------------------------
   Subscription & monetization catalogue — single source of truth for the
   pricing cards, feature matrix, checkout and billing screens.
--------------------------------------------------------------------------- */

export type PlanId = "free" | "pro" | "max";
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
  /**
   * Which cycles this plan is actually sold on (admin: monthly_enabled /
   * yearly_enabled). Optional, and treated as true when absent, so the static
   * PLANS fallback below keeps offering both.
   *
   * Distinct from the price being null, which means "contact sales".
   */
  monthlyEnabled?: boolean;
  yearlyEnabled?: boolean;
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
    id: "pro",
    name: "Pro",
    tagline: "For active founders, SMEs & professionals",
    monthly: 499,
    yearly: 4999,
    popular: true,
    aiCredits: "100 / mo",
    storage: "5 GB",
    highlights: [
      "Everything in Free",
      "Full messaging & networking",
      "Business enquiries & quotations",
      "Collaborations & city clubs",
      "Standard AI + basic analytics",
      "Verified business eligibility",
      "100 posts/mo · 50 catalogue · 5 GB",
    ],
  },
  {
    id: "max",
    name: "Max",
    tagline: "Maximum functionality for serious businesses",
    monthly: 799,
    yearly: 7999,
    aiCredits: "500 / mo",
    storage: "20 GB",
    highlights: [
      "Everything in Pro",
      "Advanced business & lead analytics",
      "Advanced AI access",
      "Premium LMS & events",
      "Priority business visibility",
      "Unlimited posts & connections (fair use)",
      "250 catalogue · 20 GB · 250 MB uploads",
    ],
  },
];

/** Included business profiles by account subscription (Business Profiles module). */
export const INCLUDED_BUSINESSES: Record<PlanId, number> = {
  free: 1,
  pro: 1,
  max: 3,
};

export const PLAN_ORDER: PlanId[] = ["free", "pro", "max"];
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

/** True when this plan is sold on this cycle. Absent flags mean "yes". */
export function cycleAvailable(plan: Plan, cycle: BillingCycle): boolean {
  return cycle === "monthly" ? plan.monthlyEnabled !== false : plan.yearlyEnabled !== false;
}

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
  { label: "Direct messaging", values: { free: false, pro: true, max: true } },
  { label: "Posts / mo", values: { free: "10", pro: "100", max: "Unlimited" } },
  { label: "Connections / mo", values: { free: "10", pro: "100", max: "Unlimited" } },
  { label: "Quotations / mo", values: { free: false, pro: "100", max: "Unlimited" } },
  { label: "Catalogue items", values: { free: "3", pro: "50", max: "250" } },
  { label: "Storage", values: { free: "100 MB", pro: "5 GB", max: "20 GB" } },
  { label: "Max upload size", values: { free: "5 MB", pro: "50 MB", max: "250 MB" } },
  { label: "AI requests / mo", values: { free: false, pro: "100", max: "500" } },
  { label: "Business analytics", values: { free: false, pro: "Basic", max: "Advanced" } },
  { label: "Collaborations & city clubs", values: { free: false, pro: true, max: true } },
  { label: "Premium LMS & events", values: { free: false, pro: false, max: true } },
  { label: "Verification eligibility", values: { free: false, pro: true, max: "Premium" } },
  { label: "Search visibility", values: { free: "Standard", pro: "Boosted", max: "Highest" } },
  { label: "Support", values: { free: "Community", pro: "Priority", max: "Priority" } },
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
  { code: "STARTUP50", kind: "percent", value: 50, appliesTo: "pro", active: true, uses: 88, maxUses: 500, expiry: "30 Sep 2026" },
  { code: "FLAT500", kind: "flat", value: 500, appliesTo: "max", active: false, uses: 12, maxUses: 100, expiry: "Expired" },
];

export function couponLabel(c: Coupon): string {
  return c.kind === "percent" ? `${c.value}% off` : `₹${c.value} off`;
}

export function applyCoupon(amount: number, c: Coupon): number {
  if (c.kind === "percent") return Math.max(0, Math.round(amount * (1 - c.value / 100)));
  return Math.max(0, amount - c.value);
}

/* --------------------- personalized plan recommender --------------------- */
/* Turns the signed-in member's real behaviour & usage into a plan suggestion.
   Pure + synchronous so the pricing screen can recompute it live (no toast). */

export type PlanSignals = {
  current: PlanId;
  /** Catalogue / products listed (free 3 · pro 50 · max 250). */
  catalogue: number;
  /** Posts authored (free 10/mo · pro 100/mo · max unlimited). */
  posts: number;
  /** Accepted connections (free 10/mo · pro 100/mo). */
  connections: number;
  /** Active DM threads (free has no direct messaging). */
  conversations: number;
  /** Quotations / enquiries raised (free none). */
  rfqs: number;
  /** Business profiles owned (max includes 3). */
  businesses: number;
  /** Courses enrolled (premium LMS is max-only). */
  enrolled: number;
  /** Sells to export markets — leans on highest search visibility. */
  exporter: boolean;
};

export type PlanRecommendation = {
  planId: PlanId;
  /** Human-readable, number-backed justifications tied to their usage. */
  reasons: string[];
  /** How strongly the signals point at this plan. */
  confidence: "high" | "medium" | "low";
  /** True when they already own the right plan (affirm, don't upsell). */
  isCurrent: boolean;
};

export function recommendPlan(sig: PlanSignals): PlanRecommendation {
  const proReasons: string[] = [];
  const maxReasons: string[] = [];

  // Signals that outgrow Free → Pro.
  if (sig.conversations > 0) proReasons.push(`You're running ${sig.conversations} chat${sig.conversations === 1 ? "" : "s"} — direct messaging needs Pro`);
  if (sig.rfqs > 0) proReasons.push(`${sig.rfqs} quotation${sig.rfqs === 1 ? "" : "s"} raised — enquiries & quotes are Pro`);
  if (sig.posts > 10) proReasons.push(`${sig.posts} posts published — Free is capped at 10/mo`);
  if (sig.connections > 10) proReasons.push(`${sig.connections} connections — Free is capped at 10/mo`);
  if (sig.catalogue > 3) proReasons.push(`${sig.catalogue} catalogue items — Free caps at 3`);

  // Signals that outgrow Pro → Max.
  if (sig.catalogue > 50) maxReasons.push(`${sig.catalogue} catalogue items — beyond Pro's 50`);
  if (sig.posts > 100) maxReasons.push(`${sig.posts} posts published — Pro caps at 100/mo`);
  if (sig.connections > 100) maxReasons.push(`${sig.connections} connections — Pro caps at 100/mo`);
  if (sig.businesses > 1) maxReasons.push(`${sig.businesses} business profiles — Max includes 3`);
  if (sig.enrolled > 0) maxReasons.push(`Learning ${sig.enrolled} course${sig.enrolled === 1 ? "" : "s"} — premium LMS is Max`);
  if (sig.exporter) maxReasons.push("Exporter — Max gives highest search visibility & advanced lead analytics");

  let planId: PlanId = "free";
  let reasons: string[] = [];
  if (maxReasons.length) {
    planId = "max";
    reasons = maxReasons.slice(0, 3);
  } else if (proReasons.length) {
    planId = "pro";
    reasons = proReasons.slice(0, 3);
  } else {
    planId = "free";
    reasons = ["Your activity fits Free comfortably — upgrade when you start messaging, quoting or listing more"];
  }

  const strength = Math.max(maxReasons.length, proReasons.length);
  const confidence: PlanRecommendation["confidence"] = strength >= 3 ? "high" : strength >= 1 ? "medium" : "low";

  return { planId, reasons, confidence, isCurrent: planId === sig.current };
}

/* ----------------------- complimentary memberships ----------------------- */

export type CompMember = { name: string; email: string; plan: PlanId; months: number; reason: string };

/**
 * Complimentary memberships start empty.
 *
 * This previously seeded two invented grants (a named "mentor partner" and a
 * "community partner") straight into the admin console's comps list, where they
 * read as real awarded memberships.
 */
export const SEED_COMPS: CompMember[] = [];

/* ---- upgrade proration (display) ---------------------------------------- */

/**
 * What an upgrade will cost part-way through a paid period.
 *
 * MIRRORS supabase/functions/checkout/index.ts. The server is the authority — it
 * derives the charge from subscription_plans and creates the Razorpay order — and
 * this exists only so the dialog can show the figure BEFORE the user commits.
 * Without it the dialog quotes ₹7,999 and Razorpay then asks for ₹822, which reads
 * as a bug even though the cheaper number is the real one.
 *
 * The duplication is deliberate and unavoidable: the edge function runs on Deno and
 * cannot import from this app. If the model changes, both change — the two are
 * cross-referenced in comments for exactly that reason.
 *
 * Two cases, because they need different arithmetic:
 *   same cycle, higher tier — keep the renewal date, charge the price DIFFERENCE for
 *     the days remaining (Hotstar's behaviour, Stripe's default)
 *   monthly to yearly — credit the unused monthly value against the yearly price and
 *     start a fresh year, since a whole new term is being bought
 */
export function upgradeProration(args: {
  fromKey: string;
  fromCycle: BillingCycle | string;
  fromPrice: number;
  toKey: string;
  toCycle: BillingCycle;
  toPrice: number;
  periodEnd: string | null;
  /** Only an actually-paying subscription earns credit; a comp paid nothing. */
  status?: string | null;
  /**
   * How the current plan was obtained. 'import' (an admin bulk grant) and 'comp' are
   * given away, so they earn no credit — the server refuses them, and a dialog that
   * offered one would quote a price Razorpay then contradicts.
   */
  fromSource?: string | null;
}): {
  due: number;
  credit: number;
  remainingDays: number;
  totalDays: number;
  /** True when the renewal date is unchanged; false when a new term starts. */
  keepsRenewal: boolean;
  /** The cycle the credit is measured in, for the copy. */
  creditCycle: "monthly" | "yearly";
} | null {
  const { fromKey, fromCycle, fromPrice, toKey, toCycle, toPrice, periodEnd, status } = args;
  if (status && status !== "active") return null;
  if (args.fromSource === "import" || args.fromSource === "comp") return null;
  if (!periodEnd) return null;
  if (fromPrice <= 0) return null;

  const sameCycle = fromCycle === toCycle;
  const monthlyToYearly = fromCycle === "monthly" && toCycle === "yearly";
  if (!sameCycle && !monthlyToYearly) return null;
  // Same cycle needs a strictly higher tier. Monthly to yearly at the same tier is a
  // real change worth crediting, so it only needs "not a downgrade".
  const toRank = planRank(toKey as PlanId);
  const fromRank = planRank(fromKey as PlanId);
  if (sameCycle ? toRank <= fromRank : toRank < fromRank) return null;

  const end = new Date(periodEnd).getTime();
  if (!Number.isFinite(end)) return null;
  const now = Date.now();
  if (end <= now) return null;

  // The term being credited is the one the customer is currently ON, so walk back by
  // fromCycle — not the cycle being bought. There is no stored period start, and this
  // is exact for both including leap years.
  const startD = new Date(end);
  if (fromCycle === "yearly") startD.setFullYear(startD.getFullYear() - 1);
  else startD.setMonth(startD.getMonth() - 1);
  const totalMs = end - startD.getTime();
  if (totalMs <= 0) return null;

  const remainingMs = Math.min(end - now, totalMs);
  const fraction = remainingMs / totalMs;

  // Same cycle: pay the price difference over the days left, keep the renewal date.
  // Monthly to yearly: the unused monthly value comes off a full new year.
  const due = sameCycle
    ? Math.max(0, Math.round(Math.max(0, toPrice - fromPrice) * fraction))
    : Math.max(0, toPrice - Math.round(fromPrice * fraction));

  return {
    due,
    credit: Math.max(0, toPrice - due),
    remainingDays: Math.max(0, Math.ceil(remainingMs / 86_400_000)),
    totalDays: Math.max(1, Math.round(totalMs / 86_400_000)),
    keepsRenewal: sameCycle,
    creditCycle: fromCycle === "yearly" ? "yearly" : "monthly",
  };
}
