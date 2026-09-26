/* SMS delivery for Edge Functions.
 *
 * Same contract as _shared/email.ts: the caller passes a `comm_providers` row
 * and a rendered message; keys never come from the environment.
 *
 * India-specific reality worth knowing before reading the adapters: TRAI DLT
 * registration means most Indian routes will only deliver text that matches a
 * pre-approved template, and the sender ID must be registered too. A provider
 * that accepts the request can still drop the message downstream for a DLT
 * mismatch, which is why every adapter surfaces the vendor's own response text
 * rather than collapsing it to ok/failed.
 */

import { normalisePhone } from "./phone.ts";

export type SmsProviderRow = {
  id?: string;
  vendor?: unknown;
  api_key?: unknown;
  api_secret?: unknown;
  account_id?: unknown;
  from_identity?: unknown;
  base_url?: unknown;
  config?: unknown;
};

export type SmsMessage = {
  to: string;
  text: string;
  /** DLT / provider template id, when the route requires one. */
  templateId?: string;
};

export type SmsSendResult = {
  ok: boolean;
  vendor: string;
  error?: string;
  external_id?: string;
  to?: string;
};

const str = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

function cfg(provider: SmsProviderRow): Record<string, unknown> {
  return provider.config && typeof provider.config === "object"
    ? (provider.config as Record<string, unknown>)
    : {};
}

export async function sendSms(
  provider: SmsProviderRow,
  msg: SmsMessage,
): Promise<SmsSendResult> {
  const vendor = str(provider.vendor).toLowerCase();
  const key = str(provider.api_key);
  const secret = str(provider.api_secret);
  const account = str(provider.account_id);
  const sender = str(provider.from_identity);

  if (!key) return { ok: false, vendor, error: "Provider API key missing — add it in Communications" };

  const phone = normalisePhone(msg.to);
  if (!phone.ok) return { ok: false, vendor, error: `Unusable phone number "${msg.to}"` };

  const text = (msg.text || "").trim();
  if (!text) return { ok: false, vendor, error: "Empty message" };

  const templateId = msg.templateId || str(cfg(provider).template_id) || account;

  const fail = async (res: Response, label: string): Promise<SmsSendResult> => {
    const body = await res.text().catch(() => "");
    return { ok: false, vendor, to: phone.e164, error: `${label} ${res.status}: ${body.slice(0, 220)}` };
  };

  try {
    if (vendor === "msg91" || vendor === "msg91_sms") {
      /* MSG91's v5 flow endpoint is the DLT-compliant path: the template lives
         at MSG91 and this supplies the variables. Without a flow/template id
         there is nothing to send against, so say so rather than 400ing blind. */
      if (!templateId) {
        return { ok: false, vendor, error: "MSG91 needs a flow/template id (set it as Account ID)" };
      }
      const res = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: { authkey: key, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          template_id: templateId,
          short_url: "0",
          ...(sender ? { sender } : {}),
          recipients: [{ mobiles: phone.digits, message: text, text }],
        }),
      });
      if (!res.ok) return fail(res, "MSG91");
      const j = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
      if (j.type && j.type !== "success") {
        return { ok: false, vendor, to: phone.e164, error: `MSG91: ${j.message ?? j.type}` };
      }
      return { ok: true, vendor, to: phone.e164, external_id: str(j.message) || undefined };
    }

    if (vendor === "twilio" || vendor === "twilio_sms") {
      if (!account) return { ok: false, vendor, error: "Twilio needs the Account SID (Account ID)" };
      const auth = btoa(`${account}:${secret || key}`);
      const params = new URLSearchParams({ To: phone.e164, From: sender, Body: text });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(account)}/Messages.json`,
        {
          method: "POST",
          headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: params,
        },
      );
      if (!res.ok) return fail(res, "Twilio");
      const j = (await res.json().catch(() => ({}))) as { sid?: string };
      return { ok: true, vendor, to: phone.e164, external_id: j.sid };
    }

    if (vendor === "textlocal") {
      const params = new URLSearchParams({
        apikey: key,
        numbers: phone.digits,
        message: text,
        ...(sender ? { sender } : {}),
      });
      const res = await fetch("https://api.textlocal.in/send/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params,
      });
      if (!res.ok) return fail(res, "Textlocal");
      // Textlocal answers 200 with {"status":"failure","errors":[…]} on rejection.
      const j = (await res.json().catch(() => ({}))) as {
        status?: string;
        errors?: { message?: string }[];
        message_id?: string;
      };
      if (j.status !== "success") {
        return {
          ok: false,
          vendor,
          to: phone.e164,
          error: `Textlocal: ${j.errors?.[0]?.message ?? j.status ?? "rejected"}`,
        };
      }
      return { ok: true, vendor, to: phone.e164, external_id: j.message_id };
    }

    if (vendor === "fast2sms") {
      const params = new URLSearchParams({
        route: "q",
        message: text,
        numbers: phone.national,
        ...(sender ? { sender_id: sender } : {}),
      });
      const res = await fetch(`https://www.fast2sms.com/dev/bulkV2?${params}`, {
        method: "GET",
        headers: { authorization: key },
      });
      if (!res.ok) return fail(res, "Fast2SMS");
      const j = (await res.json().catch(() => ({}))) as { return?: boolean; message?: unknown };
      if (j.return !== true) {
        return { ok: false, vendor, to: phone.e164, error: `Fast2SMS: ${JSON.stringify(j.message ?? j).slice(0, 160)}` };
      }
      return { ok: true, vendor, to: phone.e164 };
    }

    if (vendor === "kaleyra") {
      if (!account) return { ok: false, vendor, error: "Kaleyra needs the SID (Account ID)" };
      const res = await fetch(
        `https://api.kaleyra.io/v1/${encodeURIComponent(account)}/messages`,
        {
          method: "POST",
          headers: { "api-key": key, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ to: phone.e164, sender, body: text, type: "TXN" }),
        },
      );
      if (!res.ok) return fail(res, "Kaleyra");
      const j = (await res.json().catch(() => ({}))) as { id?: string };
      return { ok: true, vendor, to: phone.e164, external_id: j.id };
    }

    return {
      ok: false,
      vendor,
      error: `SMS vendor "${vendor}" has no send adapter — use MSG91, Twilio, Textlocal, Fast2SMS or Kaleyra`,
    };
  } catch (e) {
    return { ok: false, vendor, to: phone.e164, error: e instanceof Error ? e.message : "Send failed" };
  }
}
