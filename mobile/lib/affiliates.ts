/**
 * The affiliate programme — React Native data layer.
 *
 * The mobile twin of `frontend/src/lib/affiliates.ts`. Same type names, same function
 * names, same return shapes, so the two halves of the product can be read side
 * by side. Only the platform edges differ: the Supabase client comes from
 * `@/lib/supabase`, and attribution is parked through `@/lib/storage` (the
 * expo-sqlite localStorage polyfill) instead of `window.localStorage`.
 *
 * WHAT CHANGED, AND WHY IT MATTERS
 *
 * The previous version of this file spoke to a schema that no longer exists. It
 * read `pending_balance_inr` and `total_earned_inr` off `affiliate_partners`
 * (those columns are gone — balances are derived by the `affiliate_balances`
 * view), it called `get_or_create_affiliate_partner` (dropped in 0163), it
 * listed `affiliate_campaigns` (replaced by `affiliate_offers`), and it INSERTed
 * payout rows straight from the client (revoked; a payout is a request the
 * database validates). It also emitted links to `/programmes` and `/checkout`,
 * neither of which is a page on unikbiz.com, so every one of those shares 404'd.
 *
 * Nothing in this file can create money. The only path that does is a
 * service-role function that runs after a payment succeeds.
 *
 * THE SHAPE OF THE PROGRAMME
 *
 *   partner    a member who joined; staff approve them once
 *   offer      a thing worth promoting (a plan, a course, an event, a cohort)
 *   enrolment  that partner's approval to promote ONE offer
 *   conversion a credited sale
 *   payout     a settlement of approved credits
 *
 * A partner needs an approved enrolment before a link earns anything.
 */
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

/** "membership" now means a member LEVEL (boss..vkm), sold offline — not a plan. */
export type OfferKind = "course" | "event" | "membership" | "programme" | "platform";

export type MemberLevelKey = "boss" | "ubm" | "msgb" | "sip" | "vkm";
export const MEMBER_LEVEL_KEYS: MemberLevelKey[] = ["boss", "ubm", "msgb", "sip", "vkm"];
export function parseOfferLevel(v: unknown): MemberLevelKey | null {
  const k = typeof v === "string" ? v.trim().toLowerCase() : "";
  return (MEMBER_LEVEL_KEYS as string[]).includes(k) ? (k as MemberLevelKey) : null;
}
export type CommissionKind = "percent" | "flat";
export type PartnerStatus = "pending" | "active" | "suspended" | "rejected";
export type EnrollmentStatus = "pending" | "approved" | "rejected" | "paused";
export type ConversionStatus = "pending" | "approved" | "reversed" | "paid";
export type PayoutStatus = "requested" | "processing" | "paid" | "rejected";

export type AffiliatePartner = {
  id: string;
  userId: string;
  code: string;
  status: PartnerStatus;
  tier: string;
  statusNote: string | null;
  payoutMethod: "upi" | "bank";
  payoutUpi: string | null;
  payoutBankName: string | null;
  payoutBankAcc: string | null;
  payoutBankIfsc: string | null;
  payoutBeneficiary: string | null;
  pan: string | null;
  gstin: string | null;
  fullName: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  promoChannels: string[];
  audienceNote: string | null;
  agreedTermsAt: string | null;
  appliedAt: string;
  approvedAt: string | null;
};

/** What someone fills in to join. Mirrors what `affiliate_apply` validates. */
export type AffiliateApplication = {
  fullName: string;
  phone: string;
  city: string;
  state?: string;
  pan: string;
  gstin?: string;
  payoutMethod: "upi" | "bank";
  payoutUpi?: string;
  bankAcc?: string;
  bankIfsc?: string;
  bankName?: string;
  beneficiary?: string;
  promoChannels: string[];
  audienceNote?: string;
  agreedTerms: boolean;
};

/** Offered as a fixed list so fifty applications can be compared, not read. */
export const PROMO_CHANNELS: { id: string; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
  { id: "facebook", label: "Facebook" },
  { id: "community", label: "A club or community" },
  { id: "website", label: "My website or blog" },
  { id: "offline", label: "In person" },
  { id: "other", label: "Somewhere else" },
];

