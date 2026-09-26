/**
 * Invite & earn — web `frontend/src/lib/referrals.ts` for React Native.
 */
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

export const REFERRAL_SETTINGS_KEY = "referral_program";

export type ReferralProgramSettings = {
  enabled: boolean;
  heroTitle: string;
  heroSubtitle: string;
  perSignupInr: number;
  perActivatedInr: number;
  inviteeBonusLabel: string;
  defaultGiftLabel: string;
  currency: string;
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
  rewardInr: number;
  giftLabel: string | null;
  createdAt: string;
};

export type ReferralEarning = {
  id: string;
  kind: string;
  amountInr: number;
  giftLabel: string | null;
  description: string;
  status: "pending" | "approved" | "paid" | "cancelled";
  createdAt: string;
};

export type ReferralLeaderRow = {
  userId: string;
  name: string;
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
    "Share Uniklife with founders you trust — when they join and activate, you both earn cash and gifts.",
  perSignupInr: 100,
  perActivatedInr: 400,
  inviteeBonusLabel: "7 days Premium free",
  defaultGiftLabel: "Premium days + AI credits",
  currency: "INR",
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

function appOrigin(): string {
  return (
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.EXPO_PUBLIC_WEB_URL ||
    process.env.EXPO_PUBLIC_SITE_URL ||
    "https://app.uniklife.com"
  ).replace(/\/$/, "");
}

export function absoluteInviteUrl(code: string): string {
  return `${appOrigin()}/i/${encodeURIComponent(code)}`;
}

function mapSettings(raw: unknown): ReferralProgramSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Row;
  return {
    ...DEFAULT_REFERRAL_SETTINGS,
    enabled: b(o.enabled, true),
    heroTitle: s(o.heroTitle, DEFAULT_REFERRAL_SETTINGS.heroTitle),
    heroSubtitle: s(o.heroSubtitle, DEFAULT_REFERRAL_SETTINGS.heroSubtitle),
    perSignupInr: n(o.perSignupInr, DEFAULT_REFERRAL_SETTINGS.perSignupInr),
    perActivatedInr: n(
      o.perActivatedInr,
      DEFAULT_REFERRAL_SETTINGS.perActivatedInr,
    ),
    inviteeBonusLabel: s(
      o.inviteeBonusLabel,
      DEFAULT_REFERRAL_SETTINGS.inviteeBonusLabel,
    ),
    defaultGiftLabel: s(
      o.defaultGiftLabel,
      DEFAULT_REFERRAL_SETTINGS.defaultGiftLabel,
    ),
    currency: s(o.currency, "INR"),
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
      rewardLabel: "₹2,500 bonus + 5,000 AI credits",
      rewardInr: 2500,
      giftLabel: "5,000 AI credits",
      sortOrder: 2,
      active: true,
    },
    {
      id: "m3",
      title: "100 activated",
      requiredActivated: 100,
      rewardLabel: "Business Ambassador kit",
      rewardInr: 5000,
      giftLabel: "Ambassador badge",
      sortOrder: 3,
      active: true,
    },
  ];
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

