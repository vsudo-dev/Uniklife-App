/* integrations — staff-gated admin CRUD for API & Integrations.
   POST { action, ... }

   Reads (integrations.read):  overview | list_keys | list_webhooks |
                               list_connectors | logs
   Writes (integrations.write): create_key | revoke_key | save_webhook |
                               delete_webhook | test_webhook | save_connector |
                               delete_connector | test_connector | emit_test_event

   Secrets (api key hash, webhook secret, connector creds) never leave here —
   list_* returns masked values; create_key returns the raw key exactly once.
*/

import { corsHeaders, json } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import {
  API_SCOPES,
  EVENT_TOPICS,
  hmacSha256Hex,
  isMask,
  maskSecret,
  newApiKey,
  newWebhookSecret,
  randomHex,
  sha256Hex,
} from "../_shared/integrations.ts";

type Body = Record<string, unknown>;
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  const canRead =
    (await hasStaffPermission(user, "integrations.read")) ||
    (await hasStaffPermission(user, "integrations.write")) ||
    (await hasStaffPermission(user, "admin.access"));
  if (!canRead) return json({ error: "Forbidden — integrations.read required" }, 403);
  const canWrite = async () =>
    (await hasStaffPermission(user, "integrations.write")) ||
    (await hasStaffPermission(user, "admin.access"));

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = s(body.action);
  const sb = serviceClient();
  const requireWrite = async () => {
    if (!(await canWrite())) {
      return json({ error: "Forbidden — integrations.write required" }, 403);
    }
    return null;
  };
  const audit = async (act: string, subjectId: string | null, meta: Record<string, unknown>) => {
    try {
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: act,
        subject_type: "integration",
        subject_id: subjectId,
        meta,
        location_path: "/admin/integrations",
      });
    } catch {
      /* audit optional */
    }
  };

  /* ------------------------------- catalog ------------------------------- */
  const catalog = { events: EVENT_TOPICS, scopes: API_SCOPES };

  /* ------------------------------- overview ------------------------------ */
  if (action === "overview") {
    const [keys, hooks, conns, dueDeliveries, recentLogs, unprocessed] = await Promise.all([
      sb.from("api_keys").select("id", { count: "exact", head: true }).is("revoked_at", null),
      sb.from("webhook_endpoints").select("id", { count: "exact", head: true }).eq("active", true),
      sb.from("connectors").select("id", { count: "exact", head: true }).eq("enabled", true),
      sb.from("webhook_deliveries").select("id", { count: "exact", head: true }).in("status", ["pending", "failed"]),
      sb.from("api_request_logs").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - 86400000).toISOString()),
      sb.from("domain_events").select("id", { count: "exact", head: true }).is("processed_at", null),
    ]);
    return json({
      ok: true,
      catalog,
      counts: {
        activeKeys: keys.count ?? 0,
        activeWebhooks: hooks.count ?? 0,
        activeConnectors: conns.count ?? 0,
        pendingDeliveries: dueDeliveries.count ?? 0,
        apiCalls24h: recentLogs.count ?? 0,
        unprocessedEvents: unprocessed.count ?? 0,
      },
    });
  }

  /* -------------------------------- keys --------------------------------- */
  if (action === "list_keys") {
    const { data } = await sb
      .from("api_keys")
      .select("id, name, env, key_prefix, last4, scopes, last_used_at, request_count, revoked_at, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    return json({ ok: true, catalog, keys: data ?? [] });
  }

  if (action === "create_key") {
    const guard = await requireWrite();
    if (guard) return guard;
    const name = s(body.name).trim() || "API key";
    const env = body.env === "test" ? "test" : "live";
    const scopes = arr(body.scopes).filter((x) => (API_SCOPES as readonly string[]).includes(x));
    const raw = newApiKey(env);
    const key_hash = await sha256Hex(raw);
    const { data, error } = await sb
      .from("api_keys")
      .insert({
        name,
        env,
        key_prefix: raw.slice(0, 12),
        key_hash,
        last4: raw.slice(-4),
        scopes,
        created_by: user.id,
      })
      .select("id, name, env, key_prefix, last4, scopes, created_at")
      .single();
    if (error) return json({ error: error.message }, 400);
    await audit("API Key Created", (data as { id: string }).id, { name, env, scopes });
    // Raw key returned ONCE — never stored, never retrievable again.
    return json({ ok: true, key: raw, record: data });
  }

  if (action === "revoke_key") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    if (!id) return json({ error: "id required" }, 400);
    const { error } = await sb.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id);
    if (error) return json({ error: error.message }, 400);
    await audit("API Key Revoked", id, {});
    return json({ ok: true });
  }

  /* ------------------------------ webhooks ------------------------------- */
  if (action === "list_webhooks") {
    const { data } = await sb
      .from("webhook_endpoints")
      .select("id, url, description, events, active, last_delivery_at, failure_count, created_at, secret")
      .order("created_at", { ascending: false })
      .limit(200);
    const hooks = (data ?? []).map((h) => ({ ...(h as Record<string, unknown>), secret: maskSecret(s((h as Record<string, unknown>).secret)) }));
    // Recent deliveries for the monitoring view
    const { data: deliveries } = await sb
      .from("webhook_deliveries")
      .select("id, endpoint_id, topic, status, attempts, response_status, response_ms, error, created_at, delivered_at")
      .order("created_at", { ascending: false })
      .limit(50);
    return json({ ok: true, catalog, webhooks: hooks, deliveries: deliveries ?? [] });
  }

  if (action === "save_webhook") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    const url = s(body.url).trim();
    if (!/^https?:\/\//i.test(url)) return json({ error: "A valid https URL is required" }, 400);
    const row: Record<string, unknown> = {
      url,
      description: s(body.description),
      events: arr(body.events),
      active: body.active !== false,
    };
    if (id) {
      const { error } = await sb.from("webhook_endpoints").update(row).eq("id", id);
      if (error) return json({ error: error.message }, 400);
      await audit("Webhook Updated", id, { url });
      return json({ ok: true, id });
    }
    row.secret = newWebhookSecret();
    row.created_by = user.id;
    const { data, error } = await sb.from("webhook_endpoints").insert(row).select("id, secret").single();
    if (error) return json({ error: error.message }, 400);
    await audit("Webhook Created", (data as { id: string }).id, { url });
    // Return the signing secret ONCE on create.
    return json({ ok: true, id: (data as { id: string }).id, secret: (data as { secret: string }).secret });
  }

  if (action === "delete_webhook") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    if (!id) return json({ error: "id required" }, 400);
    const { error } = await sb.from("webhook_endpoints").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    await audit("Webhook Deleted", id, {});
    return json({ ok: true });
  }

  if (action === "test_webhook") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    const { data: hook } = await sb.from("webhook_endpoints").select("id, url, secret").eq("id", id).maybeSingle();
    if (!hook) return json({ error: "Webhook not found" }, 404);
    const url = s((hook as Record<string, unknown>).url);
    const secret = s((hook as Record<string, unknown>).secret);
    const payload = JSON.stringify({
      id: `evt_test_${randomHex(6)}`,
      type: "test.ping",
      created_at: new Date().toISOString(),
      data: { message: "Uniklife webhook test", ok: true },
    });
    const ts = Math.floor(Date.now() / 1000).toString();
    const sig = await hmacSha256Hex(secret, `${ts}.${payload}`);
    const t0 = Date.now();
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Uniklife-Event": "test.ping",
          "X-Uniklife-Signature": `t=${ts},v1=${sig}`,
          "User-Agent": "Uniklife-Webhooks/1.0",
        },
        body: payload,
      });
      const ms = Date.now() - t0;
      return json({ ok: res.ok, status: res.status, ms, detail: res.ok ? `Delivered (${res.status}) in ${ms}ms` : `Endpoint returned ${res.status}` });
    } catch (e) {
      return json({ ok: false, status: 0, detail: e instanceof Error ? e.message : "Delivery failed" });
    }
  }

  /* ----------------------------- connectors ------------------------------ */
  if (action === "list_connectors") {
    const { data } = await sb
      .from("connectors")
      .select("id, kind, vendor, name, enabled, events, config, webhook_url, api_key, api_secret, secret, last_run_at, last_ok, last_error, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    const connectors = (data ?? []).map((c) => {
      const o = c as Record<string, unknown>;
      return {
        ...o,
        api_key: maskSecret(s(o.api_key)),
        api_secret: maskSecret(s(o.api_secret)),
        secret: maskSecret(s(o.secret)),
      };
    });
    return json({ ok: true, catalog, connectors });
  }

  if (action === "save_connector") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    const kind = s(body.kind).trim();
    if (!kind) return json({ error: "kind required" }, 400);
    const row: Record<string, unknown> = {
      kind,
      vendor: s(body.vendor),
      name: s(body.name).trim() || kind,
      enabled: body.enabled !== false,
      events: arr(body.events),
      config: body.config && typeof body.config === "object" ? body.config : {},
      webhook_url: s(body.webhook_url) || null,
    };
    // Only overwrite secrets when a real (non-masked) value is supplied.
    if (!isMask(s(body.api_key))) row.api_key = s(body.api_key) || null;
    if (!isMask(s(body.api_secret))) row.api_secret = s(body.api_secret) || null;
    if (!isMask(s(body.secret))) row.secret = s(body.secret) || null;

    if (id) {
      const { error } = await sb.from("connectors").update(row).eq("id", id);
      if (error) return json({ error: error.message }, 400);
      await audit("Connector Updated", id, { kind, vendor: row.vendor });
      return json({ ok: true, id });
    }
    row.created_by = user.id;
    const { data, error } = await sb.from("connectors").insert(row).select("id").single();
    if (error) return json({ error: error.message }, 400);
    await audit("Connector Created", (data as { id: string }).id, { kind, vendor: row.vendor });
    return json({ ok: true, id: (data as { id: string }).id });
  }

  if (action === "delete_connector") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    if (!id) return json({ error: "id required" }, 400);
    const { error } = await sb.from("connectors").delete().eq("id", id);
    if (error) return json({ error: error.message }, 400);
    await audit("Connector Deleted", id, {});
    return json({ ok: true });
  }

  if (action === "test_connector") {
    const guard = await requireWrite();
    if (guard) return guard;
    const id = s(body.id);
    const { data: c } = await sb.from("connectors").select("*").eq("id", id).maybeSingle();
    if (!c) return json({ error: "Connector not found" }, 404);
    const conn = c as Record<string, unknown>;
    const result = await testConnector(conn);
    await sb
      .from("connectors")
      .update({ last_run_at: new Date().toISOString(), last_ok: result.ok, last_error: result.ok ? null : result.detail })
      .eq("id", id);
    return json(result);
  }

  /* --------------------------- emit a test event ------------------------- */
  if (action === "emit_test_event") {
    const guard = await requireWrite();
    if (guard) return guard;
    const topic = s(body.topic) || "test.ping";
    const { error } = await sb.from("domain_events").insert({
      topic,
      aggregate_type: "test",
      aggregate_id: randomHex(6),
      actor_id: user.id,
      payload: { message: "Manual test event from admin", ts: new Date().toISOString() },
    });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true, topic });
  }

  return json({ error: `Unknown action: ${action}` }, 400);
});

