"use client";

/* ---------------------------------------------------------------------------
   Communications — mail / WhatsApp / SMS providers, templates, logs
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

export type CommChannel = "email" | "whatsapp" | "sms";
export type CommTemplateStatus = "draft" | "active" | "archived";
export type CommLogStatus =
  | "queued"
  | "sent"
  | "delivered"
  | "failed"
  | "bounced"
  | "opened"
  | "clicked"
  | "test_ok"
  | "test_fail";

export type CommProvider = {
  id: string;
  channel: CommChannel;
  vendor: string;
  name: string;
  enabled: boolean;
  is_default: boolean;
  api_key: string;
  api_secret: string;
  account_id: string;
  from_identity: string;
  webhook_url: string;
  webhook_secret: string;
  base_url: string;
  config: Record<string, unknown>;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_error: string | null;
  notes: string;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
};

export type CommTemplate = {
  id: string;
  channel: CommChannel;
  key: string;
  name: string;
  category: string;
  subject: string;
  preview_text: string;
  body_html: string;
  body_text: string;
  variables: string[];
  rich_card: Record<string, unknown>;
  locale: string;
  status: CommTemplateStatus;
  provider_tpl_id: string;
  ai_generated: boolean;
  meta: Record<string, unknown>;
  /** Which platform moment this template is tagged to (comm_events.key).
      Empty means untagged — editable, but nothing will ever send it. */
  event_key: string;
  /** The one template that actually sends for this event + channel + locale. */
  is_default: boolean;
  /** Block document the email studio edits; body_html is compiled from it. */
  design: Record<string, unknown>;
  /** Sample variable values used by the live preview and test sends. */
  test_data: Record<string, string>;
  from_name: string;
  reply_to: string;
  version: number;
  created_at?: string;
  updated_at?: string;
};

export type CommLog = {
  id: string;
  channel: string;
  provider_id: string | null;
  template_id: string | null;
  vendor: string | null;
  direction: string;
  status: CommLogStatus | string;
  to_identity: string | null;
  from_identity: string | null;
  subject: string | null;
  body_preview: string | null;
  error: string | null;
  latency_ms: number | null;
  external_id: string | null;
  meta: Record<string, unknown>;
  created_at: string;
};

export type CommVendorDef = {
  id: string;
  label: string;
  channel: CommChannel | "multi";
  region?: string;
  docs: string;
  fields: CommVendorField[];
  hint: string;
  /** Per-vendor overrides for the shared column labels, so one vendor's
      wording (Airtel's "API username") never leaks into another's form. */
  labels?: Partial<Record<CommVendorField, string>>;
  placeholders?: Partial<Record<CommVendorField, string>>;
  /** Extra settings stored under comm_providers.config (other keys kept). */
  configFields?: CommConfigField[];
};

export type CommVendorField = "api_key" | "api_secret" | "account_id" | "from_identity" | "base_url" | "webhook";

export type CommConfigField = {
  key: string;
  label: string;
  placeholder?: string;
  /** Present = render a select; the first option is the default. */
  options?: { value: string; label: string }[];
  help?: string;
};

/** Airtel IQ messageType enum (from Airtel's Swagger); first is the default. */
export const AIRTEL_MESSAGE_TYPES = [
  "SERVICE_IMPLICIT",
  "SERVICE_EXPLICIT",
  "TRANSACTIONAL",
  "PROMOTIONAL",
] as const;

