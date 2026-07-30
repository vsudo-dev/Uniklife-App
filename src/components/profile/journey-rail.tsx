"use client";

/**
 * The Uniklife journey rail.
 *
 * Five programmes as five nodes on a connected track, matching the shape members
 * already know from the old platform: an icon per stage, the connector filling in
 * behind you, and a YOU marker on the one you have reached.
 *
 * What is deliberate rather than inherited:
 *
 *  · The connector between two nodes is a gradient from the previous stage's
 *    colour to the next, so the palette's cool-to-warm climb (slate → blue →
 *    teal → amber → violet) reads as one continuous ascent instead of five
 *    unrelated dots.
 *  · Only the stage reached carries a halo, a ring and the YOU pill. Earned
 *    stages behind it stay solid but flat, and stages ahead are hollow outlines,
 *    so the eye lands on the present before it counts anything.
 *  · Nodes are sized to fit five across at 320px without the labels colliding —
 *    the reason the old rail broke on small phones.
 *
 * Icons are Reicon Filled, the set the rest of the product uses.
 */

import { useEffect, useState } from "react";
import Fire from "reicon-react/icons/Fire";
import GemSparkle from "reicon-react/icons/GemSparkle";
import GraduationCap from "reicon-react/icons/GraduationCap";
import Sparkles from "reicon-react/icons/Sparkles";
import User from "reicon-react/icons/User";
import {
  JOURNEY_COUNT,
  JOURNEY_STAGES,
  journeyRank,
  journeyStage,
  nextStage,
  type JourneyKey,
} from "@/lib/uniklife";
import { cn } from "@/lib/utils";

/** Kept beside the component, not in the shared lib: the icon set differs per platform. */
const STAGE_ICON: Record<JourneyKey, typeof Fire> = {
  boss: User,
  ubm: GemSparkle,
  msgb: Sparkles,
  sip: Fire,
  vkm: GraduationCap,
};

