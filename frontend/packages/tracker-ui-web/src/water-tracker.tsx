"use client";

import { useWater } from "@uniklife/tracker-data";
import { Button } from "./primitives";

/**
 * Tap a glass to set the count to that glass; the difference is logged as one
 * event. Several glasses at once is fine — there are no timing checks, which
 * is the behaviour VKM settled on.
 */
export function WaterTracker({ day }: { day?: number }) {
  const { glasses, goal, log, loading } = useWater(day);
  const total = Math.max(goal, glasses);
  return (
    <div className="tk-col">
      <div className="tk-between">
        <span className="tk-muted">
          {glasses} of {goal} glasses
        </span>
        <div className="tk-row">
          <Button size="sm" disabled={loading || glasses === 0} onClick={() => log(-1)}>
            −1
          </Button>
          <Button size="sm" variant="primary" disabled={loading} onClick={() => log(1)}>
            +1
          </Button>
        </div>
      </div>
      <div className="tk-water" role="group" aria-label="Glasses">
        {Array.from({ length: total }, (_, i) => (
          <button
            key={i}
            type="button"
            className="tk-glass"
            data-on={i < glasses}
            aria-label={`${i + 1} glasses`}
            onClick={() => {
              const target = i + 1 === glasses ? i : i + 1;
              const delta = target - glasses;
              if (delta !== 0) void log(delta);
            }}
          />
        ))}
      </div>
    </div>
  );
}
