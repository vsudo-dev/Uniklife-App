"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  Download,
  HardDrive,
  Loader2,
  Sparkles,
  Users,
} from "@/components/ui/icons";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { useEntitlements } from "@/lib/entitlements";
import { freeAccessEndsLabel, freeAccessPlanLabel, useFreeAccess } from "@/lib/free-access";
import { listPlans, loadUserSubscription } from "@/lib/monetization";
import { getPlan, priceFor, withPrices, type PlanId } from "@/lib/plans";
import { listMyPayments } from "@/lib/user-settings";
import { getState, setBillingCycle, setPlan, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const AI_LIMIT: Record<PlanId, number> = {
  free: 0,
  pro: 100,
  max: 500,
};
const STORAGE_GB: Record<PlanId, number> = {
  free: 0.1, // 100 MB
  pro: 5,
  max: 20,
};
const SEATS: Record<PlanId, number> = {
  free: 1,
  pro: 1,
  max: 3,
};

function Meter({
  label,
  used,
  limit,
  unit,
  icon: Icon,
  tone,
}: {
  label: string;
  used: number;
  limit: number;
  unit: string;
  icon: typeof Sparkles;
  tone: string;
}) {
  const unlimited = !isFinite(limit);
  const pct = unlimited ? 12 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[13px] font-bold">
          <Icon className={cn("size-4", tone)} /> {label}
        </span>
        <span className="text-[11px] font-semibold tabular-nums text-ink-3">
          {used.toLocaleString("en-IN")}
          {unit} {unlimited ? "used" : `/ ${limit.toLocaleString("en-IN")}${unit}`}
        </span>
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-card-2">
        <div
          className={cn(
            "h-full rounded-full",
            pct > 85 ? "bg-danger" : pct > 65 ? "bg-warning" : "bg-brand",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">
        {unlimited ? "Unlimited on your plan" : `${Math.max(0, 100 - pct)}% remaining this cycle`}
      </p>
    </div>
  );
}

/**
 * "…plus free Max for everyone until 14 Aug."
 *
 * Not dismissible, unlike the app-wide banner: without it the tier badge reads
 * MAX while this page reads Free, and the only explanation was a strip the user
 * may already have closed.
 */
function PromoLine() {
  const { config, live } = useFreeAccess();
  const { access } = useEntitlements();
  if (!live || access.source !== "promo") return null;
  const ends = freeAccessEndsLabel(config.expiresAt);
  return (
    <div className="flex items-center gap-2 border-b border-line bg-brand/5 px-5 py-2 text-[12px] font-semibold text-brand">
      <Sparkles className="size-3.5 shrink-0" />
      <span className="min-w-0">
        Plus free {freeAccessPlanLabel(config.planKey)} for every member
        {ends ? ` until ${ends}` : ""} — nothing to pay, and your plan above is unchanged.
      </span>
    </div>
  );
}

export function BillingScreen() {
  const router = useRouter();
  const planId = useStore((s) => s.plan);
  const cycle = useStore((s) => s.billingCycle);
  const planPrices = useStore((s) => s.planPrices);
  const authUser = useStore((s) => s.authUser);
  const [loading, setLoading] = useState(true);
  const [subStatus, setSubStatus] = useState<string>("active");
  /**
   * Is a monthly/yearly choice actually on offer?
   *
   * Starts false so the control cannot appear and then disappear — the same flicker
   * the pricing screen had. Filled from the effective flag once plans load.
   */
  const [cycleChoice, setCycleChoice] = useState(false);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [payments, setPayments] = useState<
    { id: string; planKey: string; cycle: string; amountInr: number; status: string; createdAt: string }[]
  >([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    // listPlans(false) returns the EFFECTIVE monthly flag — per-plan ANDed with the
    // global switch — so this needs no knowledge of that rule.
    const [sub, pays, plans] = await Promise.all([
      loadUserSubscription(),
      listMyPayments(30),
      listPlans(false),
    ]);
    // A choice only means something when both cycles are actually sellable.
    const monthlySold = plans.data.some((d) => d.monthly_enabled);
    const yearlySold = plans.data.some((d) => d.yearly_enabled);
    setCycleChoice(monthlySold && yearlySold);

    /**
     * Correct a stale stored preference.
     *
     * billingCycle is persisted, so anyone who used the app while monthly was on
     * sale still has "monthly" saved and would keep seeing monthly prices and a
     * "monthly" chip after it was withdrawn. Only when they are NOT actually billed
     * monthly — a real monthly subscription is their terms, not a preference, and
     * must keep showing as it is.
     */
    const billedMonthly = sub?.cycle === "monthly";
    /**
     * Read the cycle from the store, not from the closure.
     *
     * refresh is a useCallback with no deps, so `cycle` from the render scope would
     * be frozen at whatever it was on first mount — correct today, because refresh
     * runs on mount, and quietly wrong the first time anything else calls it.
     */
    const storedCycle = getState().billingCycle;
    if (!monthlySold && !billedMonthly && storedCycle === "monthly" && yearlySold) {
      setBillingCycle("yearly");
    }
    if (sub) {
      setPlan(sub.planKey as PlanId, sub.cycle, { quiet: true });
      setSubStatus(sub.status);
    }
    setPayments(pays);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, authUser?.id]);

  const plan = withPrices(getPlan(planId), planPrices);
  const price = priceFor(plan, cycle);
  const paid = plan.monthly !== null && plan.monthly > 0;

  // Honest usage placeholders until usage metering tables exist
  const aiUsed = 0;
  const storageUsed = 0;
  const seatsUsed = 1;

  if (!authUser) {
    return (
      <div className="card p-6 text-center text-[13px] text-ink-3">
        Sign in to view billing.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading billing…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="page-title text-xl">Billing & plan</h2>
        <p className="page-sub">Live subscription from your Uniklife account.</p>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-gradient-to-br from-brand/10 via-transparent to-ai/10 p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold tracking-tight">{plan.name}</h2>
              <Chip className="bg-brand/10 font-semibold capitalize text-brand">{cycle}</Chip>
              <Chip
                className={cn(
                  "font-semibold capitalize",
                  subStatus === "active" || subStatus === "comp"
                    ? "bg-success/10 text-success"
                    : "bg-warning/10 text-warning",
                )}
              >
                {subStatus}
              </Chip>
            </div>
            <p className="mt-0.5 text-xs text-ink-3">{plan.tagline}</p>
          </div>
          <div className="text-right">
            {price.amount !== null && (
              <p className="text-xl font-extrabold tabular-nums">
                ₹{price.amount.toLocaleString("en-IN")}
                <span className="text-xs font-medium text-ink-3">{price.per}</span>
              </p>
            )}
            {paid && periodEnd && (
              <p className="flex items-center justify-end gap-1 text-[11px] text-ink-3">
                <CalendarClock className="size-3" /> Renews{" "}
                {new Date(periodEnd).toLocaleDateString("en-IN")}
              </p>
            )}
          </div>
        </div>
        {/**
          * The card above is what this account PAYS for, which is why the
          * platform-wide giveaway is a separate line rather than a different
          * plan name: showing "Max" here would make an upgrade look like a
          * downgrade on /pricing and would price the proration off a
          * subscription nobody bought. This says both things at once.
          */}
        <PromoLine />
        <div className="flex flex-wrap gap-2 p-4">
          <button type="button" onClick={() => router.push("/pricing")} className={btn("primary", "sm")}>
            <ArrowUpRight className="size-3.5" /> Change plan
          </button>
          {/**
            * Only when both cycles are genuinely on sale.
            *
            * This used to offer "Prefer monthly" unconditionally, write it to the
            * store and toast "Billing cycle set to monthly" — so after monthly was
            * switched off in admin, the billing page still told the customer they had
            * picked a cycle the platform does not sell, and checkout would then
            * refuse it.
            */}
          {cycleChoice ? (
            <button
              type="button"
              onClick={() => {
                const next = cycle === "yearly" ? "monthly" : "yearly";
                setBillingCycle(next);
                toast(`Billing cycle set to ${next} for next checkout`, "info");
              }}
              className={btn("soft", "sm")}
            >
              Prefer {cycle === "yearly" ? "monthly" : "yearly"}
            </button>
          ) : null}
          {!paid && (
            <button type="button" onClick={() => router.push("/pricing")} className={btn("ai", "sm")}>
              <Sparkles className="size-3.5" /> Upgrade
            </button>
          )}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-bold tracking-tight">Plan limits</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Meter
            label="AI credits"
            used={aiUsed}
            limit={AI_LIMIT[planId] ?? 100}
            unit=""
            icon={Sparkles}
            tone="text-ai"
          />
          <Meter
            label="Storage"
            used={storageUsed}
            limit={STORAGE_GB[planId] ?? 2}
            unit=" GB"
            icon={HardDrive}
            tone="text-analytics"
          />
          <Meter
            label="Team seats"
            used={seatsUsed}
            limit={SEATS[planId] ?? 1}
            unit=""
            icon={Users}
            tone="text-brand"
          />
        </div>
        <p className="mt-2 text-[11px] text-ink-3">
          Usage meters fill as AI, storage and team features report live data.
        </p>
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
            <CreditCard className="size-5" />
          </span>
          <div>
            <p className="text-[13px] font-bold">{authUser.email}</p>
            <p className="text-[11px] text-ink-3">Billing email · update at checkout</p>
          </div>
        </div>
        <button type="button" onClick={() => router.push("/pricing")} className={btn("soft", "sm")}>
          Manage
        </button>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold tracking-tight">Payments & invoices</h3>
          {payments.length > 0 && (
            <button
              type="button"
              onClick={() => toast("Export coming soon", "info")}
              className={btn("ghost", "sm")}
            >
              <Download className="size-3.5" /> Export
            </button>
          )}
        </div>
        {payments.length === 0 ? (
          <div className="card px-4 py-8 text-center text-[13px] text-ink-3">
            No payments yet. Completed checkouts appear here in real time.
          </div>
        ) : (
          <div className="card divide-y divide-line overflow-hidden">
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold">
                    {p.planKey} · {p.cycle}
                  </p>
                  <p className="text-[11px] text-ink-3">
                    {new Date(p.createdAt).toLocaleString("en-IN")} · {p.status}
                  </p>
                </div>
                <p className="text-[13px] font-extrabold tabular-nums">
                  ₹{p.amountInr.toLocaleString("en-IN")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
