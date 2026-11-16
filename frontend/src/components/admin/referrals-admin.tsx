"use client";

/**
 * Affiliate & sales.
 *
 * Levels and courses are sold OFFLINE: a member requests, staff confirm the
 * payment, and the level/course is granted with the affiliate's one-time
 * commission credited automatically. Tabs, in the order the work happens:
 * price what is sold (Pricing & commission), confirm sales (Sales), other
 * offers such as events and programmes (Offers), decide who may sell
 * (Applications), manage the people (Partners), keep the money honest
 * (Ledger), pay it out (Payouts) — and, kept deliberately separate, the old
 * referral scheme whose earnings may still be owed.
 *
 * TWO THINGS THIS SCREEN REFUSES TO DO
 *
 * 1. It never renders a failed read as an empty table. `loadAffiliateAdmin()`
 *    returns an `error`, and when it is set the console says so at the top and
 *    blanks its own KPIs rather than showing zeros that look like facts.
 *
 * 2. It never offers to edit the amount on a credit. That is the ledger's whole
 *    point. A wrong credit is reversed and a corrected one added, and both rows
 *    stay — so the Ledger tab has a "reverse" and an "add corrected entry", and
 *    no pencil anywhere.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  Ban,
  CheckCircle2,
  ExternalLink,
  Handshake,
  IndianRupee,
  Landmark,
  Link as LinkIcon,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  Tag,
  Undo2,
  UserCheck,
  Users,
  Wallet,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import {
  addManualConversion,
  decideEnrollment,
  loadAffiliateAdmin,
  saveOffer,
  setConversionStatus,
  setOfferActive,
  setPartnerStatus,
  settlePayout,
  suggestTdsRate,
  type AdminConversionRow,
  type AdminEnrollmentRow,
  type AdminPartnerRow,
  type AdminPayoutRow,
  type AffiliateAdminData,
} from "@/lib/affiliates-admin";
import {
  commissionLabel,
  formatInr,
  type AffiliateOffer,
  type EnrollmentStatus,
  type OfferKind,
  type PartnerStatus,
} from "@/lib/affiliates";
import { fetchAllCoursesAdmin } from "@/lib/lms";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  CONVERSION_TONE,
  CopyValue,
  ENROLLMENT_TONE,
  financialYearLabel,
  KindBadge,
  LoadError,
  Note,
  NoteModal,
  OFFER_KINDS,
  PARTNER_TONE,
  PAYOUT_TONE,
  paidThisFinancialYear,
  when,
  whenExact,
} from "./affiliate-bits";
import { blankOffer, OfferModal, type OfferDraft } from "./affiliate-offer-modal";
import { AffiliatePlanner } from "./affiliate-planner";
import { AffiliateSetupAi } from "./sales/affiliate-setup-ai";
import { LegacyReferralsPanel } from "./legacy-referrals";
import { PricingTab } from "./sales/pricing-tab";
import { SalesTab } from "./sales/sales-tab";
import { useStaffAccess } from "./staff-access";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

/* ========================================================== the screen ==== */

