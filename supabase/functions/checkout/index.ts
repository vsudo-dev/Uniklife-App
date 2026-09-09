/* checkout — server-authoritative subscription checkout.

   Closes the free-upgrade hole: the browser must NOT be trusted to price a
   plan, mark a payment "success", or grant a subscription. After migration
   0051, `payments` and `user_subscriptions` are writable only by staff /
   service role, so ALL grants flow through here (service role).

   POST { planKey, cycle, couponCode? }  (auth required)
   - Server reads the true price from subscription_plans (never the client).
   - Server re-validates the coupon.
   - finalAmount === 0  → activate immediately (legitimately free / full comp).
   - finalAmount  >  0  → record a PENDING payment and return requiresPayment;
     the subscription is granted only by payments-webhook after a real,
     signature-verified gateway payment. No paid plan is ever activated here.

   Deploy with verify_jwt = false (this file authorizes itself). */

import { callerUser, serviceClient } from "../_shared/staff.ts";
import { json, preflight } from "../_shared/cors.ts";

type Cycle = "monthly" | "yearly";

function periodEnd(cycle: Cycle): string {
  const d = new Date();
  if (cycle === "yearly") d.setFullYear(d.getFullYear() + 1);
  else d.setMonth(d.getMonth() + 1);
  return d.toISOString();
}

/** free < pro < max. Anything unknown ranks below everything, so it cannot
    accidentally count as an upgrade from. */
const TIER_RANK: Record<string, number> = { free: 0, pro: 1, max: 2 };
const rankOf = (key: string) => TIER_RANK[key] ?? -1;

const DAY_MS = 86_400_000;

/**
 * What a mid-term plan change should cost.
 *
 * There are two shapes of change and they need different arithmetic, which is the
 * thing an earlier version of this got wrong by handling only the first:
 *
 * SAME CYCLE, HIGHER TIER — Pro yearly to Max yearly.
 *   Keep the renewal date and charge the price DIFFERENCE for the days that remain.
 *   Pro with 100 of 365 days left pays (7999 - 4999) x 100/365, renews on the same
 *   date, and pays full Max from then on. Hotstar's behaviour and Stripe's default.
 *
 * MONTHLY TO YEARLY — Pro monthly to Max yearly, or Pro monthly to Pro yearly.
 *   "Charge the difference for the days remaining" is meaningless here: the customer
 *   is buying a whole new year, not topping up the tier on an existing term. So
 *   credit the unused value of the monthly term against the yearly price and start a
 *   fresh year. Pro monthly with 20 of 31 days left moving to Max yearly is credited
 *   499 x 20/31 and pays the rest of 7999.
 *
 *   This case is the common one in practice and was previously being declined:
 *   monthly is hidden from the storefront now, so every legacy monthly subscriber
 *   who upgrades is a cross-cycle change, and they were all being quoted full price.
 *
 * `keepPeriodEnd` distinguishes them for the caller — it is as important as the
 * amount. A same-cycle upgrade must NOT extend the term, or someone buys a full
 * extra year for the price of the difference. A cross-cycle change must, because a
 * new year was paid for.
 *
 * Returns null when nothing should be prorated, and the caller charges full price:
 *
 *  - no active paid subscription (nothing to credit)
 *  - a renewal or a tier downgrade
 *  - yearly to monthly: that shortens the term and throws value away rather than
 *    buying something. It belongs at renewal, not in a checkout.
 *  - the period has already ended (nothing left to credit)
 */
