"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Minus, ShieldCheck, Sparkles, Star } from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { CheckoutModal } from "@/components/billing/checkout-modal";
import { dbPlanToUi, listPlans, persistPlanChange } from "@/lib/monetization";
import { setBillingCycle, setPlan, toast, updatePlanPrice, useStore } from "@/lib/store";
import { cycleAvailable, type BillingCycle, ADDONS, MATRIX, PLANS, planRank, priceFor, recommendPlan, type Plan, type PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";

export function PricingScreen() {
  const current = useStore((s) => s.plan);
  const cycle = useStore((s) => s.billingCycle);

  /**
   * Which cycles any visible plan still sells.
   *
   * Read from the live plan rows rather than assumed to be both, because a cycle
   * can be withdrawn per plan in admin.
   */
  /**
   * Yearly only until the catalogue says otherwise.
   *
   * This started as ["monthly","yearly"], so the first paint drew both buttons and
   * the monthly one was then removed when the data arrived — a control that appears
   * and vanishes, which is what read as flicker. Opening from the conservative
   * state means the fetch can only ADD an option, and adding one is not jarring the
   * way removing one is.
   */
  const [cycleOptions, setCycleOptions] = useState<BillingCycle[]>(["yearly"]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { listPlans } = await import("@/lib/monetization");
      const { data } = await listPlans(false);
      if (!alive || data.length === 0) return;
      const opts: BillingCycle[] = [];
      if (data.some((d) => d.monthly_enabled)) opts.push("monthly");
      if (data.some((d) => d.yearly_enabled)) opts.push("yearly");
      if (opts.length === 0) return;
      setCycleOptions(opts);
      /**
       * Land on yearly.
       *
       * Annual is the headline price — it is the cheaper per-month figure and the
       * one the "Save 20%" flash refers to — so opening on monthly makes the product
       * look more expensive than it is. Falls back to whatever single cycle survives
       * when yearly has been withdrawn, so this also covers the "monthly only" case.
       *
       * Applied on mount rather than only when the stored cycle is unavailable: the
       * persisted preference could otherwise pin a returning visitor to monthly
       * forever. Switching within the visit still works normally.
       */
      const preferred: BillingCycle = opts.includes("yearly") ? "yearly" : opts[0];
      if (cycle !== preferred) setBillingCycle(preferred);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * The cycle actually being shown.
   *
   * The stored preference when it is on offer, otherwise the first cycle that is.
   * Derived rather than read straight from the store because billingCycle is
   * persisted and rehydrates independently of the correction above — whichever
   * ran second used to win, which is how the page ended up pricing every card at
   * "—" and offering to switch to the cycle it was already on.
   */
  const activeCycle: BillingCycle = cycleOptions.includes(cycle)
    ? cycle
    : (cycleOptions[0] ?? "yearly");
  const authUser = useStore((s) => s.authUser);
  const [catalog, setCatalog] = useState<Plan[]>(PLANS);
  // Admin Monetization → subscription_plans is the live catalogue (no store price overlay).
  const plans = catalog;
  const [checkout, setCheckout] = useState<PlanId | null>(null);
  const [showRec, setShowRec] = useState(false);

  // Live, user-scoped behavioural signals — recompute the recommendation as the store changes.
  const posts = useStore((s) => s.posts);
  const conn = useStore((s) => s.conn);
  const convOrder = useStore((s) => s.convOrder);
  const enrolled = useStore((s) => s.enrolled);
  const userBusiness = useStore((s) => s.userBusiness);
  const myId = authUser?.id;

  const rec = useMemo(
    () =>
      recommendPlan({
        current,
        // Catalogue size isn't tracked per-user here — messaging/quotes/scale drive the call instead.
        catalogue: 0,
        posts: myId ? posts.filter((p) => p.authorId === myId).length : 0,
        connections: Object.values(conn).filter((c) => c === "connected").length,
        conversations: convOrder.length,
        // Quotations aren't tracked per-user in this store — omit as a personal signal.
        rfqs: 0,
        businesses: userBusiness?.name?.trim() ? 1 : 0,
        enrolled: Object.values(enrolled).filter(Boolean).length,
        exporter: !!userBusiness?.exporter,
      }),
    [current, posts, conn, convOrder, enrolled, userBusiness, myId],
  );

  useEffect(() => {
    void listPlans(false).then(({ data }) => {
      if (!data.length) return;
      const ui = data.map(dbPlanToUi);
      setCatalog(ui);
      // Keep checkout/billing price helpers in sync with admin edits.
      for (const p of ui) {
        if (["free", "pro", "max"].includes(p.id)) {
          updatePlanPrice(p.id as PlanId, p.monthly, p.yearly, { quiet: true });
        }
      }
    });
  }, []);

  async function choose(id: PlanId) {
    if (id === current) return;
    const plan = plans.find((p) => p.id === id)!;
    // Custom / contact-sales plans (no self-serve price).
    if (plan && plan.monthly === null) {
      toast("Thanks! Our team will reach out within 1 business day.", "success");
      return;
    }
    // Paid upgrade → checkout (coupons + gateway). Free / ₹0 / downgrade → direct.
    const needsPay = planRank(id) > planRank(current) && plan.monthly != null && plan.monthly > 0;
    if (needsPay) {
      if (!authUser?.id) {
        toast("Sign in to subscribe", "info");
        return;
      }
      setCheckout(id);
      return;
    }
    if (authUser?.id) {
      // The cycle on screen, not a stale stored one — otherwise someone looking at
      // yearly prices could be charged for a monthly term.
      const { error } = await persistPlanChange({ planKey: id, cycle: activeCycle });
      if (error) {
        toast(error, "danger");
        return;
      }
    }
    setPlan(id, activeCycle);
  }

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="text-center">
        <Chip className="bg-ai/10 font-semibold text-ai"><Sparkles className="size-3" /> You never pay to use Unikbiz — pay to grow faster</Chip>
        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Plans that grow your business</h1>
        <p className="mx-auto mt-1.5 max-w-lg text-sm text-ink-3">Transparent pricing, no hidden charges, GST invoices. Upgrade, downgrade or cancel anytime.</p>

        {/* Billing toggle — only the cycles that are actually on sale.

            Each cycle can be withdrawn per plan in admin (monthly_enabled /
            yearly_enabled), so a cycle is offered here when ANY visible plan still
            sells it. Rendering a switch for a cycle nothing sells would let someone
            pick it and then find every card priced blank. When only one cycle
            survives, the switch is a label instead of a control — a toggle with a
            single option is just a confusing button. */}
        {cycleOptions.length > 1 ? (
          <div className="mt-4 inline-flex items-center gap-1 rounded-full border border-line bg-card p-1">
            {cycleOptions.map((c) => (
              <button
                key={c}
                onClick={() => setBillingCycle(c)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-[13px] font-semibold capitalize transition",
                  activeCycle === c ? "bg-ink text-bg" : "text-ink-2 hover:text-ink",
                )}
              >
                {c}
                {c === "yearly" && <span className={cn("ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold", activeCycle === "yearly" ? "bg-bg/25 text-bg" : "bg-success/10 text-success")}>Save 20%</span>}
              </button>
            ))}
          </div>
        ) : cycleOptions.length === 1 ? (
          <p className="mt-4 text-[13px] font-semibold text-ink-2">
            Billed {cycleOptions[0] === "yearly" ? "annually" : "monthly"}
          </p>
        ) : null}
      </div>

      {/* Plan cards */}
      <div className="grid gap-4 sm:grid-cols-3 mx-auto max-w-4xl">
        {plans.map((plan) => {
          const price = priceFor(plan, activeCycle);
          const offered = cycleAvailable(plan, activeCycle);
          const isCurrent = plan.id === current;
          const label = isCurrent ? "Current plan" : plan.monthly === null ? "Contact sales" : planRank(plan.id) > planRank(current) ? "Upgrade" : "Downgrade";
          return (
            <div
              key={plan.id}
              className={cn(
                "card relative flex flex-col p-5",
                plan.popular && "ring-2 ring-brand",
                isCurrent && "ring-2 ring-success",
              )}
            >
              {plan.popular && !isCurrent && (
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-brand px-2.5 py-0.5 text-[10px] font-bold text-white">MOST POPULAR</span>
              )}
              {isCurrent && (
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-success px-2.5 py-0.5 text-[10px] font-bold text-white">YOUR PLAN</span>
              )}
              <p className="text-sm font-extrabold">{plan.name}</p>
              <p className="mt-0.5 min-h-8 text-[11px] leading-snug text-ink-3">{plan.tagline}</p>

              <div className="mt-2 min-h-14">
                {/* A withdrawn cycle showed its price anyway, because the card only
                    asked priceFor() for a number and never asked whether this plan is
                    sold on this cycle at all. Turning monthly off in admin therefore
                    changed nothing here. */}
                {!offered ? (
                  <>
                    <p className="text-2xl font-extrabold tracking-tight text-ink-3">—</p>
                    <p className="text-[11px] text-ink-3">
                      {activeCycle === "monthly" ? "Annual billing only" : "Monthly billing only"}
                    </p>
                  </>
                ) : price.amount === null ? (
                  <p className="text-2xl font-extrabold tracking-tight">Custom</p>
                ) : (
                  <>
                    <p className="text-2xl font-extrabold tracking-tight">
                      ₹{price.amount.toLocaleString("en-IN")}
                      <span className="text-xs font-medium text-ink-3">{price.per}</span>
                    </p>
                    <p className="text-[11px] text-ink-3">{price.sub}</p>
                  </>
                )}
              </div>

              <button
                onClick={() => void choose(plan.id)}
                disabled={isCurrent || !offered}
                className={btn(isCurrent ? "soft" : plan.popular ? "primary" : "outline", "sm", "w-full disabled:opacity-70")}
              >
                {!offered ? (activeCycle === "monthly" ? "Switch to yearly" : "Switch to monthly") : label}
              </button>

              <div className="mt-4 space-y-2 border-t border-line pt-4">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-2"><Sparkles className="size-3.5 text-ai" /> {plan.aiCredits} AI credits</p>
                <p className="text-[11px] font-semibold text-ink-2">{plan.storage} storage</p>
              </div>

              <ul className="mt-3 space-y-1.5">
                {plan.highlights.map((h) => (
                  <li key={h} className="flex gap-2 text-[12px] leading-snug text-ink-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-success" /> {h}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Feature matrix */}
      <div>
        <h2 className="mb-3 text-sm font-bold">Compare every feature</h2>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line">
                <th className="px-4 py-3 text-[11px] font-bold tracking-wide text-ink-3 uppercase">Feature</th>
                {PLANS.map((p) => (
                  <th key={p.id} className={cn("px-4 py-3 text-center text-[12px] font-bold", p.id === current ? "text-success" : "text-ink")}>
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MATRIX.map((row) => (
                <tr key={row.label}>
                  <td className="px-4 py-2.5 font-medium text-ink-2">{row.label}</td>
                  {PLANS.map((p) => {
                    const v = row.values[p.id];
                    return (
                      <td key={p.id} className={cn("px-4 py-2.5 text-center", p.id === current && "bg-success/5")}>
                        {v === true ? (
                          <Check className="mx-auto size-4 text-success" />
                        ) : v === false ? (
                          <Minus className="mx-auto size-4 text-ink-3/50" />
                        ) : (
                          <span className="text-[12px] font-semibold">{v}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add-ons */}
      <div>
        <h2 className="mb-1 text-sm font-bold">Boost your growth</h2>
        <p className="mb-3 text-xs text-ink-3">One-off add-ons — no subscription required.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ADDONS.map((a) => {
            const Icon = a.icon;
            return (
              <div key={a.name} className="card p-4">
                <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand"><Icon className="size-4.5" /></span>
                <p className="mt-2.5 text-[13px] font-bold">{a.name}</p>
                <p className="text-[11px] text-ink-3">{a.desc}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm font-extrabold">{a.price}</span>
                  <button onClick={() => toast(`${a.name} added`, "success")} className={btn("soft", "sm")}>Add</button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Trust */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { t: "No hidden charges", s: "What you see is what you pay" },
          { t: "Cancel anytime", s: "No lock-in, no penalties" },
          { t: "GST invoices", s: "Auto-generated, compliant" },
          { t: "PCI-DSS secure", s: "UPI, cards, net banking" },
        ].map((x) => (
          <div key={x.t} className="card flex items-start gap-2.5 p-4">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
            <div>
              <p className="text-[13px] font-bold">{x.t}</p>
              <p className="text-[11px] text-ink-3">{x.s}</p>
            </div>
          </div>
        ))}
      </div>

      {/* FAQ */}
      <div>
        <h2 className="mb-3 text-sm font-bold">Questions</h2>
        <div className="space-y-2">
          {[
            { q: "Is Unikbiz free to use?", a: "Yes — you never pay to use the platform. Paid plans unlock AI, automation, CRM and marketplace growth features." },
            { q: "Can I change plans later?", a: "Anytime. Upgrading applies instantly and you only pay the difference for the days left in your current term — your renewal date stays the same. Downgrades take effect at the end of your billing cycle. Unused AI credits roll over on paid plans." },
            { q: "Do you support UPI and GST invoices?", a: "Yes. Pay via UPI, cards, net banking or wallets. Every payment generates a GST-compliant invoice in Billing." },
            { q: "What happens to my data if I downgrade?", a: "Nothing is deleted. Features above your plan are paused until you upgrade again." },
          ].map((f) => (
            <details key={f.q} className="card p-4">
              <summary className="cursor-pointer list-none text-[13px] font-bold marker:hidden">{f.q}</summary>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{f.a}</p>
            </details>
          ))}
        </div>
      </div>

      <div className="card flex flex-col items-center gap-2 bg-gradient-to-br from-brand/10 via-transparent to-ai/10 p-6 text-center">
        <Star className="size-5 text-gold" />
        <p className="text-sm font-bold">Not sure which plan fits?</p>
        <p className="max-w-sm text-xs text-ink-3">Unik AI reads your real activity — messaging, connections, posts and business setup — to suggest the right plan.</p>
        <button onClick={() => setShowRec(true)} className={btn("ai", "sm", "mt-1")}>
          <Sparkles className="size-3.5" /> Recommend a plan
        </button>

        {showRec && (() => {
          const plan = plans.find((p) => p.id === rec.planId) ?? plans[0];
          const price = priceFor(plan, activeCycle);
          const isUpgrade = planRank(plan.id) > planRank(current);
          return (
            <div className="mt-3 w-full max-w-md rounded-2xl border border-ai/30 bg-card p-4 text-left shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ai">
                  <Sparkles className="size-3.5" /> Unik AI · {rec.confidence} confidence
                </span>
                {rec.isCurrent && (
                  <span className="rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">You're on it</span>
                )}
              </div>

              <p className="mt-1.5 text-sm font-extrabold">
                {rec.isCurrent ? `${plan.name} is the right fit` : `We recommend ${plan.name}`}
                {price.amount !== null && price.amount > 0 && (
                  <span className="ml-1.5 text-xs font-medium text-ink-3">₹{price.amount.toLocaleString("en-IN")}{price.per}</span>
                )}
              </p>

              <ul className="mt-2 space-y-1.5">
                {rec.reasons.map((r) => (
                  <li key={r} className="flex gap-2 text-[12px] leading-snug text-ink-2">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-ai" /> {r}
                  </li>
                ))}
              </ul>

              {!rec.isCurrent && (
                <button onClick={() => void choose(rec.planId)} className={btn(isUpgrade ? "primary" : "outline", "sm", "mt-3 w-full")}>
                  {isUpgrade ? "Buy now" : "Switch to this plan"} <ArrowRight className="size-3.5" />
                </button>
              )}
            </div>
          );
        })()}
      </div>

      <CheckoutModal open={checkout !== null} onClose={() => setCheckout(null)} planId={checkout} cycle={activeCycle} />
    </div>
  );
}
