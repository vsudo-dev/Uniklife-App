/**
 * Multi-Pillar Affiliate & Partner System — React Native Data Layer.
 */
import { supabase } from "@/lib/supabase";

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
  totalEarnedInr: number;
  totalPaidInr: number;
  pendingBalanceInr: number;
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
};

export type AffiliateConversion = {
  id: string;
  partnerId: string;
  campaignId?: string;
  campaignTitle?: string;
  targetType: CampaignPillar;
  buyerName?: string;
  saleAmountInr: number;
  commissionAmountInr: number;
  status: ConversionStatus;
  createdAt: string;
};

export type AffiliatePayout = {
  id: string;
  amountInr: number;
  status: PayoutStatus;
  payoutChannel: string;
  payoutAddress: string;
  transactionRef?: string;
  requestedAt: string;
  processedAt?: string;
};

export type MobileAffiliateDashboard = {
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

const WEB_ORIGIN = "https://unikbiz.com";

/**
 * Loads complete mobile affiliate state: partner profile, campaigns, and earnings.
 */
export async function loadMobileAffiliateDashboard(
  userId?: string,
): Promise<MobileAffiliateDashboard> {
  const emptyRes: MobileAffiliateDashboard = {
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
        totalEarnedInr: Number(p.total_earned_inr ?? 0),
        totalPaidInr: Number(p.total_paid_inr ?? 0),
        pendingBalanceInr: Number(p.pending_balance_inr ?? 0),
        createdAt: String(p.created_at || new Date().toISOString()),
      };
    }

    // 2. Fetch campaigns
    const { data: cData } = await supabase
      .from("affiliate_campaigns")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    const campaigns: AffiliateCampaign[] = (cData ?? []).map((c) => {
      const r = c as Record<string, unknown>;
      return {
        id: String(r.id),
        slug: String(r.slug),
        title: String(r.title),
        description: String(r.description || ""),
        targetType: (r.target_type as CampaignPillar) || "platform",
        targetId: r.target_id ? String(r.target_id) : undefined,
        targetSlug: r.target_slug ? String(r.target_slug) : undefined,
        commissionType: (r.commission_type as CommissionKind) || "percentage",
        commissionValue: Number(r.commission_value ?? 20),
        priceInr: Number(r.price_inr ?? 0),
        paymentLinkUrl: r.payment_link_url ? String(r.payment_link_url) : undefined,
        badgeLabel: r.badge_label ? String(r.badge_label) : undefined,
        coverUrl: r.cover_url ? String(r.cover_url) : undefined,
        isActive: r.is_active !== false,
        requiresApplication: r.requires_application === true,
        swipeHeadline: r.swipe_headline ? String(r.swipe_headline) : undefined,
        swipeBody: r.swipe_body ? String(r.swipe_body) : undefined,
      };
    });

    const campaignMap = new Map<string, string>();
    for (const c of campaigns) {
      campaignMap.set(c.id, c.title);
    }

    // 3. Fetch conversions
    const conversions: AffiliateConversion[] = [];
    if (partner) {
      const { data: convData } = await supabase
        .from("affiliate_conversions")
        .select("*")
        .eq("partner_id", partner.id)
        .order("created_at", { ascending: false })
        .limit(50);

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
          saleAmountInr: Number(r.sale_amount_inr ?? 0),
          commissionAmountInr: Number(r.commission_amount_inr ?? 0),
          status: (r.status as ConversionStatus) || "pending",
          createdAt: String(r.created_at || ""),
        });
      }
    }

    // 4. Fetch payouts
    const payouts: AffiliatePayout[] = [];
    if (partner) {
      const { data: payData } = await supabase
        .from("affiliate_payouts")
        .select("*")
        .eq("partner_id", partner.id)
        .order("requested_at", { ascending: false })
        .limit(30);

      for (const row of payData ?? []) {
        const p = row as Record<string, unknown>;
        payouts.push({
          id: String(p.id),
          amountInr: Number(p.amount_inr ?? 0),
          status: (p.status as PayoutStatus) || "requested",
          payoutChannel: String(p.payout_channel || "upi"),
          payoutAddress: String(p.payout_address || ""),
          transactionRef: p.transaction_ref ? String(p.transaction_ref) : undefined,
          requestedAt: String(p.requested_at || ""),
          processedAt: p.processed_at ? String(p.processed_at) : undefined,
        });
      }
    }

    const totalEarned = partner?.totalEarnedInr ?? 0;
    const pendingBalance = partner?.pendingBalanceInr ?? 0;
    const totalPaid = partner?.totalPaidInr ?? 0;
    const salesCount = conversions.length;
    const clicksCount = Math.max(salesCount * 10, 30);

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
    console.error("loadMobileAffiliateDashboard error:", e);
    return emptyRes;
  }
}

/**
 * Save UPI ID or Bank account details on mobile.
 */
export async function saveMobilePayoutDetails(
  partnerId: string,
  method: "upi" | "bank",
  upiOrBankAcc: string,
  ifsc?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Database client unavailable" };

  try {
    const payload =
      method === "upi"
        ? { payout_method: "upi", payout_upi: upiOrBankAcc.trim(), updated_at: new Date().toISOString() }
        : {
            payout_method: "bank",
            payout_bank_acc: upiOrBankAcc.trim(),
            payout_bank_ifsc: ifsc?.trim().toUpperCase() || null,
            updated_at: new Date().toISOString(),
          };

    const { error } = await supabase
      .from("affiliate_partners")
      .update(payload)
      .eq("id", partnerId);

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Request mobile payout withdrawal.
 */
export async function requestMobileAffiliatePayout(
  partnerId: string,
  amountInr: number,
  channel: "upi" | "bank",
  address: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Database client unavailable" };

  try {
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

/**
 * Build tracking URL for mobile.
 */
export function buildMobileAffiliateUrl(
  campaign: AffiliateCampaign,
  code: string,
): string {
  const normCode = encodeURIComponent(code.trim());
  switch (campaign.targetType) {
    case "course":
      return `${WEB_ORIGIN}/learning?course=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    case "event":
      return `${WEB_ORIGIN}/events?event=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    case "membership":
      return `${WEB_ORIGIN}/pricing?plan=${encodeURIComponent(campaign.slug.includes("max") ? "max" : "pro")}&ref=${normCode}`;
    case "programme":
      return `${WEB_ORIGIN}/programmes?prog=${encodeURIComponent(campaign.targetSlug || campaign.slug)}&ref=${normCode}`;
    default:
      return `${WEB_ORIGIN}/i/${normCode}`;
  }
}

/**
 * Build direct payment link for mobile.
 */
export function buildMobilePaymentUrl(
  campaign: AffiliateCampaign,
  code: string,
): string {
  const normCode = encodeURIComponent(code.trim());
  if (campaign.paymentLinkUrl) {
    const hasQ = campaign.paymentLinkUrl.includes("?");
    return `${campaign.paymentLinkUrl}${hasQ ? "&" : "?"}ref=${normCode}&affiliate=${normCode}`;
  }
  return `${WEB_ORIGIN}/checkout?item=${encodeURIComponent(campaign.slug)}&ref=${normCode}`;
}

export function formatInr(val: number): string {
  return "₹" + Number(val || 0).toLocaleString("en-IN");
}
