"use client";

/**
 * Affiliate programme — the staff side.
 *
 * Separate from `affiliates.ts` because the two have different blast radius.
 * Everything here goes through a `security definer` function that re-checks
 * `is_platform_staff()` in the database, so a client that somehow reached these
 * calls without the role still gets nothing. The check in the UI is for the
 * person; the check in the database is for the system.
 *
 * Note what staff can and cannot do. They approve, reject, reverse and settle.
 * They cannot edit a commission amount on a credit that already exists — a
 * ledger you can retype is not a ledger. To change what a sale was worth, the
 * credit is reversed and a corrected one added, and both rows stay.
 */

import { supabase } from "@/lib/supabase/client";
import type {
  AffiliateConversion,
  AffiliateOffer,
  AffiliatePayout,
  CommissionKind,
  ConversionStatus,
  EnrollmentStatus,
  OfferKind,
  PartnerStatus,
} from "@/lib/affiliates";

export type AdminPartnerRow = {
  id: string;
  userId: string;
  code: string;
  /** The profile name. `fullName` below is what they typed on the application. */
  name: string;
  email: string;
  /* What the application collected. Staff are approving a person who will be
     sent money, so the review needs to show what that person actually said. */
  fullName: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  promoChannels: string[];
  audienceNote: string | null;
  agreedTermsAt: string | null;
  payoutUpi: string | null;
  payoutBankAcc: string | null;
  payoutBankIfsc: string | null;
  payoutBankName: string | null;
  payoutBeneficiary: string | null;
  status: PartnerStatus;
  tier: string;
  pan: string | null;
  gstin: string | null;
  payoutMethod: string;
  appliedAt: string;
  approvedAt: string | null;
  approvedInr: number;
  pendingInr: number;
  paidInr: number;
  availableInr: number;
};

export type AdminEnrollmentRow = {
  id: string;
  status: EnrollmentStatus;
  pitch: string | null;
  createdAt: string;
  partnerCode: string;
  partnerName: string;
  offerTitle: string;
  offerSlug: string;
};

export type AdminConversionRow = AffiliateConversion & {
  partnerCode: string;
  partnerName: string;
};

export type AdminPayoutRow = AffiliatePayout & {
  partnerId: string;
  partnerCode: string;
  partnerName: string;
  pan: string | null;
  gstin: string | null;
};

export type AffiliateAdminData = {
  offers: AffiliateOffer[];
  /** Click counts keyed by offer id, and the programme total. */
  clicksByOffer: Record<string, number>;
  clicksTotal: number;
  partners: AdminPartnerRow[];
  enrollments: AdminEnrollmentRow[];
  conversions: AdminConversionRow[];
  payouts: AdminPayoutRow[];
  totals: {
    activePartners: number;
    pendingPartners: number;
    pendingEnrollments: number;
    grossSalesInr: number;
    commissionOwedInr: number;
    commissionPaidInr: number;
    payoutsWaiting: number;
  };
  error: string | null;
};

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string => (typeof v === "string" ? v : "");

type Result = { ok: boolean; error?: string };

async function rpc(fn: string, args: Record<string, unknown>): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: error.message };
  const row = (data ?? {}) as Record<string, unknown>;
  if (row.ok === false) return { ok: false, error: str(row.error) || "That did not work" };
  return { ok: true };
}

const EMPTY: AffiliateAdminData = {
  offers: [],
  clicksByOffer: {},
  clicksTotal: 0,
  partners: [],
  enrollments: [],
  conversions: [],
  payouts: [],
  totals: {
    activePartners: 0,
    pendingPartners: 0,
    pendingEnrollments: 0,
    grossSalesInr: 0,
    commissionOwedInr: 0,
    commissionPaidInr: 0,
    payoutsWaiting: 0,
  },
  error: null,
};

/**
 * The whole console in one read.
 *
 * The previous admin loader destructured every response without checking for
 * an error, so a failing query rendered as an empty table — indistinguishable
 * from a programme nobody has joined. Here the first failure is returned, and
 * the console says so.
 */
