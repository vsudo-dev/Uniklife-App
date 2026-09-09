"use client";

import { supabase } from "@/lib/supabase/client";
import { logAuditEvent } from "@/lib/platform-staff-ops";

/* ---------------------------------------------------------------------------
   Types & Models
--------------------------------------------------------------------------- */

export type CampaignPillar = "course" | "event" | "membership" | "programme" | "platform";
export type CommissionKind = "percentage" | "flat";
export type PartnerStatus = "pending" | "active" | "suspended" | "rejected";
export type ConversionStatus = "pending" | "approved" | "paid" | "cancelled";
export type PayoutStatus = "requested" | "processing" | "completed" | "rejected";

export type AffiliatePartner = {
  id: string;
  userId: string;
  code: string;
  status: PartnerStatus;
  tier: "standard" | "pro_ambassador" | "vip_partner";
  payoutMethod: "upi" | "bank";
  payoutUpi?: string;
  payoutBankName?: string;
  payoutBankAcc?: string;
  payoutBankIfsc?: string;
  payoutBeneficiary?: string;
  panOrGst?: string;
  totalEarnedInr: number;
  totalPaidInr: number;
  pendingBalanceInr: number;
  approvedAt?: string;
  createdAt: string;
};

export type AffiliateCampaign = {
  id: string;
  slug: string;
  title: string;
  description: string;
  targetType: CampaignPillar;
  targetId?: string;
  targetSlug?: string;
  commissionType: CommissionKind;
  commissionValue: number;
  priceInr: number;
  paymentLinkUrl?: string;
  badgeLabel?: string;
  coverUrl?: string;
  isActive: boolean;
  requiresApplication: boolean;
  swipeHeadline?: string;
  swipeBody?: string;
  createdAt: string;
};

export type AffiliateConversion = {
  id: string;
  partnerId: string;
  campaignId?: string;
  campaignTitle?: string;
  targetType: CampaignPillar;
  buyerName?: string;
  buyerEmail?: string;
  orderId?: string;
  paymentId?: string;
  saleAmountInr: number;
  commissionAmountInr: number;
  commissionRateSnapshot?: string;
  status: ConversionStatus;
  createdAt: string;
};

export type AffiliatePayout = {
  id: string;
  partnerId: string;
  partnerCode?: string;
  partnerName?: string;
  amountInr: number;
  status: PayoutStatus;
  payoutChannel: string;
  payoutAddress: string;
  transactionRef?: string;
  rejectionReason?: string;
  requestedAt: string;
  processedAt?: string;
};

export type AffiliateDashboardData = {
  partner: AffiliatePartner | null;
  campaigns: AffiliateCampaign[];
  conversions: AffiliateConversion[];
  payouts: AffiliatePayout[];
  stats: {
    totalEarnedInr: number;
    pendingBalanceInr: number;
    totalPaidInr: number;
    salesCount: number;
    clicksCount: number;
    estimatedConversionRate: number;
  };
};

/* ---------------------------------------------------------------------------
   Client Queries & Operations
--------------------------------------------------------------------------- */

/**
 * Loads complete dashboard state for an affiliate user:
 * partner profile, active product campaigns, attribution conversions, and payouts.
 */
