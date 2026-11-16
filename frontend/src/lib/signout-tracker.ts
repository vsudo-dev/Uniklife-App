"use client";

/* ---------------------------------------------------------------------------
   Tell a sign-out the member asked for apart from one the server forced
   (this device signed out from another device, or evicted by the device
   limit — the session is deleted and the next token refresh fails).

   Every deliberate sign-out goes through supabase.auth.signOut, so wrapping it
   once and stamping the time is enough: a SIGNED_OUT event with no recent
   stamp came from a failed refresh.
--------------------------------------------------------------------------- */
import { supabase } from "@/lib/supabase/client";

let localSignOutAt = 0;
let installed = false;

export function installSignOutTracker(): void {
  if (installed || !supabase) return;
  installed = true;
  const auth = supabase.auth;
  const original = auth.signOut.bind(auth);
  auth.signOut = (opts) => {
    localSignOutAt = Date.now();
    return original(opts);
  };
}

/** True when the last SIGNED_OUT was not requested on this device. */
export function wasRemoteSignOut(): boolean {
  return Date.now() - localSignOutAt > 15_000;
}

installSignOutTracker();
