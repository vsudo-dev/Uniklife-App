"use client";

import { supabase } from "@/lib/supabase/client";

export const REFERRAL_SETTINGS_KEY = "referral_program";
export const REF_CODE_STORAGE = "ub-ref-code";

export type ReferralProgramSettings = {
  enabled: boolean;
  heroTitle: string;
  heroSubtitle: string;
  perSignupInr: number;
  perActivatedInr: number;
  inviteeBonusLabel: string;
  defaultGiftLabel: string;
  currency: string;
  termsPath: string;
  privacyPath: string;
  endPageTitle: string;
  endPageBody: string;
  endPageCta: string;
};

export type ReferralMilestone = {
  id: string;
  title: string;
  requiredActivated: number;
  rewardLabel: string;
  rewardInr: number;
  giftLabel: string;
  sortOrder: number;
  active: boolean;
};

export type ReferralInvite = {
  id: string;
  referrerId: string;
  code: string;
  inviteeEmail: string | null;
  inviteeId: string | null;
  inviteeName?: string;
  status: "pending" | "signed_up" | "activated" | "rewarded" | "rejected";
  signedUpAt: string | null;
  activatedAt: string | null;
  rewardInr: number;
  giftLabel: string | null;
  createdAt: string;
};

export type ReferralEarning = {
  id: string;
  userId: string;
  inviteId: string | null;
  kind: "signup" | "activated" | "milestone" | "gift" | "cash" | "bonus";
  amountInr: number;
  giftLabel: string | null;
  description: string;
  status: "pending" | "approved" | "paid" | "cancelled";
  createdAt: string;
};

export type ReferralLeaderRow = {
  userId: string;
  name: string;
  code?: string;
  invited: number;
  signedUp: number;
  activated: number;
  earnedInr: number;
  rank: number;
  isYou?: boolean;
};

export type MyReferralDashboard = {
  code: string;
  shareUrl: string;
  settings: ReferralProgramSettings;
  milestones: ReferralMilestone[];
  invites: ReferralInvite[];
  earnings: ReferralEarning[];
  stats: {
    invited: number;
    signedUp: number;
    activated: number;
    earnedInr: number;
    pendingInr: number;
    gifts: string[];
    rank: number | null;
  };
  leaderboard: ReferralLeaderRow[];
};

export const DEFAULT_REFERRAL_SETTINGS: ReferralProgramSettings = {
  enabled: true,
  heroTitle: "Invite businesses. Earn together.",
  heroSubtitle:
    "Share Unikbiz with founders you trust — when they join and activate, you both earn cash and gifts.",
  perSignupInr: 100,
  perActivatedInr: 400,
  inviteeBonusLabel: "7 days Premium free",
  defaultGiftLabel: "Premium days + AI credits",
  currency: "INR",
  termsPath: "/content/legal/referral-terms",
  privacyPath: "/content/legal/privacy",
  endPageTitle: "You're invited to Unikbiz",
  endPageBody:
    "India's business network — marketplace, CRM, communities and growth tools. Join free with this invite.",
  endPageCta: "Accept invite & join free",
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown, fb = 0) => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : fb;
};
const b = (v: unknown, fb = false) => (typeof v === "boolean" ? v : fb);

export function formatInr(amount: number): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `₹${Math.round(amount).toLocaleString("en-IN")}`;
  }
}

export function absoluteInviteUrl(code: string): string {
  const path = `/i/${encodeURIComponent(code)}`;
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  const base =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://unikbiz.com";
  return `${base.replace(/\/$/, "")}${path}`;
}

export function rememberRefCode(code: string) {
  try {
    if (code?.trim()) window.localStorage.setItem(REF_CODE_STORAGE, code.trim().toUpperCase());
  } catch {
    /* ignore */
  }
}

export function peekRefCode(): string | null {
  try {
    return window.localStorage.getItem(REF_CODE_STORAGE);
  } catch {
    return null;
  }
}

