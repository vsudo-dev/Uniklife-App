/* enrol-checkout — start an online enrolment (migration 0281, docs/enrol-payments.md).
   POST (user JWT)
     { offer: string, affiliate_code?, return_url? }                                membership / course
     { kind: 'event', event_ticket: string, occurrence?: string, qty?: number, return_url? }
   200 → { request_id, gateway, amount_paise, currency:'INR', title, kind, payment_url,
           razorpay?, cashfree?, instamojo? }
   The price always comes from the DB, never the client. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, serviceClient } from "../_shared/staff.ts";
import { configured, createCheckout, GatewayError, isGateway, SITE_ORIGIN } from "../_shared/enrol-gateways.ts";

const STATUS: Record<string, number> = {
  unauthenticated: 401, not_found: 404, not_next_level: 409, already_owned: 409,
  not_in_group: 403, no_gateway: 503, gateway_error: 502,
};
const MESSAGES: Record<string, string> = {
  unauthenticated: "Sign in to enrol.",
  not_found: "This is not open for enrolment.",
  not_next_level: "Levels are taken in order. Enrol in your next level first.",
  already_owned: "You are already enrolled in this.",
  not_in_group: "This course is part of a special programme you are not in.",
  no_gateway: "Online enrolment is not switched on yet. Please contact the team.",
  gateway_error: "The payment gateway did not respond. Please try again.",
};
const fail = (code: string, extra: Record<string, unknown> = {}) =>
  json({ error: MESSAGES[code] ?? code, code, ...extra }, STATUS[code] ?? 400);

/** Only app deep links or our own site may be handed back as `return`. */
function safeReturn(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim() || v.length > 500) return null;
  try {
    const u = new URL(v.trim());
    if (["uniklife:", "unikbiz:"].includes(u.protocol) || u.protocol.startsWith("exp")) return u.toString();
    if (u.origin === SITE_ORIGIN) return u.toString();
  } catch { /* not a URL */ }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return fail("unauthenticated");

  let body: {
    offer?: string; affiliate_code?: string; return_url?: string;
    kind?: string; event_ticket?: string; occurrence?: string; qty?: number;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON", code: "not_found" }, 400);
  }

  const sb = serviceClient();
  const { data: settings } = await sb.from("payment_settings").select("active_gateway").eq("id", true).maybeSingle();
  const gw = (settings as { active_gateway?: string } | null)?.active_gateway;
  if (!isGateway(gw) || !configured()[gw]) return fail("no_gateway");

  // ---- the awaiting_payment request ---------------------------------------
  let created: Record<string, unknown>;
  const isEvent = body.kind === "event" || (!!body.event_ticket && !body.offer);
  if (isEvent) {
    const ticket = String(body.event_ticket ?? "");
    if (!ticket) return fail("not_found");
    const qty = Math.max(1, Math.min(50, Math.floor(Number(body.qty ?? 1)) || 1));
    let occurrence = typeof body.occurrence === "string" ? body.occurrence : "";
    if (!occurrence) {
      // Default: the next upcoming, not-cancelled occurrence of the ticket's event.
      const { data: tt } = await sb.from("event_ticket_types").select("event_id").eq("id", ticket).maybeSingle();
      if (!tt) return fail("not_found");
      const { data: occ } = await sb.from("event_occurrences").select("id")
        .eq("event_id", (tt as { event_id: string }).event_id).neq("status", "cancelled")
        .gte("starts_at", new Date().toISOString()).order("starts_at").limit(1).maybeSingle();
      if (!occ) return fail("not_found");
      occurrence = (occ as { id: string }).id;
    }
    // event_register runs as the member (auth.uid()), exactly as the events page calls it.
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false },
    });
    const { data: reg, error: regErr } = await asUser.rpc("event_register", {
      p_occurrence: occurrence, p_ticket_type: ticket, p_quantity: qty,
    });
    if (regErr) return json({ error: regErr.message, code: "not_found" }, 400);
    const r = (reg ?? {}) as Record<string, unknown>;
    if (r.ok !== true) {
      return json({ error: String(r.reason ?? "Not available"), code: "not_found", reason: r.reason ?? null }, 409);
    }
    if (r.state === "confirmed") {
      return fail("already_owned", { reason: "free_ticket_confirmed", event_order_id: r.order_id });
    }
    const { data, error } = await sb.rpc("enrol_create_event_request", {
      p_user: user.id, p_event_order: r.order_id, p_gateway: gw,
    });
    if (error) return json({ error: error.message, code: "gateway_error" }, 500);
    created = (data ?? {}) as Record<string, unknown>;
  } else {
    const offer = String(body.offer ?? "").trim();
    if (!offer) return fail("not_found");
    const { data, error } = await sb.rpc("enrol_create_request", {
      p_user: user.id, p_offer_slug: offer, p_affiliate_code: body.affiliate_code ?? null, p_gateway: gw,
    });
    if (error) return json({ error: error.message, code: "gateway_error" }, 500);
    created = (data ?? {}) as Record<string, unknown>;
  }
  if (created.ok !== true) {
    const code = String(created.code ?? "not_found");
    return fail(code === "not_in_level" ? "not_found" : code, {
      reason: created.code ?? null, hint: created.hint ?? null, next_level: created.next_level ?? null,
    });
  }

  const requestId = String(created.request_id);
  const amountPaise = Number(created.amount_paise);
  const title = String(created.title ?? "Enrolment");

  // The client cannot know the request id up front, so it is appended here.
  // return_url may be our own `/enrol/done?return=…` page (used as the base) or
  // an app deep link (wrapped as `return=`).
  const back = safeReturn(body.return_url);
  let returnUrl: string;
  const backUrl = back ? new URL(back) : null;
  if (backUrl && backUrl.origin === SITE_ORIGIN && backUrl.pathname.replace(/\/+$/, "") === "/enrol/done") {
    backUrl.searchParams.set("request", requestId);
    returnUrl = backUrl.toString();
  } else {
    const done = new URL(`${SITE_ORIGIN}/enrol/done`);
    done.searchParams.set("request", requestId);
    if (back && backUrl?.origin !== SITE_ORIGIN) done.searchParams.set("return", back);
    returnUrl = done.toString();
  }

  const { data: prof } = await sb.from("profiles").select("name, email, phone").eq("id", user.id).maybeSingle();
  const p = (prof ?? {}) as { name?: string; email?: string; phone?: string };

  // ---- gateway order + payment link --------------------------------------
  try {
    const out = await createCheckout(gw, {
      requestId, amountPaise, title,
      name: p.name ?? "", email: p.email ?? user.email ?? "", phone: p.phone ?? "",
      userId: user.id, returnUrl,
    });
    const { error } = await sb.from("purchase_requests")
      .update({ gateway_order_id: out.orderId, gateway_link_id: out.linkId })
      .eq("id", requestId);
    if (error) throw new Error(error.message);

    return json({
      request_id: requestId,
      gateway: gw,
      amount_paise: amountPaise,
      currency: "INR",
      title,
      kind: created.kind === "level" ? "membership" : created.kind,
      payment_url: out.paymentUrl,
      ...(out.razorpay ? { razorpay: out.razorpay } : {}),
      ...(out.cashfree ? { cashfree: out.cashfree } : {}),
      ...(out.instamojo ? { instamojo: out.instamojo } : {}),
    });
  } catch (e) {
    console.error("enrol-checkout gateway", e instanceof GatewayError ? e.message : e);
    await sb.from("purchase_requests")
      .update({ status: "cancelled", decided_at: new Date().toISOString(), note: "gateway order failed" })
      .eq("id", requestId).eq("status", "awaiting_payment");
    return fail("gateway_error");
  }
});
