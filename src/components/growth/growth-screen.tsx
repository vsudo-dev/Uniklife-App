"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  ArrowRight,
  BadgeCheck,
  Ban,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Gift,
  GraduationCap,
  IndianRupee,
  Layers,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  QrCode,
  Rocket,
  Share2,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  Wallet,
  X,
  Zap,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { ProgressRing } from "@/components/ui/progress-ring";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  type AffiliateCampaign,
  type AffiliateConversion,
  type AffiliateDashboardData,
  type CampaignPillar,
  buildAffiliatePaymentUrl,
  buildAffiliateTrackingUrl,
  getMarketingSwipeCopy,
  loadAffiliateDashboard,
  requestAffiliatePayout,
  saveAffiliatePayoutDetails,
} from "@/lib/affiliates";

const PILLAR_TABS: { id: CampaignPillar | "all"; label: string; icon: typeof BookOpen }[] = [
  { id: "all", label: "All Opportunities", icon: Sparkles },
  { id: "course", label: "Courses", icon: GraduationCap },
  { id: "event", label: "Events & Summits", icon: Ticket },
  { id: "membership", label: "Memberships", icon: Crown },
  { id: "programme", label: "Programmes", icon: Rocket },
];

export function GrowthScreen() {
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);

  const [data, setData] = useState<AffiliateDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activePillar, setActivePillar] = useState<CampaignPillar | "all">("all");
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  // Modals
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [swipeModalCampaign, setSwipeModalCampaign] = useState<AffiliateCampaign | null>(null);

  // Payout Form States
  const [payoutMethod, setPayoutMethod] = useState<"upi" | "bank">("upi");
  const [upiId, setUpiId] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAcc, setBankAcc] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [panGst, setPanGst] = useState("");
  const [savingBanking, setSavingBanking] = useState(false);

  // Withdrawal Request States
  const [withdrawalAmount, setWithdrawalAmount] = useState("");
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadAffiliateDashboard(authUser?.id);
      setData(res);
      if (res.partner) {
        setPayoutMethod(res.partner.payoutMethod || "upi");
        setUpiId(res.partner.payoutUpi || "");
        setBankName(res.partner.payoutBankName || "");
        setBankAcc(res.partner.payoutBankAcc || "");
        setBankIfsc(res.partner.payoutBankIfsc || "");
        setBeneficiary(res.partner.payoutBeneficiary || "");
        setPanGst(res.partner.panOrGst || "");
      }
    } catch (e) {
      toast("Failed to load affiliate partner state", "danger");
    } finally {
      setLoading(false);
    }
  }, [authUser?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const partner = data?.partner;
  const affiliateCode = partner?.code || (profile.handle ? profile.handle.toUpperCase() : "PARTNER-UB");

  // Filter campaigns
  const filteredCampaigns = useMemo(() => {
    if (!data?.campaigns) return [];
    if (activePillar === "all") return data.campaigns;
    return data.campaigns.filter((c) => c.targetType === activePillar);
  }, [data?.campaigns, activePillar]);

  // Copy helper
  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(text);
      toast(`${label} copied to clipboard`, "success");
      setTimeout(() => setCopiedLink(null), 2000);
    } catch {
      toast("Could not copy link", "danger");
    }
  };

  // WhatsApp share
  const shareToWhatsApp = (campaign: AffiliateCampaign) => {
    const link = buildAffiliatePaymentUrl(campaign, affiliateCode);
    const swipes = getMarketingSwipeCopy(campaign, affiliateCode, link);
    const url = `https://wa.me/?text=${encodeURIComponent(swipes.whatsapp)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Save banking
  const handleSaveBanking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner?.id) return;
    setSavingBanking(true);
    try {
      const res = await saveAffiliatePayoutDetails(partner.id, {
        method: payoutMethod,
        upi: upiId,
        bankName,
        bankAcc,
        bankIfsc,
        beneficiary,
        panOrGst: panGst,
      });
      if (!res.ok) throw new Error(res.error || "Failed to save banking details");
      toast("Payout details saved successfully", "success");
      setBankModalOpen(false);
      void loadData();
    } catch (e) {
      toast((e as Error).message || "Failed to save details", "danger");
    } finally {
      setSavingBanking(false);
    }
  };

  // Request payout
  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner?.id) return;
    const amt = Number(withdrawalAmount);
    if (!amt || amt <= 0) {
      toast("Please enter a valid withdrawal amount", "danger");
      return;
    }
    if (amt > partner.pendingBalanceInr) {
      toast("Requested amount exceeds your available balance", "danger");
      return;
    }

    const addr =
      partner.payoutMethod === "upi"
        ? partner.payoutUpi
        : `${partner.payoutBankName} (A/C: ${partner.payoutBankAcc}, IFSC: ${partner.payoutBankIfsc})`;

    if (!addr) {
      toast("Please configure your payout method first", "danger");
      setPayoutModalOpen(false);
      setBankModalOpen(true);
      return;
    }

    setSubmittingWithdrawal(true);
    try {
      const res = await requestAffiliatePayout(
        partner.id,
        amt,
        partner.payoutMethod,
        addr,
      );
      if (!res.ok) throw new Error(res.error || "Failed to submit payout request");
      toast(`Withdrawal request for ₹${amt.toLocaleString("en-IN")} submitted`, "success");
      setPayoutModalOpen(false);
      setWithdrawalAmount("");
      void loadData();
    } catch (e) {
      toast((e as Error).message || "Withdrawal failed", "danger");
    } finally {
      setSubmittingWithdrawal(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-28 text-center">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="mt-3 text-sm font-semibold text-ink-3">Loading Affiliate & Partner Studio…</p>
      </div>
    );
  }

  const defaultShareUrl = `https://unikbiz.com/i/${encodeURIComponent(affiliateCode)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6">
      {/* Top Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-card via-card to-brand/5 p-6 sm:p-8 shadow-soft">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-xs font-bold text-brand">
                <Crown className="size-3.5" /> Official Partner Program
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600">
                <CheckCircle2 className="size-3" /> Active Ambassador
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-ink sm:text-3xl">
              Promote Courses, Events & Memberships. Earn Generous Commissions.
            </h1>
            <p className="text-sm leading-relaxed text-ink-3">
              Share individual courses, event passes, and executive programmes with founders and leaders.
              Get paid directly via UPI or Bank Transfer every time someone enrolls or purchases.
            </p>
          </div>

          {/* Quick Affiliate Link Card */}
          <div className="flex shrink-0 flex-col gap-3 rounded-2xl border border-line bg-card p-4 sm:min-w-[340px] shadow-sm">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-ink-3">Your Partner Code</span>
              <span className="font-mono font-extrabold text-brand text-sm">{affiliateCode}</span>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2/50 px-3 py-2 text-xs">
              <span className="truncate font-mono text-ink-2">{defaultShareUrl}</span>
              <button
                type="button"
                onClick={() => copyToClipboard(defaultShareUrl, "General partner link")}
                className="ml-auto text-brand hover:text-brand-dark"
                title="Copy link"
              >
                {copiedLink === defaultShareUrl ? (
                  <Check className="size-4 text-success" />
                ) : (
                  <Copy className="size-4" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const url = `https://wa.me/?text=${encodeURIComponent(`Join me on Uniklife: ${defaultShareUrl} (Code: ${affiliateCode})`)}`;
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
                className={cn(btn("primary", "sm"), "flex-1 justify-center bg-emerald-600 hover:bg-emerald-700 font-bold")}
              >
                <MessageCircle className="size-3.5" /> Share WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className={cn(btn("soft", "sm"), "p-2")}
                title="View QR Code"
              >
                <QrCode className="size-4 text-ink-2" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:gap-4">
        {/* Total Earned */}
        <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>Total Earnings</span>
            <div className="grid size-7 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600">
              <IndianRupee className="size-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            ₹{(data?.stats.totalEarnedInr ?? 0).toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] font-semibold text-emerald-600 mt-1 block">
            Lifetime accumulated
          </span>
        </div>

        {/* Available Balance */}
        <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>Pending Clearance</span>
            <div className="grid size-7 place-items-center rounded-lg bg-brand/10 text-brand">
              <Clock className="size-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-brand sm:text-3xl">
            ₹{(data?.stats.pendingBalanceInr ?? 0).toLocaleString("en-IN")}
          </p>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-[11px] text-ink-3">Available for payout</span>
            {(data?.stats.pendingBalanceInr ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => setPayoutModalOpen(true)}
                className="text-[11px] font-extrabold text-brand hover:underline"
              >
                Withdraw →
              </button>
            )}
          </div>
        </div>

        {/* Total Paid Out */}
        <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>Settled Payouts</span>
            <div className="grid size-7 place-items-center rounded-lg bg-blue-500/10 text-blue-600">
              <Wallet className="size-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            ₹{(data?.stats.totalPaidInr ?? 0).toLocaleString("en-IN")}
          </p>
          <span className="text-[11px] text-ink-3 mt-1 block">
            Direct to UPI / Bank
          </span>
        </div>

        {/* Total Sales / Conversions */}
        <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-3">
            <span>Sales & Conversions</span>
            <div className="grid size-7 place-items-center rounded-lg bg-purple-500/10 text-purple-600">
              <TrendingUp className="size-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-black tracking-tight text-ink sm:text-3xl">
            {data?.stats.salesCount ?? 0}
          </p>
          <span className="text-[11px] font-semibold text-purple-600 mt-1 block">
            ~{data?.stats.estimatedConversionRate ?? 0}% Conversion Rate
          </span>
        </div>
      </div>

      {/* Main Content Sections: Campaigns, Conversions, Payouts */}
      <div className="space-y-6">
        {/* Section Header & Pillar Filter Tabs */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-line pb-4">
          <div>
            <h2 className="text-lg font-bold text-ink sm:text-xl">
              Campaigns & Direct Payment Links
            </h2>
            <p className="text-xs text-ink-3">
              Activate products and share direct payment links to earn immediate commissions
            </p>
          </div>

          {/* Pillar Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-card p-1">
            {PILLAR_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activePillar === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePillar(tab.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                    isActive
                      ? "bg-brand text-white shadow-sm"
                      : "text-ink-3 hover:bg-card-2 hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Campaigns Grid */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredCampaigns.map((campaign) => {
            const trackingUrl = buildAffiliateTrackingUrl(campaign, affiliateCode);
            const paymentUrl = buildAffiliatePaymentUrl(campaign, affiliateCode);
            const isCopyTrackActive = copiedLink === trackingUrl;
            const isCopyPayActive = copiedLink === paymentUrl;

            return (
              <div
                key={campaign.id}
                className="flex flex-col justify-between rounded-2xl border border-line bg-card p-5 transition hover:border-brand/40 hover:shadow-soft"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-card-2 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-ink-2">
                      {campaign.targetType}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-black text-emerald-600">
                      <Sparkles className="size-3" />
                      {campaign.badgeLabel ||
                        (campaign.commissionType === "percentage"
                          ? `${campaign.commissionValue}% Commission`
                          : `₹${campaign.commissionValue} Flat`)}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="font-extrabold text-ink text-base leading-snug">
                      {campaign.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-3">
                      {campaign.description}
                    </p>
                  </div>

                  {/* Price & Projected Commission */}
                  <div className="flex items-center justify-between rounded-xl border border-line bg-card-2/40 px-3.5 py-2 text-xs">
                    <div>
                      <span className="text-[10px] text-ink-3 uppercase font-bold">Price</span>
                      <p className="font-extrabold text-ink">
                        {campaign.priceInr > 0
                          ? `₹${campaign.priceInr.toLocaleString("en-IN")}`
                          : "Free Entry"}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-emerald-600 uppercase font-bold">
                        You Earn
                      </span>
                      <p className="font-black text-emerald-600 text-sm">
                        {campaign.commissionType === "percentage"
                          ? `₹${Math.round((campaign.priceInr * campaign.commissionValue) / 100).toLocaleString("en-IN")} / sale`
                          : `₹${campaign.commissionValue.toLocaleString("en-IN")} / sale`}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Actions & Links */}
                <div className="mt-4 space-y-2 border-t border-line/60 pt-3">
                  {/* Direct Payment Link Action */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(paymentUrl, "Direct Payment Link")}
                      className={cn(
                        btn("primary", "sm"),
                        "flex-1 justify-center font-bold text-xs shadow-sm bg-brand hover:bg-brand-dark",
                      )}
                    >
                      {isCopyPayActive ? <Check className="size-3.5" /> : <Link2 className="size-3.5" />}
                      Copy Payment Link
                    </button>
                    <button
                      type="button"
                      onClick={() => shareToWhatsApp(campaign)}
                      className="grid size-8 place-items-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm"
                      title="Share to WhatsApp with Swipes"
                    >
                      <MessageCircle className="size-4" />
                    </button>
                  </div>

                  {/* Secondary Actions */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(trackingUrl, "Landing page link")}
                      className="text-ink-3 hover:text-ink font-medium"
                    >
                      {isCopyTrackActive ? "✓ Tracking link copied" : "Copy Page Link"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwipeModalCampaign(campaign)}
                      className="font-bold text-brand hover:underline"
                    >
                      Swipe Copy Kit →
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Conversion Ledger & Banking Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Conversion & Attributed Sales Ledger (2 cols) */}
        <div className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-ink">
              Recent Attributed Conversions ({data?.conversions.length ?? 0})
            </h3>
            <span className="text-xs text-ink-3">Live verified sales</span>
          </div>

          <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
            {(data?.conversions.length ?? 0) === 0 ? (
              <div className="p-10 text-center text-xs text-ink-3">
                No conversions yet. Share your course and event links to start earning!
              </div>
            ) : (
              <div className="scrollbar-thin overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-line bg-card-2/50 text-[11px] font-bold text-ink-3 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">Buyer</th>
                      <th className="px-4 py-2.5">Sale</th>
                      <th className="px-4 py-2.5">Commission</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data?.conversions.map((conv) => (
                      <tr key={conv.id} className="hover:bg-card-2/40">
                        <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">
                          {conv.createdAt ? new Date(conv.createdAt).toLocaleDateString("en-IN") : "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="truncate font-semibold text-ink max-w-[150px]">
                            {conv.campaignTitle || conv.targetType}
                          </p>
                          <span className="text-[10px] text-ink-3 capitalize">{conv.targetType}</span>
                        </td>
                        <td className="px-4 py-2.5 text-ink-2">
                          {conv.buyerName || conv.buyerEmail || "Verified Buyer"}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold text-ink">
                          ₹{conv.saleAmountInr.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold text-emerald-600">
                          +₹{conv.commissionAmountInr.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase",
                              conv.status === "approved" || conv.status === "paid"
                                ? "bg-emerald-500/10 text-emerald-600"
                                : conv.status === "cancelled"
                                ? "bg-danger/10 text-danger"
                                : "bg-warning/10 text-warning",
                            )}
                          >
                            {conv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Banking & Payouts Card (1 col) */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-line bg-card p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="size-4 text-brand" />
                <h3 className="font-bold text-ink text-sm">Payout Settings</h3>
              </div>
              <button
                type="button"
                onClick={() => setBankModalOpen(true)}
                className="text-xs font-bold text-brand hover:underline"
              >
                {partner?.payoutUpi || partner?.payoutBankAcc ? "Edit" : "+ Setup"}
              </button>
            </div>

            {partner?.payoutMethod === "upi" && partner.payoutUpi ? (
              <div className="rounded-xl border border-line bg-card-2/40 p-3 text-xs space-y-1">
                <span className="text-ink-3 font-semibold">Configured UPI ID:</span>
                <p className="font-mono font-bold text-ink text-sm">{partner.payoutUpi}</p>
                <span className="text-[10.5px] text-emerald-600 font-semibold">Instant settlement active</span>
              </div>
            ) : partner?.payoutMethod === "bank" && partner.payoutBankAcc ? (
              <div className="rounded-xl border border-line bg-card-2/40 p-3 text-xs space-y-1">
                <span className="text-ink-3 font-semibold">{partner.payoutBankName || "Bank Account"}:</span>
                <p className="font-mono font-bold text-ink">A/C: {partner.payoutBankAcc}</p>
                <p className="text-[11px] font-mono text-ink-3">IFSC: {partner.payoutBankIfsc}</p>
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-card-2/30 p-3.5 text-center text-xs space-y-2">
                <p className="text-ink-3">No payout method configured yet.</p>
                <button
                  type="button"
                  onClick={() => setBankModalOpen(true)}
                  className={cn(btn("primary", "sm"), "w-full justify-center font-bold")}
                >
                  Set UPI / Bank Details
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={(partner?.pendingBalanceInr ?? 0) < 500}
              onClick={() => setPayoutModalOpen(true)}
              className={cn(btn("primary", "md"), "w-full justify-center font-bold bg-emerald-600 hover:bg-emerald-700 shadow-sm")}
            >
              <IndianRupee className="size-4" /> Request Payout Withdrawal
            </button>
            <p className="text-[11px] text-center text-ink-3">
              Minimum payout threshold: ₹500 · Settled within 24-48 hours
            </p>
          </div>

          {/* Payouts History */}
          <div className="rounded-2xl border border-line bg-card p-4 shadow-sm space-y-3">
            <h4 className="text-xs font-bold text-ink">Payout Settlement History</h4>
            {(data?.payouts.length ?? 0) === 0 ? (
              <p className="text-center py-4 text-xs text-ink-3">No withdrawal requests yet.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {data?.payouts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-card-2/50 p-2.5 text-xs"
                  >
                    <div>
                      <p className="font-mono font-extrabold text-ink">
                        ₹{p.amountInr.toLocaleString("en-IN")}
                      </p>
                      <p className="text-[10px] text-ink-3">
                        {p.transactionRef ? `Ref: ${p.transactionRef}` : p.payoutChannel.toUpperCase()}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                        p.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-600"
                          : p.status === "rejected"
                          ? "bg-danger/10 text-danger"
                          : "bg-warning/10 text-warning",
                      )}
                    >
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bank / UPI Setup Modal */}
      {bankModalOpen && (
        <Modal
          open={bankModalOpen}
          onClose={() => setBankModalOpen(false)}
          title="Payout & Settlement Details"
          className="max-w-md"
        >
          <form onSubmit={handleSaveBanking} className="space-y-4 pt-2">
            <div className="flex rounded-xl border border-line p-1 bg-card-2">
              <button
                type="button"
                onClick={() => setPayoutMethod("upi")}
                className={cn(
                  "flex-1 py-1.5 text-xs font-bold rounded-lg transition",
                  payoutMethod === "upi" ? "bg-card text-brand shadow-sm" : "text-ink-3",
                )}
              >
                UPI ID (Instant)
              </button>
              <button
                type="button"
                onClick={() => setPayoutMethod("bank")}
                className={cn(
                  "flex-1 py-1.5 text-xs font-bold rounded-lg transition",
                  payoutMethod === "bank" ? "bg-card text-brand shadow-sm" : "text-ink-3",
                )}
              >
                Bank Transfer (NEFT/IMPS)
              </button>
            </div>

            {payoutMethod === "upi" ? (
              <Field label="UPI ID / VPA">
                <input
                  className="input w-full font-mono text-sm"
                  placeholder="e.g. founder@okhdfcbank"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  required
                />
                <p className="text-[11px] text-ink-3 mt-1">Direct instant credit to your GPay, PhonePe or Paytm UPI.</p>
              </Field>
            ) : (
              <div className="space-y-3">
                <Field label="Beneficiary Name">
                  <input
                    className="input w-full text-xs"
                    placeholder="Account holder name"
                    value={beneficiary}
                    onChange={(e) => setBeneficiary(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Bank Name">
                  <input
                    className="input w-full text-xs"
                    placeholder="e.g. HDFC Bank, ICICI Bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    required
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Account Number">
                    <input
                      className="input w-full font-mono text-xs"
                      placeholder="Account number"
                      value={bankAcc}
                      onChange={(e) => setBankAcc(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="IFSC Code">
                    <input
                      className="input w-full font-mono text-xs uppercase"
                      placeholder="e.g. HDFC0001234"
                      value={bankIfsc}
                      onChange={(e) => setBankIfsc(e.target.value)}
                      required
                    />
                  </Field>
                </div>
              </div>
            )}

            <Field label="PAN / GSTIN (Optional for TDS compliance)">
              <input
                className="input w-full font-mono text-xs uppercase"
                placeholder="Optional"
                value={panGst}
                onChange={(e) => setPanGst(e.target.value)}
              />
            </Field>

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => setBankModalOpen(false)} className={btn("ghost", "sm")}>
                Cancel
              </button>
              <button type="submit" disabled={savingBanking} className={btn("primary", "sm")}>
                {savingBanking ? <Loader2 className="size-3.5 animate-spin" /> : <SaveIcon className="size-3.5" />}
                Save Payout Details
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Withdrawal Request Modal */}
      {payoutModalOpen && (
        <Modal
          open={payoutModalOpen}
          onClose={() => setPayoutModalOpen(false)}
          title="Withdraw Earnings"
          className="max-w-md"
        >
          <form onSubmit={handleRequestPayout} className="space-y-4 pt-2">
            <div className="rounded-xl border border-line bg-card-2 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-ink-3">Available Balance:</span>
                <span className="font-mono font-extrabold text-ink">
                  ₹{(partner?.pendingBalanceInr ?? 0).toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-3">Payout Destination:</span>
                <span className="font-mono font-bold text-brand truncate max-w-[200px]">
                  {partner?.payoutMethod === "upi" ? partner.payoutUpi : partner?.payoutBankAcc}
                </span>
              </div>
            </div>

            <Field label="Withdrawal Amount (₹)">
              <input
                type="number"
                min="500"
                max={partner?.pendingBalanceInr ?? 0}
                className="input w-full font-mono text-base font-bold"
                placeholder="Minimum ₹500"
                value={withdrawalAmount}
                onChange={(e) => setWithdrawalAmount(e.target.value)}
                required
              />
            </Field>

            <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
              <button type="button" onClick={() => setPayoutModalOpen(false)} className={btn("ghost", "sm")}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingWithdrawal || !withdrawalAmount}
                className={cn(btn("primary", "sm"), "bg-emerald-600 hover:bg-emerald-700 font-bold")}
              >
                {submittingWithdrawal ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Confirm Withdrawal
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* QR Code Modal */}
      {qrModalOpen && (
        <Modal
          open={qrModalOpen}
          onClose={() => setQrModalOpen(false)}
          title="Partner Referral QR Code"
          className="max-w-xs text-center"
        >
          <div className="space-y-3 py-3">
            <div className="mx-auto grid size-48 place-items-center rounded-2xl border border-line bg-white p-2">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(defaultShareUrl)}`}
                alt="Partner QR"
                className="size-44"
              />
            </div>
            <p className="font-mono text-xs font-bold text-ink">{affiliateCode}</p>
            <p className="text-[11px] text-ink-3">Scan to open partner checkout and registration.</p>
          </div>
        </Modal>
      )}

      {/* Marketing Swipe Kit Modal */}
      {swipeModalCampaign && (
        <Modal
          open={!!swipeModalCampaign}
          onClose={() => setSwipeModalCampaign(null)}
          title={`Marketing Swipes · ${swipeModalCampaign.title}`}
          className="max-w-lg"
        >
          <div className="space-y-4 pt-2 text-xs">
            <p className="text-ink-3">
              Copy pre-written promotional copy to post in your WhatsApp groups, Telegram channels, and LinkedIn:
            </p>

            {(() => {
              const paymentLink = buildAffiliatePaymentUrl(swipeModalCampaign, affiliateCode);
              const swipes = getMarketingSwipeCopy(swipeModalCampaign, affiliateCode, paymentLink);

              return (
                <div className="space-y-3">
                  <div className="rounded-xl border border-line bg-card-2 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-600 flex items-center gap-1">
                        <MessageCircle className="size-3.5" /> WhatsApp & Telegram Format
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(swipes.whatsapp, "WhatsApp swipe")}
                        className="font-bold text-brand hover:underline"
                      >
                        Copy
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-ink-2 bg-card p-2 rounded-lg border border-line/60">
                      {swipes.whatsapp}
                    </pre>
                  </div>

                  <div className="rounded-xl border border-line bg-card-2 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-blue-600 flex items-center gap-1">
                        <Mail className="size-3.5" /> Email Pitch Format
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(swipes.email, "Email swipe")}
                        className="font-bold text-brand hover:underline"
                      >
                        Copy
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-ink-2 bg-card p-2 rounded-lg border border-line/60">
                      {swipes.email}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
}

function SaveIcon({ className }: { className?: string }) {
  return <Check className={className} />;
}
