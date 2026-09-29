/* auth-otp — real OTP via Communications providers + templates.
   POST {
     action: "send" | "verify" | "change_password",
     channel: "email" | "sms" | "whatsapp",
     identity: string,   // email or phone
     code?: string,      // verify / change_password
     password?: string,  // change_password only (signed-in caller, purpose "reset")
     purpose?: "login" | "signup" | "link" | "verify" | "reset"
   }

   When a default enabled provider exists for the channel, OTP is delivered
   with the auth.otp.* template. API keys stay in comm_providers (Communications).
   Falls back to Supabase Auth OTP if no provider is configured.

   ACCOUNT RULE — the one thing to get right in this file:
   only `purpose: "signup"` may bring an account into existence. Every other
   purpose (login, reset, verify, link) must resolve to an account that already
   exists, at send time and again at verify time. Without that rule this
   endpoint was a signup bypass wearing a "Forgot password" hat: anyone who
   could read mail at an address got a real session on a new account, skipping
   registration, onboarding and terms entirely.
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";
import { maskCodes, sendSms } from "../_shared/sms.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";

const svc = () =>
  createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

type Channel = "email" | "sms" | "whatsapp";
type Purpose = "login" | "signup" | "link" | "verify" | "reset";

const PURPOSES: Purpose[] = ["login", "signup", "link", "verify", "reset"];

/**
 * May this request register somebody who is not a member yet?
 *
 * Two conditions, not one. The purpose must be `signup` — a login or a
 * password reset has never been allowed to quietly create an account — and
 * the platform must currently be open to public registration.
 *
 * The second check lives here, on the server, because that is the only place
 * it means anything: hiding the signup screen stops a person, not a request.
 * `signup_open()` defaults to true when unset, so the closed state is only
 * ever reached deliberately.
 */
async function mayCreateAccount(
  db: ReturnType<typeof svc>,
  purpose: string,
): Promise<boolean> {
  if (purpose !== "signup") return false;
  const { data, error } = await db.rpc("signup_open");
  // Fail OPEN on an error, matching the column default. A transient read
  // failure locking every new member out of registration would be a worse
  // outcome than the one this gate is protecting against.
  if (error) return true;
  return data !== false;
}

/** Shown when registration is closed. Says what to do next, not just "no". */
const SIGNUP_CLOSED_MESSAGE =
  "Uniklife is invitation only at the moment. Ask your Uniklife contact to add you, " +
  "then sign in with the email they used.";

function digitsOf(v: string | null | undefined): string {
  return String(v ?? "").replace(/\D/g, "");
}

function noAccountMessage(channel: Channel): string {
  return channel === "email"
    ? "No Uniklife account uses this email. Create an account to get started."
    : "No Uniklife account uses this number. Create an account to get started.";
}

type Lookup = { ok: boolean; userId: string | null };

/**
 * Does this identity already belong to an account?
 *
 * Prefers the `auth_identity_user_id` function (migration 0112), which asks
 * Postgres directly. The fallback exists for a deployment where that migration
 * has not landed yet: it pages the whole admin user list rather than reading
 * one 200-row page as this function used to — that page limit meant member
 * number 201 looked like a stranger and got a duplicate, empty account.
 */
async function lookupAccount(
  db: ReturnType<typeof svc>,
  channel: Channel,
  identity: string,
): Promise<Lookup> {
  const { data, error } = await db.rpc("auth_identity_user_id", {
    p_channel: channel,
    p_identity: identity,
  });
  if (!error) return { ok: true, userId: (data as string | null) ?? null };

  const wanted = digitsOf(identity);
  for (let page = 1; page <= 20; page++) {
    const { data: listed, error: listErr } = await db.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    // Fail closed: an unreadable user list is not evidence that nobody owns
    // this address, and treating it as such is how accounts get duplicated.
    if (listErr) return { ok: false, userId: null };
    const users = listed?.users ?? [];
    const hit = users.find((u) =>
      channel === "email"
        ? u.email?.toLowerCase() === identity
        : !!u.phone && digitsOf(u.phone) === wanted,
    );
    if (hit) return { ok: true, userId: hit.id };
    if (users.length < 1000) break;
  }
  return { ok: true, userId: null };
}

