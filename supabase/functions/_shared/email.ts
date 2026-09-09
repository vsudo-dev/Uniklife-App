/* Shared transactional email send for Edge Functions.

   Providers and their keys live in comm_providers (Admin → Communications);
   nothing here reads an API key from the environment. Callers pass the provider
   row and a rendered message — resolving the template is the caller's job,
   because auth-otp resolves by key while the studio sends unsaved edits. */

export type EmailProviderRow = {
  id?: string;
  vendor?: unknown;
  api_key?: unknown;
  api_secret?: unknown;
  account_id?: unknown;
  from_identity?: unknown;
  base_url?: unknown;
};

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  fromName?: string;
  replyTo?: string;
};

export type EmailSendResult = {
  ok: boolean;
  vendor: string;
  error?: string;
  external_id?: string;
};

const str = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

/** Split "Name <a@b.com>" or a bare address into its parts, so a caller-supplied
    display name can override the provider's without losing the address. */
function splitFrom(identity: string, overrideName?: string) {
  const m = identity.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  const email = (m ? m[2] : identity).trim();
  const name = (overrideName || (m ? m[1] : "") || "").trim();
  return { email, name };
}

/* -------------------------------- rendering ------------------------------- */

const HTML_ESCAPE: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtmlValue = (v: string) => v.replace(/[&<>"']/g, (c) => HTML_ESCAPE[c]);

/**
 * Strip every character a URL parser ignores before deciding what a value is.
 *
 * Browsers and email clients drop NUL, TAB, LF, CR and the other C0 controls
 * from inside a scheme before parsing it, so "java\tscript:alert(1)" is simply
 * "javascript:". A scheme test that does not normalise first is decoration —
 * six variants of that trick sailed straight through a blocklist that only
 * tolerated whitespace on either side of the scheme.
 */
function normaliseUrl(raw: string): string {
  // deno-lint-ignore no-control-regex
  return raw.replace(/[\u0000-\u0020\u007F]/g, "");
}

const DANGEROUS_SCHEME = /^(?:javascript|vbscript|data):/i;

/**
 * Sanitise a merge value that is about to land in href="…" or src="…".
 *
 * Allowlisted, not blocklisted: anything that is not recognisably a safe
 * absolute URL or a same-site path becomes empty. Protocol-relative "//host"
 * is rejected as well — it silently retargets the link at another origin,
 * which is a phishing vector even though it executes nothing.
 */
function sanitiseUrlValue(raw: string): string {
  const url = normaliseUrl(raw);
  if (!url) return "";
  if (url.startsWith("//")) return "";
  if (/^(?:https?:|mailto:|tel:)/i.test(url)) return url;
  if (/^[/#?]/.test(url)) return url;
  return "";
}

/** Substitute {{token}} into PLAIN TEXT (subject lines, text/plain bodies).
    Unknown tokens collapse to empty — a real recipient should never see
    "Hi {{user_name}}". CR/LF are flattened so a value cannot inject a header
    line into the subject. */
export function renderText(source: string, vars: Record<string, string>): string {
  return (source || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, token: string) =>
    (vars[token] ?? "").replace(/[\r\n]+/g, " "),
  );
}

/**
 * Substitute {{token}} into HTML, escaping every value and allowlisting the
 * ones that land in a link.
 *
 * The design compiler escapes what an ADMIN types, but merge values are runtime
 * data and most of them are member-controlled — a display name, a business
 * name, an RFQ title. Substituting those raw meant a member could put
 * `<a href="http://evil">Click here</a>` in their business name and have it
 * injected into an email a different member receives, or close the quote in
 * `href="{{reset_url}}"` and add their own attributes.
 *
 * Position matters, so this is context-aware. A token sitting immediately
 * inside href="…" / src="…" (either quote style — raw-HTML blocks are
 * hand-written) is run through the URL allowlist; everywhere else, escaping the
 * five HTML-significant characters is enough, since a value can then never open
 * a tag or an attribute. The scheme blocklist still applies off-attribute as a
 * backstop for link shapes this regex does not model.
 */
export function renderHtml(source: string, vars: Record<string, string>): string {
  return (source || "").replace(
    /((?:href|src)\s*=\s*["'])?\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/gi,
    (_m, prefix: string | undefined, token: string) => {
      const raw = vars[token] ?? "";
      if (prefix) return prefix + escapeHtmlValue(sanitiseUrlValue(raw));
      if (DANGEROUS_SCHEME.test(normaliseUrl(raw))) return "";
      return escapeHtmlValue(raw);
    },
  );
}

/** @deprecated Ambiguous about context — use renderText or renderHtml. */
export const render = renderText;

/* ---------------------------------- send ---------------------------------- */

export async function sendEmail(
  provider: EmailProviderRow,
  msg: EmailMessage,
): Promise<EmailSendResult> {
  const vendor = str(provider.vendor).toLowerCase();
  const key = str(provider.api_key);
  const identity = str(provider.from_identity);
  const { email: fromEmail, name: fromName } = splitFrom(identity, msg.fromName);

  if (!key) {
    return { ok: false, vendor, error: "Provider API key missing — add it in Communications" };
  }
  if (!fromEmail) {
    return { ok: false, vendor, error: "Provider has no From address — set it in Communications" };
  }
  if (!msg.to.includes("@")) return { ok: false, vendor, error: "Invalid recipient address" };

  const subject = msg.subject || "(no subject)";
  const html = msg.html || `<p>${msg.text}</p>`;
  const text = msg.text || "";

  const fail = async (res: Response, label: string): Promise<EmailSendResult> => {
    const body = await res.text().catch(() => "");
    return { ok: false, vendor, error: `${label} ${res.status}: ${body.slice(0, 220)}` };
  };

  try {
    if (vendor === "resend") {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
          to: [msg.to],
          subject,
          html,
          text,
          ...(msg.replyTo ? { reply_to: [msg.replyTo] } : {}),
        }),
      });
      if (!res.ok) return fail(res, "Resend");
      const j = (await res.json().catch(() => ({}))) as { id?: string };
      return { ok: true, vendor, external_id: j.id };
    }

    if (vendor === "sendgrid") {
      const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: msg.to }] }],
          from: { email: fromEmail, ...(fromName ? { name: fromName } : {}) },
          ...(msg.replyTo ? { reply_to: { email: msg.replyTo } } : {}),
          subject,
          content: [
            { type: "text/plain", value: text || " " },
            { type: "text/html", value: html },
          ],
        }),
      });
      if (!res.ok) return fail(res, "SendGrid");
      return { ok: true, vendor, external_id: res.headers.get("x-message-id") ?? undefined };
    }

    if (vendor === "brevo") {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          sender: { email: fromEmail, name: fromName || "Uniklife" },
          to: [{ email: msg.to }],
          ...(msg.replyTo ? { replyTo: { email: msg.replyTo } } : {}),
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
      if (!res.ok) return fail(res, "Brevo");
      const j = (await res.json().catch(() => ({}))) as { messageId?: string };
      return { ok: true, vendor, external_id: j.messageId };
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
          from: { email: fromEmail, name: fromName || "Uniklife" },
          to: [{ email: msg.to }],
          ...(msg.replyTo ? { reply_to: { email: msg.replyTo } } : {}),
          subject,
          html,
          text,
        }),
      });
      // MailerSend answers 202 Accepted on success.
      if (!res.ok) return fail(res, "MailerSend");
      return { ok: true, vendor, external_id: res.headers.get("x-message-id") ?? undefined };
    }

    if (vendor === "postmark") {
      const res = await fetch("https://api.postmarkapp.com/email", {
        method: "POST",
        headers: {
          "X-Postmark-Server-Token": key,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          From: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
          To: msg.to,
          ...(msg.replyTo ? { ReplyTo: msg.replyTo } : {}),
          Subject: subject,
          HtmlBody: html,
          TextBody: text,
          MessageStream: "outbound",
        }),
      });
      if (!res.ok) return fail(res, "Postmark");
      const j = (await res.json().catch(() => ({}))) as { MessageID?: string };
      return { ok: true, vendor, external_id: j.MessageID };
    }

    return {
      ok: false,
      vendor,
      error: `Email vendor "${vendor}" has no send adapter yet — use Resend, SendGrid, Brevo, MailerSend or Postmark`,
    };
  } catch (e) {
    return { ok: false, vendor, error: e instanceof Error ? e.message : "Send failed" };
  }
}