export async function loadAffiliateAdmin(): Promise<AffiliateAdminData> {
  if (!supabase) return { ...EMPTY, error: "Not connected" };

  try {
    const [offersRes, partnersRes, balancesRes, enrolRes, convRes, payRes, clickRes] = await Promise.all([
      supabase.from("affiliate_offers").select("*").order("sort_order").order("title"),
      supabase
        .from("affiliate_partners")
        .select("*, profiles:user_id(name, email)")
        .order("applied_at", { ascending: false })
        .limit(500),
      supabase.from("affiliate_balances").select("*"),
      supabase
        .from("affiliate_enrollments")
        .select("*, affiliate_partners:partner_id(code, profiles:user_id(name)), affiliate_offers:offer_id(title, slug)")
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("affiliate_conversions")
        .select("*, affiliate_partners:partner_id(code, profiles:user_id(name)), affiliate_offers:offer_id(title)")
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("affiliate_payouts")
        .select("*, affiliate_partners:partner_id(id, code, pan, gstin, profiles:user_id(name))")
        .order("requested_at", { ascending: false })
        .limit(200),
      /* Clicks are what turn a ledger into a dashboard: without them there is
         no conversion rate and no way to tell a dead offer from an unseen one. */
      supabase.from("affiliate_clicks").select("offer_id, partner_id").limit(5000),
    ]);

    const firstError =
      offersRes.error || partnersRes.error || balancesRes.error || enrolRes.error || convRes.error || payRes.error;
    /* A clicks failure is not worth failing the console over — every other
       number is still true without it. */
    const clicks = clickRes.error ? [] : ((clickRes.data ?? []) as Record<string, unknown>[]);
    if (firstError) return { ...EMPTY, error: firstError.message };

    const balanceByPartner = new Map<string, Record<string, unknown>>();
    for (const b of balancesRes.data ?? []) {
      balanceByPartner.set(str((b as Record<string, unknown>).partner_id), b as Record<string, unknown>);
    }

    const offers = (offersRes.data ?? []).map((r) => {
      const o = r as Record<string, unknown>;
      return {
        id: str(o.id),
        slug: str(o.slug),
        title: str(o.title),
        summary: (o.summary as string) ?? null,
        kind: (str(o.kind) || "platform") as OfferKind,
        courseId: (o.course_id as string) ?? null,
        eventId: (o.event_id as string) ?? null,
        planKey: (o.plan_key as string) ?? null,
        priceInr: num(o.price_inr),
        commissionKind: (str(o.commission_kind) === "flat" ? "flat" : "percent") as CommissionKind,
        commissionValue: num(o.commission_value),
        recurringMonths: o.recurring_months == null ? null : num(o.recurring_months),
        maxCommissionInr: o.max_commission_inr == null ? null : num(o.max_commission_inr),
        cookieDays: num(o.cookie_days) || 60,
        holdDays: num(o.hold_days),
        landingPath: (o.landing_path as string) ?? null,
        paymentLinkUrl: (o.payment_link_url as string) ?? null,
        requiresApplication: o.requires_application !== false,
        eligibilityNote: (o.eligibility_note as string) ?? null,
        coverUrl: (o.cover_url as string) ?? null,
        badgeLabel: (o.badge_label as string) ?? null,
        swipeHeadline: (o.swipe_headline as string) ?? null,
        swipeBody: (o.swipe_body as string) ?? null,
        active: o.active !== false,
        sortOrder: num(o.sort_order),
      } satisfies AffiliateOffer;
    });

    const partners: AdminPartnerRow[] = (partnersRes.data ?? []).map((r) => {
      const p = r as Record<string, unknown>;
      const prof = p.profiles as { name?: string; email?: string } | null;
      const bal = balanceByPartner.get(str(p.id));
      return {
        id: str(p.id),
        userId: str(p.user_id),
        code: str(p.code),
        name: prof?.name ?? "—",
        email: prof?.email ?? "—",
        fullName: (p.full_name as string) ?? null,
        phone: (p.phone as string) ?? null,
        city: (p.city as string) ?? null,
        state: (p.state as string) ?? null,
        promoChannels: Array.isArray(p.promo_channels) ? (p.promo_channels as string[]) : [],
        audienceNote: (p.audience_note as string) ?? null,
        agreedTermsAt: (p.agreed_terms_at as string) ?? null,
        payoutUpi: (p.payout_upi as string) ?? null,
        payoutBankAcc: (p.payout_bank_acc as string) ?? null,
        payoutBankIfsc: (p.payout_bank_ifsc as string) ?? null,
        payoutBankName: (p.payout_bank_name as string) ?? null,
        payoutBeneficiary: (p.payout_beneficiary as string) ?? null,
        status: (str(p.status) || "pending") as PartnerStatus,
        tier: str(p.tier) || "standard",
        pan: (p.pan as string) ?? null,
        gstin: (p.gstin as string) ?? null,
        payoutMethod: str(p.payout_method) || "upi",
        appliedAt: str(p.applied_at),
        approvedAt: (p.approved_at as string) ?? null,
        approvedInr: num(bal?.approved_inr),
        pendingInr: num(bal?.pending_inr),
        paidInr: num(bal?.paid_inr),
        availableInr: num(bal?.available_inr),
      };
    });

    const enrollments: AdminEnrollmentRow[] = (enrolRes.data ?? []).map((r) => {
      const e = r as Record<string, unknown>;
      const partner = e.affiliate_partners as { code?: string; profiles?: { name?: string } } | null;
      const offer = e.affiliate_offers as { title?: string; slug?: string } | null;
      return {
        id: str(e.id),
        status: (str(e.status) || "pending") as EnrollmentStatus,
        pitch: (e.pitch as string) ?? null,
        createdAt: str(e.created_at),
        partnerCode: partner?.code ?? "—",
        partnerName: partner?.profiles?.name ?? "—",
        offerTitle: offer?.title ?? "—",
        offerSlug: offer?.slug ?? "",
      };
    });

    const conversions: AdminConversionRow[] = (convRes.data ?? []).map((r) => {
      const c = r as Record<string, unknown>;
      const partner = c.affiliate_partners as { code?: string; profiles?: { name?: string } } | null;
      const offer = c.affiliate_offers as { title?: string } | null;
      return {
        id: str(c.id),
        offerId: (c.offer_id as string) ?? null,
        offerTitle: offer?.title ?? null,
        source: (str(c.source) || "payment") as AffiliateConversion["source"],
        saleInr: num(c.sale_amount_inr),
        commissionInr: num(c.commission_inr),
        rateKind: (str(c.rate_kind) === "flat" ? "flat" : "percent") as CommissionKind,
        rateValue: num(c.rate_value),
        status: (str(c.status) || "pending") as ConversionStatus,
        matureAt: (c.mature_at as string) ?? null,
        note: (c.note as string) ?? null,
        createdAt: str(c.created_at),
        partnerCode: partner?.code ?? "—",
        partnerName: partner?.profiles?.name ?? "—",
      };
    });

    const payouts: AdminPayoutRow[] = (payRes.data ?? []).map((r) => {
      const p = r as Record<string, unknown>;
      const partner = p.affiliate_partners as
        | { id?: string; code?: string; pan?: string; gstin?: string; profiles?: { name?: string } }
        | null;
      return {
        id: str(p.id),
        amountInr: num(p.amount_inr),
        status: (str(p.status) || "requested") as AffiliatePayout["status"],
        channel: (str(p.channel) === "bank" ? "bank" : "upi") as "upi" | "bank",
        address: str(p.address),
        tdsInr: num(p.tds_inr),
        tdsRatePct: num(p.tds_rate_pct),
        netPaidInr: p.net_paid_inr == null ? null : num(p.net_paid_inr),
        reference: (p.reference as string) ?? null,
        rejectReason: (p.reject_reason as string) ?? null,
        requestedAt: str(p.requested_at),
        processedAt: (p.processed_at as string) ?? null,
        partnerId: partner?.id ?? "",
        partnerCode: partner?.code ?? "—",
        partnerName: partner?.profiles?.name ?? "—",
        pan: partner?.pan ?? null,
        gstin: partner?.gstin ?? null,
      };
    });

    const clicksByOffer: Record<string, number> = {};
    for (const c of clicks) {
      const key = str(c.offer_id);
      if (key) clicksByOffer[key] = (clicksByOffer[key] ?? 0) + 1;
    }

    return {
      offers,
      clicksByOffer,
      clicksTotal: clicks.length,
      partners,
      enrollments,
      conversions,
      payouts,
      totals: {
        activePartners: partners.filter((p) => p.status === "active").length,
        pendingPartners: partners.filter((p) => p.status === "pending").length,
        pendingEnrollments: enrollments.filter((e) => e.status === "pending").length,
        grossSalesInr: conversions
          .filter((c) => c.status !== "reversed")
          .reduce((a, c) => a + c.saleInr, 0),
        commissionOwedInr: conversions
          .filter((c) => c.status === "approved")
          .reduce((a, c) => a + c.commissionInr, 0),
        commissionPaidInr: conversions
          .filter((c) => c.status === "paid")
          .reduce((a, c) => a + c.commissionInr, 0),
        payoutsWaiting: payouts.filter((p) => p.status === "requested" || p.status === "processing").length,
      },
      error: null,
    };
  } catch (e) {
    return { ...EMPTY, error: e instanceof Error ? e.message : "Could not load the programme" };
  }
}

