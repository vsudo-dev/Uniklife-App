"use client";

import { useEffect, useRef } from "react";
import { clearLiveContent, hydrate } from "@/lib/store";

const VISIBILITY_MIN_MS = 45_000;

/** One prefs hydrate + content clear per browser tab session. */
let sessionBooted = false;

/**
 * Boot / live connection for any shell that needs the client store.
 * Safe to mount in multiple layouts — connect is ref-counted; boot is once.
 */
export function StoreHydrator() {
  const lastVisibleRefetch = useRef(0);

  useEffect(() => {
    if (!sessionBooted) {
      sessionBooted = true;
      hydrate();
      clearLiveContent();
    }

    let cleanup: (() => void) | undefined;
    let cancelled = false;
    let liveMod: typeof import("@/lib/supabase/live") | null = null;

    void import("@/lib/supabase/live")
      .then((m) => {
        liveMod = m;
        return m.connectSupabase();
      })
      .then((c) => {
        if (cancelled) c();
        else cleanup = c;
      })
      .catch(() => {
        /* offline / schema */
      });

    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      clearLiveContent();
      void liveMod?.refetchNow?.({ force: true }).catch(() => {});
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastVisibleRefetch.current < VISIBILITY_MIN_MS) return;
      lastVisibleRefetch.current = now;
      void liveMod?.refetchNow?.().catch(() => {});
    };

    const onOnline = () => {
      void liveMod?.refetchNow?.({ force: true }).catch(() => {});
    };

    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);

    return () => {
      cancelled = true;
      cleanup?.();
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  return null;
}
