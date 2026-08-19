"use client";

/**
 * Per-account "seen it, never again" flags — the storage behind permanent
 * dismissals (`user_flags`, migration 0133).
 *
 * The contract a dismissal makes here is the strong one: once dismissed,
 * dismissed on every device, forever. localStorage rides along purely as a
 * same-device cache so the next page load hides the surface without waiting a
 * round trip — the server row is the truth, the cache only makes it instant.
 *
 * A flag is presence-only; the row existing is the answer.
 */

import { supabase } from "@/lib/supabase/client";

const LS_PREFIX = "ub.flag.";

function cacheGet(flag: string): boolean {
  try {
    return window.localStorage.getItem(LS_PREFIX + flag) === "1";
  } catch {
    return false;
  }
}

function cacheSet(flag: string): void {
  try {
    window.localStorage.setItem(LS_PREFIX + flag, "1");
  } catch {
    /* private mode — the server row still holds */
  }
}

/**
 * True when the signed-in user has this flag. The local cache answers
 * immediately; the server is asked only when the cache says no, and a server
 * yes back-fills the cache so the question costs one round trip per device,
 * ever.
 */
export async function hasUserFlag(flag: string): Promise<boolean> {
  if (typeof window !== "undefined" && cacheGet(flag)) return true;
  if (!supabase) return false;
  const { data: auth } = await supabase.auth.getSession();
  const uid = auth.session?.user?.id;
  if (!uid) return false;
  const { data } = await supabase
    .from("user_flags")
    .select("flag")
    .eq("user_id", uid)
    .eq("flag", flag)
    .maybeSingle();
  if (data) cacheSet(flag);
  return !!data;
}

/** Set the flag — cache first so the UI never waits on the network. */
export async function setUserFlag(flag: string): Promise<void> {
  cacheSet(flag);
  if (!supabase) return;
  const { data: auth } = await supabase.auth.getSession();
  const uid = auth.session?.user?.id;
  if (!uid) return;
  await supabase
    .from("user_flags")
    .upsert({ user_id: uid, flag }, { onConflict: "user_id,flag" });
}
