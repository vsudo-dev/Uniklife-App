"use client";

/**
 * Platform auth security — methods admin enables + member enrollment.
 * Backed by platform_auth_config, user_settings, user_passkeys, Supabase Auth MFA.
 */

import { supabase } from "@/lib/supabase/client";
import { authReturnUrl } from "@/lib/site";

export type AuthMethodKey =
  | "emailPassword"
  | "emailOtp"
  | "phoneOtp"
  | "whatsappOtp"
  | "googleOAuth"
  | "passkeys"
  | "totp2fa";

export type PlatformAuthConfig = {
  id: string;
  emailPassword: boolean;
  emailOtp: boolean;
  phoneOtp: boolean;
  whatsappOtp: boolean;
  googleOAuth: boolean;
  passkeysEnabled: boolean;
  totp2faEnabled: boolean;
  /** When method is enabled AND required, members must enroll. */
  passkeysRequired: boolean;
  totp2faRequired: boolean;
  phoneRequired: boolean;
  updatedAt: string | null;
};

export type UserPasskey = {
  id: string;
  credentialId: string;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
};

/**
 * What sign-in offers when the stored config cannot be read.
 *
 * Exported so the login screen can fall back to it rather than waiting forever.
 * Every method is enabled here on purpose: the failure mode of showing a method
 * that turns out to be disabled is a clear error message, while the failure mode
 * of showing none is a page nobody can sign in from.
 */
export const DEFAULT_AUTH_CONFIG: PlatformAuthConfig = {
  id: "",
  emailPassword: true,
  emailOtp: true,
  phoneOtp: true,
  whatsappOtp: false,
  googleOAuth: true,
  passkeysEnabled: true,
  totp2faEnabled: true,
  passkeysRequired: false,
  totp2faRequired: false,
  phoneRequired: false,
  updatedAt: null,
};

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function b(v: unknown, fb = false) {
  return typeof v === "boolean" ? v : fb;
}

function mapConfig(r: Record<string, unknown>): PlatformAuthConfig {
  return {
    id: s(r.id),
    emailPassword: b(r.email_password, true),
    emailOtp: b(r.email_otp, true),
    phoneOtp: b(r.phone_otp, true),
    whatsappOtp: b(r.whatsapp_otp, false),
    googleOAuth: b(r.google_oauth, true),
    passkeysEnabled: b(r.passkeys_enabled, true),
    totp2faEnabled: b(r.totp_2fa_enabled, true),
    passkeysRequired: b(r.passkeys_required, false),
    totp2faRequired: b(r.totp_2fa_required, false),
    phoneRequired: b(r.phone_required, false),
    updatedAt: s(r.updated_at) || null,
  };
}

export async function loadPlatformAuthConfig(): Promise<PlatformAuthConfig> {
  if (!supabase) return { ...DEFAULT_AUTH_CONFIG };
  const { data, error } = await supabase
    .from("platform_auth_config")
    .select("*")
    .eq("scope", "global")
    .maybeSingle();
  if (error || !data) return { ...DEFAULT_AUTH_CONFIG };
  return mapConfig(data as Record<string, unknown>);
}

