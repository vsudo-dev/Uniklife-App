"use client";

import { Clock } from "@/components/ui/icons";
import {
  DAY_KEYS,
  DAY_LABELS,
  currentDayKey,
  formatDayRange,
  hasBusinessHours,
  openStatusChip,
  type BusinessHours,
} from "@/lib/business-hours";
import { cn } from "@/lib/utils";

/**
 * Public-facing weekly schedule — modern card for business profile / contact.
 */
export function BusinessHoursDisplay({
  hours,
  className,
  compact,
}: {
  hours?: BusinessHours | null;
  className?: string;
  /** Single-line chip style for heroes */
  compact?: boolean;
}) {
  const status = openStatusChip(hours);
  const today = currentDayKey();

  if (compact) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold",
          status.open === true && "bg-success/12 text-success",
          status.open === false && "bg-card-2 text-ink-2",
          status.open === null && "bg-warning/10 text-warning",
          className,
        )}
      >
        <span
          className={cn(
            "size-1.5 rounded-full",
            status.open === true && "bg-success animate-pulse",
            status.open === false && "bg-ink-3",
            status.open === null && "bg-warning",
          )}
        />
        {status.title}
        <span className="font-medium opacity-80">· {status.subtitle}</span>
      </span>
    );
  }

  if (!hasBusinessHours(hours) && !hours?.note) {
    return (
      <div className={cn("card p-4", className)}>
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-card-2 text-ink-3">
            <Clock className="size-4" />
          </span>
          <div>
            <p className="text-[13px] font-bold">Business hours</p>
            <p className="text-[12px] text-ink-3">Not published yet</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-card", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Clock className="size-4" />
          </span>
          <div>
            <p className="text-[13px] font-extrabold">Business hours</p>
            <p className="text-[11px] text-ink-3">Local time</p>
          </div>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold",
            status.open === true && "bg-success/12 text-success",
            status.open === false && "bg-card-2 text-ink-2",
            status.open === null && "bg-warning/10 text-warning",
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              status.open === true && "bg-success animate-pulse",
              status.open === false && "bg-ink-3",
              status.open === null && "bg-warning",
            )}
          />
          {status.title}
        </span>
      </div>

      <ul className="divide-y divide-line/70 px-1 py-1">
        {DAY_KEYS.map((key) => {
          const d = hours?.[key];
          const isToday = key === today;
          const closed = !d || d.closed;
          return (
            <li
              key={key}
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-[13px]",
                isToday && "bg-brand/[0.06]",
              )}
            >
              <span
                className={cn(
                  "font-semibold",
                  isToday ? "text-brand" : "text-ink-2",
                )}
              >
                {DAY_LABELS[key]}
                {isToday && (
                  <span className="ml-1.5 text-[10px] font-bold tracking-wide text-brand uppercase">
                    Today
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "tabular-nums font-medium",
                  closed ? "text-ink-3" : "text-ink",
                  isToday && !closed && "font-bold text-ink",
                )}
              >
                {formatDayRange(d)}
              </span>
            </li>
          );
        })}
      </ul>

      {hours?.note ? (
        <div className="border-t border-line bg-card-2/40 px-4 py-2.5 text-[12px] text-ink-2">
          <span className="font-semibold text-ink-3">Note · </span>
          {hours.note}
        </div>
      ) : null}

      <div className="border-t border-line px-4 py-2 text-[11px] text-ink-3">
        {status.subtitle}
      </div>
    </div>
  );
}
