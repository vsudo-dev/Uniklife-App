"use client";

/**
 * The affiliate partner portal — the member-facing half of the programme.
 *
 * WHAT THIS SCREEN IS FOR
 *
 * A partner arrives with three questions, and the screen is arranged around
 * them: what can I promote, what have I earned, and when do I get paid.
 *
 * The old version answered none of them honestly. It read a schema where a
 * balance was a column, showed one "available" number that was really the
 * pending one, and closed with a Milestones tab promising ₹1,000 at five
 * activations — a reward with no row, no rule and no code anywhere behind it.
 * A partner portal that shows money the platform has not agreed to pay is
 * worse than no portal, so that tab is gone rather than ported.
 *
 * THE STATES IT HAS TO RENDER, in order of how often they are hit:
 *
 *   not joined   the catalogue as a pitch — what each offer would pay, with a
 *                calculator on every card — and one call to action that opens
 *                the application. Offers load for signed-out visitors too, so
 *                the case for joining is made with real numbers, not a promise.
 *   pending      said plainly, with the team's note if there is one. No
 *                earnings furniture: zeros next to "your earnings" read as a
 *                broken page, not an empty one.
 *   suspended /  the same treatment, with whatever reason staff recorded.
 *   rejected
 *   active       the working portal: per-offer apply/activate, links, ledger,
 *                payouts.
 *
 * Every rupee on this screen comes from the data layer. The only commission
 * arithmetic is `estimatedEarning`/`commissionLabel`, which the data layer
 * owns, because a second implementation of the rate maths is a second answer
 * to "what am I owed" and the partner will find the disagreement first.
 *
 * JOINING IS AN APPLICATION NOW
 *
 * `affiliate_join()` is gone (migration 0169). A person who wants in fills in
 * who they are, their PAN, where money should be sent and how they will
 * promote — collected once, at the point of highest intent, rather than chased
 * later out of a partner who has already gone quiet. That form lives in
 * `affiliate-application.tsx`; this screen only opens it.
 *
 * THE NUMBERS MOVE ON THEIR OWN
 *
 * `useAffiliateHome` holds one realtime subscription for the whole page, so a
 * credited sale, a cleared credit or a settled payout appears here — and in the
 * rail beside it — without a refresh. The numbers a partner distrusts most are
 * exactly the ones that only ever change when they reload.
 *
 * AND CLICKS ARE SHOWN BESIDE THEM
 *
 * Earnings alone cannot separate "nobody opens my link" from "people open it
 * and do not buy", and those two have opposite answers. Click counts come from
 * a separate read that is allowed to fail: if it does, the money is still here
 * and the counts are simply absent.
 */

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { commissionFor, fetchEnrolOffers, type EnrolOffer } from "@/lib/enrol";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Globe2,
  GraduationCap,
  Handshake,
  IndianRupee,
  Link2,
  Loader2,
  Mail,
  MousePointerClick,
  RefreshCw,
  Rocket,
  Share2,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import { Pill, type Tone } from "@/components/admin/widgets";
import { FastLink } from "@/components/layout/nav-progress";
import {
  AffiliateApplicationWizard,
  hasApplicationDraft,
} from "@/components/growth/affiliate-application";
import { OfferCalculator } from "@/components/growth/offer-calculator";
import {
  applyToOffer,
  commissionLabel,
  estimatedEarning,
  formatInr,
  offerLink,
  offerPaymentLink,
  requestPayout,
  savePayoutDetails,
  shareCopy,
  type AffiliateConversion,
  type AffiliatePartner,
  type AffiliatePayout,
  type OfferKind,
  type OfferWithStanding,
  type PartnerStatus,
} from "@/lib/affiliates";
import { AFFILIATE_MIN_PAYOUT_INR, useAffiliateHome } from "@/lib/use-affiliate-home";
import { copyTextToClipboard } from "@/lib/posts";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const KIND_META: Record<OfferKind, { label: string; icon: LucideIcon }> = {
  course: { label: "Course", icon: GraduationCap },
  event: { label: "Event", icon: Ticket },
  membership: { label: "Membership", icon: Crown },
  programme: { label: "Programme", icon: Rocket },
  platform: { label: "Platform", icon: Globe2 },
};

const PARTNER_STATE: Record<PartnerStatus, { tone: Tone; label: string; body: string }> = {
  pending: {
    tone: "warning",
    label: "Under review",
    body: "Your application is with the team. We check that a partner can describe what they are selling before their links can earn — you will see the portal open up here once it is approved.",
  },
  active: { tone: "success", label: "Active partner", body: "" },
  suspended: {
    tone: "danger",
    label: "Suspended",
    body: "Your partner account is suspended, so links do not earn while this stands. Existing approved credits are unaffected.",
  },
  rejected: {
    tone: "danger",
    label: "Not approved",
    body: "Your application was not approved. You can reply to the note below and ask the team to look again.",
  },
};

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

async function copyWithToast(text: string, label: string): Promise<void> {
  const ok = await copyTextToClipboard(text);
  toast(ok ? `${label} copied` : "Could not copy — long-press to copy instead", ok ? "success" : "danger");
}

/**
 * The catalogue is empty — and that is a real, ordinary state.
 *
 * The platform is free, so both membership offers were retired (0169) and what
 * remains earnable is what staff open with a payment link: a course, an event,
 * a cohort. There will be days with one offer on this page and days with none.
 * An empty grid with no explanation reads as a broken screen and a partner
 * stops coming back, so this says who adds offers and what happens next.
 */
function NoOffers({ joined }: { joined: boolean }) {
  return (
    <EmptyState
      icon={Ticket}
      title="No offers are open right now"
      description={
        joined
          ? "This is not an error and nothing is wrong with your account. The team opens an offer whenever a course, event or cohort goes on sale, and it appears here on its own — your code and your earnings carry across untouched."
          : "The team opens an offer whenever a course, event or cohort goes on sale. Applying now means you are already approved when the next one lands, rather than joining the queue behind it."
      }
    />
  );
}