/* Validate connector credentials / reachability without side effects. */
async function testConnector(conn: Record<string, unknown>): Promise<{ ok: boolean; status?: number; detail: string }> {
  const kind = String(conn.kind || "");
  const vendor = String(conn.vendor || "").toLowerCase();
  const apiKey = String(conn.api_key || "");
  const webhookUrl = String(conn.webhook_url || "");

  try {
    if (kind === "email_marketing") {
      if (vendor === "brevo") {
        if (!apiKey) return { ok: false, detail: "Brevo API key required" };
        const res = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": apiKey, accept: "application/json" } });
        return { ok: res.ok, status: res.status, detail: res.ok ? "Brevo credentials valid" : `Brevo ${res.status}` };
      }
      if (vendor === "mailchimp") {
        const dc = String((conn.config as Record<string, unknown> | null)?.data_center || apiKey.split("-")[1] || "");
        if (!apiKey || !dc) return { ok: false, detail: "Mailchimp API key (…-usX) required" };
        const res = await fetch(`https://${dc}.api.mailchimp.com/3.0/ping`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        return { ok: res.ok, status: res.status, detail: res.ok ? "Mailchimp credentials valid" : `Mailchimp ${res.status}` };
      }
      if (vendor === "sendgrid") {
        if (!apiKey) return { ok: false, detail: "SendGrid API key required" };
        const res = await fetch("https://api.sendgrid.com/v3/scopes", { headers: { Authorization: `Bearer ${apiKey}` } });
        return { ok: res.ok, status: res.status, detail: res.ok ? "SendGrid credentials valid" : `SendGrid ${res.status}` };
      }
      return { ok: false, detail: `Email vendor ${vendor || "?"} not supported (use brevo / mailchimp / sendgrid)` };
    }

    // n8n / zapier / make / slack / generic webhook — POST a signed ping.
    if (!webhookUrl) return { ok: false, detail: "Webhook URL required" };
    const secret = String(conn.secret || "");
    const payload = JSON.stringify({ type: "test.ping", source: "unikbiz", ok: true, ts: new Date().toISOString() });
    const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "Uniklife-Connectors/1.0" };
    if (secret) {
      const ts = Math.floor(Date.now() / 1000).toString();
      headers["X-Uniklife-Signature"] = `t=${ts},v1=${await hmacSha256Hex(secret, `${ts}.${payload}`)}`;
    }
    const res = await fetch(webhookUrl, { method: "POST", headers, body: payload });
    return { ok: res.ok, status: res.status, detail: res.ok ? `Endpoint accepted the ping (${res.status})` : `Endpoint returned ${res.status}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "Test failed" };
  }
}
