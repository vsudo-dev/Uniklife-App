"use client";

/* ---------------------------------------------------------------------------
   Admin — single-user detail bundle + plan grant.

   These read/write ANOTHER user's private rows (posts,
   payments, devices, subscription, activity). RLS forbids that from the
   browser, so everything routes through the `admin-ops` edge function under the
   service role, gated by platform-staff permissions and audit-logged there.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";
import { clearSignupOpenCache } from "@/lib/signup-gate";
import type { JourneyKey } from "@/lib/uniklife";

export type AdminUserSubscription = {
  planKey: string;
  cycle: string;
  status: string;
  source: string;
  currentPeriodEnd: string | null;
  couponCode: string | null;
  updatedAt: string | null;
};

export type AdminUserComp = {
  planKey: string;
  active: boolean;
  expiresAt: string | null;
  reason: string;
  months: number;
};

export type AdminUserSecurity = {
  twofaEnabled: boolean;
  passkeyEnabled: boolean;
  passkeyCount: number;
  phone: string | null;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
};

export type AdminUserPost = {
  id: string;
  kind: string;
  text: string | null;
  like_count: number;
  comment_count: number;
  share_count: number;
  visibility: string | null;
  created_at: string;
  edited_at: string | null;
};

export type AdminUserPayment = {
  id: string;
  plan_key: string;
  cycle: string;
  amount_inr: number;
  discount_inr: number;
  status: string;
  gateway_vendor: string | null;
  method: string | null;
  coupon_code: string | null;
  created_at: string;
};

export type AdminUserDevice = {
  session_id: string;
  platform: string | null;
  device_name: string | null;
  os_name: string | null;
  os_version: string | null;
  client: string | null;
  app_version: string | null;
  last_seen: string | null;
  created_at: string;
};

export type AdminUserActivity = {
  id: string;
  actor_id: string | null;
  /** Who did it — resolved server-side; null for system events. */
  actor_name?: string | null;
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  reason: string | null;
  meta: Record<string, unknown> | null;
  /** What a field / note said before and after, for edits. */
  old_value?: Record<string, unknown> | null;
  new_value?: Record<string, unknown> | null;
  created_at: string;
};

export type AdminUserView = {
  subscription: AdminUserSubscription | null;
  comp: AdminUserComp | null;
  security: AdminUserSecurity;
  counts: { posts: number; payments: number; devices: number };
  posts: AdminUserPost[];
  payments: AdminUserPayment[];
  devices: AdminUserDevice[];
  activity: AdminUserActivity[];
};

async function fnError(err: unknown): Promise<string | null> {
  try {
    const ctx = (err as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      const body = await ctx.json();
      if (body && typeof body.error === "string") return body.error;
    }
  } catch {
    /* ignore */
  }
  return (err as { message?: string })?.message ?? null;
}

/** Full admin view of one user — all private rows via service role. */
export async function fetchAdminUserView(
  userId: string,
): Promise<{ data?: AdminUserView; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!userId) return { error: "This member has no linked account id yet." };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action: "user_admin_view", user_id: userId },
  });
  if (error) {
    return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Failed to load user" };
  }
  const res = (data ?? {}) as { error?: string } & AdminUserView;
  if (res.error) return { error: res.error };
  return {
    data: {
      subscription: res.subscription ?? null,
      comp: res.comp ?? null,
      security: res.security ?? {
        twofaEnabled: false,
        passkeyEnabled: false,
        passkeyCount: 0,
        phone: null,
        lastSignInAt: null,
        emailConfirmed: false,
      },
      counts: res.counts ?? { posts: 0, payments: 0, devices: 0 },
      posts: res.posts ?? [],
      payments: res.payments ?? [],
      devices: res.devices ?? [],
      activity: res.activity ?? [],
    },
  };
}

export type MemberDetailsPatch = Partial<{
  name: string;
  email: string;
  phone: string;
  handle: string;
  city: string;
  district: string;
  company: string;
  industry: string;
  website: string;
  bio: string;
  verified: boolean;
  trust_score: number;
}>;

/**
 * Edit a member's details. Goes through `admin-ops` because email and phone are
 * also the sign-in identity in auth.users, which the browser cannot touch.
 */
