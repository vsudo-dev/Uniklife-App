/* enrol-payment-webhook — server-to-server source of truth for online
   enrolment payments (migration 0281, docs/enrol-payments.md).

   POST /functions/v1/enrol-payment-webhook?gw=razorpay|cashfree|instamojo   (verify_jwt = false)

   Razorpay   x-razorpay-signature = hex HMAC-SHA256(rawBody, RAZORPAY_ENROL_WEBHOOK_SECRET)
              events: payment.captured, order.paid, payment_link.paid
   Cashfree   x-webhook-signature = base64 HMAC-SHA256(x-webhook-timestamp + rawBody, CASHFREE_SECRET_KEY)
              events: PAYMENT_SUCCESS_WEBHOOK, PAYMENT_LINK_EVENT (link_status PAID)
   Instamojo  form body, mac = hex HMAC-SHA1(values sorted by key joined '|', INSTAMOJO_SALT)
              status 'Credit'

   Every delivery is logged in payment_events. Confirmation is idempotent on the
   gateway order / link id, and the amount must equal the DB snapshot.
   Always signs over the RAW body — never re-serialise. */

import { serviceClient } from "../_shared/staff.ts";
import { isGateway, verifyCashfree, verifyInstamojo, verifyRazorpay, type Gateway } from "../_shared/enrol-gateways.ts";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Parsed {
  eventId: string;
  eventType: string;
  paid: boolean;
  refs: string[]; // candidate order/link ids, most specific first
  paymentId: string | null;
  amountPaise: number | null;
  payload: unknown;
}

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" ? v as Obj : {});
const s = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

function parseRazorpay(raw: string, eventIdHeader: string | null): Parsed {
  const evt = JSON.parse(raw) as Obj;
  const type = s(evt.event);
  const payload = o(evt.payload);
  const payment = o(o(payload.payment).entity);
  const order = o(o(payload.order).entity);
  const link = o(o(payload.payment_link).entity);
  const refs = [s(link.id), s(order.id), s(payment.order_id)].filter(Boolean);
  let amount: number | null = null;
  if (type === "payment_link.paid") amount = Number(link.amount_paid ?? payment.amount);
  else if (type === "order.paid") amount = Number(order.amount_paid ?? payment.amount);
  else amount = Number(payment.amount);
  return {
    eventId: eventIdHeader || `${type}:${s(payment.id) || s(order.id) || s(link.id)}`,
    eventType: type,
    paid: ["payment.captured", "order.paid", "payment_link.paid"].includes(type) &&
      (type !== "payment.captured" || payment.status === "captured"),
    refs,
    paymentId: s(payment.id) || null,
    amountPaise: Number.isFinite(amount) ? amount : null,
    payload: evt,
  };
}

function parseCashfree(raw: string, idem: string | null): Parsed {
  const evt = JSON.parse(raw) as Obj;
  const type = s(evt.type);
  const data = o(evt.data);
  if (type === "PAYMENT_LINK_EVENT") {
    const order = o(data.order);
    const amount = Math.round(Number(data.link_amount_paid ?? 0) * 100);
    return {
      eventId: idem || `${type}:${s(data.link_id)}:${s(order.transaction_id)}`,
      eventType: type,
      paid: s(data.link_status) === "PAID",
      refs: [s(data.link_id)].filter(Boolean),
      paymentId: s(order.transaction_id) || s(data.cf_link_id) || null,
      amountPaise: amount,
      payload: evt,
    };
  }
  const order = o(data.order);
  const payment = o(data.payment);
  const tags = o(order.order_tags);
  return {
    eventId: idem || `${type}:${s(payment.cf_payment_id) || s(order.order_id)}`,
    eventType: type,
    paid: type === "PAYMENT_SUCCESS_WEBHOOK" && s(payment.payment_status) === "SUCCESS",
    refs: [s(order.order_id), s(tags.link_id)].filter(Boolean),
    paymentId: s(payment.cf_payment_id) || null,
    amountPaise: Math.round(Number(payment.payment_amount ?? order.order_amount ?? 0) * 100),
    payload: evt,
  };
}

