"use client";

import { useEffect } from "react";
import { clearLiveContent, hydrate } from "@/lib/store";

/** One prefs hydrate + content clear per browser tab session. */
let sessionBooted = false;

/**
 * Boot / live connection for any shell that needs the client store.
 * Safe to mount in multiple layouts — connect is ref-counted; boot is once.
 */
export function StoreHydrator() {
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
      // Shared 60s staleness gate with window focus + the content poll, so a
      // tab return re-reads once, and only when the store is actually stale.
      void liveMod?.refetchIfStale?.().catch(() => {});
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
