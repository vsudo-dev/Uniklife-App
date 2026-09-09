"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  CreditCard,
  Landmark,
  Smartphone,
  Tag,
  Wallet,
  X,
} from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { AcceptedMethods } from "@/components/billing/payment-marks";
import {
  completeCheckout,
  dbPlanToUi,
  loadUserSubscription,
  listPublicGateways,
  listPlans,
  validateCoupon,
  verifyRazorpayPayment,
} from "@/lib/monetization";
import { methodConfig, openRazorpay, type RazorpayMethod } from "@/lib/razorpay";
import { setPlan, toast, useStore } from "@/lib/store";
import {
  applyCoupon,
  chargeFor,
  couponLabel,
  getPlan,
  upgradeProration,
  priceFor,
  withPrices,
  type BillingCycle,
  type Coupon,
  type Plan,
  type PlanId,
} from "@/lib/plans";
import { cn } from "@/lib/utils";

/**
 * Payment methods, each with its own colour.
 *
 * They were four identical grey glyphs, which reads as a disabled row rather than
 * a choice. Colour distinguishes them faster than the label does, and matches how
 * every Indian checkout presents these.
 */
const METHODS = [
  { key: "upi", label: "UPI", icon: Smartphone, tint: "text-[#097A3D]", ring: "border-[#097A3D]/40 bg-[#097A3D]/5" },
  { key: "card", label: "Card", icon: CreditCard, tint: "text-[#1A1F71]", ring: "border-[#1A1F71]/40 bg-[#1A1F71]/5" },
  { key: "netbanking", label: "Net Banking", icon: Landmark, tint: "text-[#AE282E]", ring: "border-[#AE282E]/40 bg-[#AE282E]/5" },
  { key: "wallet", label: "Wallets", icon: Wallet, tint: "text-[#F47216]", ring: "border-[#F47216]/40 bg-[#F47216]/5" },
] as const;

