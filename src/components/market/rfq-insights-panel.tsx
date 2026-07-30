"use client";

/**
 * RFQ insights — measured figures, then a clearly-labelled AI read of them.
 *
 * The two halves are kept visibly separate because they have different
 * reliability: the metric grid is computed from the user's own RFQs and quotes and
 * is always correct, while the AI section is an opinion. Mixing them would let a
 * model's guess borrow the credibility of a real figure.
 *
 * Collapsed by default. It costs an AI call, so it opens on demand rather than on
 * every visit to the studio.
 */

import { useCallback, useState } from "react";
import { ChevronDown, Loader2, Sparkles, TriangleAlert } from "lucide-react";
import { btn } from "@/components/ui/button";
import { loadRfqInsights, type RfqInsights, type RfqMetric } from "@/lib/rfq-insights";
import type { QuoteWithRfq, Rfq } from "@/lib/rfq";
import { cn } from "@/lib/utils";

export function RfqInsightsPanel({
  rfqs,
  quotes,
}: {
  rfqs: Rfq[];
  quotes: QuoteWithRfq[];
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RfqInsights | null>(null);
  const [loading, setLoading] = useState(false);

  const run = useCallback(async () => {
    setLoading(true);
    const res = await loadRfqInsights(rfqs, quotes);
    setData(res);
    setLoading(false);
  }, [rfqs, quotes]);

  function toggle() {
    const next = !open;
    setOpen(next);
    // Fetch on first open only; the Re-analyse button handles refreshes.
    if (next && !data && !loading) void run();
  }

  const nothingToAnalyse = rfqs.length === 0 && quotes.length === 0;
  if (nothingToAnalyse) return null;

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 p-3 text-left transition hover:bg-card-2/50"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ai/10">
          <Sparkles className="size-4 text-ai" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold">Quoting insights</span>
          <span className="block truncate text-[11.5px] text-ink-3">
            Your win rate, what buyers said, and where deals are being lost
          </span>
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-ink-3 transition", open && "rotate-180")}
        />
      </button>

      {open && (
        <div className="border-t border-line p-3">
          {loading && !data ? (
            <div className="flex items-center gap-2 py-6 text-[13px] text-ink-3">
              <Loader2 className="size-4 animate-spin" /> Reading your quotations…
            </div>
          ) : !data ? (
            <p className="py-4 text-[13px] text-ink-3">Couldn’t read your quotations.</p>
          ) : (
            <>
              {/* Half 1 — measured */}
              <p className="text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">
                Measured
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {data.metrics.map((m) => (
                  <MetricCell key={m.key} metric={m} />
                ))}
              </div>

              {/* The actionable part: what buyers actually said. */}
              {data.declineThemes.length > 0 && (
                <>
                  <p className="mt-4 text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">
                    Why quotes were declined
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {data.declineThemes.map((t) => (
                      <li
                        key={t.reason}
                        className="flex items-start gap-2 rounded-lg bg-card-2/60 p-2.5"
                      >
                        <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                        <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-ink-2">
                          {t.reason}
                        </span>
                        {t.count > 1 && (
                          <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-extrabold text-warning">
                            ×{t.count}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {/* Half 2 — AI. Which vendor and model answered is an operational
                  detail that belongs in Admin → AI, not on a member's screen:
                  it tells them nothing they can act on and dates the product
                  the moment the provider changes. */}
              <div className="mt-4 flex items-end justify-between">
                <p className="text-[10px] font-extrabold tracking-wide text-ink-3 uppercase">
                  AI assessment
                </p>
              </div>
              {data.aiOffline ? (
                <p className="mt-1 text-[12px] leading-relaxed text-ink-3 italic">
                  Unik AI is unreachable, so there is no model assessment — the
                  figures above are unaffected.
                </p>
              ) : data.analysis.length === 0 ? (
                <p className="mt-1 text-[12px] text-ink-3 italic">No assessment returned.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {data.analysis.map((line, i) => (
                    <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-ink-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ai" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                onClick={() => void run()}
                disabled={loading}
                className={cn(btn("outline", "sm"), "mt-3")}
              >
                {loading ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Re-analyse
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MetricCell({ metric }: { metric: RfqMetric }) {
  const dot =
    metric.tone === "good"
      ? "bg-success"
      : metric.tone === "warn"
        ? "bg-warning"
        : "bg-ink-3";
  return (
    <div className="rounded-xl border border-line bg-card-2/40 p-2.5">
      <div className="flex items-center gap-1.5">
        <span className={cn("size-1.5 rounded-full", dot)} />
        <span className="truncate text-[10.5px] font-bold text-ink-3">{metric.label}</span>
      </div>
      <p className="mt-1 truncate text-[16px] font-extrabold tracking-tight">
        {metric.value}
      </p>
      {metric.hint && (
        <p className="mt-0.5 text-[10.5px] leading-snug text-ink-3">{metric.hint}</p>
      )}
    </div>
  );
}