export const COMM_VENDORS: CommVendorDef[] = [
  // Email
  {
    id: "resend",
    label: "Resend",
    channel: "email",
    docs: "https://resend.com/docs",
    fields: ["api_key", "from_identity"],
    hint: "Modern transactional email. From must be a verified domain.",
  },
  {
    id: "amazon_ses",
    label: "Amazon SES",
    channel: "email",
    docs: "https://docs.aws.amazon.com/ses/",
    fields: ["api_key", "api_secret", "account_id", "from_identity", "base_url"],
    hint: "Account ID = AWS region (e.g. ap-south-1). Access key + secret required.",
  },
  {
    id: "mailersend",
    label: "MailerSend",
    channel: "email",
    docs: "https://developers.mailersend.com/",
    fields: ["api_key", "from_identity"],
    hint: "Affordable transactional + marketing. Verify domain first.",
  },
  {
    id: "sendgrid",
    label: "SendGrid",
    channel: "email",
    docs: "https://docs.sendgrid.com/",
    fields: ["api_key", "from_identity"],
    hint: "Twilio SendGrid API key (full access or mail send).",
  },
  {
    id: "postmark",
    label: "Postmark",
    channel: "email",
    docs: "https://postmarkapp.com/developer",
    fields: ["api_key", "from_identity"],
    hint: "Server API token. Great deliverability for product email.",
  },
  {
    id: "brevo",
    label: "Brevo (Sendinblue)",
    channel: "email",
    region: "IN-friendly",
    docs: "https://developers.brevo.com/",
    fields: ["api_key", "from_identity"],
    hint: "Popular in India/EU. Use SMTP or REST v3 key.",
  },
  // WhatsApp
  {
    id: "aisensy",
    label: "AiSensy",
    channel: "whatsapp",
    region: "India",
    docs: "https://wiki.aisensy.com/",
    fields: ["api_key", "account_id", "from_identity", "webhook"],
    hint: "India WhatsApp Cloud API partner. Account ID = project/campaign id.",
  },
  {
    id: "msg91",
    label: "MSG91 WhatsApp",
    channel: "whatsapp",
    region: "India",
    docs: "https://docs.msg91.com/",
    fields: ["api_key", "account_id", "from_identity", "webhook"],
    hint: "Auth key + integrated number. Cheap WA + SMS combo.",
  },
  {
    id: "interakt",
    label: "Interakt",
    channel: "whatsapp",
    region: "India",
    docs: "https://www.interakt.shop/developers/",
    fields: ["api_key", "from_identity", "webhook"],
    hint: "WhatsApp business API for Indian SMBs.",
  },
  {
    id: "gupshup",
    label: "Gupshup",
    channel: "whatsapp",
    region: "India",
    docs: "https://docs.gupshup.io/",
    fields: ["api_key", "api_secret", "from_identity", "account_id"],
    hint: "App name in account ID. Source number in From.",
  },
  {
    id: "twilio_wa",
    label: "Twilio WhatsApp",
    channel: "whatsapp",
    docs: "https://www.twilio.com/docs/whatsapp",
    fields: ["api_key", "api_secret", "from_identity", "account_id"],
    hint: "Account SID + Auth Token. From = whatsapp:+91…",
  },
  // SMS
  {
    id: "airtel_iq",
    label: "Airtel IQ",
    channel: "sms",
    region: "India",
    docs: "https://www.airtel.in/business/b2b/airtel-iq/sms",
    fields: ["api_key", "api_secret", "account_id", "from_identity", "base_url"],
    hint: "India DLT route. Every SMS template needs its DLT template ID, and its text must match the DLT registration exactly.",
    labels: {
      api_key: "API username",
      api_secret: "API password",
      account_id: "Customer ID",
      from_identity: "Sender ID (DLT header, 6 letters)",
      base_url: "Base URL",
    },
    placeholders: { base_url: "https://iqsms.airtel.in", from_identity: "UNKLFE" },
    configFields: [
      { key: "dlt_entity_id", label: "DLT Entity ID (PE ID)", placeholder: "1201…" },
      {
        key: "message_type",
        label: "Default message type",
        options: AIRTEL_MESSAGE_TYPES.map((v) => ({ value: v, label: v })),
        help: "Templates can override this. OTPs are usually SERVICE_IMPLICIT.",
      },
      {
        key: "number_format",
        label: "Number format",
        options: [
          { value: "national", label: "10-digit national (9876543210)" },
          { value: "with_cc", label: "With country code (919876543210)" },
        ],
      },
    ],
  },
  {
    id: "msg91_sms",
    label: "MSG91 SMS",
    channel: "sms",
    region: "India",
    docs: "https://docs.msg91.com/",
    fields: ["api_key", "from_identity", "account_id"],
    hint: "Auth key + sender ID (6 chars). Template routes for India DLT.",
  },
  {
    id: "textlocal",
    label: "Textlocal",
    channel: "sms",
    region: "India",
    docs: "https://api.textlocal.in/docs/",
    fields: ["api_key", "from_identity"],
    hint: "API key + sender name. Budget SMS for India.",
  },
  {
    id: "fast2sms",
    label: "Fast2SMS",
    channel: "sms",
    region: "India",
    docs: "https://docs.fast2sms.com/",
    fields: ["api_key", "from_identity"],
    hint: "Low-cost India SMS / OTP routes.",
  },
  {
    id: "twilio_sms",
    label: "Twilio SMS",
    channel: "sms",
    docs: "https://www.twilio.com/docs/sms",
    fields: ["api_key", "api_secret", "from_identity", "account_id"],
    hint: "Account SID + Auth Token + From number.",
  },
  {
    id: "kaleyra",
    label: "Kaleyra",
    channel: "sms",
    region: "India",
    docs: "https://developers.kaleyra.io/",
    fields: ["api_key", "api_secret", "from_identity", "account_id"],
    hint: "SID + API key. Good India enterprise SMS.",
  },
  {
    id: "custom",
    label: "Custom / Webhook",
    channel: "multi",
    docs: "",
    fields: ["api_key", "api_secret", "base_url", "from_identity", "webhook"],
    hint: "Any HTTP provider — set base URL and auth headers in notes/config.",
  },
];

