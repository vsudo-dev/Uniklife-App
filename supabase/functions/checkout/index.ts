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

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  let body: { planKey?: string; cycle?: string; couponCode?: string | null };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const planKey = String(body.planKey ?? "").trim();
  const cycle: Cycle = body.cycle === "yearly" ? "yearly" : "monthly";
  const couponCode = body.couponCode ? String(body.couponCode).trim().toUpperCase() : null;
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
  let amount = Math.max(0, Math.round(Number(base)));
  let discount = 0;
  let couponId: string | null = null;
  let resolvedCoupon: string | null = null;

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
      current_period_end: periodEnd(cycle),
      coupon_code: resolvedCoupon,
      updated_at: new Date().toISOString(),
    });

    if (couponId && pay) {
      await sb.from("coupon_redemptions").insert({
        coupon_id: couponId,
        user_id: user.id,
        email,
        plan_key: planKey,
        payment_id: (pay as { id: string }).id,
      });
      const { data: cu } = await sb
        .from("billing_coupons")
        .select("uses")
        .eq("id", couponId)
        .maybeSingle();
      await sb
        .from("billing_coupons")
        .update({ uses: Number((cu as { uses?: number } | null)?.uses ?? 0) + 1 })
        .eq("id", couponId);
    }

    return json({ activated: true, planKey, paymentId: (pay as { id: string } | null)?.id ?? null });
  }

  // ============================== PAID PLAN =================================
  // A non-zero amount requires a real, signature-verified gateway payment.
  // We record a PENDING payment and hand back its id; the subscription is
  // granted only by payments-webhook once the gateway confirms the charge.
  // No paid subscription is ever activated in this function.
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
      meta: {
        processor: "pending",
        coupon_id: couponId,
        recorded_at: new Date().toISOString(),
      },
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
            meta: { processor: "razorpay", coupon_id: couponId, razorpay_order_id: order.id },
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
  });
});
