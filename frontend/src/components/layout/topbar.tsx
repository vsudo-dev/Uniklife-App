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
import { topNav, visibleNav } from "@/lib/nav";
import { AccountMenu } from "./account-menu";
import { Wordmark } from "./logo";
import { FastLink, useNav } from "./nav-progress";

/**
 * One destination in the top bar — icon over label, with the active one
 * underlined against the bar's own bottom edge.
 *
 * The underline sits on the header border rather than floating above it, so
 * the current section reads as a tab attached to the page beneath it, which is
 * the whole point of putting navigation in the chrome.
 */
function TopTab({ item }: { item: (typeof topNav)[number] }) {
  const { isActive, prefetch } = useNav();
  const t = useT();
  const active = isActive(item.href);
  const Icon = item.icon;
  const label = t(item.short ?? item.label);

  return (
    <FastLink
      href={item.href}
      aria-current={active ? "page" : undefined}
      onPointerEnter={() => prefetch(item.href)}
      title={label}
      className={cn(
        "group relative flex h-20 min-w-[5rem] shrink-0 flex-col items-center justify-center gap-1.5 px-3.5",
        "transition-colors duration-150",
        active ? "text-ink" : "text-ink-3 hover:text-ink-2",
      )}
    >
      <Icon
        /* Same 20px / 1.85 scale as the search, messages and bell icons beside
           it: the active tab reads through colour and the underline, not a
           bigger, heavier glyph. */
        className={cn("size-[20px]", active && item.accent)}
        strokeWidth={1.85}
        aria-hidden
      />
      <span
        className={cn(
          "text-[11px] leading-none tracking-[0.045em] uppercase",
          active ? "font-extrabold" : "font-semibold",
        )}
      >
        {label}
      </span>
      {/* bottom-0, not -bottom-px: the row scrolls horizontally and therefore
          sets overflow-y: hidden, which would clip an underline drawn outside
          the tab's own box. Inside, it still lands on the bar's bottom edge. */}
      <span
        aria-hidden
        className={cn(
          "absolute inset-x-2 bottom-0 h-[2.5px] rounded-full transition-opacity duration-150",
          active ? "bg-brand opacity-100" : "opacity-0",
        )}
      />
    </FastLink>
  );
}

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
          Logo left, destinations across the middle, actions right.

          The middle used to be a search field roughly two thirds of the bar
          wide. Search is something people reach for occasionally and navigation
          is what they do constantly, so the constant thing now holds the space
          and search is an icon beside the other actions — where the phone
          already had it, and where it needs no explanation.
        */}
        <div className="relative flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-4 md:h-20 lg:px-5">
          {/* lg:hidden, restored. The sidebar shows the wordmark from lg up,
              so without this the name appeared twice, side by side, a few
              hundred pixels apart. */}
          <FastLink
            href={signedIn ? "/" : "/explore"}
            className="shrink-0 rounded-lg active:opacity-80 lg:hidden"
            aria-label="Uniklife home"
          >
            <Wordmark />
          </FastLink>

          {signedIn ? (
            /* Scrollable rather than wrapped or squeezed: on a narrow laptop
               six tabs do not fit, and a row that scrolls keeps every label
               readable instead of shrinking them all until none of them is.
               Hidden on phones, where the bottom bar is the navigation. */
            <nav className="scroll-rail hidden min-w-0 flex-1 md:block" aria-label="Sections">
              {/* w-max + mx-auto rather than justify-center on the scroller.
                  A centred flex container that overflows pushes its first item
                  past its own start edge, where no scroll position can reach
                  it — the classic way a centred tab row loses its leftmost tab
                  on a narrow laptop. This centres while it fits and scrolls
                  from the true start once it does not. */}
              <div className="mx-auto flex w-max items-center">
                {visibleNav(topNav, surfaces).map((item) => (
                  <TopTab key={item.href} item={item} />
                ))}
              </div>
            </nav>
          ) : (
            <p className="hidden truncate text-[13px] font-medium text-ink-3 sm:block">
              Public view · sign in to interact fully
            </p>
          )}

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
                {/* Was md and up. With six tabs holding the middle there is
                    no room for a 13rem chip until a genuinely wide screen. */}
                <div className="mr-1 hidden max-w-[13rem] min-w-0 xl:block">
                  <BusinessSwitcher trigger="chip" />
                </div>

                {/* At every width now. The wide field it replaces is a
                    dialog away — the same one this opens — and the shortcut
                    (Ctrl or Cmd + K) still works. */}
                <button
                  type="button"
                  onClick={openPalette}
                  aria-label={t("Search")}
                  title={t("Search")}
                  className={iconClass}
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
  /* size-10 from md up: the action icons sit beside 20px tab glyphs in an 80px
     bar, and a 36px target next to those reads as a smaller class of control
     than it is. The phone bar is unchanged. */
  "relative inline-flex size-9 md:size-10 items-center justify-center rounded-[12px] text-ink-2",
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
