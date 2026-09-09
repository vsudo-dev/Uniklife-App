"use client";

/**
 * PWA bootstrap — register service worker, standalone app chrome,
 * careful install prompt (not spammy), online/offline class on <html>.
 */

import { useEffect, useState } from "react";
import { Download, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { setHapticsConfigEnabled } from "@/lib/haptics";
import { syncThemeChrome } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { listenForPushResubscribe, syncPushSubscription } from "@/lib/web-push";

const DISMISS_KEY = "ub-pwa-install-dismissed";
const SW_PATH = "/sw.js";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia("(display-mode: standalone)").matches;
  // iOS Safari
  const ios = "standalone" in navigator && (navigator as Navigator & { standalone?: boolean }).standalone;
  return mq || !!ios;
}

export function PwaProvider() {
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstall, setShowInstall] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    let cancelled = false;
    let offResubscribe: (() => void) | null = null;

    // Status bar once on boot — flipTheme() updates it on toggle (no MutationObserver loop)
    try {
      syncThemeChrome();
    } catch {
      /* ignore */
    }

    // Haptics follow remote mobile config (default on; PWA-only at fire time)
    setHapticsConfigEnabled(true);
    void import("@/lib/store")
      .then(({ getState }) => {
        setHapticsConfigEnabled(getState().mobileConfig?.features?.haptics !== false);
      })
      .catch(() => {});

    // App vs browser chrome — class gates PWA-only haptics
    const syncStandalone = () => {
      try {
        if (isStandalone()) root.classList.add("ub-standalone");
        else root.classList.remove("ub-standalone");
      } catch {
        /* ignore */
      }
    };
    syncStandalone();
    const mq = window.matchMedia("(display-mode: standalone)");
    // Safari < 14 fallback
    if (mq.addEventListener) mq.addEventListener("change", syncStandalone);
    else mq.addListener?.(syncStandalone);

    // Network status
    const syncOnline = () => {
      try {
        const off = !navigator.onLine;
        setOffline(off);
        root.classList.toggle("ub-offline", off);
      } catch {
        /* ignore */
      }
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    // Register SW (production only) — always check for updates (no SW script cache)
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register(SW_PATH, { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          reg.update().catch(() => {});
          if (reg.waiting) reg.waiting.postMessage("SKIP_WAITING");
          /* Reconcile the push subscription on every start.
             `pushsubscriptionchange` fires when the page is usually closed, so a
             worker message alone is not recovery — this is what actually
             re-stores a rotated endpoint and prunes the dead one. No-ops unless
             permission is already granted. */
          void syncPushSubscription();
        })
        .catch(() => {});
      offResubscribe = listenForPushResubscribe();
    } else if ("serviceWorker" in navigator) {
      /*
       * Development: evict any worker left behind on this origin.
       *
       * Registration is production-only, but one `next start` on localhost
       * installs a worker that outlives it and keeps answering the dev server
       * with its cached chunks. What you see then is Turbopack's "module
       * factory is not available" — the browser holding half of an older build.
       * Nothing should be cached while developing, so anything found here goes.
       */
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => void r.unregister()))
        .catch(() => {});
      if ("caches" in window) {
        void caches
          .keys()
          .then((keys) => keys.forEach((k) => void caches.delete(k)))
          .catch(() => {});
      }
    }

    // Install prompt (Chrome/Edge/Android) — delayed, non-blocking
    const onBip = (e: Event) => {
      e.preventDefault();
      const bip = e as BeforeInstallPromptEvent;
      setInstallEvt(bip);
      try {
        if (sessionStorage.getItem(DISMISS_KEY) === "1") return;
        if (localStorage.getItem(DISMISS_KEY) === "1") return;
      } catch {
        /* private mode */
      }
      window.setTimeout(() => {
        if (!cancelled && !isStandalone()) setShowInstall(true);
      }, 20000);
    };
    window.addEventListener("beforeinstallprompt", onBip);

    // iOS tip — only once, longer delay so it doesn't fight first navigation
    const isIos =
      /iphone|ipad|ipod/i.test(navigator.userAgent) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    if (isIos && !isStandalone()) {
      try {
        if (localStorage.getItem(DISMISS_KEY) !== "1") {
          window.setTimeout(() => {
            if (!cancelled && !isStandalone()) setShowInstall(true);
          }, 25000);
        }
      } catch {
        /* ignore */
      }
    }

    return () => {
      cancelled = true;
      if (mq.removeEventListener) mq.removeEventListener("change", syncStandalone);
      else mq.removeListener?.(syncStandalone);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("beforeinstallprompt", onBip);
      offResubscribe?.();
    };
  }, []);

  async function install() {
    if (installEvt) {
      await installEvt.prompt();
      try {
        await installEvt.userChoice;
      } catch {
        /* ignore */
      }
      setInstallEvt(null);
      setShowInstall(false);
      return;
    }
    // iOS path — just dismiss; copy is instructional
    setShowInstall(false);
  }

  function dismiss(permanent: boolean) {
    setShowInstall(false);
    try {
      if (permanent) localStorage.setItem(DISMISS_KEY, "1");
      else sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  const isIosHint =
    typeof navigator !== "undefined" &&
    /iphone|ipad|ipod/i.test(navigator.userAgent) &&
    !installEvt;

  return (
    <>
      {/* Slim offline strip — only when disconnected */}
      {offline && (
        <div
          className="pointer-events-none fixed inset-x-0 z-[95] flex justify-center px-3"
          style={{ top: "max(0.5rem, env(safe-area-inset-top))" }}
          role="status"
        >
          <span className="rounded-full border border-warning/25 bg-warning/15 px-3 py-1 text-[11px] font-bold text-warning shadow-soft backdrop-blur-md">
            Offline · showing cached shell
          </span>
        </div>
      )}

      {/* Install card — bottom sheet style, non-blocking */}
      {showInstall && !isStandalone() && (
        <div
          className={cn(
            "fixed inset-x-0 z-[92] flex justify-center px-3",
            "bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-6",
          )}
        >
          <div
            className={cn(
              "animate-sheet w-full max-w-md overflow-hidden rounded-[20px] border border-line bg-card/95 p-4 shadow-lift backdrop-blur-xl",
              "ring-1 ring-black/[0.04] dark:ring-white/[0.06]",
            )}
            role="dialog"
            aria-label="Install Uniklife"
          >
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/icons/icon-96.png"
                alt=""
                width={44}
                height={44}
                className="size-11 shrink-0 rounded-[12px] shadow-soft"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-extrabold tracking-tight text-ink">
                  Install Uniklife
                </p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">
                  {isIosHint
                    ? "Tap Share, then “Add to Home Screen” for the full app experience."
                    : "Add to your home screen — full-screen app, faster launch, works offline."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!isIosHint && (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className={btn("primary", "sm")}
                    >
                      <Download className="size-3.5" /> Install app
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => dismiss(false)}
                    className={btn("ghost", "sm")}
                  >
                    Not now
                  </button>
                  <button
                    type="button"
                    onClick={() => dismiss(true)}
                    className="text-[11px] font-semibold text-ink-3 hover:text-ink"
                  >
                    Don&apos;t ask again
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn-sm size-8 shrink-0"
                aria-label="Close"
                onClick={() => dismiss(false)}
              >
                <X className="size-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
