"use client";

import { useEffect, useRef } from "react";

/**
 * Re-run `load` every `ms` while the tab is visible, and once on return to it.
 *
 * Replaces the admin screens' unfiltered Realtime subscriptions to posts, rfqs,
 * profiles and businesses. Every one of those fired a full reload on ANY row
 * change platform-wide, so one open console multiplied the write load of the
 * whole site into reads. A console is not a live feed: a minute-old list with a
 * Refresh button is the right trade.
 */
export function useAdminPoll(load: () => unknown, ms = 60_000) {
  const ref = useRef(load);
  ref.current = load;

  useEffect(() => {
    if (typeof document === "undefined") return;
    let timer: number | null = null;
    const start = () => {
      if (timer == null) timer = window.setInterval(() => void ref.current(), ms);
    };
    const stop = () => {
      if (timer != null) window.clearInterval(timer);
      timer = null;
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void ref.current();
        start();
      } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms]);
}
