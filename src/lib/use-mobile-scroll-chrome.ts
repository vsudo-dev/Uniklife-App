"use client";

import { useEffect, useState } from "react";

/** Phones only — not tablet (md+) or desktop. */
export const MOBILE_PHONE_MQ = "(max-width: 767.98px)";

function scrollY(): number {
  if (typeof window === "undefined") return 0;
  return (
    window.scrollY ||
    window.pageYOffset ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}

/**
 * Mobile-phone chrome: hide top bar on scroll-down, show on scroll-up.
 * Works in mobile web and installed PWA (standalone).
 */
export function useMobileScrollChrome() {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mq = window.matchMedia(MOBILE_PHONE_MQ);
    let lastY = scrollY();
    let currentHidden = false;
    let ticking = false;
    const DELTA = 6; // small enough to feel responsive on touch
    const MIN_Y = 48; // always show near top of page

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

    function evaluate() {
      if (!mq.matches) {
        apply(false);
        lastY = scrollY();
        return;
      }

      const y = Math.max(0, scrollY());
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
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        ticking = false;
        evaluate();
      });
    }

    function onMqChange() {
      if (!mq.matches) apply(false);
    }

    apply(false);
    lastY = scrollY();

    // capture: true so nested/scroll-chained pages still report
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    // touchmove helps some WebViews that delay scroll events
    window.addEventListener("touchmove", onScroll, { passive: true });
    if (mq.addEventListener) mq.addEventListener("change", onMqChange);
    else mq.addListener?.(onMqChange);

    return () => {
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("touchmove", onScroll);
      if (mq.removeEventListener) mq.removeEventListener("change", onMqChange);
      else mq.removeListener?.(onMqChange);
      try {
        delete document.documentElement.dataset.mobileTopHidden;
      } catch {
        /* ignore */
      }
    };
  }, []);

  return { hidden };
}
