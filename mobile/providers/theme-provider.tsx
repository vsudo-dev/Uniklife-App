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

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setCurrent] = useState<ThemeMode>("light");
  const [ready, setReady] = useState(false);

  // Hydrate from storage (fallback: system scheme)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const saved = storage.getString(STORAGE_KEY);
        let next: ThemeMode = "light";
        if (saved === "dark" || saved === "light") {
          next = saved;
        } else {
          const sys = Appearance.getColorScheme();
          next = sys === "dark" ? "dark" : "light";
        }
        if (!cancelled) {
          applyTheme(next);
          setCurrent(next);
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          applyTheme("light");
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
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
    if (HEX.test(brand)) base.blue = brand;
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
      {/* key remounts subtree so components re-read theme on switch */}
      <View key={mode} style={{ flex: 1, backgroundColor: palette.bg }}>
        {children}
      </View>
    </Context.Provider>
  );
}

export const useTheme = () => useContext(Context);
