"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------------------
   Instant navigation (Twitter / Instagram feel)
   - Optimistic active path on click (highlight before route settles)
   - Top progress bar starts on pointer-down
   - Prefetch on hover + idle warm-up of primary routes
   - startTransition keeps chrome responsive while the next page loads
--------------------------------------------------------------------------- */

type NavCtx = {
  pendingPath: string | null;
  isNavigating: boolean;
  /** True only once a navigation has been in flight for PENDING_DELAY_MS —
      drives the content dim so instant navigations never flash. */
  isPending: boolean;
  go: (href: string) => void;
  prefetch: (href: string) => void;
  isActive: (href: string, exact?: boolean) => boolean;
};

const NavContext = createContext<NavCtx | null>(null);

export function useNav(): NavCtx {
  const ctx = useContext(NavContext);
  if (!ctx) {
    return {
      pendingPath: null,
      isNavigating: false,
      isPending: false,
      go: () => {},
      prefetch: () => {},
      isActive: () => false,
    };
  }
  return ctx;
}

/* Do not fan out prefetches on boot. The old list fetched every route 280ms
   after paint, competing with Supabase hydration and making even the first
   click feel blocked on slower connections. Pointer/touch prefetch below
   still makes intentional navigation instant. */
const WARM_ROUTES = ["/explore", "/messages"];

/* Nothing (bar or dim) shows for a navigation that settles faster than this,
   so prefetched routes still feel instant; anything slower gets clear
   "loading" feedback instead of a page that looks frozen. */
const PENDING_DELAY_MS = 120;

function normalize(href: string) {
  return href.split("?")[0].split("#")[0] || "/";
}

export function NavProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [pendingPath, setPendingPath] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [, startTransition] = useTransition();
  const tickRef = useRef<number | null>(null);
  const hideRef = useRef<number | null>(null);
  const showRef = useRef<number | null>(null);
  const navigatingRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (tickRef.current != null) window.clearInterval(tickRef.current);
    if (hideRef.current != null) window.clearTimeout(hideRef.current);
    if (showRef.current != null) window.clearTimeout(showRef.current);
    tickRef.current = null;
    hideRef.current = null;
    showRef.current = null;
  }, []);

  const startBar = useCallback(() => {
    clearTimers();
    navigatingRef.current = true;
    setProgress(18);
    /* The bar (and the content dim keyed off it) only appears once the
       navigation has been pending for PENDING_DELAY_MS. */
    showRef.current = window.setTimeout(() => {
      showRef.current = null;
      setVisible(true);
    }, PENDING_DELAY_MS);
    tickRef.current = window.setInterval(() => {
      setProgress((p) => {
        if (p >= 90) return p;
        return Math.min(90, p + Math.max(0.8, (92 - p) * 0.1));
      });
    }, 80);
  }, [clearTimers]);

  const finishBar = useCallback(() => {
    if (!navigatingRef.current && progress === 0) {
      clearTimers();
      return;
    }
    clearTimers();
    navigatingRef.current = false;
    setProgress(100);
    hideRef.current = window.setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 120);
  }, [clearTimers, progress]);

  /* Path settled → clear optimistic state, finish bar, snap scroll to top. */
  useEffect(() => {
    setPendingPath(null);
    if (navigatingRef.current && !visible) {
      /* Settled inside the delay — never showed anything, show nothing now. */
      clearTimers();
      navigatingRef.current = false;
      setProgress(0);
    } else if (navigatingRef.current || visible) {
      clearTimers();
      navigatingRef.current = false;
      setProgress(100);
      hideRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 120);
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Warm only the two highest-frequency destinations after the app is truly
     idle, and respect metered / data-saver connections. */
  useEffect(() => {
    let cancelled = false;
    const warm = () => {
      if (cancelled) return;
      const connection = (
        navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
      ).connection;
      if (connection?.saveData || connection?.effectiveType === "2g" || connection?.effectiveType === "slow-2g") {
        return;
      }
      for (const href of WARM_ROUTES) {
        try {
          router.prefetch(href);
        } catch {
          /* ignore */
        }
      }
    };
    const idle = window.requestIdleCallback?.(warm, { timeout: 3500 });
    const id = idle == null ? window.setTimeout(warm, 2500) : null;
    return () => {
      cancelled = true;
      if (idle != null) window.cancelIdleCallback?.(idle);
      if (id != null) window.clearTimeout(id);
    };
  }, [router]);

  const go = useCallback(
    (href: string) => {
      if (!href || href.startsWith("http") || href.startsWith("mailto:")) return;
      const path = normalize(href);
      if (path === pathname) {
        /* Query-only change on the same page: the pathname effect below never
           fires for it, so a bar started here would stick at 90% forever. */
        if (href.includes("?")) startTransition(() => router.push(href));
        return;
      }
      setPendingPath(path);
      startBar();
      startTransition(() => {
        router.push(href);
      });
    },
    [pathname, router, startBar],
  );

  const prefetch = useCallback(
    (href: string) => {
      try {
        router.prefetch(href);
      } catch {
        /* ignore */
      }
    },
    [router],
  );

  const isActive = useCallback(
    (href: string, exact = false) => {
      const target = pendingPath ?? pathname;
      if (exact) return target === href;
      return target === href || target.startsWith(href + "/");
    },
    [pathname, pendingPath],
  );

  const value = useMemo(
    () => ({
      pendingPath,
      isNavigating: pendingPath != null || visible,
      isPending: pendingPath != null && visible,
      go,
      prefetch,
      isActive,
    }),
    [pendingPath, visible, go, prefetch, isActive],
  );

  return (
    <NavContext.Provider value={value}>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-x-0 top-0 z-[100] h-[2.5px]",
          visible ? "opacity-100" : "opacity-0",
        )}
      >
        <div
          className="h-full bg-gradient-to-r from-brand to-ai will-change-[width]"
          style={{
            width: `${progress}%`,
            transition: progress === 100 ? "width 100ms linear" : "width 80ms linear",
            boxShadow: "0 0 10px color-mix(in srgb, var(--brand) 55%, transparent)",
          }}
        />
      </div>
      {children}
    </NavContext.Provider>
  );
}

/** Link with optimistic nav, hover prefetch, no smooth-scroll lag. */
export function FastLink({
  href,
  className,
  children,
  /**
   * Default undefined — Next's automatic mode — NOT true.
   *
   * `prefetch={true}` fetches the full RSC payload for every link in the
   * viewport, and the sidebar + bottom nav put ~20 of them there at first
   * paint, all pointing at force-dynamic routes. That fanned out dozens of
   * server renders competing with the Supabase hydration for the connection —
   * the exact fan-out the WARM_ROUTES trim above already removed once; the
   * hover/touch handlers below still deliver the instant-click feel.
   */
  prefetch: doPrefetch,
  replace,
  onClick,
  onMouseEnter,
  onTouchStart,
  ...rest
}: React.ComponentProps<typeof Link>) {
  const ctx = useContext(NavContext);
  const hrefStr = typeof href === "string" ? href : (href.pathname ?? "");

  return (
    <Link
      href={href}
      prefetch={doPrefetch}
      replace={replace}
      scroll={false}
      className={className}
      onMouseEnter={(e) => {
        onMouseEnter?.(e);
        if (ctx && hrefStr) ctx.prefetch(hrefStr);
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        if (ctx && hrefStr) ctx.prefetch(hrefStr);
      }}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !ctx) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (hrefStr.startsWith("/")) {
          e.preventDefault();
          ctx.go(hrefStr);
        }
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