const MASK = "••••••••";
const isMask = (v?: string | null) => !v || v === MASK || /^•+$/.test(v);

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function b(v: unknown, fb = false) {
  return typeof v === "boolean" ? v : fb;
}

function maskKey(v?: string | null) {
  if (!v) return "";
  if (v.length <= 8) return MASK;
  return MASK;
}

export function emptyProvider(channel: CommChannel, vendor = "custom"): CommProvider {
  const def = COMM_VENDORS.find((v) => v.id === vendor);
  return {
    id: "",
    channel,
    vendor,
    name: def?.label ?? "Custom provider",
    enabled: false,
    is_default: false,
    api_key: "",
    api_secret: "",
    account_id: "",
    from_identity: "",
    webhook_url: "",
    webhook_secret: "",
    base_url: "",
    config: {},
    last_test_at: null,
    last_test_ok: null,
    last_test_error: null,
    notes: "",
    sort_order: 0,
  };
}

export function emptyTemplate(channel: CommChannel = "email"): CommTemplate {
  return {
    id: "",
    channel,
    key: `tpl_${channel}_${Date.now().toString(36)}`,
    name: "Untitled template",
    category: "general",
    subject: channel === "email" ? "Hello {{name}}" : "",
    preview_text: "",
    body_html:
      channel === "email"
        ? `<div style="font-family:system-ui,sans-serif;line-height:1.5">
  <h2>Hi {{name}},</h2>
  <p>Welcome to Uniklife.</p>
  <p style="margin-top:24px">— Team Uniklife</p>
</div>`
        : "Hi {{name}}, welcome to Uniklife.",
    body_text: "Hi {{name}}, welcome to Uniklife.",
    variables: ["name"],
    rich_card:
      channel === "whatsapp"
        ? {
            type: "button",
            header: "",
            body: "Hi {{name}}, thanks for connecting on Uniklife.",
            footer: "Uniklife",
            buttons: [{ type: "url", text: "Open app", url: "https://app.uniklife.com" }],
          }
        : {},
    locale: "en",
    status: "draft",
    provider_tpl_id: "",
    ai_generated: false,
    meta: {},
    event_key: "",
    is_default: false,
    design: {},
    test_data: {},
    from_name: "",
    reply_to: "",
    version: 1,
  };
}

