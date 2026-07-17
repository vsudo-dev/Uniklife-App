/* comm-gateway — test email / WhatsApp / SMS provider connections for Unikbiz admin.
   POST { action: "test-connection", provider_id?, config? }
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";
import { hasStaffPermission } from "../_shared/staff.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const MASK = "••••••••";
const isMaskLike = (v?: string | null) => !v || v === MASK || /^•+$/.test(v);

const svc = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data } = await anon.auth.getUser();
  return data.user ?? null;
}


type Cfg = {
  channel?: string;
  vendor?: string;
  api_key?: string;
  api_secret?: string;
  account_id?: string;
  from_identity?: string;
  base_url?: string;
};

async function loadProvider(id: string) {
  const { data } = await svc().from("comm_providers").select("*").eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

async function testEmail(cfg: Cfg): Promise<{ ok: boolean; step: string; error?: string; detail?: string }> {
  const vendor = (cfg.vendor || "").toLowerCase();
  const key = cfg.api_key || "";
  if (!key) return { ok: false, step: "credentials", error: "API key missing" };

  if (vendor === "resend") {
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid Resend API key", detail: String(res.status) };
    }
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      return { ok: false, step: "api", error: `Resend HTTP ${res.status}`, detail: t.slice(0, 200) };
    }
    return { ok: true, step: "domains", detail: "Resend API key accepted" };
  }

  if (vendor === "mailersend") {
    const res = await fetch("https://api.mailersend.com/v1/domains", {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid MailerSend token" };
    }
    if (!res.ok) {
      return { ok: false, step: "api", error: `MailerSend HTTP ${res.status}` };
    }
    return { ok: true, step: "domains", detail: "MailerSend token accepted" };
  }

  if (vendor === "sendgrid") {
    const res = await fetch("https://api.sendgrid.com/v3/user/profile", {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid SendGrid key" };
    }
    if (!res.ok) return { ok: false, step: "api", error: `SendGrid HTTP ${res.status}` };
    return { ok: true, step: "profile", detail: "SendGrid key accepted" };
  }

  if (vendor === "postmark") {
    const res = await fetch("https://api.postmarkapp.com/server", {
      headers: { "X-Postmark-Server-Token": key, Accept: "application/json" },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid Postmark token" };
    }
    if (!res.ok) return { ok: false, step: "api", error: `Postmark HTTP ${res.status}` };
    return { ok: true, step: "server", detail: "Postmark token accepted" };
  }

  if (vendor === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/account", {
      headers: { "api-key": key, Accept: "application/json" },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid Brevo API key" };
    }
    if (!res.ok) return { ok: false, step: "api", error: `Brevo HTTP ${res.status}` };
    return { ok: true, step: "account", detail: "Brevo key accepted" };
  }

  if (vendor === "amazon_ses") {
    if (!cfg.api_secret || !cfg.account_id) {
      return {
        ok: false,
        step: "config",
        error: "SES needs Access Key, Secret, and Region (account_id)",
      };
    }
    return {
      ok: true,
      step: "config",
      detail: `SES credentials present for region ${cfg.account_id}. Send path uses AWS SigV4 at runtime.`,
    };
  }

  return {
    ok: true,
    step: "config",
    detail: `Email vendor ${vendor}: credentials stored. Live send uses provider adapter.`,
  };
}

async function testWhatsApp(cfg: Cfg): Promise<{ ok: boolean; step: string; error?: string; detail?: string }> {
  const vendor = (cfg.vendor || "").toLowerCase();
  const key = cfg.api_key || "";
  if (!key) return { ok: false, step: "credentials", error: "API key missing" };

  if (vendor === "msg91" || vendor === "msg91_sms") {
    // MSG91 balance / validate style endpoint
    const res = await fetch(`https://control.msg91.com/api/balance.php?authkey=${encodeURIComponent(key)}&type=4`);
    const text = await res.text().catch(() => "");
    if (/invalid|error|denied/i.test(text) && !/^\d+(\.\d+)?$/.test(text.trim())) {
      return { ok: false, step: "auth", error: "MSG91 rejected auth key", detail: text.slice(0, 120) };
    }
    return { ok: true, step: "balance", detail: `MSG91 responded: ${text.slice(0, 80)}` };
  }

  if (vendor === "aisensy") {
    return {
      ok: true,
      step: "config",
      detail: "AiSensy API key present. Project ID / WABA must match dashboard.",
    };
  }

  if (vendor === "gupshup") {
    if (!cfg.account_id) {
      return { ok: false, step: "config", error: "Gupshup needs app name (account_id)" };
    }
    return { ok: true, step: "config", detail: `Gupshup app ${cfg.account_id} configured` };
  }

  if (vendor === "twilio_wa" || vendor === "twilio_sms") {
    if (!cfg.api_secret || !cfg.account_id) {
      return { ok: false, step: "config", error: "Twilio needs Account SID + Auth Token" };
    }
    const auth = btoa(`${cfg.account_id}:${cfg.api_secret || key}`);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.account_id}.json`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, step: "auth", error: "Invalid Twilio credentials" };
    }
    if (!res.ok) return { ok: false, step: "api", error: `Twilio HTTP ${res.status}` };
    return { ok: true, step: "account", detail: "Twilio account accepted" };
  }

  return {
    ok: true,
    step: "config",
    detail: `WhatsApp vendor ${vendor}: credentials stored`,
  };
}

async function testSms(cfg: Cfg): Promise<{ ok: boolean; step: string; error?: string; detail?: string }> {
  const vendor = (cfg.vendor || "").toLowerCase();
  if (vendor === "msg91_sms" || vendor === "msg91") return testWhatsApp(cfg);
  if (vendor === "twilio_sms" || vendor === "twilio_wa") return testWhatsApp(cfg);

  if (vendor === "textlocal") {
    const key = cfg.api_key || "";
    if (!key) return { ok: false, step: "credentials", error: "API key missing" };
    const res = await fetch(
      `https://api.textlocal.in/balance/?apiKey=${encodeURIComponent(key)}`,
    );
    const j = await res.json().catch(() => ({})) as { status?: string; balance?: unknown; errors?: unknown };
    if (j.status === "failure") {
      return { ok: false, step: "auth", error: "Textlocal rejected API key" };
    }
    return { ok: true, step: "balance", detail: `Textlocal balance check OK` };
  }

  if (vendor === "fast2sms") {
    const key = cfg.api_key || "";
    if (!key) return { ok: false, step: "credentials", error: "API key missing" };
    return { ok: true, step: "config", detail: "Fast2SMS key present (wallet checked on first send)" };
  }

  return {
    ok: true,
    step: "config",
    detail: `SMS vendor ${vendor}: credentials stored`,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await caller(req);
  if (!user) return json({ error: "Unauthorized" }, 401);
  if (!(await hasStaffPermission(user, "communications.write"))) return json({ error: "Admin only" }, 403);

  const body = await req.json().catch(() => ({})) as {
    action?: string;
    provider_id?: string;
    config?: Cfg;
  };

  if (body.action !== "test-connection") {
    return json({ error: "Unknown action" }, 400);
  }

  const t0 = Date.now();
  let cfg: Cfg = { ...(body.config || {}) };

  if (body.provider_id) {
    const row = await loadProvider(body.provider_id);
    if (!row) return json({ ok: false, status: "failed", step: "load", error: "Provider not found" }, 404);
    cfg = {
      channel: String(row.channel || cfg.channel || ""),
      vendor: String(row.vendor || cfg.vendor || ""),
      api_key: isMaskLike(cfg.api_key) ? String(row.api_key || "") : cfg.api_key,
      api_secret: isMaskLike(cfg.api_secret) ? String(row.api_secret || "") : cfg.api_secret,
      account_id: cfg.account_id || String(row.account_id || ""),
      from_identity: cfg.from_identity || String(row.from_identity || ""),
      base_url: cfg.base_url || String(row.base_url || ""),
    };
  }

  const channel = (cfg.channel || "email").toLowerCase();
  let result: { ok: boolean; step: string; error?: string; detail?: string };

  try {
    if (channel === "email") result = await testEmail(cfg);
    else if (channel === "whatsapp") result = await testWhatsApp(cfg);
    else if (channel === "sms") result = await testSms(cfg);
    else result = { ok: false, step: "channel", error: `Unknown channel ${channel}` };
  } catch (e) {
    result = {
      ok: false,
      step: "exception",
      error: e instanceof Error ? e.message : "Test failed",
    };
  }

  const latency_ms = Date.now() - t0;

  if (body.provider_id) {
    await svc()
      .from("comm_providers")
      .update({
        last_test_at: new Date().toISOString(),
        last_test_ok: result.ok,
        last_test_error: result.ok ? null : result.error || result.step,
        updated_at: new Date().toISOString(),
      })
      .eq("id", body.provider_id);
  }

  return json({
    ok: result.ok,
    status: result.ok ? "passed" : "failed",
    step: result.step,
    error: result.error,
    detail: result.detail,
    latency_ms,
    vendor: cfg.vendor,
    channel,
  });
});
