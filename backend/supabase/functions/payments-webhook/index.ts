/* payments-webhook — Razorpay events receiver.
   Verifies X-Razorpay-Signature (HMAC-SHA256 of the raw body with
   RAZORPAY_WEBHOOK_SECRET), then records the event in domain_events +
   audit_logs. Order/subscription state transitions hang off these events
   when the billing slice lands. Deploy with verify_jwt = false. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { json } from "../_shared/cors.ts";
import { grantFromPayment, type PaidPayment } from "../_shared/grant.ts";

async function validSignature(raw: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  const hex = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  // Constant-time comparison to avoid leaking the signature via timing.
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
  if (!secret) return json({ error: "RAZORPAY_WEBHOOK_SECRET secret is not set" }, 500);

  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!signature || !(await validSignature(raw, signature, secret))) {
    return json({ error: "Invalid signature" }, 401);
  }

  let event: { event?: string; payload?: Record<string, unknown> };
  try {
    event = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  const topic = `payment.${String(event.event ?? "unknown").replaceAll(".", "_")}`;

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  await sb.from("domain_events").insert({
    topic,
    aggregate_type: "payment",
    payload: event.payload ?? {},
  });
  await sb.from("audit_logs").insert({
    action: `Razorpay webhook: ${event.event ?? "unknown"}`,
    subject_type: "payment",
    meta: { event: event.event },
  });

  // --- Grant on confirmed payment ------------------------------------------
  // The ONLY place a PAID subscription is activated. The `checkout` function
  // records the internal payment id in the order's notes when it creates a
  // gateway order; here we look it up, flip the payment to success, and grant
  // the subscription — all under the service role, after signature check.
  const ev = String(event.event ?? "");
  if (ev === "payment.captured" || ev === "order.paid") {
    const entity =
      ((event.payload?.payment as Record<string, unknown> | undefined)?.entity as
        | Record<string, unknown>
        | undefined) ?? undefined;
    const notes = (entity?.notes as Record<string, unknown> | undefined) ?? undefined;
    const internalId = notes?.internal_payment_id ? String(notes.internal_payment_id) : null;

    if (internalId) {
      const { data: pay } = await sb
        .from("payments")
        .update({
          status: "success",
          external_id: entity?.id ? String(entity.id) : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", internalId)
        .eq("status", "pending") // idempotent: only the first confirmation grants
        .select("user_id, plan_key, cycle, coupon_code, email, meta")
        .maybeSingle();

      // A row came back, so this webhook — not verify-payment — owns the grant.
      // Shared with verify-payment so the two cannot drift apart again; it also
      // honours the renewal date a prorated upgrade paid to keep.
      if (pay && (pay as { user_id?: string }).user_id) {
        await grantFromPayment(sb, pay as PaidPayment, internalId);

      /* The sale is real, so the referring partner can be credited.
       *
       * Deliberately after the grant and deliberately not awaited for its
       * result: a commission that fails to record is a support ticket, while a
       * subscription that fails to activate is a customer who paid for nothing.
       * The function is idempotent on payment_id, so the other confirmation
       * path firing too cannot double-credit. */
      await sb.rpc("affiliate_capture_payment", { p_payment_id: internalId }).catch(() => {});
      }
    }
  }

  return json({ received: true });
});