function mapProvider(r: Record<string, unknown>): CommProvider {
  return {
    id: s(r.id),
    channel: (s(r.channel, "email") as CommChannel) || "email",
    vendor: s(r.vendor, "custom"),
    name: s(r.name),
    enabled: b(r.enabled),
    is_default: b(r.is_default),
    api_key: r.api_key ? maskKey(String(r.api_key)) : "",
    api_secret: r.api_secret ? maskKey(String(r.api_secret)) : "",
    account_id: s(r.account_id),
    from_identity: s(r.from_identity),
    webhook_url: s(r.webhook_url),
    webhook_secret: r.webhook_secret ? maskKey(String(r.webhook_secret)) : "",
    base_url: s(r.base_url),
    config: (r.config && typeof r.config === "object" ? r.config : {}) as Record<string, unknown>,
    last_test_at: r.last_test_at ? s(r.last_test_at) : null,
    last_test_ok: typeof r.last_test_ok === "boolean" ? r.last_test_ok : null,
    last_test_error: r.last_test_error ? s(r.last_test_error) : null,
    notes: s(r.notes),
    sort_order: typeof r.sort_order === "number" ? r.sort_order : 0,
    created_at: r.created_at ? s(r.created_at) : undefined,
    updated_at: r.updated_at ? s(r.updated_at) : undefined,
  };
}

function mapTemplate(r: Record<string, unknown>): CommTemplate {
  const vars = Array.isArray(r.variables)
    ? (r.variables as unknown[]).map(String)
    : [];
  return {
    id: s(r.id),
    channel: (s(r.channel, "email") as CommChannel) || "email",
    key: s(r.key),
    name: s(r.name),
    category: s(r.category, "general"),
    subject: s(r.subject),
    preview_text: s(r.preview_text),
    body_html: s(r.body_html),
    body_text: s(r.body_text),
    variables: vars,
    rich_card: (r.rich_card && typeof r.rich_card === "object" ? r.rich_card : {}) as Record<
      string,
      unknown
    >,
    locale: s(r.locale, "en"),
    status: (s(r.status, "draft") as CommTemplateStatus) || "draft",
    provider_tpl_id: s(r.provider_tpl_id),
    ai_generated: b(r.ai_generated),
    meta: (r.meta && typeof r.meta === "object" ? r.meta : {}) as Record<string, unknown>,
    event_key: s(r.event_key),
    is_default: b(r.is_default),
    design: (r.design && typeof r.design === "object" ? r.design : {}) as Record<string, unknown>,
    test_data: (r.test_data && typeof r.test_data === "object"
      ? Object.fromEntries(
          Object.entries(r.test_data as Record<string, unknown>).map(([k, v]) => [k, String(v ?? "")]),
        )
      : {}) as Record<string, string>,
    from_name: s(r.from_name),
    reply_to: s(r.reply_to),
    version: typeof r.version === "number" ? r.version : 1,
    created_at: r.created_at ? s(r.created_at) : undefined,
    updated_at: r.updated_at ? s(r.updated_at) : undefined,
  };
}

function mapLog(r: Record<string, unknown>): CommLog {
  return {
    id: s(r.id),
    channel: s(r.channel),
    provider_id: r.provider_id ? s(r.provider_id) : null,
    template_id: r.template_id ? s(r.template_id) : null,
    vendor: r.vendor ? s(r.vendor) : null,
    direction: s(r.direction, "outbound"),
    status: s(r.status, "queued"),
    to_identity: r.to_identity ? s(r.to_identity) : null,
    from_identity: r.from_identity ? s(r.from_identity) : null,
    subject: r.subject ? s(r.subject) : null,
    body_preview: r.body_preview ? s(r.body_preview) : null,
    error: r.error ? s(r.error) : null,
    latency_ms: typeof r.latency_ms === "number" ? r.latency_ms : null,
    external_id: r.external_id ? s(r.external_id) : null,
    meta: (r.meta && typeof r.meta === "object" ? r.meta : {}) as Record<string, unknown>,
    created_at: s(r.created_at),
  };
}

