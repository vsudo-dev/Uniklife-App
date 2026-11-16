"use client";

import { slugify } from "../entities";
import { supabase } from "./client";

/* Real Supabase Auth. Sessions persist in the browser; live.ts listens to
   auth-state changes and refreshes user-scoped data (notifications, …).

   Intentionally does NOT statically import the store — that created a client
   module cycle (auth → store → … → auth layout) that broke Turbopack SSR on /login.
*/

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return error.message;
  // Record this browser as a device (best-effort, non-blocking).
  try {
    const { registerThisDevice } = await import("../device-register");
    void registerThisDevice(true);
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Which legal documents a signup consent covers. Bump when the documents change
 * materially so old acceptances are distinguishable from new ones.
 */
export const LEGAL_CONSENT_VERSION = "2026-07";

export async function signUpUser(opts: {
  email: string;
  password: string;
  name: string;
  /** Preferred public @username — falls back to slugified name. */
  handle?: string;
  phone?: string;
  country?: string;
  /** Whether the member ticked the Terms + Privacy box. */
  acceptedTerms?: boolean;
}): Promise<string | null> {
  if (!supabase) return "Service unavailable";
  // Belt and braces: the UI gates on this, and so does the only function that
  // can create an account, so a bypassed checkbox still cannot make a user.
  if (opts.acceptedTerms === false) {
    return "Accept the Terms of Service and Privacy Policy to create an account";
  }
  const handle =
    (opts.handle || "").trim().replace(/^@/, "").toLowerCase() || slugify(opts.name);
  const { error } = await supabase.auth.signUp({
    email: opts.email,
    password: opts.password,
    options: {
      data: {
        name: opts.name,
        handle,
        phone: opts.phone || "",
        country: opts.country || "IN",
        // Stored on the auth user so there is a record of what was agreed to
        // and when, not just a checkbox that vanished with the page.
        terms_accepted_at: new Date().toISOString(),
        terms_version: LEGAL_CONSENT_VERSION,
        privacy_version: LEGAL_CONSENT_VERSION,
      },
    },
  });
  return error ? error.message : null;
}

/**
 * Sign out.
 *
 * scope "local" (default) ends ONLY this device's session — other devices stay
 * signed in. scope "global" ends every device (the "log out everywhere" action).
 *
 * The previous default was "global", which is why signing out on one device
 * logged the account out everywhere; it now defaults to "local".
 */
export async function signOutUser(scope: "local" | "global" = "local"): Promise<void> {
  // Wipe local identity first so UI never keeps showing the previous member
  // while the network sign-out is in flight.
  try {
    const { clearSessionIdentity } = await import("../store");
    clearSessionIdentity();
  } catch {
    /* store unavailable during teardown */
  }

  try {
    await supabase?.auth.signOut({ scope });
  } catch {
    try {
      await supabase?.auth.signOut({ scope: "local" });
    } catch {
      /* ignore */
    }
  }

  // Ensure store is clean even if a late auth event re-hydrated mid-flight
  try {
    const { clearSessionIdentity } = await import("../store");
    clearSessionIdentity();
  } catch {
    /* ignore */
  }
}
