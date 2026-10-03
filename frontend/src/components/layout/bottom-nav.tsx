"use client";

import type { LucideIcon } from "@/components/ui/icons";
import { Compass, Home, MessageSquare, Plus, Store } from "@/components/ui/icons";
import { usePathname } from "next/navigation";
import { openCreateMenu, useStore } from "@/lib/store";
import { haptic } from "@/lib/haptics";
import { useT } from "@/components/i18n/use-t";
import { isBusinessWorkspacePath } from "@/lib/business-mode";
import { cn } from "@/lib/utils";
import { FastLink, useNav } from "./nav-progress";

/* Exactly five tabs — Feed, Discover, Create (centre), Inbox, Directory.
   The fifth slot held Workspace until it was removed, and nothing replaced it,
   leaving an empty cell at the right of the bar. Directory fills it, matching
   the app tab bar. */
type Tab = { href: string; label: string; icon: LucideIcon };

const LEFT: Tab[] = [
  { href: "/", label: "Feed", icon: Home },
  { href: "/explore", label: "Discover", icon: Compass },
];
const RIGHT: Tab[] = [
  { href: "/messages", label: "Inbox", icon: MessageSquare },
  { href: "/directory", label: "Directory", icon: Store },
];

/**
 * Phone + small tablet tab bar (hidden on lg+ desktop rail).
 * Always pinned — native app tab bar stays put while the top chrome auto-hides.
 */
export function BottomNav() {
  const tr = useT();
  const pathname = usePathname();
  const { isActive, prefetch } = useNav();
  const authUser = useStore((s) => s.authUser);
  const unread = useStore((s) => Object.values(s.conv).reduce((n, c) => n + (c.unread ?? 0), 0));

  if (isBusinessWorkspacePath(pathname)) return null;
  if (!authUser?.id) return null;

  const tab = (t: Tab) => {
    const active = isActive(t.href);
    const Icon = t.icon;
    const isInbox = t.href === "/messages";
    return (
      <FastLink
        key={t.href}
        href={t.href}
        aria-label={isInbox && unread > 0 ? `${tr(t.label)}, ${unread} unread` : undefined}
        aria-current={active ? "page" : undefined}
        onPointerEnter={() => prefetch(t.href)}
        onTouchStart={() => prefetch(t.href)}
        onClick={() => haptic("selection")}
        className={cn(
          "flex min-h-[var(--hit)] flex-col items-center justify-center gap-0.5 py-1.5",
          "text-[10px] font-semibold touch-manipulation",
          "active:opacity-80",
        )}
      >
        <span className="relative flex h-7 w-12 items-center justify-center">
          <Icon
            className={cn(
              "size-[20px] transition-transform duration-150 ease-out",
              active ? "scale-110 text-brand" : "text-ink-3",
            )}
            strokeWidth={active ? 2.25 : 1.85}
          />
          {isInbox && unread > 0 && (
            <span className="absolute top-0 right-1.5 flex min-w-3.5 items-center justify-center rounded-full bg-msg px-1 text-[8px] font-bold text-white ring-2 ring-card">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </span>
        <span className={cn(active ? "text-ink" : "text-ink-3")}>{tr(t.label)}</span>
      </FastLink>
    );
  };

  return (
    <nav
      className={cn(
        "ub-bottom-nav fixed inset-x-0 bottom-0 z-40 lg:hidden",
        "border-t border-line safe-pb",
        "touch-manipulation",
        /* Soft lift so it reads as a native tab bar, not a web footer */
        "shadow-[0_-6px_24px_-12px_rgb(0_0_0/0.12)]",
      )}
      aria-label="Primary"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-center">
        {LEFT.map(tab)}

        <div className="flex justify-center">
          <button
            type="button"
            onClick={openCreateMenu}
            aria-label="Create"
            className={cn(
              "-mt-5 flex size-14 items-center justify-center rounded-2xl",
              "bg-brand text-white shadow-lift",
              "transition-transform duration-150 ease-out",
              "active:scale-95 touch-manipulation",
              "focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none",
            )}
          >
            <Plus className="size-6" strokeWidth={2.5} />
          </button>
        </div>

        {RIGHT.map(tab)}
      </div>
    </nav>
  );
}