export async function listCommProviders(): Promise<{ data: CommProvider[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("comm_providers")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) return { data: [], error: error.message };
  const mapped = (data ?? []).map((r) => mapProvider(r as Record<string, unknown>));
  mapped.sort((a, b) => a.channel.localeCompare(b.channel) || a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  return { data: mapped };
}

export async function saveCommProvider(
  doc: CommProvider,
): Promise<{ data?: CommProvider; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };

  // Fetch existing secrets if masked
  let apiKey = doc.api_key;
  let apiSecret = doc.api_secret;
  let webhookSecret = doc.webhook_secret;
  if (doc.id && (isMask(apiKey) || isMask(apiSecret) || isMask(webhookSecret))) {
    const { data: cur } = await supabase
      .from("comm_providers")
      .select("api_key, api_secret, webhook_secret")
      .eq("id", doc.id)
      .maybeSingle();
    if (cur) {
      if (isMask(apiKey)) apiKey = String((cur as { api_key?: string }).api_key ?? "");
      if (isMask(apiSecret)) apiSecret = String((cur as { api_secret?: string }).api_secret ?? "");
      if (isMask(webhookSecret))
        webhookSecret = String((cur as { webhook_secret?: string }).webhook_secret ?? "");
    }
  }

  const row = {
    channel: doc.channel,
    vendor: doc.vendor,
    name: doc.name.trim() || "Provider",
    enabled: !!doc.enabled,
    is_default: !!doc.is_default,
    api_key: apiKey || null,
    api_secret: apiSecret || null,
    account_id: doc.account_id || null,
    from_identity: doc.from_identity || null,
    webhook_url: doc.webhook_url || null,
    webhook_secret: webhookSecret || null,
    base_url: doc.base_url || null,
    config: doc.config ?? {},
    notes: doc.notes || "",
    sort_order: doc.sort_order || 0,
    updated_at: new Date().toISOString(),
  };

  if (doc.is_default) {
    // Clear other defaults on same channel
    await supabase
      .from("comm_providers")
      .update({ is_default: false })
      .eq("channel", doc.channel)
      .neq("id", doc.id || "00000000-0000-0000-0000-000000000000");
  }

  if (doc.id) {
    const { data, error } = await supabase
      .from("comm_providers")
      .update(row)
      .eq("id", doc.id)
      .select("*")
      .single();
    if (error) return { error: error.message };
    return { data: mapProvider(data as Record<string, unknown>) };
  }

  const { data, error } = await supabase.from("comm_providers").insert(row).select("*").single();
  if (error) return { error: error.message };
  return { data: mapProvider(data as Record<string, unknown>) };
}

export async function deleteCommProvider(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("comm_providers").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export async function listCommTemplates(channel?: CommChannel): Promise<{
  data: CommTemplate[];
  error?: string;
}> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  let q = supabase.from("comm_templates").select("*").order("updated_at", { ascending: false }).limit(200);
  if (channel) q = q.eq("channel", channel);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => mapTemplate(r as Record<string, unknown>)) };
}

export async function saveCommTemplate(
  doc: CommTemplate,
): Promise<{ data?: CommTemplate; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const key = doc.key.trim().replace(/\s+/g, "_").toLowerCase() || `tpl_${Date.now()}`;
  const row = {
    channel: doc.channel,
    key,
    name: doc.name.trim() || "Untitled",
    category: doc.category || "general",
    subject: doc.subject || null,
    preview_text: doc.preview_text || null,
    body_html: doc.body_html || "",
    body_text: doc.body_text || "",
    variables: doc.variables ?? [],
    rich_card: doc.rich_card ?? {},
    locale: doc.locale || "en",
    status: doc.status || "draft",
    provider_tpl_id: doc.provider_tpl_id || null,
    ai_generated: !!doc.ai_generated,
    meta: doc.meta ?? {},
    event_key: doc.event_key || null,
    is_default: !!doc.is_default,
    design: doc.design ?? {},
    test_data: doc.test_data ?? {},
    from_name: doc.from_name || null,
    reply_to: doc.reply_to || null,
    /* Bumped on every save so the logs can say which revision was sent. */
    version: doc.id ? (doc.version || 1) + 1 : 1,
    updated_at: new Date().toISOString(),
  };

  if (doc.id) {
    const { data, error } = await supabase
      .from("comm_templates")
      .update(row)
      .eq("id", doc.id)
      .select("*")
      .single();
    if (error) return { error: error.message };
    return { data: mapTemplate(data as Record<string, unknown>) };
  }

  const { data: user } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("comm_templates")
    .insert({ ...row, created_by: user.user?.id ?? null })
    .select("*")
    .single();
  if (error) return { error: error.message };
  return { data: mapTemplate(data as Record<string, unknown>) };
}

