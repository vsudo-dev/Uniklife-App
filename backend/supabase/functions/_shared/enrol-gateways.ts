/* Enrolment payment gateways (migration 0281, docs/enrol-payments.md).
   Razorpay Orders, Cashfree PG (x-api-version 2023-08-01) and Instamojo v2.
   Secrets come from Deno.env only — never the DB, never the client. */

export type Gateway = "razorpay" | "cashfree" | "instamojo";
export const GATEWAYS: Gateway[] = ["razorpay", "cashfree", "instamojo"];

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

export const SUPABASE_URL = env("SUPABASE_URL");
export const SITE_ORIGIN = env("ENROL_SITE_ORIGIN") || "https://app.uniklife.com";

export function isGateway(v: unknown): v is Gateway {
  return typeof v === "string" && (GATEWAYS as string[]).includes(v);
}

/** Booleans only — the values never leave this module. */
export function configured(): Record<Gateway, boolean> {
  return {
    razorpay: !!(env("RAZORPAY_KEY_ID") && env("RAZORPAY_KEY_SECRET") && env("RAZORPAY_ENROL_WEBHOOK_SECRET")),
    cashfree: !!(env("CASHFREE_APP_ID") && env("CASHFREE_SECRET_KEY")),
    instamojo: !!(env("INSTAMOJO_CLIENT_ID") && env("INSTAMOJO_CLIENT_SECRET") && env("INSTAMOJO_SALT")),
  };
}

export function webhookUrls(): Record<Gateway, string> {
  const base = `${SUPABASE_URL}/functions/v1/enrol-payment-webhook?gw=`;
  return { razorpay: base + "razorpay", cashfree: base + "cashfree", instamojo: base + "instamojo" };
}

export function cashfreeEnv(): "sandbox" | "production" {
  return env("CASHFREE_ENV").toLowerCase() === "production" ? "production" : "sandbox";
}
const cashfreeBase = () => (cashfreeEnv() === "production" ? "https://api.cashfree.com" : "https://sandbox.cashfree.com");
const instamojoBase = () =>
  ["production", "live", "prod"].includes(env("INSTAMOJO_ENV").toLowerCase())
    ? "https://api.instamojo.com"
    : "https://test.instamojo.com";

export class GatewayError extends Error {}

async function call(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    console.error("gateway call failed", url, res.status, text.slice(0, 500));
    throw new GatewayError(`gateway responded ${res.status}`);
  }
  return body;
}

/* ------------------------------------------------------------ crypto ---- */

const enc = new TextEncoder();

