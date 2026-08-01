"use client";

/**
 * RFQs & quotes studio — both sides of every deal in one place.
 *
 *  Received  (you are the BUYER)   requirements you posted → quotations that
 *                                   came in → award one → rate when done.
 *  Sent      (you are the SUPPLIER) quotations you sent → once yours is
 *                                   accepted you run the work: Start → Complete.
 *
 * Stage ownership matters: the supplier who quoted is the one doing the work,
 * so Start work / Mark complete live on the Sent side. The buyer awards and
 * rates. Both sides can jump into the chat thread.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  FileText,
  Inbox,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
  Trophy,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { RfqInsightsPanel } from "@/components/market/rfq-insights-panel";
import { SegmentTabs } from "@/components/ui/tabs";
import { StatTile } from "@/components/ui/stat-tile";
import { RfqQuotesModal } from "@/components/market/rfq-quotes-modal";
import { RfqEditModal } from "@/components/market/rfq-edit-modal";
import { QuoteReviseModal } from "@/components/market/quote-revise-modal";
import { confirmDialog } from "@/lib/confirm";
import {
  deleteMyRfq,
  loadMyQuotesWithRfq,
  loadMyRfqs,
  setRfqStage,
  updateMyRfq,
  withdrawMyQuote,
  RFQ_STAGE_CLS,
  RFQ_STAGE_LABEL,
  type QuoteWithRfq,
  type Rfq,
} from "@/lib/rfq";
import { openComposer, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const QUOTE_CLS: Record<string, string> = {
  sent: "bg-market/10 text-market",
  accepted: "bg-success/10 text-success",
  declined: "bg-card-2 text-ink-3",
  countered: "bg-warning/10 text-warning",
};

export function RfqStudio() {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const [side, setSide] = useState<"received" | "sent">("received");
  const [rfqs, setRfqs] = useState<Rfq[]>([]);
  const [quotes, setQuotes] = useState<QuoteWithRfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [openRfq, setOpenRfq] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** The requirement being edited, or null. */
  const [editing, setEditing] = useState<Rfq | null>(null);

  /**
   * Delete a requirement I posted.
   *
   * The confirmation names what actually goes: the feed post disappears with
   * it, and if suppliers have already quoted, they lose the requirement they
   * were working against. Deleting a requirement with five quotations on it
   * should not feel like the same action as deleting an empty one, so the copy
   * changes when there are quotes to lose.
   */
  async function removeRfq(r: Rfq) {
    const ok = await confirmDialog({
      title: "Delete this requirement?",
      detail: r.title,
      description: r.quoteCount
        ? `It comes off the marketplace and out of the feed. ${r.quoteCount} supplier${
            r.quoteCount === 1 ? " has" : "s have"
          } already quoted — they keep their quotation, but lose the requirement it was for.`
        : "It comes off the marketplace and out of the feed. Suppliers will no longer be able to find or quote on it.",
      confirmLabel: "Delete requirement",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setBusy(r.id);
    const res = await deleteMyRfq(r.id);
    setBusy(null);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    setRfqs((list) => list.filter((x) => x.id !== r.id));
    toast("Requirement deleted", "success");
  }

  /**
   * Received defaults to requirements that actually went somewhere.
   *
   * A buyer's own list fills up with open requirements that never got a usable
   * quote, and those bury the deals in flight. "Awarded" is the default so the tab
   * opens on live business — but the filter exists rather than hard-locking the
   * view, because permanently hiding your own open RFQs would be worse than
   * cluttering them.
   */
  const [recvFilter, setRecvFilter] = useState<"awarded" | "open" | "all">("awarded");

  const load = useCallback(async () => {
    if (!authUser?.id) {
      setRfqs([]);
      setQuotes([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const [mine, sent] = await Promise.all([
      loadMyRfqs(authUser.id),
      loadMyQuotesWithRfq(authUser.id),
    ]);
    setRfqs(mine);
    setQuotes(sent);
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ------------------------------- analytics ------------------------------ */
  const stats = useMemo(() => {
    const quotesReceived = rfqs.reduce((n, r) => n + r.quoteCount, 0);
    const awardedValue = quotes
      .filter((q) => q.status === "accepted")
      .reduce((n, q) => n + q.total, 0);
    const won = quotes.filter((q) => q.status === "accepted").length;
    const decided = quotes.filter((q) => q.status === "accepted" || q.status === "declined").length;
    return {
      posted: rfqs.length,
      quotesReceived,
      active: rfqs.filter((r) => r.status === "awarded" || r.status === "in_progress").length,
      sent: quotes.length,
      won,
      winRate: decided ? Math.round((won / decided) * 100) : 0,
      awardedValue,
    };
  }, [rfqs, quotes]);

  const awardedRfqs = useMemo(
    () =>
      rfqs.filter((r) =>
        ["awarded", "in_progress", "completed"].includes(r.status),
      ),
    [rfqs],
  );
  const openRfqs = useMemo(() => rfqs.filter((r) => r.status === "open"), [rfqs]);
  const shownRfqs =
    recvFilter === "awarded" ? awardedRfqs : recvFilter === "open" ? openRfqs : rfqs;

  /** The quotation being revised, or null. */
  const [revising, setRevising] = useState<QuoteWithRfq | null>(null);

  /**
   * Withdraw a quotation I sent.
   *
   * Names the requirement it was for, because the Sent list is the only place
   * a supplier sees several at once and "Withdraw quotation?" alone does not
   * say which one.
   */
  async function withdrawQuote(q: QuoteWithRfq) {
    const ok = await confirmDialog({
      title: "Withdraw this quotation?",
      detail: q.rfq?.title || q.item || q.ref,
      description:
        "The buyer stops seeing it and it comes off their count of quotations. You can send a new one while the requirement is still open.",
      confirmLabel: "Withdraw",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setBusy(q.id);
    const { error } = await withdrawMyQuote(q.id);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    setQuotes((list) => list.filter((x) => x.id !== q.id));
    toast("Quotation withdrawn", "success");
  }

  /** Supplier advances the work on a requirement they won. */
  async function advance(q: QuoteWithRfq, next: "in_progress" | "completed") {
    if (!q.rfqId) return;
    setBusy(q.id);
    const { error } = await setRfqStage(q.rfqId, next);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(next === "in_progress" ? "Work started — buyer notified" : "Marked complete", "success");
    void load();
  }

  const openChat = () => router.push("/messages");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">RFQs &amp; quotes</h2>
          <p className="text-[12px] text-ink-3">
            Requirements you posted and quotations you sent — award, run and rate every deal here
          </p>
        </div>
        <button
          type="button"
          className={btn("market", "sm")}
          onClick={() => openComposer("requirement")}
        >
          <Plus className="size-3.5" /> Post requirement
        </button>
      </div>

      {/* Analytics */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="card p-3"><StatTile value={stats.posted} label="Requirements" /></div>
        <div className="card p-3"><StatTile value={stats.quotesReceived} label="Quotes received" /></div>
        <div className="card p-3"><StatTile value={stats.active} label="Active deals" /></div>
        <div className="card p-3"><StatTile value={stats.sent} label="Quotes sent" /></div>
        <div className="card p-3"><StatTile value={stats.won} label="Won" /></div>
        <div className="card p-3">
          <StatTile value={stats.awardedValue ? money(stats.awardedValue) : "—"} label="Won value" />
        </div>
      </div>

      {/* AI insights — measured figures, then a clearly-labelled AI read of them. */}
      <RfqInsightsPanel rfqs={rfqs} quotes={quotes} />

      <SegmentTabs
        items={[
          { id: "received", label: "Received", badge: rfqs.length || undefined },
          { id: "sent", label: "Sent", badge: quotes.length || undefined },
        ]}
        value={side}
        onChange={(v) => setSide(v as "received" | "sent")}
      />

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-[13px]">Loading…</span>
        </div>
      ) : side === "received" ? (
        /* ----------------------------- BUYER SIDE ---------------------------- */
        rfqs.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No requirements yet"
            description="Post what you need — suppliers send quotations straight to your Messages."
            action={
              <button type="button" className={btn("market", "sm")} onClick={() => openComposer("requirement")}>
                Post a requirement
              </button>
            }
          />
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "awarded", label: "Awarded", n: awardedRfqs.length },
                  { id: "open", label: "Open", n: openRfqs.length },
                  { id: "all", label: "All", n: rfqs.length },
                ] as const
              ).map((f) => {
                const on = recvFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecvFilter(f.id)}
                    aria-pressed={on}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition",
                      on
                        ? "border-market bg-market/10 text-market"
                        : "border-line text-ink-3 hover:text-ink",
                    )}
                  >
                    {f.label}
                    {f.n > 0 ? <span className="ml-1 tabular-nums">{f.n}</span> : null}
                  </button>
                );
              })}
            </div>
            {shownRfqs.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-ink-3">
                {recvFilter === "awarded"
                  ? "No awarded requirements yet — accept a quotation to start a deal."
                  : "Nothing here."}
              </p>
            ) : null}
            {shownRfqs.map((r) => (
              <div key={r.id} className="card p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold">{r.title}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink-3">
                      {[r.category, r.city, r.budget, r.quantity].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Chip className={cn("shrink-0 font-semibold", RFQ_STAGE_CLS[r.status])}>
                    {RFQ_STAGE_LABEL[r.status]}
                  </Chip>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
                  <Chip className="bg-market/10 font-semibold text-market">
                    <FileText className="size-3" /> {r.quoteCount} quotation
                    {r.quoteCount === 1 ? "" : "s"}
                  </Chip>
                  {r.status === "completed" && (
                    <Chip className="bg-success/10 font-semibold text-success">
                      <Trophy className="size-3" /> Delivered
                    </Chip>
                  )}
                  <span className="flex-1" />
                  {/* Edit is offered only while the requirement is still open.
                      Once a supplier has won it, the spec is what they agreed
                      to — the server refuses the edit either way, and a button
                      that always fails is worse than no button. */}
                  {r.status === "open" ? (
                    <button
                      type="button"
                      onClick={() => setEditing(r)}
                      className={btn("outline", "sm")}
                      title="Edit this requirement"
                    >
                      <Pencil className="size-3.5" /> Edit
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void removeRfq(r)}
                    disabled={busy === r.id}
                    className={btn("ghost", "sm", "text-ink-3 hover:text-danger")}
                    title="Delete this requirement"
                    aria-label={`Delete ${r.title}`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                  <button type="button" onClick={openChat} className={btn("outline", "sm")}>
                    <MessageCircle className="size-3.5" /> Messages
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenRfq(r.id)}
                    className={btn(r.status === "completed" ? "primary" : "market", "sm")}
                  >
                    {r.status === "open"
                      ? "Review quotations"
                      : r.status === "completed"
                        ? "Rate service"
                        : "Track deal"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : /* ---------------------------- SUPPLIER SIDE --------------------------- */
      quotes.length === 0 ? (
        <EmptyState
          icon={Send}
          title="No quotations sent"
          description="Respond to requirements in the feed or marketplace — your quotes and won work appear here."
        />
      ) : (
        <div className="space-y-2">
          {quotes.map((q) => {
            const stage = q.rfq?.status ?? "open";
            const won = q.status === "accepted";
            return (
              <div
                key={q.id}
                className={cn("card p-3.5", won && "border-success/35 bg-success/[0.03]")}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold">
                      {q.rfq?.title || q.item || "Requirement"}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-ink-3">
                      {q.ref} · {q.item}
                      {q.leadTime ? ` · ${q.leadTime}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[15px] font-extrabold tracking-tight">
                      {money(q.total)}
                    </span>
                    <Chip className={cn("font-semibold capitalize", QUOTE_CLS[q.status])}>
                      {q.status === "accepted" ? "Won" : q.status}
                    </Chip>
                  </div>
                </div>

                {/*
                  Why this quote lost.
                  A declined quote used to end at the status chip, so a supplier
                  learned nothing and could not price better next time. Either the
                  buyer's own reason via decline_quote(), or the automatic "Another
                  quotation was accepted" that accept_quote now records for the
                  losing quotes.
                */}
                {q.status === "declined" && q.declineReason && (
                  <div className="mt-2.5 rounded-lg border border-warning/30 bg-warning/[0.06] p-2.5">
                    <p className="text-[10px] font-extrabold tracking-wide text-warning uppercase">
                      Why it was declined
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
                      {q.declineReason}
                    </p>
                    {q.declinedAt && (
                      <p className="mt-1 text-[11px] text-ink-3">
                        {new Date(q.declinedAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
                  {won && (
                    <Chip className={cn("font-semibold", RFQ_STAGE_CLS[stage])}>
                      {RFQ_STAGE_LABEL[stage]}
                    </Chip>
                  )}
                  <span className="flex-1" />
                  {/* Revise and withdraw only while the buyer has not decided.
                      Once accepted it is not an offer any more, it is what both
                      sides agreed to — and the server refuses either way. */}
                  {q.status === "sent" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setRevising(q)}
                        className={btn("outline", "sm")}
                        title="Revise this quotation"
                      >
                        <Pencil className="size-3.5" /> Revise
                      </button>
                      <button
                        type="button"
                        onClick={() => void withdrawQuote(q)}
                        disabled={busy === q.id}
                        className={btn("ghost", "sm", "text-ink-3 hover:text-danger")}
                        title="Withdraw this quotation"
                        aria-label={`Withdraw quotation ${q.ref}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </>
                  ) : null}
                  <button type="button" onClick={openChat} className={btn("outline", "sm")}>
                    <MessageCircle className="size-3.5" /> Message buyer
                  </button>

                  {/* You quoted, you won — so you run the work. */}
                  {won && stage === "awarded" && (
                    <button
                      type="button"
                      disabled={busy === q.id}
                      onClick={() => void advance(q, "in_progress")}
                      className={btn("primary", "sm")}
                    >
                      {busy === q.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Clock className="size-3.5" />
                      )}
                      Start work
                    </button>
                  )}
                  {won && stage === "in_progress" && (
                    <button
                      type="button"
                      disabled={busy === q.id}
                      onClick={() => void advance(q, "completed")}
                      className={btn("community", "sm")}
                    >
                      {busy === q.id ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="size-3.5" />
                      )}
                      Mark complete
                    </button>
                  )}
                  {won && stage === "completed" && (
                    <Chip className="bg-success/10 font-semibold text-success">
                      <Trophy className="size-3" /> Delivered — awaiting rating
                    </Chip>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {openRfq && (
        <RfqQuotesModal
          open={!!openRfq}
          onClose={() => setOpenRfq(null)}
          rfqId={openRfq}
          onChanged={() => void load()}
        />
      )}

      {/* Patched in place rather than re-fetched: the server has already told
          us what it saved, and a full reload would bounce the list back to the
          top of a filter the reader had set. */}
      <RfqEditModal
        rfq={editing}
        onClose={() => setEditing(null)}
        onSaved={(patch) =>
          setRfqs((list) =>
            list.map((x) => (editing && x.id === editing.id ? { ...x, ...patch } : x)),
          )
        }
      />

      <QuoteReviseModal
        quote={revising}
        onClose={() => setRevising(null)}
        onSaved={(patch) =>
          setQuotes((list) =>
            list.map((x) => (revising && x.id === revising.id ? { ...x, ...patch } : x)),
          )
        }
      />
    </div>
  );
}