export async function updateMemberDetails(
  userId: string,
  fields: MemberDetailsPatch,
): Promise<{ changed?: string[]; warnings?: string[]; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!userId) return { error: "This member has no linked account id yet." };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action: "update_user_details", user_id: userId, fields },
  });
  if (error) return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Could not save the changes" };
  const res = (data ?? {}) as { error?: string; changed?: string[]; warnings?: string[] };
  if (res.error) return { error: res.error };
  return { changed: res.changed ?? [], warnings: res.warnings ?? [] };
}

/**
 * Set a member's level.
 *
 * Replaced `grantUserPlan` when subscriptions were removed (0195). The level
 * is the only thing staff now hand out, and it is mandatory, so there is no
 * "revoke" — only a move to a different level.
 *
 * Written straight to `profiles`: the consistency trigger normalises the key
 * and the check constraint rejects a value that is not one of the five, so a
 * bad write fails loudly here rather than quietly gating content later.
 */
export async function setUserLevel(input: {
  userId: string;
  level: JourneyKey;
  reason?: string;
}): Promise<{ data?: { level: JourneyKey }; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  if (!input.userId) return { error: "This member has no linked account id yet." };

  // Through staff_grant_level (users.write): members' levels are locked (0260)
  // and a direct profiles update is refused unless this flag-setting RPC does it.
  const { data, error } = await supabase.rpc("staff_grant_level", {
    p_user: input.userId,
    p_level: input.level,
    p_reason: input.reason ?? null,
  });
  const res = (data ?? {}) as { ok?: boolean; reason?: string };
  if (error) return { error: error.message || "Could not set the member level" };
  if (res.ok === false) return { error: res.reason === "no_user" ? "No such member" : "Could not set the member level" };

  void logAuditEvent({
    action: "Member Level Changed",
    subjectType: "user",
    subjectId: input.userId,
    reason: input.reason,
    newValue: { level: input.level },
  });

  return { data: { level: input.level } };
}

/* ---------------------------------------------------------------------------
   Public signup policy, and adding a member by hand.

   These two belong together: closing public signup only makes sense if staff
   have a way to let a real person in, and adding people by hand only makes
   sense once the front door is shut.
--------------------------------------------------------------------------- */

export type SignupPolicy = { publicSignupEnabled: boolean };

export async function fetchSignupPolicy(): Promise<{ data?: SignupPolicy; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action: "get_signup_policy" },
  });
  const row = (data ?? {}) as { error?: string; public_signup_enabled?: boolean };
  if (error || row.error) return { error: row.error || error?.message || "Could not read the signup policy" };
  return { data: { publicSignupEnabled: row.public_signup_enabled !== false } };
}

export async function setSignupPolicy(enabled: boolean): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: { action: "set_signup_policy", enabled },
  });
  const row = (data ?? {}) as { error?: string };
  if (error || row.error) return { error: row.error || error?.message || "Could not change the signup policy" };
  // The gate is cached for the session, so without this the admin would flip the
  // switch and still be shown "Create account" until a hard reload.
  clearSignupOpenCache();
  return {};
}

export async function createMember(input: {
  email: string;
  name: string;
  phone?: string;
  level?: string;
  /** Batch code or id. */
  batch?: string;
  membershipTier?: string;
  /** Overrides the batch / membership period: DD/MM/YYYY, 31 Mar 2027 or 2027-03-31. */
  validUntil?: string;
  /** Create the batch if the code is new. */
  createBatch?: boolean;
}): Promise<{ data?: { userId: string; handle: string; note?: string }; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: {
      action: "create_member",
      email: input.email,
      name: input.name,
      phone: input.phone ?? "",
      uniklife_journey: input.level ?? "boss",
      ...(input.batch ? { batch: input.batch, create_batch: input.createBatch === true } : {}),
      ...(input.membershipTier ? { membership_tier: input.membershipTier } : {}),
      ...(input.validUntil ? { valid_until: input.validUntil } : {}),
    },
  });
  const row = (data ?? {}) as { error?: string; user_id?: string; handle?: string; note?: string | null };
  if (error || row.error) return { error: row.error || error?.message || "Could not add the member" };
  return { data: { userId: String(row.user_id), handle: String(row.handle), note: row.note ?? undefined } };
}