async function hmac(hash: "SHA-256" | "SHA-1", secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
const hex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/** Constant-time compare. */
export function safeEqual(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function verifyRazorpay(raw: string, signature: string): Promise<boolean> {
  const secret = env("RAZORPAY_ENROL_WEBHOOK_SECRET");
  if (!secret || !signature) return false;
  return safeEqual(hex(await hmac("SHA-256", secret, raw)), signature.trim().toLowerCase());
}

export async function verifyCashfree(raw: string, timestamp: string, signature: string): Promise<boolean> {
  const secret = env("CASHFREE_SECRET_KEY");
  if (!secret || !signature || !timestamp) return false;
  return safeEqual(b64(await hmac("SHA-256", secret, timestamp + raw)), signature.trim());
}

/** Instamojo MAC: values of every field except `mac`, sorted by key
    (case-insensitive), joined with '|', HMAC-SHA1 keyed with the salt. */
export async function verifyInstamojo(fields: Record<string, string>): Promise<boolean> {
  const salt = env("INSTAMOJO_SALT");
  const mac = fields.mac ?? "";
  if (!salt || !mac) return false;
  const keys = Object.keys(fields).filter((k) => k !== "mac")
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  const message = keys.map((k) => fields[k]).join("|");
  return safeEqual(hex(await hmac("SHA-1", salt, message)), mac.trim().toLowerCase());
}

/* ------------------------------------------------------------ orders ---- */

export interface OrderInput {
  requestId: string;
  amountPaise: number;
  title: string;
  name: string;
  email: string;
  phone: string;
  userId: string;
  returnUrl: string;
}

export interface OrderResult {
  orderId: string;
  razorpay?: { key_id: string; order_id: string; prefill: { name: string; email: string; contact: string } };
  cashfree?: { payment_session_id: string; env: "sandbox" | "production" };
  instamojo?: { redirect_url: string };
}

const rupees = (paise: number) => (paise / 100).toFixed(2);

export async function createOrder(gw: Gateway, o: OrderInput): Promise<OrderResult> {
  if (gw === "razorpay") {
    const keyId = env("RAZORPAY_KEY_ID");
    const auth = btoa(`${keyId}:${env("RAZORPAY_KEY_SECRET")}`);
    const r = await call("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: o.amountPaise,
        currency: "INR",
        receipt: o.requestId.slice(0, 40),
        notes: { request_id: o.requestId, uniklife_enrol: o.requestId, purpose: o.title.slice(0, 200) },
      }),
    });
    const id = String(r.id ?? "");
    if (!id) throw new GatewayError("no order id");
    return {
      orderId: id,
      razorpay: { key_id: keyId, order_id: id, prefill: { name: o.name, email: o.email, contact: o.phone } },
    };
  }

  if (gw === "cashfree") {
    const orderId = `enr_${o.requestId}`;
    const phone = o.phone.replace(/\D/g, "").slice(-10);
    const r = await call(`${cashfreeBase()}/pg/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": "2023-08-01",
        "x-client-id": env("CASHFREE_APP_ID"),
        "x-client-secret": env("CASHFREE_SECRET_KEY"),
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: Number(rupees(o.amountPaise)),
        order_currency: "INR",
        customer_details: {
          customer_id: o.userId.replace(/[^A-Za-z0-9_-]/g, ""),
          customer_name: o.name || undefined,
          customer_email: o.email || undefined,
          // Cashfree requires a phone. Members without one get a placeholder.
          customer_phone: phone.length === 10 ? phone : "9999999999",
        },
        order_meta: { return_url: o.returnUrl, notify_url: webhookUrls().cashfree },
        order_note: o.title.slice(0, 200),
        order_tags: { request_id: o.requestId },
      }),
    });
    const session = String(r.payment_session_id ?? "");
    if (!session) throw new GatewayError("no payment session");
    return { orderId: String(r.order_id ?? orderId), cashfree: { payment_session_id: session, env: cashfreeEnv() } };
  }

  // Instamojo v2
  const token = await instamojoToken();
  const form = new URLSearchParams({
    purpose: o.title.slice(0, 30) || "Enrolment",
    amount: rupees(o.amountPaise),
    buyer_name: o.name || "Member",
    redirect_url: o.returnUrl,
    webhook: webhookUrls().instamojo,
    allow_repeated_payments: "false",
    send_email: "false",
    send_sms: "false",
  });
  if (o.email) form.set("email", o.email);
  const phone = o.phone.replace(/\D/g, "").slice(-10);
  if (phone.length === 10) form.set("phone", phone);
  const r = await call(`${instamojoBase()}/v2/payment_requests/`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const id = String(r.id ?? "");
  const url = String(r.longurl ?? "");
  if (!id || !url) throw new GatewayError("no payment request");
  return { orderId: id, instamojo: { redirect_url: url } };
}

async function instamojoToken(): Promise<string> {
  const r = await call(`${instamojoBase()}/oauth2/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: env("INSTAMOJO_CLIENT_ID"),
      client_secret: env("INSTAMOJO_CLIENT_SECRET"),
    }).toString(),
  });
  const t = String(r.access_token ?? "");
  if (!t) throw new GatewayError("no instamojo token");
  return t;
}

/* ------------------------------------------------------- payment links ---- */

export interface LinkResult {
  linkId: string;
  url: string;
}

/** A hosted payment link for the same request: Razorpay Payment Links,
    Cashfree Payment Links. (Instamojo's payment request IS the link.) */