function parseInstamojo(fields: Record<string, string>): Parsed {
  const amt = Math.round(Number(fields.amount ?? 0) * 100);
  return {
    eventId: `payment:${fields.payment_id ?? ""}`,
    eventType: `instamojo.${fields.status ?? "unknown"}`,
    paid: (fields.status ?? "").toLowerCase() === "credit",
    refs: [fields.payment_request_id ?? ""].filter(Boolean),
    paymentId: fields.payment_id || null,
    amountPaise: Number.isFinite(amt) ? amt : null,
    payload: Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "mac")),
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  const gw = new URL(req.url).searchParams.get("gw");
  if (!isGateway(gw)) return reply({ error: "Unknown gateway" }, 400);

  const raw = await req.text();
  const sb = serviceClient();

  let verified = false;
  let parsed: Parsed | null = null;
  try {
    if (gw === "razorpay") {
      verified = await verifyRazorpay(raw, req.headers.get("x-razorpay-signature") ?? "");
      if (verified) parsed = parseRazorpay(raw, req.headers.get("x-razorpay-event-id"));
    } else if (gw === "cashfree") {
      verified = await verifyCashfree(raw, req.headers.get("x-webhook-timestamp") ?? "", req.headers.get("x-webhook-signature") ?? "");
      if (verified) parsed = parseCashfree(raw, req.headers.get("x-idempotency-key"));
    } else {
      const fields: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(raw)) fields[k] = v;
      verified = await verifyInstamojo(fields);
      if (verified) parsed = parseInstamojo(fields);
    }
  } catch (e) {
    console.error("enrol webhook parse", e instanceof Error ? e.message : e);
    return reply({ error: "Bad payload" }, 400);
  }

  if (!verified || !parsed) {
    // Not stored: anyone can post here, and the table must not be a free write sink.
    console.warn("enrol webhook: bad signature", gw);
    return reply({ error: "Bad signature" }, 401);
  }

  await sb.from("payment_events").upsert({
    gateway: gw, event_id: parsed.eventId, event_type: parsed.eventType, verified: true,
    gateway_order_id: parsed.refs[0] ?? null, gateway_payment_id: parsed.paymentId,
    amount_paise: parsed.amountPaise, payload: parsed.payload,
  }, { onConflict: "gateway,event_id", ignoreDuplicates: true });

  const setOutcome = (outcome: string, requestId: string | null = null) =>
    sb.from("payment_events").update({ outcome, request_id: requestId })
      .eq("gateway", gw).eq("event_id", parsed!.eventId);

  if (!parsed.paid) {
    await setOutcome("ignored");
    return reply({ ok: true, ignored: parsed.eventType });
  }

  for (const ref of parsed.refs) {
    const { data, error } = await sb.rpc("enrol_gateway_confirm", {
      p_gateway: gw as Gateway, p_ref: ref, p_payment_id: parsed.paymentId, p_amount_paise: parsed.amountPaise,
    });
    if (error) {
      console.error("enrol confirm failed", error.message);
      await setOutcome(`error: ${error.message}`.slice(0, 300));
      return reply({ error: "Confirm failed" }, 500); // gateway retries
    }
    const res = (data ?? {}) as Obj;
    if (res.reason === "no_request") continue;
    const rid = s(res.request_id) || null;
    if (res.ok === true) {
      await setOutcome(res.already ? "duplicate" : "confirmed", rid);
      return reply({ ok: true, request_id: rid });
    }
    // Amount mismatch / not payable: verified money we must not grant on. Logged loudly, 200 so it
    // is not redelivered forever; staff resolve it from payment_events.
    console.error("ENROL PAYMENT NOT CONFIRMED", gw, ref, res);
    await setOutcome(s(res.reason) || "not_confirmed", rid);
    return reply({ ok: true, confirmed: false, reason: res.reason });
  }

  await setOutcome("no_request");
  return reply({ ok: true, matched: false });
});
