"use client";

import { slugify } from "../entities";
import { supabase } from "./client";

/* Real Supabase Auth. Sessions persist in the browser; live.ts listens to
   auth-state changes and refreshes user-scoped data (notifications, …).

   Intentionally does NOT statically import the store — that created a client
   module cycle (auth → store → … → auth layout) that broke Turbopack SSR on /login.
*/

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return "Supabase is not configured";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? error.message : null;
}

export async function signUpUser(opts: {
  email: string;
  password: string;
  name: string;
  /** Preferred public @username — falls back to slugified name. */
  handle?: string;
  phone?: string;
  country?: string;
}): Promise<string | null> {
  if (!supabase) return "Supabase is not configured";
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
      },
    },
  });
  return error ? error.message : null;
}

export async function signOutUser(): Promise<void> {
  // Wipe local identity first so UI never keeps showing the previous member
  // while the network sign-out is in flight.
  try {
    const { clearSessionIdentity } = await import("../store");
    clearSessionIdentity();
  } catch {
    /* store unavailable during teardown */
  }

  try {
    // local + global so multi-tab / persisted session cannot reopen private pages
    await supabase?.auth.signOut({ scope: "global" });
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
