import { storage } from "@/lib/storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Appearance, View } from "react-native";
import { readableOn } from "@/lib/color";
import {
  applyTheme,
  getColors,
  type AppColors,
  type ThemeMode,
} from "@/lib/theme";
import { useMobileConfig } from "@/providers/mobile-config-provider";

const STORAGE_KEY = "ub-theme";

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

type ThemeContextValue = {
  mode: ThemeMode;
  isDark: boolean;
  colors: AppColors;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
  ready: boolean;
};

const Context = createContext<ThemeContextValue>({
  mode: "light",
  isDark: false,
  colors: getColors("light"),
  setMode: () => {},
  toggle: () => {},
  ready: false,
});

/**
 * The saved theme is read synchronously, in the initializer — not in an effect.
 *
 * It used to start at "light" and correct itself one tick later, and because
 * the subtree is keyed on `mode` (below), that correction REMOUNTED the entire
 * app for every dark-mode user on every cold start: all providers, the whole
 * Stack, every screen effect re-run, every cached hook re-mounted — plus a
 * visible white flash first. `storage.getString` is synchronous, so the right
 * value is available before the first render ever happens; the key now only
 * changes when a person actually toggles the theme, where a remount is the
 * point.
 */
function initialMode(): ThemeMode {
  try {
    const saved = storage.getString(STORAGE_KEY);
    const mode: ThemeMode =
      saved === "dark" || saved === "light"
        ? saved
        : Appearance.getColorScheme() === "dark"
          ? "dark"
          : "light";
    applyTheme(mode);
    return mode;
  } catch {
    applyTheme("light");
    return "light";
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setCurrent] = useState<ThemeMode>(initialMode);
  const [ready, setReady] = useState(false);

  // The nav-bar / status-bar side effects still belong after mount.
  useEffect(() => {
    applyTheme(mode);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    applyTheme(next);
    setCurrent(next);
    storage.setString(STORAGE_KEY, next);
  }, []);

  const toggle = useCallback(() => {
    setMode(mode === "dark" ? "light" : "dark");
  }, [mode, setMode]);

  // Admin-published brand color (system_settings.mobile_app → branding).
  const { config } = useMobileConfig();
  const brand = config.branding.primaryColor;

  // Fresh colors object identity each mode change → useMemo styles rebuild.
  // The admin brand color overrides the palette's blue so tabs, links and CTAs
  // recolor live when an admin republishes.
  const palette = useMemo(() => {
    const base = getColors(mode);
    if (HEX.test(brand)) {
      /* The published brand colour is picked against a white page. Applied raw
         to dark mode it can be unreadable — #14406E measured 1.51:1 on the dark
         ground, which is why every brand-coloured chip and handle had all but
         disappeared. readableOn keeps the admin's hue and lifts it only as far
         as it must to clear the surface it is drawn on. Light mode passes
         already, so it is returned untouched there. */
      base.blue = readableOn(brand, base.card);
    }
    return base;
  }, [mode, brand]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === "dark",
      colors: palette,
      setMode,
      toggle,
      ready,
    }),
    [mode, palette, setMode, toggle, ready],
  );

  return (
    <Context.Provider value={value}>
      {/* Smooth reconciliation without subtree remounting */}
      <View style={{ flex: 1, backgroundColor: palette.bg }}>
        {children}
      </View>
    </Context.Provider>
  );
}

export const useTheme = () => useContext(Context);