export async function createLink(gw: "razorpay" | "cashfree", o: OrderInput): Promise<LinkResult> {
  const phone = o.phone.replace(/\D/g, "").slice(-10);
  if (gw === "razorpay") {
    const auth = btoa(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`);
    const customer: Record<string, string> = {};
    if (o.name) customer.name = o.name;
    if (o.email) customer.email = o.email;
    if (phone.length === 10) customer.contact = `+91${phone}`;
    const r = await call("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: o.amountPaise,
        currency: "INR",
        accept_partial: false,
        reference_id: o.requestId,
        description: o.title.slice(0, 2048),
        customer,
        notify: { sms: false, email: false },
        reminder_enable: false,
        callback_url: o.returnUrl,
        callback_method: "get",
        notes: { request_id: o.requestId, uniklife_enrol: o.requestId },
      }),
    });
    const id = String(r.id ?? "");
    const url = String(r.short_url ?? "");
    if (!id || !url) throw new GatewayError("no payment link");
    return { linkId: id, url };
  }

  const linkId = `lnk_${o.requestId}`;
  const r = await call(`${cashfreeBase()}/pg/links`, {
    method: "POST",
    headers: cashfreeHeaders(true),
    body: JSON.stringify({
      link_id: linkId,
      link_amount: Number(rupees(o.amountPaise)),
      link_currency: "INR",
      link_purpose: o.title.slice(0, 500) || "Enrolment",
      customer_details: {
        customer_phone: phone.length === 10 ? phone : "9999999999",
        customer_email: o.email || undefined,
        customer_name: o.name || undefined,
      },
      link_partial_payments: false,
      link_notify: { send_sms: false, send_email: false },
      link_meta: { return_url: o.returnUrl, notify_url: webhookUrls().cashfree },
      link_notes: { request_id: o.requestId },
    }),
  });
  const url = String(r.link_url ?? "");
  if (!url) throw new GatewayError("no payment link");
  return { linkId: String(r.link_id ?? linkId), url };
}

function cashfreeHeaders(withBody = false): Record<string, string> {
  const h: Record<string, string> = {
    "x-api-version": "2023-08-01",
    "x-client-id": env("CASHFREE_APP_ID"),
    "x-client-secret": env("CASHFREE_SECRET_KEY"),
  };
  if (withBody) h["Content-Type"] = "application/json";
  return h;
}

/** Order (in-page SDK) + payment link, in one go. */
export async function createCheckout(gw: Gateway, o: OrderInput): Promise<OrderResult & { linkId: string; paymentUrl: string }> {
  const order = await createOrder(gw, o);
  if (gw === "instamojo") {
    return { ...order, linkId: order.orderId, paymentUrl: order.instamojo!.redirect_url };
  }
  const link = await createLink(gw, o);
  return { ...order, linkId: link.linkId, paymentUrl: link.url };
}

/* ------------------------------------------------------------ status ---- */

export interface PaidInfo {
  paymentId: string;
  amountPaise: number;
  /** The id the request is stored under (order or link id). */
  ref: string;
}

/** Server-side lookup across the order and the link. */
export async function fetchPaidAny(gw: Gateway, orderId: string | null, linkId: string | null): Promise<PaidInfo | null> {
  if (orderId) {
    const p = await fetchPaid(gw, orderId);
    if (p) return { ...p, ref: orderId };
  }
  if (linkId && linkId !== orderId && gw !== "instamojo") {
    const p = await fetchLinkPaid(gw, linkId);
    if (p) return { ...p, ref: linkId };
  }
  return null;
}

async function fetchLinkPaid(gw: "razorpay" | "cashfree", linkId: string): Promise<Omit<PaidInfo, "ref"> | null> {
  if (gw === "razorpay") {
    const auth = btoa(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`);
    const r = await call(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(linkId)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (String(r.status ?? "") !== "paid") return null;
    const pays = (r.payments as Record<string, unknown>[] | null) ?? [];
    const p = pays.find((x) => x.status === "captured") ?? pays[0];
    return { paymentId: String(p?.payment_id ?? linkId), amountPaise: Number(r.amount_paid ?? 0) };
  }
  const r = await call(`${cashfreeBase()}/pg/links/${encodeURIComponent(linkId)}`, { headers: cashfreeHeaders() });
  if (String(r.link_status ?? "") !== "PAID") return null;
  return { paymentId: String(r.cf_link_id ?? linkId), amountPaise: Math.round(Number(r.link_amount_paid ?? 0) * 100) };
}

/** The captured payment for this order, or null. */
async function fetchPaid(gw: Gateway, orderId: string): Promise<Omit<PaidInfo, "ref"> | null> {
  if (gw === "razorpay") {
    const auth = btoa(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`);
    const r = await call(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const items = (r.items as Record<string, unknown>[] | undefined) ?? [];
    const p = items.find((i) => i.status === "captured");
    return p ? { paymentId: String(p.id), amountPaise: Number(p.amount) } : null;
  }

  if (gw === "cashfree") {
    const res = await fetch(`${cashfreeBase()}/pg/orders/${encodeURIComponent(orderId)}/payments`, {
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": env("CASHFREE_APP_ID"),
        "x-client-secret": env("CASHFREE_SECRET_KEY"),
      },
    });
    if (!res.ok) throw new GatewayError(`gateway responded ${res.status}`);
    const list = (await res.json()) as Record<string, unknown>[];
    const p = (Array.isArray(list) ? list : []).find((i) => i.payment_status === "SUCCESS");
    return p ? { paymentId: String(p.cf_payment_id), amountPaise: Math.round(Number(p.payment_amount) * 100) } : null;
  }

  const token = await instamojoToken();
  const headers = { Authorization: `Bearer ${token}` };
  const r = await call(`${instamojoBase()}/v2/payment_requests/${encodeURIComponent(orderId)}/`, { headers });
  if (String(r.status ?? "") !== "Completed") return null;
  const payments = (r.payments as unknown[] | undefined) ?? [];
  for (const entry of payments) {
    const s = String(entry);
    const id = s.replace(/\/+$/, "").split("/").pop() ?? "";
    if (!id) continue;
    const p = await call(`${instamojoBase()}/v2/payments/${encodeURIComponent(id)}/`, { headers });
    if (p.status === true) return { paymentId: id, amountPaise: Math.round(Number(p.amount) * 100) };
  }
  return null;
}
