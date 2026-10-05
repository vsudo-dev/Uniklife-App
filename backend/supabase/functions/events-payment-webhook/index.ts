/**
 * Razorpay webhook for event tickets.
 *
 * Paste this URL into Razorpay → Settings → Webhooks:
 *
 *   https://tbajavepfxxgncnfunvz.supabase.co/functions/v1/events-payment-webhook
 *
 * Subscribe to `payment.captured` and `payment_link.paid`. Set a webhook secret
 * and store it as `RAZORPAY_EVENTS_WEBHOOK_SECRET`.
 *
 * ── The honest limitation ────────────────────────────────────────────────────
 *
 * A payment link created by hand in the Razorpay dashboard is the SAME link for
 * every buyer. Its webhook says "someone paid ₹500 on link X" and nothing more.
 * There is no field that names our order, because nothing put one there.
 *
 * So this function confirms automatically only when the payment actually
 * carries something identifying:
 *
 *   • `notes.uniklife_order_id`  — set it if you create links per order
 *   • `reference_id`             — same
 *
 * Failing that it falls back to matching amount + last-10-digits of the payer's
 * phone against a live hold. That is a guess, so it is recorded as `matched:
 * "heuristic"` and still confirms — but a payment it cannot place is stored and
 * left for a human, never silently dropped and never guessed at wildly.
 *
 * Anything unmatched appears in the admin attendee list, where an admin uses
 * "Mark as paid". That path is the one that always works with a pasted link.
 *
 * ── Signature ────────────────────────────────────────────────────────────────
 *
 * HMAC-SHA256 over the RAW body. Parsing to JSON and re-serialising changes the
 * bytes and the signature will never match.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WEBHOOK_SECRET = Deno.env.get("RAZORPAY_EVENTS_WEBHOOK_SECRET") ?? "";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-razorpay-signature, x-razorpay-event-id",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** Constant-time compare, so a wrong signature cannot be found byte by byte. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret: string, raw: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Read the raw bytes ONCE. Everything below works from this string.
  const raw = await req.text();

  if (!WEBHOOK_SECRET) {
    // Refuse rather than accept unverified money events.
    console.error("RAZORPAY_EVENTS_WEBHOOK_SECRET is not set");
    return json({ error: "Webhook not configured" }, 500);
  }

  const given = req.headers.get("x-razorpay-signature") ?? "";
  const expected = await hmacHex(WEBHOOK_SECRET, raw);
  if (!given || !safeEqual(given, expected)) {
    return json({ error: "Bad signature" }, 401);
  }

  let evt: Record<string, unknown>;
  try {
    evt = JSON.parse(raw);
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }

  const db = createClient(PROJECT_URL, SERVICE_KEY, {
    auth: { persistSession: false },
  });

  // Razorpay redelivers on any non-2xx, and sometimes anyway. Its own event id
  // is the dedupe key; a replay must not issue a second set of tickets.
  const eventId =
    req.headers.get("x-razorpay-event-id") ??
    `${String(evt.event ?? "unknown")}:${String(evt.created_at ?? Date.now())}`;

  const { data: seen } = await db
    .from("event_payment_events")
    .select("id")
    .eq("id", eventId)
    .maybeSingle();
  if (seen) return json({ ok: true, duplicate: true });

  const kind = String(evt.event ?? "");
  const payload = (evt.payload ?? {}) as Record<string, Record<string, { entity?: Record<string, unknown> }>>;
  const payment = payload.payment?.entity ?? {};
  const link = payload.payment_link?.entity ?? {};

  const amount = Number(payment.amount ?? link.amount ?? 0) || 0;
  const contact = String(payment.contact ?? link.contact ?? "");
  const notes = {
    ...((link.notes as Record<string, unknown>) ?? {}),
    ...((payment.notes as Record<string, unknown>) ?? {}),
  };
  // Online enrolment payments (0281) are confirmed by enrol-payment-webhook.
  // Razorpay sends every account event to every webhook, so without this the
  // amount+phone heuristic below could tick off an unrelated ticket hold.
  if (typeof notes.uniklife_enrol === "string" && notes.uniklife_enrol) {
    return json({ ok: true, ignored: "enrolment payment" });
  }

  const reference =
    (typeof notes.uniklife_order_id === "string" && notes.uniklife_order_id) ||
    (typeof link.reference_id === "string" && link.reference_id) ||
    (typeof payment.order_id === "string" && payment.order_id) ||
    null;

  // Only these two mean money actually arrived.
  const isPaid = kind === "payment.captured" || kind === "payment_link.paid";

  let orderId: string | null = null;
  let matched: "reference" | "heuristic" | "none" = "none";

  if (isPaid) {
    const { data: found } = await db.rpc("event_find_order_for_payment", {
      p_reference: reference,
      p_amount: amount,
      p_contact: contact,
    });
    if (found) {
      orderId = String(found);
      matched = reference ? "reference" : "heuristic";
    }
  }

  // Record the event before acting on it, so an unmatched payment is visible to
  // a human instead of vanishing.
  await db.from("event_payment_events").insert({
    id: eventId,
    order_id: orderId,
    kind,
    amount,
    raw: { matched, reference, contact, event: kind, payload: evt.payload ?? null },
  });

  if (!isPaid) return json({ ok: true, ignored: kind });

  if (!orderId) {
    console.warn("Razorpay payment with no matching order", { eventId, amount, reference });
    // 200 on purpose: this is a real, verified payment we simply cannot place.
    // Returning an error would make Razorpay redeliver it forever.
    return json({ ok: true, matched: "none", note: "Recorded for manual matching" });
  }

  const { data: res, error } = await db.rpc("event_confirm_order", {
    p_order: orderId,
    p_payment: null,
    p_razorpay_order: reference,
  });

  if (error) {
    console.error("confirm failed", error.message);
    return json({ error: "Confirm failed" }, 500);
  }

  const out = (res ?? {}) as Record<string, unknown>;
  if (out.ok !== true && out.reason === "sold_out_after_payment") {
    // Money arrived for a seat that no longer exists. Loud, because it needs a
    // refund and nobody will notice a quiet log line.
    console.error("PAID BUT SOLD OUT — refund required", { orderId, amount });
  }

  return json({ ok: true, matched, order_id: orderId, result: out });
});
