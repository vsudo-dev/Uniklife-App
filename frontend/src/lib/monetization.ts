"use client";

import { supabase } from "@/lib/supabase/client";
import { peekAffiliate } from "@/lib/affiliates";
import type { BillingCycle, Plan, PlanId } from "@/lib/plans";

/* ---------------------------------------------------------------------------
   Monetization — plans, coupons, comps, gateways, payments (Supabase-backed)
--------------------------------------------------------------------------- */

export type DbPlan = {
  id: string;
  key: string;
  name: string;
  tagline: string;
  monthly: number | null;
  yearly: number | null;
  popular: boolean;
  ai_credits: string;
  storage: string;
  highlights: string[];
  sort_order: number;
  active: boolean;
  /* Columns that existed on the table but were editable by nobody until now —
     set once by a migration and then frozen. */
  is_public: boolean;
  badge_text: string | null;
  trial_days: number;
  grace_period_days: number;
  gst_percentage: number;
  /** Sell this cycle at all. Distinct from the price being null, which means
      "contact sales" rather than "not offered". */
  monthly_enabled: boolean;
  yearly_enabled: boolean;
  /** Subscriber badge beside the wordmark: "PRO", "MAX", or null for free. */
  tier_tag: string | null;
  tier_tag_from: string | null;
  tier_tag_to: string | null;
};

export type DbCoupon = {
  id: string;
  code: string;
  kind: "percent" | "flat";
  value: number;
  applies_to: string;
  active: boolean;
  uses: number;
  max_uses: number | null;
  max_uses_per_user: number;
  allowed_emails: string[];
  starts_at: string | null;
  expires_at: string | null;
  note: string;
};

export type DbComp = {
  id: string;
  name: string;
  email: string;
  plan_key: string;
  months: number;
  reason: string;
  active: boolean;
  starts_at: string;
  expires_at: string | null;
};

export type PaymentGateway = {
  id: string;
  vendor: string;
  name: string;
  enabled: boolean;
  is_default: boolean;
  mode: "test" | "live";
  public_key: string;
  secret_key: string;
  webhook_secret: string;
  merchant_id: string;
  config: Record<string, unknown>;
  last_test_at: string | null;
  last_test_ok: boolean | null;
  last_test_error: string | null;
  notes: string;
};

export type DbPayment = {
  id: string;
  user_id: string | null;
  email: string | null;
  plan_key: string;
  cycle: string;
  amount_inr: number;
  discount_inr: number;
  status: string;
  gateway_vendor: string | null;
  coupon_code: string | null;
  method: string | null;
  created_at: string;
};

export type GatewayVendorDef = {
  id: string;
  label: string;
  region?: string;
  docs: string;
  fields: ("public_key" | "secret_key" | "webhook_secret" | "merchant_id")[];
  hint: string;
};

export const GATEWAY_VENDORS: GatewayVendorDef[] = [
  {
    id: "razorpay",
    label: "Razorpay",
    region: "India",
    docs: "https://razorpay.com/docs/",
    fields: ["public_key", "secret_key", "webhook_secret"],
    hint: "Key ID + Key Secret. Best default for India UPI/cards.",
  },
  {
    id: "cashfree",
    label: "Cashfree",
    region: "India",
    docs: "https://docs.cashfree.com/",
    fields: ["public_key", "secret_key", "webhook_secret", "merchant_id"],
    hint: "App ID + Secret. Strong UPI + payouts.",
  },
  {
    id: "phonepe",
    label: "PhonePe PG",
    region: "India",
    docs: "https://developer.phonepe.com/",
    fields: ["merchant_id", "secret_key", "public_key"],
    hint: "Merchant ID + salt key. Huge India wallet share.",
  },
  {
    id: "payu",
    label: "PayU",
    region: "India",
    docs: "https://docs.payu.in/",
    fields: ["public_key", "secret_key", "merchant_id"],
    hint: "Merchant key + salt. Legacy India favourite.",
  },
  {
    id: "paytm",
    label: "Paytm",
    region: "India",
    docs: "https://business.paytm.com/docs/",
    fields: ["merchant_id", "public_key", "secret_key"],
    hint: "MID + merchant key.",
  },
  {
    id: "instamojo",
    label: "Instamojo",
    region: "India",
    docs: "https://docs.instamojo.com/",
    fields: ["public_key", "secret_key"],
    hint: "Simple payment links + API for MSMEs.",
  },
  {
    id: "stripe",
    label: "Stripe",
    docs: "https://stripe.com/docs",
    fields: ["public_key", "secret_key", "webhook_secret"],
    hint: "pk_ / sk_ keys. Cards + international.",
  },
  {
    id: "paypal",
    label: "PayPal",
    docs: "https://developer.paypal.com/",
    fields: ["public_key", "secret_key"],
    hint: "Client ID + secret.",
  },
  {
    id: "custom",
    label: "Custom / manual",
    docs: "",
    fields: ["public_key", "secret_key", "webhook_secret", "merchant_id"],
    hint: "Bank transfer / custom gateway adapter.",
  },
];