export async function savePlatformAuthConfig(
  patch: Partial<PlatformAuthConfig>,
): Promise<{ ok: boolean; config?: PlatformAuthConfig; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const existing = await loadPlatformAuthConfig();
  const body = {
    scope: "global",
    email_password: patch.emailPassword ?? existing.emailPassword,
    email_otp: patch.emailOtp ?? existing.emailOtp,
    phone_otp: patch.phoneOtp ?? existing.phoneOtp,
    whatsapp_otp: patch.whatsappOtp ?? existing.whatsappOtp,
    google_oauth: patch.googleOAuth ?? existing.googleOAuth,
    passkeys_enabled: patch.passkeysEnabled ?? existing.passkeysEnabled,
    totp_2fa_enabled: patch.totp2faEnabled ?? existing.totp2faEnabled,
    passkeys_required: patch.passkeysRequired ?? existing.passkeysRequired,
    totp_2fa_required: patch.totp2faRequired ?? existing.totp2faRequired,
    phone_required: patch.phoneRequired ?? existing.phoneRequired,
    updated_at: new Date().toISOString(),
  };

  // Required flags only apply when the feature is enabled
  if (!body.passkeys_enabled) body.passkeys_required = false;
  if (!body.totp_2fa_enabled) body.totp_2fa_required = false;
  if (!body.phone_otp && !body.whatsapp_otp) body.phone_required = false;

  let error;
  if (existing.id) {
    ({ error } = await supabase.from("platform_auth_config").update(body).eq("id", existing.id));
  } else {
    ({ error } = await supabase.from("platform_auth_config").insert(body));
  }
  if (error) return { ok: false, error: error.message };

  const next = await loadPlatformAuthConfig();
  try {
    const { logAuditEvent } = await import("@/lib/platform-staff-ops");
    await logAuditEvent({
      action: "security.auth_config_updated",
      subjectType: "platform_auth_config",
      subjectId: next.id || "global",
      oldValue: existing,
      newValue: body,
      locationPath: "/admin/security",
    });
  } catch {
    /* audit optional */
  }
  return { ok: true, config: next };
}

export function subscribePlatformAuthConfig(
  onChange: (c: PlatformAuthConfig) => void,
): () => void {
  if (!supabase) return () => {};
  const ch = supabase
    .channel(`platform-auth-config-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "platform_auth_config" },
      (payload) => {
        if (payload.new) onChange(mapConfig(payload.new as Record<string, unknown>));
      },
    )
    .subscribe();
  return () => {
    void supabase?.removeChannel(ch);
  };
}

/* ----------------------------- Auth actions ------------------------------ */

/**
 * Start Google sign-in.
 *
 * The return URL is the *published* origin, not whichever host the member
 * happens to be on — see `authReturnUrl()`. Google does not validate this
 * value at all; Supabase does, against its redirect allow list, so
 * `https://app.uniklife.com/**` has to be on that list.
 */
export async function signInWithGoogle(redirectTo?: string): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: redirectTo || authReturnUrl("/"),
    },
  });
  return error ? error.message : null;
}