export function clearRefCode() {
  try {
    window.localStorage.removeItem(REF_CODE_STORAGE);
  } catch {
    /* ignore */
  }
}

function mapSettings(raw: unknown): ReferralProgramSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Row;
  return {
    ...DEFAULT_REFERRAL_SETTINGS,
    enabled: b(o.enabled, true),
    heroTitle: s(o.heroTitle, DEFAULT_REFERRAL_SETTINGS.heroTitle),
    heroSubtitle: s(o.heroSubtitle, DEFAULT_REFERRAL_SETTINGS.heroSubtitle),
    perSignupInr: n(o.perSignupInr, DEFAULT_REFERRAL_SETTINGS.perSignupInr),
    perActivatedInr: n(o.perActivatedInr, DEFAULT_REFERRAL_SETTINGS.perActivatedInr),
    inviteeBonusLabel: s(o.inviteeBonusLabel, DEFAULT_REFERRAL_SETTINGS.inviteeBonusLabel),
    defaultGiftLabel: s(o.defaultGiftLabel, DEFAULT_REFERRAL_SETTINGS.defaultGiftLabel),
    currency: s(o.currency, "INR"),
    termsPath: s(o.termsPath, DEFAULT_REFERRAL_SETTINGS.termsPath),
    privacyPath: s(o.privacyPath, DEFAULT_REFERRAL_SETTINGS.privacyPath),
    endPageTitle: s(o.endPageTitle, DEFAULT_REFERRAL_SETTINGS.endPageTitle),
    endPageBody: s(o.endPageBody, DEFAULT_REFERRAL_SETTINGS.endPageBody),
    endPageCta: s(o.endPageCta, DEFAULT_REFERRAL_SETTINGS.endPageCta),
  };
}

export async function getReferralSettings(): Promise<ReferralProgramSettings> {
  if (!supabase) return DEFAULT_REFERRAL_SETTINGS;
  try {
    const { data, error } = await supabase
      .from("system_settings")
      .select("value")
      .eq("key", REFERRAL_SETTINGS_KEY)
      .maybeSingle();
    if (error || !data) return DEFAULT_REFERRAL_SETTINGS;
    return mapSettings((data as Row).value);
  } catch {
    return DEFAULT_REFERRAL_SETTINGS;
  }
}

export async function saveReferralSettings(
  next: ReferralProgramSettings,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase.from("system_settings").upsert(
    { key: REFERRAL_SETTINGS_KEY, value: next },
    { onConflict: "key" },
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function listMilestones(): Promise<ReferralMilestone[]> {
  if (!supabase) return defaultMilestones();
  try {
    const { data, error } = await supabase
      .from("referral_milestones")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error || !data?.length) return defaultMilestones();
    return (data as Row[]).map((r) => ({
      id: s(r.id),
      title: s(r.title),
      requiredActivated: n(r.required_activated, 1),
      rewardLabel: s(r.reward_label),
      rewardInr: n(r.reward_inr),
      giftLabel: s(r.gift_label),
      sortOrder: n(r.sort_order),
      active: b(r.active, true),
    }));
  } catch {
    return defaultMilestones();
  }
}

function defaultMilestones(): ReferralMilestone[] {
  return [
    {
      id: "m1",
      title: "First 5 activated",
      requiredActivated: 5,
      rewardLabel: "1 month Premium free",
      rewardInr: 0,
      giftLabel: "1 month Premium",
      sortOrder: 1,
      active: true,
    },
    {
      id: "m2",
      title: "25 activated",
      requiredActivated: 25,
      rewardLabel: "₹2,500 bonus + marketplace boost",
      rewardInr: 2500,
      giftLabel: "7-day marketplace boost",
      sortOrder: 2,
      active: true,
    },
    {
      id: "m3",
      title: "100 activated",
      requiredActivated: 100,
      rewardLabel: "Business Ambassador kit",
      rewardInr: 5000,
      giftLabel: "Ambassador badge + kit",
      sortOrder: 3,
      active: true,
    },
  ];
}

export async function saveMilestone(
  m: Partial<ReferralMilestone> & { title: string; requiredActivated: number },
): Promise<{ ok: boolean; error?: string; id?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const row = {
    id: m.id && /^[0-9a-f-]{36}$/i.test(m.id) ? m.id : undefined,
    title: m.title,
    required_activated: m.requiredActivated,
    reward_label: m.rewardLabel ?? "",
    reward_inr: m.rewardInr ?? 0,
    gift_label: m.giftLabel ?? null,
    sort_order: m.sortOrder ?? 0,
    active: m.active !== false,
  };
  const { data, error } = await supabase
    .from("referral_milestones")
    .upsert(row)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: s((data as Row | null)?.id) };
}

