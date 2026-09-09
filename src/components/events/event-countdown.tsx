"use client";

import { useEffect, useState } from "react";
import { Clock, Radio } from "@/components/ui/icons";
import {
  getEventCountdown,
  type EventCountdownState,
} from "@/lib/events";
import { cn } from "@/lib/utils";

function useCountdown(startsAt?: string | null, tickMs = 1000): EventCountdownState {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (typeof window === "undefined") return;
    // Align to next second for smoother display
    const first = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(50, 1000 - (Date.now() % 1000)),
    );
    const id = window.setInterval(() => setNow(Date.now()), tickMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [tickMs, startsAt]);

  try {
    return getEventCountdown(startsAt, now);
  } catch {
    return getEventCountdown(null, now);
  }
}

/**
 * Full countdown block for event detail — units + status.
 */
export function EventCountdown({
  startsAt,
  className,
}: {
  startsAt?: string | null;
  className?: string;
}) {
  const c = useCountdown(startsAt, 1000);

  if (c.status === "tba") {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-2xl border border-line bg-card-2/60 px-3.5 py-3",
          className,
        )}
      >
        <Clock className="size-4 shrink-0 text-ink-3" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Countdown</p>
          <p className="text-[13px] font-semibold text-ink-2">Date to be announced</p>
        </div>
      </div>
    );
  }

  if (c.status === "live") {
    return (
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-2xl border border-success/25 bg-success/8 px-3.5 py-3",
          className,
        )}
      >
        <span className="flex size-9 items-center justify-center rounded-xl bg-success/15 text-success">
          <Radio className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-success uppercase">Live</p>
          <p className="text-[13px] font-extrabold text-ink">Happening now</p>
        </div>
        <span className="ml-auto size-2 animate-pulse rounded-full bg-success" />
      </div>
    );
  }

  if (c.status === "ended") {
    return (
      <div
        className={cn(
          "flex items-center gap-2.5 rounded-2xl border border-line bg-card-2/50 px-3.5 py-3",
          className,
        )}
      >
        <Clock className="size-4 shrink-0 text-ink-3" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Countdown</p>
          <p className="text-[13px] font-semibold text-ink-2">This event has ended</p>
        </div>
      </div>
    );
  }

  const units = [
    { k: "Days", v: c.days },
    { k: "Hours", v: c.hours },
    { k: "Mins", v: c.minutes },
    { k: "Secs", v: c.seconds },
  ];

  return (
    <div
      className={cn(
        "rounded-2xl border border-events/20 bg-events/[0.05] px-3.5 py-3 sm:px-4",
        className,
      )}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold tracking-wide text-events uppercase">
          Time remaining
        </p>
        <p className="text-[11px] font-semibold text-ink-3">{c.headline}</p>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {units.map((u) => (
          <div
            key={u.k}
            className="rounded-xl border border-line/80 bg-card px-1.5 py-2 text-center shadow-soft"
          >
            <p className="text-[18px] font-extrabold tabular-nums leading-none tracking-tight text-ink sm:text-[20px]">
              {String(u.v).padStart(2, "0")}
            </p>
            <p className="mt-1 text-[9px] font-bold tracking-wide text-ink-3 uppercase">{u.k}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Compact chip for event cards / lists.
 */
export function EventCountdownChip({
  startsAt,
  className,
}: {
  startsAt?: string | null;
  className?: string;
}) {
  // Cards: 1s is fine; keeps labels fresh without heavy work
  const c = useCountdown(startsAt, 1000);

  const tone =
    c.status === "live"
      ? "border-success/30 bg-success/10 text-success"
      : c.status === "ended"
        ? "border-line bg-card-2 text-ink-3"
        : c.status === "tba"
          ? "border-line bg-bg text-ink-3"
          : "border-events/25 bg-events/10 text-events";

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums",
        tone,
        className,
      )}
      title={c.headline}
    >
      {c.status === "live" ? (
        <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-success" />
      ) : (
        <Clock className="size-3 shrink-0 opacity-80" strokeWidth={2.2} />
      )}
      <span className="truncate">{c.label}</span>
    </span>
  );
}
