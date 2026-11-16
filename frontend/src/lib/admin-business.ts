"use client";

/* Admin control of a business: edit details, hold / deactivate / delete / restore,
   and its activity trail. All through admin-ops so each change is validated and
   written to the audit log with the reason. */

import { invokeAdminOps } from "@/lib/admin-ops";
import type { AdminUserActivity } from "@/lib/admin-user";

export type BusinessState = "draft" | "active" | "suspended" | "deactivated" | "deleted";

export type BusinessDetailsPatch = Partial<{
  name: string;
  category: string;
  industry: string;
  business_type: string;
  city: string;
  district: string;
  blurb: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  gstin: string;
  msme: boolean;
  exporter: boolean;
  years: number;
}>;

export async function updateBusinessDetails(
  businessId: string,
  fields: BusinessDetailsPatch,
): Promise<{ changed?: string[]; error?: string }> {
  const { data, error } = await invokeAdminOps<{ changed?: string[] }>({
    action: "update_business_details",
    business_id: businessId,
    fields,
  });
  if (error) return { error };
  return { changed: data?.changed ?? [] };
}

/** suspended = "On hold". Anything that hides a listing needs a reason. */
export async function setBusinessState(
  businessId: string,
  state: BusinessState,
  reason?: string,
): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({
    action: "set_business_state",
    business_id: businessId,
    state,
    reason: reason ?? null,
  });
  return { error };
}

/** Permanent delete of the business row only — the owner's account is never touched. */
export async function hardDeleteBusiness(
  businessId: string,
  reason: string,
  confirmName: string,
): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({
    action: "delete_business",
    business_id: businessId,
    reason,
    confirm_name: confirmName,
  });
  return { error };
}

export async function fetchBusinessActivity(
  businessId: string,
): Promise<{ activity?: AdminUserActivity[]; error?: string }> {
  const { data, error } = await invokeAdminOps<{ activity?: AdminUserActivity[] }>({
    action: "business_activity",
    business_id: businessId,
  });
  if (error) return { error };
  return { activity: data?.activity ?? [] };
}
