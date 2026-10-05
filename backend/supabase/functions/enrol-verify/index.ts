/* enrol-verify — the return page's check (migration 0281).
   POST (user JWT) { request_id }
   → { status: 'confirmed'|'awaiting_payment'|'failed'|'cancelled',
       kind: 'membership'|'course'|'event', level?, course_slug?, event_order_id? }
   If the webhook has not landed yet, asks the gateway directly (order AND
   payment link) and confirms. Idempotent with the webhook. */

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, serviceClient } from "../_shared/staff.ts";
import { configured, fetchPaidAny, isGateway } from "../_shared/enrol-gateways.ts";

type Req = {
  id: string; user_id: string; kind: string; level: string | null; course_id: string | null;
  event_order_id: string | null; status: string; gateway: string | null;
  gateway_order_id: string | null; gateway_link_id: string | null;
};
const COLS = "id, user_id, kind, level, course_id, event_order_id, status, gateway, gateway_order_id, gateway_link_id";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Sign in", code: "unauthenticated" }, 401);

  let body: { request_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const id = String(body.request_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Not found", code: "not_found" }, 404);

  const sb = serviceClient();
  const load = async () => {
    const { data } = await sb.from("purchase_requests").select(COLS).eq("id", id).eq("user_id", user.id).maybeSingle();
    return data as Req | null;
  };
  let r = await load();
  if (!r) return json({ error: "Not found", code: "not_found" }, 404);

  if ((r.status === "awaiting_payment" || r.status === "cancelled") && isGateway(r.gateway) && configured()[r.gateway]) {
    try {
      const paid = await fetchPaidAny(r.gateway, r.gateway_order_id, r.gateway_link_id);
      if (paid) {
        const { data: res, error } = await sb.rpc("enrol_gateway_confirm", {
          p_gateway: r.gateway, p_ref: paid.ref, p_payment_id: paid.paymentId, p_amount_paise: paid.amountPaise,
        });
        if (error) console.error("enrol-verify confirm", error.message);
        else if ((res as { ok?: boolean })?.ok !== true) console.warn("enrol-verify not confirmed", res);
        r = (await load()) ?? r;
      }
    } catch (e) {
      console.error("enrol-verify lookup", e instanceof Error ? e.message : e);
    }
  }

  const status = r.status === "paid"
    ? "confirmed"
    : r.status === "awaiting_payment" || r.status === "pending"
    ? "awaiting_payment"
    : r.status === "cancelled"
    ? "cancelled"
    : "failed";

  const out: Record<string, unknown> = {
    status,
    kind: r.kind === "level" ? "membership" : r.kind,
  };
  if (r.level) {
    out.level = r.level;
    out.title = `${r.level.toUpperCase()} membership`;
  }
  if (r.course_id) {
    const { data: c } = await sb.from("courses").select("slug, title").eq("id", r.course_id).maybeSingle();
    if (c) {
      const cc = c as { slug: string; title: string };
      out.course_slug = cc.slug;
      out.course_title = cc.title;
      out.title = cc.title;
    }
  }
  if (r.event_order_id) {
    out.event_order_id = r.event_order_id;
    const { data: eo } = await sb.from("event_orders").select("event_id").eq("id", r.event_order_id).maybeSingle();
    const eventId = (eo as { event_id?: string } | null)?.event_id;
    if (eventId) {
      out.event_id = eventId;
      const { data: ev } = await sb.from("events").select("slug, title").eq("id", eventId).maybeSingle();
      if (ev) {
        const e = ev as { slug: string; title: string };
        out.event_slug = e.slug;
        out.event_title = e.title;
        out.title = e.title;
      }
    }
  }
  return json(out);
});