const MASK = "••••••••";
const isMask = (v?: string | null) => !v || v === MASK || /^•+$/.test(v);

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function n(v: unknown) {
  if (v == null || v === "") return null;
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : null;
}
function b(v: unknown, fb = false) {
  return typeof v === "boolean" ? v : fb;
}

function mask(v?: string | null) {
  return v ? MASK : "";
}

/* --------------------------------- Plans ---------------------------------- */

export function dbPlanToUi(p: DbPlan): Plan {
  return {
    id: p.key as PlanId,
    name: p.name,
    tagline: p.tagline,
    monthly: p.monthly,
    yearly: p.yearly,
    popular: p.popular,
    aiCredits: p.ai_credits,
    storage: p.storage,
    highlights: p.highlights ?? [],
    // Without these the pricing card cannot tell that a cycle was withdrawn and
    // happily renders a monthly price for a plan sold yearly only.
    monthlyEnabled: p.monthly_enabled,
    yearlyEnabled: p.yearly_enabled,
  };
}

/**
 * Plans, either raw for admin or as customers should be shown them.
 *
 * includeInactive = true is the admin path and returns the columns exactly as
 * stored, because the editor has to show and change the real values.
 *
 * includeInactive = false is every customer-facing surface — the pricing screen
 * and the checkout modal — and there the answer has to respect the global
 * "monthly billing on the front end" switch as well as each plan's own flag.
 *
 * That switch lives in system_settings, which anon deliberately cannot read; the
 * pricing page has to work signed out, so the effective value is fetched through
 * public_plans(), a SECURITY DEFINER RPC that already returns monthly_enabled
 * ANDed with it. Only that one boolean is overlaid — every other field still comes
 * from the table, which anon can read and which is what renders the page today.
 *
 * If the RPC fails the table's own flags stand. That errs toward showing monthly
 * when the switch cannot be read, which is the recoverable direction: a customer
 * sees a cycle they should not have been offered, rather than the pricing page
 * losing its prices.
 */