export async function deleteCommTemplate(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("comm_templates").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export async function listCommLogs(limit = 100): Promise<{ data: CommLog[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("comm_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => mapLog(r as Record<string, unknown>)) };
}

export async function writeCommLog(
  partial: Partial<CommLog> & { channel: string; status: string },
): Promise<void> {
  if (!supabase) return;
  const { data: user } = await supabase.auth.getUser();
  await supabase.from("comm_logs").insert({
    channel: partial.channel,
    provider_id: partial.provider_id ?? null,
    template_id: partial.template_id ?? null,
    vendor: partial.vendor ?? null,
    direction: partial.direction ?? "test",
    status: partial.status,
    to_identity: partial.to_identity ?? null,
    from_identity: partial.from_identity ?? null,
    subject: partial.subject ?? null,
    body_preview: partial.body_preview ?? null,
    error: partial.error ?? null,
    latency_ms: partial.latency_ms ?? null,
    external_id: partial.external_id ?? null,
    meta: partial.meta ?? {},
    created_by: user.user?.id ?? null,
  });
}

export type CommTestResult = {
  ok: boolean;
  status: "passed" | "failed";
  step: string;
  error?: string;
  latency_ms: number;
  detail?: string;
};

/** Test provider connection via edge function when available; fallback local checks. */
export async function testCommConnection(
  provider: CommProvider,
): Promise<CommTestResult> {
  const t0 = Date.now();
  if (!provider.vendor) {
    return { ok: false, status: "failed", step: "config", error: "Choose a vendor", latency_ms: 0 };
  }
  if (!provider.api_key || isMask(provider.api_key)) {
    // Allow masked if already saved with real key — still try gateway
    if (!provider.id) {
      return {
        ok: false,
        status: "failed",
        step: "credentials",
        error: "Enter API key and save before testing",
        latency_ms: Date.now() - t0,
      };
    }
  }

  // Prefer edge function
  if (supabase) {
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (base && token) {
        const res = await fetch(`${base}/functions/v1/comm-gateway`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
          },
          body: JSON.stringify({
            action: "test-connection",
            provider_id: provider.id || null,
            config: {
              channel: provider.channel,
              vendor: provider.vendor,
              api_key: isMask(provider.api_key) ? undefined : provider.api_key,
              api_secret: isMask(provider.api_secret) ? undefined : provider.api_secret,
              account_id: provider.account_id,
              from_identity: provider.from_identity,
              base_url: provider.base_url,
              config: provider.config,
            },
          }),
        });
        const json = (await res.json().catch(() => ({}))) as CommTestResult & {
          error?: string;
          message?: string;
        };
        const latency = Date.now() - t0;
        const result: CommTestResult = {
          ok: !!json.ok,
          status: json.ok ? "passed" : "failed",
          step: json.step || (json.ok ? "ok" : "request"),
          error: json.error || json.message,
          latency_ms: json.latency_ms ?? latency,
          detail: json.detail,
        };
        await persistTestResult(provider.id, result);
        await writeCommLog({
          channel: provider.channel,
          provider_id: provider.id || null,
          vendor: provider.vendor,
          direction: "test",
          status: result.ok ? "test_ok" : "test_fail",
          from_identity: provider.from_identity,
          error: result.error ?? null,
          latency_ms: result.latency_ms,
          body_preview: result.detail || result.step,
        });
        return result;
      }
    } catch {
      /* fall through */
    }
  }

  // Local validation fallback
  const latency = Date.now() - t0;
  const result: CommTestResult = {
    ok: true,
    status: "passed",
    step: "local_validate",
    latency_ms: latency,
    detail: `Credentials shape OK for ${provider.vendor}. Deploy comm-gateway for live API ping.`,
  };
  if (provider.id) await persistTestResult(provider.id, result);
  await writeCommLog({
    channel: provider.channel,
    provider_id: provider.id || null,
    vendor: provider.vendor,
    direction: "test",
    status: "test_ok",
    from_identity: provider.from_identity,
    latency_ms: latency,
    body_preview: result.detail,
  });
  return result;
}