async function callAuthOtp(body: Record<string, unknown>): Promise<{
  ok: boolean;
  error?: string;
  session?: {
    access_token: string;
    refresh_token: string;
  } | null;
  email_otp?: string;
  hashed_token?: string;
  hint?: string;
}> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    "";
  if (!base) return { ok: false, error: "Missing service URL" };

  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token || key;

  const res = await fetch(`${base}/functions/v1/auth-otp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    session?: { access_token: string; refresh_token: string };
    email_otp?: string;
    hashed_token?: string;
    hint?: string;
  };
  if (!res.ok || json.ok === false) {
    return {
      ok: false,
      error: json.error || `OTP failed (${res.status})`,
      hint: json.hint,
    };
  }
  return {
    ok: true,
    session: json.session ?? null,
    email_otp: json.email_otp,
    hashed_token: json.hashed_token,
  };
}

/**
 * Why every caller passes a purpose.
 *
 * The server only lets `signup` create an account; `login`, `reset` and
 * `verify` must match an existing one. Defaulting to `login` here means a flow
 * that forgets to say what it is gets the safe answer — refused for strangers —
 * rather than the permissive one. Signup is the single caller that opts in to
 * registration, and it does so explicitly.
 */
export type OtpPurpose = "login" | "signup" | "verify" | "reset";

/**
 * Send an email OTP via the Communications provider (auth-otp edge function).
 *
 * Deliberately does NOT fall back to `supabase.auth.signInWithOtp` — that path
 * sends Supabase's own magic-link email, which is exactly what we don't want:
 * codes must go through the admin-configured provider (MailerSend/Resend/…).
 */
export async function sendEmailOtp(
  email: string,
  purpose: OtpPurpose = "login",
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  try {
    const r = await callAuthOtp({
      action: "send",
      channel: "email",
      identity: email.trim(),
      purpose,
    });
    return r.ok ? null : r.error || "Couldn't send the code. Please try again.";
  } catch (e) {
    return e instanceof Error ? e.message : "Couldn't send the code. Please try again.";
  }
}

export async function verifyEmailOtp(
  email: string,
  token: string,
  purpose: OtpPurpose = "login",
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const em = email.trim();
  const code = token.trim();
  let serverErr: string | undefined;

  // 1) Custom OTP (Communications provider) verified by the auth-otp edge function.
  try {
    const r = await callAuthOtp({
      action: "verify",
      channel: "email",
      identity: em,
      code,
      purpose,
    });

    // Best path — the server minted a real session for us.
    if (r.session?.access_token && r.session.refresh_token) {
      const { error } = await supabase.auth.setSession({
        access_token: r.session.access_token,
        refresh_token: r.session.refresh_token,
      });
      if (!error) return null;
      serverErr = error.message;
    }
    // Server verified the code and handed us a magic-link token to redeem.
    if (r.hashed_token) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: r.hashed_token, type: "email" });
      if (!error) return null;
      serverErr = error.message;
    }
    // Or a one-time password bound to this email.
    if (r.email_otp) {
      const { error } = await supabase.auth.verifyOtp({ email: em, token: r.email_otp, type: "email" });
      if (!error) return null;
      serverErr = error.message;
    }
    if (!r.ok && r.error) serverErr = r.error;
  } catch (e) {
    serverErr = e instanceof Error ? e.message : undefined;
  }

  // 2) Native Supabase Auth OTP fallback (no Communications provider configured).
  const { error } = await supabase.auth.verifyOtp({ email: em, token: code, type: "email" });
  if (!error) {
    const { data: sess } = await supabase.auth.getSession();
    if (sess.session) return null;
  }

  // Never report success without an actual session.
  const { data: sess } = await supabase.auth.getSession();
  if (sess.session) return null;

  return serverErr || error?.message || "That code didn't work — request a new one.";
}

/**
 * Set a new password for the signed-in user. Used by the forgot-password flow
 * once an emailed recovery code has been verified (which establishes a session).
 */
export async function updateAccountPassword(newPassword: string): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) return "Verify your recovery code first";
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error ? error.message : null;
}

/**
 * Settings → Change password. The emailed code (sent with purpose "reset") and
 * the new password go to auth-otp together; the server checks the code belongs
 * to the signed-in user's own email and sets the password itself. The session
 * stays as it is — nothing is minted or swapped.
 */
export async function changePasswordWithOtp(
  email: string,
  code: string,
  newPassword: string,
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const { data: sess } = await supabase.auth.getSession();
  if (!sess.session) return "Sign in again to change your password.";
  try {
    const r = await callAuthOtp({
      action: "change_password",
      channel: "email",
      identity: email.trim(),
      code: code.trim(),
      password: newPassword,
      purpose: "reset",
    });
    return r.ok ? null : r.error || "Could not update password";
  } catch (e) {
    return e instanceof Error ? e.message : "Could not update password";
  }
}

export async function sendPhoneOtp(
  phone: string,
  channel: "sms" | "whatsapp" = "sms",
  purpose: OtpPurpose = "login",
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const normalized = phone.trim().startsWith("+")
    ? phone.trim()
    : `+91${phone.trim().replace(/\D/g, "")}`;
  // The browser fallback below talks to GoTrue directly, so it has to honour
  // the same account rule the edge function enforces — `shouldCreateUser: true`
  // here would hand back exactly the registration bypass we just closed.
  const createUser = purpose === "signup";
  try {
    const r = await callAuthOtp({
      action: "send",
      channel: channel === "whatsapp" ? "whatsapp" : "sms",
      identity: normalized,
      purpose,
    });
    if (r.ok) return null;
    const { error } = await supabase.auth.signInWithOtp({
      phone: normalized,
      options: { channel, shouldCreateUser: createUser },
    });
    return error ? r.error || error.message : null;
  } catch {
    const { error } = await supabase.auth.signInWithOtp({
      phone: normalized,
      options: { channel, shouldCreateUser: createUser },
    });
    return error ? error.message : null;
  }
}

export async function verifyPhoneOtp(
  phone: string,
  token: string,
  purpose: OtpPurpose = "login",
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const normalized = phone.trim().startsWith("+")
    ? phone.trim()
    : `+91${phone.trim().replace(/\D/g, "")}`;
  try {
    const r = await callAuthOtp({
      action: "verify",
      channel: "sms",
      identity: normalized,
      code: token.trim(),
      purpose,
    });
    if (r.session?.access_token && r.session.refresh_token) {
      await supabase.auth.setSession({
        access_token: r.session.access_token,
        refresh_token: r.session.refresh_token,
      });
      return null;
    }
    if (r.ok) return null;
    const { error } = await supabase.auth.verifyOtp({
      phone: normalized,
      token: token.trim(),
      type: "sms",
    });
    return error ? r.error || error.message : null;
  } catch {
    const { error } = await supabase.auth.verifyOtp({
      phone: normalized,
      token: token.trim(),
      type: "sms",
    });
    return error ? error.message : null;
  }
}

/** Link phone to the signed-in account (SMS or WhatsApp channel). */
export async function linkPhoneOtp(
  phone: string,
  channel: "sms" | "whatsapp" = "sms",
): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const normalized = phone.trim().startsWith("+") ? phone.trim() : `+91${phone.trim().replace(/\D/g, "")}`;
  const { error } = await supabase.auth.updateUser({ phone: normalized });
  if (error) return error.message;
  // Supabase sends OTP when phone is updated if phone auth is enabled
  const { error: otpErr } = await supabase.auth.signInWithOtp({
    phone: normalized,
    options: { channel, shouldCreateUser: false },
  });
  return otpErr ? otpErr.message : null;
}

/* ----------------------------- TOTP (2FA) -------------------------------- */

export type TotpEnroll = {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
};

export async function listMfaFactors(): Promise<
  { id: string; friendlyName?: string; status: string; factorType: string }[]
> {
  if (!supabase) return [];
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) return [];
  const all = [...(data.totp || []), ...(data.phone || [])];
  return all.map((f) => ({
    id: f.id,
    friendlyName: f.friendly_name,
    status: f.status,
    factorType: f.factor_type,
  }));
}

export async function enrollTotp(friendlyName = "Authenticator"): Promise<
  { ok: true; enroll: TotpEnroll } | { ok: false; error: string }
> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName,
  });
  if (error || !data) return { ok: false, error: error?.message || "Could not start 2FA enrollment" };
  return {
    ok: true,
    enroll: {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    },
  };
}

export async function verifyTotpEnroll(
  factorId: string,
  code: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge({ factorId });
  if (cErr || !challenge) return { ok: false, error: cErr?.message || "Challenge failed" };
  const { error } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: code.trim(),
  });
  if (error) return { ok: false, error: error.message };

  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id;
  if (uid) {
    await supabase.from("user_settings").upsert(
      {
        user_id: uid,
        twofa_enabled: true,
        totp_factor_id: factorId,
        totp_verified_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  }
  return { ok: true };
}

export async function unenrollTotp(factorId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return { ok: false, error: error.message };
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id;
  if (uid) {
    await supabase.from("user_settings").upsert(
      {
        user_id: uid,
        twofa_enabled: false,
        totp_factor_id: null,
        totp_verified_at: null,
      },
      { onConflict: "user_id" },
    );
  }
  return { ok: true };
}

/* ----------------------------- Passkeys ---------------------------------- */

function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function listUserPasskeys(userId: string): Promise<UserPasskey[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from("user_passkeys")
    .select("id, credential_id, label, created_at, last_used_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data.map((r) => ({
    id: s((r as Record<string, unknown>).id),
    credentialId: s((r as Record<string, unknown>).credential_id),
    label: s((r as Record<string, unknown>).label, "Passkey"),
    createdAt: s((r as Record<string, unknown>).created_at),
    lastUsedAt: s((r as Record<string, unknown>).last_used_at) || null,
  }));
}

export function subscribeUserPasskeys(
  userId: string,
  onChange: () => void,
): () => void {
  if (!supabase || !userId) return () => {};
  const ch = supabase
    .channel(`user-passkeys-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "user_passkeys",
        filter: `user_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .subscribe();
  return () => {
    void supabase?.removeChannel(ch);
  };
}

/** Register a platform authenticator / passkey for the signed-in user. */
export async function registerPasskey(
  label = "This device",
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  if (typeof window === "undefined" || !window.PublicKeyCredential) {
    return { ok: false, error: "Passkeys are not supported in this browser" };
  }

  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { ok: false, error: "Sign in required" };

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = new TextEncoder().encode(user.id);

  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: "Uniklife",
          id: window.location.hostname === "localhost" ? "localhost" : window.location.hostname,
        },
        user: {
          id: userIdBytes,
          name: user.email || user.phone || user.id,
          displayName: (user.user_metadata?.name as string) || user.email || "Member",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "preferred",
          residentKey: "preferred",
        },
        timeout: 60_000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;

    if (!cred) return { ok: false, error: "Passkey creation cancelled" };

    const response = cred.response as AuthenticatorAttestationResponse;
    const credentialId = bufToB64(cred.rawId);
    const publicKey = bufToB64(response.getPublicKey?.() || response.attestationObject);

    const { error } = await supabase.from("user_passkeys").insert({
      user_id: user.id,
      credential_id: credentialId,
      public_key: publicKey,
      counter: 0,
      label: label.slice(0, 80) || "Passkey",
      transports: (cred.response as AuthenticatorAttestationResponse).getTransports?.() || [],
    });
    if (error) return { ok: false, error: error.message };

    await supabase.from("user_settings").upsert(
      { user_id: user.id, passkey_enabled: true },
      { onConflict: "user_id" },
    );
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Passkey registration failed";
    if (/cancel|not allowed|abort/i.test(msg)) return { ok: false, error: "Passkey cancelled" };
    return { ok: false, error: msg };
  }
}

export async function deletePasskey(
  passkeyId: string,
  userId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase
    .from("user_passkeys")
    .delete()
    .eq("id", passkeyId)
    .eq("user_id", userId);
  if (error) return { ok: false, error: error.message };

  const remaining = await listUserPasskeys(userId);
  if (remaining.length === 0) {
    await supabase.from("user_settings").upsert(
      { user_id: userId, passkey_enabled: false },
      { onConflict: "user_id" },
    );
  }
  return { ok: true };
}

/** Whether the member still owes mandatory enrollments per admin policy. */
export function mandatoryGaps(
  config: PlatformAuthConfig,
  state: {
    twofaEnabled: boolean;
    passkeyCount: number;
    hasPhone: boolean;
  },
): string[] {
  const gaps: string[] = [];
  if (config.totp2faEnabled && config.totp2faRequired && !state.twofaEnabled) {
    gaps.push("Authenticator app (2FA)");
  }
  if (config.passkeysEnabled && config.passkeysRequired && state.passkeyCount < 1) {
    gaps.push("Passkey");
  }
  if (
    (config.phoneOtp || config.whatsappOtp) &&
    config.phoneRequired &&
    !state.hasPhone
  ) {
    gaps.push("Mobile number");
  }
  return gaps;
}

/* ---------------------------------------------------------------------------
   Account deletion (store compliance: Apple 5.1.1 / Play data-deletion URL).
   Records a pending request via RPC; back office purges within 30 days.
--------------------------------------------------------------------------- */
export async function requestAccountDeletion(
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { error } = await supabase.rpc("request_account_deletion", {
    p_reason: reason ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