export async function listPlans(includeInactive = true): Promise<{ data: DbPlan[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  let q = supabase.from("subscription_plans").select("*").order("sort_order");
  if (!includeInactive) q = q.eq("active", true);

  // Only for customer-facing calls; admin must never see a masked value.
  // Awaited in a try/catch rather than chained: supabase's builder resolves to a
  // PromiseLike, which has no .catch().
  let effectiveMonthly: Map<string, boolean> | null = null;
  if (!includeInactive) {
    try {
      const { data: rows, error: e } = await supabase.rpc("public_plans");
      if (!e && Array.isArray(rows)) {
        effectiveMonthly = new Map<string, boolean>();
        for (const r of rows as { key?: string; monthly_enabled?: boolean }[]) {
          if (r?.key) effectiveMonthly.set(r.key, r.monthly_enabled === true);
        }
      }
    } catch {
      // Leave null — the table's own flags stand. See the note above.
    }
  }

  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      const highs = Array.isArray(row.highlights)
        ? (row.highlights as unknown[]).map(String)
        : [];
      return {
        id: s(row.id),
        key: s(row.key),
        name: s(row.name),
        tagline: s(row.tagline),
        monthly: n(row.monthly),
        yearly: n(row.yearly),
        popular: b(row.popular),
        ai_credits: s(row.ai_credits),
        storage: s(row.storage),
        highlights: highs,
        sort_order: n(row.sort_order) ?? 0,
        active: b(row.active, true),
        is_public: b(row.is_public, true),
        badge_text: s(row.badge_text) || null,
        trial_days: n(row.trial_days) ?? 0,
        grace_period_days: n(row.grace_period_days) ?? 0,
        gst_percentage: n(row.gst_percentage) ?? 0,
        // Default true so a plan created before these columns existed keeps selling
        // both cycles rather than silently going off sale.
        /**
         * The effective flag on customer-facing calls, the raw column for admin.
         * A plan missing from the RPC's answer keeps its own value rather than
         * being treated as disabled.
         */
        monthly_enabled: effectiveMonthly
          ? (effectiveMonthly.get(s(row.key)) ?? b(row.monthly_enabled, true))
          : b(row.monthly_enabled, true),
        yearly_enabled: b(row.yearly_enabled, true),
        tier_tag: s(row.tier_tag) || null,
        tier_tag_from: s(row.tier_tag_from) || null,
        tier_tag_to: s(row.tier_tag_to) || null,
      };
    }),
  };
}

export async function savePlan(plan: Partial<DbPlan> & { key: string; name: string }): Promise<{
  data?: DbPlan;
  error?: string;
}> {
  if (!supabase) return { error: "Service unavailable" };
  const key = plan.key.trim().toLowerCase().replace(/\s+/g, "_");
  const row = {
    key,
    name: plan.name.trim(),
    tagline: plan.tagline ?? "",
    monthly: plan.monthly ?? null,
    yearly: plan.yearly ?? null,
    popular: !!plan.popular,
    ai_credits: plan.ai_credits ?? "",
    storage: plan.storage ?? "",
    highlights: plan.highlights ?? [],
    sort_order: plan.sort_order ?? 0,
    active: plan.active !== false,
    // Everything below was on the table but written by no code path, so an admin
    // edit silently reverted it to whatever the migration seeded.
    is_public: plan.is_public !== false,
    badge_text: plan.badge_text?.trim() || null,
    trial_days: Math.max(0, Number(plan.trial_days ?? 0) || 0),
    grace_period_days: Math.max(0, Number(plan.grace_period_days ?? 0) || 0),
    gst_percentage: Math.max(0, Number(plan.gst_percentage ?? 0) || 0),
    monthly_enabled: plan.monthly_enabled !== false,
    yearly_enabled: plan.yearly_enabled !== false,
    tier_tag: plan.tier_tag?.trim().toUpperCase() || null,
    tier_tag_from: plan.tier_tag_from?.trim() || null,
    tier_tag_to: plan.tier_tag_to?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (plan.id) {
    const { data, error } = await supabase
      .from("subscription_plans")
      .update(row)
      .eq("id", plan.id)
      .select("*")
      .single();
    if (error) return { error: error.message };
    return listPlans().then((r) => ({
      data: r.data.find((p) => p.id === (data as { id: string }).id),
      error: r.error,
    }));
  }
  const { data, error } = await supabase.from("subscription_plans").insert(row).select("*").single();
  if (error) return { error: error.message };
  const mapped = (await listPlans()).data.find((p) => p.id === (data as { id: string }).id);
  return { data: mapped };
}

export async function deletePlan(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: row } = await supabase.from("subscription_plans").select("key").eq("id", id).maybeSingle();
  if (row && s((row as { key: string }).key) === "free") {
    return { error: "Cannot delete the Free plan" };
  }
  const { error } = await supabase.from("subscription_plans").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

/* -------------------------------- Coupons --------------------------------- */

export async function listCoupons(): Promise<{ data: DbCoupon[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("billing_coupons")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        code: s(row.code).toUpperCase(),
        kind: (s(row.kind, "percent") as "percent" | "flat") || "percent",
        value: n(row.value) ?? 0,
        applies_to: s(row.applies_to, "all"),
        active: b(row.active, true),
        uses: n(row.uses) ?? 0,
        max_uses: n(row.max_uses),
        max_uses_per_user: n(row.max_uses_per_user) ?? 1,
        allowed_emails: Array.isArray(row.allowed_emails)
          ? (row.allowed_emails as unknown[]).map((e) => String(e).toLowerCase())
          : [],
        starts_at: row.starts_at ? s(row.starts_at) : null,
        expires_at: row.expires_at ? s(row.expires_at) : null,
        note: s(row.note),
      };
    }),
  };
}

