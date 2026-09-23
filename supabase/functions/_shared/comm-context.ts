/* The database-touching half of the comms layer, shared by comm-gateway and
   send-notification.
 *
 * Both need the same four things — the provider for a channel, the template for
 * an event, the variables every template may use, and a delivery log row. They
 * were about to be written twice, and the pair would have drifted the first time
 * a variable was added. The pure decision logic stays in _shared/recipient.ts so
 * it remains unit-testable outside Deno; this file is the part that needs a
 * connection.
 */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { unsubscribeUrl } from "./unsubscribe.ts";
import { resolveIdentity } from "./recipient.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

export function svc(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
}

export type Channel = "email" | "sms" | "whatsapp";

/** The provider a send goes out through: the channel default when one is
    marked, otherwise the first enabled provider by sort order. */
export async function loadDefaultProvider(
  channel: string,
): Promise<Record<string, unknown> | null> {
  const { data } = await svc()
    .from("comm_providers")
    .select("*")
    .eq("channel", channel)
    .eq("enabled", true)
    .order("is_default", { ascending: false })
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

/** Resolve the active template tagged to an event, for one channel. */
export async function loadEventTemplate(
  event: string,
  locale: string,
  channel: Channel,
): Promise<Record<string, unknown> | null> {
  const { data } = await svc()
    .rpc("comm_template_for_event", {
      p_event: event,
      p_locale: locale || "en",
      p_channel: channel,
    })
    .maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

export async function writeCommLog(row: Record<string, unknown>): Promise<void> {
  try {
    await svc().from("comm_logs").insert(row);
  } catch {
    /* logging must never fail a send */
  }
}

export function appUrl(): string {
  return (Deno.env.get("APP_URL") ?? "https://app.uniklife.com").replace(/\/+$/, "");
}

/**
 * The variables every template may use regardless of event.
 *
 * Without these a caller sending with no vars produced a message with no brand
 * name, a broken logo and an empty href on the footer's Unsubscribe link —
 * every seeded template references {{app_name}}, {{logo_url}} and
 * {{preferences_url}}. Caller-supplied vars are layered on top, so this is a
 * floor and not a cage.
 */
export async function baseVars(
  profile: Record<string, unknown> | null,
): Promise<Record<string, string>> {
  const base = appUrl();
  const appName = Deno.env.get("APP_NAME") ?? "Uniklife";
  const fullName = String(profile?.name ?? "").trim();
  const uid = String(profile?.id ?? "");
  const prefsUrl = `${base}/settings/notifications`;

  /* One-click unsubscribe when a member is known and a signing secret is set;
     otherwise the preferences page, which requires a sign-in but is at least a
     real destination. Never an empty href. */
  const oneClick = uid ? await unsubscribeUrl(base, uid) : "";

  return {
    app_name: appName,
    app_url: base,
    login_url: `${base}/login`,
    /* The wordmark, not the square app icon: the templates render this at
       116px wide in a 600px email, where a lettered mark reads as branding and
       a cropped square reads as a favicon.

       `-light` is the DARK-lettered file — the suffix means "for light
       backgrounds", which is the opposite of how it looks in a file listing,
       and this repo has picked the wrong one before. The email card is white
       and every template declares `color-scheme: light`, so clients will not
       force a dark background behind it. */
    logo_url: Deno.env.get("EMAIL_LOGO_URL") ?? `${base}/brand/uniklife-wordmark-light.png`,
    support_email: Deno.env.get("SUPPORT_EMAIL") ?? "info@uniklife.com",
    preferences_url: prefsUrl,
    unsubscribe_url: oneClick || prefsUrl,
    year: String(new Date().getUTCFullYear()),
    user_name: fullName,
    user_first_name: fullName.split(/\s+/)[0] ?? "",
    user_email: String(profile?.email ?? ""),
  };
}

export type Recipient = {
  to: string;
  profile: Record<string, unknown> | null;
  optOut: boolean;
  prefsKnown: boolean;
  lookupFailed: boolean;
  identityMismatch: boolean;
  unknownMember: boolean;
  memberHasNoEmail: boolean;
  /** Full preference row, so callers can gate per channel. */
  prefs: NotificationPrefs | null;
};

export type NotificationPrefs = {
  push: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
};

/**
 * Resolve who a send is going to, and whether they have consented.
 *
 * Consent and delivery must be the same identity: the resolved member's own
 * address wins, and a caller address that disagrees is reported rather than
 * reconciled. See resolveIdentity() for why the branch keys on `profileFound`
 * and not on the address being non-empty.
 */
export async function resolveRecipient(
  userId: string,
  fallbackTo: string,
): Promise<Recipient> {
  const db = svc();
  let profile: Record<string, unknown> | null = null;
  let lookupFailed = false;

  if (userId) {
    const { data, error } = await db
      .from("profiles")
      .select("id, name, email, phone")
      .eq("id", userId)
      .maybeSingle();
    if (error) lookupFailed = true;
    profile = (data as Record<string, unknown> | null) ?? null;
  } else if (fallbackTo) {
    const { data, error } = await db
      .from("profiles")
      .select("id, name, email, phone")
      .ilike("email", fallbackTo)
      .maybeSingle();
    if (error) lookupFailed = true;
    profile = (data as Record<string, unknown> | null) ?? null;
  }

  const { to, identityMismatch, unknownMember, memberHasNoEmail } = resolveIdentity({
    userId,
    requestedTo: fallbackTo,
    profileEmail: String((profile as { email?: string } | null)?.email ?? ""),
    profileFound: !!profile,
    lookupFailed,
  });

  const pid = String(profile?.id ?? "");
  let prefs: NotificationPrefs | null = null;
  let optOut = false;
  let prefsKnown = false;

  if (pid) {
    const { data, error } = await db
      .from("notification_prefs")
      .select("push, email, sms, whatsapp, quiet_start, quiet_end")
      .eq("user_id", pid)
      .maybeSingle();
    if (error) {
      lookupFailed = true;
    } else {
      prefsKnown = true;
      const row = (data ?? {}) as Record<string, unknown>;
      const b = (v: unknown, fb: boolean) => (typeof v === "boolean" ? v : fb);
      // An absent row reads as the table's defaults, matching how the senders
      // have always treated it (`prefs?.[k] !== false`).
      prefs = {
        push: b(row.push, true),
        email: b(row.email, true),
        sms: b(row.sms, false),
        whatsapp: b(row.whatsapp, false),
        quiet_start: typeof row.quiet_start === "string" ? row.quiet_start : null,
        quiet_end: typeof row.quiet_end === "string" ? row.quiet_end : null,
      };
      optOut = prefs.email === false;
    }
  }

  return {
    to,
    profile,
    optOut,
    prefsKnown,
    lookupFailed,
    identityMismatch,
    unknownMember,
    memberHasNoEmail,
    prefs,
  };
}
