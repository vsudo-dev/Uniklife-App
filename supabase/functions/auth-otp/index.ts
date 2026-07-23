/* auth-otp — real OTP via Communications providers + templates.
   POST {
     action: "send" | "verify",
     channel: "email" | "sms" | "whatsapp",
     identity: string,   // email or phone
     code?: string,      // verify only
     purpose?: "login" | "signup" | "link" | "verify"
   }

   When a default enabled provider exists for the channel, OTP is delivered
   with the auth.otp.* template. API keys stay in comm_providers (Communications).
   Falls back to Supabase Auth OTP if no provider is configured.
*/

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";

const svc = () =>
  createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

type Channel = "email" | "sms" | "whatsapp";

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
  const from = String(provider.from_identity || "");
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
            from: from || "Unikbiz <onboarding@resend.dev>",
            to: [to],
            subject: subject || "Your Unikbiz code",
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
            from: { email: from || "noreply@unikbiz.com" },
            subject: subject || "Your Unikbiz code",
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
            sender: { email: from || "noreply@unikbiz.com", name: "Unikbiz" },
            to: [{ email: to }],
            subject: subject || "Your Unikbiz code",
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
            from: { email: from || "no-reply@unikbiz.com", name: "Unikbiz" },
            to: [{ email: to }],
            subject: subject || "Your Unikbiz code",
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
    purpose?: string;
  };

  const action = body.action || "send";
  const channel = (body.channel || "email") as Channel;
  if (!["email", "sms", "whatsapp"].includes(channel)) {
    return json({ error: "Invalid channel" }, 400);
  }
  if (!body.identity?.trim()) return json({ error: "identity required" }, 400);

  const identity = normalizeIdentity(channel, body.identity);
  const purpose = body.purpose || "login";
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
    const vars = { otp: code, app_name: "Unikbiz", minutes: String(minutes) };
    const subject = render(String(tpl?.subject || "Your Unikbiz code: {{otp}}"), vars);
    const bodyText = render(
      String(tpl?.body_text || "Your Unikbiz code is {{otp}}. Valid {{minutes}} min."),
      vars,
    );
    const bodyHtml = render(
      String(tpl?.body_html || `<p>Your code is <strong>{{otp}}</strong></p>`),
      vars,
    );

    const provider = await loadDefaultProvider(channel);
    let sendResult: { ok: boolean; error?: string; vendor?: string };

    if (provider) {
      sendResult = await sendViaProvider(provider, channel, identity, subject, bodyText, bodyHtml);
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
        body_preview: bodyText.slice(0, 120),
        error: sendResult.error || null,
        meta: { purpose, source: "auth-otp" },
      });
    } else {
      // Fallback: Supabase Auth native OTP (uses Supabase email/phone config)
      if (channel === "email") {
        const { error } = await db.auth.signInWithOtp({
          email: identity,
          options: { shouldCreateUser: true },
        });
        sendResult = error
          ? { ok: false, error: error.message, vendor: "supabase_auth" }
          : { ok: true, vendor: "supabase_auth" };
      } else {
        const { error } = await db.auth.signInWithOtp({
          phone: identity,
          options: {
            channel: channel === "whatsapp" ? "whatsapp" : "sms",
            shouldCreateUser: true,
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
      // Create or find user and issue a real session via admin generateLink.
      if (channel === "email") {
        let userId: string | null = null;
        const { data: usersPage } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
        const found = usersPage?.users?.find((u) => u.email?.toLowerCase() === identity);
        if (found) userId = found.id;
        else {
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
      const { data: usersPage } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
      let userId: string | null =
        usersPage?.users?.find((u) => u.phone === identity || u.phone === identity.replace("+", ""))?.id ||
        null;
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

    // Supabase Auth verify fallback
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

  return json({ error: "Unknown action" }, 400);
});