export async function saveCoupon(
  c: Partial<DbCoupon> & { code: string; kind: "percent" | "flat"; value: number },
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const row = {
    code: c.code.trim().toUpperCase(),
    kind: c.kind,
    value: c.value,
    applies_to: c.applies_to || "all",
    active: c.active !== false,
    max_uses: c.max_uses ?? null,
    max_uses_per_user: c.max_uses_per_user ?? 1,
    allowed_emails: (c.allowed_emails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean),
    starts_at: c.starts_at || new Date().toISOString(),
    expires_at: c.expires_at || null,
    note: c.note || "",
    updated_at: new Date().toISOString(),
  };
  if (c.id) {
    const { error } = await supabase.from("billing_coupons").update(row).eq("id", c.id);
    if (error) return { error: error.message };
    return {};
  }
  const { error } = await supabase.from("billing_coupons").insert(row);
  if (error) return { error: error.message };
  return {};
}

export async function deleteCouponDb(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("billing_coupons").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export async function toggleCouponDb(id: string, active: boolean): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase
    .from("billing_coupons")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export type CouponCheckResult =
  | { ok: true; coupon: DbCoupon; finalAmount: number; discount: number }
  | { ok: false; error: string };

/** Validate coupon for a user + plan (global limit, per-user limit, email whitelist, expiry). */
/**
 * Check a code before paying.
 *
 * Server-side, via p_coupon_check. It used to read billing_coupons directly and pull
 * every coupon to the browser to find one row — which only worked because that table
 * was world-readable, exposing unreleased codes and the email addresses on private
 * ones. The RPC answers the one question asked and nothing more, and takes the
 * caller's identity from the session rather than from arguments.
 *
 * This is a preview only. The checkout function re-validates from scratch before any
 * money moves, so a disagreement here can cost the customer a confusing dialog but
 * never a wrong charge.
 */
export async function validateCoupon(input: {
  code: string;
  planKey: string;
  amount: number;
  userId?: string | null;
  email?: string | null;
}): Promise<CouponCheckResult> {
  if (!supabase) return { ok: false, error: "Billing offline" };
  const { data, error } = await supabase.rpc("p_coupon_check", {
    p_code: input.code.trim().toUpperCase(),
    p_plan: input.planKey,
    p_amount: input.amount,
  });
  if (error) return { ok: false, error: "Could not check that coupon" };

  const r = (data ?? {}) as Record<string, unknown>;
  if (r.ok !== true) return { ok: false, error: s(r.error, "Invalid coupon code") };

  const discount = Math.max(0, Math.round(Number(r.discount ?? 0)));
  return {
    ok: true,
    // Only the fields the dialog needs; the RPC deliberately does not return usage
    // counts or the email allow-list, so those stay at their harmless defaults.
    coupon: {
      id: s(r.id),
      code: s(r.code),
      kind: (s(r.kind, "percent") as DbCoupon["kind"]) || "percent",
      value: Number(r.value ?? 0),
      applies_to: s(r.applies_to, "all"),
      active: true,
      uses: 0,
      max_uses: null,
      max_uses_per_user: 0,
      allowed_emails: [],
      starts_at: "",
      expires_at: r.expires_at ? s(r.expires_at) : null,
      note: "",
    },
    finalAmount: Math.max(0, Math.round(Number(r.final_amount ?? input.amount))),
    discount,
  };
}

/* --------------------------------- Comps ---------------------------------- */

export async function listComps(): Promise<{ data: DbComp[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("complimentary_memberships")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        name: s(row.name),
        email: s(row.email),
        plan_key: s(row.plan_key),
        months: n(row.months) ?? 12,
        reason: s(row.reason),
        active: b(row.active, true),
        starts_at: s(row.starts_at),
        expires_at: row.expires_at ? s(row.expires_at) : null,
      };
    }),
  };
}