function codeFromProfile(name: string, userId: string): string {
  const base =
    (name || "USER")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10) || "UB";
  return `${base}-${userId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

export async function ensureMyReferralCode(
  userId: string,
  displayName?: string,
): Promise<string> {
  if (!supabase || !userId) {
    return codeFromProfile(displayName || "USER", userId || "local");
  }

  try {
    const { data: rpc } = await supabase.rpc("ensure_referral_code", {
      uid: userId,
    });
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

    const ids = [...byUser.keys()];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name")
      .in("id", ids);
    const nameById = new Map(
      (profiles ?? []).map((p) => [
        s((p as Row).id),
        s((p as Row).name, "Member"),
      ]),
    );

    return [...byUser.entries()]
      .map(([userId, st]) => ({
        userId,
        name: nameById.get(userId) || "Member",
        ...st,
        rank: 0,
        isYou: userId === currentUserId,
      }))
      .sort(
        (a, b) =>
          b.activated - a.activated ||
          b.earnedInr - a.earnedInr ||
          b.invited - a.invited,
      )
      .slice(0, limit)
      .map((r, i) => ({ ...r, rank: i + 1 }));
  } catch {
    return [];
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
        "id, referrer_id, code, invitee_email, invitee_id, status, reward_inr, gift_label, created_at, invitee:profiles!referral_invites_invitee_id_fkey(name)",
      )
      .eq("referrer_id", userId)
      .order("created_at", { ascending: false })
      .limit(100);
    invites = ((invRows ?? []) as Row[]).map((r) => {
      const inv = (Array.isArray(r.invitee) ? r.invitee[0] : r.invitee) as
        | Row
        | null;
      return {
        id: s(r.id),
        referrerId: s(r.referrer_id),
        code: s(r.code),
        inviteeEmail: s(r.invitee_email) || null,
        inviteeId: s(r.invitee_id) || null,
        inviteeName: s(inv?.name) || undefined,
        status:
          (s(r.status, "pending") as ReferralInvite["status"]) || "pending",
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
      kind: s(r.kind, "bonus"),
      amountInr: n(r.amount_inr),
      giftLabel: s(r.gift_label) || null,
      description: s(r.description),
      status:
        (s(r.status, "pending") as ReferralEarning["status"]) || "pending",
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

/* ------------------------- invite-code landing ------------------------- */

/**
 * Where a pending invite code is parked between tapping an invite link and
 * finishing signup. Mirrors the web REF_CODE_STORAGE localStorage key, but this
 * app stores it through lib/storage (expo-sqlite localStorage polyfill).
 */
export const REF_CODE_STORAGE = "ub-ref-code";

/** Remember the code so signup can attribute the referral after the OTP round-trip. */
export function rememberRefCode(code: string): void {
  const value = String(code ?? "").trim().toUpperCase();
  if (!value) return;
  try {
    storage.setString(REF_CODE_STORAGE, value);
  } catch {
    /* storage unavailable — attribution is best-effort, never block the flow */
  }
}

export function peekRefCode(): string | null {
  try {
    const value = storage.getString(REF_CODE_STORAGE);
    return value && value.trim() ? value.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

export function clearRefCode(): void {
  try {
    storage.remove(REF_CODE_STORAGE);
  } catch {
    /* ignore */
  }
}

/**
 * Look up who an invite code belongs to — the mobile twin of the web
 * resolveInviteCode.
 *
 * Deliberately soft-ok on an unknown code, matching web: an invite landing that
 * says "invalid code" to someone a friend just invited is worse than a generic
 * welcome, and the code is still recorded for attribution in case the row is
 * simply not readable under the visitor's RLS context.
 */
export async function resolveInviteCode(code: string): Promise<{
  ok: boolean;
  code: string;
  referrerName: string;
  referrerId?: string;
  settings: ReferralProgramSettings;
  error?: string;
}> {
  const settings = await getReferralSettings();
  const normalized = String(code ?? "").trim().toUpperCase();
  const generic = {
    ok: true,
    code: normalized,
    referrerName: "A Uniklife member",
    settings,
  };
  if (!normalized) {
    return { ok: false, code: "", referrerName: "", settings, error: "Missing invite code" };
  }
  if (!supabase) return generic;
  try {
    const { data, error } = await supabase
      .from("referral_codes")
      .select("code, user_id, profile:profiles!referral_codes_user_id_fkey(name)")
      .eq("code", normalized)
      .maybeSingle();
    if (error || !data) return generic;
    const row = data as Row;
    const profile = (Array.isArray(row.profile) ? row.profile[0] : row.profile) as Row | null;
    return {
      ok: true,
      code: s(row.code, normalized),
      referrerId: s(row.user_id) || undefined,
      referrerName: s(profile?.name, "A Uniklife member"),
      settings,
    };
  } catch {
    return generic;
  }
}

/* --------------------------- attribution --------------------------- */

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
 * Credit the referrer for this signup, using the code parked by the /i/<code>
 * landing (or a ?ref= on the signup route).
 *
 * Goes through the claim_referral SECURITY DEFINER function rather than writing
 * referral_invites directly: attribution is a cross-user write (the new user
 * credits somebody else), and the table's insert policy is
 * `with check (referrer_id = auth.uid())`, so a direct client insert is rejected
 * every time. Web had been attempting exactly that and silently failing — see
 * migration 0079.
 *
 * Safe to call on every completed signup; the function is idempotent.
 */
export async function claimReferral(): Promise<ReferralClaimReason> {
  if (!supabase) return "unavailable";
  const code = peekRefCode();
  if (!code) return "missing_code";
  try {
    const { data, error } = await supabase.rpc("claim_referral", { p_code: code });
    if (error) return "unavailable";
    const reason = s((data as Row | null)?.reason) as ReferralClaimReason;
    // Keep the code only while a retry could still succeed.
    if (
      reason === "attributed" ||
      reason === "already_attributed" ||
      reason === "unknown_code" ||
      reason === "self_referral"
    ) {
      clearRefCode();
    }
    return reason || "unavailable";
  } catch {
    return "unavailable";
  }
}

/**
 * The activation half of the reward (perActivatedInr), triggered when the invitee
 * does something real — creating a business profile. No-ops when this user was
 * never referred or was already credited.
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