export function JourneyRail({
  journey,
  enrolled,
  /** Own profile gets the YOU marker, the next-step nudge and the enrol prompt. */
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

  // The track fills in on mount so the rail reads as a climb rather than a
  // static picture. Decorative only, so reduced motion skips straight to done.
  const [lit, setLit] = useState(false);
  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return setLit(true);
    const t = window.setTimeout(() => setLit(true), 80);
    return () => window.clearTimeout(t);
  }, []);

  // Someone else's profile says nothing when there is nothing to say.
  if (!enrolled && !self) return null;

  if (!enrolled || !current) {
    if (!self) return null;
    return (
      <div className={cn("card flex flex-wrap items-center gap-3 p-4", className)}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <Sparkles size={18} weight="Filled" />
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
    <section className={cn("card px-3 pt-5 pb-4 sm:px-5", className)} aria-label="Uniklife journey">
      <header className="mb-4 flex items-baseline justify-between gap-3 px-1">
        <h3 className="text-[13px] font-bold tracking-tight">Uniklife journey</h3>
        <p className="text-[11px] font-semibold text-ink-3 tabular-nums">
          Stage {rank} of {JOURNEY_COUNT}
        </p>
      </header>

      <ol className="flex items-start" role="list">
        {JOURNEY_STAGES.map((stage, i) => {
          const Icon = STAGE_ICON[stage.key];
          const earned = stage.rank <= rank;
          const isCurrent = stage.rank === rank;
          const prev = JOURNEY_STAGES[i - 1];
          return (
            <li
              key={stage.key}
              className="relative flex min-w-0 flex-1 flex-col items-center"
              aria-current={isCurrent ? "step" : undefined}
            >
              {/* Connector into this node, drawn from the previous node's centre.
                  Sits behind the circles and is vertically centred on them. */}
              {prev ? (
                <span
                  aria-hidden
                  // Centred on the 50px slot below (25 − 3/2), so it meets every
                  // node at its middle whatever size that node is.
                  className="absolute top-[23.5px] right-1/2 h-[3px] w-full rounded-full transition-all duration-700 ease-out"
                  style={{
                    background: earned
                      ? `linear-gradient(90deg, ${prev.color}, ${stage.color})`
                      : "var(--line)",
                    transformOrigin: "left",
                    transform: lit || !earned ? "none" : "scaleX(0)",
                    transitionDelay: `${i * 90}ms`,
                  }}
                />
              ) : null}

              {/* YOU marker — own profile only. Somebody else's page does not
                  need to be told which of the two of you it belongs to. */}
              {isCurrent && self ? (
                <span
                  className="absolute -top-2.5 z-[2] rounded-full px-1.5 py-px text-[9px] font-bold tracking-wider text-white shadow-soft"
                  style={{ backgroundColor: stage.color }}
                >
                  YOU
                </span>
              ) : null}

              {/* A fixed 50px slot, contents centred. Sizing the slot rather than
                  the circle keeps every label on one line no matter which node is
                  enlarged, and gives the halo somewhere to sit without pushing
                  the row taller. */}
              <span className="relative z-[1] flex h-[50px] items-center justify-center">
                <span
                  className={cn(
                    "flex items-center justify-center rounded-full transition-all duration-500",
                    isCurrent ? "size-[42px]" : "size-[34px]",
                  )}
                  style={
                    earned
                      ? {
                          backgroundColor: stage.color,
                          color: "#fff",
                          boxShadow: isCurrent
                            ? `0 0 0 4px color-mix(in srgb, ${stage.color} 22%, transparent), 0 6px 16px -4px ${stage.color}`
                            : undefined,
                          opacity: lit ? 1 : 0,
                          transform: lit ? "none" : "scale(.6)",
                          transitionDelay: `${i * 90}ms`,
                        }
                      : {
                          backgroundColor: "var(--card-2)",
                          color: "var(--ink-3)",
                          border: "1px solid var(--line)",
                        }
                  }
                >
                  <Icon size={isCurrent ? 20 : 16} weight="Filled" color="currentColor" />
                </span>
              </span>

              <span
                className={cn(
                  "mt-2 block max-w-full truncate px-0.5 text-[10px] font-bold tracking-wider transition-colors duration-500 sm:text-[11px]",
                  !earned && "text-ink-3/60",
                )}
                style={earned ? { color: stage.color } : undefined}
              >
                {stage.code}
              </span>
            </li>
          );
        })}
      </ol>

      {self && next ? (
        <p className="mt-3 border-t border-line pt-3 text-center text-[11px] text-ink-3">
          Next up{" "}
          <span className="font-bold" style={{ color: next.color }}>
            {next.code}
          </span>
        </p>
      ) : null}
      {self && !next ? (
        <p
          className="mt-3 border-t border-line pt-3 text-center text-[11px] font-semibold"
          style={{ color: current.color }}
        >
          Every stage complete.
        </p>
      ) : null}
    </section>
  );
}

/** A stage's icon on its own — for pickers and anywhere the rail is overkill. */
export function JourneyIcon({
  journey,
  size = 14,
  color,
}: {
  journey: JourneyKey;
  size?: number;
  color?: string;
}) {
  const Icon = STAGE_ICON[journey];
  return <Icon size={size} weight="Filled" color={color ?? "currentColor"} />;
}

/**
 * The one-line version, for places that already have a name and need a rank
 * beside it — the admin user table, search results, a chat header.
 */
export function JourneyTag({ journey, className }: { journey: JourneyKey | null; className?: string }) {
  const stage = journeyStage(journey);
  if (!stage) return null;
  const Icon = STAGE_ICON[stage.key];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wider",
        className,
      )}
      style={{ backgroundColor: `${stage.color}1a`, color: stage.color }}
      title={`Uniklife ${stage.code} — stage ${stage.rank} of ${JOURNEY_COUNT}`}
    >
      <Icon size={11} weight="Filled" color="currentColor" />
      {stage.code}
    </span>
  );
}
