"use client";

/**
 * Buyer's command centre for one requirement.
 *
 * Compare every quotation received → award one (the rest auto-decline) → track
 * the work (Start → Complete) → rate the supplier. Each action calls the
 * matching SECURITY DEFINER RPC, so the server — not this component — decides
 * whether the caller is allowed to do it.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Loader2, MessageCircle, Star } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  acceptQuote,
  loadQuotesForRfq,
  loadRfq,
  setRfqStage,
  submitRfqReview,
  RFQ_STAGE_CLS,
  RFQ_STAGE_LABEL,
  type Quote,
  type Rfq,
} from "@/lib/rfq";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const money = (n: number, c = "INR") =>
  `${c === "INR" ? "₹" : ""}${Math.round(n).toLocaleString("en-IN")}`;

export function RfqQuotesModal({
  open,
  onClose,
  rfqId,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  rfqId: string;
  onChanged?: () => void;
}) {
  const router = useRouter();
  const [rfq, setRfq] = useState<Rfq | null>(null);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [people, setPeople] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    if (!rfqId) return;
    setLoading(true);
    const [r, qs] = await Promise.all([loadRfq(rfqId), loadQuotesForRfq(rfqId)]);
    setRfq(r);
    setQuotes(qs);
    setLoading(false);
    const ids = [...new Set(qs.map((q) => q.fromUserId).filter(Boolean))] as string[];
    if (supabase && ids.length) {
      const { data } = await supabase.from("profiles").select("id,name").in("id", ids);
      const map: Record<string, string> = {};
      for (const p of data ?? []) {
        const row = p as { id: string; name?: string };
        map[row.id] = row.name || "Supplier";
      }
      setPeople(map);
    }
  }, [rfqId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function award(q: Quote) {
    setBusy(q.id);
    const { error } = await acceptQuote(q.id);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(`Awarded to ${people[q.fromUserId ?? ""] || "supplier"} — ${q.ref}`, "success");
    await load();
    onChanged?.();
  }

  async function stage(next: "in_progress" | "completed") {
    setBusy(next);
    const { error } = await setRfqStage(rfqId, next);
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(next === "in_progress" ? "Work started" : "Marked complete — rate the service", "success");
    await load();
    onChanged?.();
  }

  async function rate() {
    setBusy("rate");
    const { error } = await submitRfqReview(rfqId, stars, comment.trim());
    setBusy(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast("Thanks — your rating helps other buyers", "success");
    setComment("");
    onChanged?.();
    onClose();
  }

  const awarded = quotes.find((q) => q.status === "accepted");
  const stageNow = rfq?.status ?? "open";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={rfq?.title || "Quotations"}
      sub={rfq ? `${quotes.length} quotation${quotes.length === 1 ? "" : "s"} received` : undefined}
      size="lg"
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-[13px]">Loading quotations…</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Stage strip — the supplier who won runs the work, so the buyer sees
              progress here (read-only) plus a way into the thread. */}
          {rfq && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card-2 p-3">
              <div className="min-w-0">
                <Chip className={cn("font-semibold", RFQ_STAGE_CLS[stageNow])}>
                  {RFQ_STAGE_LABEL[stageNow]}
                </Chip>
                <p className="mt-1 text-[11px] text-ink-3">
                  {stageNow === "open"
                    ? "Accept a quotation to award this requirement."
                    : stageNow === "awarded"
                      ? "Awarded — the supplier will start the work."
                      : stageNow === "in_progress"
                        ? "The supplier is working on it."
                        : stageNow === "completed"
                          ? "Delivered — rate the service below."
                          : ""}
                </p>
              </div>
              <button type="button" onClick={() => router.push("/messages")} className={btn("outline", "sm")}>
                <MessageCircle className="size-3.5" /> Messages
              </button>
            </div>
          )}

          {/* Rating — only once the work is done */}
          {stageNow === "completed" && (
            <div className="rounded-xl border border-success/25 bg-success/5 p-3.5">
              <p className="text-[13px] font-extrabold">Rate this service</p>
              <p className="mt-0.5 text-[11.5px] text-ink-3">
                How did {awarded ? people[awarded.fromUserId ?? ""] || "the supplier" : "the supplier"} do?
                This feeds their rating.
              </p>
              <div className="mt-2 flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`${n} star${n === 1 ? "" : "s"}`}
                    onClick={() => setStars(n)}
                    className="p-0.5"
                  >
                    <Star
                      className={cn(
                        "size-6 transition",
                        n <= stars ? "fill-warning text-warning" : "text-ink-3",
                      )}
                    />
                  </button>
                ))}
              </div>
              <textarea
                className="input mt-2 min-h-[64px]"
                placeholder="Quality, communication, on-time delivery…"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <button
                type="button"
                disabled={busy === "rate"}
                onClick={() => void rate()}
                className={btn("primary", "sm", "mt-2 w-full")}
              >
                {busy === "rate" ? <Loader2 className="size-3.5 animate-spin" /> : <Star className="size-3.5" />}
                Submit rating
              </button>
            </div>
          )}

          {/* Quotations */}
          {quotes.length === 0 ? (
            <EmptyState
              icon={FileText}
              compact
              title="No quotations yet"
              description="Suppliers who respond to your requirement will appear here."
            />
          ) : (
            <div className="space-y-2">
              {quotes.map((q) => {
                const name = people[q.fromUserId ?? ""] || "Supplier";
                const isAccepted = q.status === "accepted";
                const isDeclined = q.status === "declined";
                return (
                  <div
                    key={q.id}
                    className={cn(
                      "card p-3.5",
                      isAccepted && "border-success/40 bg-success/[0.04]",
                      isDeclined && "opacity-60",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <Avatar name={name} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="text-[13px] font-bold">{name}</p>
                          <span className="text-[11px] font-medium text-ink-3">{q.ref}</span>
                          {isAccepted && (
                            <Chip className="bg-success/10 font-semibold text-success">Awarded</Chip>
                          )}
                          {isDeclined && (
                            <Chip className="bg-card-2 font-semibold text-ink-3">Declined</Chip>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-ink-2">{q.item}</p>
                        {q.message && (
                          <p className="mt-1 text-[12px] leading-relaxed text-ink-3">{q.message}</p>
                        )}
                        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-2">
                          <span className="text-[15px] font-extrabold tracking-tight">
                            {money(q.total, q.currency)}
                          </span>
                          {q.leadTime && (
                            <span className="text-[11.5px] text-ink-3">Lead time {q.leadTime}</span>
                          )}
                          {q.terms && <span className="text-[11.5px] text-ink-3">{q.terms}</span>}
                        </div>

                        {q.status === "sent" && stageNow === "open" && (
                          <button
                            type="button"
                            disabled={busy === q.id}
                            onClick={() => void award(q)}
                            className={btn("community", "sm", "mt-2.5 w-full")}
                          >
                            {busy === q.id ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="size-3.5" />
                            )}
                            Accept this quotation
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
