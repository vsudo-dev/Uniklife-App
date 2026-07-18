/* verify-payment — Razorpay Standard Checkout success handler.

   The browser posts { razorpay_order_id, razorpay_payment_id, razorpay_signature,
   payment_id } after the modal succeeds. We recompute
   HMAC-SHA256(order_id + "|" + payment_id, KEY_SECRET) and compare it
   constant-time to the signature. Only on a match do we mark the payment
   successful and grant the subscription — the client's word is never trusted.

   The payments-webhook remains the ultimate source of truth / backstop; this
   endpoint just gives the user immediate confirmation. Both are idempotent
   (they only act on a still-`pending` payment), so a double-grant can't happen.

   Deploy with verify_jwt = false (this file authorizes itself). */

import { callerUser, serviceClient } from "../_shared/staff.ts";
import { json, preflight } from "../_shared/cors.ts";

async function expectedSignature(orderId: string, paymentId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${orderId}|${paymentId}`));
  return Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
  if (!secret) return json({ error: "Razorpay not configured" }, 500);

  let body: {
    razorpay_order_id?: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    payment_id?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const orderId = body.razorpay_order_id;
  const rzpPaymentId = body.razorpay_payment_id;
  const signature = body.razorpay_signature;
  const internalId = body.payment_id;
  if (!orderId || !rzpPaymentId || !signature || !internalId) {
    return json({ error: "Missing payment fields" }, 400);
  }

  // Verify the signature. On mismatch: 400, never mark as paid.
  const expected = await expectedSignature(orderId, rzpPaymentId, secret);
  if (!timingSafeEqual(expected, signature)) {
    return json({ error: "Signature verification failed" }, 400);
  }

  const sb = serviceClient();

  // Match the internal payment; it must belong to the caller and still be pending.
  const { data: pay } = await sb
    .from("payments")
    .update({
      status: "success",
      external_id: rzpPaymentId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", internalId)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .select("user_id, plan_key, cycle, coupon_code, meta")
    .maybeSingle();

  if (!pay) {
    // Already processed (webhook won the race) or not the caller's pending order.
    return json({ success: true, alreadyProcessed: true });
  }

  const p = pay as {
    user_id: string;
    plan_key: string;
    cycle: string;
    coupon_code: string | null;
    meta: Record<string, unknown> | null;
  };

  const end = new Date();
  if (p.cycle === "yearly") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);

  await sb.from("user_subscriptions").upsert({
    user_id: p.user_id,
    plan_key: p.plan_key,
    cycle: p.cycle,
    status: "active",
    source: "checkout",
    current_period_end: end.toISOString(),
    coupon_code: p.coupon_code,
    gateway_vendor: "razorpay",
    updated_at: new Date().toISOString(),
  });

  // Redeem coupon (best-effort) if one was applied at checkout.
  const couponId = p.meta?.coupon_id ? String(p.meta.coupon_id) : null;
  if (couponId) {
    await sb.from("coupon_redemptions").insert({
      coupon_id: couponId,
      user_id: p.user_id,
      plan_key: p.plan_key,
      payment_id: internalId,
    });
    const { data: cu } = await sb.from("billing_coupons").select("uses").eq("id", couponId).maybeSingle();
    await sb
      .from("billing_coupons")
      .update({ uses: Number((cu as { uses?: number } | null)?.uses ?? 0) + 1 })
      .eq("id", couponId);
  }

  return json({ success: true, planKey: p.plan_key, cycle: p.cycle });
});
