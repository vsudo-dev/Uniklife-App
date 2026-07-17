/* payments-webhook — Razorpay events receiver.
   Verifies X-Razorpay-Signature (HMAC-SHA256 of the raw body with
   RAZORPAY_WEBHOOK_SECRET), then records the event in domain_events +
   audit_logs. Order/subscription state transitions hang off these events
   when the billing slice lands. Deploy with verify_jwt = false. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { json } from "../_shared/cors.ts";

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

  return json({ received: true });
});