function normalizeIdentity(channel: Channel, raw: string): string {
  const t = raw.trim();
  if (channel === "email") return t.toLowerCase();
  if (t.startsWith("+")) return t.replace(/\s+/g, "");
  const digits = t.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function render(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
}

async function loadAuthConfig() {
  const { data } = await svc()
    .from("platform_auth_config")
    .select("*")
    .eq("scope", "global")
    .maybeSingle();
  return (data || {}) as Record<string, unknown>;
}

function channelAllowed(cfg: Record<string, unknown>, channel: Channel): boolean {
  if (channel === "email") return cfg.email_otp !== false;
  if (channel === "sms") return cfg.phone_otp !== false;
  if (channel === "whatsapp") return cfg.whatsapp_otp === true;
  return false;
}

async function loadDefaultProvider(channel: Channel) {
  const dbChannel = channel === "whatsapp" ? "whatsapp" : channel === "sms" ? "sms" : "email";
  const { data } = await svc()
    .from("comm_providers")
    .select("*")
    .eq("channel", dbChannel)
    .eq("enabled", true)
    .order("is_default", { ascending: false })
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data as Record<string, unknown> | null;
}

async function loadTemplate(key: string) {
  const { data } = await svc()
    .from("comm_templates")
    .select("*")
    .eq("key", key)
    .eq("status", "active")
    .maybeSingle();
  return data as Record<string, unknown> | null;
}

async function sendViaProvider(
  provider: Record<string, unknown>,
  channel: Channel,
  to: string,
  subject: string,
  bodyText: string,
  bodyHtml: string,
): Promise<{ ok: boolean; error?: string; vendor?: string }> {
  const vendor = String(provider.vendor || "").toLowerCase();
  const key = String(provider.api_key || "");
  /*
   * The provider's configured From address, or the published support
   * address as a last resort.
   *
   * This used to fall back to three different `@unikbiz.com` addresses and
   * to Resend's shared `onboarding@resend.dev`, none of which matched the
   * brand on the email. A sign-in code from an address that does not match
   * the product is the exact shape of a phishing mail, and a domain the
   * recipient has never seen before has no reputation to spend — both push
   * it to spam, and a sign-in code in spam is an account nobody can reach.
   *
   * `uniklife.com` is verified in Resend (SPF, DKIM and the send. subdomain
   * all present, confirmed 2026-09-23), so this is a real deliverable
   * address rather than an aspiration.
   */
  const DEFAULT_FROM = "info@uniklife.com";
  /*
   * Sign-in codes are sent from here rather than through comm-gateway, so
   * the template's `from_name` and `reply_to` columns (migration 0248) are
   * never read on this path. Same two values, stated once.
   *
   * A reply-to matters even for a no-reply-ish message: mailbox providers
   * treat replies as positive engagement, and a domain whose mail can never
   * be replied to reads more like bulk.
   */
  const FROM_NAME = "Uniklife Team";
  const REPLY_TO = "info@uniklife.com";
  const from = String(provider.from_identity || "") || DEFAULT_FROM;
  const secret = String(provider.api_secret || "");

  if (!key) return { ok: false, error: "Provider API key missing — add in Communications" };

  try {
    if (channel === "email") {
      if (vendor === "resend") {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: from.includes("<") ? from : `${FROM_NAME} <${from}>`,
            to: [to],
            reply_to: REPLY_TO,
            subject: subject || "Your Uniklife code",
            html: bodyHtml || bodyText,
            text: bodyText,
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `Resend ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      if (vendor === "sendgrid") {
        const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: to }] }],
            from: { email: from },
            subject: subject || "Your Uniklife code",
            content: [
              { type: "text/plain", value: bodyText },
              { type: "text/html", value: bodyHtml || bodyText },
            ],
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `SendGrid ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      if (vendor === "brevo") {
        const res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": key,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            sender: { email: from, name: FROM_NAME },
            to: [{ email: to }],
            subject: subject || "Your Uniklife code",
            htmlContent: bodyHtml || bodyText,
            textContent: bodyText,
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `Brevo ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      if (vendor === "mailersend") {
        const res = await fetch("https://api.mailersend.com/v1/email", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({
            from: { email: from, name: FROM_NAME },
            to: [{ email: to }],
            subject: subject || "Your Uniklife code",
            text: bodyText,
            html: bodyHtml || bodyText,
          }),
        });
        // MailerSend returns 202 Accepted on success.
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `MailerSend ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      return { ok: false, error: `Email vendor ${vendor} send not wired yet — use Resend/SendGrid/Brevo/MailerSend`, vendor };
    }

    if (channel === "sms") {
      if (vendor === "msg91" || vendor === "msg91_sms") {
        const res = await fetch("https://control.msg91.com/api/v5/flow/", {
          method: "POST",
          headers: {
            authkey: key,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            template_id: String(provider.account_id || provider.config && (provider.config as Record<string, unknown>).template_id || ""),
            short_url: "0",
            recipients: [{ mobiles: to.replace(/\D/g, ""), otp: bodyText.match(/\d{4,8}/)?.[0] || "" }],
          }),
        });
        // Also try simple sendOTP endpoint
        if (!res.ok) {
          const otpMatch = bodyText.match(/\d{4,8}/)?.[0] || "";
          const url = `https://api.msg91.com/api/v5/otp?template_id=${encodeURIComponent(String(provider.account_id || ""))}&mobile=${encodeURIComponent(to.replace(/\D/g, ""))}&authkey=${encodeURIComponent(key)}&otp=${otpMatch}`;
          const r2 = await fetch(url, { method: "GET" });
          if (!r2.ok) {
            const t = await r2.text().catch(() => "");
            return { ok: false, error: `MSG91 ${r2.status}: ${t.slice(0, 180)}`, vendor };
          }
        }
        return { ok: true, vendor };
      }
      if (vendor === "twilio") {
        const sid = String(provider.account_id || "");
        const auth = btoa(`${sid}:${secret || key}`);
        const fromNum = from || key;
        const params = new URLSearchParams({
          To: to,
          From: fromNum,
          Body: bodyText,
        });
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params,
          },
        );
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `Twilio ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      if (vendor === "fast2sms") {
        const otpMatch = bodyText.match(/\d{4,8}/)?.[0] || "";
        const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
          method: "POST",
          headers: {
            authorization: key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            route: "otp",
            variables_values: otpMatch,
            numbers: to.replace(/\D/g, "").slice(-10),
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `Fast2SMS ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      return { ok: false, error: `SMS vendor ${vendor} send not wired — use MSG91/Twilio/Fast2SMS`, vendor };
    }

    if (channel === "whatsapp") {
      // Generic: many WA vendors accept similar JSON; store full API in base_url
      const base = String(provider.base_url || "");
      if (vendor === "twilio") {
        const sid = String(provider.account_id || "");
        const auth = btoa(`${sid}:${secret || key}`);
        const params = new URLSearchParams({
          To: `whatsapp:${to}`,
          From: from.startsWith("whatsapp:") ? from : `whatsapp:${from}`,
          Body: bodyText,
        });
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params,
          },
        );
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `Twilio WA ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      if (base) {
        const res = await fetch(base, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            apikey: key,
          },
          body: JSON.stringify({
            to,
            message: bodyText,
            type: "text",
          }),
        });
        if (!res.ok) {
          const t = await res.text().catch(() => "");
          return { ok: false, error: `WhatsApp ${res.status}: ${t.slice(0, 180)}`, vendor };
        }
        return { ok: true, vendor };
      }
      return {
        ok: false,
        error: "WhatsApp provider needs base_url or Twilio credentials in Communications",
        vendor,
      };
    }

    return { ok: false, error: "Unknown channel" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Send failed", vendor };
  }
}

async function writeLog(row: Record<string, unknown>) {
  await svc().from("comm_logs").insert(row);
}

Deno.serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    channel?: Channel;
    identity?: string;
    code?: string;
    password?: string;
    purpose?: string;
  };

  const action = body.action || "send";
  const channel = (body.channel || "email") as Channel;
  if (!["email", "sms", "whatsapp"].includes(channel)) {
    return json({ error: "Invalid channel" }, 400);
  }
  if (!body.identity?.trim()) return json({ error: "identity required" }, 400);

  const identity = normalizeIdentity(channel, body.identity);
  const purpose = (body.purpose || "login") as Purpose;
  if (!PURPOSES.includes(purpose)) return json({ error: "Invalid purpose" }, 400);
  const cfg = await loadAuthConfig();

  if (!channelAllowed(cfg, channel)) {
    return json({ error: `${channel} OTP is disabled by admin security policy` }, 403);
  }

  const db = svc();

  if (action === "send") {
    // Rate limit per identity+channel — this endpoint is unauthenticated by
    // design (login), so throttle to prevent SMS/email bombing and toll fraud.
    const windowStart = new Date(Date.now() - 15 * 60_000).toISOString();
    const { data: recent } = await db
      .from("auth_otp_challenges")
      .select("created_at")
      .eq("identity", identity)
      .eq("channel", channel)
      .gte("created_at", windowStart)
      .order("created_at", { ascending: false })
      .limit(6);
    const recentRows = recent ?? [];
    if (recentRows.length >= 5) {
      return json({ ok: false, error: "Too many codes requested. Please try again later." }, 429);
    }
    const lastAt = recentRows[0]?.created_at ? new Date(String(recentRows[0].created_at)).getTime() : 0;
    if (lastAt && Date.now() - lastAt < 45_000) {
      return json({ ok: false, error: "Please wait a moment before requesting another code." }, 429);
    }

    // Sign-in and recovery only speak to people who already have an account.
    // Checked after the throttle above, so this cannot be used as a fast
    // oracle to enumerate which addresses are registered.
    if (!(await mayCreateAccount(db, purpose))) {
      const lookup = await lookupAccount(db, channel, identity);
      if (!lookup.ok) {
        return json({ ok: false, error: "Could not check that account right now. Try again." }, 503);
      }
      if (!lookup.userId) {
        /* An existing member always gets the ordinary "no account" wording.
           Only somebody attempting to REGISTER while registration is closed
           is told that it is closed — otherwise this reply would announce the
           platform's signup state to anyone probing an address. */
        return json(
          {
            ok: false,
            error: purpose === "signup" ? SIGNUP_CLOSED_MESSAGE : noAccountMessage(channel),
          },
          purpose === "signup" ? 403 : 404,
        );
      }
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const salt = crypto.randomUUID();
    const code_hash = await sha256(`${salt}:${code}`);
    const minutes = 10;
    const expires_at = new Date(Date.now() + minutes * 60_000).toISOString();

    // Invalidate previous open challenges for this identity
    await db
      .from("auth_otp_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("identity", identity)
      .eq("channel", channel)
      .is("consumed_at", null);

    await db.from("auth_otp_challenges").insert({
      channel,
      identity,
      code_hash: `${salt}.${code_hash}`,
      purpose,
      expires_at,
      meta: { len: 6 },
    });

    const tplKey =
      channel === "email"
        ? "auth.otp.email"
        : channel === "whatsapp"
          ? "auth.otp.whatsapp"
          : "auth.otp.sms";
    const tpl = await loadTemplate(tplKey);
    const vars = { otp: code, app_name: "Uniklife", minutes: String(minutes) };
    const subject = render(String(tpl?.subject || "Your Uniklife code: {{otp}}"), vars);
    const bodyText = render(
      String(tpl?.body_text || "Your Uniklife code is {{otp}}. Valid {{minutes}} min."),
      vars,
    );
    const bodyHtml = render(
      String(tpl?.body_html || `<p>Your code is <strong>{{otp}}</strong></p>`),
      vars,
    );

    const provider = await loadDefaultProvider(channel);
    let sendResult: { ok: boolean; error?: string; vendor?: string };

    if (provider) {
      const pvendor = String(provider.vendor || "").toLowerCase();
      if (channel === "sms" && (pvendor === "airtel" || pvendor === "airtel_iq")) {
        /* Airtel IQ goes through the shared adapter: it needs the template's
           DLT id and message type, which the legacy per-vendor code below
           never had. Other vendors keep their existing path untouched. */
        const meta = (tpl?.meta && typeof tpl.meta === "object" ? tpl.meta : {}) as Record<string, unknown>;
        const r = await sendSms(provider, {
          to: identity,
          text: bodyText,
          templateId: tpl?.provider_tpl_id ? String(tpl.provider_tpl_id) : undefined,
          messageType: typeof meta.message_type === "string" && meta.message_type ? meta.message_type : undefined,
        });
        sendResult = { ok: r.ok, error: r.error, vendor: r.vendor };
      } else {
        sendResult = await sendViaProvider(provider, channel, identity, subject, bodyText, bodyHtml);
      }
      await writeLog({
        channel: channel === "sms" ? "sms" : channel,
        provider_id: provider.id,
        template_id: tpl?.id || null,
        vendor: provider.vendor,
        direction: "outbound",
        status: sendResult.ok ? "sent" : "failed",
        to_identity: identity,
        from_identity: provider.from_identity,
        subject: channel === "email" ? subject : null,
        // Never the raw code: a comm_logs reader must not be able to sign in as the member.
        body_preview: maskCodes(bodyText).slice(0, 120),
        error: sendResult.error || null,
        meta: { purpose, source: "auth-otp" },
      });
    } else {
      // Fallback: Supabase Auth native OTP (uses Supabase email/phone config).
      // shouldCreateUser follows the same account rule as the custom path —
      // left at `true` it would quietly re-open the signup bypass here, and
      // that now includes the public-registration switch.
      const mayCreate = await mayCreateAccount(db, purpose);
      if (channel === "email") {
        const { error } = await db.auth.signInWithOtp({
          email: identity,
          options: { shouldCreateUser: mayCreate },
        });
        sendResult = error
          ? { ok: false, error: error.message, vendor: "supabase_auth" }
          : { ok: true, vendor: "supabase_auth" };
      } else {
        const { error } = await db.auth.signInWithOtp({
          phone: identity,
          options: {
            channel: channel === "whatsapp" ? "whatsapp" : "sms",
            shouldCreateUser: mayCreate,
          },
        });
        sendResult = error
          ? { ok: false, error: error.message, vendor: "supabase_auth" }
          : { ok: true, vendor: "supabase_auth" };
      }
      await writeLog({
        channel: channel === "sms" ? "sms" : channel,
        vendor: "supabase_auth",
        direction: "outbound",
        status: sendResult.ok ? "sent" : "failed",
        to_identity: identity,
        subject: channel === "email" ? subject : null,
        body_preview: "Supabase Auth OTP",
        error: sendResult.error || null,
        meta: { purpose, source: "auth-otp-fallback", note: "No comm_providers row — add API key in Communications" },
      });
    }

    if (!sendResult.ok) {
      return json(
        {
          ok: false,
          error: sendResult.error || "Failed to send OTP",
          hint: provider
            ? "Check provider API key in Admin → Communications"
            : "Add an enabled email/SMS/WhatsApp provider in Communications, or enable Supabase Auth providers",
        },
        502,
      );
    }

    return json({
      ok: true,
      channel,
      identity,
      expires_in_sec: minutes * 60,
      via: sendResult.vendor || "provider",
      // Never return the code in production responses
    });
  }

  if (action === "verify") {
    const code = String(body.code || "").trim();
    if (!code) return json({ error: "code required" }, 400);

    // Try custom challenge first
    const { data: rows } = await db
      .from("auth_otp_challenges")
      .select("*")
      .eq("identity", identity)
      .eq("channel", channel)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1);

    const challenge = rows?.[0] as Record<string, unknown> | undefined;
    let verifiedCustom = false;

    if (challenge) {
      // A code is bound to the flow that asked for it. Without this, a code
      // obtained from the one flow allowed to create accounts (signup) could
      // be presented to a different flow, and the purpose checks below would
      // be reasoning about the wrong request.
      if (String(challenge.purpose || "login") !== purpose) {
        return json({ error: "That code was issued for a different request — start again." }, 400);
      }
      if (new Date(String(challenge.expires_at)).getTime() < Date.now()) {
        return json({ error: "OTP expired — request a new one" }, 400);
      }
      if (Number(challenge.attempts) >= Number(challenge.max_attempts || 5)) {
        return json({ error: "Too many attempts — request a new OTP" }, 429);
      }
      const [salt, expected] = String(challenge.code_hash).split(".");
      const actual = await sha256(`${salt}:${code}`);
      if (actual !== expected) {
        await db
          .from("auth_otp_challenges")
          .update({ attempts: Number(challenge.attempts) + 1 })
          .eq("id", challenge.id);
        // Fall through to Supabase Auth verify for dual-path
      } else {
        verifiedCustom = true;
        await db
          .from("auth_otp_challenges")
          .update({ consumed_at: new Date().toISOString() })
          .eq("id", challenge.id);
      }
    }

    if (verifiedCustom) {
      // The code was right. Whether that earns a session depends on whether an
      // account is behind this identity — proving you can read a mailbox is
      // not the same as being a member.
      const lookup = await lookupAccount(db, channel, identity);
      if (!lookup.ok) {
        return json({ error: "Could not check that account right now. Try again." }, 503);
      }
      if (!lookup.userId && !(await mayCreateAccount(db, purpose))) {
        // Same split as the send path: closed registration is only named to
        // someone actually trying to register.
        return json(
          { error: purpose === "signup" ? SIGNUP_CLOSED_MESSAGE : noAccountMessage(channel) },
          purpose === "signup" ? 403 : 404,
        );
      }

      // Find or (signup only) create the user, then issue a real session via
      // admin generateLink.
      if (channel === "email") {
        let userId: string | null = lookup.userId;
        if (!userId) {
          const { data: created, error: cErr } = await db.auth.admin.createUser({
            email: identity,
            email_confirm: true,
          });
          if (cErr || !created.user) {
            return json({ error: cErr?.message || "Could not create user" }, 500);
          }
          userId = created.user.id;
        }

        // Mint a real session server-side: generate a magic-link token, then redeem
        // it here so the client only needs setSession (no SMTP / second round-trip).
        const { data: linkData, error: lErr } = await db.auth.admin.generateLink({
          type: "magiclink",
          email: identity,
        });
        const hashedToken = linkData?.properties?.hashed_token;
        if (!lErr && hashedToken) {
          const { data: vData, error: vErr } = await db.auth.verifyOtp({
            token_hash: hashedToken,
            type: "email",
          });
          if (!vErr && vData.session) {
            return json({
              ok: true,
              verified: true,
              user_id: userId,
              session: {
                access_token: vData.session.access_token,
                refresh_token: vData.session.refresh_token,
              },
            });
          }
          // Couldn't mint here — hand the client what it needs to finish.
          return json({
            ok: true,
            verified: true,
            user_id: userId,
            email_otp: linkData?.properties?.email_otp,
            hashed_token: hashedToken,
          });
        }
        return json({
          ok: true,
          verified: true,
          user_id: userId,
          note: lErr?.message || "verified — complete session on client",
        });
      }

      // Phone path
      let userId: string | null = lookup.userId;
      if (!userId) {
        const { data: created, error: cErr } = await db.auth.admin.createUser({
          phone: identity,
          phone_confirm: true,
        });
        if (cErr || !created.user) {
          return json({ error: cErr?.message || "Could not create user" }, 500);
        }
        userId = created.user.id;
      }
      return json({ ok: true, verified: true, user_id: userId, phone: identity });
    }

    // Supabase Auth verify fallback. Same account rule: GoTrue's verifyOtp can
    // confirm and sign in a user, so it is not allowed to stand in for signup
    // on a flow that has no business registering anyone.
    if (!(await mayCreateAccount(db, purpose))) {
      const lookup = await lookupAccount(db, channel, identity);
      if (!lookup.ok) {
        return json({ error: "Could not check that account right now. Try again." }, 503);
      }
      if (!lookup.userId) {
        return json(
          { error: purpose === "signup" ? SIGNUP_CLOSED_MESSAGE : noAccountMessage(channel) },
          purpose === "signup" ? 403 : 404,
        );
      }
    }

    if (channel === "email") {
      const { data, error } = await db.auth.verifyOtp({
        email: identity,
        token: code,
        type: "email",
      });
      if (error) return json({ error: error.message }, 400);
      return json({
        ok: true,
        verified: true,
        session: data.session,
        user_id: data.user?.id,
      });
    }
    const { data, error } = await db.auth.verifyOtp({
      phone: identity,
      token: code,
      type: "sms",
    });
    if (error) return json({ error: error.message }, 400);
    return json({
      ok: true,
      verified: true,
      session: data.session,
      user_id: data.user?.id,
    });
  }

  /* change_password — Settings → Change password for a member who is ALREADY
     signed in. Different from forgot-password (verify → session → client
     updateUser) on purpose: here the code and the new password arrive in one
     request and the server sets the password itself, so a stolen session on
     its own cannot change the password — it also needs the mailbox.

     Guards: caller's JWT must be a real user; the code must have been issued
     to THAT user's email under purpose "reset"; the same expiry / 5-attempt
     cap as verify; the challenge is consumed on success (one-time). The code
     is never logged. */
  if (action === "change_password") {
    if (channel !== "email") return json({ error: "Email only" }, 400);
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const { data: who } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } };
    const me = who?.user;
    if (!me?.id || !me.email) return json({ error: "Sign in again to change your password." }, 401);
    if (normalizeIdentity("email", me.email) !== identity) {
      return json({ error: "The code must be sent to your own account email." }, 403);
    }
    if (purpose !== "reset") return json({ error: "Invalid purpose" }, 400);

    const code = String(body.code || "").trim();
    const password = String(body.password || "");
    if (!/^\d{6}$/.test(code)) return json({ error: "Enter the 6-digit code." }, 400);
    if (password.length < 8) return json({ error: "Password must be at least 8 characters" }, 400);

    const { data: rows } = await db
      .from("auth_otp_challenges")
      .select("*")
      .eq("identity", identity)
      .eq("channel", channel)
      .is("consumed_at", null)
      .order("created_at", { ascending: false })
      .limit(1);
    const challenge = rows?.[0] as Record<string, unknown> | undefined;

    let verified = false;
    if (challenge) {
      if (String(challenge.purpose || "login") !== purpose) {
        return json({ error: "That code was issued for a different request — start again." }, 400);
      }
      if (new Date(String(challenge.expires_at)).getTime() < Date.now()) {
        return json({ error: "OTP expired — request a new one" }, 400);
      }
      if (Number(challenge.attempts) >= Number(challenge.max_attempts || 5)) {
        return json({ error: "Too many attempts — request a new OTP" }, 429);
      }
      const [salt, expected] = String(challenge.code_hash).split(".");
      const actual = await sha256(`${salt}:${code}`);
      if (actual !== expected) {
        await db
          .from("auth_otp_challenges")
          .update({ attempts: Number(challenge.attempts) + 1 })
          .eq("id", challenge.id);
        return json({ error: "That code didn't work — check it or request a new one." }, 400);
      }
      verified = true;
      await db
        .from("auth_otp_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", challenge.id);
    } else {
      // No Communications provider: the code came from Supabase Auth's own OTP.
      const { error } = await db.auth.verifyOtp({ email: identity, token: code, type: "email" });
      if (error) return json({ error: "That code didn't work — check it or request a new one." }, 400);
      verified = true;
    }

    if (!verified) return json({ error: "Verification failed" }, 400);
    const { error: uErr } = await db.auth.admin.updateUserById(me.id, { password });
    if (uErr) return json({ error: uErr.message || "Could not update password" }, 400);
    return json({ ok: true, changed: true });
  }

  return json({ error: "Unknown action" }, 400);
});
