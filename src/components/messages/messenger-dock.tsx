"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Maximize2, MessageCircle, X } from "@/components/ui/icons";
import { ConversationList } from "@/components/messages/conversation-list";
import { ChatPopout } from "@/components/messages/chat-popout";
import {
  openChatWindow,
  setMessengerLauncher,
  toggleMessengerLauncher,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  /**
   * When true, MessengerDock is hosted inside FloatingDock —
   * no fixed positioning of its own; only renders windows + optional launcher.
   */
  embedded?: boolean;
  /** Show the circular/framed launcher control. */
  showLauncher?: boolean;
};

/**
 * Messenger pop-outs + launcher.
 * Hosted by FloatingDock so AI + chat share one in-frame corner.
 */
export function MessengerDock({ embedded = false, showLauncher = true }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const launcherOpen = useStore((s) => s.messenger.launcherOpen);
  const windows = useStore((s) => s.messenger.windows);
  const conv = useStore((s) => s.conv);
  const panelRef = useRef<HTMLDivElement>(null);

  const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");
  const unreadTotal = Object.values(conv).reduce((n, c) => n + (c.unread || 0), 0);

  // Expanded windows first (visual stack), then minimized bubbles.
  const expanded = windows.filter((w) => !w.minimized);
  const minimized = windows.filter((w) => w.minimized);
  const activePopoutId = expanded[0]?.id ?? "";

  useEffect(() => {
    if (!launcherOpen) return;
    function onDoc(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        const t = e.target as HTMLElement | null;
        // Keep open when clicking launcher or an open chat chrome
        if (t?.closest?.("[data-messenger-launcher]")) return;
        if (t?.closest?.("[data-chat-popout]")) return;
        setMessengerLauncher(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [launcherOpen]);

  // Don't auto-close inbox when a chat opens — users often switch threads.
  // (Previously launcher closed as soon as a window expanded, which felt broken.)

  if (onMessages) return null;

  const launcher = showLauncher ? (
    <button
      type="button"
      data-messenger-launcher
      onClick={() => toggleMessengerLauncher()}
      aria-label={launcherOpen ? "Close Messenger" : "Open Messenger"}
      aria-expanded={launcherOpen}
      className={cn(
        "relative flex size-11 shrink-0 items-center justify-center rounded-[16px]",
        "border border-line bg-card text-msg shadow-soft",
        "transition hover:bg-msg/10 hover:text-msg active:scale-[0.97]",
        "focus-visible:ring-2 focus-visible:ring-msg/40 focus-visible:outline-none",
        launcherOpen && "border-msg/30 bg-msg/10 text-msg",
      )}
    >
      {launcherOpen ? (
        <X className="size-5" strokeWidth={2.1} />
      ) : (
        <MessageCircle className="size-5" strokeWidth={2.1} />
      )}
      {unreadTotal > 0 && !launcherOpen && (
        <span className="absolute -top-1 -right-1 flex min-w-[1.15rem] items-center justify-center rounded-full bg-danger px-1 py-0.5 text-[9px] font-bold text-white ring-2 ring-card">
          {unreadTotal > 99 ? "99+" : unreadTotal}
        </span>
      )}
    </button>
  ) : null;

  const inboxPanel = launcherOpen ? (
    <div
      ref={panelRef}
      className={cn(
        "pointer-events-auto flex h-[min(72dvh,560px)] w-[min(calc(100vw-1.5rem),360px)] flex-col overflow-hidden",
        "rounded-2xl border border-line bg-card shadow-lift",
        "ring-1 ring-black/[0.03] dark:ring-white/[0.04]",
        "max-sm:h-[min(80dvh,640px)] max-sm:w-[min(calc(100vw-1.25rem),100%)]",
      )}
      role="dialog"
      aria-label="Messenger"
    >
      <ConversationList
        activeId={activePopoutId}
        compact
        onSelect={(id) => {
          openChatWindow(id);
          // Keep list open on desktop so switching feels like Messages;
          // on small screens close list so the chat sheet owns the corner.
          if (typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches) {
            setMessengerLauncher(false);
          }
        }}
        headerRight={
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className="icon-btn-sm size-8"
              aria-label="Open full Messages"
              title="Open Messages"
              onClick={() => {
                setMessengerLauncher(false);
                router.push("/messages");
              }}
            >
              <Maximize2 className="size-3.5" />
            </button>
            <button
              type="button"
              className="icon-btn-sm size-8"
              aria-label="Close"
              onClick={() => setMessengerLauncher(false)}
            >
              <X className="size-3.5" />
            </button>
          </div>
        }
      />
    </div>
  ) : null;

  const chats = (
    <>
      {expanded.map((w) => (
        <div key={w.id} data-chat-popout className="pointer-events-auto">
          <ChatPopout convId={w.id} minimized={false} />
        </div>
      ))}
      {minimized.length > 0 && (
        <div className="pointer-events-auto flex items-end gap-2" data-chat-popout>
          {minimized.map((w) => (
            <ChatPopout key={w.id} convId={w.id} minimized />
          ))}
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <div className="pointer-events-none flex max-w-full flex-col items-end gap-3">
        {/* Inbox list sits above the control frame */}
        {inboxPanel}
        {/* Open chats stack above the control frame */}
        <div className="pointer-events-none flex max-w-full flex-row-reverse flex-wrap items-end justify-end gap-3">
          {chats}
        </div>
        {/* Launcher only when requested (FloatingDock puts it in the framed cluster) */}
        {showLauncher ? (
          <div className="pointer-events-auto">{launcher}</div>
        ) : null}
      </div>
    );
  }

  // Standalone fallback (should rarely be used — FloatingDock hosts us)
  return (
    <div
      className={cn(
        "pointer-events-none fixed z-[55] flex flex-col items-end gap-3",
        "right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:right-4 sm:bottom-5 lg:right-5 lg:bottom-5",
      )}
    >
      {inboxPanel}
      <div className="pointer-events-none flex flex-row-reverse flex-wrap items-end justify-end gap-3">
        {chats}
      </div>
      {showLauncher && (
        <div className="pointer-events-auto">{launcher}</div>
      )}
    </div>
  );
}

/** Framed messenger button for the shared FloatingDock toolbar. */
export function MessengerLauncherButton() {
  const launcherOpen = useStore((s) => s.messenger.launcherOpen);
  const conv = useStore((s) => s.conv);
  const unreadTotal = Object.values(conv).reduce((n, c) => n + (c.unread || 0), 0);

  return (
    <button
      type="button"
      data-messenger-launcher
      onClick={() => toggleMessengerLauncher()}
      aria-label={launcherOpen ? "Close Messenger" : "Open Messenger"}
      aria-expanded={launcherOpen}
      className={cn(
        "relative flex size-11 shrink-0 items-center justify-center rounded-[16px]",
        "border border-line bg-card text-msg",
        "transition hover:bg-msg/10 active:scale-[0.97]",
        "focus-visible:ring-2 focus-visible:ring-msg/40 focus-visible:outline-none",
        launcherOpen && "border-msg/35 bg-msg/12 text-msg",
      )}
    >
      {launcherOpen ? (
        <X className="size-5" strokeWidth={2.1} />
      ) : (
        <MessageCircle className="size-5" strokeWidth={2.1} />
      )}
      {unreadTotal > 0 && !launcherOpen && (
        <span className="absolute -top-1 -right-1 flex min-w-[1.15rem] items-center justify-center rounded-full bg-danger px-1 py-0.5 text-[9px] font-bold text-white ring-2 ring-card">
          {unreadTotal > 99 ? "99+" : unreadTotal}
        </span>
      )}
    </button>
  );
}
