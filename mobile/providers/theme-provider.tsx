import AsyncStorage from "@react-native-async-storage/async-storage";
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

const STORAGE_KEY = "ub-theme";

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
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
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
    void AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const toggle = useCallback(() => {
    setMode(mode === "dark" ? "light" : "dark");
  }, [mode, setMode]);

  // Fresh colors object identity each mode change → useMemo styles rebuild
  const palette = useMemo(() => getColors(mode), [mode]);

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
