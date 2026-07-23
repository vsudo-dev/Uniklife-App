"use client";

/* ---------------------------------------------------------------------------
   Admin — single-user detail bundle + plan grant.

   These read/write ANOTHER user's private rows (posts, products, RFQs,
   payments, devices, subscription, activity). RLS forbids that from the
   browser, so everything routes through the `admin-ops` edge function under the
   service role, gated by platform-staff permissions and audit-logged there.
--------------------------------------------------------------------------- */

import { supabase } from "@/lib/supabase/client";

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

export type AdminUserProduct = {
  id: string;
  slug: string | null;
  title: string;
  price: number | null;
  currency: string | null;
  city: string | null;
  active: boolean | null;
  created_at: string;
  business_id: string;
  business_name: string;
};

export type AdminUserRfq = {
  id: string;
  title: string;
  category: string | null;
  city: string | null;
  budget: string | null;
  status: string;
  quote_count: number;
  closes_at: string | null;
  created_at: string;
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
  action: string;
  subject_type: string | null;
  subject_id: string | null;
  reason: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
};

export type AdminUserView = {
  subscription: AdminUserSubscription | null;
  comp: AdminUserComp | null;
  security: AdminUserSecurity;
  counts: { posts: number; products: number; rfqs: number; payments: number; devices: number };
  posts: AdminUserPost[];
  products: AdminUserProduct[];
  rfqs: AdminUserRfq[];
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
  if (!supabase) return { error: "Supabase not configured" };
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
      counts: res.counts ?? { posts: 0, products: 0, rfqs: 0, payments: 0, devices: 0 },
      posts: res.posts ?? [],
      products: res.products ?? [],
      rfqs: res.rfqs ?? [],
      payments: res.payments ?? [],
      devices: res.devices ?? [],
      activity: res.activity ?? [],
    },
  };
}

export type GrantPlanResult = {
  planKey: string;
  cycle: string;
  months: number;
  currentPeriodEnd: string | null;
};

/**
 * Admin grant a plan for a duration. `planKey: "free"` revokes any grant.
 * `months` is the raw duration (the UI multiplies years × 12).
 */
export async function grantUserPlan(input: {
  userId: string;
  planKey: string;
  cycle: "monthly" | "yearly";
  months: number;
  reason?: string;
}): Promise<{ data?: GrantPlanResult; error?: string }> {
  if (!supabase) return { error: "Supabase not configured" };
  if (!input.userId) return { error: "This member has no linked account id yet." };
  const { data, error } = await supabase.functions.invoke("admin-ops", {
    body: {
      action: "grant_plan",
      user_id: input.userId,
      plan_key: input.planKey,
      cycle: input.cycle,
      months: input.months,
      reason: input.reason ?? null,
    },
  });
  if (error) {
    return { error: (data as { error?: string } | null)?.error || (await fnError(error)) || "Grant failed" };
  }
  const res = (data ?? {}) as { error?: string; plan_key?: string; cycle?: string; months?: number; current_period_end?: string | null };
  if (res.error) return { error: res.error };
  return {
    data: {
      planKey: res.plan_key ?? input.planKey,
      cycle: res.cycle ?? input.cycle,
      months: res.months ?? input.months,
      currentPeriodEnd: res.current_period_end ?? null,
    },
  };
}
