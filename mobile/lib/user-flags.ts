/**
 * Per-account "seen it, never again" flags — the Expo mirror of web
 * `frontend/src/lib/user-flags.ts`, backed by the same `user_flags` table
 * (migration 0133).
 *
 * Contract: once dismissed, dismissed on every device, forever. Device
 * storage is only a same-device cache so the next launch hides the surface
 * without waiting a round trip; the server row is the truth.
 */

import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

const LS_PREFIX = "ub.flag.";

function cacheGet(flag: string): boolean {
  return storage.getString(LS_PREFIX + flag) === "1";
}

function cacheSet(flag: string): void {
  storage.setString(LS_PREFIX + flag, "1");
}

/** True when this user has the flag; one server round trip per device, ever. */
export async function hasUserFlag(userId: string | null, flag: string): Promise<boolean> {
  if (cacheGet(flag)) return true;
  if (!supabase || !userId) return false;
  const { data } = await supabase
    .from("user_flags")
    .select("flag")
    .eq("user_id", userId)
    .eq("flag", flag)
    .maybeSingle();
  if (data) cacheSet(flag);
  return !!data;
}

/** Set the flag — cache first so the UI never waits on the network. */
export async function setUserFlag(userId: string | null, flag: string): Promise<void> {
  cacheSet(flag);
  if (!supabase || !userId) return;
  await supabase
    .from("user_flags")
    .upsert({ user_id: userId, flag }, { onConflict: "user_id,flag" });
}