/* ----------------------------------------------------------------- offers -- */

/**
 * Create or edit an offer. Written directly rather than through a function
 * because RLS already restricts the table to staff, and an offer carries no
 * money — only the terms of future money.
 */
export async function saveOffer(offer: Partial<AffiliateOffer> & { slug: string; title: string; kind: OfferKind }): Promise<Result & { id?: string }> {
  if (!supabase) return { ok: false, error: "Not connected" };

  if (offer.commissionKind === "percent" && (offer.commissionValue ?? 0) > 50) {
    return { ok: false, error: "A percentage over 50 is almost always a misplaced decimal point" };
  }

  const row = {
    slug: offer.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
    title: offer.title.trim(),
    summary: offer.summary?.trim() || null,
    kind: offer.kind,
    course_id: offer.courseId || null,
    event_id: offer.eventId || null,
    plan_key: offer.planKey?.trim() || null,
    price_inr: offer.priceInr ?? 0,
    commission_kind: offer.commissionKind ?? "percent",
    commission_value: offer.commissionValue ?? 0,
    recurring_months: offer.recurringMonths === undefined ? 12 : offer.recurringMonths,
    max_commission_inr: offer.maxCommissionInr ?? null,
    cookie_days: offer.cookieDays ?? 60,
    hold_days: offer.holdDays ?? 30,
    landing_path: offer.landingPath?.trim() || null,
    payment_link_url: offer.paymentLinkUrl?.trim() || null,
    requires_application: offer.requiresApplication !== false,
    eligibility_note: offer.eligibilityNote?.trim() || null,
    cover_url: offer.coverUrl?.trim() || null,
    badge_label: offer.badgeLabel?.trim() || null,
    swipe_headline: offer.swipeHeadline?.trim() || null,
    swipe_body: offer.swipeBody?.trim() || null,
    active: offer.active !== false,
    sort_order: offer.sortOrder ?? 0,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("affiliate_offers")
    .upsert(row, { onConflict: "slug" })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, id: str((data as Record<string, unknown>)?.id) };
}

