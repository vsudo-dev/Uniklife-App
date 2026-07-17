"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Loader2,
  MessageSquareQuote,
  Star,
  ThumbsUp,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import {
  computeBreakdown,
  emptyBreakdown,
  fetchBusinessReviews,
  formatReviewDate,
  submitBusinessReview,
  type BusinessReview,
  type RatingBreakdown,
} from "@/lib/business-reviews";
import { toast, useStore } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

/**
 * Platform ratings for a business — IndiaMART / Justdial style.
 * Writes to public.reviews; businesses.rating / review_count update via DB trigger.
 */
export function BusinessReviewsPanel({
  businessId,
  businessName,
  isOwn,
  seedAverage = 0,
  seedCount = 0,
  onStatsChange,
}: {
  businessId: string;
  businessName: string;
  isOwn?: boolean;
  seedAverage?: number;
  seedCount?: number;
  onStatsChange?: (avg: number, count: number) => void;
}) {
  const authUser = useStore((s) => s.authUser);
  const [reviews, setReviews] = useState<BusinessReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const { reviews: rows, error } = await fetchBusinessReviews(businessId);
    if (error) toast(error, "danger");
    setReviews(rows);
    setLoading(false);
    const br = computeBreakdown(rows);
    if (br.count > 0) onStatsChange?.(br.average, br.count);
    else if (seedCount > 0) onStatsChange?.(seedAverage, seedCount);
  }, [businessId, onStatsChange, seedAverage, seedCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !/^[0-9a-f-]{36}$/i.test(businessId)) return;
    const ch = client
      .channel(`biz-reviews-${businessId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "reviews",
          filter: `subject_id=eq.${businessId}`,
        },
        () => {
          void load();
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(ch);
    };
  }, [businessId, load]);

  const breakdown: RatingBreakdown = useMemo(() => {
    const live = computeBreakdown(reviews);
    if (live.count > 0) return live;
    if (seedCount > 0) {
      return { average: seedAverage, count: seedCount, dist: [0, 0, 0, 0, 0] };
    }
    return emptyBreakdown();
  }, [reviews, seedAverage, seedCount]);

  const myReview = reviews.find((r) => r.authorId === authUser?.id);

  async function submit() {
    if (!authUser) {
      toast("Sign in to rate this business", "info");
      return;
    }
    if (isOwn) {
      toast("You can’t rate your own business", "info");
      return;
    }
    setBusy(true);
    const { review, error } = await submitBusinessReview({
      businessId,
      rating,
      body,
    });
    setBusy(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    if (review) {
      setReviews((list) => {
        const rest = list.filter((r) => r.authorId !== review.authorId);
        return [review, ...rest];
      });
      setBody("");
      toast(myReview ? "Your rating was updated" : "Thanks — your rating is live", "success");
      const next = computeBreakdown(
        [review, ...reviews.filter((r) => r.authorId !== review.authorId)],
      );
      onStatsChange?.(next.average, next.count);
    }
  }

  const distPct = (i: number) =>
    breakdown.count ? Math.round((breakdown.dist[i] / breakdown.count) * 100) : 0;

  return (
    <div className="space-y-3">
      {/* Summary — Justdial / IndiaMART style */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-5">
          <div className="text-center">
            <p className="text-4xl font-extrabold tabular-nums">
              {breakdown.count ? breakdown.average.toFixed(1) : "—"}
            </p>
            <div className="mt-1 flex justify-center gap-0.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={cn(
                    "size-3.5",
                    breakdown.count && i < Math.round(breakdown.average)
                      ? "fill-warning text-warning"
                      : "text-ink-3",
                  )}
                />
              ))}
            </div>
            <p className="mt-1 text-[11px] font-semibold text-ink-3">
              {breakdown.count
                ? `${breakdown.count} platform review${breakdown.count === 1 ? "" : "s"}`
                : "No platform reviews yet"}
            </p>
            <p className="mt-0.5 text-[10px] text-ink-3">Rated on Unikbiz</p>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            {breakdown.dist.map((n, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-3 text-[11px] font-semibold text-ink-3">{5 - i}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-card-2">
                  <span
                    className="block h-full rounded-full bg-warning transition-all"
                    style={{ width: `${distPct(i)}%` }}
                  />
                </span>
                <span className="w-8 text-right text-[10px] tabular-nums text-ink-3">{n}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-2">
          <ThumbsUp className="mr-1 inline size-3.5 text-success" />
          Ratings come only from Unikbiz members who used or contacted this business — not paid
          placements.
        </p>
      </div>

      {/* Write review */}
      {!isOwn && (
        <div className="card space-y-3 p-4">
          <p className="text-sm font-bold">
            {myReview ? "Update your rating" : `Rate ${businessName}`}
          </p>
          {!authUser ? (
            <p className="text-[13px] text-ink-3">Sign in to leave a verified platform review.</p>
          ) : (
            <>
              <div className="flex items-center gap-1">
                {Array.from({ length: 5 }).map((_, i) => {
                  const v = i + 1;
                  const on = (hover || rating) >= v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onMouseEnter={() => setHover(v)}
                      onMouseLeave={() => setHover(0)}
                      onClick={() => setRating(v)}
                      className="p-0.5"
                      aria-label={`${v} stars`}
                    >
                      <Star
                        className={cn(
                          "size-7 transition",
                          on ? "fill-warning text-warning" : "text-ink-3",
                        )}
                      />
                    </button>
                  );
                })}
                <span className="ml-2 text-[12px] font-semibold text-ink-2">{rating}/5</span>
              </div>
              <textarea
                className="input min-h-20 resize-y text-[13px]"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Share quality, response time, delivery, pricing honesty…"
                maxLength={1000}
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void submit()}
                className={btn("primary", "sm")}
              >
                {busy ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <MessageSquareQuote className="size-3.5" />
                )}
                {myReview ? "Update review" : "Submit review"}
              </button>
            </>
          )}
        </div>
      )}

      {/* Review list */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Loading reviews…
        </div>
      ) : reviews.length === 0 ? (
        <div className="card p-8 text-center text-[13px] text-ink-3">
          Be the first to leave a verified Unikbiz review for {businessName}.
        </div>
      ) : (
        reviews.map((r) => (
          <div key={r.id} className="card p-4">
            <div className="flex items-start gap-3">
              <Avatar name={r.authorName} src={r.authorAvatar} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-bold">{r.authorName}</p>
                    <p className="text-[11px] text-ink-3">
                      {[r.authorCompany, r.authorCity].filter(Boolean).join(" · ") || "Unikbiz member"}
                    </p>
                  </div>
                  <span className="text-[11px] text-ink-3">{formatReviewDate(r.createdAt)}</span>
                </div>
                <div className="mt-1.5 flex gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        "size-3.5",
                        i < r.rating ? "fill-warning text-warning" : "text-ink-3",
                      )}
                    />
                  ))}
                </div>
                {r.body ? (
                  <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{r.body}</p>
                ) : (
                  <p className="mt-2 text-[12px] italic text-ink-3">Rated {r.rating}/5</p>
                )}
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
