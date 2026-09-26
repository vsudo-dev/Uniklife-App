"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { TrackerConfig, TrackerRole } from "@uniklife/tracker-core";

type Ctx = {
  config: TrackerConfig;
  userId: string | null;
  roles: TrackerRole[];
  isStaff: boolean;
  isAdmin: boolean;
};

const TrackerContext = createContext<Ctx | null>(null);

/**
 * Mount once, above every tracker screen. Re-renders when the host's auth
 * port reports a change so hooks below never hold a stale user id.
 */
export function TrackerProvider({ config, children }: { config: TrackerConfig; children: ReactNode }) {
  const auth = config.ports.auth;
  const [tick, setTick] = useState(0);
  const [roles, setRoles] = useState<TrackerRole[]>(() => auth.roles());

  useEffect(() => auth.onChange(() => setTick((t) => t + 1)), [auth]);
  useEffect(() => {
    let alive = true;
    auth.refreshRoles().then((r) => {
      if (alive) setRoles(r);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth, tick]);

  const value = useMemo<Ctx>(() => {
    const userId = auth.userId();
    return {
      config,
      userId,
      roles,
      isStaff: roles.includes("staff") || roles.includes("admin"),
      isAdmin: roles.includes("admin"),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config, roles, tick]);

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): Ctx {
  const ctx = useContext(TrackerContext);
  if (!ctx) throw new Error("useTracker must be used inside <TrackerProvider>");
  return ctx;
}

export function useTrackerConfig(): TrackerConfig {
  return useTracker().config;
}
