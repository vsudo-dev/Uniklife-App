"use client";

import { useMemo } from "react";
import { Check, Clock, Copy, Moon, Sparkles, Sun } from "@/components/ui/icons";
import {
  DAY_KEYS,
  DAY_LABELS,
  HOURS_PRESETS,
  currentDayKey,
  formatDayRange,
  openStatusChip,
  type BusinessHours,
  type DayHours,
  type DayKey,
} from "@/lib/business-hours";
import { cn } from "@/lib/utils";

const TIME_OPTIONS: string[] = (() => {
  const out: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      out.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }
  // Include common close time
  if (!out.includes("23:59")) out.push("23:59");
  return out;
})();

function timeLabel(hm: string): string {
  if (!/^\d{1,2}:\d{2}$/.test(hm)) return hm;
  const [hRaw, m] = hm.split(":").map(Number);
  const period = hRaw >= 12 ? "PM" : "AM";
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

export function BusinessHoursEditor({
  value,
  onChange,
}: {
  value: BusinessHours;
  onChange: (next: BusinessHours) => void;
}) {
  const today = currentDayKey();
  const status = useMemo(() => openStatusChip(value), [value]);

  function setDay(key: DayKey, patch: Partial<DayHours>) {
    onChange({
      ...value,
      [key]: { ...value[key], ...patch },
    });
  }

  function setOpen(key: DayKey, open: boolean) {
    if (open) {
      setDay(key, {
        closed: false,
        open: value[key].open && value[key].open !== "00:00" ? value[key].open : "09:00",
        close: value[key].close && value[key].close !== "00:00" ? value[key].close : "18:00",
      });
    } else {
      setDay(key, { closed: true });
    }
  }

  function copyMonToWeekdays() {
    const mon = value.mon;
    const next = { ...value };
    for (const k of ["tue", "wed", "thu", "fri"] as DayKey[]) {
      next[k] = { ...mon };
    }
    onChange(next);
  }

  function copyMonToAll() {
    const mon = value.mon;
    const next = { ...value };
    for (const k of DAY_KEYS) {
      if (k === "mon") continue;
      next[k] = { ...mon };
    }
    onChange(next);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
      {/* Header */}
      <div className="border-b border-line bg-gradient-to-r from-brand/8 via-analytics/5 to-transparent px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[14px] font-extrabold tracking-tight">
              <span className="flex size-8 items-center justify-center rounded-xl bg-brand/12 text-brand">
                <Clock className="size-4" />
              </span>
              Business hours
            </p>
            <p className="mt-1 text-[12px] text-ink-3">
              Public schedule visitors see · powers “Open now” on map & profile
            </p>
          </div>
          <div
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] font-bold",
              status.open === true && "bg-success/12 text-success",
              status.open === false && "bg-card-2 text-ink-2",
              status.open === null && "bg-warning/12 text-warning",
            )}
          >
            <span
              className={cn(
                "size-2 rounded-full",
                status.open === true && "bg-success animate-pulse",
                status.open === false && "bg-ink-3",
                status.open === null && "bg-warning",
              )}
            />
            <span>{status.title}</span>
            <span className="font-medium text-ink-3">· {status.subtitle}</span>
          </div>
        </div>

        {/* Presets */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {HOURS_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.desc}
              onClick={() => onChange({ ...p.apply(), note: value.note })}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-[11px] font-semibold text-ink-2 transition hover:border-brand/30 hover:bg-brand/5 hover:text-brand"
            >
              <Sparkles className="size-3 opacity-70" />
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={copyMonToWeekdays}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-[11px] font-semibold text-ink-2 transition hover:border-brand/30 hover:bg-brand/5 hover:text-brand"
          >
            <Copy className="size-3 opacity-70" /> Mon → weekdays
          </button>
          <button
            type="button"
            onClick={copyMonToAll}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-[11px] font-semibold text-ink-2 transition hover:border-brand/30 hover:bg-brand/5 hover:text-brand"
          >
            <Copy className="size-3 opacity-70" /> Mon → all
          </button>
        </div>
      </div>

      {/* Days */}
      <div className="divide-y divide-line/80">
        {DAY_KEYS.map((key) => {
          const d = value[key];
          const isOpen = !d.closed;
          const isToday = key === today;
          return (
            <div
              key={key}
              className={cn(
                "flex flex-col gap-2.5 px-4 py-3 transition sm:flex-row sm:items-center sm:gap-4 sm:px-5",
                isToday && "bg-brand/[0.04]",
                !isOpen && "bg-card-2/30",
              )}
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="w-[5.5rem] shrink-0">
                  <p className={cn("text-[13px] font-bold", isToday && "text-brand")}>
                    {DAY_LABELS[key]}
                  </p>
                  {isToday && (
                    <p className="text-[10px] font-semibold tracking-wide text-brand uppercase">Today</p>
                  )}
                </div>

                {/* Open / Closed segmented control */}
                <div className="inline-flex rounded-full bg-card-2 p-0.5">
                  <button
                    type="button"
                    onClick={() => setOpen(key, true)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                      isOpen ? "bg-success text-white shadow-soft" : "text-ink-3 hover:text-ink-2",
                    )}
                  >
                    <Sun className="size-3" /> Open
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpen(key, false)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                      !isOpen ? "bg-ink-2 text-white shadow-soft" : "text-ink-3 hover:text-ink-2",
                    )}
                  >
                    <Moon className="size-3" /> Closed
                  </button>
                </div>
              </div>

              {isOpen ? (
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <TimeSelect
                    value={d.open}
                    onChange={(open) => setDay(key, { open })}
                    ariaLabel={`${DAY_LABELS[key]} opens`}
                  />
                  <span className="text-[11px] font-semibold text-ink-3">to</span>
                  <TimeSelect
                    value={d.close}
                    onChange={(close) => setDay(key, { close })}
                    ariaLabel={`${DAY_LABELS[key]} closes`}
                  />
                  <span className="hidden text-[11px] text-ink-3 sm:inline">
                    {formatDayRange(d)}
                  </span>
                </div>
              ) : (
                <p className="text-[12px] font-medium text-ink-3 sm:ml-auto">Closed all day</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Note */}
      <div className="border-t border-line px-4 py-3.5 sm:px-5">
        <label className="block text-[11px] font-bold tracking-wide text-ink-3 uppercase">
          Public note <span className="font-medium normal-case">(optional)</span>
        </label>
        <input
          className="input mt-1.5 w-full text-[13px]"
          value={value.note || ""}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder="e.g. Closed on public holidays · By appointment after 6 PM"
        />
        <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-3">
          <Check className="size-3 text-success" />
          Saves with your business profile · visible on the public page
        </p>
      </div>
    </div>
  );
}

function TimeSelect({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
}) {
  // Ensure current value is in options (custom times)
  const options = TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [value, ...TIME_OPTIONS].sort();
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-9 min-w-[7.25rem] appearance-none rounded-xl border border-line bg-card px-2.5 pr-7",
        "text-[12px] font-semibold text-ink outline-none transition",
        "hover:border-brand/30 focus:border-brand/40 focus:ring-2 focus:ring-brand/15",
        "bg-[length:12px] bg-[right_0.55rem_center] bg-no-repeat",
        "bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2212%22%20height%3D%2212%22%20fill%3D%22none%22%20stroke%3D%22%23666%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m2%204%204%204%204-4%22/%3E%3C/svg%3E')]",
      )}
    >
      {options.map((t) => (
        <option key={t} value={t}>
          {timeLabel(t)}
        </option>
      ))}
    </select>
  );
}
