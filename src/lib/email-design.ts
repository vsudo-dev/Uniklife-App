/* ---------------------------------------------------------------------------
   Email design document → email-safe HTML.

   The studio edits a block document (`comm_templates.design`); this compiles it
   to the HTML that actually gets sent (`comm_templates.body_html`). The design
   is authoritative — every save recompiles — so there is one place to fix a
   rendering bug rather than one per saved template.

   Constraints this output has to survive, none of which apply to the app UI:
   Gmail strips <style> blocks and everything in <head>, Outlook renders through
   Word (no flexbox, no grid, no border-radius on <a>), and Yahoo drops CSS
   shorthand. So: tables for layout, inline styles only, and buttons built from
   a table cell rather than a padded anchor.
--------------------------------------------------------------------------- */

export type EmailBlockType =
  | "heading"
  | "text"
  | "button"
  | "image"
  | "divider"
  | "spacer"
  | "list"
  | "panel"
  | "otp"
  | "code";

export type EmailBlock = {
  id: string;
  type: EmailBlockType;
  /** heading / text / button label / panel body / otp code */
  text?: string;
  /** raw HTML for `code` blocks */
  html?: string;
  /** button + image link target */
  url?: string;
  src?: string;
  alt?: string;
  align?: "left" | "center" | "right";
  level?: 1 | 2 | 3;
  /** spacer height in px, image width in px */
  size?: number;
  variant?: "solid" | "outline";
  items?: string[];
  tone?: "brand" | "gold" | "muted" | "success" | "warning" | "danger";
};

export type EmailTheme = {
  brand: string;
  /**
   * The champagne-gold accent, used the way the site uses it: eyebrows, rules,
   * the edge of a highlighted panel. Never as a large fill and never as body
   * text — gold on white is around 3:1 at best, which fails for paragraphs.
   */
  gold: string;
  bg: string;
  card: string;
  ink: string;
  muted: string;
  font: string;
  width: number;
  radius: number;
  buttonRadius: number;
  logoUrl: string;
  logoWidth: number;
  showLogo: boolean;
  showFooter: boolean;
  footerNote: string;
  address: string;
  showUnsubscribe: boolean;
};

export type EmailDesign = {
  version: 1;
  theme: EmailTheme;
  blocks: EmailBlock[];
};

/**
 * Navy and gold, taken from `src/app/globals.css` (`--brand`, `--gold`) so
 * mail and site cannot drift into two different blues.
 *
 * `gold` is the light-theme value `#8a6a1f` rather than the brighter
 * `#d9be86`: email is composed on a light card, and the bright gold is the
 * dark-theme variant. `#8a6a1f` holds contrast on white where the other does
 * not — Gmail and Outlook do not honour `prefers-color-scheme` reliably, so
 * there is only one shot at legibility.
 */
export const DEFAULT_THEME: EmailTheme = {
  brand: "#14406e",
  gold: "#8a6a1f",
  bg: "#f5f3ee",
  card: "#ffffff",
  ink: "#151a23",
  muted: "#6b7280",
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  width: 600,
  radius: 20,
  buttonRadius: 12,
  logoUrl: "{{logo_url}}",
  logoWidth: 116,
  showLogo: true,
  showFooter: true,
  footerNote: "You are receiving this because you have a {{app_name}} account.",
  address: "{{app_name}} · India",
  showUnsubscribe: true,
};

const TONE_BG: Record<NonNullable<EmailBlock["tone"]>, { bg: string; border: string; ink: string }> = {
  brand: { bg: "#eef3f9", border: "#c3d4e6", ink: "#14406e" },
  gold: { bg: "#fbf6ea", border: "#e6d4a8", ink: "#6f5416" },
  muted: { bg: "#f6f7f9", border: "#e5e7eb", ink: "#374151" },
  success: { bg: "#ecfdf3", border: "#bbf0d2", ink: "#1c6b45" },
  warning: { bg: "#fffaeb", border: "#fde9b5", ink: "#8a5a08" },
  danger: { bg: "#fef2f2", border: "#fbd0d0", ink: "#a12626" },
};

