"use client";

import { usePathname } from "next/navigation";
import { useNav } from "@/components/layout/nav-progress";
import { RightRail, RAIL_HIDDEN_PREFIXES } from "@/components/layout/right-rail";
import { isBusinessWorkspacePath } from "@/lib/business-mode";
import { cn } from "@/lib/utils";

/**
 * Content shell under the top bar.
 *
 * Pairs the primary column and right insights rail as ONE layout unit
 * (LinkedIn-style) — shared max-width, shared padding, soft gap.
 * No full-height divider line between feed and rail.
 */
export function AppContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  /* While a navigation has been in flight for more than a beat, the outgoing
     page dims so the click reads as "loading" rather than "ignored". */
  const { isPending } = useNav();
  const pendingCls = cn(
    "transition-opacity duration-200",
    isPending && "pointer-events-none opacity-55",
  );
  const businessMode = isBusinessWorkspacePath(pathname);
  const hideRail =
    businessMode ||
    RAIL_HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Business workspace is a full-viewport shell (own sidebar + header)
  if (businessMode) {
    return <main className="min-h-0 w-full">{children}</main>;
  }

  /* Messages, Channels and Unik AI own the full main column — no max-width, no
     card padding. All three are chat surfaces with their own header, side rail
     and bottom composer; wrapped in the standard centred column they picked up
     a gutter on each side, a top pad and a bottom pad, so the composer floated
     in the middle of the screen with dead space all around it and the whole
     thing read as a widget embedded in a page rather than as the page. */
  const fullBleed =
    pathname === "/messages" ||
    pathname?.startsWith("/messages/") ||
    pathname === "/channels" ||
    pathname?.startsWith("/channels/") ||
    pathname === "/ai" ||
    pathname?.startsWith("/ai/");

  if (fullBleed) {
    return <main aria-busy={isPending || undefined} className={cn("min-h-0 w-full flex-1", pendingCls)}>{children}</main>;
  }

  const wideManage =
    pathname === "/businesses" ||
    pathname === "/businesses/new" ||
    pathname?.startsWith("/businesses/new");

  /* LMS (TagMango-style) needs a wider desktop canvas for catalog + player. */
  const wideLms =
    pathname === "/learning" ||
    pathname?.startsWith("/learning/") ||
    pathname === "/course" ||
    pathname?.startsWith("/course/");

  const wideAffiliate =
    pathname === "/refer" ||
    pathname?.startsWith("/refer");

  /* There is no /product route to widen any more: the standalone product page
     went with the marketplace (migration 0151). A catalogue item is a tab on
     its business profile, which uses the ordinary column width. */

  return (
    <main
      aria-busy={isPending || undefined}
      className={cn(
        pendingCls,
        /* Phone: tighter app padding; tab bar clearance.
           Desktop top padding came down from 20px to 12px — the shell already
           has the top bar's border as a separator, so the extra band above the
           first card was doing nothing but pushing content under the fold. */
        "mx-auto w-full px-3 pt-3 pb-[calc(9.25rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:pt-3 sm:pb-28 lg:px-5 lg:pb-20",
        "max-md:transition-[padding] max-md:duration-200",
        hideRail
          ? wideLms
            ? "max-w-[1280px]"
            : wideManage
              ? "max-w-6xl"
              : "max-w-3xl lg:max-w-4xl"
          : wideAffiliate
            ? "max-w-[1380px]"
            : "max-w-[1120px]",
      )}
    >
      <div
        className={cn(
          hideRail
            ? "block"
            /* Feed ↔ rail: 20/24px was a corridor between two columns that are
               already separated by their own card edges. */
            : "flex items-start gap-3.5 xl:gap-4",
        )}
      >
        <div
          className={cn(
            "min-w-0",
            hideRail
              ? "w-full"
              : wideAffiliate
                ? "flex-1 min-w-0"
                : "flex-1 xl:max-w-[680px]",
          )}
        >
          {children}
        </div>

        {!hideRail && <RightRail />}
      </div>
    </main>
  );
}