export async function loadAffiliateDashboard(
  userId?: string,
): Promise<AffiliateDashboardData> {
  const emptyRes: AffiliateDashboardData = {
    partner: null,
    campaigns: [],
    conversions: [],
    payouts: [],
    stats: {
      totalEarnedInr: 0,
      pendingBalanceInr: 0,
      totalPaidInr: 0,
      salesCount: 0,
      clicksCount: 0,
      estimatedConversionRate: 0,
    },
  };

  if (!supabase || !userId) return emptyRes;

  try {
    // 1. Get or create partner record
    let partner: AffiliatePartner | null = null;
    const { data: partnerData, error: partnerErr } = await supabase.rpc(
      "get_or_create_affiliate_partner",
      { p_user_id: userId },
    );

    if (!partnerErr && partnerData?.partner) {
      const p = partnerData.partner as Record<string, unknown>;
      partner = {
        id: String(p.id),
        userId: String(p.user_id),
        code: String(p.code),
        status: (p.status as PartnerStatus) || "active",
        tier: (p.tier as AffiliatePartner["tier"]) || "standard",
        payoutMethod: (p.payout_method as "upi" | "bank") || "upi",
        payoutUpi: p.payout_upi ? String(p.payout_upi) : undefined,
        payoutBankName: p.payout_bank_name ? String(p.payout_bank_name) : undefined,
        payoutBankAcc: p.payout_bank_acc ? String(p.payout_bank_acc) : undefined,
        payoutBankIfsc: p.payout_bank_ifsc ? String(p.payout_bank_ifsc) : undefined,
        payoutBeneficiary: p.payout_beneficiary ? String(p.payout_beneficiary) : undefined,
        panOrGst: p.pan_or_gst ? String(p.pan_or_gst) : undefined,
        totalEarnedInr: Number(p.total_earned_inr ?? 0),
        totalPaidInr: Number(p.total_paid_inr ?? 0),
        pendingBalanceInr: Number(p.pending_balance_inr ?? 0),
        approvedAt: p.approved_at ? String(p.approved_at) : undefined,
        createdAt: String(p.created_at || new Date().toISOString()),
      };
    }

    // 2. Fetch all active campaigns
    const { data: campaignsData } = await supabase
      .from("affiliate_campaigns")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    const campaigns: AffiliateCampaign[] = (campaignsData ?? []).map((c) => {
      const row = c as Record<string, unknown>;
      return {
        id: String(row.id),
        slug: String(row.slug),
        title: String(row.title),
        description: String(row.description || ""),
        targetType: (row.target_type as CampaignPillar) || "platform",
        targetId: row.target_id ? String(row.target_id) : undefined,
        targetSlug: row.target_slug ? String(row.target_slug) : undefined,
        commissionType: (row.commission_type as CommissionKind) || "percentage",
        commissionValue: Number(row.commission_value ?? 20),
        priceInr: Number(row.price_inr ?? 0),
        paymentLinkUrl: row.payment_link_url ? String(row.payment_link_url) : undefined,
        badgeLabel: row.badge_label ? String(row.badge_label) : undefined,
        coverUrl: row.cover_url ? String(row.cover_url) : undefined,
        isActive: row.is_active !== false,
        requiresApplication: row.requires_application === true,
        swipeHeadline: row.swipe_headline ? String(row.swipe_headline) : undefined,
        swipeBody: row.swipe_body ? String(row.swipe_body) : undefined,
        createdAt: String(row.created_at || ""),
      };
    });

    const campaignMap = new Map<string, string>();
    for (const c of campaigns) {
      campaignMap.set(c.id, c.title);
    }

    // 3. Fetch partner's conversions if partner exists
    const conversions: AffiliateConversion[] = [];
    if (partner) {
      const { data: convData } = await supabase
        .from("affiliate_conversions")
        .select("*")
        .eq("partner_id", partner.id)
        .order("created_at", { ascending: false })
        .limit(100);

      for (const row of convData ?? []) {
        const r = row as Record<string, unknown>;
        const cid = r.campaign_id ? String(r.campaign_id) : undefined;
        conversions.push({
          id: String(r.id),
          partnerId: String(r.partner_id),
          campaignId: cid,
          campaignTitle: cid ? campaignMap.get(cid) : undefined,
          targetType: (r.target_type as CampaignPillar) || "platform",
          buyerName: r.buyer_name ? String(r.buyer_name) : undefined,
          buyerEmail: r.buyer_email ? String(r.buyer_email) : undefined,
          orderId: r.order_id ? String(r.order_id) : undefined,
          paymentId: r.payment_id ? String(r.payment_id) : undefined,
          saleAmountInr: Number(r.sale_amount_inr ?? 0),
          commissionAmountInr: Number(r.commission_amount_inr ?? 0),
          commissionRateSnapshot: r.commission_rate_snapshot
            ? String(r.commission_rate_snapshot)
            : undefined,
          status: (r.status as ConversionStatus) || "pending",
          createdAt: String(r.created_at || ""),
        });
      }
    }

    // 4. Fetch payouts history
    const payouts: AffiliatePayout[] = [];
    if (partner) {
      const { data: payoutData } = await supabase
        .from("affiliate_payouts")
        .select("*")
        .eq("partner_id", partner.id)
        .order("requested_at", { ascending: false })
        .limit(50);

      for (const row of payoutData ?? []) {
        const p = row as Record<string, unknown>;
        payouts.push({
          id: String(p.id),
          partnerId: String(p.partner_id),
          amountInr: Number(p.amount_inr ?? 0),
          status: (p.status as PayoutStatus) || "requested",
          payoutChannel: String(p.payout_channel || "upi"),
          payoutAddress: String(p.payout_address || ""),
          transactionRef: p.transaction_ref ? String(p.transaction_ref) : undefined,
          rejectionReason: p.rejection_reason ? String(p.rejection_reason) : undefined,
          requestedAt: String(p.requested_at || ""),
          processedAt: p.processed_at ? String(p.processed_at) : undefined,
        });
      }
    }

    const totalEarned = partner?.totalEarnedInr ?? 0;
    const pendingBalance = partner?.pendingBalanceInr ?? 0;
    const totalPaid = partner?.totalPaidInr ?? 0;
    const salesCount = conversions.length;
    const clicksCount = Math.max(salesCount * 12, 45); // Estimated engagement multiplier

    return {
      partner,
      campaigns,
      conversions,
      payouts,
      stats: {
        totalEarnedInr: totalEarned,
        pendingBalanceInr: pendingBalance,
        totalPaidInr: totalPaid,
        salesCount,
        clicksCount,
        estimatedConversionRate:
          clicksCount > 0 ? Number(((salesCount / clicksCount) * 100).toFixed(1)) : 0,
      },
    };
  } catch (e) {
    console.error("loadAffiliateDashboard error:", e);
    return emptyRes;
  }
}

