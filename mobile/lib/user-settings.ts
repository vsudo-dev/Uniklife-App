/**
 * Account settings — port of web `src/lib/user-settings.ts` for React Native.
 */
import { currentUserEmail, currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import type { LocaleId, NativeLangId } from "@/lib/i18n";

export type UserSettings = {
  userId: string;
  notificationsEnabled: boolean;
  toastSound: boolean;
  privateProfile: boolean;
  loginAlerts: boolean;
  twofaEnabled: boolean;
  passkeyEnabled: boolean;
  recoverySaved: boolean;
  totpFactorId?: string | null;
  phoneLinked?: boolean;
  emailOtpPreferred?: boolean;
  showEmail: boolean;
  showPhone: boolean;
  showLocation: boolean;
  searchable: boolean;
  activityVisible: boolean;
  readReceipts: boolean;
  aiHistory: boolean;
  marketingConsent: boolean;
  analyticsConsent: boolean;
  aiTrainingConsent: boolean;
  locale: LocaleId;
  nativeLang: NativeLangId;
  currency: string;
  timezone: string;
  region: string;
  numberFormat: "in" | "intl";
  dateFormat: string;
  measure: string;
  showOriginal: boolean;
  backgroundSync: boolean;
  wifiOnlySync: boolean;
  lowPowerSync: boolean;
  autoDownload: boolean;
  conflictStrategy: string;
  updatedAt: string | null;
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const b = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);

const LOCALES = new Set([
  "en",
  "te",
  "hi",
  "ta",
  "kn",
  "ml",
  "mr",
  "gu",
  "pa",
  "bn",
  "or",
  "ur",
]);

export function defaultUserSettings(userId = ""): UserSettings {
  return {
    userId,
    notificationsEnabled: true,
    toastSound: true,
    privateProfile: false,
    loginAlerts: true,
    twofaEnabled: false,
    passkeyEnabled: false,
    recoverySaved: false,
    totpFactorId: null,
    phoneLinked: false,
    emailOtpPreferred: false,
    showEmail: false,
    showPhone: false,
    showLocation: true,
    searchable: true,
    activityVisible: true,
    readReceipts: true,
    aiHistory: true,
    marketingConsent: false,
    analyticsConsent: true,
    aiTrainingConsent: false,
    locale: "en",
    nativeLang: "te",
    currency: "INR",
    timezone: "Asia/Kolkata",
    region: "India",
    numberFormat: "in",
    dateFormat: "DD/MM/YYYY",
    measure: "Metric",
    showOriginal: true,
    backgroundSync: true,
    wifiOnlySync: false,
    lowPowerSync: false,
    autoDownload: true,
    conflictStrategy: "last_write",
    updatedAt: null,
  };
}

function mapRow(r: Row): UserSettings {
  const locale = s(r.locale, "en");
  const native = s(r.native_lang, "te");
  const numFmt = s(r.number_format, "in");
  return {
    userId: s(r.user_id),
    notificationsEnabled: b(r.notifications_enabled, true),
    toastSound: b(r.toast_sound, true),
    privateProfile: b(r.private_profile, false),
    loginAlerts: b(r.login_alerts, true),
    twofaEnabled: b(r.twofa_enabled, false),
    passkeyEnabled: b(r.passkey_enabled, false),
    recoverySaved: b(r.recovery_saved, false),
    totpFactorId: s(r.totp_factor_id) || null,
    phoneLinked: b(r.phone_linked, false),
    emailOtpPreferred: b(r.email_otp_preferred, false),
    showEmail: b(r.show_email, false),
    showPhone: b(r.show_phone, false),
    showLocation: b(r.show_location, true),
    searchable: b(r.searchable, true),
    activityVisible: b(r.activity_visible, true),
    readReceipts: b(r.read_receipts, true),
    aiHistory: b(r.ai_history, true),
    marketingConsent: b(r.marketing_consent, false),
    analyticsConsent: b(r.analytics_consent, true),
    aiTrainingConsent: b(r.ai_training_consent, false),
    locale: (LOCALES.has(locale) ? locale : "en") as LocaleId,
    nativeLang: (LOCALES.has(native) ? native : "te") as NativeLangId,
    currency: s(r.currency, "INR"),
    timezone: s(r.timezone, "Asia/Kolkata"),
    region: s(r.region, "India"),
    numberFormat: numFmt === "intl" ? "intl" : "in",
    dateFormat: s(r.date_format, "DD/MM/YYYY"),
    measure: s(r.measure, "Metric"),
    showOriginal: b(r.show_original, true),
    backgroundSync: b(r.background_sync, true),
    wifiOnlySync: b(r.wifi_only_sync, false),
    lowPowerSync: b(r.low_power_sync, false),
    autoDownload: b(r.auto_download, true),
    conflictStrategy: s(r.conflict_strategy, "last_write"),
    updatedAt: s(r.updated_at) || null,
  };
}

function toRow(patch: Partial<UserSettings>): Row {
  const out: Row = {};
  if (patch.notificationsEnabled !== undefined)
    out.notifications_enabled = patch.notificationsEnabled;
  if (patch.toastSound !== undefined) out.toast_sound = patch.toastSound;
  if (patch.privateProfile !== undefined) out.private_profile = patch.privateProfile;
  if (patch.loginAlerts !== undefined) out.login_alerts = patch.loginAlerts;
  if (patch.twofaEnabled !== undefined) out.twofa_enabled = patch.twofaEnabled;
  if (patch.passkeyEnabled !== undefined) out.passkey_enabled = patch.passkeyEnabled;
  if (patch.recoverySaved !== undefined) out.recovery_saved = patch.recoverySaved;
  if (patch.totpFactorId !== undefined) out.totp_factor_id = patch.totpFactorId;
  if (patch.phoneLinked !== undefined) out.phone_linked = patch.phoneLinked;
  if (patch.emailOtpPreferred !== undefined)
    out.email_otp_preferred = patch.emailOtpPreferred;
  if (patch.showEmail !== undefined) out.show_email = patch.showEmail;
  if (patch.showPhone !== undefined) out.show_phone = patch.showPhone;
  if (patch.showLocation !== undefined) out.show_location = patch.showLocation;
  if (patch.searchable !== undefined) out.searchable = patch.searchable;
  if (patch.activityVisible !== undefined) out.activity_visible = patch.activityVisible;
  if (patch.readReceipts !== undefined) out.read_receipts = patch.readReceipts;
  if (patch.aiHistory !== undefined) out.ai_history = patch.aiHistory;
  if (patch.marketingConsent !== undefined)
    out.marketing_consent = patch.marketingConsent;
  if (patch.analyticsConsent !== undefined)
    out.analytics_consent = patch.analyticsConsent;
  if (patch.aiTrainingConsent !== undefined)
    out.ai_training_consent = patch.aiTrainingConsent;
  if (patch.locale !== undefined) out.locale = patch.locale;
  if (patch.nativeLang !== undefined) out.native_lang = patch.nativeLang;
  if (patch.currency !== undefined) out.currency = patch.currency;
  if (patch.timezone !== undefined) out.timezone = patch.timezone;
  if (patch.region !== undefined) out.region = patch.region;
  if (patch.numberFormat !== undefined) out.number_format = patch.numberFormat;
  if (patch.dateFormat !== undefined) out.date_format = patch.dateFormat;
  if (patch.measure !== undefined) out.measure = patch.measure;
  if (patch.showOriginal !== undefined) out.show_original = patch.showOriginal;
  if (patch.backgroundSync !== undefined) out.background_sync = patch.backgroundSync;
  if (patch.wifiOnlySync !== undefined) out.wifi_only_sync = patch.wifiOnlySync;
  if (patch.lowPowerSync !== undefined) out.low_power_sync = patch.lowPowerSync;
  if (patch.autoDownload !== undefined) out.auto_download = patch.autoDownload;
  if (patch.conflictStrategy !== undefined)
    out.conflict_strategy = patch.conflictStrategy;
  return out;
}

export async function loadUserSettings(
  userId?: string | null,
): Promise<UserSettings> {
  if (!supabase) return defaultUserSettings(userId || "");
  let uid = userId;
  if (!uid) {
    uid = await currentUserId();
  }
  if (!uid) return defaultUserSettings();

  const { data, error } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", uid)
    .maybeSingle();

  if (error || !data) {
    await supabase.from("user_settings").upsert({ user_id: uid }, { onConflict: "user_id" });
    const again = await supabase
      .from("user_settings")
      .select("*")
      .eq("user_id", uid)
      .maybeSingle();
    if (again.data) return mapRow(again.data as Row);
    return defaultUserSettings(uid);
  }
  return mapRow(data as Row);
}

export async function patchUserSettings(
  patch: Partial<UserSettings>,
  userId?: string | null,
): Promise<{ ok: boolean; settings?: UserSettings; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  let uid = userId;
  if (!uid) {
    uid = await currentUserId();
  }
  if (!uid) return { ok: false, error: "Sign in required" };

  const row = { user_id: uid, ...toRow(patch) };
  const { data, error } = await supabase
    .from("user_settings")
    .upsert(row, { onConflict: "user_id" })
    .select("*")
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  return { ok: true, settings: data ? mapRow(data as Row) : undefined };
}

export function subscribeUserSettings(
  userId: string,
  onChange: (s: UserSettings) => void,
): () => void {
  if (!supabase || !userId) return () => {};

  // Unique topic per subscription — supabase.channel() returns the cached
  // instance for a repeated topic, and adding callbacks to an already
  // subscribed channel throws (remount/hot-reload crash).
  const channel = supabase
    .channel(`user-settings-${userId}-${Date.now()}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "user_settings",
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        if (payload.new) onChange(mapRow(payload.new as Row));
      },
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export type AuthSessionInfo = {
  email: string;
  emailConfirmed: boolean;
  phone: string | null;
  lastSignIn: string | null;
  providers: string[];
  createdAt: string | null;
};

export async function loadAuthSessionInfo(): Promise<AuthSessionInfo | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  const u = data.user;
  if (!u) return null;
  const providers = (
    (u.app_metadata?.providers as string[]) ||
    ([u.app_metadata?.provider].filter(Boolean) as string[])
  );
  return {
    email: u.email || "",
    emailConfirmed: !!u.email_confirmed_at,
    phone: u.phone || null,
    lastSignIn: u.last_sign_in_at || null,
    providers,
    createdAt: u.created_at || null,
  };
}

export type DeviceSession = {
  id: string;
  userAgent: string | null;
  ip: string | null;
  createdAt: string;
  lastSeen: string | null;
  current: boolean;
  platform: string | null;
  deviceName: string | null;
  osName: string | null;
  osVersion: string | null;
  client: string | null;
  appVersion: string | null;
};

/**
 * Real multi-device session list from auth.sessions via the list_my_sessions()
 * RPC (SECURITY DEFINER, scoped to auth.uid()). Falls back to the current
 * device if the RPC is unavailable.
 */
export async function listAuthSessions(): Promise<DeviceSession[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("list_my_sessions");
  if (!error && Array.isArray(data)) {
    return (data as Record<string, unknown>[]).map((r) => ({
      id: String(r.session_id),
      userAgent: (r.user_agent as string | null) ?? null,
      ip: (r.ip as string | null) ?? null,
      createdAt: String(r.created_at ?? new Date().toISOString()),
      lastSeen: (r.last_seen as string | null) ?? null,
      current: Boolean(r.is_current),
      platform: (r.platform as string | null) ?? null,
      deviceName: (r.device_name as string | null) ?? null,
      osName: (r.os_name as string | null) ?? null,
      osVersion: (r.os_version as string | null) ?? null,
      client: (r.client as string | null) ?? null,
      appVersion: (r.app_version as string | null) ?? null,
    }));
  }
  const { data: s } = await supabase.auth.getSession();
  const sess = s.session;
  if (!sess) return [];
  return [
    {
      id: sess.access_token.slice(-12),
      userAgent: `${process.env.EXPO_OS} · Uniklife app`,
      ip: null,
      createdAt: new Date((sess.expires_at || 0) * 1000 - 3600 * 1000).toISOString(),
      lastSeen: null,
      current: true,
      platform: process.env.EXPO_OS ?? null,
      deviceName: null,
      osName: null,
      osVersion: null,
      client: "Uniklife app",
      appVersion: null,
    },
  ];
}

/** Revoke one other device by its session id. */
export async function revokeSession(
  sessionId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  const { error } = await supabase.rpc("revoke_my_session", {
    p_session_id: sessionId,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Sign out every device except this one. */
export async function revokeOtherSessions(): Promise<{
  ok: boolean;
  count?: number;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  const { data, error } = await supabase.rpc("revoke_my_other_sessions");
  if (error) return { ok: false, error: error.message };
  return { ok: true, count: typeof data === "number" ? data : undefined };
}

export async function changePassword(
  newPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  if (newPassword.length < 8)
    return { ok: false, error: "Password must be at least 8 characters" };
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export type PaymentRow = {
  id: string;
  planKey: string;
  cycle: string;
  amountInr: number;
  status: string;
  createdAt: string;
};

export async function listMyPayments(limit = 20): Promise<PaymentRow[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from("payments")
    .select("id, plan_key, cycle, amount_inr, status, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return (data as Row[]).map((r) => ({
    id: s(r.id),
    planKey: s(r.plan_key),
    cycle: s(r.cycle),
    amountInr:
      typeof r.amount_inr === "number" ? r.amount_inr : Number(r.amount_inr) || 0,
    status: s(r.status),
    createdAt: s(r.created_at),
  }));
}

export type PlanId = "free" | "pro" | "max";
export type BillingCycle = "monthly" | "yearly";

export async function loadUserSubscription(): Promise<{
  planKey: string;
  cycle: BillingCycle;
  status: string;
  periodEnd: string | null;
} | null> {
  if (!supabase) return null;
  const uid = await currentUserId();
  if (!uid) return null;
  const email = (await currentUserEmail() || "").toLowerCase();

  if (email) {
    const { data: comps } = await supabase
      .from("complimentary_memberships")
      .select("plan_key, expires_at, active")
      .eq("email", email)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(1);
    const comp = (comps ?? [])[0] as
      | { plan_key: string; expires_at: string | null; active: boolean }
      | undefined;
    if (comp?.active) {
      const expired =
        comp.expires_at && new Date(comp.expires_at).getTime() < Date.now();
      if (!expired) {
        return {
          planKey: s(comp.plan_key, "pro"),
          cycle: "monthly",
          status: "comp",
          periodEnd: comp.expires_at,
        };
      }
    }
  }

  const { data } = await supabase
    .from("user_subscriptions")
    .select("plan_key, cycle, status, current_period_end")
    .eq("user_id", uid)
    .maybeSingle();
  if (!data) {
    return { planKey: "free", cycle: "monthly", status: "active", periodEnd: null };
  }
  const row = data as Row;
  return {
    planKey: s(row.plan_key, "free"),
    cycle: (s(row.cycle, "monthly") as BillingCycle) || "monthly",
    status: s(row.status, "active"),
    periodEnd: s(row.current_period_end) || null,
  };
}

/** Security score — same weights as web. */
export function securityScore(
  settings: UserSettings,
  opts?: { passkeyCount?: number; hasTotp?: boolean },
): number {
  let n = 35;
  if (settings.loginAlerts) n += 10;
  if (opts?.hasTotp || settings.twofaEnabled) n += 30;
  if ((opts?.passkeyCount ?? 0) > 0 || settings.passkeyEnabled) n += 15;
  if (settings.recoverySaved) n += 10;
  return Math.min(100, n);
}

export function securityBand(score: number): {
  label: string;
  tone: "warning" | "info" | "success";
} {
  if (score < 60) return { label: "Fair", tone: "warning" };
  if (score < 80) return { label: "Good", tone: "info" };
  if (score < 95) return { label: "Strong", tone: "success" };
  return { label: "Excellent", tone: "success" };
}

/* ---------------------------------------------------------------------------
   Account deletion (Apple 5.1.1: must be initiable in-app).
   Records a pending request via RPC; purge completes within 30 days.
--------------------------------------------------------------------------- */
export async function requestAccountDeletion(
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  const { error } = await supabase.rpc("request_account_deletion", {
    p_reason: reason ?? null,
  });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/* ---------------------------------------------------------------------------
   Member code — mirror of the web helper in `src/lib/user-settings.ts`.

   `profiles.id` is a uuid nobody reads out and `handle` is user-editable, so
   neither answers "which account is this?" on a support call. Migration 0239
   added `profiles.member_code` plus a trigger that fills it on insert;
   `ensure_member_code()` covers any row older than the trigger, so the caller
   never has to know which case it is in.
--------------------------------------------------------------------------- */

export async function loadMemberCode(userId?: string | null): Promise<string> {
  const uid = userId ?? currentUserId();
  if (!uid || !supabase) return "";

  const { data, error } = await supabase
    .from("profiles")
    .select("member_code")
    .eq("id", uid)
    .maybeSingle();

  if (!error && data?.member_code) return String(data.member_code);

  const { data: made } = await supabase.rpc("ensure_member_code", { uid });
  return typeof made === "string" ? made : "";
}
