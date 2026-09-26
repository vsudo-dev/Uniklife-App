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
import { grantFromPayment, type PaidPayment } from "../_shared/grant.ts";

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
    .select("user_id, plan_key, cycle, coupon_code, email, meta")
    .maybeSingle();

  if (!pay) {
    // Already processed (webhook won the race) or not the caller's pending order.
    return json({ success: true, alreadyProcessed: true });
  }

  // The conditional update above returned a row, so this call owns the grant.
  // grantFromPayment honours the renewal date checkout stamped on the payment —
  // a prorated same-cycle upgrade keeps its existing date instead of getting a
  // fresh term it did not pay for.
  /* Same credit, same guarantees, on whichever path confirms first. */
  await sb.rpc("affiliate_capture_payment", { p_payment_id: internalId }).catch(() => {});

  const p = pay as PaidPayment;
  const { periodEnd } = await grantFromPayment(sb, p, internalId);

  return json({ success: true, planKey: p.plan_key, cycle: p.cycle, periodEnd });
});
