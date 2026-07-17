"use client";

/**
 * PWA bootstrap — register service worker, standalone app chrome,
 * careful install prompt (not spammy), online/offline class on <html>.
 */

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { btn } from "@/components/ui/button";
import { syncThemeChrome } from "@/lib/theme";
import { cn } from "@/lib/utils";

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

    // Keep status bar / theme-color in sync with app light|dark (not OS only)
    syncThemeChrome();
    const themeObs = new MutationObserver(() => {
      syncThemeChrome();
    });
    themeObs.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

    // App vs browser chrome
    const syncStandalone = () => {
      if (isStandalone()) root.classList.add("ub-standalone");
      else root.classList.remove("ub-standalone");
    };
    syncStandalone();
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", syncStandalone);

    // Network status (subtle body class for CSS hooks)
    const syncOnline = () => {
      const off = !navigator.onLine;
      setOffline(off);
      root.classList.toggle("ub-offline", off);
    };
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);

    // Register SW (production only — avoid HMR cache hell in dev)
    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      void navigator.serviceWorker
        .register(SW_PATH, { scope: "/" })
        .then((reg) => {
          // Soft update check
          reg.update().catch(() => {});
          // New worker waiting → activate on next load (don't force mid-session)
          if (reg.waiting) {
            reg.waiting.postMessage("SKIP_WAITING");
          }
          reg.addEventListener("updatefound", () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener("statechange", () => {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                // Optional: could toast "Update available — refresh"
              }
            });
          });
        })
        .catch(() => {
          /* SW optional if path blocked */
        });
    }

    // Capture install prompt (Chrome/Edge/Android)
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
      // Delay so we don't fight first paint / onboarding
      window.setTimeout(() => {
        if (!isStandalone()) setShowInstall(true);
      }, 14000);
    };
    window.addEventListener("beforeinstallprompt", onBip);

    // iOS: show subtle tip if not installed (no native prompt API)
    const isIos =
      /iphone|ipad|ipod/i.test(navigator.userAgent) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    if (isIos && !isStandalone()) {
      try {
        if (localStorage.getItem(DISMISS_KEY) !== "1") {
          window.setTimeout(() => setShowInstall(true), 18000);
        }
      } catch {
        /* ignore */
      }
    }

    return () => {
      themeObs.disconnect();
      mq.removeEventListener?.("change", syncStandalone);
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("beforeinstallprompt", onBip);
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
            aria-label="Install Unikbiz"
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
                  Install Unikbiz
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