function prorateUpgrade(args: {
  fromKey: string;
  fromCycle: string;
  toKey: string;
  toCycle: Cycle;
  periodEndIso: string | null;
  fullPrice: number;
  currentPrice: number;
}): {
  amount: number;
  creditInr: number;
  remainingDays: number;
  totalDays: number;
  keepPeriodEnd: boolean;
} | null {
  const { fromKey, fromCycle, toKey, toCycle, periodEndIso, fullPrice, currentPrice } = args;
  if (!periodEndIso) return null;
  if (currentPrice <= 0) return null;

  const sameCycle = fromCycle === toCycle;
  const monthlyToYearly = fromCycle === "monthly" && toCycle === "yearly";
  if (!sameCycle && !monthlyToYearly) return null;
  // Same cycle needs a strictly higher tier (otherwise it is a renewal or a
  // downgrade). Monthly to yearly at the SAME tier is a legitimate change worth
  // crediting, so it only needs "not a downgrade".
  if (sameCycle ? rankOf(toKey) <= rankOf(fromKey) : rankOf(toKey) < rankOf(fromKey)) {
    return null;
  }

  const end = new Date(periodEndIso).getTime();
  if (!Number.isFinite(end)) return null;
  const now = Date.now();
  if (end <= now) return null;

  // The length of the term being credited is derived from the cycle the customer is
  // currently ON — not the one they are buying. There is no current_period_start
  // column, and walking back one cycle from the end is exact for both, leap years
  // included. Getting this wrong is how a monthly subscriber ends up credited as
  // though they had a year.
  const startD = new Date(end);
  if (fromCycle === "yearly") startD.setFullYear(startD.getFullYear() - 1);
  else startD.setMonth(startD.getMonth() - 1);
  const totalMs = end - startD.getTime();
  if (totalMs <= 0) return null;

  const remainingMs = Math.min(end - now, totalMs);
  const fraction = remainingMs / totalMs;

  // Rounded to the rupee, never negative. Razorpay also rejects anything under
  // Rs 1, which the caller handles.
  const amount = sameCycle
    ? Math.max(0, Math.round(Math.max(0, fullPrice - currentPrice) * fraction))
    : Math.max(0, fullPrice - Math.round(currentPrice * fraction));

  return {
    amount,
    creditInr: Math.max(0, fullPrice - amount),
    remainingDays: Math.max(0, Math.ceil(remainingMs / DAY_MS)),
    totalDays: Math.max(1, Math.round(totalMs / DAY_MS)),
    // Same-cycle upgrade: the term is unchanged. Monthly to yearly: a new year has
    // been bought, so the clock restarts.
    keepPeriodEnd: sameCycle,
  };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  let body: {
    planKey?: string;
    cycle?: string;
    couponCode?: string | null;
    affiliateCode?: string | null;
    affiliateOffer?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const planKey = String(body.planKey ?? "").trim();
  const cycle: Cycle = body.cycle === "yearly" ? "yearly" : "monthly";
  const couponCode = body.couponCode ? String(body.couponCode).trim().toUpperCase() : null;
  const affiliateCode = body.affiliateCode ? String(body.affiliateCode).trim() : "";
  const affiliateOffer = body.affiliateOffer ? String(body.affiliateOffer).trim() : "";
  if (!planKey) return json({ error: "planKey is required" }, 400);

  const sb = serviceClient();

  // --- Price is derived server-side from subscription_plans (the authority) --
  const { data: plan, error: planErr } = await sb
    .from("subscription_plans")
    .select("key, name, monthly, yearly, active")
    .eq("key", planKey)
    .maybeSingle();
  if (planErr) return json({ error: "Could not load plan" }, 500);
  if (!plan || plan.active === false) return json({ error: "Unknown or inactive plan" }, 400);

  const base = cycle === "yearly" ? plan.yearly : plan.monthly;
  if (base == null) {
    // null price = custom / contact-sales — never auto-grantable.
    return json({ error: "This plan is not available for self-serve checkout" }, 400);
  }
  const fullPrice = Math.max(0, Math.round(Number(base)));
  let amount = fullPrice;
  let discount = 0;
  let couponId: string | null = null;
  let resolvedCoupon: string | null = null;

  /**
   * Upgrade proration.
   *
   * Applied BEFORE the coupon so a percentage coupon discounts what is actually
   * being charged. Doing it the other way round would discount the full price and
   * then subtract the credit, which can go negative and hands out more than the
   * coupon is worth.
   *
   * `keepPeriodEnd` is the other half of this and matters as much as the price: an
   * upgrade must not extend the term, or someone buys a full year of Max for the
   * price of the difference.
   */
  let proration:
    | {
        amount: number;
        creditInr: number;
        remainingDays: number;
        totalDays: number;
        keepPeriodEnd: boolean;
      }
    | null = null;
  /** The renewal date to grant, when the change must not restart the term. */
  let keepPeriodEnd: string | null = null;
  /** What was credited from, recorded on the payment so a refund can be reasoned about. */
  let prorateFrom: string | null = null;

  {
    const { data: current } = await sb
      .from("user_subscriptions")
      .select("plan_key, cycle, status, source, current_period_end")
      .eq("user_id", user.id)
      .maybeSingle();

    // Only a subscription somebody actually PAID for earns credit. A comp and an
    // admin bulk import both produce an 'active' Pro row without any money having
    // changed hands — crediting those would discount a real Max purchase by the
    // price of a plan that was given away.
    const wasPaidFor = current?.source !== "import" && current?.status !== "comp";
    if (current && current.status === "active" && current.plan_key && wasPaidFor) {
      const { data: fromPlan } = await sb
        .from("subscription_plans")
        .select("monthly, yearly")
        .eq("key", current.plan_key)
        .maybeSingle();
      const fromBase =
        current.cycle === "yearly" ? fromPlan?.yearly : fromPlan?.monthly;
      proration = prorateUpgrade({
        fromKey: String(current.plan_key),
        fromCycle: String(current.cycle ?? cycle),
        toKey: planKey,
        toCycle: cycle,
        periodEndIso: current.current_period_end ?? null,
        fullPrice,
        currentPrice: Math.max(0, Math.round(Number(fromBase ?? 0))),
      });
      if (proration) {
        amount = proration.amount;
        keepPeriodEnd = proration.keepPeriodEnd
          ? (current.current_period_end ?? null)
          : null;
        prorateFrom = `${current.plan_key} ${current.cycle ?? "monthly"}`;
      }
    }
  }

  // --- Coupon re-validated server-side (client value is never trusted) ------
  if (couponCode) {
    const { data: c } = await sb
      .from("billing_coupons")
      .select("*")
      .eq("code", couponCode)
      .maybeSingle();
    if (!c || c.active === false) return json({ error: "Invalid or inactive coupon" }, 400);
    if (c.applies_to && c.applies_to !== "all" && c.applies_to !== planKey) {
      return json({ error: "Coupon not valid for this plan" }, 400);
    }
    if (c.expires_at && new Date(c.expires_at).getTime() < Date.now()) {
      return json({ error: "Coupon has expired" }, 400);
    }
    if (c.starts_at && new Date(c.starts_at).getTime() > Date.now()) {
      return json({ error: "Coupon not active yet" }, 400);
    }
    if (c.max_uses != null && Number(c.uses ?? 0) >= Number(c.max_uses)) {
      return json({ error: "Coupon usage limit reached" }, 400);
    }
    const allowed: string[] = Array.isArray(c.allowed_emails) ? c.allowed_emails : [];
    if (allowed.length > 0) {
      const email = (user.email ?? "").toLowerCase();
      if (!email || !allowed.map((e) => String(e).toLowerCase()).includes(email)) {
        return json({ error: "This coupon is restricted to a specific account" }, 400);
      }
    }
    if (Number(c.max_uses_per_user ?? 0) > 0) {
      const { count } = await sb
        .from("coupon_redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", c.id)
        .eq("user_id", user.id);
      if ((count ?? 0) >= Number(c.max_uses_per_user)) {
        return json({ error: "You have already used this coupon" }, 400);
      }
    }
    discount =
      c.kind === "percent"
        ? Math.min(amount, Math.round(amount * (Number(c.value) / 100)))
        : Math.min(amount, Math.round(Number(c.value)));
    amount = Math.max(0, amount - discount);
    couponId = c.id;
    resolvedCoupon = c.code;
  }

  const email = user.email ?? null;

  // ============================ FREE / FULL-COMP =============================
  // Only a genuinely-zero amount is activated instantly. This is the sole
  // self-serve grant path, and it can only ever grant a $0 subscription.
  if (amount === 0) {
    const { data: pay } = await sb
      .from("payments")
      .insert({
        user_id: user.id,
        email,
        plan_key: planKey,
        cycle,
        amount_inr: 0,
        discount_inr: discount,
        status: "success",
        coupon_code: resolvedCoupon,
        method: resolvedCoupon ? "coupon" : "free",
        meta: { processor: "free", recorded_at: new Date().toISOString() },
      })
      .select("id")
      .single();

    await sb.from("user_subscriptions").upsert({
      user_id: user.id,
      plan_key: planKey,
      cycle,
      status: "active",
      source: "checkout",
      // An upgrade keeps the renewal date it already had; only a new term or a
      // renewal starts the clock again.
      current_period_end: keepPeriodEnd ?? periodEnd(cycle),
      coupon_code: resolvedCoupon,
      updated_at: new Date().toISOString(),
    });

    // Atomic insert + increment, so `uses` cannot lose a count to a concurrent
    // redemption and a retry cannot double-count. See migration 0096.
    if (couponId && pay) {
      await sb.rpc("p_coupon_redeem", {
        p_coupon: couponId,
        p_user: user.id,
        p_email: email,
        p_plan: planKey,
        p_payment: (pay as { id: string }).id,
      });
    }

    return json({ activated: true, planKey, paymentId: (pay as { id: string } | null)?.id ?? null });
  }

  // ============================== PAID PLAN =================================
  // A non-zero amount requires a real, signature-verified gateway payment.
  // We record a PENDING payment and hand back its id; the subscription is
  // granted only by payments-webhook once the gateway confirms the charge.
  // No paid subscription is ever activated in this function.

  /**
   * Everything the later grant needs, carried on the payment row.
   *
   * The grant runs minutes later in verify-payment or the webhook and cannot
   * re-derive any of this — by then the subscription row it was computed from has
   * been overwritten. `period_end` in particular: a same-cycle upgrade keeps its
   * renewal date, and if that is lost the customer silently gets a free extra term.
   *
   * Written once and reused for the Razorpay update below, because that update
   * replaces `meta` wholesale rather than merging into it.
   */
  /**
   * Who gets the credit for this sale, decided now rather than at capture.
   *
   * The code arrives from the buyer's browser, so it is checked rather than
   * believed: `affiliate_resolve` confirms the partner is active, that they
   * hold an approved enrolment for this offer, and that they are not the buyer.
   * A code that fails any of those is dropped silently — a purchase must never
   * fail because someone's referral link was stale.
   *
   * Only the resolved ids are stamped. Nothing about the commission is decided
   * here; the rate is read from the offer at capture, so editing an offer
   * between checkout and settlement cannot be used to change what a sale paid.
   */
  let affiliate: { code: string; offer: string | null } | null = null;
  if (affiliateCode) {
    const { data: resolved } = await sb.rpc("affiliate_resolve", {
      p_code: affiliateCode,
      p_offer_slug: affiliateOffer || null,
      p_buyer_id: user.id,
    });
    const r = (resolved ?? {}) as Record<string, unknown>;
    if (r.ok === true) {
      affiliate = {
        code: String(r.code ?? affiliateCode),
        offer: r.offer_slug ? String(r.offer_slug) : null,
      };
    }
  }

  const payMeta: Record<string, unknown> = {
    coupon_id: couponId,
    affiliate,
    recorded_at: new Date().toISOString(),
    period_end: keepPeriodEnd,
    proration: proration
      ? {
          credit_inr: proration.creditInr,
          full_price_inr: fullPrice,
          remaining_days: proration.remainingDays,
          total_days: proration.totalDays,
          from_plan: prorateFrom,
        }
      : null,
  };

  const { data: pay, error: payErr } = await sb
    .from("payments")
    .insert({
      user_id: user.id,
      email,
      plan_key: planKey,
      cycle,
      amount_inr: amount,
      discount_inr: discount,
      status: "pending",
      coupon_code: resolvedCoupon,
      method: "gateway",
      meta: { ...payMeta, processor: "pending" },
    })
    .select("id")
    .single();
  if (payErr) return json({ error: "Could not start checkout" }, 500);

  const paymentId = (pay as { id: string }).id;

  // Create a real Razorpay order (POST /v1/orders) so the client can open
  // Standard Checkout. Amount is in paise (>= 100). The internal payment id is
  // stamped in notes so BOTH verify-payment and the webhook can match it back.
  // KEY_SECRET is read from Deno.env — it never leaves the server.
  const rzpKey = Deno.env.get("RAZORPAY_KEY_ID");
  const rzpSecret = Deno.env.get("RAZORPAY_KEY_SECRET");
  let razorpayOrderId: string | null = null;
  let razorpayKeyId: string | null = null;

  if (rzpKey && rzpSecret) {
    const paise = Math.round(amount * 100);
    if (paise < 100) return json({ error: "Amount below the ₹1 minimum" }, 400);
    try {
      const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Basic " + btoa(`${rzpKey}:${rzpSecret}`),
        },
        body: JSON.stringify({
          amount: paise,
          currency: "INR",
          receipt: paymentId,
          notes: { internal_payment_id: paymentId, user_id: user.id, plan_key: planKey, cycle },
        }),
      });
      if (orderRes.ok) {
        const order = await orderRes.json();
        razorpayOrderId = order.id;
        razorpayKeyId = rzpKey;
        await sb
          .from("payments")
          .update({
            external_id: order.id,
            gateway_vendor: "razorpay",
            meta: { ...payMeta, processor: "razorpay", razorpay_order_id: order.id },
          })
          .eq("id", paymentId);
      } else {
        // Order creation failed → leave the payment pending (manual follow-up),
        // but don't leak the upstream error body to the client.
        console.error("razorpay order create failed", orderRes.status);
      }
    } catch (_e) {
      console.error("razorpay order create threw");
    }
  }

  return json({
    requiresPayment: true,
    paymentId,
    amount,
    currency: "INR",
    planKey,
    cycle,
    razorpayOrderId,
    razorpayKeyId,
    // So the UI can show the full price alongside what is actually due, and say
    // why. Null when this is not an upgrade.
    fullPrice,
    proration: proration
      ? {
          creditInr: proration.creditInr,
          remainingDays: proration.remainingDays,
          totalDays: proration.totalDays,
        }
      : null,
  });
});