export async function grantCompDb(input: {
  name: string;
  email: string;
  plan_key: string;
  months: number;
  reason: string;
}): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: user } = await supabase.auth.getUser();
  const months = Math.max(1, input.months || 12);
  const expires = new Date();
  expires.setMonth(expires.getMonth() + months);
  const email = input.email.trim().toLowerCase();

  const { data: profile } = await supabase
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();

  const { error } = await supabase.from("complimentary_memberships").insert({
    name: input.name.trim(),
    email,
    user_id: profile ? s((profile as { id: string }).id) : null,
    plan_key: input.plan_key,
    months,
    reason: input.reason || "Granted by admin",
    active: true,
    expires_at: expires.toISOString(),
    granted_by: user.user?.id ?? null,
  });
  if (error) return { error: error.message };

  if (profile) {
    await supabase.from("user_subscriptions").upsert({
      user_id: s((profile as { id: string }).id),
      plan_key: input.plan_key,
      cycle: "monthly",
      status: "comp",
      source: "comp",
      current_period_end: expires.toISOString(),
      updated_at: new Date().toISOString(),
    });
  }
  return {};
}

export async function revokeCompDb(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase
    .from("complimentary_memberships")
    .update({ active: false })
    .eq("id", id);
  if (error) return { error: error.message };
  return {};
}

/* ------------------------------- Gateways --------------------------------- */

export function emptyGateway(vendor = "razorpay"): PaymentGateway {
  const d = GATEWAY_VENDORS.find((v) => v.id === vendor);
  return {
    id: "",
    vendor,
    name: d?.label ?? vendor,
    enabled: false,
    is_default: false,
    mode: "test",
    public_key: "",
    secret_key: "",
    webhook_secret: "",
    merchant_id: "",
    config: {},
    last_test_at: null,
    last_test_ok: null,
    last_test_error: null,
    notes: "",
  };
}

/**
 * The gateway a customer will actually pay through.
 *
 * Separate from listGateways because that one selects `*` from payment_gateways,
 * which is staff-only — it holds the secret and webhook keys. For everyone else it
 * returns nothing, and the checkout dialog was reading that emptiness as "manual",
 * telling every real customer their card payment would be handled by hand.
 *
 * payment_gateways_public is the view that exists for this: vendor, name, mode and
 * the publishable key, no secrets.
 */
export async function listPublicGateways(): Promise<{
  data: { vendor: string; name: string; enabled: boolean; is_default: boolean; mode: string }[];
}> {
  if (!supabase) return { data: [] };
  const { data } = await supabase
    .from("payment_gateways_public")
    .select("vendor, name, enabled, is_default, mode")
    .order("sort_order", { ascending: true });
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        vendor: s(row.vendor),
        name: s(row.name),
        enabled: b(row.enabled),
        is_default: b(row.is_default),
        mode: s(row.mode, "test"),
      };
    }),
  };
}

export async function listGateways(): Promise<{ data: PaymentGateway[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("payment_gateways")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        vendor: s(row.vendor),
        name: s(row.name),
        enabled: b(row.enabled),
        is_default: b(row.is_default),
        mode: (s(row.mode, "test") as "test" | "live") || "test",
        public_key: row.public_key ? mask(String(row.public_key)) : "",
        secret_key: row.secret_key ? mask(String(row.secret_key)) : "",
        webhook_secret: row.webhook_secret ? mask(String(row.webhook_secret)) : "",
        merchant_id: s(row.merchant_id),
        config: (row.config && typeof row.config === "object" ? row.config : {}) as Record<
          string,
          unknown
        >,
        last_test_at: row.last_test_at ? s(row.last_test_at) : null,
        last_test_ok: typeof row.last_test_ok === "boolean" ? row.last_test_ok : null,
        last_test_error: row.last_test_error ? s(row.last_test_error) : null,
        notes: s(row.notes),
      };
    }),
  };
}

