/* integrations-dispatch — the delivery worker for the integrations backbone.

   POST { mode?: "drain" | "deliver" }
   Auth: platform staff (integrations.write) OR header x-integrations-cron ==
         env INTEGRATIONS_CRON_SECRET (for scheduled runs).

   drain (default):
     1. read unprocessed domain_events (processed_at is null)
     2. fan out each to subscribed webhook_endpoints (create pending deliveries,
        deduped by unique (endpoint_id,event_id)) and run subscribed connectors
        inline (n8n/webhook/slack forward, email-marketing contact sync)
     3. mark those events processed_at = now()
     4. then deliver all due webhook_deliveries (signed POST, retry w/ backoff)

   deliver: only step 4 (a lightweight retry cron).
*/

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import { hmacSha256Hex, normalizeTopic, subscribes } from "../_shared/integrations.ts";

const MAX_ATTEMPTS = 6;
const EVENT_BATCH = 500;
const DELIVERY_BATCH = 200;

import { indexAutomations, runAutomationsForEvent, type Automation } from "./automations.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Auth: cron secret or staff.
  let authorized = false;
  const cronSecret = Deno.env.get("INTEGRATIONS_CRON_SECRET");
  const provided = req.headers.get("x-integrations-cron");
  if (cronSecret && provided && provided === cronSecret) {
    authorized = true;
  } else {
    const user = await callerUser(req);
    if (user && ((await hasStaffPermission(user, "integrations.write")) || (await hasStaffPermission(user, "admin.access")))) {
      authorized = true;
    }
  }
  if (!authorized) return json({ error: "Unauthorized" }, 401);

  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  const mode = body.mode === "deliver" ? "deliver" : "drain";
  const sb = serviceClient();

  let fannedOut = 0;
  let connectorsRun = 0;
  let processedEvents = 0;
  let automationsRun = 0;

  if (mode === "drain") {
    const { data: events } = await sb
      .from("domain_events")
      .select("id, topic, aggregate_type, aggregate_id, actor_id, payload, created_at")
      .is("processed_at", null)
      .order("created_at", { ascending: true })
      .limit(EVENT_BATCH);

    const list = (events ?? []) as Array<Record<string, unknown>>;
    if (list.length) {
      // Load active endpoints + connectors once.
      const [{ data: endpoints }, { data: connectors }, { data: autos }] = await Promise.all([
        sb.from("webhook_endpoints").select("id, events, active").eq("active", true),
        sb.from("connectors").select("*").eq("enabled", true),
        // Enabled only — the partial index in 0149 serves exactly this query.
        sb.from("automations").select("id, name, trigger_topic, graph").eq("enabled", true),
      ]);
      const autosByTopic = indexAutomations((autos ?? []) as Automation[]);
      const eps = (endpoints ?? []) as Array<Record<string, unknown>>;
      const conns = (connectors ?? []) as Array<Record<string, unknown>>;

      const deliveries: Array<Record<string, unknown>> = [];
      for (const ev of list) {
        const topic = String(ev.topic);
        const envelope = {
          id: String(ev.id),
          type: topic,
          created_at: String(ev.created_at),
          aggregate: { type: ev.aggregate_type ?? null, id: ev.aggregate_id ?? null },
          data: ev.payload ?? {},
        };
        for (const ep of eps) {
          if (subscribes((ep.events as string[]) ?? [], topic)) {
            deliveries.push({
              endpoint_id: ep.id,
              event_id: ev.id,
              topic,
              payload: envelope,
              status: "pending",
              next_attempt_at: new Date().toISOString(),
            });
          }
        }
        for (const c of conns) {
          if (subscribes((c.events as string[]) ?? [], topic)) {
            connectorsRun++;
            await runConnector(sb, c, topic, envelope).catch(() => {});
          }
        }
        // Automations share this pass and this cursor. Running them anywhere
        // else would race the processed_at mark below.
        automationsRun += await runAutomationsForEvent(
          sb,
          autosByTopic.get(topic) ?? [],
          { id: String(ev.id), actor_id: (ev.actor_id as string | null) ?? null },
          envelope,
          runConnector,
        );
      }

      if (deliveries.length) {
        // Deduped by unique (endpoint_id, event_id).
        const { data: inserted } = await sb
          .from("webhook_deliveries")
          .upsert(deliveries, { onConflict: "endpoint_id,event_id", ignoreDuplicates: true })
          .select("id");
        fannedOut = (inserted ?? []).length;
      }

      // Mark events processed.
      const ids = list.map((e) => e.id);
      await sb.from("domain_events").update({ processed_at: new Date().toISOString() }).in("id", ids);
      processedEvents = ids.length;
    }
  }

  // Deliver due webhook deliveries (pending or failed & due).
  const delivered = await deliverDue(sb);

  return json({
    ok: true,
    mode,
    processedEvents,
    fannedOut,
    connectorsRun,
    automationsRun,
    delivered: delivered.attempted,
    succeeded: delivered.succeeded,
    failed: delivered.failed,
  });
});

