"use client";

import { usePathname } from "next/navigation";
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
  const businessMode = isBusinessWorkspacePath(pathname);
  const hideRail =
    businessMode ||
    RAIL_HIDDEN_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Business workspace is a full-viewport shell (own sidebar + header)
  if (businessMode) {
    return <main className="min-h-0 w-full">{children}</main>;
  }

  /* Messages and Unik AI own the full main column — no max-width, no card
     padding. Both are chat surfaces with their own header, side rail and
     bottom composer; wrapped in the standard centred column they picked up a
     gutter on each side, a top pad and a bottom pad, so the composer floated
     in the middle of the screen with dead space all around it. */
  const fullBleed =
    pathname === "/messages" ||
    pathname?.startsWith("/messages/") ||
    pathname === "/ai" ||
    pathname?.startsWith("/ai/");

  if (fullBleed) {
    return <main className="min-h-0 w-full flex-1">{children}</main>;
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

  /* Product full view — gallery + buy box need a wide, rail-free stage. */
  const wideProduct =
    pathname === "/product" || pathname?.startsWith("/product/");

  /* The marketplace needs enough main-column width for a real 3/4-up catalogue
     while retaining its contextual right rail. */
  const wideMarketplace = pathname === "/marketplace";

  return (
    <main
      className={cn(
        /* Phone: tighter app padding; tab bar clearance.
           Desktop top padding came down from 20px to 12px — the shell already
           has the top bar's border as a separator, so the extra band above the
           first card was doing nothing but pushing content under the fold. */
        "mx-auto w-full px-3 pt-3 pb-[calc(9.25rem+env(safe-area-inset-bottom,0px))] sm:px-4 sm:pt-3 sm:pb-28 lg:px-5 lg:pb-20",
        "max-md:transition-[padding] max-md:duration-200",
        hideRail
          ? wideLms || wideProduct
            ? "max-w-[1280px]"
            : wideManage
              ? "max-w-6xl"
              : "max-w-3xl lg:max-w-4xl"
          : wideMarketplace
            ? "max-w-[1480px]"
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
              : wideMarketplace
                ? "flex-1"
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
