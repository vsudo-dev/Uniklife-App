"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type TabItem = {
  id: string;
  label: string;
  badge?: number;
  content: React.ReactNode;
};

export function Tabs({
  items,
  className,
  defaultId,
}: {
  items: TabItem[];
  className?: string;
  defaultId?: string;
}) {
  const [active, setActive] = useState(defaultId ?? items[0]?.id);
  return (
    <div className={className}>
      {/* Wraps to multiple rows instead of a horizontal scroll rail — so
          selecting a tab can never scroll the strip (no overflow container to
          jump) and every tab, including the active one, stays visible. */}
      <div
        role="tablist"
        className={cn(
          "-mx-1 flex flex-wrap gap-0.5 rounded-2xl bg-card-2/80 p-1",
          "touch-manipulation",
        )}
      >
        {items.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => setActive(t.id)}
              className={cn("seg-tab", isActive ? "seg-tab-active" : "seg-tab-idle")}
            >
              {t.label}
              {typeof t.badge === "number" && t.badge > 0 && (
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                    /* The active tab is a light `--card` pill with `--ink` text,
                       so `text-bg` rendered near-white-on-white — an invisible
                       count in a grey blob. Track the tab's own foreground. */
                    isActive ? "bg-ink/10 text-ink" : "bg-card text-ink-2",
                  )}
                >
                  {t.badge > 99 ? "99+" : t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div key={active} role="tabpanel" className="animate-fade mt-3.5 sm:mt-4">
        {items.find((t) => t.id === active)?.content}
      </div>
    </div>
  );
}

/** Standalone segment control for external state (filters, screen tabs). */
export function SegmentTabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: {
  items: { id: T; label: string; badge?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn(
        "scroll-rail -mx-1 flex gap-0.5 rounded-full bg-card-2/80 p-1",
        className,
      )}
    >
      {items.map((t) => {
        const isActive = value === t.id;
        return (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(t.id)}
            className={cn("seg-tab", isActive ? "seg-tab-active" : "seg-tab-idle")}
          >
            {t.label}
            {typeof t.badge === "number" && t.badge > 0 && (
              <span
                className={cn(
                  "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                  isActive ? "bg-ink/10 text-ink" : "bg-card-2 text-ink-2",
                )}
              >
                {t.badge > 99 ? "99+" : t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
