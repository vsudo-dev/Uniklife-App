"use client";

import { cn } from "@/lib/utils";

/* On/off toggle — 44px hit area, brand fill, animated thumb. */
export function Switch({
  on,
  onToggle,
  label,
  disabled,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors duration-150",
        "focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        on ? "bg-brand" : "bg-line-strong/60",
      )}
    >
      <span
        className={cn(
          "block size-6 rounded-full bg-white shadow-soft transition-transform duration-150 ease-out",
          on ? "translate-x-5" : "translate-x-0",
        )}
      />
    </button>
  );
}
