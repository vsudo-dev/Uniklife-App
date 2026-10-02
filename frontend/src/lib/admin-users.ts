"use client";

/**
 * Admin account control — hold, deactivate, ban, restore and delete a member.
 * Never deletes businesses; those are managed on Admin → Businesses.
 *
 * Everything goes through the `admin-ops` edge function. A status written
 * straight to `profiles` is only a label: the edge function also sets the
 * auth-level ban that actually stops the member signing in.
 */

import { supabase } from "@/lib/supabase/client";
import type { UserStatus } from "@/components/admin/data";

async function invokeOps(body: Record<string, unknown>): Promise<{ ok: boolean; error?: string; data?: Record<string, unknown> }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("admin-ops", { body });
  const json = (data ?? null) as { error?: string } | null;
  if (json?.error) return { ok: false, error: json.error };
  if (error) {
    let msg = error.message || "Request failed";
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        const b = await ctx.json();
        if (b && typeof b.error === "string") msg = b.error;
      }
    } catch {
      /* keep the generic message */
    }
    return { ok: false, error: msg };
  }
  return { ok: true, data: (data ?? {}) as Record<string, unknown> };
}

/**
 * Move a member to a new account state.
 * suspended = "On hold", deactivated = closed but kept, banned = permanent.
 * A reason is required for any state that blocks sign-in.
 */
export async function setUserAccountStatus(
  userId: string,
  status: UserStatus,
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: false, error: "Missing user id" };
  const res = await invokeOps({ action: "set_account_state", user_id: userId, state: status, reason: reason ?? null });
  return { ok: res.ok, error: res.error };
}

/**
 * Permanently delete a member: removes the auth user and the profile row.
 * Businesses stay (owner cleared); payment records stay, unlinked.
 * `confirmEmail` must be the member's email as typed by the admin.
 */
export async function hardDeleteUserProfile(
  userId: string,
  reason: string,
  confirmEmail: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: false, error: "Missing user id" };
  const res = await invokeOps({
    action: "delete_user_profile",
    user_id: userId,
    reason,
    confirm_email: confirmEmail,
  });
  return { ok: res.ok, error: res.error };
}
