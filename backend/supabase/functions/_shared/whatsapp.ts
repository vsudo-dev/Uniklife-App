/* WhatsApp delivery for Edge Functions.
 *
 * THE CONSTRAINT THAT SHAPES THIS FILE: WhatsApp does not let a business send
 * arbitrary text. A business-initiated message must use a template Meta has
 * approved in advance; free-form text is only delivered inside the 24-hour
 * window after the user's last message. A notification fan-out is almost always
 * business-initiated, so the template path is the real one and free-form is the
 * exception.
 *
 * So `templateName` (from comm_templates.provider_tpl_id) is what makes a send
 * work. Without it the adapters still attempt free-form — correct inside the
 * service window, and the vendor's own rejection is surfaced verbatim rather
 * than reported as a generic failure, because "outside 24h window" and "bad
 * credentials" need different fixes.
 */

import { normalisePhone } from "./phone.ts";

export type WaProviderRow = {
  id?: string;
  vendor?: unknown;
  api_key?: unknown;
  api_secret?: unknown;
  account_id?: unknown;
  from_identity?: unknown;
  base_url?: unknown;
  config?: unknown;
};

export type WaMessage = {
  to: string;
  text: string;
  /** Approved template name. Required for business-initiated messages. */
  templateName?: string;
  /** Ordered body variables for the template. */
  params?: string[];
  /** Template language, e.g. "en" or "en_US". */
  language?: string;
};

export type WaSendResult = {
  ok: boolean;
  vendor: string;
  error?: string;
  external_id?: string;
  to?: string;
  /** True when the message went as an approved template rather than free-form. */
  templated?: boolean;
};

const str = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

function cfg(provider: WaProviderRow): Record<string, unknown> {
  return provider.config && typeof provider.config === "object"
    ? (provider.config as Record<string, unknown>)
    : {};
}

