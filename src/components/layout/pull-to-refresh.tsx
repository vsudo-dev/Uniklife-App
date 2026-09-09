"use client";

/**
 * Pull-to-refresh for mobile web + installed PWA.
 * Native browser PTR is unreliable in standalone; this provides a consistent UX.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ArrowDown } from "@/components/ui/icons";
import { haptic } from "@/lib/haptics";
import { MOBILE_PHONE_MQ } from "@/lib/use-mobile-scroll-chrome";
import { cn } from "@/lib/utils";

const THRESHOLD = 68;
const MAX_PULL = 112;
const MIN_SPINNER_MS = 550;

function pageScrollY(): number {
  return (
    window.scrollY ||
    window.pageYOffset ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}

function isInteractiveTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  return !!t.closest(
    "input, textarea, select, [contenteditable='true'], [data-no-ptr], .ub-media-viewer, [role='dialog'], [role='listbox']",
  );
}

export function PullToRefresh() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const startX = useRef(0);
  const pulling = useRef(false);
  const armed = useRef(false);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const crossedThreshold = useRef(false);

  const setPullBoth = (v: number) => {
    pullRef.current = v;
    setPull(v);
  };

  const doRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setPullBoth(THRESHOLD);
    haptic("refresh");
    const started = Date.now();
    try {
      router.refresh();
      window.dispatchEvent(new CustomEvent("ub:pull-refresh"));
      try {
        const { refetchNow } = await import("@/lib/supabase/live");
        await refetchNow();
      } catch {
        /* offline / not connected — still soft-refresh UI */
      }
      const elapsed = Date.now() - started;
      if (elapsed < MIN_SPINNER_MS) {
        await new Promise((r) => window.setTimeout(r, MIN_SPINNER_MS - elapsed));
      }
      haptic("success");
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
      setPullBoth(0);
      pulling.current = false;
      armed.current = false;
    }
  }, [router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(MOBILE_PHONE_MQ);

    const onStart = (e: TouchEvent) => {
      if (!mq.matches || refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (isInteractiveTarget(e.target)) return;
      if (pageScrollY() > 2) {
        armed.current = false;
        return;
      }
      const t = e.touches[0];
      startY.current = t.clientY;
      startX.current = t.clientX;
      armed.current = true;
      pulling.current = false;
    };

    const onMove = (e: TouchEvent) => {
      if (!armed.current || refreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (pageScrollY() > 2 && !pulling.current) {
        armed.current = false;
        setPullBoth(0);
        return;
      }

      const t = e.touches[0];
      const dy = t.clientY - startY.current;
      const dx = t.clientX - startX.current;

      // Horizontal swipe / carousel — ignore
      if (!pulling.current && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
        armed.current = false;
        return;
      }

      if (dy <= 0) {
        if (pulling.current) {
          setPullBoth(0);
          pulling.current = false;
        }
        return;
      }

      // Resistance curve
      const resisted = Math.min(MAX_PULL, dy * 0.45);
      if (resisted > 4) {
        pulling.current = true;
        // Prevent native scroll bounce from fighting the gesture
        if (e.cancelable) e.preventDefault();
        setPullBoth(resisted);
        if (resisted >= THRESHOLD && !crossedThreshold.current) {
          crossedThreshold.current = true;
          haptic("pull");
        } else if (resisted < THRESHOLD) {
          crossedThreshold.current = false;
        }
      }
    };

    const onEnd = () => {
      if (!armed.current && !pulling.current) return;
      armed.current = false;
      crossedThreshold.current = false;
      if (refreshingRef.current) return;
      if (pullRef.current >= THRESHOLD) {
        void doRefresh();
      } else {
        pulling.current = false;
        setPullBoth(0);
      }
    };

    // non-passive touchmove so we can preventDefault while pulling
    window.addEventListener("touchstart", onStart, { passive: true, capture: true });
    window.addEventListener("touchmove", onMove, { passive: false, capture: true });
    window.addEventListener("touchend", onEnd, { passive: true, capture: true });
    window.addEventListener("touchcancel", onEnd, { passive: true, capture: true });

    return () => {
      window.removeEventListener("touchstart", onStart, true);
      window.removeEventListener("touchmove", onMove, true);
      window.removeEventListener("touchend", onEnd, true);
      window.removeEventListener("touchcancel", onEnd, true);
    };
  }, [doRefresh]);

  const visible = pull > 2 || refreshing;
  const ready = pull >= THRESHOLD || refreshing;
  const progress = Math.min(1, pull / THRESHOLD);

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 z-[45] flex justify-center",
        "transition-opacity duration-150",
        visible ? "opacity-100" : "opacity-0",
      )}
      style={{
        top: `calc(env(safe-area-inset-top, 0px) + ${Math.max(8, pull * 0.35)}px)`,
      }}
      aria-hidden={!visible}
    >
      <div
        className={cn(
          "flex size-10 items-center justify-center rounded-full border border-line bg-card shadow-lift",
          "ring-1 ring-black/[0.04] dark:ring-white/[0.06]",
          ready && "border-brand/30 bg-brand/10",
        )}
        style={{
          transform: `scale(${0.75 + progress * 0.25})`,
        }}
      >
        {refreshing ? (
          <Loader2 className="size-5 animate-spin text-brand" strokeWidth={2.2} />
        ) : (
          <ArrowDown
            className={cn(
              "size-5 text-ink-3 transition-transform duration-150",
              ready && "rotate-180 text-brand",
            )}
            strokeWidth={2.2}
            style={{ opacity: 0.45 + progress * 0.55 }}
          />
        )}
      </div>
    </div>
  );
}