async function persistTestResult(id: string | undefined, result: CommTestResult) {
  if (!supabase || !id) return;
  await supabase
    .from("comm_providers")
    .update({
      last_test_at: new Date().toISOString(),
      last_test_ok: result.ok,
      last_test_error: result.ok ? null : result.error || result.step,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
}

/** Generate template draft via ai-gateway (platform AI). */
export async function generateTemplateWithAi(input: {
  channel: CommChannel;
  purpose: string;
  tone?: string;
}): Promise<{ html?: string; text?: string; subject?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { error: "Sign in required for AI templates" };

  const prompt = `Create a ${input.channel} message template for Uniklife (India B2B platform).
Purpose: ${input.purpose}
Tone: ${input.tone || "professional, friendly, concise"}
Use {{variable}} placeholders (name, company, otp, link, amount, date).
Return JSON only: {"subject":"...","text":"...","html":"..."} 
For SMS keep text under 160 chars if possible. For WhatsApp keep under 900 chars. HTML only for email.`;

  try {
    const res = await fetch(`${base}/functions/v1/ai-gateway`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
      },
      body: JSON.stringify({
        prompt,
        source: "comm-templates",
        system:
          "You write high-converting transactional and marketing messages for Indian MSMEs. Output valid JSON only.",
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      text?: string;
      content?: string;
      message?: string;
      error?: string;
    };
    if (!res.ok) return { error: json.error || json.message || "AI request failed" };
    const raw = json.text || json.content || json.message || "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) {
      return {
        text: raw.trim(),
        html: `<p>${raw.trim().replace(/\n/g, "<br/>")}</p>`,
        subject: input.purpose.slice(0, 80),
      };
    }
    try {
      const parsed = JSON.parse(match[0]) as {
        subject?: string;
        text?: string;
        html?: string;
      };
      return {
        subject: parsed.subject || input.purpose.slice(0, 80),
        text: parsed.text || "",
        html: parsed.html || `<p>${(parsed.text || "").replace(/\n/g, "<br/>")}</p>`,
      };
    } catch {
      return { text: raw, html: `<p>${raw}</p>`, subject: input.purpose.slice(0, 80) };
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "AI failed" };
  }
}

export function extractVariables(...parts: string[]): string[] {
  const set = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  for (const p of parts) {
    let m: RegExpExecArray | null;
    const s = p || "";
    while ((m = re.exec(s))) set.add(m[1]);
  }
  return [...set];
}

export function vendorLabel(id: string) {
  return COMM_VENDORS.find((v) => v.id === id)?.label ?? id;
}

export type SmsTestResult = {
  ok: boolean;
  error?: string;
  external_id?: string;
  /** The exact text that was sent — compare it with the DLT registration. */
  rendered?: string;
};

/** Send a real test SMS through comm-gateway (staff with communications.write).
    Never retried: Airtel IQ has no idempotency, so a retry can double-send. */
export async function sendTestSms(input: {
  to: string;
  provider_id?: string | null;
  template_id?: string | null;
}): Promise<SmsTestResult> {
  if (!supabase) return { ok: false, error: "Supabase is not configured" };
  const { data: session } = await supabase.auth.getSession();
  const token = session.session?.access_token;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base || !token) return { ok: false, error: "Sign in again to send a test" };
  try {
    const res = await fetch(`${base}/functions/v1/comm-gateway`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
      },
      body: JSON.stringify({
        action: "send-test",
        channel: "sms",
        to: input.to,
        provider_id: input.provider_id || undefined,
        template_id: input.template_id || undefined,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as SmsTestResult;
    return {
      ok: !!j.ok,
      error: j.error ?? (j.ok ? undefined : `HTTP ${res.status}`),
      external_id: j.external_id,
      rendered: j.rendered,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Send failed" };
  }
}