export type AffiliateOffer = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  kind: OfferKind;
  courseId: string | null;
  eventId: string | null;
  /** For kind "membership": the member level this offer sells. */
  level: MemberLevelKey | null;
  priceInr: number;
  commissionKind: CommissionKind;
  commissionValue: number;
  /** Most one sale may pay. Null = uncapped. */
  maxCommissionInr: number | null;
  cookieDays: number;
  holdDays: number;
  landingPath: string | null;
  paymentLinkUrl: string | null;
  requiresApplication: boolean;
  eligibilityNote: string | null;
  coverUrl: string | null;
  badgeLabel: string | null;
  swipeHeadline: string | null;
  swipeBody: string | null;
  active: boolean;
  sortOrder: number;
};

export type AffiliateEnrollment = {
  id: string;
  offerId: string;
  status: EnrollmentStatus;
  pitch: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
};

export type AffiliateConversion = {
  id: string;
  offerId: string | null;
  offerTitle?: string | null;
  source: "payment" | "manual" | "webhook" | "sale";
  saleInr: number;
  commissionInr: number;
  rateKind: CommissionKind;
  rateValue: number;
  status: ConversionStatus;
  matureAt: string | null;
  note: string | null;
  createdAt: string;
};

export type AffiliatePayout = {
  id: string;
  amountInr: number;
  status: PayoutStatus;
  channel: "upi" | "bank";
  address: string;
  tdsInr: number;
  tdsRatePct: number;
  netPaidInr: number | null;
  reference: string | null;
  rejectReason: string | null;
  requestedAt: string;
  processedAt: string | null;
};

export type AffiliateBalances = {
  approvedInr: number;
  pendingInr: number;
  reversedInr: number;
  paidInr: number;
  lockedInr: number;
  availableInr: number;
};

/** One offer as the portal shows it: the offer plus where this partner stands. */
export type OfferWithStanding = AffiliateOffer & {
  enrollment: AffiliateEnrollment | null;
  /** Only an approved enrolment earns. Everything else is a call to action. */
  canPromote: boolean;
};

export type AffiliateHome = {
  partner: AffiliatePartner | null;
  balances: AffiliateBalances;
  offers: OfferWithStanding[];
  conversions: AffiliateConversion[];
  payouts: AffiliatePayout[];
  /** Set when the read failed, so the UI can say so instead of showing zeros. */
  error: string | null;
};

/** The database refuses anything smaller (affiliate_request_payout). */
export const AFFILIATE_MIN_PAYOUT_INR = 1000;

/** @deprecated Use AFFILIATE_MIN_PAYOUT_INR — kept so the screen keeps building. */
export const MIN_PAYOUT_INR = AFFILIATE_MIN_PAYOUT_INR;

const ZERO: AffiliateBalances = {
  approvedInr: 0,
  pendingInr: 0,
  reversedInr: 0,
  paidInr: 0,
  lockedInr: 0,
  availableInr: 0,
};