export async function deleteMilestone(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const { error } = await supabase.from("referral_milestones").delete().eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

function codeFromProfile(name: string, userId: string): string {
  const base = (name || "USER")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10) || "UB";
  return `${base}-${userId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

export async function ensureMyReferralCode(
  userId: string,
  displayName?: string,
): Promise<string> {
  if (!supabase || !userId) return codeFromProfile(displayName || "USER", userId || "local");

  try {
    const { data: rpc } = await supabase.rpc("ensure_referral_code", { uid: userId });
    if (typeof rpc === "string" && rpc) return rpc;
  } catch {
    /* fall through */
  }

  const { data: existing } = await supabase
    .from("referral_codes")
    .select("code")
    .eq("user_id", userId)
    .maybeSingle();
  if (existing && s((existing as Row).code)) return s((existing as Row).code);

  const code = codeFromProfile(displayName || "USER", userId);
  const { data: ins, error } = await supabase
    .from("referral_codes")
    .upsert({ user_id: userId, code }, { onConflict: "user_id" })
    .select("code")
    .maybeSingle();
  if (!error && ins) return s((ins as Row).code, code);
  return code;
}

export async function resolveInviteCode(code: string): Promise<{
  ok: boolean;
  code: string;
  referrerName: string;
  referrerId?: string;
  settings: ReferralProgramSettings;
  error?: string;
}> {
  const settings = await getReferralSettings();
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { ok: false, code: "", referrerName: "", settings, error: "Missing invite code" };
  }
  if (!supabase) {
    return {
      ok: true,
      code: normalized,
      referrerName: "A Unikbiz member",
      settings,
    };
  }
  try {
    const { data, error } = await supabase
      .from("referral_codes")
      .select("code, user_id, profile:profiles!referral_codes_user_id_fkey(name)")
      .eq("code", normalized)
      .maybeSingle();
    if (error || !data) {
      // Soft-ok so landing still works with program copy
      return {
        ok: true,
        code: normalized,
        referrerName: "A Unikbiz member",
        settings,
      };
    }
    const row = data as Row;
    const profile = (Array.isArray(row.profile) ? row.profile[0] : row.profile) as Row | null;
    return {
      ok: true,
      code: s(row.code, normalized),
      referrerId: s(row.user_id) || undefined,
      referrerName: s(profile?.name, "A Unikbiz member"),
      settings,
    };
  } catch {
    return {
      ok: true,
      code: normalized,
      referrerName: "A Unikbiz member",
      settings,
    };
  }
}

export async function loadMyReferralDashboard(
  userId: string | null | undefined,
  displayName?: string,
): Promise<MyReferralDashboard> {
  const settings = await getReferralSettings();
  const milestones = (await listMilestones()).filter((m) => m.active);
  const empty: MyReferralDashboard = {
    code: "JOIN-UB",
    shareUrl: absoluteInviteUrl("JOIN-UB"),
    settings,
    milestones,
    invites: [],
    earnings: [],
    stats: {
      invited: 0,
      signedUp: 0,
      activated: 0,
      earnedInr: 0,
      pendingInr: 0,
      gifts: [],
      rank: null,
    },
    leaderboard: [],
  };
  if (!userId) return empty;

  const code = await ensureMyReferralCode(userId, displayName);
  const shareUrl = absoluteInviteUrl(code);

  if (!supabase) {
    return { ...empty, code, shareUrl };
  }

  let invites: ReferralInvite[] = [];
  let earnings: ReferralEarning[] = [];

  try {
    const { data: invRows } = await supabase
      .from("referral_invites")
      .select(
        "id, referrer_id, code, invitee_email, invitee_id, status, signed_up_at, activated_at, reward_inr, gift_label, created_at, invitee:profiles!referral_invites_invitee_id_fkey(name)",
      )
      .eq("referrer_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    invites = ((invRows ?? []) as Row[]).map((r) => {
      const inv = (Array.isArray(r.invitee) ? r.invitee[0] : r.invitee) as Row | null;
      return {
        id: s(r.id),
        referrerId: s(r.referrer_id),
        code: s(r.code),
        inviteeEmail: s(r.invitee_email) || null,
        inviteeId: s(r.invitee_id) || null,
        inviteeName: s(inv?.name) || undefined,
        status: (s(r.status, "pending") as ReferralInvite["status"]) || "pending",
        signedUpAt: s(r.signed_up_at) || null,
        activatedAt: s(r.activated_at) || null,
        rewardInr: n(r.reward_inr),
        giftLabel: s(r.gift_label) || null,
        createdAt: s(r.created_at),
      };
    });
  } catch {
    /* table missing */
  }

  try {
    const { data: earnRows } = await supabase
      .from("referral_earnings")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    earnings = ((earnRows ?? []) as Row[]).map((r) => ({
      id: s(r.id),
      userId: s(r.user_id),
      inviteId: s(r.invite_id) || null,
      kind: (s(r.kind, "bonus") as ReferralEarning["kind"]) || "bonus",
      amountInr: n(r.amount_inr),
      giftLabel: s(r.gift_label) || null,
      description: s(r.description),
      status: (s(r.status, "pending") as ReferralEarning["status"]) || "pending",
      createdAt: s(r.created_at),
    }));
  } catch {
    /* table missing */
  }

  const signedUp = invites.filter((i) =>
    ["signed_up", "activated", "rewarded"].includes(i.status),
  ).length;
  const activated = invites.filter((i) =>
    ["activated", "rewarded"].includes(i.status),
  ).length;
  const earnedInr = earnings
    .filter((e) => e.status === "paid" || e.status === "approved")
    .reduce((sum, e) => sum + e.amountInr, 0);
  const pendingInr = earnings
    .filter((e) => e.status === "pending")
    .reduce((sum, e) => sum + e.amountInr, 0);
  const gifts = [
    ...new Set(
      earnings
        .map((e) => e.giftLabel)
        .filter((g): g is string => !!g && g.trim().length > 0),
    ),
  ];

  const leaderboard = await loadReferralLeaderboard(userId);
  const me = leaderboard.find((r) => r.isYou);

  return {
    code,
    shareUrl,
    settings,
    milestones,
    invites,
    earnings,
    stats: {
      invited: invites.length,
      signedUp,
      activated,
      earnedInr: me?.earnedInr ?? earnedInr,
      pendingInr,
      gifts,
      rank: me?.rank ?? null,
    },
    leaderboard,
  };
}

export async function loadReferralLeaderboard(
  currentUserId?: string | null,
  limit = 20,
): Promise<ReferralLeaderRow[]> {
  if (!supabase) return [];
  try {
    const { data: invRows } = await supabase
      .from("referral_invites")
      .select("referrer_id, status, reward_inr")
      .limit(2000);
    if (!invRows?.length) return [];

    const byUser = new Map<
      string,
      { invited: number; signedUp: number; activated: number; earnedInr: number }
    >();
    for (const raw of invRows as Row[]) {
      const uid = s(raw.referrer_id);
      if (!uid) continue;
      const cur = byUser.get(uid) ?? {
        invited: 0,
        signedUp: 0,
        activated: 0,
        earnedInr: 0,
      };
      cur.invited += 1;
      const st = s(raw.status);
      if (["signed_up", "activated", "rewarded"].includes(st)) cur.signedUp += 1;
      if (["activated", "rewarded"].includes(st)) {
        cur.activated += 1;
        cur.earnedInr += n(raw.reward_inr);
      }
      byUser.set(uid, cur);
    }

    // Overlay earnings ledger when present
    try {
      const { data: earnRows } = await supabase
        .from("referral_earnings")
        .select("user_id, amount_inr, status")
        .in("status", ["approved", "paid"])
        .limit(2000);
      for (const raw of (earnRows ?? []) as Row[]) {
        const uid = s(raw.user_id);
        if (!uid) continue;
        const cur = byUser.get(uid) ?? {
          invited: 0,
          signedUp: 0,
          activated: 0,
          earnedInr: 0,
        };
        // Prefer ledger totals if any
        cur.earnedInr += n(raw.amount_inr);
        byUser.set(uid, cur);
      }
    } catch {
      /* optional */
    }

    const ids = [...byUser.keys()];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name")
      .in("id", ids);
    const nameById = new Map(
      (profiles ?? []).map((p) => [s((p as Row).id), s((p as Row).name, "Member")]),
    );

    const rows: ReferralLeaderRow[] = ids
      .map((userId) => {
        const c = byUser.get(userId)!;
        return {
          userId,
          name: nameById.get(userId) || "Member",
          invited: c.invited,
          signedUp: c.signedUp,
          activated: c.activated,
          earnedInr: c.earnedInr,
          rank: 0,
          isYou: currentUserId === userId,
        };
      })
      .sort((a, b) => b.activated - a.activated || b.earnedInr - a.earnedInr || b.signedUp - a.signedUp)
      .slice(0, limit)
      .map((r, i) => ({ ...r, rank: i + 1 }));

    return rows;
  } catch {
    return [];
  }
}

export type ReferralClaimReason =
  | "attributed"
  | "already_attributed"
  | "self_referral"
  | "unknown_code"
  | "missing_code"
  | "not_authenticated"
  | "no_change"
  | "activated"
  | "forbidden"
  | "unavailable";

/**
 * Record signup against the stored invite code (call after successful auth).
 *
 * This used to insert into referral_invites directly with
 * referrer_id = <the code owner>, which RLS rejects every single time: the
 * insert policy is `with check (referrer_id = auth.uid())` and at signup
 * auth.uid() is the INVITEE, not the referrer. The error was swallowed by the
 * catch below, so the call looked like it worked — production had 0 rows in
 * referral_invites and referral_earnings despite this shipping long ago.
 *
 * Attribution is inherently a cross-user write, which row-ownership policies
 * can't express, so it now goes through the claim_referral SECURITY DEFINER
 * function (migration 0079). That function owns validation, self-referral
 * rejection, the pending-invite match, the payout amounts and idempotency.
 */
export async function attachReferralOnSignup(
  userId: string,
): Promise<ReferralClaimReason> {
  if (!supabase || !userId) return "unavailable";
  const code = peekRefCode();
  if (!code) return "missing_code";

  try {
    const { data, error } = await supabase.rpc("claim_referral", { p_code: code });
    if (error) return "unavailable";
    const reason = s((data as Row | null)?.reason) as ReferralClaimReason;
    // Clear only once it is recorded (or was already), so a transient failure
    // leaves the code in place for the next attempt.
    if (reason === "attributed" || reason === "already_attributed") clearRefCode();
    // A code that will never resolve should not be retried forever either.
    if (reason === "unknown_code" || reason === "self_referral") clearRefCode();
    return reason || "unavailable";
  } catch {
    return "unavailable";
  }
}

/**
 * Second half of the reward — the invitee did something real (activated a
 * business profile). Safe to call unconditionally: it no-ops when the caller was
 * never referred, or was already credited.
 */
export async function markReferralActivated(): Promise<ReferralClaimReason> {
  if (!supabase) return "unavailable";
  try {
    const { data, error } = await supabase.rpc("mark_referral_activated");
    if (error) return "unavailable";
    return (s((data as Row | null)?.reason) as ReferralClaimReason) || "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function adminListAllInvites(limit = 100): Promise<ReferralInvite[]> {
  if (!supabase) return [];
  try {
    const { data } = await supabase
      .from("referral_invites")
      .select(
        "id, referrer_id, code, invitee_email, invitee_id, status, signed_up_at, activated_at, reward_inr, gift_label, created_at, referrer:profiles!referral_invites_referrer_id_fkey(name), invitee:profiles!referral_invites_invitee_id_fkey(name)",
      )
      .order("created_at", { ascending: false })
      .limit(limit);
    return ((data ?? []) as Row[]).map((r) => {
      const invitee = (Array.isArray(r.invitee) ? r.invitee[0] : r.invitee) as Row | null;
      const referrer = (Array.isArray(r.referrer) ? r.referrer[0] : r.referrer) as Row | null;
      return {
        id: s(r.id),
        referrerId: s(r.referrer_id),
        code: s(r.code),
        inviteeEmail: s(r.invitee_email) || null,
        inviteeId: s(r.invitee_id) || null,
        inviteeName: s(invitee?.name) || s(referrer?.name) || undefined,
        status: (s(r.status, "pending") as ReferralInvite["status"]) || "pending",
        signedUpAt: s(r.signed_up_at) || null,
        activatedAt: s(r.activated_at) || null,
        rewardInr: n(r.reward_inr),
        giftLabel: s(r.gift_label) || null,
        createdAt: s(r.created_at),
      };
    });
  } catch {
    return [];
  }
}

export async function adminUpdateInviteStatus(
  id: string,
  status: ReferralInvite["status"],
  rewardInr?: number,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Supabase not configured" };
  const patch: Row = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (status === "signed_up") patch.signed_up_at = new Date().toISOString();
  if (status === "activated" || status === "rewarded") {
    patch.activated_at = new Date().toISOString();
  }
  if (typeof rewardInr === "number") patch.reward_inr = rewardInr;

  const { data: inv, error } = await supabase
    .from("referral_invites")
    .update(patch)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };

  if (inv && (status === "activated" || status === "rewarded")) {
    const row = inv as Row;
    const settings = await getReferralSettings();
    const amount = typeof rewardInr === "number" ? rewardInr : settings.perActivatedInr;
    await supabase.from("referral_earnings").insert({
      user_id: s(row.referrer_id),
      invite_id: s(row.id),
      kind: "activated",
      amount_inr: amount,
      gift_label: s(row.gift_label) || settings.defaultGiftLabel,
      description: `Activation reward · ${s(row.code)}`,
      status: status === "rewarded" ? "paid" : "approved",
    });
  }
  return { ok: true };
}

export async function adminStats(): Promise<{
  invites: number;
  signedUp: number;
  activated: number;
  totalPaidInr: number;
  pendingInr: number;
}> {
  const empty = { invites: 0, signedUp: 0, activated: 0, totalPaidInr: 0, pendingInr: 0 };
  if (!supabase) return empty;
  try {
    const { data: inv } = await supabase.from("referral_invites").select("status, reward_inr");
    const rows = (inv ?? []) as Row[];
    const invites = rows.length;
    const signedUp = rows.filter((r) =>
      ["signed_up", "activated", "rewarded"].includes(s(r.status)),
    ).length;
    const activated = rows.filter((r) =>
      ["activated", "rewarded"].includes(s(r.status)),
    ).length;

    const { data: earn } = await supabase
      .from("referral_earnings")
      .select("amount_inr, status");
    const er = (earn ?? []) as Row[];
    const totalPaidInr = er
      .filter((e) => ["paid", "approved"].includes(s(e.status)))
      .reduce((a, e) => a + n(e.amount_inr), 0);
    const pendingInr = er
      .filter((e) => s(e.status) === "pending")
      .reduce((a, e) => a + n(e.amount_inr), 0);
    return { invites, signedUp, activated, totalPaidInr, pendingInr };
  } catch {
    return empty;
  }
}
