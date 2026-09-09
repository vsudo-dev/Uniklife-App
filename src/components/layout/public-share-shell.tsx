"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn, UserPlus } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Wordmark } from "./logo";
import { AccountMenu } from "./account-menu";

/**
 * Twitter / LinkedIn / Facebook style shell for public shared content.
 * Just brand + auth CTAs + the post — no app sidebar, admin console, or bottom nav.
 */
export function PublicShareShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const authUser = useStore((s) => s.authUser);
  const signedIn = !!authUser?.id;
  const next = encodeURIComponent(pathname);

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="sticky top-0 z-40 border-b border-line/80 surface-glass">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between gap-3 px-3 sm:px-4">
          <Link
            href={signedIn ? "/home" : "/explore"}
            className="shrink-0 rounded-lg transition hover:opacity-90"
            aria-label="Uniklife"
          >
            <Wordmark />
          </Link>

          <div className="flex shrink-0 items-center gap-1.5">
            {signedIn ? (
              <>
                <Link
                  href="/home"
                  className={cn(btn("soft", "sm"), "hidden h-9 touch-manipulation sm:inline-flex")}
                >
                  Open feed
                </Link>
                <AccountMenu />
              </>
            ) : (
              <>
                <Link
                  href={`/login?next=${next}`}
                  className={cn(btn("soft", "sm"), "h-9 touch-manipulation")}
                >
                  <LogIn className="size-3.5" />
                  <span className="hidden sm:inline">Sign in</span>
                </Link>
                <Link
                  href={`/signup?next=${next}`}
                  className={cn(btn("primary", "sm"), "h-9 touch-manipulation")}
                >
                  <UserPlus className="size-3.5" />
                  Join
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-0 py-3 sm:px-4 sm:py-6">
        {children}
      </main>

      <footer className="border-t border-line/60 py-4 text-center">
        <p className="text-[11px] text-ink-3">
          Shared on{" "}
          <Link href="/explore" className="font-semibold text-ink-2 hover:text-brand">
            Uniklife
          </Link>
          {" · "}
          India&apos;s business network
        </p>
      </footer>
    </div>
  );
}