type Row = Record<string, unknown>;

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function formatInr(value: number | null | undefined): string {
  const n = num(value);
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })}`;
}

/* --------------------------------------------------------------- mapping -- */

function toPartner(r: Row): AffiliatePartner {
  return {
    id: str(r.id),
    userId: str(r.user_id),
    code: str(r.code),
    status: (str(r.status) || "pending") as PartnerStatus,
    tier: str(r.tier) || "standard",
    statusNote: (r.status_note as string) ?? null,
    payoutMethod: (str(r.payout_method) === "bank" ? "bank" : "upi") as "upi" | "bank",
    payoutUpi: (r.payout_upi as string) ?? null,
    payoutBankName: (r.payout_bank_name as string) ?? null,
    payoutBankAcc: (r.payout_bank_acc as string) ?? null,
    payoutBankIfsc: (r.payout_bank_ifsc as string) ?? null,
    payoutBeneficiary: (r.payout_beneficiary as string) ?? null,
    pan: (r.pan as string) ?? null,
    gstin: (r.gstin as string) ?? null,
    fullName: (r.full_name as string) ?? null,
    phone: (r.phone as string) ?? null,
    city: (r.city as string) ?? null,
    state: (r.state as string) ?? null,
    promoChannels: Array.isArray(r.promo_channels) ? (r.promo_channels as string[]) : [],
    audienceNote: (r.audience_note as string) ?? null,
    agreedTermsAt: (r.agreed_terms_at as string) ?? null,
    appliedAt: str(r.applied_at),
    approvedAt: (r.approved_at as string) ?? null,
  };
}

function toOffer(r: Row): AffiliateOffer {
  return {
    id: str(r.id),
    slug: str(r.slug),
    title: str(r.title),
    summary: (r.summary as string) ?? null,
    kind: (str(r.kind) || "platform") as OfferKind,
    courseId: (r.course_id as string) ?? null,
    eventId: (r.event_id as string) ?? null,
    level: parseOfferLevel(r.level),
    priceInr: num(r.price_inr),
    commissionKind: (str(r.commission_kind) === "flat" ? "flat" : "percent") as CommissionKind,
    commissionValue: num(r.commission_value),
    maxCommissionInr: r.max_commission_inr == null ? null : num(r.max_commission_inr),
    cookieDays: num(r.cookie_days) || 60,
    holdDays: num(r.hold_days),
    landingPath: (r.landing_path as string) ?? null,
    paymentLinkUrl: (r.payment_link_url as string) ?? null,
    requiresApplication: r.requires_application !== false,
    eligibilityNote: (r.eligibility_note as string) ?? null,
    coverUrl: (r.cover_url as string) ?? null,
    badgeLabel: (r.badge_label as string) ?? null,
    swipeHeadline: (r.swipe_headline as string) ?? null,
    swipeBody: (r.swipe_body as string) ?? null,
    active: r.active !== false,
    sortOrder: num(r.sort_order),
  };
}

function toEnrollment(r: Row): AffiliateEnrollment {
  return {
    id: str(r.id),
    offerId: str(r.offer_id),
    status: (str(r.status) || "pending") as EnrollmentStatus,
    pitch: (r.pitch as string) ?? null,
    decisionNote: (r.decision_note as string) ?? null,
    createdAt: str(r.created_at),
    decidedAt: (r.decided_at as string) ?? null,
  };
}

function toConversion(r: Row): AffiliateConversion {
  const offer = r.affiliate_offers as { title?: string } | null | undefined;
  return {
    id: str(r.id),
    offerId: (r.offer_id as string) ?? null,
    offerTitle: offer?.title ?? null,
    source: (str(r.source) || "payment") as AffiliateConversion["source"],
    saleInr: num(r.sale_amount_inr),
    commissionInr: num(r.commission_inr),
    rateKind: (str(r.rate_kind) === "flat" ? "flat" : "percent") as CommissionKind,
    rateValue: num(r.rate_value),
    status: (str(r.status) || "pending") as ConversionStatus,
    matureAt: (r.mature_at as string) ?? null,
    note: (r.note as string) ?? null,
    createdAt: str(r.created_at),
  };
}

function toPayout(r: Row): AffiliatePayout {
  return {
    id: str(r.id),
    amountInr: num(r.amount_inr),
    status: (str(r.status) || "requested") as PayoutStatus,
    channel: (str(r.channel) === "bank" ? "bank" : "upi") as "upi" | "bank",
    address: str(r.address),
    tdsInr: num(r.tds_inr),
    tdsRatePct: num(r.tds_rate_pct),
    netPaidInr: r.net_paid_inr == null ? null : num(r.net_paid_inr),
    reference: (r.reference as string) ?? null,
    rejectReason: (r.reject_reason as string) ?? null,
    requestedAt: str(r.requested_at),
    processedAt: (r.processed_at as string) ?? null,
  };
}

/* ------------------------------------------------------------------ read -- */

/**
 * Everything the partner portal needs, in one pass.
 *
 * Offers are read even when the member has not joined, because the catalogue is
 * the pitch: someone deciding whether to join should see what is on the table.
 * That is also why a missing partner is a valid, non-error result.
 */
export async function loadAffiliateHome(): Promise<AffiliateHome> {
  const empty: AffiliateHome = {
    partner: null,
    balances: ZERO,
    offers: [],
    conversions: [],
    payouts: [],
    error: null,
  };
  if (!supabase) return { ...empty, error: "Not connected" };

  try {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id ?? null;

    const offersRes = await supabase
      .from("affiliate_offers")
      .select("*")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("title", { ascending: true });

    if (offersRes.error) return { ...empty, error: offersRes.error.message };
    const offers = ((offersRes.data ?? []) as Row[]).map(toOffer);
    const catalogue = offers.map((o) => ({ ...o, enrollment: null, canPromote: false }));

    if (!uid) return { ...empty, offers: catalogue };

    const partnerRes = await supabase
      .from("affiliate_partners")
      .select("*")
      .eq("user_id", uid)
      .maybeSingle();

    if (partnerRes.error) {
      return { ...empty, offers: catalogue, error: partnerRes.error.message };
    }
    const partner = partnerRes.data ? toPartner(partnerRes.data as Row) : null;
    if (!partner) return { ...empty, offers: catalogue };

    const [balRes, enrolRes, convRes, payRes] = await Promise.all([
      supabase.from("affiliate_balances").select("*").eq("partner_id", partner.id).maybeSingle(),
      supabase.from("affiliate_enrollments").select("*").eq("partner_id", partner.id),
      supabase
        .from("affiliate_conversions")
        .select("*, affiliate_offers:offer_id(title)")
        .eq("partner_id", partner.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("affiliate_payouts")
        .select("*")
        .eq("partner_id", partner.id)
        .order("requested_at", { ascending: false })
        .limit(50),
    ]);

    const b = balRes.data as Row | null;
    const balances: AffiliateBalances = b
      ? {
          approvedInr: num(b.approved_inr),
          pendingInr: num(b.pending_inr),
          reversedInr: num(b.reversed_inr),
          paidInr: num(b.paid_inr),
          lockedInr: num(b.locked_inr),
          availableInr: num(b.available_inr),
        }
      : ZERO;

    const byOffer = new Map<string, AffiliateEnrollment>();
    for (const row of (enrolRes.data ?? []) as Row[]) {
      const e = toEnrollment(row);
      byOffer.set(e.offerId, e);
    }

    return {
      partner,
      balances,
      offers: offers.map((o) => {
        const enrollment = byOffer.get(o.id) ?? null;
        return {
          ...o,
          enrollment,
          canPromote: partner.status === "active" && enrollment?.status === "approved",
        };
      }),
      conversions: ((convRes.data ?? []) as Row[]).map(toConversion),
      payouts: ((payRes.data ?? []) as Row[]).map(toPayout),
      error: null,
    };
  } catch (e) {
    return { ...empty, error: e instanceof Error ? e.message : "Could not load the programme" };
  }
}

/* ---------------------------------------------------------------- actions -- */

type Result = { ok: boolean; error?: string };

async function callRpc(
  fn: string,
  args: Record<string, unknown>,
): Promise<Result & { data?: Row }> {
  if (!supabase) return { ok: false, error: "Not connected" };
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: error.message };
    const row = (data ?? {}) as Row;
    if (row.ok === false) return { ok: false, error: str(row.error) || "That did not work" };
    return { ok: true, data: row };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "That did not work" };
  }
}

/**
 * Apply to the programme.
 *
 * Validated again in the database — this pass exists so a mistyped IFSC is
 * caught while the field is still on screen, not after a round trip.
 */
export async function applyToProgramme(input: AffiliateApplication): Promise<Result> {
  const local = validateApplication(input);
  if (local) return { ok: false, error: local };
  return callRpc("affiliate_apply", { p: input as unknown as Record<string, unknown> });
}

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_RE = /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.]{1,}$/;

/** The database's rules, in the database's order, so the first error matches. */
export function validateApplication(a: AffiliateApplication): string | null {
  if (!a.fullName?.trim()) return "Enter your full name";
  if (!/^[6-9][0-9]{9}$/.test((a.phone ?? "").replace(/[^0-9]/g, ""))) {
    return "Enter a valid 10-digit mobile number";
  }
  if (!a.city?.trim()) return "Enter your city";
  if (!PAN_RE.test((a.pan ?? "").trim().toUpperCase())) return "Enter a valid PAN (like ABCDE1234F)";
  if (a.gstin?.trim() && a.gstin.trim().length !== 15) return "A GSTIN is 15 characters, or leave it blank";
  if (a.payoutMethod === "upi") {
    if (!UPI_RE.test((a.payoutUpi ?? "").trim())) return "Enter a valid UPI ID (like name@bank)";
  } else {
    if ((a.bankAcc ?? "").replace(/[^0-9]/g, "").length < 6) return "Enter your bank account number";
    if (!IFSC_RE.test((a.bankIfsc ?? "").trim().toUpperCase())) return "Enter a valid IFSC (like HDFC0001234)";
  }
  if (!a.agreedTerms) return "Accept the programme terms to continue";
  return null;
}

/**
 * Follow this partner's own rows as they change.
 *
 * The numbers that move without the partner doing anything — a credit
 * clearing, a payout being settled — are the ones they least believe when they
 * appear only after a manual refresh. Filtered to their own partner id, which
 * is the same slice RLS already lets them read.
 */
export function subscribeToAffiliate(partnerId: string, onChange: () => void): () => void {
  if (!supabase || !partnerId) return () => {};
  const channel = supabase
    .channel(`aff-${partnerId}-${Date.now()}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "affiliate_conversions", filter: `partner_id=eq.${partnerId}` },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "affiliate_payouts", filter: `partner_id=eq.${partnerId}` },
      onChange,
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "affiliate_enrollments", filter: `partner_id=eq.${partnerId}` },
      onChange,
    )
    .on(
      /* The partner's own row, so being approved arrives while they are looking
         at the "under review" screen — the one moment they are most likely to
         be watching, and the one this channel used to miss. */
      "postgres_changes",
      { event: "*", schema: "public", table: "affiliate_partners", filter: `id=eq.${partnerId}` },
      onChange,
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

/**
 * Apply to promote one offer. Offers that do not require an application come
 * back already approved, which is what makes "Activate" a single tap.
 */
export async function applyToOffer(offerSlug: string, pitch?: string): Promise<Result> {
  return callRpc("affiliate_apply_offer", {
    p_offer_slug: offerSlug,
    p_pitch: pitch?.trim() || null,
  });
}

/**
 * The partner owns these fields and, by column grant, nothing else — an UPDATE
 * that touches any other column is rejected by Postgres, not by this function.
 */
export async function savePayoutDetails(input: {
  method: "upi" | "bank";
  upi?: string;
  bankName?: string;
  bankAcc?: string;
  bankIfsc?: string;
  beneficiary?: string;
  pan?: string;
  gstin?: string;
}): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  try {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) return { ok: false, error: "Sign in first" };

    if (input.method === "upi" && !input.upi?.trim()) {
      return { ok: false, error: "Enter your UPI ID" };
    }
    if (input.method === "bank" && (!input.bankAcc?.trim() || !input.bankIfsc?.trim())) {
      return { ok: false, error: "Enter the account number and IFSC" };
    }

    const { error } = await supabase
      .from("affiliate_partners")
      .update({
        payout_method: input.method,
        payout_upi: input.upi?.trim() || null,
        payout_bank_name: input.bankName?.trim() || null,
        payout_bank_acc: input.bankAcc?.trim() || null,
        payout_bank_ifsc: input.bankIfsc?.trim().toUpperCase() || null,
        payout_beneficiary: input.beneficiary?.trim() || null,
        pan: input.pan?.trim().toUpperCase() || null,
        gstin: input.gstin?.trim().toUpperCase() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", uid);

    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not save your details" };
  }
}

/**
 * Ask to be paid. The amount is checked against the ledger inside the database
 * — this number is a request, not an instruction.
 */
export async function requestPayout(amountInr: number): Promise<Result> {
  return callRpc("affiliate_request_payout", { p_amount: amountInr });
}

export type AffiliateStats = {
  clicksTotal: number;
  clicks30d: number;
  /** Keyed by offer id, so a count can sit on the card it belongs to. */
  byOffer: Record<string, number>;
};

/**
 * How the partner's own links are performing.
 *
 * Click rows stay staff-only — they carry a visitor key — so this asks the
 * database for counts instead. Without them a partner cannot tell "nobody
 * opens my link" from "people open it and do not buy", and those two have
 * opposite fixes.
 *
 * Kept out of loadAffiliateHome deliberately: a member who cannot see their
 * click count still needs to see what they are owed, so this failing must not
 * take the portal down with it.
 */
export async function loadAffiliateStats(): Promise<AffiliateStats> {
  const zero: AffiliateStats = { clicksTotal: 0, clicks30d: 0, byOffer: {} };
  if (!supabase) return zero;
  try {
    const { data, error } = await supabase.rpc("affiliate_my_stats", {});
    if (error) return zero;
    const row = (data ?? {}) as Record<string, unknown>;
    if (row.ok === false) return zero;
    return {
      clicksTotal: num(row.clicks_total),
      clicks30d: num(row.clicks_30d),
      byOffer: (row.by_offer as Record<string, number>) ?? {},
    };
  } catch {
    return zero;
  }
}

/* ------------------------------------------------------------------ links -- */

/**
 * Where a shared link points.
 *
 * The web layer reads `window.location.origin` so a staging build shares
 * staging links; the app's equivalent is the same public origin env the invite
 * links already use, falling back to production.
 */
const SITE = (
  process.env.EXPO_PUBLIC_APP_URL ||
  process.env.EXPO_PUBLIC_WEB_URL ||
  process.env.EXPO_PUBLIC_SITE_URL ||
  "https://app.uniklife.com"
).replace(/\/$/, "");

/**
 * Every destination here is a route that exists — see the note at the top of
 * this file about the two dead paths the old builder emitted. A shared link
 * that 404s costs the partner the sale and us the partner.
 */
export function offerLink(offer: AffiliateOffer, code: string): string {
  const ref = encodeURIComponent(code);
  const path = (() => {
    if (offer.landingPath) return offer.landingPath;
    switch (offer.kind) {
      case "membership":
        return offer.level ? `/membership?level=${encodeURIComponent(offer.level)}` : "/membership";
      case "course":
        return "/learning";
      case "event":
        return "/events";
      default:
        return `/i/${ref}`;
    }
  })();
    const join = path.includes("?") ? "&" : "?";
  /* The offer rides along, because a code alone does not say WHAT was sold —
     and the rate lives on the offer. Without it a sale cannot be priced. */
  return `${SITE}${path}${join}ref=${ref}&offer=${encodeURIComponent(offer.slug)}`;
}

/**
 * Where a buyer pays.
 *
 * An external payment link is how a course, event or cohort is sold until the
 * platform sells it itself, so the code rides along as a query parameter for
 * whatever reconciles that gateway. With no payment link there is nothing to
 * fabricate, so the offer link is the honest answer.
 */
export function offerPaymentLink(offer: AffiliateOffer, code: string): string {
  if (!offer.paymentLinkUrl) return offerLink(offer, code);
  const join = offer.paymentLinkUrl.includes("?") ? "&" : "?";
  /* The offer travels here too. A sale through an external gateway is
     reconciled by hand, and the person doing it needs to know which offer
     the payment belongs to in order to pick the right commission. */
  return `${offer.paymentLinkUrl}${join}ref=${encodeURIComponent(code)}&offer=${encodeURIComponent(offer.slug)}`;
}

export function commissionLabel(offer: AffiliateOffer): string {
  /* One-time: every sale pays once. Levels and courses are bought, not renewed. */
  if (offer.commissionKind === "flat") return `${formatInr(offer.commissionValue)} per sale`;
  return `${offer.commissionValue}% per sale`;
}

/** What a partner earns on one sale at the listed price, when we know it. */
export function estimatedEarning(offer: AffiliateOffer): number {
  const raw =
    offer.commissionKind === "flat"
      ? offer.commissionValue
      : Math.round((offer.priceInr * offer.commissionValue) / 100);
  /* The offer's ceiling, applied here too. The calculator multiplies this
     number, so an uncapped figure would be wrong once per sale rather than
     once. */
  return offer.maxCommissionInr != null ? Math.min(raw, offer.maxCommissionInr) : raw;
}

export function shareCopy(
  offer: AffiliateOffer,
  code: string,
): { whatsapp: string; email: string; plain: string } {
  const link = offerLink(offer, code);
  const headline = offer.swipeHeadline || offer.title;
  const body = offer.swipeBody || offer.summary || "";
  const plain = [headline, body, link].filter(Boolean).join("\n\n");
  return {
    plain,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(plain)}`,
    email: `mailto:?subject=${encodeURIComponent(headline)}&body=${encodeURIComponent(plain)}`,
  };
}

/* ------------------------------------------------------------ attribution -- */

export const AFFILIATE_STORAGE = "ub-aff";

/** Stable per-install id, so a page refresh cannot inflate a partner's clicks. */
const VISITOR_STORAGE = "ub-visitor";

export type StoredAttribution = { code: string; offer?: string; at: number };

/**
 * Remember who sent this visitor.
 *
 * Last-click wins, which is the surveyed norm and the one people expect: the
 * most recent person who did the work of persuading gets the credit. Stored
 * with a timestamp so checkout can discard an attribution older than the
 * offer's window rather than paying on a click from six months ago.
 *
 * Kept deliberately separate from `ub-ref-code`, the OLD invite-code key in
 * lib/referrals.ts. The two programmes credit different people from different
 * ledgers, and one key holding both is how a signup bonus quietly becomes a
 * sales commission.
 */
export function rememberAffiliate(code: string, offerSlug?: string | null): void {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return;
  try {
    const payload: StoredAttribution = {
      code: clean,
      offer: offerSlug?.trim() || undefined,
      at: Date.now(),
    };
    storage.set(AFFILIATE_STORAGE, payload);
  } catch {
    /* Storage unavailable. The link still works; only the credit is lost. */
  }
}

export function peekAffiliate(maxAgeDays = 60): StoredAttribution | null {
  try {
    const parsed = storage.get<StoredAttribution | null>(AFFILIATE_STORAGE, null);
    if (!parsed?.code) return null;
    if (Date.now() - num(parsed.at) > maxAgeDays * 86_400_000) {
      storage.remove(AFFILIATE_STORAGE);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearAffiliate(): void {
  try {
    storage.remove(AFFILIATE_STORAGE);
  } catch {
    /* nothing to clear */
  }
}

function visitorKey(): string {
  try {
    let v = storage.getString(VISITOR_STORAGE);
    if (!v) {
      v = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      storage.setString(VISITOR_STORAGE, v);
    }
    return v;
  } catch {
    return "anon";
  }
}

/**
 * Record that a link was opened, and remember it for checkout.
 *
 * The RN twin of the web's `captureAffiliateFromUrl` — the app gets the code
 * from a route param rather than a query string. Safe to call from any screen,
 * signed in or not: `affiliate_track_click` is granted to anon and can only
 * write one thin click row. Fire-and-forget, because a failed count must never
 * block the screen the visitor came to see.
 */
export function captureAffiliateFromLink(
  code: string,
  opts?: { offerSlug?: string | null; landedOn?: string | null },
): void {
  const clean = String(code ?? "").trim();
  if (!clean) return;
  const offer = opts?.offerSlug?.trim() || null;
  rememberAffiliate(clean, offer);

  if (!supabase) return;
  void supabase
    .rpc("affiliate_track_click", {
      p_code: clean,
      p_offer_slug: offer,
      p_visitor_key: visitorKey(),
      p_landed_on: opts?.landedOn ?? `/i/${clean}`,
      p_referrer: "mobile-app",
    })
    .then(
      () => undefined,
      () => undefined,
    );
}
