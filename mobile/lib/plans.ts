/**
 * Subscription plans.
 *
 * The array below used to be the whole story: a hardcoded catalogue the app
 * displayed regardless of what the database said. Two consequences, one of them
 * live and one of them latent.
 *
 * Live: the app offered MONTHLY billing while subscription_plans had
 * monthly_enabled = false on both paid plans. The web pricing screen read the flag
 * and hid monthly; the app did not read it at all, so the two front ends quoted
 * different terms for the same product.
 *
 * Latent: the prices happened to match — pro 499/4999, max 799/7999 — which is
 * luck, not correctness. The next price change in admin would have left the app
 * quoting the old number, and a price is not a detail to be approximately right
 * about.
 *
 * So the catalogue is now fetched from public_plans(), which already returns the
 * effective monthly_enabled — the per-plan flag ANDed with the global billing
 * switch — so the app does not need to know that rule either. The hardcoded array
 * stays as the offline fallback, because a settings screen that renders nothing
 * without a network is worse than one showing last-known terms.
 */
import { supabase } from "@/lib/supabase";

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
  /**
   * Whether this plan may be sold on that cycle right now.
   *
   * Undefined on the offline fallback, where the honest answer is "unknown".
   * Callers should treat undefined as "yearly only" rather than guessing that
   * monthly is available — offering a cycle that is switched off ends in a
   * checkout that cannot complete.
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

/* ---- the live catalogue -------------------------------------------------- */

type PlanRow = {
  key?: string;
  name?: string;
  tagline?: string;
  monthly?: number | string | null;
  yearly?: number | string | null;
  popular?: boolean;
  ai_credits?: string;
  storage?: string;
  highlights?: unknown;
  monthly_enabled?: boolean;
  yearly_enabled?: boolean;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Plans as the platform currently sells them.
 *
 * public_plans() is a SECURITY DEFINER RPC readable by anon, so this works on the
 * signed-out settings screen too. On any failure the hardcoded catalogue is
 * returned rather than an empty list — the screen keeps working, and the missing
 * cycle flags make callers fall back to yearly, which is the safe direction.
 */
export async function fetchPlanCatalog(): Promise<Plan[]> {
  if (!supabase) return PLANS;
  try {
    const { data, error } = await supabase.rpc("public_plans");
    if (error || !Array.isArray(data) || data.length === 0) return PLANS;

    const mapped = (data as PlanRow[])
      .map((r): Plan | null => {
        const id = normalizePlanId(r.key);
        // normalizePlanId falls back to "free"; drop rows whose key we do not model
        // rather than silently rendering an unknown plan as the free one.
        if (!r.key || (r.key !== "free" && r.key !== "pro" && r.key !== "max")) return null;
        const fallback = PLANS.find((p) => p.id === id);
        return {
          id,
          name: r.name || fallback?.name || id,
          tagline: r.tagline || fallback?.tagline || "",
          monthly: num(r.monthly),
          yearly: num(r.yearly),
          popular: r.popular ?? fallback?.popular,
          aiCredits: r.ai_credits || fallback?.aiCredits || "",
          storage: r.storage || fallback?.storage || "",
          highlights: Array.isArray(r.highlights)
            ? (r.highlights as string[])
            : (fallback?.highlights ?? []),
          monthlyEnabled: r.monthly_enabled === true,
          yearlyEnabled: r.yearly_enabled !== false,
        };
      })
      .filter(Boolean) as Plan[];

    return mapped.length ? mapped : PLANS;
  } catch {
    return PLANS;
  }
}

/**
 * Which cycles may actually be sold for this plan.
 *
 * Undefined flags mean the offline fallback is in play, so monthly is reported
 * unavailable: quoting a cycle the server will refuse is worse than showing one
 * option.
 */
export function cyclesFor(plan: Plan): { monthly: boolean; yearly: boolean } {
  return {
    monthly: plan.monthlyEnabled === true,
    yearly: plan.yearlyEnabled !== false,
  };
}

/** The cycle to open on: monthly only when it is genuinely offered. */
export function defaultCycle(plan: Plan): BillingCycle {
  return cyclesFor(plan).monthly ? "monthly" : "yearly";
}