export function ReferralsAdmin() {
  const [data, setData] = useState<AffiliateAdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("sales");
  /* Seeing Money needs finance.view_revenue; every write here needs finance.write. */
  const canWrite = useStaffAccess().can("finance.write");
  const [courses, setCourses] = useState<{ id: string; title: string }[]>([]);
  const events = useStore((s) => s.events);

  /* Dialogs. Held here so a decision made in any tab reloads the whole read. */
  const [offerDraft, setOfferDraft] = useState<{ draft: OfferDraft; isNew: boolean } | null>(null);
  const [enrollDecision, setEnrollDecision] = useState<
    { row: AdminEnrollmentRow; status: EnrollmentStatus } | null
  >(null);
  const [partnerDecision, setPartnerDecision] = useState<
    { row: AdminPartnerRow; status: PartnerStatus } | null
  >(null);
  const [reverseRow, setReverseRow] = useState<AdminConversionRow | null>(null);
  const [manual, setManual] = useState<ManualDraft | null>(null);
  const [settleRow, setSettleRow] = useState<AdminPayoutRow | null>(null);
  const [rejectRow, setRejectRow] = useState<AdminPayoutRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const next = await loadAffiliateAdmin();
    setData(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void fetchAllCoursesAdmin().then((rows) =>
      setCourses(rows.map((c) => ({ id: c.id, title: c.title }))),
    );
  }, []);

  const failed = Boolean(data?.error);
  const offers = data?.offers ?? [];
  const partners = data?.partners ?? [];
  const enrollments = data?.enrollments ?? [];
  const conversions = data?.conversions ?? [];
  const payouts = data?.payouts ?? [];
  const totals = data?.totals;

  /* A failed read must not print a zero that reads like a fact. */
  const kpi = (n: number | undefined, fmt: (v: number) => string) =>
    failed || n === undefined ? "—" : fmt(n);

  const offerBySlug = useMemo(() => {
    const map = new Map<string, AffiliateOffer>();
    for (const o of offers) map.set(o.slug, o);
    return map;
  }, [offers]);

  const offerById = useMemo(() => {
    const map = new Map<string, AffiliateOffer>();
    for (const o of offers) map.set(o.id, o);
    return map;
  }, [offers]);

  async function onSaveOffer(draft: OfferDraft): Promise<boolean> {
    const res = await saveOffer(draft);
    if (!res.ok) {
      toast(res.error || "Could not save the offer", "danger");
      return false;
    }
    toast("Offer saved", "success");
    void load();
    return true;
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-5 animate-spin text-brand" /> Reading the affiliate programme…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHead
        title="Affiliate & sales"
        sub="Price levels and courses, confirm offline sales, and keep affiliate commission honest — from credit to payout."
        actions={
          <>
            {canWrite && (
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setOfferDraft({ draft: blankOffer(), isNew: true })}
              >
                <Plus className="size-3.5" /> New offer
              </button>
            )}
            <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
            </button>
          </>
        }
      />

      {data?.error && <LoadError message={data.error} onRetry={() => void load()} />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi
          label="Applications waiting"
          value={kpi(totals?.pendingEnrollments, String)}
          icon={Handshake}
          tone={totals?.pendingEnrollments ? "warning" : "muted"}
        />
        <Kpi
          label="Payout requests open"
          value={kpi(totals?.payoutsWaiting, String)}
          icon={Wallet}
          tone={totals?.payoutsWaiting ? "warning" : "muted"}
        />
        <Kpi
          label={
            totals?.pendingPartners
              ? `Active partners · ${totals.pendingPartners} to review`
              : "Active partners"
          }
          value={kpi(totals?.activePartners, String)}
          icon={Users}
          tone="brand"
        />
        <Kpi
          label="Gross sales credited"
          value={kpi(totals?.grossSalesInr, formatInr)}
          icon={IndianRupee}
          tone="info"
        />
        <Kpi
          label="Commission owed"
          value={kpi(totals?.commissionOwedInr, formatInr)}
          icon={Receipt}
          tone="warning"
        />
        <Kpi
          label="Commission paid"
          value={kpi(totals?.commissionPaidInr, formatInr)}
          icon={BadgeCheck}
          tone="success"
        />
      </div>

      <Tabs
        urlKey="tab"
        activeId={tab}
        onChange={setTab}
        items={[
          {
            id: "pricing",
            label: "Pricing & commission",
            content: <PricingTab offers={offers} canWrite={canWrite} onSaved={() => void load()} />,
          },
          {
            id: "sales",
            label: "Sales",
            content: <SalesTab canWrite={canWrite} onChanged={() => void load()} />,
          },
          {
            id: "offers",
            label: "Offers",
            badge: offers.filter((o) => o.active && o.kind !== "membership" && o.kind !== "course").length,
            content: (
              <OffersTab
                offers={offers}
                canWrite={canWrite}
                onPricing={() => setTab("pricing")}
                onNew={() => setOfferDraft({ draft: blankOffer(), isNew: true })}
                onEdit={(o) => setOfferDraft({ draft: { ...o }, isNew: false })}
                onToggle={async (o) => {
                  const res = await setOfferActive(o.id, !o.active);
                  if (!res.ok) toast(res.error || "Could not change that", "danger");
                  else {
                    toast(o.active ? "Offer retired" : "Offer is live", "success");
                    void load();
                  }
                }}
              />
            ),
          },
          {
            id: "applications",
            label: "Applications",
            badge: totals?.pendingEnrollments ?? 0,
            content: (
              <ApplicationsTab
                rows={enrollments}
                onDecide={(row, status) => setEnrollDecision({ row, status })}
              />
            ),
          },
          {
            id: "partners",
            label: "Partners",
            badge: totals?.pendingPartners ?? 0,
            content: (
              <PartnersTab
                rows={partners}
                onDecide={(row, status) => setPartnerDecision({ row, status })}
              />
            ),
          },
          {
            id: "ledger",
            label: "Ledger",
            badge: conversions.filter((c) => c.status === "pending").length,
            content: (
              <LedgerTab
                rows={conversions}
                onApprove={async (c) => {
                  const res = await setConversionStatus(c.id, "approved");
                  if (!res.ok) toast(res.error || "Could not approve", "danger");
                  else {
                    toast(`${formatInr(c.commissionInr)} approved for ${c.partnerCode}`, "success");
                    void load();
                  }
                }}
                onReverse={(c) => setReverseRow(c)}
                onCorrect={(c) =>
                  setManual({
                    partnerCode: c.partnerCode,
                    offerSlug: c.offerId ? (offerById.get(c.offerId)?.slug ?? "") : "",
                    saleInr: c.saleInr,
                    externalRef: "",
                    note: `Correction for the reversed credit of ${formatInr(c.commissionInr)} on ${when(c.createdAt)}`,
                  })
                }
                onManual={() =>
                  setManual({ partnerCode: "", offerSlug: "", saleInr: 0, externalRef: "", note: "" })
                }
              />
            ),
          },
          {
            id: "payouts",
            label: "Payouts",
            badge: totals?.payoutsWaiting ?? 0,
            content: (
              <PayoutsTab
                rows={payouts}
                onSettle={(p) => setSettleRow(p)}
                onReject={(p) => setRejectRow(p)}
                onProcessing={async (p) => {
                  const res = await settlePayout({ payoutId: p.id, status: "processing" });
                  if (!res.ok) toast(res.error || "Could not update", "danger");
                  else {
                    toast("Marked as processing", "info");
                    void load();
                  }
                }}
              />
            ),
          },
          {
            id: "planner",
            label: "Plan with AI",
            content: (
              /* Its own tab rather than a button on the Offers list: planning a
                 programme is a different job from maintaining the ones that
                 exist, and the panel is too tall to sit above the table. */
              <div className="space-y-5">
              {/* One-prompt setup sits on top: it is the faster path for the
                  common job (price every level and course at once) and lives
                  with the other AI tool rather than inside the Pricing table,
                  which is already a dense row-by-row editor. */}
              <AffiliateSetupAi offers={offers} canWrite={canWrite} onSaved={() => void load()} />
              <AffiliatePlanner
                onUseDraft={(draft) => {
                  /* Levels and courses are priced in Pricing & commission, not
                     as free-standing offers. */
                  if (draft.kind === "membership" || draft.kind === "course") {
                    const c =
                      draft.commissionKind === "flat"
                        ? `${formatInr(draft.commissionValue ?? 0)} flat`
                        : `${draft.commissionValue ?? 0}%`;
                    toast(`Suggested ${c} commission, ${draft.holdDays ?? 14}-day hold — apply it in Pricing & commission.`, "info");
                    setTab("pricing");
                    return;
                  }
                  setOfferDraft({ draft, isNew: true });
                  setTab("offers");
                }}
              />
              </div>
            ),
          },
          {
            id: "old-scheme",
            label: "Old referral scheme",
            content: (
              <div className="space-y-3">
                {/* Kept, not removed: earnings under the old scheme may still be
                    pending payout. Settle what is owed here; new growth runs on
                    the affiliate programme in the other tabs. */}
                <div className="card border-warning/30 bg-warning/5 p-3 text-[12px] text-ink-2">
                  <b className="font-bold">Legacy scheme.</b> Kept only so outstanding referral
                  earnings can be settled. Do not start new campaigns here — use Offers and
                  Partners instead.
                </div>
                <LegacyReferralsPanel />
              </div>
            ),
          },
        ]}
      />

      {/* ------------------------------------------------------- dialogs -- */}

      {offerDraft && (
        <OfferModal
          value={offerDraft.draft}
          isNew={offerDraft.isNew}
          courses={courses}
          events={events.map((e) => ({ id: e.id, title: e.title }))}
          onClose={() => setOfferDraft(null)}
          onSave={onSaveOffer}
        />
      )}

      <NoteModal
        open={Boolean(enrollDecision)}
        title={
          enrollDecision?.status === "approved"
            ? "Approve this application"
            : enrollDecision?.status === "paused"
              ? "Pause this partner on this offer"
              : "Reject this application"
        }
        sub={
          enrollDecision
            ? `${enrollDecision.row.partnerName} (${enrollDecision.row.partnerCode}) — ${enrollDecision.row.offerTitle}`
            : undefined
        }
        label="Note to the partner"
        placeholder={
          enrollDecision?.status === "approved"
            ? "Anything they should know before they start promoting it."
            : "Why, in words they can act on."
        }
        confirmLabel={
          enrollDecision?.status === "approved"
            ? "Approve"
            : enrollDecision?.status === "paused"
              ? "Pause"
              : "Reject"
        }
        danger={enrollDecision?.status === "rejected"}
        required={enrollDecision?.status === "rejected"}
        onClose={() => setEnrollDecision(null)}
        onConfirm={async (note) => {
          if (!enrollDecision) return;
          const res = await decideEnrollment(enrollDecision.row.id, enrollDecision.status, note);
          if (!res.ok) toast(res.error || "Could not save that decision", "danger");
          else {
            toast(
              enrollDecision.status === "approved"
                ? `${enrollDecision.row.partnerCode} can now promote ${enrollDecision.row.offerTitle}`
                : `Application ${enrollDecision.status}`,
              enrollDecision.status === "approved" ? "success" : "info",
            );
            setEnrollDecision(null);
            void load();
          }
        }}
      />

      <NoteModal
        open={Boolean(partnerDecision)}
        title={
          partnerDecision?.status === "active"
            ? "Approve this partner"
            : partnerDecision?.status === "suspended"
              ? "Suspend this partner"
              : "Reject this partner"
        }
        sub={partnerDecision ? `${partnerDecision.row.name} (${partnerDecision.row.code})` : undefined}
        label="Note to the partner"
        placeholder={
          partnerDecision?.status === "active"
            ? "Optional welcome or conditions."
            : "They will see this. Say what happened and what would change it."
        }
        confirmLabel={
          partnerDecision?.status === "active"
            ? "Approve"
            : partnerDecision?.status === "suspended"
              ? "Suspend"
              : "Reject"
        }
        danger={partnerDecision?.status !== "active"}
        required={partnerDecision?.status !== "active"}
        onClose={() => setPartnerDecision(null)}
        onConfirm={async (note) => {
          if (!partnerDecision) return;
          const res = await setPartnerStatus(partnerDecision.row.id, partnerDecision.status, note);
          if (!res.ok) toast(res.error || "Could not save that decision", "danger");
          else {
            toast(`${partnerDecision.row.code} is now ${partnerDecision.status}`, "success");
            setPartnerDecision(null);
            void load();
          }
        }}
      />

      <NoteModal
        open={Boolean(reverseRow)}
        title="Reverse this credit"
        sub={
          reverseRow
            ? `${formatInr(reverseRow.commissionInr)} to ${reverseRow.partnerCode} on a ${formatInr(reverseRow.saleInr)} sale`
            : undefined
        }
        label="Why it is being reversed"
        placeholder="e.g. Buyer refunded on 12 Sep — order RZP_XXXX."
        confirmLabel="Reverse credit"
        danger
        required
        onClose={() => setReverseRow(null)}
        onConfirm={async (note) => {
          if (!reverseRow) return;
          const res = await setConversionStatus(reverseRow.id, "reversed", note);
          if (!res.ok) toast(res.error || "Could not reverse that credit", "danger");
          else {
            toast("Credit reversed. Add a corrected entry if the sale still stands.", "info");
            setReverseRow(null);
            void load();
          }
        }}
      />

      {manual && (
        <ManualConversionModal
          draft={manual}
          offers={offers}
          partners={partners}
          offerBySlug={offerBySlug}
          onClose={() => setManual(null)}
          onSaved={() => {
            setManual(null);
            void load();
          }}
        />
      )}

      {settleRow && (
        <SettlePayoutModal
          row={settleRow}
          paidThisYear={paidThisFinancialYear(payouts, settleRow.partnerId)}
          onClose={() => setSettleRow(null)}
          onSettled={() => {
            setSettleRow(null);
            void load();
          }}
        />
      )}

      <NoteModal
        open={Boolean(rejectRow)}
        title="Reject this payout request"
        sub={
          rejectRow
            ? `${formatInr(rejectRow.amountInr)} to ${rejectRow.partnerName} (${rejectRow.partnerCode})`
            : undefined
        }
        label="Why"
        placeholder="e.g. UPI ID bounced — ask them to re-enter it and request again."
        confirmLabel="Reject request"
        danger
        required
        onClose={() => setRejectRow(null)}
        onConfirm={async (reason) => {
          if (!rejectRow) return;
          const res = await settlePayout({ payoutId: rejectRow.id, status: "rejected", reason });
          if (!res.ok) toast(res.error || "Could not reject that request", "danger");
          else {
            toast("Request rejected — the balance stays with the partner", "info");
            setRejectRow(null);
            void load();
          }
        }}
      />
    </div>
  );
}

