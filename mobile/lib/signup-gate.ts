/**
 * Is the platform accepting self-registration right now?
 *
 * The app half of the same gate the web uses. The switch lives in
 * `platform_auth_config.public_signup_enabled` and is read through the
 * `signup_open()` RPC, which migration 0229 made callable by anon on purpose —
 * the login screen has to ask before a session exists.
 *
 * The server has refused self-registration since 0229 (`auth-otp` declines a
 * signup, `check_oauth_signup_allowed` declines a new Google account), but
 * nothing in either client ever asked, so "Create your account" stayed on the
 * sign-in screen with the switch off and led to a wizard that could only fail
 * at the last step.
 *
 * `null` means "not known yet" and callers render neither state for it, because
 * both guesses are visibly wrong. On error it reports OPEN, matching what
 * `signup_open()` itself does with a missing config row: a wasted tap on a
 * closed platform is a far smaller failure than hiding the only way in from
 * everyone because one request failed.
 */

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

let cached: boolean | null = null;

export async function fetchSignupOpen(): Promise<boolean> {
  if (cached !== null) return cached;
  try {
    if (!supabase) return true;
    const { data, error } = await supabase.rpc("signup_open");
    const open = error ? true : data !== false;
    cached = open;
    return open;
  } catch {
    return true;
  }
}

/** `null` while unknown — render neither state until it resolves. */
export function useSignupOpen(): boolean | null {
  const [open, setOpen] = useState<boolean | null>(cached);

  useEffect(() => {
    let live = true;
    void fetchSignupOpen().then((v) => {
      if (live) setOpen(v);
    });
    return () => {
      live = false;
    };
  }, []);

  return open;
}
