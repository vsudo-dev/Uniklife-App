/**
 * Subscription plans — web `src/lib/plans.ts` (RN, no Lucide).
 */

export type PlanId = "free" | "pro" | "max";
export type BillingCycle = "monthly" | "yearly";

export type Plan = {
  id: PlanId;
  name: string;
  tagline: string;
  monthly: number | null;
  yearly: number | null;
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
      "Standard AI + basic analytics",
      "Verified business eligibility",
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
    ],
  },
];

const PLAN_ALIASES: Record<string, PlanId> = {
  free: "free",
  starter: "free",
  pro: "pro",
  professional: "pro",
  max: "max",
  enterprise: "max",
  business: "max",
};

export function normalizePlanId(id: string | undefined | null): PlanId {
  if (!id) return "free";
  return PLAN_ALIASES[id.toLowerCase()] ?? "free";
}

export const getPlan = (id: PlanId | string): Plan => {
  const key = normalizePlanId(id);
  return PLANS.find((p) => p.id === key) ?? PLANS[0];
};

export function priceFor(
  plan: Plan,
  cycle: BillingCycle,
): { amount: number | null; per: string; sub?: string } {
  if (plan.monthly === null) return { amount: null, per: "" };
  if (plan.monthly === 0) return { amount: 0, per: "forever" };
  if (cycle === "yearly") {
    return {
      amount: Math.round((plan.yearly ?? 0) / 12),
      per: "/mo",
      sub: `₹${(plan.yearly ?? 0).toLocaleString("en-IN")} billed yearly`,
    };
  }
  return { amount: plan.monthly, per: "/mo", sub: "billed monthly" };
}

export function formatInr(amount: number): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount).toLocaleString("en-IN")}`;
  }
}
