"use client";

/**
 * Is the platform accepting self-registration right now?
 *
 * The switch lives in `platform_auth_config.public_signup_enabled` and is read
 * through the `signup_open()` RPC, which migration 0229 made callable by anon
 * on purpose: the login screen has to ask before a session exists. It exposes
 * one boolean about the platform and nothing about any person.
 *
 * The server side of this gate has worked since 0229 — `auth-otp` refuses a
 * signup and `check_oauth_signup_allowed` refuses a new Google account. What
 * was missing is exactly this: nothing in the UI ever asked, so "Create
 * account" and "Join" stayed on screen with the switch off and sent people to
 * a form that could only fail at the last step.
 *
 * THREE STATES, NOT TWO
 *
 * `null` means "not known yet". Callers render nothing for it rather than
 * guessing, because both guesses are visibly wrong: assuming open flashes
 * "Create account" onto a closed platform, and assuming closed hides it for a
 * moment on an open one. One request, cached for the session, so the unknown
 * window is short.
 *
 * On error it reports OPEN, matching what `signup_open()` itself does with a
 * missing config row. A wasted click on a platform that is actually closed is
 * a much smaller failure than hiding the only way in from everybody because a
 * request failed.
 */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

let cached: boolean | null = null;
let inflight: Promise<boolean> | null = null;

export async function fetchSignupOpen(): Promise<boolean> {
  if (cached !== null) return cached;
  if (inflight) return inflight;

  inflight = (async () => {
    if (!supabase) return true;
    try {
      const { data, error } = await supabase.rpc("signup_open");
      // Only `false` closes it. Anything else — null, an error, an unexpected
      // shape — leaves the door open, as the RPC's own coalesce does.
      const open = error ? true : data !== false;
      cached = open;
      return open;
    } catch {
      return true;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** Let the admin toggle take effect without a hard reload. */
export function clearSignupOpenCache() {
  cached = null;
  inflight = null;
}

/** `null` while unknown — render neither state until it resolves. */
export function useSignupOpen(): boolean | null {
  const [open, setOpen] = useState<boolean | null>(cached);

  useEffect(() => {
    if (cached !== null) {
      setOpen(cached);
      return;
    }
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