export async function saveGateway(g: PaymentGateway): Promise<{ data?: PaymentGateway; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  let public_key = g.public_key;
  let secret_key = g.secret_key;
  let webhook_secret = g.webhook_secret;
  if (g.id && (isMask(public_key) || isMask(secret_key) || isMask(webhook_secret))) {
    const { data: cur } = await supabase
      .from("payment_gateways")
      .select("public_key, secret_key, webhook_secret")
      .eq("id", g.id)
      .maybeSingle();
    if (cur) {
      if (isMask(public_key)) public_key = String((cur as { public_key?: string }).public_key ?? "");
      if (isMask(secret_key)) secret_key = String((cur as { secret_key?: string }).secret_key ?? "");
      if (isMask(webhook_secret))
        webhook_secret = String((cur as { webhook_secret?: string }).webhook_secret ?? "");
    }
  }
  if (g.is_default) {
    await supabase.from("payment_gateways").update({ is_default: false }).neq("id", g.id || "00000000-0000-0000-0000-000000000000");
  }
  const row = {
    vendor: g.vendor,
    name: g.name.trim() || g.vendor,
    enabled: !!g.enabled,
    is_default: !!g.is_default,
    mode: g.mode,
    public_key: public_key || null,
    secret_key: secret_key || null,
    webhook_secret: webhook_secret || null,
    merchant_id: g.merchant_id || null,
    config: g.config ?? {},
    notes: g.notes || "",
    updated_at: new Date().toISOString(),
  };
  if (g.id) {
    const { error } = await supabase.from("payment_gateways").update(row).eq("id", g.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await supabase.from("payment_gateways").insert(row);
    if (error) return { error: error.message };
  }
  const list = await listGateways();
  return { data: list.data.find((x) => x.vendor === g.vendor && x.name === g.name), error: list.error };
}

export async function deleteGateway(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.from("payment_gateways").delete().eq("id", id);
  if (error) return { error: error.message };
  return {};
}

export async function testGateway(g: PaymentGateway): Promise<{
  ok: boolean;
  detail: string;
}> {
  const t0 = Date.now();
  let secret = g.secret_key;
  let pub = g.public_key;
  if (supabase && g.id && (isMask(secret) || isMask(pub))) {
    const { data: cur } = await supabase
      .from("payment_gateways")
      .select("public_key, secret_key")
      .eq("id", g.id)
      .maybeSingle();
    if (cur) {
      if (isMask(secret)) secret = String((cur as { secret_key?: string }).secret_key ?? "");
      if (isMask(pub)) pub = String((cur as { public_key?: string }).public_key ?? "");
    }
  }
  let ok = false;
  let detail = "";
  try {
    if (g.vendor === "razorpay") {
      if (!pub || !secret) return { ok: false, detail: "Key ID and secret required" };
      const auth = typeof btoa !== "undefined" ? btoa(`${pub}:${secret}`) : "";
      const res = await fetch("https://api.razorpay.com/v1/payments?count=1", {
        headers: { Authorization: `Basic ${auth}` },
      });
      ok = res.ok || res.status === 200;
      if (res.status === 401) return { ok: false, detail: "Invalid Razorpay credentials" };
      detail = ok ? `Razorpay ${g.mode} keys accepted` : `HTTP ${res.status}`;
    } else if (g.vendor === "stripe") {
      if (!secret) return { ok: false, detail: "Secret key required" };
      const res = await fetch("https://api.stripe.com/v1/balance", {
        headers: { Authorization: `Bearer ${secret}` },
      });
      ok = res.ok;
      if (res.status === 401) return { ok: false, detail: "Invalid Stripe key" };
      detail = ok ? "Stripe key accepted" : `HTTP ${res.status}`;
    } else {
      ok = !!(pub || secret || g.merchant_id);
      detail = ok
        ? `${g.vendor} credentials present (${Date.now() - t0}ms). Live charge on checkout.`
        : "Add credentials first";
    }
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "Test failed" };
  }
  if (supabase && g.id) {
    await supabase
      .from("payment_gateways")
      .update({
        last_test_at: new Date().toISOString(),
        last_test_ok: ok,
        last_test_error: ok ? null : detail,
      })
      .eq("id", g.id);
  }
  return { ok, detail };
}

