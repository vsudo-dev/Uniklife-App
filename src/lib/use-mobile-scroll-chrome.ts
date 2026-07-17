"use client";

import { useEffect, useState } from "react";

/** Phones only — not tablet (md+) or desktop. */
export const MOBILE_PHONE_MQ = "(max-width: 767.98px)";

/**
 * Mobile-phone chrome: hide top bar on scroll-down, show on scroll-up.
 * Native iOS / Android / Capacitor pattern. No-ops on tablet & desktop.
 */
export function useMobileScrollChrome() {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia(MOBILE_PHONE_MQ);
    let lastY = window.scrollY || 0;
    let currentHidden = false;
    let ticking = false;
    const DELTA = 10; // ignore micro jitter / trackpad noise
    const MIN_Y = 56; // always show near top of page

    function apply(nextHidden: boolean) {
      if (currentHidden === nextHidden) return;
      currentHidden = nextHidden;
      setHidden(nextHidden);
      try {
        document.documentElement.dataset.mobileTopHidden = nextHidden ? "1" : "0";
      } catch {
        /* ignore */
      }
    }

    function onScroll() {
      if (!mq.matches) {
        apply(false);
        lastY = window.scrollY || 0;
        return;
      }
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        const y = Math.max(0, window.scrollY || 0);
        const dy = y - lastY;

        if (y <= MIN_Y) {
          apply(false);
          lastY = y;
          return;
        }

        if (dy > DELTA) {
          apply(true); // down → hide
        } else if (dy < -DELTA) {
          apply(false); // up → show
        }
        lastY = y;
      });
    }

    function onMqChange() {
      if (!mq.matches) apply(false);
    }

    apply(false);
    lastY = window.scrollY || 0;

    window.addEventListener("scroll", onScroll, { passive: true });
    mq.addEventListener?.("change", onMqChange);
    mq.addListener?.(onMqChange);

    return () => {
      window.removeEventListener("scroll", onScroll);
      mq.removeEventListener?.("change", onMqChange);
      mq.removeListener?.(onMqChange);
      try {
        delete document.documentElement.dataset.mobileTopHidden;
      } catch {
        /* ignore */
      }
    };
  }, []);

  return { hidden };
}