let seq = 0;
export function blockId(): string {
  seq += 1;
  return `b${Date.now().toString(36)}${seq.toString(36)}`;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Inline formatting an admin can type in a plain textarea: **bold**, *italic*,
    [label](url) and single newlines. Everything else is escaped first, so a
    pasted `<script>` becomes text rather than markup. */
function inline(s: string): string {
  return escapeHtml(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" style="color:inherit;text-decoration:underline">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/\n/g, "<br />");
}

/**
 * A URL safe to put in href, allowlisted rather than blocklisted.
 *
 * Control characters are stripped before the scheme is tested: clients drop
 * NUL/TAB/CR/LF from inside a scheme before parsing, so "java\tscript:" would
 * otherwise pass a naive check and execute. Protocol-relative "//host" is
 * rejected too — it reads as a path but silently retargets another origin.
 * `{{merge_token}}` is allowed through because most links in a template are
 * one; the send-time renderer re-checks the substituted value.
 */
export function safeUrl(url: string | undefined): string {
  const raw = (url ?? "").trim();
  if (!raw) return "#";
  // eslint-disable-next-line no-control-regex
  const probe = raw.replace(/[\u0000-\u0020\u007F]/g, "");
  if (!probe || probe.startsWith("//")) return "#";
  if (/^\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(probe)) return escapeHtml(probe);
  if (/^(https?:|mailto:|tel:)/i.test(probe)) return escapeHtml(probe);
  if (/^[/#?]/.test(probe)) return escapeHtml(probe);
  return "#";
}

function renderBlock(b: EmailBlock, t: EmailTheme): string {
  const align = b.align ?? "left";

  switch (b.type) {
    case "heading": {
      const level = b.level ?? 2;
      const fs = level === 1 ? 27 : level === 2 ? 21 : 17;
      return `<tr><td align="${align}" style="padding:0 0 12px;font-family:${t.font};font-size:${fs}px;line-height:1.3;font-weight:700;color:${t.ink};letter-spacing:-0.02em;">${inline(b.text ?? "")}</td></tr>`;
    }

    case "text":
      return `<tr><td align="${align}" style="padding:0 0 14px;font-family:${t.font};font-size:15px;line-height:1.65;color:${t.ink};">${inline(b.text ?? "")}</td></tr>`;

    case "button": {
      const solid = (b.variant ?? "solid") === "solid";
      const bg = solid ? t.brand : t.card;
      const fg = solid ? "#ffffff" : t.brand;
      const border = solid ? t.brand : t.gold;
      return `<tr><td align="${align}" style="padding:6px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" bgcolor="${bg}" style="border-radius:${t.buttonRadius}px;border:1px solid ${border};">
<a href="${safeUrl(b.url)}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${t.font};font-size:15px;font-weight:600;line-height:1;color:${fg};text-decoration:none;border-radius:${t.buttonRadius}px;">${escapeHtml(b.text ?? "Open")}</a>
</td></tr></table></td></tr>`;
    }

    case "image": {
      const img = `<img src="${safeUrl(b.src)}" alt="${escapeHtml(b.alt ?? "")}" width="${b.size ?? 520}" style="display:block;border:0;outline:none;max-width:100%;height:auto;border-radius:12px;" />`;
      return `<tr><td align="${align}" style="padding:0 0 16px;">${b.url ? `<a href="${safeUrl(b.url)}" target="_blank">${img}</a>` : img}</td></tr>`;
    }

    case "divider":
      return `<tr><td style="padding:8px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #e8ebf1;font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>`;

    case "spacer":
      return `<tr><td style="font-size:0;line-height:0;height:${b.size ?? 16}px;">&nbsp;</td></tr>`;

    case "list": {
      const items = (b.items ?? []).filter((i) => i.trim());
      if (!items.length) return "";
      const lis = items
        .map(
          (i) =>
            `<tr><td valign="top" style="padding:0 10px 8px 0;font-family:${t.font};font-size:15px;line-height:1.6;color:${t.brand};">&#9679;</td><td style="padding:0 0 8px;font-family:${t.font};font-size:15px;line-height:1.6;color:${t.ink};">${inline(i)}</td></tr>`,
        )
        .join("");
      return `<tr><td style="padding:0 0 16px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${lis}</table></td></tr>`;
    }

    case "panel": {
      const c = TONE_BG[b.tone ?? "brand"];
      return `<tr><td style="padding:0 0 18px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;">
<tr><td style="background:${c.bg};border:1px solid ${c.border};border-radius:14px;padding:16px 18px;font-family:${t.font};font-size:14px;line-height:1.6;color:${c.ink};">${inline(b.text ?? "")}</td></tr>
</table></td></tr>`;
    }

    case "otp":
      return `<tr><td align="center" style="padding:4px 0 20px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr>
<td align="center" style="background:#fbf8f1;border:1px solid ${t.gold};border-radius:14px;padding:18px 30px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.32em;color:${t.ink};">${escapeHtml(b.text ?? "{{otp}}")}</td>
</tr></table></td></tr>`;

    case "code":
      /* Deliberate escape hatch: staff-authored raw HTML, passed through so
         hand-tuned vendor markup survives. Preview renders it in a sandboxed
         iframe, never in the admin's own document. */
      return `<tr><td style="padding:0 0 14px;font-family:${t.font};font-size:15px;line-height:1.65;color:${t.ink};">${b.html ?? ""}</td></tr>`;

    default:
      return "";
  }
}

/**
 * Compile a design document into a full HTML email.
 *
 * `previewText` becomes the hidden preheader — the grey line inboxes show after
 * the subject. Without it clients scrape the first visible text, which for a
 * logo-led template is the alt text.
 */
export function compileEmailDesign(design: EmailDesign, previewText = ""): string {
  const t = { ...DEFAULT_THEME, ...(design.theme ?? {}) };
  const blocks = (design.blocks ?? []).map((b) => renderBlock(b, t)).join("\n");

  const preheader = previewText.trim()
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;height:0;width:0;">${escapeHtml(previewText)}</div>`
    : "";

  const logo = t.showLogo
    ? `<tr><td align="left" style="padding:30px 32px 6px;"><img src="${safeUrl(t.logoUrl)}" width="${t.logoWidth}" alt="{{app_name}}" style="display:block;border:0;outline:none;max-width:${t.logoWidth}px;height:auto;" /></td></tr>`
    : "";

  const footer = t.showFooter
    ? `<tr><td style="padding:22px 32px 26px;background:#f7f8fb;border-top:1px solid #eceff5;font-family:${t.font};font-size:12px;line-height:1.7;color:${t.muted};">
${t.footerNote ? `<p style="margin:0 0 6px;">${inline(t.footerNote)}</p>` : ""}
${t.address ? `<p style="margin:0 0 6px;">${inline(t.address)}</p>` : ""}
${
  t.showUnsubscribe
    ? `<p style="margin:0;"><a href="{{preferences_url}}" style="color:${t.muted};text-decoration:underline;">Email preferences</a> &nbsp;·&nbsp; <a href="{{unsubscribe_url}}" style="color:${t.muted};text-decoration:underline;">Unsubscribe</a></p>`
    : ""
}
</td></tr>`
    : "";

  return `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="x-apple-disable-message-reformatting" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>{{app_name}}</title>
</head>
<body style="margin:0;padding:0;width:100%;background-color:${t.bg};-webkit-font-smoothing:antialiased;">
${preheader}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${t.bg};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="${t.width}" cellpadding="0" cellspacing="0" border="0" style="width:${t.width}px;max-width:100%;background-color:${t.card};border-radius:${t.radius}px;overflow:hidden;box-shadow:0 1px 3px rgba(16,24,40,0.06);">
${logo}
<tr><td style="padding:18px 32px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${blocks}
</table>
</td></tr>
${footer}
</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Plain-text fallback, generated from the same blocks so it never drifts from
    the HTML. Every send should carry one — text/plain-only clients and spam
    scoring both look for it. */
export function designToText(design: EmailDesign): string {
  const out: string[] = [];
  for (const b of design.blocks ?? []) {
    switch (b.type) {
      case "heading":
        out.push((b.text ?? "").toUpperCase(), "");
        break;
      case "text":
      case "panel":
        out.push(b.text ?? "", "");
        break;
      case "button":
        out.push(`${b.text ?? "Open"}: ${b.url ?? ""}`, "");
        break;
      case "list":
        out.push(...(b.items ?? []).map((i) => `- ${i}`), "");
        break;
      case "otp":
        out.push(b.text ?? "{{otp}}", "");
        break;
      case "code":
        out.push((b.html ?? "").replace(/<[^>]+>/g, "").trim(), "");
        break;
      case "divider":
        out.push("—", "");
        break;
      default:
        break;
    }
  }
  return out
    .join("\n")
    .replace(/\*\*/g, "")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Substitute {{tokens}}.
 *
 * `keepUnknown` is the difference between the two callers: the live preview
 * leaves an unresolved token visible so the admin can see it is unresolved,
 * while a real send blanks it — nobody should receive "Hi {{user_name}}".
 */
export function renderTemplate(
  source: string,
  vars: Record<string, string>,
  keepUnknown = false,
): string {
  return (source || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (whole, token: string) => {
    const v = vars[token];
    if (v == null || v === "") return keepUnknown ? whole : "";
    return v;
  });
}

export function emptyDesign(): EmailDesign {
  return {
    version: 1,
    theme: { ...DEFAULT_THEME },
    blocks: [
      { id: blockId(), type: "heading", text: "Hi {{user_first_name}},", level: 2 },
      { id: blockId(), type: "text", text: "Write your message here." },
      { id: blockId(), type: "button", text: "Open Uniklife", url: "{{app_url}}", variant: "solid" },
    ],
  };
}

/**
 * Events a member cannot opt out of — security, billing and legal mail.
 *
 * Used here only to pick the right FOOTER for a starter design: offering
 * "Unsubscribe" on a password reset is a promise that cannot be kept, since the
 * send path delivers those regardless of preference. The authoritative copy is
 * `comm_events.is_transactional` (migration 0141); this list only seeds new
 * designs, and the admin can flip the footer afterwards either way.
 */
export const TRANSACTIONAL_EVENTS = new Set([
  "otp_login",
  "email_verify",
  "password_reset",
  "password_changed",
  "new_device_login",
  "account_deleted",
  "subscription_started",
  "subscription_renewed",
  "subscription_cancelled",
  "subscription_expiring",
  "trial_ending",
  "payment_succeeded",
  "payment_failed",
  "invoice_receipt",
  "order_confirmed",
  "staff_invite",
]);

/** Starter block sets — what "New template" drops in once an event is chosen,
    so an admin never starts from an empty canvas for a standard email. */
export function starterDesign(eventKey: string): EmailDesign {
  const transactional = TRANSACTIONAL_EVENTS.has(eventKey);
  const theme: EmailTheme = {
    ...DEFAULT_THEME,
    showUnsubscribe: !transactional,
    footerNote: transactional
      ? "This is an automated message about your {{app_name}} account."
      : DEFAULT_THEME.footerNote,
  };
  const b = (block: Omit<EmailBlock, "id">): EmailBlock => ({ id: blockId(), ...block });

  const presets: Record<string, EmailBlock[]> = {
    welcome: [
      b({ type: "heading", text: "Welcome to {{app_name}}, {{user_first_name}} 👋", level: 1 }),
      b({ type: "text", text: "Your account is ready. {{app_name}} connects Indian businesses — find buyers, send quotes and grow your network in one place." }),
      b({ type: "button", text: "Complete your profile", url: "{{profile_url}}" }),
      b({ type: "list", items: ["Add your business and catalogue", "Answer RFQs from real buyers", "Join communities in your city"] }),
      b({ type: "text", text: "Need a hand? Just reply to this email — we read every one." }),
    ],
    follow_up: [
      b({ type: "heading", text: "Still there, {{user_first_name}}?", level: 1 }),
      b({ type: "text", text: "You signed up {{days_since_signup}} days ago but haven't set up your business yet. It takes about two minutes and it's what makes buyers find you." }),
      b({ type: "button", text: "Set up my business", url: "{{cta_url}}" }),
      b({ type: "panel", tone: "brand", text: "Businesses with a complete profile get **3× more enquiries** on {{app_name}}." }),
    ],
    password_reset: [
      b({ type: "heading", text: "Reset your password", level: 1 }),
      b({ type: "text", text: "Hi {{user_first_name}}, we received a request to reset the password for **{{user_email}}**. Choose a new one below." }),
      b({ type: "button", text: "Reset password", url: "{{reset_url}}" }),
      b({ type: "panel", tone: "warning", text: "This link expires in {{minutes}} minutes and can be used once. If you didn't ask for it, ignore this email — your password stays unchanged." }),
      b({ type: "text", text: "Requested from {{device}} · {{ip_address}}" }),
    ],
    email_verify: [
      b({ type: "heading", text: "Confirm your email", level: 1 }),
      b({ type: "text", text: "Hi {{user_first_name}}, confirm **{{user_email}}** to finish setting up your {{app_name}} account." }),
      b({ type: "button", text: "Verify email", url: "{{verify_url}}" }),
      b({ type: "text", text: "Or enter this code in the app:" }),
      b({ type: "otp", text: "{{otp}}" }),
    ],
    otp_login: [
      b({ type: "heading", text: "Your sign-in code", level: 1 }),
      b({ type: "text", text: "Use this code to sign in to {{app_name}}." }),
      b({ type: "otp", text: "{{otp}}" }),
      b({ type: "panel", tone: "muted", text: "The code expires in {{minutes}} minutes. Never share it — {{app_name}} will never ask you for it." }),
    ],
    subscription_started: [
      b({ type: "heading", text: "You're on {{plan_name}} 🎉", level: 1 }),
      b({ type: "text", text: "Thanks {{user_first_name}} — your {{plan_name}} plan is active and every feature is unlocked." }),
      b({ type: "panel", tone: "success", text: "**{{plan_name}}** · {{amount}} billed {{billing_cycle}}<br />Renews on {{renewal_date}}" }),
      b({ type: "button", text: "Manage subscription", url: "{{manage_url}}" }),
    ],
    subscription_expiring: [
      b({ type: "heading", text: "Your {{plan_name}} plan ends in {{days_left}} days", level: 1 }),
      b({ type: "text", text: "Hi {{user_first_name}}, your plan expires on **{{expiry_date}}**. Renew now to keep your listings, quotes and analytics running without a gap." }),
      b({ type: "button", text: "Renew {{plan_name}}", url: "{{renew_url}}" }),
    ],
    payment_succeeded: [
      b({ type: "heading", text: "Payment received", level: 1 }),
      b({ type: "text", text: "Thanks {{user_first_name}} — we've received your payment of **{{amount}}**." }),
      b({ type: "panel", tone: "muted", text: "Invoice {{invoice_no}} · {{payment_method}}<br />Paid on {{paid_at}}" }),
      b({ type: "button", text: "Download invoice", url: "{{invoice_url}}", variant: "outline" }),
    ],
    payment_failed: [
      b({ type: "heading", text: "We couldn't process your payment", level: 1 }),
      b({ type: "text", text: "Your payment of **{{amount}}** didn't go through. Reason given by the bank: {{failure_reason}}." }),
      b({ type: "button", text: "Retry payment", url: "{{retry_url}}" }),
    ],
    rfq_received: [
      b({ type: "heading", text: "New RFQ: {{rfq_title}}", level: 1 }),
      b({ type: "text", text: "**{{buyer_name}}** is looking for what you sell. Quote early — buyers usually pick from the first few responses." }),
      b({ type: "button", text: "View the RFQ", url: "{{rfq_url}}" }),
    ],
    staff_invite: [
      b({ type: "heading", text: "You've been invited to the {{app_name}} admin", level: 1 }),
      b({ type: "text", text: "You've been added as **{{role_name}}**. Sign in with {{user_email}} to get started." }),
      b({ type: "button", text: "Open the admin", url: "{{invite_url}}" }),
    ],
  };

  return { version: 1, theme, blocks: presets[eventKey] ?? emptyDesign().blocks };
}

/** Subject/preheader suggestions matching the starter designs. */
export const STARTER_SUBJECTS: Record<string, { subject: string; preview: string }> = {
  welcome: { subject: "Welcome to {{app_name}}, {{user_first_name}}", preview: "Your account is ready — here's how to get your first enquiry." },
  follow_up: { subject: "{{user_first_name}}, your business isn't listed yet", preview: "Two minutes to set up. That's what buyers search." },
  password_reset: { subject: "Reset your {{app_name}} password", preview: "This link expires in {{minutes}} minutes." },
  email_verify: { subject: "Confirm your email for {{app_name}}", preview: "One click to finish setting up your account." },
  otp_login: { subject: "Your {{app_name}} code: {{otp}}", preview: "Expires in {{minutes}} minutes." },
  subscription_started: { subject: "Your {{plan_name}} plan is active", preview: "Every feature unlocked. Renews {{renewal_date}}." },
  subscription_expiring: { subject: "{{plan_name}} ends in {{days_left}} days", preview: "Renew to keep your listings live." },
  payment_succeeded: { subject: "Payment received — {{amount}}", preview: "Invoice {{invoice_no}} is ready." },
  payment_failed: { subject: "Action needed: payment failed", preview: "Retry to keep your plan active." },
  rfq_received: { subject: "New RFQ from {{buyer_name}}", preview: "{{rfq_title}} — quote before the buyer picks." },
  staff_invite: { subject: "You've been invited to the {{app_name}} admin", preview: "Role: {{role_name}}." },
};