/* -------------------------------- Payments -------------------------------- */

export async function listPayments(limit = 50): Promise<{ data: DbPayment[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      return {
        id: s(row.id),
        user_id: row.user_id ? s(row.user_id) : null,
        email: row.email ? s(row.email) : null,
        plan_key: s(row.plan_key),
        cycle: s(row.cycle),
        amount_inr: n(row.amount_inr) ?? 0,
        discount_inr: n(row.discount_inr) ?? 0,
        status: s(row.status),
        gateway_vendor: row.gateway_vendor ? s(row.gateway_vendor) : null,
        coupon_code: row.coupon_code ? s(row.coupon_code) : null,
        method: row.method ? s(row.method) : null,
        created_at: s(row.created_at),
      };
    }),
  };
}

/** Complete a checkout: re-check coupon, record payment, redeem, set subscription. */
export async function completeCheckout(input: {
  planKey: string;
  cycle: BillingCycle;
  /** amount/discount/listAmount/gatewayVendor are accepted for call-site
      compatibility but are IGNORED — the server re-derives price + discount.
      A trusted client price is exactly the free-upgrade hole we're closing. */
  amount?: number;
  discount?: number;
  listAmount?: number;
  couponCode?: string | null;
  couponId?: string | null;
  method?: string;
  gatewayVendor?: string | null;
}): Promise<{
  error?: string;
  paymentId?: string;
  /** true when a $0 (free/full-comp) subscription was activated server-side. */
  activated?: boolean;
  /** true when a paid amount is due — subscription NOT granted; needs a real
      gateway payment (completed via payments-webhook). */
  requiresPayment?: boolean;
  amount?: number;
  /** Razorpay order to open Standard Checkout with (null if RZP not configured). */
  razorpayOrderId?: string | null;
  razorpayKeyId?: string | null;
}> {
  if (!supabase) return { error: "Service unavailable" };

  // Server-authoritative: all pricing, coupon validation, payment recording and
  // subscription granting happen in the `checkout` edge function under the
  // service role. The browser can no longer write payments / user_subscriptions
  // (RLS 0051), so a plan cannot be self-granted for free.
  /* Who sent this buyer, if anyone did.
   *
   * Read here rather than passed in, so every existing call site attributes
   * correctly without being touched. The server does not trust it: it resolves
   * the code against an active partner with an approved enrolment, and drops it
   * otherwise. A stale link can therefore never fail a purchase. */
  const attribution = peekAffiliate();

  const { data, error } = await supabase.functions.invoke("checkout", {
    body: {
      planKey: input.planKey,
      cycle: input.cycle,
      couponCode: input.couponCode ?? null,
      affiliateCode: attribution?.code ?? null,
      affiliateOffer: attribution?.offer ?? null,
    },
  });
  if (error) {
    // functions.invoke surfaces non-2xx as an error with the JSON body attached.
    const msg =
      (data as { error?: string } | null)?.error ||
      (await extractFnError(error)) ||
      "Checkout failed";
    return { error: msg };
  }
  const res = (data ?? {}) as {
    error?: string;
    activated?: boolean;
    requiresPayment?: boolean;
    paymentId?: string;
    amount?: number;
    razorpayOrderId?: string | null;
    razorpayKeyId?: string | null;
  };
  if (res.error) return { error: res.error };

  return {
    paymentId: res.paymentId,
    activated: !!res.activated,
    requiresPayment: !!res.requiresPayment,
    amount: res.amount,
    razorpayOrderId: res.razorpayOrderId ?? null,
    razorpayKeyId: res.razorpayKeyId ?? null,
  };
}