/* ============================================================== offers ==== */

/** Priced and sold through Pricing & commission + Sales, not edited here. */
const PRICED_ELSEWHERE: OfferKind[] = ["membership", "course"];

function OffersTab({
  offers: allOffers,
  canWrite,
  onPricing,
  onNew,
  onEdit,
  onToggle,
}: {
  offers: AffiliateOffer[];
  canWrite: boolean;
  onPricing: () => void;
  onNew: () => void;
  onEdit: (o: AffiliateOffer) => void;
  onToggle: (o: AffiliateOffer) => void;
}) {
  const [kind, setKind] = useState<OfferKind | "all">("all");
  const offers = allOffers.filter((o) => !PRICED_ELSEWHERE.includes(o.kind));
  const pricedElsewhere = (
    <div className="card flex flex-wrap items-center justify-between gap-2 border-info/30 bg-info/5 p-3 text-[12px] text-ink-2">
      <span>
        Membership levels and courses are priced, and their commission set, under{" "}
        <b>Pricing &amp; commission</b>. This list is for events, programmes and platform offers.
      </span>
      <button type="button" className={btn("soft", "sm")} onClick={onPricing}>
        Open Pricing &amp; commission
      </button>
    </div>
  );
  const shown = offers.filter((o) => kind === "all" || o.kind === kind);

  if (!offers.length) {
    return (
      <div className="space-y-3">
        {pricedElsewhere}
        <EmptyState
          icon={Tag}
          title="No other offers yet"
          description="An offer here is an event, a cohort or programme, or a platform referral a partner can sell. It carries the commission, the approval rule and the payment link."
          action={
            canWrite ? (
              <button type="button" className={btn("primary", "sm")} onClick={onNew}>
                <Plus className="size-3.5" /> Create an offer
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {pricedElsewhere}
      <div className="flex flex-wrap items-center gap-1.5">
        {(["all", ...(Object.keys(OFFER_KINDS) as OfferKind[]).filter((k) => !PRICED_ELSEWHERE.includes(k))] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              "rounded-full px-3 py-1 text-[12px] font-semibold transition",
              kind === k ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {k === "all" ? `All (${offers.length})` : OFFER_KINDS[k].label}
          </button>
        ))}
      </div>

      <Table
        head={["Offer", "Price", "Commission", "Partner earns", "Access", "Payment link", "Live", ""]}
      >
        {shown.map((o) => {
          const meta = OFFER_KINDS[o.kind] ?? OFFER_KINDS.platform;
          const earns =
            o.commissionKind === "flat"
              ? Math.min(o.commissionValue, o.priceInr || o.commissionValue)
              : Math.round((o.priceInr * o.commissionValue) / 100);
          const overBand = o.commissionKind === "percent" && o.commissionValue > meta.ceiling;
          return (
            <tr key={o.id} className={cn(!o.active && "opacity-55")}>
              <td className="px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[13px] font-semibold">{o.title}</p>
                      {o.badgeLabel && <Pill tone="brand">{o.badgeLabel}</Pill>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <KindBadge kind={o.kind} />
                      <span className="font-mono text-[10px] text-ink-3">{o.slug}</span>
                    </div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 tabular-nums">{o.priceInr ? formatInr(o.priceInr) : "—"}</td>
              <td className="px-4 py-3">
                <p className={cn("text-[13px] font-bold", overBand ? "text-warning" : "text-brand")}>
                  {commissionLabel(o)}
                </p>
                <p className="text-[10px] text-ink-3">
                  {overBand ? `over the ${meta.ceiling}% band` : `band ${meta.recommended}%`}
                </p>
              </td>
              <td className="px-4 py-3 font-semibold tabular-nums text-success">
                {o.priceInr || o.commissionKind === "flat" ? formatInr(earns) : "—"}
              </td>
              <td className="px-4 py-3">
                {o.requiresApplication ? (
                  <Pill tone="warning">Apply first</Pill>
                ) : (
                  <Pill tone="muted">Open to all</Pill>
                )}
                {o.eligibilityNote && (
                  <p className="mt-1 line-clamp-2 max-w-[220px] text-[10px] text-ink-3">
                    {o.eligibilityNote}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                {o.paymentLinkUrl ? (
                  <span className="flex max-w-[180px] items-center gap-1.5">
                    <a
                      href={o.paymentLinkUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={o.paymentLinkUrl}
                      className="truncate text-[11px] text-brand hover:underline"
                    >
                      <LinkIcon className="mr-1 inline size-3" />
                      {o.paymentLinkUrl.replace(/^https?:\/\//, "")}
                    </a>
                    <ExternalLink className="size-3 shrink-0 text-ink-3" />
                  </span>
                ) : (
                  <span className="text-[11px] text-ink-3">Sold on platform</span>
                )}
              </td>
              <td className="px-4 py-3">
                <Switch
                  on={o.active}
                  disabled={!canWrite}
                  onToggle={() => onToggle(o)}
                  label={`${o.title} is live`}
                />
              </td>
              <td className="px-4 py-3 text-right">
                {canWrite && (
                  <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(o)}>
                    Edit
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
    </div>
  );
}

/* ======================================================== applications ==== */

function ApplicationsTab({
  rows,
  onDecide,
}: {
  rows: AdminEnrollmentRow[];
  onDecide: (row: AdminEnrollmentRow, status: EnrollmentStatus) => void;
}) {
  const [filter, setFilter] = useState<EnrollmentStatus | "all">("pending");
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);
  const shown = rows.filter((r) => filter === "all" || r.status === filter);

  return (
    <div className="space-y-3">
      <Panel
        title="Who may sell what"
        sub="A partner applies to one offer at a time. Nothing they share earns anything until the application here is approved."
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {(["pending", "approved", "paused", "rejected", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full px-3 py-1 text-[12px] font-semibold capitalize transition",
                filter === f ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f} {counts[f] ? `(${counts[f]})` : ""}
            </button>
          ))}
        </div>
      </Panel>

      {!shown.length ? (
        <EmptyState
          icon={Handshake}
          compact
          title={filter === "pending" ? "Nothing waiting on you" : "Nothing here"}
          description={
            filter === "pending"
              ? "Every application has been decided. New ones appear the moment a partner applies to an offer."
              : "No applications with this status."
          }
        />
      ) : (
        <Table head={["Applied", "Partner", "Offer", "Their pitch", "Status", ""]}>
          {shown.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3 text-[12px] whitespace-nowrap text-ink-3">{when(r.createdAt)}</td>
              <td className="px-4 py-3">
                <p className="text-[13px] font-semibold">{r.partnerName}</p>
                <span className="font-mono text-[11px] text-brand">{r.partnerCode}</span>
              </td>
              <td className="px-4 py-3">
                <p className="text-[13px] font-medium">{r.offerTitle}</p>
                <span className="font-mono text-[10px] text-ink-3">{r.offerSlug}</span>
              </td>
              <td className="px-4 py-3">
                {r.pitch ? (
                  <p className="max-w-[320px] text-[12px] leading-relaxed text-ink-2">{r.pitch}</p>
                ) : (
                  <span className="text-[12px] text-ink-3">No pitch given</span>
                )}
              </td>
              <td className="px-4 py-3">
                <Pill tone={ENROLLMENT_TONE[r.status] ?? "muted"}>{r.status}</Pill>
              </td>
              <td className="px-4 py-3">
                <span className="flex flex-wrap justify-end gap-1">
                  {r.status !== "approved" && (
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => onDecide(r, "approved")}
                    >
                      <CheckCircle2 className="size-3.5" /> Approve
                    </button>
                  )}
                  {r.status === "approved" && (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => onDecide(r, "paused")}
                    >
                      Pause
                    </button>
                  )}
                  {r.status !== "rejected" && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onDecide(r, "rejected")}
                    >
                      Reject
                    </button>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

/* ============================================================ partners ==== */

function PartnersTab({
  rows,
  onDecide,
}: {
  rows: AdminPartnerRow[];
  onDecide: (row: AdminPartnerRow, status: PartnerStatus) => void;
}) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<PartnerStatus | "all">("all");
  /* One open at a time: the point is to read one application before deciding
     on it, not to compare five. */
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = rows.filter((p) => {
    if (filter !== "all" && p.status !== filter) return false;
    if (!q.trim()) return true;
    const hay = `${p.name} ${p.email} ${p.code} ${p.fullName ?? ""} ${p.phone ?? ""} ${p.city ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
          <input
            className="input input-search-sm pl-8"
            placeholder="Name, email or code"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {(["all", "pending", "active", "suspended", "rejected"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full px-3 py-1 text-[12px] font-semibold capitalize transition",
              filter === f ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {!shown.length ? (
        <EmptyState
          icon={Users}
          compact
          title="No partners here"
          description="A member becomes a partner by joining from the Growth screen. Staff approve once, and then per offer."
        />
      ) : (
        <Table
          head={["Partner", "Code", "Status", "Tax details", "Approved", "Held", "Paid", "Drawable", ""]}
        >
          {shown.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-3">
                <p className="text-[13px] font-semibold">{p.fullName || p.name}</p>
                <p className="text-[11px] text-ink-3">{p.email}</p>
                <p className="text-[10px] text-ink-3">
                  Applied {when(p.appliedAt)}
                  {p.city ? ` · ${p.city}` : ""}
                </p>
                <button
                  type="button"
                  onClick={() => setOpenId(openId === p.id ? null : p.id)}
                  className="mt-1 text-[11px] font-semibold text-brand hover:underline"
                >
                  {openId === p.id ? "Hide application" : "View application"}
                </button>
              </td>
              <td className="px-4 py-3">
                <CopyValue value={p.code} label="Partner code" />
              </td>
              <td className="px-4 py-3">
                <Pill tone={PARTNER_TONE[p.status] ?? "muted"}>{p.status}</Pill>
              </td>
              <td className="px-4 py-3">
                <span className="flex flex-col gap-1">
                  {p.pan ? (
                    <Pill tone="success">PAN on file</Pill>
                  ) : (
                    <Pill tone="danger">No PAN — 20% TDS</Pill>
                  )}
                  {p.gstin ? <Pill tone="info">GSTIN</Pill> : null}
                </span>
              </td>
              <td className="px-4 py-3 font-semibold tabular-nums">{formatInr(p.approvedInr)}</td>
              <td className="px-4 py-3 tabular-nums text-warning">{formatInr(p.pendingInr)}</td>
              <td className="px-4 py-3 tabular-nums text-ink-2">{formatInr(p.paidInr)}</td>
              <td className="px-4 py-3 font-bold tabular-nums text-success">
                {formatInr(p.availableInr)}
              </td>
              <td className="px-4 py-3">
                <span className="flex flex-wrap justify-end gap-1">
                  {p.status !== "active" && (
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => onDecide(p, "active")}
                    >
                      <UserCheck className="size-3.5" /> Approve
                    </button>
                  )}
                  {p.status === "active" && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onDecide(p, "suspended")}
                    >
                      <Ban className="size-3.5" /> Suspend
                    </button>
                  )}
                  {p.status === "pending" && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onDecide(p, "rejected")}
                    >
                      Reject
                    </button>
                  )}
                </span>
              </td>
            </tr>
          ))}
          {shown.map((p) =>
            openId === p.id ? (
              <tr key={`${p.id}-detail`} className="bg-card-2/40">
                <td colSpan={9} className="px-4 py-4">
                  <ApplicationDetail row={p} />
                </td>
              </tr>
            ) : null,
          )}
        </Table>
      )}
    </div>
  );
}

/* ============================================================== ledger ==== */

function LedgerTab({
  rows,
  onApprove,
  onReverse,
  onCorrect,
  onManual,
}: {
  rows: AdminConversionRow[];
  onApprove: (c: AdminConversionRow) => void;
  onReverse: (c: AdminConversionRow) => void;
  onCorrect: (c: AdminConversionRow) => void;
  onManual: () => void;
}) {
  const [filter, setFilter] = useState<AdminConversionRow["status"] | "all">("all");
  const shown = rows.filter((c) => filter === "all" || c.status === filter);

  return (
    <div className="space-y-3">
      <Panel
        title="Commission ledger"
        sub="Every credited sale, and nothing else."
        action={
          <button type="button" className={btn("primary", "sm")} onClick={onManual}>
            <Plus className="size-3.5" /> Record an external sale
          </button>
        }
      >
        <Note>
          Amounts here cannot be edited, deliberately — a ledger you can retype is not a ledger. To
          correct a credit, reverse it and record a corrected entry; both rows stay, and the balance
          is the sum of them.
        </Note>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(["all", "pending", "approved", "paid", "reversed"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full px-3 py-1 text-[12px] font-semibold capitalize transition",
                filter === f ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f} ({f === "all" ? rows.length : rows.filter((c) => c.status === f).length})
            </button>
          ))}
        </div>
      </Panel>

      {!shown.length ? (
        <EmptyState
          icon={Receipt}
          compact
          title="No credits yet"
          description="A credit appears when a payment carrying a partner's code succeeds — or when a sale made through an external payment link is recorded here by hand."
          action={
            <button type="button" className={btn("soft", "sm")} onClick={onManual}>
              <Plus className="size-3.5" /> Record an external sale
            </button>
          }
        />
      ) : (
        <Table
          head={["When", "Partner", "Offer", "How", "Sale", "Rate", "Commission", "Status", ""]}
        >
          {shown.map((c) => (
            <tr key={c.id}>
              <td className="px-4 py-3 text-[12px] whitespace-nowrap text-ink-3">
                {when(c.createdAt)}
              </td>
              <td className="px-4 py-3">
                <p className="text-[13px] font-semibold">{c.partnerName}</p>
                <span className="font-mono text-[11px] text-brand">{c.partnerCode}</span>
              </td>
              <td className="px-4 py-3 text-[13px]">{c.offerTitle ?? "—"}</td>
              <td className="px-4 py-3">
                <Pill tone={c.source === "manual" ? "warning" : "muted"}>
                  {c.source === "manual" ? "By hand" : c.source === "webhook" ? "Webhook" : "Payment"}
                </Pill>
              </td>
              <td className="px-4 py-3 tabular-nums">{formatInr(c.saleInr)}</td>
              <td className="px-4 py-3 text-[12px] text-ink-2">
                {c.rateKind === "percent" ? `${c.rateValue}%` : formatInr(c.rateValue)}
              </td>
              <td className="px-4 py-3 font-bold tabular-nums text-success">
                {formatInr(c.commissionInr)}
              </td>
              <td className="px-4 py-3">
                <Pill tone={CONVERSION_TONE[c.status] ?? "muted"}>{c.status}</Pill>
                {c.status === "pending" && c.matureAt && (
                  <p className="mt-1 text-[10px] text-ink-3">Drawable {when(c.matureAt)}</p>
                )}
                {c.note && (
                  <p className="mt-1 max-w-[200px] text-[10px] leading-relaxed text-ink-3">{c.note}</p>
                )}
              </td>
              <td className="px-4 py-3">
                <span className="flex flex-wrap justify-end gap-1">
                  {c.status === "pending" && (
                    <button type="button" className={btn("primary", "sm")} onClick={() => onApprove(c)}>
                      Approve
                    </button>
                  )}
                  {(c.status === "pending" || c.status === "approved") && (
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onReverse(c)}
                    >
                      <Undo2 className="size-3.5" /> Reverse
                    </button>
                  )}
                  {c.status === "reversed" && (
                    <button type="button" className={btn("soft", "sm")} onClick={() => onCorrect(c)}>
                      Add corrected entry
                    </button>
                  )}
                  {c.status === "paid" && (
                    <span className="text-[11px] text-ink-3">Settled in a payout</span>
                  )}
                </span>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

/* --------------------------------------------- record an external sale ---- */

type ManualDraft = {
  partnerCode: string;
  offerSlug: string;
  saleInr: number;
  externalRef: string;
  note: string;
};

function ManualConversionModal({
  draft,
  offers,
  partners,
  offerBySlug,
  onClose,
  onSaved,
}: {
  draft: ManualDraft;
  offers: AffiliateOffer[];
  partners: AdminPartnerRow[];
  offerBySlug: Map<string, AffiliateOffer>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(draft);
  const [busy, setBusy] = useState(false);

  const offer = offerBySlug.get(form.offerSlug) ?? null;
  const partner = partners.find((p) => p.code.toLowerCase() === form.partnerCode.trim().toLowerCase());
  const preview = offer
    ? offer.commissionKind === "percent"
      ? Math.round((form.saleInr * offer.commissionValue) / 100)
      : Math.min(offer.commissionValue, form.saleInr)
    : 0;

  const ready = Boolean(form.partnerCode.trim() && form.offerSlug && form.saleInr > 0);

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Record an external sale"
      sub="A sale the platform never saw — paid through an offer's own payment link."
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Partner code" hint={partner ? partner.name : "Not recognised yet"}>
            <input
              className="input font-mono uppercase"
              list="affiliate-partner-codes"
              placeholder="ANITA24"
              value={form.partnerCode}
              onChange={(e) => setForm({ ...form, partnerCode: e.target.value })}
            />
            <datalist id="affiliate-partner-codes">
              {partners.map((p) => (
                <option key={p.id} value={p.code}>
                  {p.name}
                </option>
              ))}
            </datalist>
          </Field>
          <Field label="Offer">
            <select
              className="input"
              value={form.offerSlug}
              onChange={(e) => setForm({ ...form, offerSlug: e.target.value })}
            >
              <option value="">Choose an offer</option>
              {offers.map((o) => (
                <option key={o.id} value={o.slug}>
                  {o.title}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Sale amount (₹)" hint="What the buyer actually paid">
            <input
              className="input font-bold"
              type="number"
              min={0}
              value={form.saleInr || ""}
              onChange={(e) => setForm({ ...form, saleInr: Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="Gateway reference" hint="Makes it un-double-payable">
            <input
              className="input font-mono text-xs"
              placeholder="pay_Qk2c8… / UTR"
              value={form.externalRef}
              onChange={(e) => setForm({ ...form, externalRef: e.target.value })}
            />
          </Field>
        </div>

        <Field label="Note">
          <textarea
            className="input min-h-16 resize-y"
            placeholder="Anything the next person needs to reconstruct this."
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </Field>

        <div className="rounded-xl border border-line bg-card-2 p-3">
          {offer ? (
            <>
              <p className="text-[12px] font-semibold">
                {commissionLabel(offer)} → about{" "}
                <span className="text-success">{formatInr(preview)}</span> to {form.partnerCode || "the partner"}
              </p>
              <Note>
                This is a preview. The commission is computed in the database from the offer&rsquo;s own
                rate when the entry is saved, so a rate changed since is the one that applies — not
                this figure.
              </Note>
            </>
          ) : (
            <Note>Choose an offer to see what this sale will pay.</Note>
          )}
          {!form.externalRef.trim() && (
            <Note tone="warning">
              Without a gateway reference the same sale can be entered twice. Add one if you have it.
            </Note>
          )}
          {form.partnerCode.trim() && !partner && (
            <Note tone="warning">No partner on this platform uses that code. Check it before saving.</Note>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !ready}
            onClick={async () => {
              setBusy(true);
              const res = await addManualConversion({
                partnerCode: form.partnerCode,
                offerSlug: form.offerSlug,
                saleInr: form.saleInr,
                externalRef: form.externalRef,
                note: form.note,
              });
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not record that sale", "danger");
                return;
              }
              toast("Credit recorded and approved", "success");
              onSaved();
            }}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Receipt className="size-3.5" />}
            Record credit
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ============================================================= payouts ==== */

function PayoutsTab({
  rows,
  onSettle,
  onReject,
  onProcessing,
}: {
  rows: AdminPayoutRow[];
  onSettle: (p: AdminPayoutRow) => void;
  onReject: (p: AdminPayoutRow) => void;
  onProcessing: (p: AdminPayoutRow) => void;
}) {
  const open = rows.filter((p) => p.status === "requested" || p.status === "processing");
  const done = rows.filter((p) => p.status === "paid" || p.status === "rejected");

  return (
    <div className="space-y-4">
      <Panel
        title={`Requests waiting (${open.length})`}
        sub="Money a partner has asked for. Nothing leaves until someone here confirms the TDS."
      >
        {!open.length ? (
          <p className="py-6 text-center text-[13px] text-ink-3">
            No open requests. Partners can draw once a credit clears its hold.
          </p>
        ) : (
          <Table head={["Requested", "Partner", "Amount", "To", "PAN", "Status", ""]}>
            {open.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 text-[12px] whitespace-nowrap text-ink-3">
                  {when(p.requestedAt)}
                </td>
                <td className="px-4 py-3">
                  <p className="text-[13px] font-semibold">{p.partnerName}</p>
                  <span className="font-mono text-[11px] text-brand">{p.partnerCode}</span>
                </td>
                <td className="px-4 py-3 text-[14px] font-black tabular-nums">
                  {formatInr(p.amountInr)}
                </td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-1.5">
                    <Landmark className="size-3.5 text-ink-3" />
                    <span className="font-mono text-[12px]">{p.address}</span>
                  </span>
                  <span className="text-[10px] text-ink-3 uppercase">{p.channel}</span>
                </td>
                <td className="px-4 py-3">
                  {p.pan ? (
                    <span className="font-mono text-[12px]">{p.pan}</span>
                  ) : (
                    <Pill tone="danger">
                      <ShieldAlert className="size-3" /> None
                    </Pill>
                  )}
                </td>
                <td className="px-4 py-3">
                  <Pill tone={PAYOUT_TONE[p.status] ?? "muted"}>{p.status}</Pill>
                </td>
                <td className="px-4 py-3">
                  <span className="flex flex-wrap justify-end gap-1">
                    <button type="button" className={btn("primary", "sm")} onClick={() => onSettle(p)}>
                      <Wallet className="size-3.5" /> Settle
                    </button>
                    {p.status === "requested" && (
                      <button
                        type="button"
                        className={btn("soft", "sm")}
                        onClick={() => onProcessing(p)}
                      >
                        Processing
                      </button>
                    )}
                    <button
                      type="button"
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => onReject(p)}
                    >
                      Reject
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel title="Settled" sub="What has actually left, with the reference and the tax deducted">
        {!done.length ? (
          <p className="py-6 text-center text-[13px] text-ink-3">Nothing settled yet.</p>
        ) : (
          <Table head={["Processed", "Partner", "Gross", "TDS", "Net paid", "Reference", "Status"]}>
            {done.map((p) => {
              const effective = p.amountInr > 0 ? (p.tdsInr / p.amountInr) * 100 : 0;
              return (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 text-[12px] whitespace-nowrap text-ink-3">
                    {when(p.processedAt ?? p.requestedAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <p className="text-[13px] font-semibold">{p.partnerName}</p>
                    <span className="font-mono text-[11px] text-ink-3">{p.partnerCode}</span>
                  </td>
                  <td className="px-4 py-2.5 tabular-nums">{formatInr(p.amountInr)}</td>
                  <td className="px-4 py-2.5 tabular-nums">
                    {p.status === "paid" ? (
                      <>
                        {formatInr(p.tdsInr)}
                        <span className="ml-1 text-[10px] text-ink-3">
                          {effective > 0 ? `${effective.toFixed(effective % 1 ? 1 : 0)}%` : "nil"}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-bold tabular-nums">
                    {p.status === "paid" ? formatInr(p.netPaidInr ?? p.amountInr - p.tdsInr) : "—"}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-ink-2">
                    {p.reference || p.rejectReason || "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <Pill tone={PAYOUT_TONE[p.status] ?? "muted"}>{p.status}</Pill>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------ settle ------ */

/**
 * Paying a partner, with the tax made impossible to skip past.
 *
 * The rate is suggested and never applied on its own. 20% for a missing PAN is
 * the deduction that costs a partner most and is the easiest to forget, so it is
 * stated in full — with the reason — before the confirm button, and leaving TDS
 * at zero when a rate is suggested gets its own warning rather than passing
 * silently.
 */
function SettlePayoutModal({
  row,
  paidThisYear,
  onClose,
  onSettled,
}: {
  row: AdminPayoutRow;
  paidThisYear: number;
  onClose: () => void;
  onSettled: () => void;
}) {
  const [tds, setTds] = useState(0);
  const [reference, setReference] = useState(row.reference ?? "");
  const [busy, setBusy] = useState(false);

  const suggestion = suggestTdsRate({ pan: row.pan }, paidThisYear, row.amountInr);
  const suggestedInr = Math.round((row.amountInr * suggestion.ratePct) / 100);
  const effective = row.amountInr > 0 ? (tds / row.amountInr) * 100 : 0;
  const net = Math.max(row.amountInr - tds, 0);
  const understated = suggestion.ratePct > 0 && tds < suggestedInr;

  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Settle this payout"
      sub={`${row.partnerName} · ${row.partnerCode}`}
    >
      <div className="space-y-4">
        {/* What is being paid, and to where. */}
        <div className="card space-y-1.5 bg-card-2 p-3.5 text-[13px]">
          <div className="flex items-center justify-between">
            <span className="text-ink-2">Requested</span>
            <span className="text-lg font-black tabular-nums">{formatInr(row.amountInr)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-2">To</span>
            <span className="font-mono text-[12px]">
              {row.address} <span className="text-ink-3 uppercase">({row.channel})</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-2">PAN</span>
            {row.pan ? (
              <span className="font-mono text-[12px]">{row.pan}</span>
            ) : (
              <Pill tone="danger">Not given</Pill>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-2">GSTIN</span>
            {row.gstin ? (
              <span className="font-mono text-[12px]">{row.gstin}</span>
            ) : (
              <span className="text-[12px] text-ink-3">None — pay commission only</span>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ink-2">Paid so far this year</span>
            <span className="tabular-nums">
              {formatInr(paidThisYear)}{" "}
              <span className="text-[11px] text-ink-3">{financialYearLabel()}</span>
            </span>
          </div>
        </div>

        {/* The suggestion. Advisory, and it says so. */}
        <div
          className={cn(
            "rounded-xl border p-3",
            suggestion.ratePct >= 20
              ? "border-danger/40 bg-danger/5"
              : suggestion.ratePct > 0
                ? "border-warning/40 bg-warning/5"
                : "border-line bg-card-2",
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {suggestion.ratePct >= 20 && <ShieldAlert className="size-4 text-danger" />}
              <p className="text-[13px] font-bold">
                Suggested TDS {suggestion.ratePct}%
                {suggestion.ratePct > 0 ? ` — ${formatInr(suggestedInr)}` : ""}
              </p>
            </div>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={() => setTds(suggestedInr)}
              disabled={tds === suggestedInr}
            >
              Use this
            </button>
          </div>
          <Note tone={suggestion.ratePct >= 20 ? "danger" : undefined}>{suggestion.reason}</Note>
          <Note>
            A suggestion, not a rule. It is read from this ledger only — a payment made outside the
            platform is invisible to it. Section 194H is deducted on the commission excluding GST, so
            a partner who invoices GST separately is deducted on the commission alone. Confirm the
            figure below yourself.
          </Note>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="TDS deducted (₹)" hint={`${effective.toFixed(effective % 1 ? 1 : 0)}%`}>
            <input
              className="input font-bold"
              type="number"
              min={0}
              max={row.amountInr}
              value={tds || ""}
              placeholder="0"
              onChange={(e) => setTds(Math.max(0, Math.min(row.amountInr, Number(e.target.value) || 0)))}
            />
          </Field>
          <Field label="Transaction reference" hint="Required">
            <input
              className="input font-mono text-xs"
              placeholder="UTR / UPI reference"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        </div>

        {understated && (
          <div className="rounded-xl border border-warning/40 bg-warning/5 p-3">
            <Note tone="warning">
              You are about to pay {formatInr(tds)} of TDS where {formatInr(suggestedInr)} is suggested.
              If that is right, carry on — the figure recorded here is what the partner will reconcile
              against their Form 26AS, so it needs to match what is actually deposited.
            </Note>
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl border border-line p-3">
          <div>
            <p className="text-[12px] text-ink-2">Net payable to the partner</p>
            <p className="text-[10px] text-ink-3">
              {formatInr(row.amountInr)} gross less {formatInr(tds)} TDS
            </p>
          </div>
          <p className="text-xl font-black tabular-nums text-success">{formatInr(net)}</p>
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !reference.trim()}
            onClick={async () => {
              setBusy(true);
              const res = await settlePayout({
                payoutId: row.id,
                status: "paid",
                reference,
                tdsInr: tds,
              });
              setBusy(false);
              if (!res.ok) {
                toast(res.error || "Could not settle that payout", "danger");
                return;
              }
              toast(`${formatInr(net)} marked paid to ${row.partnerCode}`, "success");
              onSettled();
            }}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <BadgeCheck className="size-3.5" />}
            Mark paid
          </button>
        </div>

        <p className="text-[10px] leading-relaxed text-ink-3">
          Marking this paid also marks the approved credits it covers as paid, oldest first, so the
          same earnings cannot be drawn twice. Requested at {whenExact(row.requestedAt)}.
        </p>
      </div>
    </Modal>
  );
}

/**
 * What the applicant actually submitted.
 *
 * Laid out in the order the decision is made: who they are, how to reach them,
 * where they will promote, and only then where the money would go. The payout
 * destination is shown last and deliberately in full — a wrong IFSC is
 * discovered at settlement otherwise, which is a failed transfer and a support
 * conversation rather than a rejected application.
 */
function ApplicationDetail({ row }: { row: AdminPartnerRow }) {
  const channels = row.promoChannels.length ? row.promoChannels : null;

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="space-y-1.5">
        <p className="text-[10.5px] font-bold tracking-wide text-ink-3 uppercase">Who they are</p>
        <Field2 label="Full name" value={row.fullName} />
        <Field2 label="Mobile" value={row.phone} />
        <Field2 label="City" value={[row.city, row.state].filter(Boolean).join(", ") || null} />
        <Field2
          label="Terms accepted"
          value={row.agreedTermsAt ? when(row.agreedTermsAt) : "Not recorded"}
        />
      </div>

      <div className="space-y-1.5">
        <p className="text-[10.5px] font-bold tracking-wide text-ink-3 uppercase">How they will promote</p>
        {channels ? (
          <span className="flex flex-wrap gap-1">
            {channels.map((c) => (
              <Pill key={c} tone="info">
                {c}
              </Pill>
            ))}
          </span>
        ) : (
          <p className="text-[12px] text-ink-3">Not stated</p>
        )}
        {row.audienceNote ? (
          <p className="mt-1.5 rounded-lg bg-card p-2 text-[12px] leading-relaxed text-ink-2">
            {row.audienceNote}
          </p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <p className="text-[10.5px] font-bold tracking-wide text-ink-3 uppercase">Where money would go</p>
        {row.payoutUpi ? (
          <Field2 label="UPI" value={row.payoutUpi} />
        ) : (
          <>
            <Field2 label="Account" value={row.payoutBankAcc} />
            <Field2 label="IFSC" value={row.payoutBankIfsc} />
            <Field2 label="Bank" value={row.payoutBankName} />
            <Field2 label="Beneficiary" value={row.payoutBeneficiary} />
          </>
        )}
        <Field2 label="PAN" value={row.pan} />
        <Field2 label="GSTIN" value={row.gstin ?? "Not registered"} />
        {!row.pan ? (
          <p className="text-[11px] font-semibold text-danger">
            No PAN — tax would be withheld at 20% instead of 2%.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Field2({ label, value }: { label: string; value: string | null }) {
  return (
    <p className="text-[12px]">
      <span className="text-ink-3">{label}: </span>
      <span className={value ? "font-semibold text-ink" : "text-ink-3"}>{value || "—"}</span>
    </p>
  );
}

