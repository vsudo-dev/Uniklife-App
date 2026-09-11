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
 */

import { cn } from "@/lib/utils";
import {
  JOURNEY_STAGES,
  describeAudience,
  dedupeLevels,
  type Audience,
  type JourneyKey,
} from "@/lib/uniklife";

export function AudiencePicker({
  value,
  onChange,
  /** What is being gated — used in the hint line so the copy reads naturally. */
  noun = "course",
  className,
}: {
  value: Audience;
  onChange: (next: Audience) => void;
  noun?: string;
  className?: string;
}) {
  const restricted = value.all === false;
  const selected = new Set(value.levels);

  function toggleLevel(key: JourneyKey) {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onChange({ all: false, levels: dedupeLevels([...next]) });
  }

  return (
    <div className={cn("space-y-2", className)}>
      {/* Everyone / selected levels — a switch, because these are not two more
          items in the same list; one of them ignores the list entirely. */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ all: true, levels: [] })}
          className={cn(
            "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
            !restricted ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
          )}
        >
          Everyone
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({ all: false, levels: dedupeLevels(value.levels) })
          }
          className={cn(
            "rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
            restricted ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
          )}
        >
          Selected levels
        </button>
      </div>

      {restricted && (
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
        {restricted && value.levels.length === 0 ? (
          <span className="font-semibold text-danger">
            No one can see this {noun} — tick at least one level.
          </span>
        ) : (
          <>
            Visible to <b className="text-ink-2">{describeAudience(value)}</b>. Levels are
            exact, not cumulative — tick every level that should see this {noun}.
          </>
        )}
      </p>
    </div>
  );
}
