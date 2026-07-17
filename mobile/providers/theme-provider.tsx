import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { applyTheme, colors, type ThemeMode } from "@/lib/theme";

const Context = createContext<{ mode: ThemeMode; setMode: (mode: ThemeMode) => void }>({
  mode: "light",
  setMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setCurrent] = useState<ThemeMode>("light");

  useEffect(() => {
    AsyncStorage.getItem("ub-theme")
      .then((saved) => {
        if (saved === "dark") {
          applyTheme("dark");
          setCurrent("dark");
        }
      })
      .catch(() => {
        /* ignore */
      });
  }, []);

  function setMode(next: ThemeMode) {
    applyTheme(next);
    setCurrent(next);
    void AsyncStorage.setItem("ub-theme", next);
  }

  return (
    <Context.Provider value={{ mode, setMode }}>
      <View key={mode} style={{ flex: 1, backgroundColor: colors.bg }}>
        {children}
      </View>
    </Context.Provider>
  );
}

export const useTheme = () => useContext(Context);
