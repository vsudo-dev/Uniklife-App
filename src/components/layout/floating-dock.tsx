"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UnikAiMark } from "@/components/ai/unik-ai-mark";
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
  if (onMessages || onAi) return null;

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
          "pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-line bg-card p-1.5 shadow-soft",
        )}
        role="toolbar"
        aria-label="Quick actions"
      >
        {!hasOpenChat && !onAi && (
          <Link
            href="/ai"
            aria-label="Open Unik AI"
            className={cn(
              "flex h-10 items-center gap-2 rounded-xl px-3",
              /* Same restrained brand gradient as Create. */
              "ub-action-grad text-white",
              "transition-colors",
              "focus-visible:ring-2 focus-visible:ring-brand/45 focus-visible:outline-none",
            )}
          >
            <UnikAiMark className="size-4 shrink-0" />
            <span className="hidden max-w-[10rem] truncate text-[13px] font-bold sm:inline">
              {t("Unik AI")}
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
