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
import { applyInter } from "@/lib/sheet";
import type { AppColors } from "@/lib/theme";
import { useTheme } from "@/providers/theme-provider";

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Inter is applied here, in one place, rather than across a hundred stylesheets.
 *
 * The blueprint ships two faces and expects hierarchy to come from size and
 * colour rather than weight. Doing that by hand would be a hundred chances to
 * miss one and leave a screen on the system font, and half-applied typography
 * looks worse than none. Most styled Text in this app is built by these two
 * helpers, so this is the choke point; `sheet()` covers the rest.
 *
 * Not covered: inline `style={{ fontWeight: "700" }}` at a call site. Rare here,
 * and they stay on the system font until moved into a stylesheet.
 *
 * See applyInter in lib/sheet.ts for what it does and why fontWeight is dropped.
 */

/** Hook factory — call at module scope, use the returned hook in components. */
export function createThemedStyles<T extends NamedStyles<T>>(
  factory: (c: AppColors) => T | NamedStyles<T>,
) {
  return function useStyles(): T {
    const { colors, mode } = useTheme();
    return useMemo(
      () => StyleSheet.create(applyInter(factory(colors))) as T,
      [mode, colors],
    );
  };
}

/** One-off hook when you don't need a shared factory. */
export function useThemedStyles<T extends NamedStyles<T>>(
  factory: (c: AppColors) => T | NamedStyles<T>,
  deps: unknown[] = [],
): T {
  const { colors, mode } = useTheme();
  return useMemo(
    () => StyleSheet.create(applyInter(factory(colors))) as T,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, colors, ...deps],
  );
}
