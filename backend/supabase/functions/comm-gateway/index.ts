/* comm-gateway — provider connection tests and transactional email sends.

   POST { action: "test-connection", provider_id?, config? }
        — ping the vendor API with the stored credentials. Staff only.

   POST { action: "send-test", to, subject, html, text, template_id?, … }
        — send a rendered template to one address through the default email
          provider. Takes the rendered body rather than just an id so the studio
          can test unsaved edits. Staff only.

   POST { action: "send-event", event, to, vars?, locale? }
        — the real send path: resolve the template tagged to `event`, merge
          `vars`, send. Callable by platform staff or, server-to-server, with
          the shared INTERNAL_FUNCTION_SECRET header.
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";
import { hasStaffPermission } from "../_shared/staff.ts";
import { renderHtml, renderText, sendEmail } from "../_shared/email.ts";
import { consentDecision } from "../_shared/recipient.ts";
import {
  baseVars,
  loadDefaultProvider,
  resolveRecipient,
  svc,
  writeCommLog as writeLog,
} from "../_shared/comm-context.ts";
import { verifyUnsubscribeToken } from "../_shared/unsubscribe.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const MASK = "••••••••";
const isMaskLike = (v?: string | null) => !v || v === MASK || /^•+$/.test(v);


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



/** Constant-time compare for the shared server-to-server secret. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function hasInternalSecret(req: Request): boolean {
  const secret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ??
    Deno.env.get("SEND_NOTIFICATION_SECRET") ?? "";
  const provided = req.headers.get("x-internal-secret") ?? "";
  return !!secret && !!provided && timingSafeEqual(provided, secret);
}


/**
 * One-click unsubscribe from an email footer. PUBLIC — no session, because the
 * reader is in their inbox rather than signed in. The HMAC in the link is the
 * authorisation, and it only ever authorises the single member it encodes.
 */
