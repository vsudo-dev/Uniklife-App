/**
 * StyleSheet.create, with the app's typeface already applied.
 *
 * Most screens build their styles through createThemedStyles, which puts Inter on
 * every text style for them. The ones that do not — the auth screens, the tab bar,
 * the lesson player, the splash — used a bare StyleSheet.create and would have
 * kept rendering in Roboto or SF while the rest of the app moved to Inter. A
 * half-converted typeface is more obviously broken than no conversion at all, so
 * those call sites use `sheet()` instead and get the same treatment.
 *
 * This module holds the shared implementation; themed-styles imports applyInter
 * from here rather than keeping a second copy.
 */
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";
import { fontFor } from "@/lib/design";

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * Give every text style in the object its Inter face.
 *
 * A style counts as text when it declares a fontSize or fontWeight. fontWeight is
 * then removed: once fontFamily names a concrete face, iOS ignores the weight and
 * Android synthesises a fake bold from it, which is the smeared look the
 * two-weight rule exists to avoid.
 *
 * Styles that already name a fontFamily are left untouched, so deliberate choices
 * — the monospace referral code, the platform sans in the auth field — survive.
 */
export function applyInter<T>(styles: T): T {
  for (const name of Object.keys(styles as Record<string, unknown>)) {
    const style = (styles as Record<string, TextStyle>)[name];
    if (!style || typeof style !== "object") continue;
    const isText = "fontSize" in style || "fontWeight" in style;
    if (!isText || style.fontFamily) continue;
    style.fontFamily = fontFor(style.fontWeight);
    delete style.fontWeight;
  }
  return styles;
}

/** Drop-in replacement for StyleSheet.create on non-themed stylesheets. */
export function sheet<T extends NamedStyles<T>>(styles: T | NamedStyles<T>): T {
  return StyleSheet.create(applyInter(styles)) as T;
}
