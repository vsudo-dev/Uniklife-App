"use client";

/**
 * The Uniklife journey rail.
 *
 * The obvious build is five circles joined by a line — which is what the old
 * platform did. It answers "which stage" and nothing else: five equal dots give
 * the same visual weight to the first programme and the last, so distance
 * travelled has to be counted rather than seen, and five labelled circles stop
 * fitting somewhere around 360px.
 *
 * This is a five-segment track instead. Earned segments are filled in their own
 * colour, future ones are hairline outlines, and the proportion of solid to
 * hollow *is* the progress — readable before a single label is. The current
 * stage is the only element allowed to be loud: taller, chipped, and carrying a
 * soft glow. Everything else stays quiet so that one thing reads.
 */

import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import {
  JOURNEY_COUNT,
  JOURNEY_STAGES,
  journeyRank,
  journeyStage,
  nextStage,
  type JourneyKey,
} from "@/lib/uniklife";
import { cn } from "@/lib/utils";

export function JourneyRail({
  journey,
  enrolled,
  /** Own profile gets the next-step nudge; other people's profiles do not. */
  self = false,
  onEnrol,
  className,
}: {
  journey: JourneyKey | null;
  enrolled: boolean;
  self?: boolean;
  onEnrol?: () => void;
  className?: string;
}) {
  const rank = journeyRank(journey);
  const current = journeyStage(journey);
  const next = nextStage(journey);

  // Segments wipe in on mount so the rail reads as a climb rather than a static
  // bar. Purely decorative, so it is skipped outright when motion is reduced.
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return setLit(true);
    const t = window.setTimeout(() => setLit(true), 60);
    return () => window.clearTimeout(t);
  }, []);

  // Someone else's profile says nothing when there is nothing to say.
  if (!enrolled && !self) return null;

  if (!enrolled || !current) {
    if (!self) return null;
    return (
      <div className={cn("card flex flex-wrap items-center gap-3 p-4", className)}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Sparkles className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">Enrolled with Uniklife?</p>
          <p className="text-[11px] text-ink-3">Add your stage and it shows on your profile.</p>
        </div>
        {onEnrol ? (
          <button type="button" onClick={onEnrol} className="text-[12px] font-bold text-brand">
            Add stage
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <section className={cn("card p-4", className)} aria-label="Uniklife journey">
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[13px] font-bold tracking-tight">Uniklife journey</h3>
        <p className="font-mono text-[11px] font-semibold tracking-wide text-ink-3 tabular-nums">
          {rank} / {JOURNEY_COUNT}
        </p>
      </header>

      <ol className="flex items-end gap-1.5" role="list">
        {JOURNEY_STAGES.map((stage) => {
          const earned = stage.rank <= rank;
          const isCurrent = stage.rank === rank;
          return (
            <li
              key={stage.key}
              className="min-w-0 flex-1"
              aria-current={isCurrent ? "step" : undefined}
            >
              {/* The chip is the signature: only the stage you have reached
                  gets a solid label, so the eye lands on it first. */}
              <span
                className={cn(
                  "mb-1.5 block truncate text-center font-mono text-[10px] font-bold tracking-wider transition-colors duration-500",
                  isCurrent
                    ? "rounded-md px-1 py-0.5 text-white"
                    : earned
                      ? "text-ink-2"
                      : "text-ink-3/55",
                )}
                style={isCurrent ? { backgroundColor: stage.color } : undefined}
              >
                {stage.code}
              </span>
              <span
                className={cn(
                  "block rounded-full transition-all duration-500 ease-out",
                  isCurrent ? "h-2.5" : "h-1.5",
                  !earned && "border border-line bg-card-2",
                )}
                style={
                  earned
                    ? {
                        backgroundColor: stage.color,
                        opacity: lit ? 1 : 0,
                        transform: lit ? "none" : "scaleX(.4)",
                        transformOrigin: "left",
                        transitionDelay: `${stage.rank * 70}ms`,
                        boxShadow: isCurrent ? `0 2px 12px -2px ${stage.color}` : undefined,
                      }
                    : undefined
                }
              />
            </li>
          );
        })}
      </ol>

      {self && next ? (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-3">
          Next
          <ArrowRight className="size-3" aria-hidden />
          <span className="font-mono font-bold" style={{ color: next.color }}>
            {next.code}
          </span>
        </p>
      ) : null}
      {self && !next ? (
        <p className="mt-3 text-[11px] font-semibold" style={{ color: current.color }}>
          Every stage complete.
        </p>
      ) : null}
    </section>
  );
}

/**
 * The one-line version, for places that already have a name and need a rank
 * beside it — the admin user table, search results, a chat header.
 */
export function JourneyTag({ journey, className }: { journey: JourneyKey | null; className?: string }) {
  const stage = journeyStage(journey);
  if (!stage) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider",
        className,
      )}
      style={{ backgroundColor: `${stage.color}1a`, color: stage.color }}
      title={`Uniklife ${stage.code} — stage ${stage.rank} of ${JOURNEY_COUNT}`}
    >
      {stage.code}
    </span>
  );
}
