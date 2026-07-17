"use client";

import { useEffect } from "react";
import { hydrate } from "@/lib/store";

/**
 * Loads persisted UI prefs after mount, then connects Supabase live data.
 * Live layer is dynamically imported so auth pages (login/signup) don't pull
 * the full live↔store graph into the SSR module factory for those routes.
 */
export function StoreHydrator() {
  useEffect(() => {
    hydrate();
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    void import("@/lib/supabase/live")
      .then(({ connectSupabase }) => connectSupabase())
      .then((c) => {
        if (cancelled) c();
        else cleanup = c;
      })
      .catch(() => {
        /* offline / schema — stay on local store */
      });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);
  return null;
}