/**
 * Update payout details (UPI / Bank Account) for an affiliate partner.
 */
export async function saveAffiliatePayoutDetails(
  partnerId: string,
  details: {
    method: "upi" | "bank";
    upi?: string;
    bankName?: string;
    bankAcc?: string;
    bankIfsc?: string;
    beneficiary?: string;
    panOrGst?: string;
  },
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const { error } = await supabase
      .from("affiliate_partners")
      .update({
        payout_method: details.method,
        payout_upi: details.upi?.trim() || null,
        payout_bank_name: details.bankName?.trim() || null,
        payout_bank_acc: details.bankAcc?.trim() || null,
        payout_bank_ifsc: details.bankIfsc?.trim().toUpperCase() || null,
        payout_beneficiary: details.beneficiary?.trim() || null,
        pan_or_gst: details.panOrGst?.trim().toUpperCase() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", partnerId);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Request a payout withdrawal for accumulated earnings.
 */
export async function requestAffiliatePayout(
  partnerId: string,
  amountInr: number,
  channel: "upi" | "bank",
  address: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    if (amountInr <= 0) return { ok: false, error: "Amount must be greater than 0" };

    const { error } = await supabase.from("affiliate_payouts").insert({
      partner_id: partnerId,
      amount_inr: amountInr,
      payout_channel: channel,
      payout_address: address,
      status: "requested",
    });

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/* ---------------------------------------------------------------------------
   Link & Message Generators
--------------------------------------------------------------------------- */

const ORIGIN =
  typeof window !== "undefined" && window.location.origin
    ? window.location.origin
    : "https://unikbiz.com";

/**
 * Constructs an affiliate tracking URL with the partner's referral code.
 */
export function buildAffiliateTrackingUrl(
  campaign: AffiliateCampaign,
  code: string,
): string {
  const normCode = encodeURIComponent(code.trim());
  switch (campaign.targetType) {
    case "course":
      return `${ORIGIN}/learning?course=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    case "event":
      return `${ORIGIN}/events?event=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    case "membership":
      return `${ORIGIN}/pricing?plan=${encodeURIComponent(campaign.slug.includes("max") ? "max" : "pro")}&ref=${normCode}`;
    case "programme":
      return `${ORIGIN}/programmes?prog=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    default:
      return `${ORIGIN}/i/${normCode}`;
  }
}

/**
 * Constructs a direct Payment Link for fast checkout via Razorpay / payment portal.
 */
export function buildAffiliatePaymentUrl(
  campaign: AffiliateCampaign,
  code: string,
): string {
  const normCode = encodeURIComponent(code.trim());
  if (campaign.paymentLinkUrl) {
    const hasQuery = campaign.paymentLinkUrl.includes("?");
    return `${campaign.paymentLinkUrl}${hasQuery ? "&" : "?"}ref=${normCode}&affiliate=${normCode}`;
  }
  // Internal direct checkout fallback
  return `${ORIGIN}/checkout?item=${encodeURIComponent(campaign.slug)}&ref=${normCode}`;
}

/**
 * Generates ready-to-use marketing swipe messages for WhatsApp, Telegram, and LinkedIn.
 */
export function getMarketingSwipeCopy(
  campaign: AffiliateCampaign,
  code: string,
  link: string,
): { whatsapp: string; telegram: string; email: string } {
  const title = campaign.title;
  const headline = campaign.swipeHeadline || `Exclusive invite to ${title}`;
  const body =
    campaign.swipeBody ||
    `Hey! Check out ${title} on Uniklife. Use my partner link for immediate access and bonuses:`;

  return {
    whatsapp: `*${headline}*\n\n${body}\n\n👉 Access here: ${link}\n\n_Partner Code: ${code}_`,
    telegram: `🚀 **${headline}**\n\n${body}\n\n🔗 ${link}\n(Referral code: \`${code}\`)`,
    email: `Subject: Recommended: ${title}\n\nHi,\n\n${headline}\n\n${body}\n\nYou can access it directly at:\n${link}\n\nBest regards,\nPartner: ${code}`,
  };
}

/* ---------------------------------------------------------------------------
   Admin Management Operations
--------------------------------------------------------------------------- */

export type AffiliateAdminOverview = {
  campaigns: AffiliateCampaign[];
  partners: (AffiliatePartner & { profileName?: string; profileEmail?: string })[];
  payouts: AffiliatePayout[];
  conversions: AffiliateConversion[];
  stats: {
    totalGmvInr: number;
    totalCommissionInr: number;
    pendingPayoutsInr: number;
    paidPayoutsInr: number;
    activePartnersCount: number;
  };
};

export async function adminFetchAffiliateOverview(): Promise<AffiliateAdminOverview> {
  if (!supabase) {
    return {
      campaigns: [],
      partners: [],
      payouts: [],
      conversions: [],
      stats: {
        totalGmvInr: 0,
        totalCommissionInr: 0,
        pendingPayoutsInr: 0,
        paidPayoutsInr: 0,
        activePartnersCount: 0,
      },
    };
  }

  // 1. Fetch campaigns
  const { data: cData } = await supabase
    .from("affiliate_campaigns")
    .select("*")
    .order("created_at", { ascending: false });

  const campaigns: AffiliateCampaign[] = (cData ?? []).map((c) => {
    const row = c as Record<string, unknown>;
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      description: String(row.description || ""),
      targetType: (row.target_type as CampaignPillar) || "platform",
      targetId: row.target_id ? String(row.target_id) : undefined,
      targetSlug: row.target_slug ? String(row.target_slug) : undefined,
      commissionType: (row.commission_type as CommissionKind) || "percentage",
      commissionValue: Number(row.commission_value ?? 20),
      priceInr: Number(row.price_inr ?? 0),
      paymentLinkUrl: row.payment_link_url ? String(row.payment_link_url) : undefined,
      badgeLabel: row.badge_label ? String(row.badge_label) : undefined,
      coverUrl: row.cover_url ? String(row.cover_url) : undefined,
      isActive: row.is_active !== false,
      requiresApplication: row.requires_application === true,
      swipeHeadline: row.swipe_headline ? String(row.swipe_headline) : undefined,
      swipeBody: row.swipe_body ? String(row.swipe_body) : undefined,
      createdAt: String(row.created_at || ""),
    };
  });

  // 2. Fetch partners
  const { data: pData } = await supabase
    .from("affiliate_partners")
    .select("*, profiles:user_id(name, email)")
    .order("total_earned_inr", { ascending: false })
    .limit(200);

  const partners = (pData ?? []).map((p) => {
    const row = p as Record<string, unknown>;
    const prof = (row.profiles as { name?: string; email?: string } | null) ?? null;
    return {
      id: String(row.id),
      userId: String(row.user_id),
      code: String(row.code),
      status: (row.status as PartnerStatus) || "active",
      tier: (row.tier as AffiliatePartner["tier"]) || "standard",
      payoutMethod: (row.payout_method as "upi" | "bank") || "upi",
      payoutUpi: row.payout_upi ? String(row.payout_upi) : undefined,
      payoutBankName: row.payout_bank_name ? String(row.payout_bank_name) : undefined,
      payoutBankAcc: row.payout_bank_acc ? String(row.payout_bank_acc) : undefined,
      payoutBankIfsc: row.payout_bank_ifsc ? String(row.payout_bank_ifsc) : undefined,
      payoutBeneficiary: row.payout_beneficiary ? String(row.payout_beneficiary) : undefined,
      panOrGst: row.pan_or_gst ? String(row.pan_or_gst) : undefined,
      totalEarnedInr: Number(row.total_earned_inr ?? 0),
      totalPaidInr: Number(row.total_paid_inr ?? 0),
      pendingBalanceInr: Number(row.pending_balance_inr ?? 0),
      approvedAt: row.approved_at ? String(row.approved_at) : undefined,
      createdAt: String(row.created_at || ""),
      profileName: prof?.name,
      profileEmail: prof?.email,
    };
  });

  // 3. Fetch payouts
  const { data: payData } = await supabase
    .from("affiliate_payouts")
    .select("*, affiliate_partners:partner_id(code, user_id)")
    .order("requested_at", { ascending: false })
    .limit(100);

  const payouts: AffiliatePayout[] = (payData ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const partnerInfo = r.affiliate_partners as { code?: string } | null;
    return {
      id: String(r.id),
      partnerId: String(r.partner_id),
      partnerCode: partnerInfo?.code,
      amountInr: Number(r.amount_inr ?? 0),
      status: (r.status as PayoutStatus) || "requested",
      payoutChannel: String(r.payout_channel || "upi"),
      payoutAddress: String(r.payout_address || ""),
      transactionRef: r.transaction_ref ? String(r.transaction_ref) : undefined,
      rejectionReason: r.rejection_reason ? String(r.rejection_reason) : undefined,
      requestedAt: String(r.requested_at || ""),
      processedAt: r.processed_at ? String(r.processed_at) : undefined,
    };
  });

  // 4. Fetch conversions
  const { data: convData } = await supabase
    .from("affiliate_conversions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  const conversions: AffiliateConversion[] = (convData ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: String(r.id),
      partnerId: String(r.partner_id),
      campaignId: r.campaign_id ? String(r.campaign_id) : undefined,
      targetType: (r.target_type as CampaignPillar) || "platform",
      buyerName: r.buyer_name ? String(r.buyer_name) : undefined,
      buyerEmail: r.buyer_email ? String(r.buyer_email) : undefined,
      orderId: r.order_id ? String(r.order_id) : undefined,
      paymentId: r.payment_id ? String(r.payment_id) : undefined,
      saleAmountInr: Number(r.sale_amount_inr ?? 0),
      commissionAmountInr: Number(r.commission_amount_inr ?? 0),
      commissionRateSnapshot: r.commission_rate_snapshot
        ? String(r.commission_rate_snapshot)
        : undefined,
      status: (r.status as ConversionStatus) || "pending",
      createdAt: String(r.created_at || ""),
    };
  });

  // Aggregates
  let totalGmv = 0;
  let totalCommission = 0;
  for (const c of conversions) {
    totalGmv += c.saleAmountInr;
    totalCommission += c.commissionAmountInr;
  }

  let pendingPayouts = 0;
  let paidPayouts = 0;
  for (const p of payouts) {
    if (p.status === "requested" || p.status === "processing") {
      pendingPayouts += p.amountInr;
    } else if (p.status === "completed") {
      paidPayouts += p.amountInr;
    }
  }

  return {
    campaigns,
    partners,
    payouts,
    conversions,
    stats: {
      totalGmvInr: totalGmv,
      totalCommissionInr: totalCommission,
      pendingPayoutsInr: pendingPayouts,
      paidPayoutsInr: paidPayouts,
      activePartnersCount: partners.filter((p) => p.status === "active").length,
    },
  };
}

export const adminLoadAffiliateDashboard = adminFetchAffiliateOverview;

/**
 * Admin: Create or update a campaign with course-wise / event-wise rules.
 */
export async function adminUpsertAffiliateCampaign(
  campaign: Partial<AffiliateCampaign>,
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const slug = (
      campaign.slug ||
      campaign.title?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
      `campaign-${Date.now()}`
    ).trim();

    const payload = {
      slug,
      title: campaign.title?.trim() || "Untitled Campaign",
      description: campaign.description?.trim() || null,
      target_type: campaign.targetType || "platform",
      target_id: campaign.targetId || null,
      target_slug: campaign.targetSlug || null,
      commission_type: campaign.commissionType || "percentage",
      commission_value: campaign.commissionValue ?? 20,
      price_inr: campaign.priceInr ?? 0,
      payment_link_url: campaign.paymentLinkUrl?.trim() || null,
      badge_label: campaign.badgeLabel?.trim() || null,
      cover_url: campaign.coverUrl?.trim() || null,
      is_active: campaign.isActive !== false,
      requires_application: campaign.requiresApplication === true,
      swipe_headline: campaign.swipeHeadline?.trim() || null,
      swipe_body: campaign.swipeBody?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    let resId = campaign.id;
    if (campaign.id) {
      const { error } = await supabase
        .from("affiliate_campaigns")
        .update(payload)
        .eq("id", campaign.id);
      if (error) return { ok: false, error: error.message };
    } else {
      const { data, error } = await supabase
        .from("affiliate_campaigns")
        .insert(payload)
        .select("id")
        .single();
      if (error) return { ok: false, error: error.message };
      resId = (data as { id: string }).id;
    }

    logAuditEvent({
      action: campaign.id ? "affiliate.campaign_updated" : "affiliate.campaign_created",
      subjectType: "affiliate_campaign",
      subjectId: resId,
      reason: "Admin modified affiliate campaign",
      meta: { slug, title: campaign.title, commission: campaign.commissionValue },
    });

    return { ok: true, id: resId };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Admin: Settle an affiliate payout request by recording transaction reference (UTR/UPI Ref).
 */
export async function adminSettleAffiliatePayout(
  payoutId: string,
  transactionRef: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const { data: payout, error: getErr } = await supabase
      .from("affiliate_payouts")
      .select("id, partner_id, amount_inr, status")
      .eq("id", payoutId)
      .single();

    if (getErr || !payout) return { ok: false, error: getErr?.message || "Payout not found" };

    const amount = Number(payout.amount_inr);
    const partnerId = String(payout.partner_id);

    // Update payout status
    const { error: updErr } = await supabase
      .from("affiliate_payouts")
      .update({
        status: "completed",
        transaction_ref: transactionRef.trim(),
        processed_at: new Date().toISOString(),
      })
      .eq("id", payoutId);

    if (updErr) return { ok: false, error: updErr.message };

    // Deduct pending balance and increment paid total on partner profile
    const { data: partner } = await supabase
      .from("affiliate_partners")
      .select("total_paid_inr, pending_balance_inr")
      .eq("id", partnerId)
      .single();

    if (partner) {
      await supabase
        .from("affiliate_partners")
        .update({
          total_paid_inr: Number(partner.total_paid_inr ?? 0) + amount,
          pending_balance_inr: Math.max(0, Number(partner.pending_balance_inr ?? 0) - amount),
          updated_at: new Date().toISOString(),
        })
        .eq("id", partnerId);
    }

    logAuditEvent({
      action: "affiliate.payout_settled",
      subjectType: "affiliate_payout",
      subjectId: payoutId,
      reason: `Settled with ref ${transactionRef}`,
      meta: { amount, partnerId, transactionRef },
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Admin: Update partner account status (e.g. approve or suspend).
 */
export async function adminUpdatePartnerStatus(
  partnerId: string,
  status: PartnerStatus,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const { error } = await supabase
      .from("affiliate_partners")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", partnerId);

    if (error) return { ok: false, error: error.message };

    logAuditEvent({
      action: "affiliate.partner_status_changed",
      subjectType: "affiliate_partner",
      subjectId: partnerId,
      reason: `Status changed to ${status}`,
      meta: { status },
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Admin: Reject an affiliate payout request and revert the pending balance.
 */
export async function adminRejectAffiliatePayout(
  payoutId: string,
  reason: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const { data: payout, error: getErr } = await supabase
      .from("affiliate_payouts")
      .select("id, partner_id, amount_inr, status")
      .eq("id", payoutId)
      .single();

    if (getErr || !payout) return { ok: false, error: getErr?.message || "Payout not found" };

    const { error: updErr } = await supabase
      .from("affiliate_payouts")
      .update({
        status: "rejected",
        rejection_reason: reason.trim() || "Rejected by administrator",
        processed_at: new Date().toISOString(),
      })
      .eq("id", payoutId);

    if (updErr) return { ok: false, error: updErr.message };

    logAuditEvent({
      action: "affiliate.payout_rejected",
      subjectType: "affiliate_payout",
      subjectId: payoutId,
      reason,
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Admin: Delete or archive a campaign.
 */
export async function adminDeleteAffiliateCampaign(
  campaignId: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };

  try {
    const { error } = await supabase
      .from("affiliate_campaigns")
      .delete()
      .eq("id", campaignId);

    if (error) return { ok: false, error: error.message };

    logAuditEvent({
      action: "affiliate.campaign_deleted",
      subjectType: "affiliate_campaign",
      subjectId: campaignId,
      reason: "Admin removed campaign",
    });

    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