/* Deliver due webhook_deliveries with HMAC signing + backoff retries. */
async function deliverDue(sb: ReturnType<typeof serviceClient>) {
  const nowIso = new Date().toISOString();
  const { data: due } = await sb
    .from("webhook_deliveries")
    .select("id, endpoint_id, topic, payload, attempts")
    .in("status", ["pending", "failed"])
    .lte("next_attempt_at", nowIso)
    .order("next_attempt_at", { ascending: true })
    .limit(DELIVERY_BATCH);

  const rows = (due ?? []) as Array<Record<string, unknown>>;
  if (!rows.length) return { attempted: 0, succeeded: 0, failed: 0 };

  // Resolve endpoint url+secret per delivery (cache by endpoint).
  const epIds = [...new Set(rows.map((r) => String(r.endpoint_id)))];
  const { data: epRows } = await sb
    .from("webhook_endpoints")
    .select("id, url, secret, active")
    .in("id", epIds);
  const epMap = new Map((epRows ?? []).map((e) => [String((e as Record<string, unknown>).id), e as Record<string, unknown>]));

  let succeeded = 0;
  let failed = 0;
  for (const d of rows) {
    const ep = epMap.get(String(d.endpoint_id));
    const attempts = Number(d.attempts) + 1;
    if (!ep || ep.active === false) {
      await sb.from("webhook_deliveries").update({ status: "failed", attempts, error: "Endpoint missing or disabled" }).eq("id", d.id);
      failed++;
      continue;
    }
    const url = String(ep.url);
    const secret = String(ep.secret || "");
    const bodyStr = JSON.stringify(d.payload ?? {});
    const ts = Math.floor(Date.now() / 1000).toString();
    const sig = await hmacSha256Hex(secret, `${ts}.${bodyStr}`);
    const t0 = Date.now();
    let ok = false;
    let statusCode = 0;
    let error: string | null = null;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Uniklife-Event": String(d.topic),
          "X-Uniklife-Signature": `t=${ts},v1=${sig}`,
          "X-Uniklife-Delivery": String(d.id),
          "User-Agent": "Uniklife-Webhooks/1.0",
        },
        body: bodyStr,
        signal: AbortSignal.timeout(10000),
      });
      statusCode = res.status;
      ok = res.ok;
      if (!ok) error = `HTTP ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message : "delivery error";
    }
    const ms = Date.now() - t0;

    if (ok) {
      await sb
        .from("webhook_deliveries")
        .update({ status: "success", attempts, response_status: statusCode, response_ms: ms, error: null, delivered_at: new Date().toISOString() })
        .eq("id", d.id);
      await sb.from("webhook_endpoints").update({ last_delivery_at: new Date().toISOString(), failure_count: 0 }).eq("id", d.endpoint_id);
      succeeded++;
    } else {
      const giveUp = attempts >= MAX_ATTEMPTS;
      // Exponential-ish backoff: attempts^2 minutes.
      const backoffMs = attempts * attempts * 60_000;
      await sb
        .from("webhook_deliveries")
        .update({
          status: "failed",
          attempts,
          response_status: statusCode || null,
          response_ms: ms,
          error,
          next_attempt_at: giveUp ? new Date().toISOString() : new Date(Date.now() + backoffMs).toISOString(),
        })
        .eq("id", d.id);
      failed++;
    }
  }
  return { attempted: rows.length, succeeded, failed };
}

/* Run a connector for one event. */
async function runConnector(
  sb: ReturnType<typeof serviceClient>,
  conn: Record<string, unknown>,
  topic: string,
  envelope: Record<string, unknown>,
): Promise<void> {
  const kind = String(conn.kind || "");
  let ok = false;
  let detail = "";
  try {
    if (kind === "email_marketing") {
      const r = await syncContact(sb, conn, topic, envelope);
      ok = r.ok;
      detail = r.detail;
    } else {
      // n8n / zapier / make / slack / generic webhook — forward the event.
      const url = String(conn.webhook_url || "");
      if (!url) {
        ok = false;
        detail = "No webhook_url";
      } else {
        const bodyStr = JSON.stringify(envelope);
        const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "Uniklife-Connectors/1.0", "X-Uniklife-Event": topic };
        const secret = String(conn.secret || "");
        if (secret) {
          const ts = Math.floor(Date.now() / 1000).toString();
          headers["X-Uniklife-Signature"] = `t=${ts},v1=${await hmacSha256Hex(secret, `${ts}.${bodyStr}`)}`;
        }
        const res = await fetch(url, { method: "POST", headers, body: bodyStr, signal: AbortSignal.timeout(10000) });
        ok = res.ok;
        detail = ok ? `Forwarded (${res.status})` : `HTTP ${res.status}`;
      }
    }
  } catch (e) {
    ok = false;
    detail = e instanceof Error ? e.message : "connector error";
  }
  await sb
    .from("connectors")
    .update({ last_run_at: new Date().toISOString(), last_ok: ok, last_error: ok ? null : detail })
    .eq("id", conn.id);
}

/* email-marketing: upsert the affected user as a contact in the provider list. */
async function syncContact(
  sb: ReturnType<typeof serviceClient>,
  conn: Record<string, unknown>,
  topic: string,
  envelope: Record<string, unknown>,
): Promise<{ ok: boolean; detail: string }> {
  const data = (envelope.data ?? {}) as Record<string, unknown>;
  // Resolve email + name from the event payload; fall back to a profile lookup.
  let email = String(data.email || "");
  let name = String(data.name || "");
  if (!email) {
    const uid = String(data.user_id || data.id || envelope["aggregate"] && (envelope["aggregate"] as Record<string, unknown>).id || "");
    if (uid) {
      const { data: prof } = await sb.from("profiles").select("email, name").eq("id", uid).maybeSingle();
      email = String((prof as Record<string, unknown> | null)?.email || "");
      name = name || String((prof as Record<string, unknown> | null)?.name || "");
    }
  }
  if (!email) return { ok: false, detail: "No email on event" };

  const vendor = String(conn.vendor || "").toLowerCase();
  const apiKey = String(conn.api_key || "");
  const config = (conn.config ?? {}) as Record<string, unknown>;

  if (vendor === "brevo") {
    if (!apiKey) return { ok: false, detail: "Brevo API key missing" };
    const listId = Number(config.list_id || 0);
    const res = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        email,
        attributes: { FIRSTNAME: name.split(" ")[0] || name, LASTNAME: name.split(" ").slice(1).join(" ") },
        listIds: listId ? [listId] : undefined,
        updateEnabled: true,
      }),
    });
    // 201 created, 204 updated both fine.
    return { ok: res.ok || res.status === 204, detail: res.ok || res.status === 204 ? `Brevo synced ${email}` : `Brevo ${res.status}` };
  }

  if (vendor === "mailchimp") {
    const dc = String(config.data_center || apiKey.split("-")[1] || "");
    const listId = String(config.list_id || "");
    if (!apiKey || !dc || !listId) return { ok: false, detail: "Mailchimp api key + data_center + list_id required" };
    const subHash = await md5Lower(email);
    const res = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${listId}/members/${subHash}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email_address: email,
        status_if_new: "subscribed",
        merge_fields: { FNAME: name.split(" ")[0] || name, LNAME: name.split(" ").slice(1).join(" ") },
      }),
    });
    return { ok: res.ok, detail: res.ok ? `Mailchimp synced ${email}` : `Mailchimp ${res.status}` };
  }

  return { ok: false, detail: `Email vendor ${vendor || "?"} not supported` };
}

/* Mailchimp keys members by md5(lowercase email). */
async function md5Lower(email: string): Promise<string> {
  // Deno std hash isn't available in edge runtime by default; use a small MD5.
  return md5(email.trim().toLowerCase());
}

/* Minimal MD5 (public-domain style) — Mailchimp requires md5(email). */
function md5(str: string): string {
  function rl(n: number, c: number) { return (n << c) | (n >>> (32 - c)); }
  function au(x: number, y: number) { const l = (x & 0xffff) + (y & 0xffff); return (((x >> 16) + (y >> 16) + (l >> 16)) << 16) | (l & 0xffff); }
  function cmn(q: number, a: number, b: number, x: number, s: number, t: number) { return au(rl(au(au(a, q), au(x, t)), s), b); }
  function ff(a: number, b: number, c: number, d: number, x: number, s: number, t: number) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
  function gg(a: number, b: number, c: number, d: number, x: number, s: number, t: number) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
  function hh(a: number, b: number, c: number, d: number, x: number, s: number, t: number) { return cmn(b ^ c ^ d, a, b, x, s, t); }
  function ii(a: number, b: number, c: number, d: number, x: number, s: number, t: number) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
  function tb(s: string) { const n = s.length, b: number[] = []; for (let i = 0; i < n * 8; i += 8) b[i >> 5] |= (s.charCodeAt(i / 8) & 0xff) << (i % 32); return b; }
  function th(n: number) { let s = "", j = 0; for (; j < 4; j++) s += ((n >> (j * 8 + 4)) & 0x0f).toString(16) + ((n >> (j * 8)) & 0x0f).toString(16); return s; }
  const x = tb(str); const len = str.length * 8;
  x[len >> 5] |= 0x80 << (len % 32); x[(((len + 64) >>> 9) << 4) + 14] = len;
  let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
  for (let i = 0; i < x.length; i += 16) {
    const oa = a, ob = b, oc = c, od = d;
    a = ff(a, b, c, d, x[i], 7, -680876936); d = ff(d, a, b, c, x[i + 1], 12, -389564586); c = ff(c, d, a, b, x[i + 2], 17, 606105819); b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
    a = ff(a, b, c, d, x[i + 4], 7, -176418897); d = ff(d, a, b, c, x[i + 5], 12, 1200080426); c = ff(c, d, a, b, x[i + 6], 17, -1473231341); b = ff(b, c, d, a, x[i + 7], 22, -45705983);
    a = ff(a, b, c, d, x[i + 8], 7, 1770035416); d = ff(d, a, b, c, x[i + 9], 12, -1958414417); c = ff(c, d, a, b, x[i + 10], 17, -42063); b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
    a = ff(a, b, c, d, x[i + 12], 7, 1804603682); d = ff(d, a, b, c, x[i + 13], 12, -40341101); c = ff(c, d, a, b, x[i + 14], 17, -1502002290); b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
    a = gg(a, b, c, d, x[i + 1], 5, -165796510); d = gg(d, a, b, c, x[i + 6], 9, -1069501632); c = gg(c, d, a, b, x[i + 11], 14, 643717713); b = gg(b, c, d, a, x[i], 20, -373897302);
    a = gg(a, b, c, d, x[i + 5], 5, -701558691); d = gg(d, a, b, c, x[i + 10], 9, 38016083); c = gg(c, d, a, b, x[i + 15], 14, -660478335); b = gg(b, c, d, a, x[i + 4], 20, -405537848);
    a = gg(a, b, c, d, x[i + 9], 5, 568446438); d = gg(d, a, b, c, x[i + 14], 9, -1019803690); c = gg(c, d, a, b, x[i + 3], 14, -187363961); b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
    a = gg(a, b, c, d, x[i + 13], 5, -1444681467); d = gg(d, a, b, c, x[i + 2], 9, -51403784); c = gg(c, d, a, b, x[i + 7], 14, 1735328473); b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
    a = hh(a, b, c, d, x[i + 5], 4, -378558); d = hh(d, a, b, c, x[i + 8], 11, -2022574463); c = hh(c, d, a, b, x[i + 11], 16, 1839030562); b = hh(b, c, d, a, x[i + 14], 23, -35309556);
    a = hh(a, b, c, d, x[i + 1], 4, -1530992060); d = hh(d, a, b, c, x[i + 4], 11, 1272893353); c = hh(c, d, a, b, x[i + 7], 16, -155497632); b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
    a = hh(a, b, c, d, x[i + 13], 4, 681279174); d = hh(d, a, b, c, x[i], 11, -358537222); c = hh(c, d, a, b, x[i + 3], 16, -722521979); b = hh(b, c, d, a, x[i + 6], 23, 76029189);
    a = hh(a, b, c, d, x[i + 9], 4, -640364487); d = hh(d, a, b, c, x[i + 12], 11, -421815835); c = hh(c, d, a, b, x[i + 15], 16, 530742520); b = hh(b, c, d, a, x[i + 2], 23, -995338651);
    a = ii(a, b, c, d, x[i], 6, -198630844); d = ii(d, a, b, c, x[i + 7], 10, 1126891415); c = ii(c, d, a, b, x[i + 14], 15, -1416354905); b = ii(b, c, d, a, x[i + 5], 21, -57434055);
    a = ii(a, b, c, d, x[i + 12], 6, 1700485571); d = ii(d, a, b, c, x[i + 3], 10, -1894986606); c = ii(c, d, a, b, x[i + 10], 15, -1051523); b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
    a = ii(a, b, c, d, x[i + 8], 6, 1873313359); d = ii(d, a, b, c, x[i + 15], 10, -30611744); c = ii(c, d, a, b, x[i + 6], 15, -1560198380); b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
    a = ii(a, b, c, d, x[i + 4], 6, -145523070); d = ii(d, a, b, c, x[i + 11], 10, -1120210379); c = ii(c, d, a, b, x[i + 2], 15, 718787259); b = ii(b, c, d, a, x[i + 9], 21, -343485551);
    a = au(a, oa); b = au(b, ob); c = au(c, oc); d = au(d, od);
  }
  return th(a) + th(b) + th(c) + th(d);
}
