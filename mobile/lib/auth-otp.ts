/**
 * Email OTP for signup/login/recovery via the `auth-otp` edge function.
 * verify → server mints a session → setSession() so SessionProvider signs in.
 *
 * The purpose is not decoration: the server only creates an account for
 * "signup". "login", "reset" and "verify" are refused unless the address
 * already belongs to a member, which is what stops password recovery from
 * doubling as a way in for someone who never registered.
 */
import { supabase } from "@/lib/supabase";

export type OtpPurpose = "signup" | "login" | "verify" | "reset";

type VerifyResponse = {
  ok?: boolean;
  verified?: boolean;
  user_id?: string;
  session?: { access_token?: string; refresh_token?: string };
  email_otp?: string;
  hashed_token?: string;
  error?: string;
};

export async function sendEmailOtp(
  email: string,
  purpose: OtpPurpose = "signup",
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  try {
    const { data, error } = await supabase.functions.invoke("auth-otp", {
      body: { action: "send", channel: "email", identity: email, purpose },
    });
    if (error) return { ok: false, error: error.message };
    const r = (data ?? {}) as { ok?: boolean; error?: string };
    return r.ok ? { ok: true } : { ok: false, error: r.error || "Could not send the code" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not send the code" };
  }
}

/** Verify the code and establish a real Supabase session on success. */
export async function verifyEmailOtp(
  email: string,
  code: string,
  purpose: OtpPurpose = "signup",
): Promise<{ ok: boolean; userId?: string; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  try {
    const { data, error } = await supabase.functions.invoke("auth-otp", {
      body: { action: "verify", channel: "email", identity: email, code, purpose },
    });
    if (error) return { ok: false, error: error.message };
    const r = (data ?? {}) as VerifyResponse;
    if (!r.verified) return { ok: false, error: r.error || "That code is invalid or expired" };

    // 1) Server minted a full session — the preferred path.
    if (r.session?.access_token && r.session?.refresh_token) {
      const { error: e2 } = await supabase.auth.setSession({
        access_token: r.session.access_token,
        refresh_token: r.session.refresh_token,
      });
      if (e2) return { ok: false, error: e2.message };
      return { ok: true, userId: r.user_id };
    }
    // 2) Hashed token — verify to mint a session client-side.
    if (r.hashed_token) {
      const { error: e2 } = await supabase.auth.verifyOtp({ token_hash: r.hashed_token, type: "email" });
      if (!e2) return { ok: true, userId: r.user_id };
    }
    // 3) Raw email OTP fallback.
    if (r.email_otp) {
      const { error: e2 } = await supabase.auth.verifyOtp({ email, token: r.email_otp, type: "email" });
      if (!e2) return { ok: true, userId: r.user_id };
    }
    return { ok: false, error: "Verified, but could not sign you in. Try again." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Verification failed" };
  }
}

/**
 * Settings → Change password for a signed-in member. The emailed code (sent
 * with purpose "reset") and the new password go to auth-otp together; the
 * server checks the code was issued to the caller's own email (from the JWT
 * `functions.invoke` attaches) and sets the password itself. No new session.
 */
export async function changePasswordWithOtp(
  email: string,
  code: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Cloud is offline" };
  try {
    const { data, error } = await supabase.functions.invoke("auth-otp", {
      body: { action: "change_password", channel: "email", identity: email, code, password, purpose: "reset" },
    });
    if (error) {
      // Non-2xx: the useful message is in the response body, not error.message.
      const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
      const body = (await ctx?.json?.().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: body?.error || error.message };
    }
    const r = (data ?? {}) as { ok?: boolean; error?: string };
    return r.ok ? { ok: true } : { ok: false, error: r.error || "Could not update password" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not update password" };
  }
}
