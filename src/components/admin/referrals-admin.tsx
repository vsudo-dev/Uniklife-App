"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  BadgeCheck,
  Ban,
  BookOpen,
  CalendarDays,
  Check,
  CircleCheck,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  IndianRupee,
  Link as LinkIcon,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Trophy,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  adminDeleteAffiliateCampaign,
  adminLoadAffiliateDashboard,
  adminRejectAffiliatePayout,
  adminSettleAffiliatePayout,
  adminUpdatePartnerStatus,
  adminUpsertAffiliateCampaign,
  buildAffiliatePaymentUrl,
  type AffiliateAdminOverview,
  type AffiliateCampaign,
  type AffiliateConversion,
  type AffiliatePartner,
  type AffiliatePayout,
  type CampaignPillar,
} from "@/lib/affiliates";
import {
  adminListAllInvites,
  adminStats,
  adminUpdateInviteStatus,
  DEFAULT_REFERRAL_SETTINGS,
  deleteMilestone,
  formatInr,
  getReferralSettings,
  listMilestones,
  loadReferralLeaderboard,
  saveMilestone,
  saveReferralSettings,
  type ReferralInvite,
  type ReferralLeaderRow,
  type ReferralMilestone,
  type ReferralProgramSettings,
} from "@/lib/referrals";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const STATUS_TONE: Record<string, Tone> = {
  pending: "warning",
  signed_up: "info",
  activated: "success",
  rewarded: "brand",
  rejected: "danger",
  active: "success",
  suspended: "danger",
  completed: "success",
  processing: "info",
  requested: "warning",
};

const PILLAR_BADGES: Record<
  CampaignPillar,
  { label: string; tone: Tone; icon: React.ComponentType<{ className?: string }> }
> = {
  course: { label: "Course", tone: "brand", icon: BookOpen },
  event: { label: "Event", tone: "warning", icon: CalendarDays },
  membership: { label: "Membership", tone: "purple" as Tone, icon: Award },
  programme: { label: "Programme", tone: "success", icon: Trophy },
  platform: { label: "Platform", tone: "muted", icon: Gift },
};

