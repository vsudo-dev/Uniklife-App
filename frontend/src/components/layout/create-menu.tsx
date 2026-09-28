"use client";

import { useEffect } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  CalendarPlus,
  ClipboardList,
  PenLine,
  Package,
  Trophy,
  Users,
  Vote,
  CircleHelp,
  X,
} from "@/components/ui/icons";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import { cn } from "@/lib/utils";
import { closeCreateMenu, openComposer, useStore, type CreateType } from "@/lib/store";
import { useSurfaces } from "@/lib/surfaces";

/**
 * Create quick-menu — one primary action surface from sidebar + mobile FAB.
 *
 * `gate` names the surface switch a tile depends on. Until now every tile
 * rendered unconditionally and the only check happened at submit, which meant a
 * member could fill in a whole product and be refused on the last tap. A tile
 * for something the platform has switched off is worse than no tile.
 */
type Option = {
  type: CreateType;
  label: string;
  hint: string;
  icon: LucideIcon;
  cls: string;
  gate?: "requirements" | "productCreate" | "communities";
};

const OPTIONS: Option[] = [
  { type: "update", label: "Business update", hint: "Share news or a win", icon: PenLine, cls: "bg-brand/10 text-brand" },
  { type: "requirement", label: "Requirement", hint: "Say what you need", icon: ClipboardList, cls: "bg-market/10 text-market", gate: "requirements" },
  { type: "achievement", label: "Achievement", hint: "Celebrate a milestone", icon: Trophy, cls: "bg-gold/10 text-gold" },
  { type: "question", label: "Question", hint: "Ask the network", icon: CircleHelp, cls: "bg-learn/10 text-learn" },
  { type: "product", label: "Product", hint: "Add to your catalogue", icon: Package, cls: "bg-market/10 text-market", gate: "productCreate" },
  { type: "event", label: "Event", hint: "Host a meetup or webinar", icon: CalendarPlus, cls: "bg-events/10 text-events" },
  { type: "poll", label: "Poll", hint: "Take the market's pulse", icon: Vote, cls: "bg-analytics/10 text-analytics" },
  { type: "community", label: "Community", hint: "Start a trusted group", icon: Users, cls: "bg-community/10 text-community", gate: "communities" },
];

export function CreateMenu() {
  const open = useStore((s) => s.createMenu);
  const surfaces = useSurfaces();
  const options = OPTIONS.filter((o) => !o.gate || surfaces[o.gate]);

  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") closeCreateMenu();
    });
    return () => {
      unlock();
      offKey();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Create"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={closeCreateMenu}
        className="animate-overlay absolute inset-0 bg-overlay backdrop-blur-sm"
      />
      <div className="animate-sheet relative w-full rounded-t-[28px] border border-line bg-card p-5 pb-8 shadow-lift sm:animate-dialog sm:max-w-md sm:rounded-[24px] sm:pb-5">
        <div className="mb-1 flex justify-center sm:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold tracking-tight">Create</h2>
            <p className="text-xs text-ink-3">Everything here helps your business grow.</p>
          </div>
          <button
            type="button"
            onClick={closeCreateMenu}
            aria-label="Close"
            className="icon-btn-sm"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {options.map((o) => {
            const Icon = o.icon;
            return (
              <button
                key={o.label}
                type="button"
                onClick={() => openComposer(o.type)}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border border-line p-3 text-left",
                  "transition-all duration-150",
                  "hover:border-line-strong hover:bg-card-2 hover:shadow-soft",
                  "active:scale-[0.98]",
                  "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
                )}
              >
                <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", o.cls)}>
                  <Icon className="size-4.5" strokeWidth={2} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] leading-tight font-semibold">{o.label}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-ink-3">{o.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
