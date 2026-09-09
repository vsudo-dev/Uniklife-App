"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, MessageCircle, Search } from "@/components/ui/icons";
import { CountBadge } from "@/components/ui/badge";
import { isBusinessWorkspacePath } from "@/lib/business-mode";
import { openPalette, useStore } from "@/lib/store";
import { noticeLeadsSomewhere } from "@/lib/notice-links";
import { useSurfaces } from "@/lib/surfaces";
import { useMobileScrollChrome } from "@/lib/use-mobile-scroll-chrome";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n/use-t";
import { BusinessSwitcher } from "@/components/business-profiles/business-switcher";
import { AccountMenu } from "./account-menu";
import { Wordmark } from "./logo";
import { FastLink } from "./nav-progress";

/**
 * App top bar — PWA/native chrome.
 * Phone: fixed, solid theme surface (light ↔ dark), safe-area.
 * Mobile web + installed PWA: hide on scroll-down, show on scroll-up.
 */
export function TopBar() {
  const t = useT();
  const pathname = usePathname() || "/";
  const authUser = useStore((s) => s.authUser);
  /* The bell must not count what the inbox hides: a notice routed into a
     switched-off section is filtered out of the list, so counting it here would
     leave a number no action on the page can clear. */
  const surfaces = useSurfaces();
  const notices = useStore((s) => s.notifications);
  const unread = notices.filter(
    (n) => !n.read && noticeLeadsSomewhere(n, surfaces),
  ).length;
  const msgUnread = useStore((s) =>
    Object.values(s.conv).reduce((n, c) => n + (c.unread || 0), 0),
  );
  const signedIn = !!authUser?.id;
  const { hidden: scrollHidden } = useMobileScrollChrome();
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const read = () => {
      const mq = window.matchMedia("(display-mode: standalone)").matches;
      const ios =
        "standalone" in navigator &&
        (navigator as Navigator & { standalone?: boolean }).standalone;
      setStandalone(mq || !!ios || document.documentElement.classList.contains("ub-standalone"));
    };
    read();
    const mq = window.matchMedia("(display-mode: standalone)");
    if (mq.addEventListener) mq.addEventListener("change", read);
    else mq.addListener?.(read);
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => {
      if (mq.removeEventListener) mq.removeEventListener("change", read);
      else mq.removeListener?.(read);
      obs.disconnect();
    };
  }, []);

  // Hide on scroll for both mobile browser and installed PWA
  const mobileHidden = scrollHidden;

  if (isBusinessWorkspacePath(pathname)) return null;

  return (
    <>
      <div
        className="shrink-0 max-md:block md:hidden"
        style={{ height: "calc(3.5rem + env(safe-area-inset-top, 0px))" }}
        aria-hidden
      />

      <header
        className={cn(
          "ub-topbar z-40 touch-manipulation",
          "border-b border-line",
          /* Phone: fixed app chrome + slide hide/show (web + PWA) */
          "max-md:fixed max-md:inset-x-0 max-md:top-0",
          "max-md:pt-[env(safe-area-inset-top,0px)]",
          "max-md:transition-transform max-md:duration-[220ms] max-md:ease-[cubic-bezier(0.22,1,0.36,1)]",
          "max-md:will-change-transform",
          mobileHidden ? "max-md:-translate-y-[110%]" : "max-md:translate-y-0",
          /* Tablet + desktop: sticky */
          "md:sticky md:top-0 md:translate-y-0",
          standalone && "ub-topbar--standalone",
        )}
      >
        {/* Status-bar fill under notch — solid theme color */}
        <div
          className="ub-topbar-status pointer-events-none absolute inset-x-0 top-0 h-[env(safe-area-inset-top,0px)]"
          aria-hidden
        />

        {/*
          Search starts at the content edge and runs from there.

          It was centred on the window, which meant its left edge landed at a
          different place on every screen width and lined up with nothing. Now
          it begins where the content column begins — flush under the first
          card, sharing that edge with the feed below it — and grows to a
          readable maximum instead of stretching across a wide monitor. The
          actions keep the right end.
        */}
        <div className="relative flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4 lg:px-5">
          <FastLink
            href={signedIn ? "/home" : "/explore"}
            className="shrink-0 rounded-lg active:opacity-80 lg:hidden"
            aria-label="Uniklife home"
          >
            <Wordmark />
          </FastLink>

          <div className="hidden min-w-0 flex-1 sm:block sm:max-w-[34rem]">
            {signedIn ? (
              <button
                type="button"
                onClick={openPalette}
                className={cn(
                  "group flex h-9 w-full items-center gap-2.5 rounded-full border border-line",
                  "bg-card-2 pr-3 pl-3.5 text-[13px] font-medium tracking-[-0.01em] text-ink-3",
                  "transition-colors duration-150",
                  "hover:border-line-strong hover:bg-card hover:text-ink-2",
                  "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
                )}
              >
                <Search className="size-4 shrink-0" aria-hidden />
                {/* No ⌘K badge.
                    It named a Mac chord to an audience that is overwhelmingly
                    on Windows, so for most people it was a wrong instruction
                    sitting inside the search field. The shortcut still works —
                    the handler already accepts Ctrl or Cmd — it just no longer
                    advertises the wrong key. */}
                <span className="min-w-0 flex-1 truncate text-left leading-snug">
                  {t("Search")}…
                </span>
              </button>
            ) : (
              <p className="truncate text-[13px] font-medium text-ink-3">
                Public view · sign in to interact fully
              </p>
            )}
          </div>

          <nav
            className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1"
            aria-label="Quick actions"
          >
            {signedIn && (
              <>
                {/* Business switcher — in the topbar so the active business is
                    visible and changeable from every page, including the ones
                    that render no sidebar. Hidden on phones, where the row has
                    no width to spare and /workspace carries the businesses. */}
                <div className="mr-1 hidden max-w-[13rem] min-w-0 md:block">
                  <BusinessSwitcher trigger="chip" />
                </div>

                <button
                  type="button"
                  onClick={openPalette}
                  aria-label="Search"
                  title="Search"
                  className={cn(iconClass, "sm:hidden")}
                >
                  <Search className="size-[20px]" strokeWidth={1.85} />
                </button>

                <TopIcon
                  href="/messages"
                  label={msgUnread > 0 ? `Messages, ${msgUnread} unread` : "Messages"}
                  badge={msgUnread}
                  badgeTone="msg"
                >
                  <MessageCircle className="size-[20px]" strokeWidth={1.85} />
                </TopIcon>

                <TopIcon
                  href="/notifications"
                  label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                  badge={unread}
                  badgeTone="events"
                >
                  <Bell className="size-[20px]" strokeWidth={1.85} />
                </TopIcon>

                <div className="mx-0.5 hidden h-6 w-px bg-line sm:block" aria-hidden />
              </>
            )}

            <AccountMenu />
          </nav>
        </div>
      </header>
    </>
  );
}

const iconClass = cn(
  "relative inline-flex size-9 items-center justify-center rounded-[12px] text-ink-2",
  "transition-colors duration-100 hover:bg-card-2 hover:text-ink",
  "active:scale-95 active:bg-card-2",
  "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
  "touch-manipulation",
);

function TopIcon({
  href,
  label,
  children,
  badge,
  badgeTone,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
  badge?: number;
  badgeTone?: "msg" | "events" | "brand";
}) {
  return (
    <FastLink href={href} aria-label={label} title={label} className={iconClass}>
      {children}
      {badge != null && badge > 0 && (
        <span className="absolute top-1 right-1">
          <CountBadge count={badge} tone={badgeTone ?? "brand"} className="ring-2 ring-card" />
        </span>
      )}
    </FastLink>
  );
}