async function handleUnsubscribe(body: SendBody): Promise<Response> {
  const uid = String(body.user_id ?? "").trim();
  const token = String(body.token ?? "").trim();
  if (!uid || !token) return json({ ok: false, error: "Missing link parameters" }, 400);

  if (!(await verifyUnsubscribeToken(uid, token))) {
    return json({ ok: false, error: "This unsubscribe link is not valid." }, 403);
  }

  /* Upsert: the row may not exist for accounts created before the signup
     trigger, or by the bulk import. Only `email` is written, so a member's
     push/SMS/WhatsApp choices survive an unsubscribe. */
  const { error } = await svc()
    .from("notification_prefs")
    .upsert({ user_id: uid, email: false }, { onConflict: "user_id" });
  if (error) return json({ ok: false, error: "Could not update your preferences." }, 500);

  await writeLog({
    channel: "email",
    direction: "inbound",
    status: "skipped",
    body_preview: "member unsubscribed from email via footer link",
    meta: { source: "comm-gateway", action: "unsubscribe", user_id: uid },
  });

  return json({ ok: true });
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

/* ----------------------------- send handlers ------------------------------ */

type SendBody = {
  to?: string;
  subject?: string;
  html?: string;
  text?: string;
  template_id?: string | null;
  from_name?: string | null;
  reply_to?: string | null;
  event?: string;
  locale?: string;
  vars?: Record<string, string>;
  /** Preferred over `to` for event sends: it is what lets the send read the
      member's email preference and fill their name/email automatically. */
  user_id?: string;
  /** HMAC from an unsubscribe link. */
  token?: string;
};

async function handleSendTest(body: SendBody, userId: string): Promise<Response> {
  const to = String(body.to ?? "").trim();
  if (!to.includes("@")) return json({ ok: false, error: "Enter a valid test address" }, 400);

  const provider = await loadDefaultProvider("email");
  if (!provider) {
    return json(
      { ok: false, error: "No enabled email provider — connect one under Communications → Providers" },
      400,
    );
  }

  const t0 = Date.now();
  const result = await sendEmail(provider, {
    to,
    subject: String(body.subject ?? ""),
    html: String(body.html ?? ""),
    text: String(body.text ?? ""),
    fromName: body.from_name ? String(body.from_name) : undefined,
    replyTo: body.reply_to ? String(body.reply_to) : undefined,
  });
  const latency_ms = Date.now() - t0;

  await writeLog({
    channel: "email",
    provider_id: provider.id,
    template_id: body.template_id || null,
    vendor: result.vendor,
    direction: "test",
    status: result.ok ? "sent" : "failed",
    to_identity: to,
    from_identity: String(provider.from_identity ?? ""),
    subject: String(body.subject ?? ""),
    body_preview: String(body.text ?? "").slice(0, 160),
    error: result.error ?? null,
    latency_ms,
    external_id: result.external_id ?? null,
    meta: { source: "email-studio", test: true },
    created_by: userId || null,
  });

  return json({ ...result, latency_ms });
}

async function handleSendEvent(body: SendBody, userId: string | null): Promise<Response> {
  const event = String(body.event ?? "").trim();
  if (!event) return json({ ok: false, error: "`event` is required" }, 400);

  const db = svc();

  const { data: eventRow } = await db
    .from("comm_events")
    .select("key, is_transactional")
    .eq("key", event)
    .maybeSingle();
  if (!eventRow) return json({ ok: false, error: `Unknown event "${event}"` }, 404);
  const transactional = (eventRow as { is_transactional?: boolean }).is_transactional === true;

  const recipient = await resolveRecipient(
    String(body.user_id ?? ""),
    String(body.to ?? "").trim(),
  );

  /* Contradictory identity is a caller bug and must be loud. Reconciling it
     silently is what produced a send whose consent belonged to one member and
     whose envelope belonged to someone else. Checked before anything is
     rendered, so no personal data is substituted for a recipient it is not
     about. */
  if (recipient.identityMismatch) {
    return json(
      {
        ok: false,
        error:
          "`to` is not that member's email address — pass `user_id` alone, or `to` alone. " +
          "Consent and delivery must be the same person.",
      },
      400,
    );
  }
  if (recipient.unknownMember) {
    return json({ ok: false, error: "`user_id` matches no member" }, 404);
  }
  if (recipient.memberHasNoEmail) {
    return json(
      { ok: false, error: "That member has no email address on file — nothing can be sent about them" },
      422,
    );
  }
  if (!recipient.to.includes("@")) {
    return json({ ok: false, error: "No deliverable address — pass `user_id` or `to`" }, 400);
  }

  /* Marketing and lifecycle mail honours the member's email preference.
     Transactional mail does not: nobody may opt out of their own password
     reset, sign-in code or payment receipt.

     Fail CLOSED. If consent cannot be established — the lookup errored, or the
     address belongs to nobody on the platform — the send is suppressed rather
     than allowed through. Sending marketing mail to someone whose preference we
     could not read is the failure that actually costs something. */
  {
    const reason = consentDecision({
      transactional,
      lookupFailed: recipient.lookupFailed,
      prefsKnown: recipient.prefsKnown,
      optOut: recipient.optOut,
    });

    if (reason) {
      await writeLog({
        channel: "email",
        direction: "outbound",
        status: "skipped",
        to_identity: recipient.to,
        body_preview: `event:${event} suppressed — ${reason}`,
        meta: { source: "comm-gateway", event, reason },
        created_by: userId,
      });
      return json({ ok: true, skipped: true, reason, event });
    }
  }

  const { data: tpl } = await db
    .rpc("comm_template_for_event", {
      p_event: event,
      p_locale: String(body.locale ?? "en"),
      p_channel: "email",
    })
    .maybeSingle();

  const row = tpl as Record<string, unknown> | null;
  if (!row) {
    return json(
      { ok: false, error: `No active email template tagged to "${event}"` },
      404,
    );
  }

  const provider = await loadDefaultProvider("email");
  if (!provider) return json({ ok: false, error: "No enabled email provider" }, 400);

  const vars = { ...(await baseVars(recipient.profile)), ...(body.vars ?? {}) };
  const subject = renderText(String(row.subject ?? ""), vars);

  const t0 = Date.now();
  const result = await sendEmail(provider, {
    to: recipient.to,
    subject,
    /* renderHtml escapes every value: merge data is runtime input and most of
       it is member-controlled. renderText for the plain-text part, where
       entities would show up literally. */
    html: renderHtml(String(row.body_html ?? ""), vars),
    text: renderText(String(row.body_text ?? ""), vars),
    fromName: row.from_name ? String(row.from_name) : undefined,
    replyTo: row.reply_to ? String(row.reply_to) : undefined,
  });
  const latency_ms = Date.now() - t0;

  await writeLog({
    channel: "email",
    provider_id: provider.id,
    template_id: row.id,
    vendor: result.vendor,
    direction: "outbound",
    status: result.ok ? "sent" : "failed",
    to_identity: recipient.to,
    from_identity: String(provider.from_identity ?? ""),
    subject,
    /* Never log the rendered body: password-reset links and OTP codes live in
       it, and comm_logs is readable by every staff member. */
    body_preview: `event:${event} template:${String(row.key ?? "")} v${String(row.version ?? 1)}`,
    error: result.error ?? null,
    latency_ms,
    external_id: result.external_id ?? null,
    meta: { source: "comm-gateway", event, transactional },
    created_by: userId,
  });

  return json({ ...result, latency_ms, template_key: row.key });
}

/* --------------------------------- serve ---------------------------------- */

Deno.serve(async (req) => {
  /* preflight() takes the request — calling it bare threw a TypeError on every
     CORS preflight, which the browser reported as an opaque network failure. */
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const body = await req.json().catch(() => ({})) as SendBody & {
    action?: string;
    provider_id?: string;
    config?: Cfg;
  };
  const action = String(body.action ?? "");

  /* Unsubscribe is deliberately unauthenticated: it is clicked from an inbox,
     where there is no session. The HMAC in the link is the credential, and it
     can only ever turn email OFF for the one member it encodes — the worst a
     forged request achieves is nothing, and a valid one does exactly what the
     member asked. Handled before the staff gate for that reason. */
  if (action === "unsubscribe") return handleUnsubscribe(body);

  // Server-to-server event sends skip the user check via the shared secret.
  const internal = action === "send-event" && hasInternalSecret(req);

  let userId: string | null = null;
  if (!internal) {
    const user = await caller(req);
    if (!user) return json({ error: "Unauthorized" }, 401);
    if (!(await hasStaffPermission(user, "communications.write"))) {
      return json({ error: "Admin only" }, 403);
    }
    userId = user.id;
  }

  if (action === "send-test") return handleSendTest(body, userId ?? "");
  if (action === "send-event") return handleSendEvent(body, userId);

  if (action !== "test-connection") {
    return json({ error: `Unknown action "${action}"` }, 400);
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
