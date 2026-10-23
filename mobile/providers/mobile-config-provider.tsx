/* ---------------------------------------------------------------------------
   Mobile remote-config provider.

   Load order (so the UI never blocks on the network):
     1. defaults               → instant, always valid
     2. AsyncStorage/SQLite cache → last-known published config, offline-safe
     3. live Supabase           → newest, updates cache + state when it lands

   Re-fetches whenever the app returns to the foreground so an admin publish
   reaches devices without a restart. Exposes `useMobileConfig()`.
--------------------------------------------------------------------------- */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import { storage } from "@/lib/storage";
import { setHapticsEnabled } from "@/lib/haptics";
import { setTrackerFx } from "@uniklife/tracker-ui-native";
import { setBlurEnabled } from "@/components/glass-chrome";
import {
  coerceMobileConfig,
  defaultMobileConfig,
  fetchMobileConfig,
  type MobileConfig,
} from "@/lib/mobile-config";

const CACHE_KEY = "ub-mobile-config";
/** Brand color cached separately so the theme can read it synchronously on boot. */
export const BRAND_COLOR_KEY = "ub-brand-primary";

type Ctx = {
  config: MobileConfig;
  ready: boolean;
  refresh: () => Promise<void>;
};

const Context = createContext<Ctx>({
  config: defaultMobileConfig(),
  ready: false,
  refresh: async () => {},
});

function persist(cfg: MobileConfig) {
  try {
    storage.set(CACHE_KEY, cfg);
    storage.setString(BRAND_COLOR_KEY, cfg.branding.primaryColor);
  } catch {
    /* storage unavailable — state still lives in memory */
  }
}

export function MobileConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<MobileConfig>(() => {
    // Hydrate from cache immediately so the first paint already reflects admin.
    try {
      const cached = storage.get<unknown>(CACHE_KEY, null);
      if (cached) return coerceMobileConfig(cached);
    } catch {
      /* ignore */
    }
    return defaultMobileConfig();
  });
  const [ready, setReady] = useState(false);
  const appState = useRef(AppState.currentState);

  const apply = useCallback((cfg: MobileConfig) => {
    setConfig(cfg);
    setHapticsEnabled(cfg.features.haptics);
    setBlurEnabled(cfg.features.blurEffects);
    /* The tracker keeps its own module flags — it is a package, so it cannot
       reach into @/lib/haptics. Without this line the platform Haptics switch
       silenced every screen except the tracker, which is a kill-switch that
       does not kill. Sound is left on its own default; it is a louder promise
       than a buzz and does not belong behind a switch labelled Haptics. */
    setTrackerFx({ haptics: cfg.features.haptics });
    persist(cfg);
  }, []);

  const refresh = useCallback(async () => {
    const live = await fetchMobileConfig();
    if (live) apply(live);
  }, [apply]);

  // Keep the module flags in sync with whatever we hydrated from cache.
  useEffect(() => {
    setHapticsEnabled(config.features.haptics);
    setTrackerFx({ haptics: config.features.haptics });
    setBlurEnabled(config.features.blurEffects);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initial live fetch.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const live = await fetchMobileConfig();
      if (!cancelled && live) apply(live);
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [apply]);

  // Re-fetch on return to foreground.
  useEffect(() => {
    let lastRefresh = Date.now();
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      const prev = appState.current;
      appState.current = next;
      if (prev.match(/inactive|background/) && next === "active") {
        // Throttle: quick app switches should not refetch the config each time.
        if (Date.now() - lastRefresh < 30_000) return;
        lastRefresh = Date.now();
        void refresh();
      }
    });
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<Ctx>(() => ({ config, ready, refresh }), [config, ready, refresh]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useMobileConfig = () => useContext(Context);