/** "16 Aug 2026" — short enough to sit inline in a sentence. */
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "your renewal date";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "your renewal date";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function yearFromNow(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

export function CheckoutModal({
  open,
  onClose,
  planId,
  cycle,
}: {
  open: boolean;
  onClose: () => void;
  planId: PlanId | null;
  cycle: BillingCycle;
}) {
  const [method, setMethod] = useState(0);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState("");
  const [coupon, setCoupon] = useState<(Coupon & { id?: string }) | null>(null);
  const [paying, setPaying] = useState(false);
  const [gatewayVendor, setGatewayVendor] = useState<string | null>(null);
  const [livePlan, setLivePlan] = useState<Plan | null>(null);
  /** The subscription being upgraded FROM, for proration. */
  const [current, setCurrent] = useState<{
    planKey: string;
    cycle: string;
    status: string;
    periodEnd: string | null;
    source: string;
  } | null>(null);
  /** Prices of every plan, so the current plan's paid amount is known. */
  const [allPlans, setAllPlans] = useState<Plan[]>([]);
  const planPrices = useStore((s) => s.planPrices);
  const authUser = useStore((s) => s.authUser);
  const userProfile = useStore((s) => s.userProfile);

  useEffect(() => {
    if (!open) return;
    void listPublicGateways().then(({ data }) => {
      const def = data.find((g) => g.is_default && g.enabled) || data.find((g) => g.enabled);
      // Null rather than "manual" when nothing is configured: the line is hidden
      // instead of promising a human will take the payment.
      setGatewayVendor(def?.vendor ?? null);
    });
    if (planId) {
      void listPlans(false).then(({ data }) => {
        const row = data.find((p) => p.key === planId);
        setLivePlan(row ? dbPlanToUi(row) : null);
        setAllPlans(data.map(dbPlanToUi));
      });
    }
    void loadUserSubscription().then((sub) => {
      setCurrent(
        sub
          ? {
              planKey: sub.planKey,
              cycle: sub.cycle,
              status: sub.status,
              periodEnd: sub.periodEnd ?? null,
              source: sub.source,
            }
          : null,
      );
    });
  }, [open, planId]);

  if (!planId) return null;
  const plan = livePlan ?? withPrices(getPlan(planId), planPrices);
  const price = priceFor(plan, cycle);
  const charge = chargeFor(plan, cycle) ?? 0;
  /**
   * Upgrade credit, when this is an upgrade.
   *
   * Mirrors the server, which is the authority — see upgradeProration. Shown so the
   * dialog quotes what Razorpay will actually ask for, instead of the list price.
   */
  const proration = current
    ? upgradeProration({
        fromKey: current.planKey,
        fromCycle: current.cycle,
        fromPrice:
          chargeFor(
            allPlans.find((p) => p.id === current.planKey) ?? getPlan(current.planKey),
            current.cycle === "yearly" ? "yearly" : "monthly",
          ) ?? 0,
        toKey: plan.id,
        toCycle: cycle,
        toPrice: charge,
        periodEnd: current.periodEnd,
        status: current.status,
        fromSource: current.source,
      })
    : null;

  // The coupon applies to what is actually due, not to the list price.
  const payable = proration ? proration.due : charge;
  const total = coupon ? applyCoupon(payable, coupon) : payable;
  const discount = payable - total;

  function close() {
    onClose();
    window.setTimeout(() => {
      setDone(false);
      setCoupon(null);
      setCode("");
      setPaying(false);
    }, 200);
  }

  async function applyCode() {
    if (!code.trim()) return;
    const res = await validateCoupon({
      code,
      planKey: plan.id,
      // The amount the coupon applies to is what is due after any upgrade credit,
      // matching the server's order (proration first, then the coupon). Validating
      // against the list price would quote a bigger discount than gets applied.
      amount: payable,
      userId: authUser?.id,
      email: authUser?.email,
    });
    if (!res.ok) {
      toast(res.error, "danger");
      return;
    }
    const c: Coupon & { id?: string } = {
      id: res.coupon.id,
      code: res.coupon.code,
      kind: res.coupon.kind,
      value: res.coupon.value,
      appliesTo: (res.coupon.applies_to === "all" ? "all" : res.coupon.applies_to) as PlanId | "all",
      active: res.coupon.active,
      uses: res.coupon.uses,
      maxUses: res.coupon.max_uses,
      expiry: res.coupon.expires_at || "No expiry",
    };
    setCoupon(c);
    toast(`Coupon ${c.code} applied — ${couponLabel(c)}`, "success");
  }

  async function pay() {
    if (!authUser?.id) {
      toast("Sign in to subscribe", "info");
      return;
    }
    if (plan.monthly === null) {
      toast("Contact sales for Enterprise", "info");
      return;
    }
    setPaying(true);
    const res = await completeCheckout({ planKey: plan.id, cycle, couponCode: coupon?.code });
    if (res.error) {
      setPaying(false);
      toast(res.error, "danger");
      return;
    }

    // Paid plan → open Razorpay Standard Checkout. The order was created
    // server-side; the browser only receives the order id + public key.
    if (res.requiresPayment) {
      if (res.razorpayOrderId && res.razorpayKeyId && res.paymentId) {
        const opened = await openRazorpay({
          key: res.razorpayKeyId,
          order_id: res.razorpayOrderId,
          amount: Math.round((res.amount ?? 0) * 100),
          currency: "INR",
          name: "Uniklife",
          description: `${plan.name} plan · ${cycle}`,
          image: "/icons/icon-192.png",
          prefill: {
            name: userProfile?.name || undefined,
            email: authUser.email ?? undefined,
            contact: userProfile?.phone || undefined,
          },
          theme: { color: "#1d4ed8" },
          // Open on the method chosen in our UI (UPI → straight to its QR).
          config: methodConfig(METHODS[method].key as RazorpayMethod),
          handler: async (resp) => {
            // Success → verify the signature server-side before granting.
            const v = await verifyRazorpayPayment({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
              payment_id: res.paymentId!,
            });
            setPaying(false);
            if (!v.success) {
              toast(v.error || "Payment could not be verified", "danger");
              return;
            }
            onPaidSuccess();
          },
          onFailed: (reason) => toast(reason, "danger"),
          modal: {
            // Guard against an accidental click dropping a payment in progress.
            confirm_close: true,
            ondismiss: () => {
              setPaying(false);
              toast("Payment cancelled", "info");
            },
          },
        });
        if (!opened.ok) {
          setPaying(false);
          toast(opened.error || "Could not open checkout", "danger");
        }
        return;
      }
      // Razorpay not configured on the server → record pending, manual follow-up.
      setPaying(false);
      toast("Payment required to activate this plan. Our team will reach out to complete it.", "info");
      return;
    }

    // Free / ₹0 path — server already activated it.
    setPaying(false);
    if (!res.activated) {
      toast("Checkout could not be completed", "danger");
      return;
    }
    onPaidSuccess();
  }

  /** Post-payment success UX: reflect the plan, show the done state, and resume
      personalization if the user skipped it during signup. */
  function onPaidSuccess() {
    setPlan(plan.id, cycle);
    setDone(true);
    void import("@/lib/onboarding").then(async ({ needsPersonalization }) => {
      const need = await needsPersonalization(authUser?.id);
      if (need) {
        window.setTimeout(() => {
          try {
            window.location.assign("/home?welcome_paid=1");
          } catch {
            /* ignore */
          }
        }, 900);
      }
    });
  }

  return (
    <Modal open={open} onClose={close} title={done ? undefined : `Upgrade to ${plan.name}`} sub={done ? undefined : plan.tagline}>
      {done ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="size-8" />
          </span>
          <p className="text-base font-extrabold">You&apos;re on {plan.name} 🎉</p>
          <p className="max-w-xs text-sm text-ink-3">
            Subscription is active. Payment recorded
            {gatewayVendor ? ` via ${gatewayVendor}` : ""}. Manage anytime in Billing.
          </p>
          <button
            type="button"
            onClick={() => {
              close();
              void import("@/lib/onboarding").then(async ({ needsPersonalization }) => {
                const need = await needsPersonalization(authUser?.id);
                if (need) window.location.assign("/home?welcome_paid=1");
              });
            }}
            className={btn("primary", "md", "mt-1")}
          >
            Personalize experience
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-line bg-card-2 p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold">{plan.name}</p>
                <p className="text-[11px] text-ink-3">{price.sub}</p>
              </div>
              <p className="text-lg font-extrabold">
                ₹{price.amount?.toLocaleString("en-IN")}
                <span className="text-xs font-medium text-ink-3">{price.per}</span>
              </p>
            </div>
            <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
              {plan.highlights.slice(0, 4).map((h) => (
                <li key={h} className="flex items-center gap-2 text-[13px] text-ink-2">
                  <Check className="size-3.5 shrink-0 text-success" /> {h}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-2">Payment method</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {METHODS.map((m, i) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => setMethod(i)}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-[12px] font-semibold transition",
                      method === i
                        ? cn(m.ring, m.tint)
                        : "border-line text-ink-2 hover:bg-card-2",
                    )}
                  >
                    <Icon className={cn("size-4", m.tint)} /> {m.label}
                  </button>
                );
              })}
            </div>
            {gatewayVendor && (
              <p className="mt-1.5 text-[11px] text-ink-3">
                Processor: <span className="font-semibold capitalize">{gatewayVendor}</span>
              </p>
            )}
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-2">Have a coupon?</p>
            {coupon ? (
              <div className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/5 px-3 py-2">
                <Tag className="size-4 text-success" />
                <span className="flex-1 text-[13px] font-semibold text-success">
                  {coupon.code} · {couponLabel(coupon)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCoupon(null);
                    setCode("");
                  }}
                  aria-label="Remove coupon"
                  className="text-ink-3 hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === "Enter" && code.trim() && void applyCode()}
                  placeholder="Enter coupon code"
                  className="input flex-1 uppercase"
                />
                <button
                  type="button"
                  onClick={() => void applyCode()}
                  disabled={!code.trim()}
                  className={btn("soft", "md", "disabled:opacity-40")}
                >
                  Apply
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1 rounded-xl bg-card-2 p-3 text-[13px]">
            <div className="flex justify-between text-ink-2">
              <span>
                {plan.name} · {cycle}
              </span>
              <span className={proration ? "text-ink-3 line-through" : undefined}>
                ₹{charge.toLocaleString("en-IN")}
              </span>
            </div>
            {/* The credit for time already paid for on the current plan. */}
            {proration && (
              <div className="flex justify-between gap-3 text-success">
                <span>
                  Credit · {proration.remainingDays} of {proration.totalDays} days left on{" "}
                  {(allPlans.find((p) => p.id === current?.planKey) ?? getPlan(current?.planKey ?? "free")).name}
                  {proration.creditCycle === "monthly" && current?.cycle === "monthly" ? " monthly" : ""}
                </span>
                <span className="shrink-0">−₹{proration.credit.toLocaleString("en-IN")}</span>
              </div>
            )}
            {coupon && (
              <div className="flex justify-between text-success">
                <span>Coupon {coupon.code}</span>
                <span>−₹{discount.toLocaleString("en-IN")}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-line pt-2 text-base font-extrabold">
              <span>Total</span>
              <span>₹{total.toLocaleString("en-IN")}</span>
            </div>
            {/* What happens to the renewal date. The two upgrade shapes do different
                things to it, and finding out afterwards is the kind of surprise that
                turns into a refund request. */}
            {proration && (
              <p className="pt-1 text-[11px] text-ink-3">
                {proration.keepsRenewal
                  ? `Your renewal date stays ${fmtDate(current?.periodEnd)} — full ₹${charge.toLocaleString("en-IN")} from then on.`
                  : `Starts a new year today. Renews ${fmtDate(yearFromNow())} at ₹${charge.toLocaleString("en-IN")}.`}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={paying}
            onClick={() => void pay()}
            className={btn("primary", "md", "w-full")}
          >
            {paying ? "Processing…" : `Pay ₹${total.toLocaleString("en-IN")}`}
          </button>
          {/* Reassurance, below the action — the real method is chosen in
              Razorpay's own sheet, so this must not look like a control. */}
          <AcceptedMethods />
          <p className="text-center text-[10px] text-ink-3">
            Secure checkout · GST invoice · Cancel anytime from Billing
          </p>
        </div>
      )}
    </Modal>
  );
}