export async function sendWhatsApp(
  provider: WaProviderRow,
  msg: WaMessage,
): Promise<WaSendResult> {
  const vendor = str(provider.vendor).toLowerCase();
  const key = str(provider.api_key);
  const secret = str(provider.api_secret);
  const account = str(provider.account_id);
  const from = str(provider.from_identity);
  const lang = msg.language || str(cfg(provider).language, "en");

  if (!key) return { ok: false, vendor, error: "Provider API key missing — add it in Communications" };

  const phone = normalisePhone(msg.to);
  if (!phone.ok) return { ok: false, vendor, error: `Unusable phone number "${msg.to}"` };

  const text = (msg.text || "").trim();
  const tpl = (msg.templateName || "").trim();
  const params = (msg.params ?? []).map((p) => String(p));
  const templated = !!tpl;

  const fail = async (res: Response, label: string): Promise<WaSendResult> => {
    const body = await res.text().catch(() => "");
    return {
      ok: false,
      vendor,
      to: phone.e164,
      templated,
      error: `${label} ${res.status}: ${body.slice(0, 240)}`,
    };
  };

  try {
    if (vendor === "aisensy") {
      /* AiSensy's campaign API is template-only by design — it addresses an
         approved campaign by name, so there is no free-form path at all. */
      if (!tpl && !account) {
        return {
          ok: false,
          vendor,
          templated,
          error: "AiSensy sends approved campaigns only — set the campaign name on the template (Provider template ID) or as Account ID",
        };
      }
      const res = await fetch("https://backend.aisensy.com/campaign/t1/api/v2", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: key,
          campaignName: tpl || account,
          destination: phone.e164,
          userName: str(cfg(provider).user_name, "Uniklife"),
          templateParams: params.length ? params : text ? [text] : [],
        }),
      });
      if (!res.ok) return fail(res, "AiSensy");
      const j = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string };
      if (j.success === false) {
        return { ok: false, vendor, to: phone.e164, templated: true, error: `AiSensy: ${j.message ?? "rejected"}` };
      }
      return { ok: true, vendor, to: phone.e164, templated: true };
    }

    if (vendor === "interakt") {
      const res = await fetch("https://api.interakt.ai/v1/public/message/", {
        method: "POST",
        headers: { Authorization: `Basic ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          countryCode: `+${phone.digits.slice(0, phone.digits.length - 10)}`,
          phoneNumber: phone.national,
          ...(templated
            ? {
                type: "Template",
                template: { name: tpl, languageCode: lang, bodyValues: params },
              }
            : { type: "Text", data: { message: text } }),
        }),
      });
      if (!res.ok) return fail(res, "Interakt");
      const j = (await res.json().catch(() => ({}))) as { result?: boolean; id?: string; message?: string };
      if (j.result === false) {
        return { ok: false, vendor, to: phone.e164, templated, error: `Interakt: ${j.message ?? "rejected"}` };
      }
      return { ok: true, vendor, to: phone.e164, templated, external_id: j.id };
    }

    if (vendor === "msg91") {
      const res = await fetch("https://api.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/", {
        method: "POST",
        headers: { authkey: key, "Content-Type": "application/json" },
        body: JSON.stringify({
          integrated_number: from,
          content_type: templated ? "template" : "text",
          payload: {
            messaging_product: "whatsapp",
            type: templated ? "template" : "text",
            ...(templated
              ? {
                  template: {
                    name: tpl,
                    language: { code: lang, policy: "deterministic" },
                    ...(params.length
                      ? {
                          components: [
                            { type: "body", parameters: params.map((p) => ({ type: "text", text: p })) },
                          ],
                        }
                      : {}),
                  },
                }
              : { text: { body: text } }),
            to_and_components: [{ to: [phone.digits], components: {} }],
          },
        }),
      });
      if (!res.ok) return fail(res, "MSG91 WhatsApp");
      const j = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
      if (j.type && j.type !== "success") {
        return { ok: false, vendor, to: phone.e164, templated, error: `MSG91: ${j.message ?? j.type}` };
      }
      return { ok: true, vendor, to: phone.e164, templated };
    }

    if (vendor === "gupshup") {
      if (!account) return { ok: false, vendor, error: "Gupshup needs the app name (Account ID)" };
      const params_ = new URLSearchParams({
        channel: "whatsapp",
        source: from,
        destination: phone.digits,
        "src.name": account,
        message: templated
          ? JSON.stringify({ type: "text", text })
          : JSON.stringify({ type: "text", text }),
      });
      const res = await fetch("https://api.gupshup.io/wa/api/v1/msg", {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/x-www-form-urlencoded" },
        body: params_,
      });
      if (!res.ok) return fail(res, "Gupshup");
      const j = (await res.json().catch(() => ({}))) as { status?: string; messageId?: string };
      if (j.status && j.status !== "submitted") {
        return { ok: false, vendor, to: phone.e164, templated, error: `Gupshup: ${j.status}` };
      }
      return { ok: true, vendor, to: phone.e164, templated, external_id: j.messageId };
    }

    if (vendor === "twilio_wa" || vendor === "twilio") {
      if (!account) return { ok: false, vendor, error: "Twilio needs the Account SID (Account ID)" };
      const auth = btoa(`${account}:${secret || key}`);
      const fromWa = from.startsWith("whatsapp:") ? from : `whatsapp:${normalisePhone(from).e164}`;
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(account)}/Messages.json`,
        {
          method: "POST",
          headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ To: `whatsapp:${phone.e164}`, From: fromWa, Body: text }),
        },
      );
      if (!res.ok) return fail(res, "Twilio WhatsApp");
      const j = (await res.json().catch(() => ({}))) as { sid?: string };
      return { ok: true, vendor, to: phone.e164, templated: false, external_id: j.sid };
    }

    return {
      ok: false,
      vendor,
      error: `WhatsApp vendor "${vendor}" has no send adapter — use AiSensy, Interakt, MSG91, Gupshup or Twilio`,
    };
  } catch (e) {
    return { ok: false, vendor, to: phone.e164, templated, error: e instanceof Error ? e.message : "Send failed" };
  }
}
