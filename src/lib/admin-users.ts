"use client";

/**
 * Admin user-profile ops only — never deletes businesses.
 * Business profiles are managed on Admin → Businesses.
 */

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";
import type { UserStatus } from "@/components/admin/data";

export type DeleteUserMode = "soft" | "hard";

/**
 * Soft-delete: ban the profile so they cannot use the product as an active member.
 * Does not remove auth, does not delete any business rows.
 */
export async function softDeleteUserProfile(
  userId: string,
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  if (!userId) return { ok: false, error: "Missing user id" };

  const { error } = await supabase
    .from("profiles")
    .update({
      account_status: "banned",
      updated_at: new Date().toISOString(),
    })
    .eq("id", userId);

  if (error) return { ok: false, error: error.message };

  void logAuditEvent({
    action: "User Profile Soft-Deleted",
    subjectType: "user",
    subjectId: userId,
    reason: reason || "Admin deleted user profile",
    newValue: { account_status: "banned" },
  });

  return { ok: true };
}

/**
 * Hard-delete: remove Auth user + profile only.
 * Businesses stay in DB (owner_id becomes null via FK).
 * Requires edge function `admin-ops` with service role.
 */
export async function hardDeleteUserProfile(
  userId: string,
  reason?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  if (!userId) return { ok: false, error: "Missing user id" };

  try {
    const { data, error } = await supabase.functions.invoke("admin-ops", {
      body: {
        action: "delete_user_profile",
        user_id: userId,
        reason: reason || null,
      },
    });
    if (error) {
      // Fall back to soft delete if function not available
      const msg = error.message || String(error);
      if (/404|not found|failed to send/i.test(msg)) {
        return softDeleteUserProfile(userId, reason);
      }
      return { ok: false, error: msg };
    }
    const json = data as { error?: string; ok?: boolean } | null;
    if (json?.error) return { ok: false, error: json.error };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function setUserAccountStatus(
  userId: string,
  status: UserStatus,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase
    .from("profiles")
    .update({ account_status: status, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) return { ok: false, error: error.message };
  void logAuditEvent({
    action: "User Status Updated",
    subjectType: "user",
    subjectId: userId,
    newValue: { account_status: status },
  });
  return { ok: true };
}