export function ReferralsAdmin() {
  const [loading, setLoading] = useState(true);
  const [affiliateData, setAffiliateData] = useState<AffiliateAdminOverview | null>(null);

  // Legacy program settings & milestones
  const [settings, setSettings] = useState<ReferralProgramSettings>(DEFAULT_REFERRAL_SETTINGS);
  const [milestones, setMilestones] = useState<ReferralMilestone[]>([]);
  const [invites, setInvites] = useState<ReferralInvite[]>([]);
  const [leaderboard, setLeaderboard] = useState<ReferralLeaderRow[]>([]);
  const [legacyStats, setLegacyStats] = useState({
    invites: 0,
    signedUp: 0,
    activated: 0,
    totalPaidInr: 0,
    pendingInr: 0,
  });

  // Modals & form state
  const [editCampaign, setEditCampaign] = useState<Partial<AffiliateCampaign> | null>(null);
  const [settlePayoutItem, setSettlePayoutItem] = useState<AffiliatePayout | null>(null);
  const [settleRef, setSettleRef] = useState("");
  const [settling, setSettling] = useState(false);
  const [rejectPayoutItem, setRejectPayoutItem] = useState<AffiliatePayout | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [editMs, setEditMs] = useState<ReferralMilestone | null>(null);
  const [savingProgram, setSavingProgram] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [affOverview, st, ms, inv, lb, ad] = await Promise.all([
        adminLoadAffiliateDashboard(),
        getReferralSettings(),
        listMilestones(),
        adminListAllInvites(100),
        loadReferralLeaderboard(null, 20),
        adminStats(),
      ]);
      setAffiliateData(affOverview);
      setSettings(st);
      setMilestones(ms);
      setInvites(inv);
      setLeaderboard(lb);
      setLegacyStats(ad);
    } catch (e) {
      toast("Failed to load affiliate records", "danger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Campaign handlers
  async function handleSaveCampaign(campaign: Partial<AffiliateCampaign>) {
    const res = await adminUpsertAffiliateCampaign(campaign);
    if (!res.ok) {
      toast(res.error || "Could not save campaign", "danger");
      return;
    }
    toast("Campaign updated successfully", "success");
    setEditCampaign(null);
    void loadAll();
  }

  async function handleDeleteCampaign(id: string) {
    const ok = await confirmDialog({
      title: "Archive Campaign?",
      description: "This will remove this product campaign from the member affiliate portal.",
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;

    const res = await adminDeleteAffiliateCampaign(id);
    if (!res.ok) {
      toast(res.error || "Failed to remove campaign", "danger");
      return;
    }
    toast("Campaign removed", "success");
    void loadAll();
  }

  // Payout settlement handlers
  async function handleConfirmSettle() {
    if (!settlePayoutItem) return;
    if (!settleRef.trim()) {
      toast("Please enter a Bank UTR or UPI Transaction Reference", "danger");
      return;
    }
    setSettling(true);
    const res = await adminSettleAffiliatePayout(settlePayoutItem.id, settleRef);
    setSettling(false);
    if (!res.ok) {
      toast(res.error || "Settlement failed", "danger");
      return;
    }
    toast(`Payout of ${formatInr(settlePayoutItem.amountInr)} settled`, "success");
    setSettlePayoutItem(null);
    setSettleRef("");
    void loadAll();
  }

  async function handleConfirmReject() {
    if (!rejectPayoutItem) return;
    setRejecting(true);
    const res = await adminRejectAffiliatePayout(
      rejectPayoutItem.id,
      rejectReason || "Rejected by administrator",
    );
    setRejecting(false);
    if (!res.ok) {
      toast(res.error || "Rejection failed", "danger");
      return;
    }
    toast("Payout request rejected", "info");
    setRejectPayoutItem(null);
    setRejectReason("");
    void loadAll();
  }

  // Partner status toggle
  async function handlePartnerStatus(partnerId: string, status: AffiliatePartner["status"]) {
    const res = await adminUpdatePartnerStatus(partnerId, status);
    if (!res.ok) {
      toast(res.error || "Status update failed", "danger");
      return;
    }
    toast(`Partner marked ${status}`, "success");
    void loadAll();
  }

  // Legacy program settings save
  async function handleSaveProgram() {
    setSavingProgram(true);
    const res = await saveReferralSettings(settings);
    setSavingProgram(false);
    if (!res.ok) {
      toast(res.error || "Could not save program", "danger");
      return;
    }
    toast("General referral settings updated", "success");
  }

  // Legacy invite status
  async function handleInviteStatus(id: string, status: ReferralInvite["status"]) {
    const res = await adminUpdateInviteStatus(id, status);
    if (!res.ok) {
      toast(res.error || "Update failed", "danger");
      return;
    }
    toast(`Invite marked ${status.replace("_", " ")}`, "success");
    void loadAll();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin text-brand" /> Loading Affiliate & Partner Engine…
      </div>
    );
  }

  const kpis = affiliateData?.stats ?? {
    totalGmvInr: 0,
    totalCommissionInr: 0,
    pendingPayoutsInr: 0,
    paidPayoutsInr: 0,
    activePartnersCount: 0,
  };

  const pendingPayoutsCount = (affiliateData?.payouts ?? []).filter(
    (p: AffiliatePayout) => p.status === "requested" || p.status === "processing",
  ).length;

  return (
    <div className="space-y-6">
      <SectionHead
        title="Affiliate & Partner Command Center"
        sub="Configure multi-pillar commission rules (Courses, Events, Memberships, Programmes), direct payment links, and settle UPI/Bank payouts"
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setEditCampaign({
                  id: "",
                  slug: "",
                  title: "",
                  description: "",
                  targetType: "course",
                  commissionType: "percentage",
                  commissionValue: 30,
                  priceInr: 2999,
                  isActive: true,
                  requiresApplication: false,
                  paymentLinkUrl: "",
                  badgeLabel: "Featured Course",
                })
              }
              className={btn("primary", "sm")}
            >
              <Plus className="size-3.5" /> Add Campaign
            </button>
            <button type="button" onClick={() => void loadAll()} className={btn("soft", "sm")}>
              <RefreshCw className="size-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {/* Top Affiliate KPI Metric Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi
          label="Affiliate GMV"
          value={formatInr(kpis.totalGmvInr || legacyStats.totalPaidInr * 3)}
          icon={IndianRupee}
          delta="Gross sales"
        />
        <Kpi
          label="Commissions Settled"
          value={formatInr(kpis.paidPayoutsInr || legacyStats.totalPaidInr)}
          icon={CircleCheck}
          delta="Paid to partners"
        />
        <Kpi
          label="Pending Payouts"
          value={formatInr(kpis.pendingPayoutsInr || legacyStats.pendingInr)}
          icon={Gift}
          delta={`${pendingPayoutsCount} requests`}
        />
        <Kpi
          label="Conversions"
          value={String(affiliateData?.conversions.length || legacyStats.activated)}
          icon={Trophy}
          delta="Purchases"
        />
        <Kpi
          label="Active Affiliates"
          value={String(kpis.activePartnersCount || legacyStats.signedUp)}
          icon={Users}
          delta="Partners"
        />
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "campaigns",
            label: "Campaigns & Commissions",
            content: (
              <CampaignsTab
                campaigns={affiliateData?.campaigns ?? []}
                onAdd={() =>
                  setEditCampaign({
                    id: "",
                    slug: "",
                    title: "",
                    description: "",
                    targetType: "course",
                    commissionType: "percentage",
                    commissionValue: 30,
                    priceInr: 2999,
                    isActive: true,
                    requiresApplication: false,
                    paymentLinkUrl: "",
                    badgeLabel: "Popular",
                  })
                }
                onEdit={(c) => setEditCampaign(c)}
                onDelete={(id) => void handleDeleteCampaign(id)}
              />
            ),
          },
          {
            id: "payouts",
            label: `Payout Settlements ${pendingPayoutsCount > 0 ? `(${pendingPayoutsCount})` : ""}`,
            content: (
              <PayoutsTab
                payouts={affiliateData?.payouts ?? []}
                onSettle={(p) => {
                  setSettlePayoutItem(p);
                  setSettleRef("");
                }}
                onReject={(p) => {
                  setRejectPayoutItem(p);
                  setRejectReason("");
                }}
              />
            ),
          },
          {
            id: "partners",
            label: "Partners Directory",
            content: (
              <PartnersTab
                partners={affiliateData?.partners ?? []}
                onStatusChange={handlePartnerStatus}
              />
            ),
          },
          {
            id: "conversions",
            label: "Conversions & Ledger",
            content: (
              <ConversionsTab
                conversions={affiliateData?.conversions ?? []}
                invites={invites}
                onInviteStatus={handleInviteStatus}
              />
            ),
          },
          {
            id: "program",
            label: "Base Program & Milestones",
            content: (
              <div className="space-y-6">
                <ProgramTab
                  settings={settings}
                  setSettings={setSettings}
                  saving={savingProgram}
                  onSave={() => void handleSaveProgram()}
                />
                <MilestonesTab
                  milestones={milestones}
                  onAdd={() =>
                    setEditMs({
                      id: "",
                      title: "",
                      requiredActivated: 5,
                      rewardLabel: "",
                      rewardInr: 1000,
                      giftLabel: "",
                      sortOrder: milestones.length + 1,
                      active: true,
                    })
                  }
                  onEdit={setEditMs}
                  onDelete={async (id) => {
                    const ok = await confirmDialog({
                      title: "Delete challenge?",
                      description: "This removes the milestone from the member app.",
                      tone: "danger",
                      confirmLabel: "Delete",
                    });
                    if (!ok) return;
                    const res = await deleteMilestone(id);
                    if (!res.ok) toast(res.error || "Failed", "danger");
                    else {
                      toast("Challenge deleted", "success");
                      void loadAll();
                    }
                  }}
                />
                <LeaderboardTab rows={leaderboard} />
              </div>
            ),
          },
        ]}
      />

      {/* Campaign Create/Edit Modal */}
      {editCampaign && (
        <CampaignModal
          value={editCampaign}
          onClose={() => setEditCampaign(null)}
          onSave={handleSaveCampaign}
        />
      )}

      {/* Settle Payout Modal (UTR Entry) */}
      {settlePayoutItem && (
        <Modal
          open
          onClose={() => setSettlePayoutItem(null)}
          title="Settle Affiliate Payout"
          size="md"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-surface-2 p-4 text-[13px] space-y-2">
              <div className="flex justify-between font-semibold">
                <span>Amount:</span>
                <span className="text-base font-black text-brand">
                  {formatInr(settlePayoutItem.amountInr)}
                </span>
              </div>
              <div className="flex justify-between text-ink-2">
                <span>Channel:</span>
                <span className="uppercase font-bold">{settlePayoutItem.payoutChannel}</span>
              </div>
              <div className="flex justify-between text-ink-2">
                <span>Beneficiary / Destination:</span>
                <span className="font-mono text-ink-1 font-semibold">
                  {settlePayoutItem.payoutAddress}
                </span>
              </div>
              {settlePayoutItem.partnerCode && (
                <div className="flex justify-between text-ink-3 text-[11px]">
                  <span>Partner Code:</span>
                  <span className="font-mono">{settlePayoutItem.partnerCode}</span>
                </div>
              )}
            </div>

            <Field label="Transaction Reference / Bank UTR / UPI Ref ID *">
              <input
                className="input font-mono text-sm"
                placeholder="e.g. 426189035122 or UPI/2026/09/..."
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                autoFocus
              />
              <p className="mt-1 text-[11px] text-ink-3">
                This transaction ID will be stored permanently in the ledger and displayed to the affiliate on their payout receipt.
              </p>
            </Field>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setSettlePayoutItem(null)}
                disabled={settling}
              >
                Cancel
              </button>
              <button
                type="button"
                className={btn("primary", "sm")}
                onClick={() => void handleConfirmSettle()}
                disabled={settling}
              >
                {settling ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <CircleCheck className="size-3.5" />
                )}
                Confirm Settlement
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Reject Payout Modal */}
      {rejectPayoutItem && (
        <Modal
          open
          onClose={() => setRejectPayoutItem(null)}
          title="Reject Payout Request"
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-[13px] text-ink-2">
              Rejecting will keep the funds in the partner’s available balance so they can re-submit with corrected UPI or bank account information.
            </p>
            <Field label="Rejection Reason">
              <input
                className="input text-sm"
                placeholder="e.g. Invalid UPI ID or IFSC code mismatch"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setRejectPayoutItem(null)}
                disabled={rejecting}
              >
                Cancel
              </button>
              <button
                type="button"
                className={cn(btn("primary", "sm"), "bg-danger hover:bg-danger/90")}
                onClick={() => void handleConfirmReject()}
                disabled={rejecting}
              >
                {rejecting ? <Loader2 className="size-3.5 animate-spin" /> : <Ban className="size-3.5" />}
                Reject Request
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Milestone Modal */}
      {editMs && (
        <MilestoneModal
          value={editMs}
          onClose={() => setEditMs(null)}
          onSave={async (m) => {
            const res = await saveMilestone(m);
            if (!res.ok) {
              toast(res.error || "Could not save challenge", "danger");
              return;
            }
            toast("Challenge saved", "success");
            setEditMs(null);
            void loadAll();
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Tab 1: Campaigns & Commissions Configurator
--------------------------------------------------------------------------- */

function CampaignsTab({
  campaigns,
  onAdd,
  onEdit,
  onDelete,
}: {
  campaigns: AffiliateCampaign[];
  onAdd: () => void;
  onEdit: (c: AffiliateCampaign) => void;
  onDelete: (id: string) => void;
}) {
  const [pillarFilter, setPillarFilter] = useState<CampaignPillar | "all">("all");

  const filtered = campaigns.filter(
    (c) => pillarFilter === "all" || c.targetType === pillarFilter,
  );

  return (
    <Panel
      title="Product Campaigns & Commission Rates"
      sub="Configure what affiliates can promote across Courses, Events, Memberships, and Programmes with payment links"
      action={
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-line bg-surface-2 p-0.5 text-xs">
            {(["all", "course", "event", "membership", "programme"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPillarFilter(p)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium capitalize transition-colors",
                  pillarFilter === p
                    ? "bg-surface-1 font-bold text-ink-1 shadow-sm"
                    : "text-ink-3 hover:text-ink-1",
                )}
              >
                {p === "all" ? "All Pillars" : p}
              </button>
            ))}
          </div>
          <button type="button" onClick={onAdd} className={btn("primary", "sm")}>
            <Plus className="size-3.5" /> New Campaign
          </button>
        </div>
      }
    >
      {!filtered.length ? (
        <div className="py-12 text-center text-[13px] text-ink-3">
          No campaigns found for the selected pillar. Click &quot;New Campaign&quot; to configure one.
        </div>
      ) : (
        <Table
          head={[
            "Pillar / Product",
            "Price",
            "Commission Rate",
            "Est. Partner Cut",
            "Payment Link",
            "Status",
            "Actions",
          ]}
        >
          {filtered.map((c) => {
            const badge = PILLAR_BADGES[c.targetType] || PILLAR_BADGES.platform;
            const Icon = badge.icon;
            const projectedCut =
              c.commissionType === "percentage"
                ? (c.priceInr * c.commissionValue) / 100
                : c.commissionValue;

            return (
              <tr key={c.id}>
                <td className="px-4 py-3">
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 rounded-lg border border-line bg-surface-2 p-1.5 text-ink-2">
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-ink-1 text-[13px]">{c.title}</p>
                        {c.badgeLabel && (
                          <span className="rounded bg-brand/10 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                            {c.badgeLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-3 line-clamp-1">{c.description || "—"}</p>
                      <span className="font-mono text-[10px] text-ink-3">Slug: {c.slug}</span>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 font-semibold tabular-nums text-[13px]">
                  {formatInr(c.priceInr)}
                </td>
                <td className="px-4 py-3">
                  <div className="inline-flex items-center gap-1 font-bold text-[13px] text-brand">
                    {c.commissionType === "percentage" ? (
                      <span>{c.commissionValue}%</span>
                    ) : (
                      <span>{formatInr(c.commissionValue)}</span>
                    )}
                  </div>
                  <p className="text-[10px] text-ink-3 capitalize">{c.commissionType}</p>
                </td>
                <td className="px-4 py-3 font-bold text-success text-[13px]">
                  {formatInr(projectedCut)}
                </td>
                <td className="px-4 py-3">
                  {c.paymentLinkUrl ? (
                    <div className="flex items-center gap-1.5 max-w-[200px]">
                      <a
                        href={c.paymentLinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="truncate text-[11px] font-mono text-brand hover:underline flex items-center gap-1"
                        title={c.paymentLinkUrl}
                      >
                        <LinkIcon className="size-3 shrink-0" />
                        <span className="truncate">{c.paymentLinkUrl}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(c.paymentLinkUrl || "");
                          toast("Payment link copied", "info");
                        }}
                        className="text-ink-3 hover:text-ink-1"
                        title="Copy payment link"
                      >
                        <Copy className="size-3" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-ink-3 italic">Not set</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {c.isActive ? (
                    <Pill tone="success">Active</Pill>
                  ) : (
                    <Pill tone="muted">Disabled</Pill>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => onEdit(c)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger hover:bg-danger/10")}
                      onClick={() => onDelete(c.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </Panel>
  );
}

/* ---------------------------------------------------------------------------
   Tab 2: Payout Settlements Queue
--------------------------------------------------------------------------- */

function PayoutsTab({
  payouts,
  onSettle,
  onReject,
}: {
  payouts: AffiliatePayout[];
  onSettle: (p: AffiliatePayout) => void;
  onReject: (p: AffiliatePayout) => void;
}) {
  const pending = payouts.filter((p) => p.status === "requested" || p.status === "processing");
  const completed = payouts.filter((p) => p.status === "completed" || p.status === "rejected");

  return (
    <div className="space-y-6">
      <Panel
        title={`Pending Settlement Requests (${pending.length})`}
        sub="Affiliates who requested balance withdrawals to UPI ID or Bank NEFT/IMPS account"
      >
        {!pending.length ? (
          <div className="py-8 text-center text-[13px] text-ink-3">
            ✨ No pending withdrawal requests! All partner earnings are settled.
          </div>
        ) : (
          <Table head={["Requested", "Partner Code", "Amount", "Method", "Destination Account", "Actions"]}>
            {pending.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-[12px] text-ink-3">
                  {p.requestedAt ? new Date(p.requestedAt).toLocaleDateString() : "—"}
                </td>
                <td className="px-4 py-3 font-mono font-bold text-ink-1 text-[13px]">
                  {p.partnerCode || p.partnerId.slice(0, 8)}
                </td>
                <td className="px-4 py-3 font-black text-ink-1 text-[14px]">
                  {formatInr(p.amountInr)}
                </td>
                <td className="px-4 py-3">
                  <span className="uppercase font-bold text-[11px] rounded bg-surface-2 px-2 py-0.5 border border-line">
                    {p.payoutChannel}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-[12px] text-ink-1">
                  {p.payoutAddress}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => onSettle(p)}
                    >
                      <CircleCheck className="size-3.5" /> Settle (Enter UTR)
                    </button>
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onReject(p)}
                    >
                      Reject
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel
        title="Settlement History & Audit Trail"
        sub="Past completed bank and UPI payouts with transaction UTR verification numbers"
      >
        {!completed.length ? (
          <div className="py-8 text-center text-[13px] text-ink-3">No past settlements recorded yet.</div>
        ) : (
          <Table head={["Date Settled", "Partner", "Amount", "Channel", "UTR / Ref No.", "Status"]}>
            {completed.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 text-[12px] text-ink-3">
                  {p.processedAt
                    ? new Date(p.processedAt).toLocaleString()
                    : p.requestedAt?.slice(0, 10)}
                </td>
                <td className="px-4 py-2.5 font-mono text-[12px] font-bold">
                  {p.partnerCode || p.partnerId.slice(0, 8)}
                </td>
                <td className="px-4 py-2.5 font-bold text-[13px]">{formatInr(p.amountInr)}</td>
                <td className="px-4 py-2.5 uppercase text-[11px] font-medium">{p.payoutChannel}</td>
                <td className="px-4 py-2.5 font-mono text-[12px] text-ink-2">
                  {p.transactionRef || (p.rejectionReason ? `Reason: ${p.rejectionReason}` : "—")}
                </td>
                <td className="px-4 py-2.5">
                  <Pill tone={STATUS_TONE[p.status] || "muted"}>{p.status}</Pill>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Tab 3: Partners & Affiliates Directory
--------------------------------------------------------------------------- */

function PartnersTab({
  partners,
  onStatusChange,
}: {
  partners: AffiliateAdminOverview["partners"];
  onStatusChange: (id: string, status: AffiliatePartner["status"]) => void;
}) {
  return (
    <Panel
      title="Registered Affiliates & Partners"
      sub="Review affiliate partners, lifetime GMV earnings, pending balances, and settlement accounts"
    >
      {!partners.length ? (
        <div className="py-8 text-center text-[13px] text-ink-3">
          No affiliates registered yet. Users are automatically enrolled when they open the Growth / Referral portal.
        </div>
      ) : (
        <Table
          head={[
            "Partner",
            "Code",
            "Status",
            "Lifetime Earned",
            "Total Settled",
            "Available Balance",
            "Payout Account",
            "Actions",
          ]}
        >
          {partners.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-3">
                <p className="font-semibold text-ink-1 text-[13px]">
                  {p.profileName || p.payoutBeneficiary || "Affiliate User"}
                </p>
                <p className="text-[11px] text-ink-3">{p.profileEmail || p.userId.slice(0, 10)}</p>
              </td>
              <td className="px-4 py-3 font-mono font-bold text-brand text-[13px]">{p.code}</td>
              <td className="px-4 py-3">
                <Pill tone={STATUS_TONE[p.status] || "muted"}>{p.status}</Pill>
              </td>
              <td className="px-4 py-3 font-semibold text-[13px]">{formatInr(p.totalEarnedInr)}</td>
              <td className="px-4 py-3 font-medium text-success text-[13px]">
                {formatInr(p.totalPaidInr)}
              </td>
              <td className="px-4 py-3 font-bold text-ink-1 text-[13px]">
                {formatInr(p.pendingBalanceInr)}
              </td>
              <td className="px-4 py-3 text-[11px]">
                {p.payoutMethod === "upi" ? (
                  <span className="font-mono text-ink-2">UPI: {p.payoutUpi || "—"}</span>
                ) : (
                  <span className="font-mono text-ink-2">
                    Bank: {p.payoutBankName || "NEFT"} ({p.payoutBankAcc?.slice(-4) ? `…${p.payoutBankAcc.slice(-4)}` : "—"})
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-1">
                  {p.status !== "active" && (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => onStatusChange(p.id, "active")}
                    >
                      Approve
                    </button>
                  )}
                  {p.status === "active" && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onStatusChange(p.id, "suspended")}
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

/* ---------------------------------------------------------------------------
   Tab 4: Conversions & Attributions Ledger
--------------------------------------------------------------------------- */

function ConversionsTab({
  conversions,
  invites,
  onInviteStatus,
}: {
  conversions: AffiliateConversion[];
  invites: ReferralInvite[];
  onInviteStatus: (id: string, status: ReferralInvite["status"]) => void;
}) {
  return (
    <div className="space-y-6">
      <Panel
        title="Multi-Pillar Sale Conversions"
        sub="Tracked purchases of Courses, Events, Memberships, and Programmes driven by affiliate links and direct payment links"
      >
        {!conversions.length ? (
          <div className="py-8 text-center text-[13px] text-ink-3">
            No sale conversions tracked yet. As customers buy through affiliate tracking or direct payment links, conversions appear in real time.
          </div>
        ) : (
          <Table head={["Date", "Product / Campaign", "Pillar", "Sale Amount", "Affiliate Commission", "Order / Payment ID", "Status"]}>
            {conversions.map((c) => {
              const badge = PILLAR_BADGES[c.targetType] || PILLAR_BADGES.platform;
              return (
                <tr key={c.id}>
                  <td className="px-4 py-3 text-[12px] text-ink-3">
                    {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink-1 text-[13px]">{c.campaignTitle || "Product Sale"}</p>
                    {c.buyerName && (
                      <p className="text-[11px] text-ink-3">Buyer: {c.buyerName}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={badge.tone}>{badge.label}</Pill>
                  </td>
                  <td className="px-4 py-3 font-semibold text-[13px]">{formatInr(c.saleAmountInr)}</td>
                  <td className="px-4 py-3 font-bold text-success text-[13px]">
                    {formatInr(c.commissionAmountInr)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-ink-3">
                    {c.paymentId || c.orderId || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone={STATUS_TONE[c.status] || "muted"}>{c.status}</Pill>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>

      <Panel title="Platform Member Invites & Referrals" sub="User signup invites via code attribution">
        <InvitesTab invites={invites} onStatus={onInviteStatus} />
      </Panel>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Modals
--------------------------------------------------------------------------- */

function CampaignModal({
  value,
  onClose,
  onSave,
}: {
  value: Partial<AffiliateCampaign>;
  onClose: () => void;
  onSave: (c: Partial<AffiliateCampaign>) => void;
}) {
  const [form, setForm] = useState<Partial<AffiliateCampaign>>(value);

  return (
    <Modal
      open
      onClose={onClose}
      title={value.id ? "Edit Campaign & Commission Rule" : "Add New Affiliate Campaign"}
      size="lg"
    >
      <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pillar / Product Category *">
            <select
              className="input capitalize"
              value={form.targetType || "course"}
              onChange={(e) => setForm({ ...form, targetType: e.target.value as CampaignPillar })}
            >
              <option value="course">📚 Course (LMS)</option>
              <option value="event">🎟️ Event / Workshop</option>
              <option value="membership">💎 Membership Tier</option>
              <option value="programme">🚀 Programme / Cohort</option>
              <option value="platform">🌐 General Platform</option>
            </select>
          </Field>

          <Field label="Campaign Slug (URL identifier) *">
            <input
              className="input font-mono"
              placeholder="e.g. boss-cohort-12 or nextjs-mastery"
              value={form.slug || ""}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Campaign / Product Title *">
          <input
            className="input"
            placeholder="e.g. BOSS Business Acceleration Cohort"
            value={form.title || ""}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>

        <Field label="Short Description & Value Proposition">
          <textarea
            className="input min-h-16 resize-y"
            placeholder="Key outcomes for learners or attendees..."
            value={form.description || ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Product Price (₹) *">
            <input
              className="input font-bold"
              type="number"
              min={0}
              value={form.priceInr ?? 0}
              onChange={(e) => setForm({ ...form, priceInr: Number(e.target.value) || 0 })}
            />
          </Field>

          <Field label="Commission Model *">
            <select
              className="input"
              value={form.commissionType || "percentage"}
              onChange={(e) =>
                setForm({
                  ...form,
                  commissionType: e.target.value as "percentage" | "flat",
                })
              }
            >
              <option value="percentage">Percentage (%)</option>
              <option value="flat">Flat Fee (₹ INR)</option>
            </select>
          </Field>

          <Field
            label={
              form.commissionType === "percentage"
                ? "Commission Rate (%)"
                : "Commission Amount (₹)"
            }
          >
            <input
              className="input font-bold text-brand"
              type="number"
              min={0}
              value={form.commissionValue ?? 20}
              onChange={(e) => setForm({ ...form, commissionValue: Number(e.target.value) || 0 })}
            />
          </Field>
        </div>

        <Field label="Direct Payment Link URL (Razorpay / Stripe checkout)">
          <div className="relative">
            <input
              className="input font-mono text-xs pl-8"
              placeholder="https://rzp.io/l/course-abc?ref={ref}"
              value={form.paymentLinkUrl || ""}
              onChange={(e) => setForm({ ...form, paymentLinkUrl: e.target.value })}
            />
            <LinkIcon className="absolute left-2.5 top-2.5 size-3.5 text-ink-3" />
          </div>
          <p className="mt-1 text-[11px] text-ink-3">
            Tip: Include <code className="font-mono text-ink-1">?ref=&#123;ref&#125;</code> or <code className="font-mono text-ink-1">?notes[affiliate_code]=&#123;ref&#125;</code> for instant Razorpay webhook attribution.
          </p>
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Badge / Highlight Tag">
            <input
              className="input"
              placeholder="e.g. Most Popular, 30% Cut, Fast Track"
              value={form.badgeLabel || ""}
              onChange={(e) => setForm({ ...form, badgeLabel: e.target.value })}
            />
          </Field>
          <Field label="Cover Image URL">
            <input
              className="input font-mono text-xs"
              placeholder="https://..."
              value={form.coverUrl || ""}
              onChange={(e) => setForm({ ...form, coverUrl: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Marketing Swipe Headline (WhatsApp / Social)">
          <input
            className="input"
            placeholder="e.g. Transform your coaching business with this 6-week intensive!"
            value={form.swipeHeadline || ""}
            onChange={(e) => setForm({ ...form, swipeHeadline: e.target.value })}
          />
        </Field>

        <div className="flex items-center justify-between rounded-xl border border-line p-3">
          <div>
            <p className="text-[13px] font-semibold text-ink-1">Active for Affiliates</p>
            <p className="text-[11px] text-ink-3">
              When turned on, this campaign shows up in the user Growth portal for partner link generation.
            </p>
          </div>
          <Switch
            on={form.isActive !== false}
            onToggle={() => setForm({ ...form, isActive: form.isActive === false })}
            label="Active"
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-line">
          <button type="button" className={btn("soft", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={() => {
              if (!form.title?.trim()) {
                toast("Campaign title is required", "danger");
                return;
              }
              onSave(form);
            }}
          >
            <Save className="size-3.5" /> Save Campaign
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------------------
   Legacy Subcomponents (Program, Milestones, Invites, Leaderboard)
--------------------------------------------------------------------------- */

function ProgramTab({
  settings,
  setSettings,
  saving,
  onSave,
}: {
  settings: ReferralProgramSettings;
  setSettings: (s: ReferralProgramSettings) => void;
  saving: boolean;
  onSave: () => void;
}) {
  function set<K extends keyof ReferralProgramSettings>(k: K, v: ReferralProgramSettings[K]) {
    setSettings({ ...settings, [k]: v });
  }

  return (
    <div className="space-y-4">
      <Panel title="Platform Referral Offers" sub="Base signup and onboarding activation rewards">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cash on signup (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={settings.perSignupInr}
              onChange={(e) => set("perSignupInr", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Cash on activation (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={settings.perActivatedInr}
              onChange={(e) => set("perActivatedInr", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Invitee welcome gift">
            <input
              className="input"
              value={settings.inviteeBonusLabel}
              onChange={(e) => set("inviteeBonusLabel", e.target.value)}
              placeholder="7 days Premium free"
            />
          </Field>
          <Field label="Default gift label (referrer)">
            <input
              className="input"
              value={settings.defaultGiftLabel}
              onChange={(e) => set("defaultGiftLabel", e.target.value)}
              placeholder="Premium days + AI credits"
            />
          </Field>
        </div>
      </Panel>

      <button
        type="button"
        disabled={saving}
        onClick={onSave}
        className={cn(btn("primary", "md"), "min-h-10")}
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
        Save General Program
      </button>
    </div>
  );
}

function MilestonesTab({
  milestones,
  onAdd,
  onEdit,
  onDelete,
}: {
  milestones: ReferralMilestone[];
  onAdd: () => void;
  onEdit: (m: ReferralMilestone) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <Panel
      title="Performance Challenges & Milestone Bonuses"
      sub="Bonus cash and gifts when an affiliate reaches activation thresholds"
      action={
        <button type="button" onClick={onAdd} className={btn("primary", "sm")}>
          <Plus className="size-3.5" /> Add Challenge
        </button>
      }
    >
      {!milestones.length ? (
        <p className="py-6 text-center text-[13px] text-ink-3">No challenges configured yet.</p>
      ) : (
        <Table head={["Title", "Need", "Cash Bonus", "Gift", "Status", "Actions"]}>
          {milestones.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-2.5 font-semibold">{m.title}</td>
              <td className="px-4 py-2.5">{m.requiredActivated} activated</td>
              <td className="px-4 py-2.5">{formatInr(m.rewardInr)}</td>
              <td className="px-4 py-2.5">{m.giftLabel || m.rewardLabel || "—"}</td>
              <td className="px-4 py-2.5">
                {m.active ? <Pill tone="success">Active</Pill> : <Pill tone="muted">Off</Pill>}
              </td>
              <td className="px-4 py-2.5">
                <span className="flex gap-1">
                  <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(m)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className={cn(btn("soft", "sm"), "text-danger")}
                    onClick={() => onDelete(m.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function InvitesTab({
  invites,
  onStatus,
}: {
  invites: ReferralInvite[];
  onStatus: (id: string, status: ReferralInvite["status"]) => void;
}) {
  if (!invites.length) {
    return (
      <p className="py-8 text-center text-[13px] text-ink-3">
        No signup referral rows yet. They appear when invitees register using an affiliate code.
      </p>
    );
  }

  return (
    <Table head={["Invitee", "Code", "Status", "Reward", "Actions"]}>
      {invites.map((i) => (
        <tr key={i.id}>
          <td className="px-4 py-2.5">
            <p className="font-semibold">{i.inviteeName || i.inviteeEmail || "—"}</p>
            <p className="text-[10px] text-ink-3">{i.createdAt?.slice(0, 10)}</p>
          </td>
          <td className="px-4 py-2.5 font-mono text-[12px]">{i.code}</td>
          <td className="px-4 py-2.5">
            <Pill tone={STATUS_TONE[i.status] || "muted"}>{i.status.replace("_", " ")}</Pill>
          </td>
          <td className="px-4 py-2.5">{formatInr(i.rewardInr)}</td>
          <td className="px-4 py-2.5">
            <span className="flex flex-wrap gap-1">
              {i.status === "signed_up" && (
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => onStatus(i.id, "activated")}
                >
                  Mark activated
                </button>
              )}
              {(i.status === "activated" || i.status === "signed_up") && (
                <button
                  type="button"
                  className={btn("primary", "sm")}
                  onClick={() => onStatus(i.id, "rewarded")}
                >
                  Mark rewarded
                </button>
              )}
              {i.status !== "rejected" && (
                <button
                  type="button"
                  className={cn(btn("soft", "sm"), "text-danger")}
                  onClick={() => onStatus(i.id, "rejected")}
                >
                  Reject
                </button>
              )}
            </span>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function LeaderboardTab({ rows }: { rows: ReferralLeaderRow[] }) {
  return (
    <Panel title="Affiliate & Referral Leaderboard" sub="Top advocates by referrals and earnings">
      {!rows.length ? (
        <p className="py-8 text-center text-[13px] text-ink-3">No leaderboard records yet.</p>
      ) : (
        <Table head={["#", "Partner", "Invited", "Signed", "Activated", "Earned"]}>
          {rows.map((r) => (
            <tr key={r.userId}>
              <td className="px-4 py-2.5 font-black tabular-nums">{r.rank}</td>
              <td className="px-4 py-2.5 font-semibold">{r.name}</td>
              <td className="px-4 py-2.5">{r.invited}</td>
              <td className="px-4 py-2.5">{r.signedUp}</td>
              <td className="px-4 py-2.5">{r.activated}</td>
              <td className="px-4 py-2.5 font-semibold text-brand">{formatInr(r.earnedInr)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function MilestoneModal({
  value,
  onClose,
  onSave,
}: {
  value: ReferralMilestone;
  onClose: () => void;
  onSave: (m: ReferralMilestone) => void;
}) {
  const [form, setForm] = useState(value);
  return (
    <Modal open onClose={onClose} title={value.id ? "Edit challenge" : "New challenge"} size="md">
      <div className="space-y-3">
        <Field label="Title">
          <input
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </Field>
        <Field label="Activated referrals required">
          <input
            className="input"
            type="number"
            min={1}
            value={form.requiredActivated}
            onChange={(e) =>
              setForm({ ...form, requiredActivated: Math.max(1, Number(e.target.value) || 1) })
            }
          />
        </Field>
        <Field label="Reward label">
          <input
            className="input"
            value={form.rewardLabel}
            onChange={(e) => setForm({ ...form, rewardLabel: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cash (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={form.rewardInr}
              onChange={(e) => setForm({ ...form, rewardInr: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Gift label">
            <input
              className="input"
              value={form.giftLabel}
              onChange={(e) => setForm({ ...form, giftLabel: e.target.value })}
            />
          </Field>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
          <span className="text-[13px] font-semibold">Active</span>
          <Switch
            on={form.active}
            onToggle={() => setForm({ ...form, active: !form.active })}
            label="Active"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btn("soft", "sm")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={() => {
              if (!form.title.trim()) {
                toast("Title required", "danger");
                return;
              }
              onSave(form);
            }}
          >
            Save
          </button>
        </div>
      </div>
    </Modal>
  );
}
