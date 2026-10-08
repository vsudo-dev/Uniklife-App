"use client";

/**
 * Who is this for? — the one control that sets a member-level audience.
 *
 * Courses, events and feed posts all gate the same way, so they all edit it the
 * same way. An admin who has learned this control once has learned all three,
 * and a rule change lands in one file rather than three.
 *
 * The shape it edits is deliberately two things, not one: an "Everyone" switch
 * and a set of levels. See `Audience` in `src/lib/uniklife.ts` for why an empty
 * array cannot stand in for "open to all".
 *
 * Three modes, one stored shape. "This level & above" writes the same exact set
 * of levels that ticking them by hand would — it is a way of saying a common
 * intent in one click, not a fourth column in the database. Nothing downstream
 * knows the difference, so `audience_allows()` in Postgres and `audienceAllows`
 * in both apps stay exactly as they are.
 */

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  JOURNEY_STAGES,
  cumulativeBase,
  describeAudience,
  dedupeLevels,
  levelsFromBase,
  type Audience,
  type JourneyKey,
} from "@/lib/uniklife";

type Mode = "all" | "from" | "exact" | "none";

/** Which mode does a stored audience look like? Drives the initial tab only. */
function modeOf(value: Audience): Mode {
  if (value.all !== false) return "all";
  return cumulativeBase(value.levels) ? "from" : "exact";
}

export function AudiencePicker({
  value,
  onChange,
  /** What is being gated — used in the hint line so the copy reads naturally. */
  noun = "course",
  className,
  noOne,
  onNoOneChange,
}: {
  value: Audience;
  onChange: (next: Audience) => void;
  noun?: string;
  className?: string;
  /** Explicit "No one" (courses, 0282). Only offered when onNoOneChange is passed. */
  noOne?: boolean;
  onNoOneChange?: (next: boolean) => void;
}) {
  /**
   * The mode is local state, not derived on every render.
   *
   * Derived, it would fight the admin: in "This level & above", clicking BOSS
   * writes all five levels, which `modeOf` would then read back as "Everyone"
   * and the tab would jump out from under the cursor. It starts from what was
   * stored and then stays where it was put.
   */
  const [mode, setMode] = useState<Mode>(() => (noOne ? "none" : modeOf(value)));
  const selected = new Set(value.levels);
  const base = cumulativeBase(value.levels);

  /**
   * Anything we wrote, so an external change can be told apart from our own.
   *
   * The editor is reused across courses — it loads the next one into the same
   * mounted picker — so the mode has to follow a value that arrived from
   * outside, or editing a second course starts on the first one's tab.
   */
  const mine = useRef<Audience | null>(null);
  useEffect(() => {
    if (value !== mine.current) setMode(noOne ? "none" : modeOf(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => {
    if (noOne) setMode("none");
    else setMode((m) => (m === "none" ? modeOf(value) : m));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noOne]);

  function emit(next: Audience) {
    mine.current = next;
    onChange(next);
  }

  function pick(next: Mode) {
    setMode(next);
    if (next === "none") {
      onNoOneChange?.(true);
      return;
    }
    if (noOne) onNoOneChange?.(false);
    if (next === "all") emit({ all: true, levels: [] });
    // Switching between the two restricted modes keeps whatever was ticked —
    // an admin narrowing "UBM and above" by hand should not start from blank.
    else emit({ all: false, levels: dedupeLevels(value.levels) });
  }

  function toggleLevel(key: JourneyKey) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    emit({ all: false, levels: dedupeLevels([...next]) });
  }

  const MODES: { id: Mode; label: string }[] = [
    // Course rule mode (onNoOneChange passed): this control describes the LEVEL rule only.
    { id: "all", label: onNoOneChange ? "Any level" : "Everyone" },
    { id: "from", label: "This level & above" },
    { id: "exact", label: "Selected levels" },
    ...(onNoOneChange ? [{ id: "none" as Mode, label: "No one" }] : []),
  ];

  return (
    <div className={cn("space-y-2", className)}>
      {/* A switch, not three more items in the same list: "Everyone" ignores
          the level row entirely, and the other two fill it differently. */}
      <div className="flex flex-wrap gap-1.5">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => pick(m.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
              mode === m.id ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === "from" && (
        <div className="flex flex-wrap gap-1.5">
          {JOURNEY_STAGES.map((stage) => {
            // The chosen base is solid; everything it carries with it is shown
            // included but muted, so "and above" is visible rather than implied.
            const isBase = base === stage.key;
            const included = selected.has(stage.key);
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => emit({ all: false, levels: levelsFromBase(stage.key) })}
                aria-pressed={isBase}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
                  isBase
                    ? "border-transparent text-white"
                    : included
                      ? "border-transparent text-white/90"
                      : "border-line bg-card-2 text-ink-2 hover:text-ink",
                )}
                style={
                  isBase
                    ? { backgroundColor: stage.color }
                    : included
                      ? { backgroundColor: `${stage.color}66` }
                      : undefined
                }
              >
                {stage.code}
                {isBase ? " +" : ""}
              </button>
            );
          })}
        </div>
      )}

      {mode === "exact" && (
        <div className="flex flex-wrap gap-1.5">
          {JOURNEY_STAGES.map((stage) => {
            const on = selected.has(stage.key);
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => toggleLevel(stage.key)}
                aria-pressed={on}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
                  on
                    ? "border-transparent text-white"
                    : "border-line bg-card-2 text-ink-2 hover:text-ink",
                )}
                style={on ? { backgroundColor: stage.color } : undefined}
              >
                {stage.code}
              </button>
            );
          })}
        </div>
      )}

      {/* The summary is the safety net: "No one" is the only way an admin finds
          out they have restricted something and then ticked nothing. */}
      <p className="text-[11px] text-ink-3">
        {mode === "none" ? (
          <>
            <b className="text-ink-2">No level</b> gets it — only a special programme (below) can open this {noun}.
          </>
        ) : onNoOneChange && mode !== "all" && value.levels.length === 0 ? (
          <span className="font-semibold text-danger">No level ticked, so nobody gets it. Tick at least one level.</span>
        ) : onNoOneChange ? (
          mode === "all" ? (
            <>Any level — every level can get it.</>
          ) : (
            <>
              Only <b className="text-ink-2">{describeAudience(value)}</b>.{" "}
              {mode === "from" ? "Every level above the one picked is included." : "Only the ticked levels."}
            </>
          )
        ) : mode !== "all" && value.levels.length === 0 ? (
          <span className="font-semibold text-danger">
            No one can see this {noun} — pick at least one level.
          </span>
        ) : (
          <>
            Visible to <b className="text-ink-2">{describeAudience(value)}</b>.{" "}
            {mode === "from"
              ? `Pick the lowest level that should see this ${noun} — every level above it is included.`
              : mode === "exact"
                ? `Levels are exact here — tick every level that should see this ${noun}.`
                : `Every member sees this ${noun}, whatever their level.`}
          </>
        )}
      </p>
    </div>
  );
}
