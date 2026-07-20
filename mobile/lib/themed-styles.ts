/**
 * Theme-aware StyleSheet helpers.
 *
 * RN `StyleSheet.create` freezes color strings at call time, so module-level
 * styles stay light forever after `applyTheme("dark")`. Use `createThemedStyles`
 * (or `useThemedStyles`) so styles rebuild whenever the theme mode changes.
 */
import { useMemo } from "react";
import {
  StyleSheet,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import type { AppColors } from "@/lib/theme";
import { useTheme } from "@/providers/theme-provider";

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/** Hook factory — call at module scope, use the returned hook in components. */
export function createThemedStyles<T extends NamedStyles<T>>(
  factory: (c: AppColors) => T | NamedStyles<T>,
) {
  return function useStyles(): T {
    const { colors, mode } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)) as T, [mode, colors]);
  };
}

/** One-off hook when you don't need a shared factory. */
export function useThemedStyles<T extends NamedStyles<T>>(
  factory: (c: AppColors) => T | NamedStyles<T>,
  deps: unknown[] = [],
): T {
  const { colors, mode } = useTheme();
  return useMemo(
    () => StyleSheet.create(factory(colors)) as T,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, colors, ...deps],
  );
}