/** Retiring an offer hides it; it is never deleted, because credits point at it. */
export async function setOfferActive(offerId: string, active: boolean): Promise<Result> {
  if (!supabase) return { ok: false, error: "Not connected" };
  const { error } = await supabase
    .from("affiliate_offers")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", offerId);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/* ---------------------------------------------------------------- people -- */

export async function setPartnerStatus(partnerId: string, status: PartnerStatus, note?: string): Promise<Result> {
  return rpc("affiliate_staff_set_partner_status", {
    p_partner_id: partnerId,
    p_status: status,
    p_note: note?.trim() || null,
  });
}

export async function decideEnrollment(enrollmentId: string, status: EnrollmentStatus, note?: string): Promise<Result> {
  return rpc("affiliate_staff_decide_enrollment", {
    p_enrollment_id: enrollmentId,
    p_status: status,
    p_note: note?.trim() || null,
  });
}

/* ----------------------------------------------------------------- money -- */

export async function setConversionStatus(conversionId: string, status: "pending" | "approved" | "reversed", note?: string): Promise<Result> {
  return rpc("affiliate_staff_set_conversion_status", {
    p_conversion_id: conversionId,
    p_status: status,
    p_note: note?.trim() || null,
  });
}

/**
 * Record a sale the platform never saw — an external payment link.
 *
 * The commission is computed in the database from the offer, so staff enter
 * what was actually sold, not what it is worth. The reference is what makes it
 * idempotent: the same gateway id cannot be credited twice on one offer.
 */
export async function addManualConversion(input: {
  partnerCode: string;
  offerSlug: string;
  saleInr: number;
  externalRef: string;
  note?: string;
}): Promise<Result> {
  return rpc("affiliate_staff_add_conversion", {
    p_partner_code: input.partnerCode.trim(),
    p_offer_slug: input.offerSlug,
    p_sale_amount: input.saleInr,
    p_external_ref: input.externalRef.trim() || null,
    p_note: input.note?.trim() || null,
  });
}

/**
 * Settle a payout.
 *
 * TDS is entered rather than computed. Section 194H is 2% once a partner passes
 * ₹20,000 in a financial year and 20% when no PAN has been given, but whether
 * this partner has crossed that line is a finance answer that depends on
 * payments this table may not be the only record of. The helper below suggests
 * a rate; a person confirms it.
 */
export async function settlePayout(input: {
  payoutId: string;
  status: "processing" | "paid" | "rejected";
  reference?: string;
  tdsInr?: number;
  /** The rate the person chose. Stored, not inferred back from the amount. */
  tdsRatePct?: number;
  /** GST the partner is entitled to add to their invoice, when registered. */
  gstInr?: number;
  reason?: string;
}): Promise<Result> {
  return rpc("affiliate_staff_settle_payout", {
    p_payout_id: input.payoutId,
    p_status: input.status,
    p_reference: input.reference?.trim() || null,
    p_tds: input.tdsInr ?? 0,
    p_reason: input.reason?.trim() || null,
    p_tds_rate: input.tdsRatePct ?? null,
    p_gst: input.gstInr ?? 0,
  });
}

/**
 * The TDS rate this payout probably attracts.
 *
 * Advisory only, and deliberately so. 20% without a PAN is the rule that costs
 * a partner most and is the easiest to forget, so it is the one worth surfacing
 * before the money leaves.
 */
export function suggestTdsRate(partner: { pan: string | null }, paidThisYearInr: number, thisPayoutInr: number): {
  ratePct: number;
  reason: string;
} {
  if (!partner.pan?.trim()) {
    return { ratePct: 20, reason: "No PAN on file — s.194H is deducted at 20%" };
  }
  if (paidThisYearInr + thisPayoutInr <= 20_000) {
    return { ratePct: 0, reason: "Under ₹20,000 for the financial year — no deduction yet" };
  }
  return { ratePct: 2, reason: "Over ₹20,000 for the financial year — s.194H at 2%" };
}