/**
 * Verify a Razorpay Standard Checkout success server-side (HMAC signature) and
 * grant the subscription. The KEY_SECRET check happens in the verify-payment
 * edge function — the browser only forwards the three Razorpay tokens.
 */
export async function verifyRazorpayPayment(input: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  payment_id: string;
}): Promise<{ success: boolean; error?: string; planKey?: string }> {
  if (!supabase) return { success: false, error: "Billing offline" };
  const { data, error } = await supabase.functions.invoke("verify-payment", { body: input });
  if (error) {
    const msg = (data as { error?: string } | null)?.error || "Payment verification failed";
    return { success: false, error: msg };
  }
  const res = (data ?? {}) as { success?: boolean; error?: string; planKey?: string };
  if (!res.success) return { success: false, error: res.error || "Payment verification failed" };
  return { success: true, planKey: res.planKey };
}

/** Pull the error string out of a Supabase FunctionsHttpError response body. */
async function extractFnError(err: unknown): Promise<string | null> {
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

export async function loadUserSubscription(): Promise<{
  planKey: string;
  cycle: BillingCycle;
  status: string;
  /** Renewal date. Needed to price an upgrade part-way through a paid period. */
  periodEnd: string | null;
  /**
   * How the plan was obtained: 'checkout' means it was paid for. 'import' and 'comp'
   * mean it was given, and the server refuses to credit those against an upgrade — so
   * the dialog must not offer a credit for them either.
   */
  source: string;
} | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return null;
  const email = (auth.user?.email || "").toLowerCase();

  // Active complimentary grant wins if still valid (admin VIP / partner).
  if (email) {
    const { data: comps } = await supabase
      .from("complimentary_memberships")
      .select("plan_key, expires_at, active")
      .eq("email", email)
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(1);
    const comp = (comps ?? [])[0] as
      | { plan_key: string; expires_at: string | null; active: boolean }
      | undefined;
    if (comp?.active) {
      const expired = comp.expires_at && new Date(comp.expires_at).getTime() < Date.now();
      if (!expired) {
        // Keep user_subscriptions aligned so admin Revenue / queries stay consistent.
        await supabase.from("user_subscriptions").upsert({
          user_id: uid,
          plan_key: s(comp.plan_key, "professional"),
          cycle: "monthly",
          status: "comp",
          source: "comp",
          current_period_end: comp.expires_at,
          updated_at: new Date().toISOString(),
        });
        return {
          planKey: s(comp.plan_key, "professional"),
          cycle: "monthly",
          status: "comp",
          periodEnd: comp.expires_at ?? null,
          source: "comp",
        };
      }
    }
  }

  const { data } = await supabase
    .from("user_subscriptions")
    .select("plan_key, cycle, status, source, current_period_end")
    .eq("user_id", uid)
    .maybeSingle();
  if (!data) {
    return { planKey: "free", cycle: "monthly", status: "active", periodEnd: null, source: "" };
  }
  return {
    planKey: s((data as { plan_key: string }).plan_key, "free"),
    cycle: (s((data as { cycle: string }).cycle, "monthly") as BillingCycle) || "monthly",
    status: s((data as { status: string }).status, "active"),
    periodEnd:
      s((data as { current_period_end: string | null }).current_period_end) || null,
    source: s((data as { source: string | null }).source),
  };
}

/** Free / downgrade without payment — still records subscription row. */
export async function persistPlanChange(input: {
  planKey: string;
  cycle: BillingCycle;
}): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in required" };

  const periodEnd = new Date();
  if (input.cycle === "yearly") periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  else periodEnd.setMonth(periodEnd.getMonth() + 1);

  const { error } = await supabase.from("user_subscriptions").upsert({
    user_id: uid,
    plan_key: input.planKey,
    cycle: input.cycle,
    status: "active",
    source: input.planKey === "free" ? "downgrade" : "checkout",
    current_period_end: periodEnd.toISOString(),
    updated_at: new Date().toISOString(),
  });
  if (error) return { error: error.message };
  return {};
}
