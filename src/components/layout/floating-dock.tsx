"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import {
  MessengerDock,
  MessengerLauncherButton,
} from "@/components/messages/messenger-dock";
import { useT } from "@/components/i18n/use-t";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Single bottom-right floating frame for the product shell.
 *
 * Layout contract (always inside the viewport):
 *   right / bottom safe insets · above mobile tab bar · never clipped
 *
 * States:
 *   · No open chat  → framed toolbar: [Grow my business] [Messages]
 *                     + inbox panel when launcher is open
 *   · Chat open     → chat window(s) + slim messages control to switch threads
 *   · Chat closed   → framed toolbar returns
 */
export function FloatingDock() {
  const pathname = usePathname();
  const t = useT();
  const authUser = useStore((s) => s.authUser);
  const windows = useStore((s) => s.messenger.windows);
  const launcherOpen = useStore((s) => s.messenger.launcherOpen);

  const onAi = pathname === "/ai" || pathname.startsWith("/ai/");
  const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");

  // Guests never see messenger / private docks
  if (!authUser?.id) return null;
  if (onMessages) return null;

  const hasOpenChat = windows.some((w) => !w.minimized);
  const hasAnyWindow = windows.length > 0;

  return (
    <div
      className={cn(
        "pointer-events-none fixed z-[55] flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-3",
        /* Frame-safe corner — clears bottom nav + home indicator */
        "right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]",
        "sm:right-4 sm:bottom-5",
        "lg:right-5 lg:bottom-5",
      )}
      data-floating-dock
      role="region"
      aria-label="Chat and quick actions"
    >
      {/* Chats + inbox list (MessengerDock handles open/minimized windows) */}
      <MessengerDock embedded showLauncher={false} />

      {/*
        Control cluster:
        · Full toolbar when no expanded chat
        · Slim “messages” control while a chat is open so users can switch
          conversations without minimizing first (parity with Messages list)
      */}
      <div
        className={cn(
          "pointer-events-auto flex items-center gap-1.5 rounded-[20px] border border-line/90 bg-card/95 p-1.5 shadow-lift backdrop-blur-md",
          "ring-1 ring-black/[0.04] dark:ring-white/[0.05]",
        )}
        role="toolbar"
        aria-label="Quick actions"
      >
        {!hasOpenChat && !onAi && (
          <Link
            href="/ai"
            aria-label="Grow my business with Unik AI"
            className={cn(
              "flex h-11 items-center gap-2 rounded-[14px] px-3.5",
              /* Same gradient as Create — see .ub-action-grad. */
              "ub-action-grad text-white",
              "transition hover:brightness-110 active:scale-[0.97]",
              "focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:outline-none",
            )}
          >
            <Sparkles className="size-4 shrink-0" strokeWidth={2.25} />
            <span className="hidden max-w-[10rem] truncate text-[13px] font-bold sm:inline">
              {t("Grow my business")}
            </span>
          </Link>
        )}

        <MessengerLauncherButton />
      </div>

      <span className="sr-only" aria-live="polite">
        {hasOpenChat
          ? "Chat open"
          : hasAnyWindow
            ? "Chats minimized"
            : launcherOpen
              ? "Messenger open"
              : "Quick actions ready"}
      </span>
    </div>
  );
}