/* ────────────────────────────────────────────────────────── offer card ── */

function OfferTerms({ offer, clicks }: { offer: OfferWithStanding; clicks: number | null }) {
  const earn = estimatedEarning(offer);
  const levelCode = offer.kind === "membership" && offer.level ? offer.level.toUpperCase() : null;

  return (
    <>
      {/* One-time commission on a single purchase — a membership offer sells a
          member level, a course offer sells that course. */}
      {earn > 0 && (levelCode || offer.kind === "course") && (
        <p className="mt-2 text-[12.5px] font-semibold leading-snug text-ink-2">
          {levelCode
            ? `Earn ${formatInr(earn)} when someone you refer enrols in ${levelCode}.`
            : `Earn ${formatInr(earn)} when someone you refer enrols in this course${offer.priceInr > 0 ? ` (${formatInr(offer.priceInr)})` : ""}.`}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-card-2 px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Commission</p>
          <p className="truncate text-[13px] font-bold text-ink">{commissionLabel(offer)}</p>
        </div>
        {earn > 0 && (
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">You earn</p>
            <p className="text-[13px] font-extrabold tabular-nums text-brand">{formatInr(earn)}</p>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Pill tone="muted">
          <Clock className="size-3" /> {offer.cookieDays}-day click window
        </Pill>
        {offer.holdDays > 0 && <Pill tone="muted">Clears after {offer.holdDays} days</Pill>}
        {offer.badgeLabel && <Pill tone="info">{offer.badgeLabel}</Pill>}
        {/* Zero is worth showing — "nobody has opened this link" is the single
            most useful thing a partner with no sales can be told. */}
        {clicks !== null && (
          <Pill tone={clicks > 0 ? "info" : "muted"}>
            <MousePointerClick className="size-3" />
            {clicks === 1 ? "1 link open" : `${clicks.toLocaleString("en-IN")} link opens`}
          </Pill>
        )}
      </div>

      <OfferCalculator offer={offer} className="mt-2.5" />

      {offer.eligibilityNote && (
        <p className="mt-2 text-[11.5px] leading-relaxed text-ink-3">{offer.eligibilityNote}</p>
      )}
    </>
  );
}

/**
 * Column count for the offer grid, from how many offers there actually are.
 *
 * It was a fixed `sm:grid-cols-2 xl:grid-cols-3`, which is right for six
 * offers and wrong for one: a single offer rendered as a tall narrow column
 * against roughly 70% empty page, with its own buttons breaking mid-label
 * because the track was ~330px wide. A grid should not make the common
 * early-stage case look like a rendering fault.
 *
 * One offer gets the full width and switches the card to its horizontal
 * layout; two share the row; three or more keep the original three-up.
 */
function offerGridCols(n: number): string {
  if (n <= 1) return "grid-cols-1";
  if (n === 2) return "sm:grid-cols-2";
  return "sm:grid-cols-2 xl:grid-cols-3";
}

function OfferCard({
  offer,
  code,
  partnerStatus,
  busy,
  clicks = null,
  wide = false,
  onApply,
  onSwipe,
}: {
  offer: OfferWithStanding;
  code: string | null;
  partnerStatus: PartnerStatus | null;
  busy: boolean;
  /** Link opens on this offer. Null when the stats read has not landed, or failed. */
  clicks?: number | null;
  /** Lay the card out horizontally — set when it is the only offer on the row
      and would otherwise be a narrow column in a mostly empty grid. */
  wide?: boolean;
  onApply: (offer: OfferWithStanding) => void;
  onSwipe: (offer: OfferWithStanding) => void;
}) {
  const meta = KIND_META[offer.kind];
  const Icon = meta.icon;
  const enrol = offer.enrollment;
  const applyLabel = offer.requiresApplication ? "Apply to promote" : "Activate this offer";

  /* A link is only ever built from a real code on an approved enrolment — an
     unapproved offer has no link to show, not a dead one. */
  const link = offer.canPromote && code ? offerLink(offer, code) : null;
  const payLink = offer.canPromote && code ? offerPaymentLink(offer, code) : null;
  const share = offer.canPromote && code ? shareCopy(offer, code) : null;

  return (
    <Card
      className={cn(
        "p-4",
        "flex flex-col",
        /* Below lg a wide card is just the normal vertical card — the
           horizontal split only earns its keep when there is room for a
           360px action column beside the details. */
        wide &&
          "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] lg:items-start lg:gap-6 lg:p-5",
      )}
    >
      {/* Grouped so the whole details half can become one grid column on a
          wide card. `contents` keeps it invisible to layout otherwise. */}
      <div className={wide ? "min-w-0" : "contents"}>
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Icon className="size-4.5" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">{meta.label}</p>
            <h3 className="text-[14px] font-bold leading-snug tracking-tight text-ink">
              {offer.kind === "membership" && offer.level ? `${offer.level.toUpperCase()} membership` : offer.title}
            </h3>
          </div>
          {offer.priceInr > 0 && (
            <span className="shrink-0 text-[13px] font-bold tabular-nums text-ink-2">
              {formatInr(offer.priceInr)}
            </span>
          )}
        </div>

        {offer.summary && (
          <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed text-ink-3">{offer.summary}</p>
        )}

        <OfferTerms offer={offer} clicks={clicks} />
      </div>

      {/* What this partner can do about it, right now. On a wide card this is
          the right-hand column, so the divider becomes a left border instead
          of a top one. */}
      <div
        className={cn(
          "border-line",
          wide ? "mt-3 border-t pt-3 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0" : "mt-3 border-t pt-3",
        )}
      >
        {!partnerStatus ? (
          <p className="text-[12px] text-ink-3">Join the programme to promote this offer.</p>
        ) : partnerStatus !== "active" ? (
          <p className="text-[12px] text-ink-3">
            Opens once your partner account is approved.
          </p>
        ) : offer.canPromote && link && payLink && share ? (
          <div className="space-y-2">
            <p className="truncate rounded-lg bg-card-2 px-2.5 py-1.5 font-mono text-[11px] text-ink-2" title={link}>
              {link.replace(/^https?:\/\//, "")}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => void copyWithToast(link, "Share link")}
                className={cn(btn("soft", "sm"), "flex-1", "whitespace-nowrap")}
              >
                <Link2 className="size-3.5" /> Copy link
              </button>
              <button
                type="button"
                onClick={() => void copyWithToast(payLink, "Payment link")}
                className={cn(btn("soft", "sm"), "flex-1", "whitespace-nowrap")}
              >
                <CreditCard className="size-3.5" /> Payment link
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <a
                href={share.whatsapp}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(btn("primary", "sm"), "flex-1", "whitespace-nowrap")}
              >
                <Share2 className="size-3.5" /> WhatsApp
              </a>
              <button
                type="button"
                onClick={() => onSwipe(offer)}
                className={cn(btn("outline", "sm"), "flex-1", "whitespace-nowrap")}
              >
                <Sparkles className="size-3.5" /> Swipe copy
              </button>
            </div>
          </div>
        ) : enrol?.status === "pending" ? (
          <div className="space-y-1.5">
            <Pill tone="warning">
              <Clock className="size-3" /> Application in review
            </Pill>
            <p className="text-[12px] text-ink-3">
              Sent {fmtDate(enrol.createdAt)}. Your link starts earning on this offer the moment it
              is approved.
            </p>
          </div>
        ) : enrol?.status === "rejected" ? (
          <div className="space-y-2">
            <Pill tone="danger">Not approved</Pill>
            {enrol.decisionNote && (
              <p className="text-[12px] leading-relaxed text-ink-3">{enrol.decisionNote}</p>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onApply(offer)}
              className={cn(btn("soft", "sm"), "w-full")}
            >
              Apply again
            </button>
          </div>
        ) : enrol?.status === "paused" ? (
          <div className="space-y-1.5">
            <Pill tone="muted">Paused</Pill>
            <p className="text-[12px] text-ink-3">
              {enrol.decisionNote || "The team paused this offer for now. Nothing you have already earned is affected."}
            </p>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onApply(offer)}
            className={cn(btn("primary", "sm"), "w-full")}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Handshake className="size-3.5" />}
            {applyLabel}
          </button>
        )}
      </div>
    </Card>
  );
}

/* ─────────────────────────────────────────────────────────── the ledger ── */

function conversionState(c: AffiliateConversion): { tone: Tone; label: string; note: string } {
  switch (c.status) {
    case "approved":
      return { tone: "success", label: "Approved", note: "Cleared — counts towards what you can draw." };
    case "paid":
      return { tone: "info", label: "Paid", note: "Settled in a payout." };
    case "reversed":
      return { tone: "danger", label: "Reversed", note: c.note || "The sale was refunded or cancelled." };
    default:
      return {
        tone: "warning",
        label: "Pending",
        note: c.matureAt
          ? `Clears on ${fmtDate(c.matureAt)} — held until the refund window closes.`
          : "Held until the refund window closes.",
      };
  }
}

function LedgerTab({
  conversions,
  pendingInr,
  reversedInr,
  clicksTotal,
}: {
  conversions: AffiliateConversion[];
  pendingInr: number;
  reversedInr: number;
  /** Null when the click read has not landed or failed — then say nothing. */
  clicksTotal: number | null;
}) {
  if (!conversions.length) {
    /* With no sales, the useful question is whether anyone even arrived — the
       fix for "nobody clicks" is more sharing, and the fix for "everybody
       clicks and nobody buys" is a different pitch or a different offer. */
    return (
      <EmptyState
        icon={TrendingUp}
        title="No credited sales yet"
        description={
          clicksTotal === null
            ? "Every sale that comes through one of your approved offer links appears here — what it sold for, what you earned on it, and when that money clears."
            : clicksTotal === 0
              ? "Nothing has been sold, and nobody has opened one of your links yet either. Share a link first — a sale can only be credited to a link somebody actually clicked."
              : `Your links have been opened ${clicksTotal.toLocaleString("en-IN")} times without a sale. People are arriving, so the gap is the pitch or the price rather than the reach — the swipe copy on each offer is a place to start.`
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {pendingInr > 0 && (
        <Card className="flex items-start gap-2.5 p-3.5">
          <Clock className="mt-0.5 size-4 shrink-0 text-warning" />
          <p className="text-[12.5px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">{formatInr(pendingInr)} is still pending.</span>{" "}
            A credit is held until its refund window closes — the date is on each row below. Only
            approved credits count towards what you can withdraw, which is why an available balance
            can read {formatInr(0)} while there is money in this list.
          </p>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-b border-line bg-card-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
              <tr>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Offer</th>
                <th className="px-3 py-2.5 text-right">Sale</th>
                <th className="px-3 py-2.5 text-right">You earned</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {conversions.map((c) => {
                const state = conversionState(c);
                return (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink-3">{fmtDate(c.createdAt)}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-ink">{c.offerTitle || "Sale"}</p>
                      {c.source === "manual" && (
                        <p className="text-[11px] text-ink-3">Recorded by the team</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-2">
                      {formatInr(c.saleInr)}
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums",
                        c.status === "reversed" ? "text-ink-3 line-through" : "text-ink",
                      )}
                    >
                      {formatInr(c.commissionInr)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Pill tone={state.tone}>{state.label}</Pill>
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{state.note}</p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {reversedInr > 0 && (
        <p className="px-1 text-[11.5px] text-ink-3">
          {formatInr(reversedInr)} has been reversed — those sales were refunded or cancelled, so the
          credit was taken back.
        </p>
      )}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── payouts ── */

function payoutState(p: AffiliatePayout): { tone: Tone; label: string } {
  if (p.status === "paid") return { tone: "success", label: "Paid" };
  if (p.status === "rejected") return { tone: "danger", label: "Rejected" };
  if (p.status === "processing") return { tone: "info", label: "Processing" };
  return { tone: "warning", label: "Requested" };
}

function destinationLine(partner: AffiliatePartner): string | null {
  if (partner.payoutMethod === "upi") return partner.payoutUpi;
  if (!partner.payoutBankAcc) return null;
  const tail = partner.payoutBankAcc.slice(-4);
  return `${partner.payoutBankName || "Bank"} ····${tail}${partner.payoutBankIfsc ? ` · ${partner.payoutBankIfsc}` : ""}`;
}

/* ──────────────────────────────────────────────────────────── the screen ── */

/** One cell in the performance strip. Deliberately quieter than the money
    tiles — these are diagnostics, not balances. */
function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold text-ink-3">{label}</p>
      <p className="mt-0.5 text-[16px] font-bold tabular-nums tracking-tight text-ink">{value}</p>
      <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>
    </div>
  );
}

/* What a partner earns on each member level. Commission goes to the direct
   referrer only, on every level the referred member enrols in later. */
function LevelCommissionTable() {
  const [rows, setRows] = useState<EnrolOffer[] | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchEnrolOffers().then((list) => {
      if (alive) setRows(list.filter((o) => o.kind === "membership" && o.level));
    });
    return () => {
      alive = false;
    };
  }, []);
  if (!rows || rows.length === 0) return null;
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-[15px] font-bold tracking-tight text-ink">What you earn on each level</h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
        You earn when someone you referred enrols in any level — BOSS, UBM, MSGB, SIP or VKM — and again each time
        they move up a level later. Only direct referrals count: you are paid for the people who joined through
        your link, never for the people they bring in.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-ink-3">
              <th className="py-1.5 pr-3 font-bold">Level</th>
              <th className="py-1.5 pr-3 text-right font-bold">Price</th>
              <th className="py-1.5 text-right font-bold">Your commission</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((o) => (
              <tr key={o.slug}>
                <td className="py-2 pr-3 font-black tracking-wider text-ink">{o.level!.toUpperCase()}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-ink-2">{formatInr(o.priceInr)}</td>
                <td className="py-2 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatInr(commissionFor(o))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function GrowthScreen() {
  const authUser = useStore((s) => s.authUser);
  const { home, stats, reload } = useAffiliateHome();

  const [applyOpen, setApplyOpen] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [busyOffer, setBusyOffer] = useState<string | null>(null);
  const [applyFor, setApplyFor] = useState<OfferWithStanding | null>(null);
  const [pitch, setPitch] = useState("");
  const [swipeFor, setSwipeFor] = useState<OfferWithStanding | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);

  const partner = home?.partner ?? null;
  const balances = home?.balances ?? null;
  const offers = useMemo(() => home?.offers ?? [], [home]);
  const code = partner?.code ?? null;

  /* Payout details form — seeded from the partner, re-seeded when it changes. */
  const [method, setMethod] = useState<"upi" | "bank">("upi");
  const [upi, setUpi] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAcc, setBankAcc] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [pan, setPan] = useState("");
  const [gstin, setGstin] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);

  const [amount, setAmount] = useState("");
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    if (!partner) return;
    setMethod(partner.payoutMethod);
    setUpi(partner.payoutUpi ?? "");
    setBankName(partner.payoutBankName ?? "");
    setBankAcc(partner.payoutBankAcc ?? "");
    setBankIfsc(partner.payoutBankIfsc ?? "");
    setBeneficiary(partner.payoutBeneficiary ?? "");
    setPan(partner.pan ?? "");
    setGstin(partner.gstin ?? "");
  }, [partner]);

  /* Whether there is a half-finished application to come back to. Read once on
     mount and again whenever the form closes, because the answer only ever
     changes on this screen. */
  useEffect(() => {
    setHasDraft(hasApplicationDraft());
  }, [applyOpen]);

  function openApplication() {
    if (!authUser?.id) {
      toast("Sign in to apply to the programme", "danger");
      return;
    }
    setApplyOpen(true);
  }

  async function submitApply(offer: OfferWithStanding, note?: string) {
    setBusyOffer(offer.id);
    const res = await applyToOffer(offer.slug, note);
    if (res.ok) {
      toast(
        offer.requiresApplication
          ? "Application sent — the team will decide on this offer"
          : `${offer.title} is active. Your link earns from now on.`,
        "success",
      );
      setApplyFor(null);
      setPitch("");
      await reload();
    } else {
      toast(res.error || "Could not apply to this offer", "danger");
    }
    setBusyOffer(null);
  }

  function onApply(offer: OfferWithStanding) {
    if (offer.requiresApplication) {
      setPitch(offer.enrollment?.pitch ?? "");
      setApplyFor(offer);
      return;
    }
    void submitApply(offer);
  }

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    setSavingDetails(true);
    const res = await savePayoutDetails({
      method,
      upi,
      bankName,
      bankAcc,
      bankIfsc,
      beneficiary,
      pan,
      gstin,
    });
    if (res.ok) {
      toast("Payout details saved", "success");
      setDetailsOpen(false);
      await reload();
    } else {
      toast(res.error || "Could not save your payout details", "danger");
    }
    setSavingDetails(false);
  }

  async function handleRequestPayout(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast("Enter the amount you want paid out", "danger");
      return;
    }
    setRequesting(true);
    const res = await requestPayout(value);
    if (res.ok) {
      toast("Payout requested — the team settles these by hand", "success");
      setPayoutOpen(false);
      setAmount("");
      await reload();
    } else {
      toast(res.error || "Could not request that payout", "danger");
    }
    setRequesting(false);
  }

  /* ── loading ─────────────────────────────────────────────────────────── */

  if (!home) {
    return (
      <div className="flex flex-col items-center justify-center py-28 text-center">
        <Loader2 className="size-7 animate-spin text-brand" />
        <p className="mt-3 text-sm font-medium text-ink-3">Loading the partner programme…</p>
      </div>
    );
  }

  /* ── the read failed: say so, do not render zeros ─────────────────────── */

  if (home.error) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="We could not load the affiliate programme"
        description={`Your offers, earnings and payouts are all fine — this page just could not read them (${home.error}). Try again in a moment.`}
        action={
          <button type="button" onClick={() => void reload()} className={btn("primary", "md")}>
            <RefreshCw className="size-4" /> Try again
          </button>
        }
      />
    );
  }

  const state = partner ? PARTNER_STATE[partner.status] : null;
  const isActive = partner?.status === "active";
  const hasDestination = partner
    ? partner.payoutMethod === "upi"
      ? Boolean(partner.payoutUpi)
      : Boolean(partner.payoutBankAcc)
    : false;
  const available = balances?.availableInr ?? 0;
  const canRequest = isActive && hasDestination && available >= AFFILIATE_MIN_PAYOUT_INR;
  const promotable = offers.filter((o) => o.canPromote).length;

  /* ── not joined: the catalogue is the pitch ──────────────────────────── */

  if (!partner) {
    return (
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <Pill tone="brand">
            <Sparkles className="size-3" /> Partner programme
          </Pill>
          <h1 className="mt-2.5 text-[22px] font-extrabold tracking-tight text-ink sm:text-2xl">
            Earn on what you already recommend
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink-3">
            Join once, then apply to the offers you actually want to sell. Each one carries its own
            rate, its own click window, and a link that credits you when someone enrols through it.
          </p>

          <ol className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              { t: "Send an application", b: "Four short steps: who you are, your PAN, where money is sent, and where you will promote." },
              { t: "Pick your offers", b: "Apply per offer — some activate instantly, some the team approves." },
              { t: "Share and get paid", b: `Credits clear their refund window, then you draw them once you are past ${formatInr(AFFILIATE_MIN_PAYOUT_INR)}.` },
            ].map((s, i) => (
              <li key={s.t} className="rounded-xl bg-card-2 p-3">
                <span className="flex size-6 items-center justify-center rounded-full bg-brand/10 text-[11px] font-bold text-brand">
                  {i + 1}
                </span>
                <p className="mt-2 text-[13px] font-semibold text-ink">{s.t}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{s.b}</p>
              </li>
            ))}
          </ol>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {authUser?.id ? (
              <button type="button" onClick={openApplication} className={btn("primary", "lg")}>
                <Handshake className="size-4" />
                {hasDraft ? "Continue your application" : "Join the programme"}
              </button>
            ) : (
              <FastLink href="/login" className={btn("primary", "lg")}>
                <Handshake className="size-4" /> Sign in to apply
              </FastLink>
            )}
            <span className="text-[12px] text-ink-3">
              {hasDraft
                ? "Your answers are saved — you can pick up where you stopped."
                : "Free to join · one level only, never a chain of recruits"}
            </span>
          </div>
        </Card>

        <LevelCommissionTable />

        <div>
          <h2 className="mb-2.5 px-1 text-[15px] font-bold tracking-tight text-ink">
            What you could promote
          </h2>
          {offers.length ? (
            <div className={cn("grid gap-3", offerGridCols(offers.length))}>
              {offers.map((offer) => (
                <OfferCard
                  key={offer.id}
                  offer={offer}
                  wide={offers.length === 1}
                  code={null}
                  partnerStatus={null}
                  busy={false}
                  onApply={onApply}
                  onSwipe={setSwipeFor}
                />
              ))}
            </div>
          ) : (
            <NoOffers joined={false} />
          )}
        </div>

        <AffiliateApplicationWizard
          open={applyOpen}
          onClose={() => setApplyOpen(false)}
          onApplied={async () => {
            await reload();
          }}
        />
      </div>
    );
  }

  /* ── joined but not active: state, note, and nothing that cannot work ── */

  if (!isActive && state) {
    return (
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={state.tone}>
              {partner.status === "pending" ? <Clock className="size-3" /> : <AlertTriangle className="size-3" />}
              {state.label}
            </Pill>
            <span className="text-[12px] text-ink-3">Applied {fmtDate(partner.appliedAt)}</span>
          </div>
          <h1 className="mt-2.5 text-[20px] font-extrabold tracking-tight text-ink">
            {partner.status === "pending" ? "Your partner application is being reviewed" : "Your partner account is not active"}
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink-3">{state.body}</p>

          {partner.statusNote && (
            <div className="mt-3 rounded-xl border border-line bg-card-2 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">Note from the team</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{partner.statusNote}</p>
            </div>
          )}

          {/* A rejected application can be sent again — the database keeps the
              code they may already have shared, so nothing they handed out
              breaks. A suspension is a staff decision and has no form. */}
          {partner.status === "rejected" && (
            <button type="button" onClick={openApplication} className={cn(btn("primary", "md"), "mt-4")}>
              <Handshake className="size-4" />
              {hasDraft ? "Continue your application" : "Apply again"}
            </button>
          )}

          <p className="mt-4 text-[12px] text-ink-3">
            Your partner code is{" "}
            <span className="font-mono font-bold text-ink-2">{partner.code}</span> — it is reserved
            for you, but it does not earn until the account is active.
          </p>
        </Card>

        <div>
          <h2 className="mb-2.5 px-1 text-[15px] font-bold tracking-tight text-ink">
            What you will be able to promote
          </h2>
          {offers.length ? (
            <div className={cn("grid gap-3", offerGridCols(offers.length))}>
              {offers.map((offer) => (
                <OfferCard
                  key={offer.id}
                  offer={offer}
                  wide={offers.length === 1}
                  code={null}
                  partnerStatus={partner.status}
                  busy={false}
                  onApply={onApply}
                  onSwipe={setSwipeFor}
                />
              ))}
            </div>
          ) : (
            <NoOffers joined />
          )}
        </div>

        <AffiliateApplicationWizard
          open={applyOpen}
          onClose={() => setApplyOpen(false)}
          onApplied={async () => {
            await reload();
          }}
          partner={partner}
        />
      </div>
    );
  }

  /* ── active: the working portal ──────────────────────────────────────── */

  /* The three money figures that are NOT the headline. "Available now" is
     pulled out into the hero below with the button that acts on it — it was
     previously the first of five equal tiles, which made the one number a
     partner opens this page for compete with four that can wait. */
  const secondary: { label: string; value: string; sub: string }[] = [
    {
      label: "Pending",
      value: formatInr(balances?.pendingInr ?? 0),
      sub: "Inside the refund window",
    },
    {
      label: "In a payout",
      value: formatInr(balances?.lockedInr ?? 0),
      sub: "Requested, not settled",
    },
    {
      label: "Paid to you",
      value: formatInr(balances?.paidInr ?? 0),
      sub: `${formatInr(balances?.approvedInr ?? 0)} approved to date`,
    },
  ];

  /* How the links are actually doing.

     The portal used to show money and clicks as unrelated numbers, so a
     partner could see 400 opens and ₹0 and not know whether that was bad
     luck, a bad audience or a broken link. EPC and conversion rate are what
     the affiliate literature treats as the two numbers a partner steers on
     (AFFILIATE_MARKET_RESEARCH.md §7), and both are derivable from data this
     screen already has — no extra read.

     Everything here is null until `stats` lands. A "0" that really means "we
     could not ask" would tell a partner their links are dead when they are
     not, which is the same reason the old click tile was conditional. */
  const sales = home.conversions.filter((c) => c.status !== "reversed").length;
  const earned = (balances?.approvedInr ?? 0) + (balances?.pendingInr ?? 0);
  const clicks = stats?.clicksTotal ?? null;
  const epc = clicks && clicks > 0 ? earned / clicks : null;
  const convRate = clicks && clicks > 0 ? (sales / clicks) * 100 : null;

  return (
    <div className="space-y-5">
      {/* Who you are in the programme */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone="success">
                <BadgeCheck className="size-3" /> Active partner
              </Pill>
              {partner.tier !== "standard" && (
                <Pill tone="brand">
                  <Crown className="size-3" /> {partner.tier} tier
                </Pill>
              )}
              <span className="text-[12px] text-ink-3">
                Partner since {fmtDate(partner.approvedAt || partner.appliedAt)}
              </span>
            </div>
            <h1 className="mt-2 text-[20px] font-extrabold tracking-tight text-ink">
              Affiliate partner portal
            </h1>
            <p className="mt-1 text-[13px] text-ink-3">
              {promotable > 0
                ? `${promotable} of ${offers.length} offers are live on your code.`
                : "Apply to an offer below to switch your links on."}
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Partner code</p>
              <p className="font-mono text-[15px] font-extrabold tracking-wide text-ink">{partner.code}</p>
            </div>
            <button
              type="button"
              onClick={() => void copyWithToast(partner.code, "Partner code")}
              className={cn(btn("soft", "sm"), "shrink-0")}
            >
              <Copy className="size-3.5" /> Copy
            </button>
          </div>
        </div>

        {/* The one number this page exists for, next to the button that acts
            on it. Everything else is context for this. */}
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="rounded-2xl border border-brand/20 bg-brand/[0.06] p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">
              Available now
            </p>
            <p className="mt-1 text-[30px] font-extrabold leading-none tabular-nums tracking-tight text-brand">
              {formatInr(balances?.availableInr ?? 0)}
            </p>
            {!hasDestination ? (
              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                className={cn(btn("primary", "md"), "mt-3 w-full")}
              >
                <CreditCard className="size-4" /> Add payout details
              </button>
            ) : (
              <button
                type="button"
                disabled={!canRequest}
                onClick={() => {
                  setAmount(String(Math.floor(available)));
                  setPayoutOpen(true);
                }}
                className={cn(btn("primary", "md"), "mt-3 w-full")}
              >
                <IndianRupee className="size-4" />
                {available >= AFFILIATE_MIN_PAYOUT_INR
                  ? `Request ${formatInr(available)}`
                  : `${formatInr(AFFILIATE_MIN_PAYOUT_INR)} minimum`}
              </button>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
              {available >= AFFILIATE_MIN_PAYOUT_INR
                ? "Paid in the next monthly run."
                : `Draw once you pass ${formatInr(AFFILIATE_MIN_PAYOUT_INR)}.`}
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {secondary.map((t) => (
              <div key={t.label} className="rounded-xl bg-card-2 p-3">
                <p className="text-[11px] font-semibold text-ink-3">{t.label}</p>
                <p className="mt-0.5 text-[18px] font-extrabold tabular-nums tracking-tight text-ink">
                  {t.value}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{t.sub}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Are the links working? Hidden entirely until the stats read lands,
            rather than rendering zeroes that cannot be distinguished from a
            failed request. */}
        {stats && (
          <div className="mt-3 grid gap-2.5 border-t border-line pt-3 sm:grid-cols-4">
            <Metric
              label="Link opens"
              value={stats.clicksTotal.toLocaleString("en-IN")}
              sub={`${stats.clicks30d.toLocaleString("en-IN")} in 30 days`}
            />
            <Metric label="Sales" value={sales.toLocaleString("en-IN")} sub="Not reversed" />
            <Metric
              label="Conversion"
              value={convRate == null ? "—" : `${convRate.toFixed(convRate < 10 ? 1 : 0)}%`}
              sub={clicks ? "Sales per open" : "No opens yet"}
            />
            <Metric
              label="Per open"
              value={epc == null ? "—" : formatInr(Math.round(epc * 100) / 100)}
              sub="Earned per link open"
            />
          </div>
        )}

        {/* Said once, in plain words, instead of leaving a partner to read it
            out of four zeroes. */}
        {stats && stats.clicksTotal > 0 && sales === 0 && (
          <p className="mt-3 rounded-xl bg-card-2 px-3 py-2 text-[12px] leading-relaxed text-ink-2">
            People are opening your links but nobody has bought yet. That is normal
            early on — the offers below include ready-made copy under
            <span className="font-semibold"> Get copy</span> if the pitch is the part
            that needs work.
          </p>
        )}
      </Card>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "offers",
            label: "Offers",
            badge: offers.length,
            content: offers.length ? (
              <div className={cn("grid gap-3", offerGridCols(offers.length))}>
                {offers.map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    wide={offers.length === 1}
                    code={code}
                    partnerStatus={partner.status}
                    busy={busyOffer === offer.id}
                    clicks={stats && offer.canPromote ? (stats.byOffer[offer.id] ?? 0) : null}
                    onApply={onApply}
                    onSwipe={setSwipeFor}
                  />
                ))}
              </div>
            ) : (
              <NoOffers joined />
            ),
          },
          {
            id: "earnings",
            label: "Earnings",
            badge: home.conversions.length,
            content: (
              <LedgerTab
                conversions={home.conversions}
                pendingInr={balances?.pendingInr ?? 0}
                reversedInr={balances?.reversedInr ?? 0}
                clicksTotal={stats?.clicksTotal ?? null}
              />
            ),
          },
          {
            id: "payouts",
            label: "Payouts",
            badge: home.payouts.length,
            content: (
              <div className="space-y-3">
                <div className="grid gap-3 lg:grid-cols-2">
                  {/* Draw what has cleared */}
                  <Card className="p-4">
                    <div className="flex items-center gap-2">
                      <Wallet className="size-4 text-brand" />
                      <h3 className="text-[14px] font-bold tracking-tight text-ink">Withdraw</h3>
                    </div>
                    <p className="mt-3 text-[26px] font-extrabold tabular-nums tracking-tight text-brand">
                      {formatInr(available)}
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-ink-3">
                      Approved credits, less anything already paid or sitting in a request. The
                      minimum payout is {formatInr(AFFILIATE_MIN_PAYOUT_INR)}.
                    </p>

                    {/* The request button lives in the header card, which sits
                        above the tabs and is therefore on screen whichever tab
                        is open. A second copy here was the same primary money
                        action rendered twice — two places to keep in step, and
                        one of them silently wrong the first time they drift. */}
                    {!hasDestination && (
                      <button
                        type="button"
                        onClick={() => setDetailsOpen(true)}
                        className={cn(btn("primary", "md"), "mt-3 w-full")}
                      >
                        <CreditCard className="size-4" /> Add payout details first
                      </button>
                    )}
                  </Card>

                  {/* Where the money goes */}
                  <Card className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="size-4 text-brand" />
                        <h3 className="text-[14px] font-bold tracking-tight text-ink">Payout details</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailsOpen(true)}
                        className={btn("soft", "sm")}
                      >
                        {hasDestination ? "Edit" : "Add"}
                      </button>
                    </div>

                    {hasDestination ? (
                      <dl className="mt-3 space-y-2 text-[12.5px]">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-ink-3">{partner.payoutMethod === "upi" ? "UPI" : "Bank"}</dt>
                          <dd className="truncate font-mono font-semibold text-ink">
                            {destinationLine(partner)}
                          </dd>
                        </div>
                        {partner.payoutBeneficiary && (
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-ink-3">Beneficiary</dt>
                            <dd className="truncate font-semibold text-ink">{partner.payoutBeneficiary}</dd>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-ink-3">PAN</dt>
                          <dd className="font-mono font-semibold text-ink">
                            {partner.pan || <span className="text-warning">Not given</span>}
                          </dd>
                        </div>
                        {partner.gstin && (
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-ink-3">GSTIN</dt>
                            <dd className="font-mono font-semibold text-ink">{partner.gstin}</dd>
                          </div>
                        )}
                      </dl>
                    ) : (
                      <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">
                        Add a UPI ID or a bank account before your first withdrawal. Nothing can be
                        paid out until there is somewhere to send it.
                      </p>
                    )}

                    <p className="mt-3 text-[11.5px] leading-relaxed text-ink-3">
                      Commission is taxable income and TDS is deducted at source. Give your PAN — a
                      payout without one is deducted at the higher no-PAN rate, and the deduction
                      shows against your PAN in Form 26AS.
                    </p>
                  </Card>
                </div>

                {/* History */}
                {home.payouts.length ? (
                  <Card className="overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[12.5px]">
                        <thead className="border-b border-line bg-card-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                          <tr>
                            <th className="px-3 py-2.5">Requested</th>
                            <th className="px-3 py-2.5 text-right">Amount</th>
                            <th className="px-3 py-2.5 text-right">TDS</th>
                            <th className="px-3 py-2.5 text-right">Net paid</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {home.payouts.map((p) => {
                            const s = payoutState(p);
                            return (
                              <tr key={p.id}>
                                <td className="whitespace-nowrap px-3 py-2.5 text-ink-3">
                                  {fmtDate(p.requestedAt)}
                                  <span className="block text-[11px] uppercase">{p.channel}</span>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-ink">
                                  {formatInr(p.amountInr)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-2">
                                  {p.tdsInr > 0 ? (
                                    <>
                                      −{formatInr(p.tdsInr)}
                                      {p.tdsRatePct > 0 && (
                                        <span className="block text-[11px] text-ink-3">
                                          {p.tdsRatePct}%
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-ink-2">
                                  {p.netPaidInr === null ? "—" : formatInr(p.netPaidInr)}
                                </td>
                                <td className="px-3 py-2.5">
                                  <Pill tone={s.tone}>{s.label}</Pill>
                                  {p.reference && (
                                    <p className="mt-1 font-mono text-[11px] text-ink-3">{p.reference}</p>
                                  )}
                                  {p.rejectReason && (
                                    <p className="mt-1 text-[11px] leading-relaxed text-danger">
                                      {p.rejectReason}
                                    </p>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                ) : (
                  <EmptyState
                    icon={Wallet}
                    title="No payouts yet"
                    description={`Once ${formatInr(AFFILIATE_MIN_PAYOUT_INR)} of approved credits is available, request it here. Every settlement lands in this list with the TDS deducted and what reached you.`}
                    compact
                  />
                )}
              </div>
            ),
          },
        ]}
      />

      <LevelCommissionTable />

      {/* ── Apply to an offer ─────────────────────────────────────────── */}
      {applyFor && (
        <Modal
          open
          onClose={() => setApplyFor(null)}
          title={`Apply to promote ${applyFor.title}`}
          sub="The team reads this before approving. One or two lines is enough."
          size="md"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitApply(applyFor, pitch);
            }}
            className="space-y-4"
          >
            <div className="rounded-xl bg-card-2 p-3 text-[12.5px] leading-relaxed text-ink-2">
              <p className="font-semibold text-ink">{commissionLabel(applyFor)}</p>
              <p className="mt-1 text-ink-3">
                {applyFor.cookieDays}-day click window
                {applyFor.holdDays > 0 && ` · credits clear after ${applyFor.holdDays} days`}
              </p>
            </div>

            <Field label="How will you promote this?" hint="Optional">
              <textarea
                className="input min-h-24"
                placeholder="e.g. I run a WhatsApp group of 400 shop owners in Guntur and cover one topic a week."
                value={pitch}
                onChange={(e) => setPitch(e.target.value)}
              />
            </Field>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setApplyFor(null)}
                disabled={busyOffer === applyFor.id}
              >
                Cancel
              </button>
              <button type="submit" className={btn("primary", "sm")} disabled={busyOffer === applyFor.id}>
                {busyOffer === applyFor.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Handshake className="size-3.5" />
                )}
                Send application
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Swipe copy ────────────────────────────────────────────────── */}
      {swipeFor && code && (
        <Modal
          open
          onClose={() => setSwipeFor(null)}
          title={`Swipe copy · ${swipeFor.title}`}
          sub="Written for you, with your link already in it."
          size="md"
        >
          {(() => {
            const copy = shareCopy(swipeFor, code);
            return (
              <div className="space-y-3">
                <pre className="whitespace-pre-wrap rounded-xl border border-line bg-card-2 p-3 font-sans text-[12.5px] leading-relaxed text-ink-2">
                  {copy.plain}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copyWithToast(copy.plain, "Message")}
                    className={cn(btn("soft", "sm"), "flex-1", "whitespace-nowrap")}
                  >
                    <Copy className="size-3.5" /> Copy message
                  </button>
                  <a
                    href={copy.whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(btn("primary", "sm"), "flex-1", "whitespace-nowrap")}
                  >
                    <Share2 className="size-3.5" /> WhatsApp
                  </a>
                  <a href={copy.email} className={cn(btn("outline", "sm"), "flex-1", "whitespace-nowrap")}>
                    <Mail className="size-3.5" /> Email
                  </a>
                </div>
                <p className="text-[11.5px] leading-relaxed text-ink-3">
                  The link inside credits you for {swipeFor.cookieDays} days after someone opens it.
                </p>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* ── Payout details ────────────────────────────────────────────── */}
      {detailsOpen && (
        <Modal
          open
          onClose={() => setDetailsOpen(false)}
          title="Payout details"
          sub="Where your commission is sent, and the PAN it is reported against."
          size="md"
        >
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="flex rounded-xl bg-card-2 p-1">
              {(["upi", "bank"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={cn("seg-tab flex-1", method === m ? "seg-tab-active" : "seg-tab-idle")}
                >
                  {m === "upi" ? "UPI" : "Bank transfer"}
                </button>
              ))}
            </div>

            {method === "upi" ? (
              <Field label="UPI ID">
                <input
                  className="input font-mono"
                  placeholder="name@okaxis"
                  value={upi}
                  onChange={(e) => setUpi(e.target.value)}
                  required
                />
              </Field>
            ) : (
              <div className="space-y-3">
                <Field label="Account holder's name">
                  <input
                    className="input"
                    placeholder="As printed in the bank's records"
                    value={beneficiary}
                    onChange={(e) => setBeneficiary(e.target.value)}
                    required
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Bank">
                    <input
                      className="input"
                      placeholder="HDFC Bank"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                    />
                  </Field>
                  <Field label="IFSC">
                    <input
                      className="input font-mono uppercase"
                      placeholder="HDFC0001234"
                      value={bankIfsc}
                      onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                      required
                    />
                  </Field>
                </div>
                <Field label="Account number">
                  <input
                    className="input font-mono"
                    value={bankAcc}
                    onChange={(e) => setBankAcc(e.target.value)}
                    required
                  />
                </Field>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="PAN" hint="For TDS">
                <input
                  className="input font-mono uppercase"
                  placeholder="ABCDE1234F"
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="GSTIN" hint="Optional">
                <input
                  className="input font-mono uppercase"
                  placeholder="If you are registered"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                />
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setDetailsOpen(false)}
                disabled={savingDetails}
              >
                Cancel
              </button>
              <button type="submit" className={btn("primary", "sm")} disabled={savingDetails}>
                {savingDetails ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Save details
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ── Request a payout ──────────────────────────────────────────── */}
      {payoutOpen && (
        <Modal
          open
          onClose={() => setPayoutOpen(false)}
          title="Request a payout"
          size="sm"
        >
          <form onSubmit={handleRequestPayout} className="space-y-4">
            <div className="space-y-1.5 rounded-xl bg-card-2 p-3 text-[12.5px]">
              <div className="flex justify-between gap-3">
                <span className="text-ink-3">Available</span>
                <span className="font-bold tabular-nums text-ink">{formatInr(available)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-3">Minimum</span>
                <span className="font-semibold tabular-nums text-ink-2">{formatInr(AFFILIATE_MIN_PAYOUT_INR)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-3">Sent to</span>
                <span className="truncate font-mono font-semibold text-ink-2">
                  {destinationLine(partner) || "—"}
                </span>
              </div>
            </div>

            <Field label="Amount">
              <input
                className="input font-bold tabular-nums"
                type="number"
                inputMode="numeric"
                min={AFFILIATE_MIN_PAYOUT_INR}
                max={Math.floor(available)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </Field>

            <p className="text-[11.5px] leading-relaxed text-ink-3">
              The team settles payouts by hand and records the TDS deducted against this request.
              Until it is settled, the amount is held out of your available balance.
            </p>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setPayoutOpen(false)}
                disabled={requesting}
              >
                Cancel
              </button>
              <button type="submit" className={btn("primary", "sm")} disabled={requesting}>
                {requesting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="size-3.5" />
                )}
                Request payout
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
