/**
 * Premium colorful-icon primitives (expo-native-ui + reicon).
 *
 * IconChip — squircle chip with a soft duo-tone gradient, a filled reicon
 * glyph and a matching tinted shadow. The one visual signature used across
 * tabs, quick actions, section markers and sheets so the app reads as one
 * trendy system rather than per-screen decoration.
 *
 * SpringPress — scale-spring pressable with optional selection haptic.
 */
import type { ComponentType, ReactNode } from "react";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";

export type ReiconProps = {
  size?: number;
  color?: string;
  weight?: "Filled" | "Outline";
  strokeWidth?: number;
};

/**
 * One chip, eleven names.
 *
 * These were eleven colour families, with `DARK_CHIP` and `DARK_GLYPH` holding
 * hardcoded dark-mode gradients — aubergine, maroon, bottle green, cyan — that
 * nothing in `theme.ts` could reach. Every repaint of the app left them exactly
 * as they were, which is a large part of why dark mode kept looking like several
 * designs at once.
 *
 * X's dark mode is calm because one accent carries everything. So every entry is
 * now the same chip: the brand on a quiet brand tint. The keys stay because the
 * call sites and the `TintName` type use them, and a name like "events" is still
 * a meaningful label for what a chip is FOR — it just no longer decides what
 * colour it is.
 */
const LIGHT_CHIP: readonly [string, string, string, string] = [
  "#14406E", // glyph — light.blue
  "#E7EDF6", // gradient from — light.softBlue
  "#F6F8FB", // gradient to — light.bg
  "rgba(20, 64, 110, 0.18)",
];
const DARK_CHIP_PAIR: readonly [string, string] = ["#26303B", "#18212B"]; // dark.card2 → dark.card
const DARK_GLYPH_COLOR = "#2B99E7"; // dark.blue

const TINT_NAMES = [
  "blue", "indigo", "violet", "pink", "rose", "orange",
  "amber", "emerald", "teal", "cyan", "sky",
] as const;

export type TintName = (typeof TINT_NAMES)[number];

export const TINTS = Object.fromEntries(
  TINT_NAMES.map((n) => [n, LIGHT_CHIP]),
) as Record<TintName, readonly [string, string, string, string]>;

const DARK_CHIP = Object.fromEntries(
  TINT_NAMES.map((n) => [n, DARK_CHIP_PAIR]),
) as Record<TintName, readonly [string, string]>;

const DARK_GLYPH = Object.fromEntries(
  TINT_NAMES.map((n) => [n, DARK_GLYPH_COLOR]),
) as Record<TintName, string>;

export function IconChip({
  icon: Icon,
  tint,
  size = 48,
  iconSize,
  weight = "Filled",
  isDark = false,
  glow = true,
  style,
}: {
  icon: ComponentType<ReiconProps>;
  tint: TintName;
  size?: number;
  iconSize?: number;
  weight?: "Filled" | "Outline";
  isDark?: boolean;
  /** Tinted drop shadow under the chip. */
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const [glyph, from, to, shadow] = TINTS[tint];
  const [dFrom, dTo] = DARK_CHIP[tint];
  return (
    <LinearGradient
      colors={isDark ? [dFrom, dTo] : [from, to]}
      start={{ x: 0.12, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: glow ? `0 5px 12px ${isDark ? "rgba(0,0,0,0.38)" : shadow}` : undefined,
        },
        style,
      ]}
    >
      <Icon
        size={iconSize ?? Math.round(size * 0.5)}
        color={isDark ? DARK_GLYPH[tint] : glyph}
        weight={weight}
      />
    </LinearGradient>
  );
}

const SPRING = { damping: 22, stiffness: 340, mass: 0.6 };

export function SpringPress({
  children,
  onPress,
  onLongPress,
  scaleTo = 0.94,
  hapticKind = "selection",
  style,
  accessibilityLabel,
  disabled = false,
}: {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  scaleTo?: number;
  hapticKind?: Parameters<typeof haptic>[0] | null;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  disabled?: boolean;
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      onPress={() => {
        if (disabled) return;
        if (hapticKind) haptic(hapticKind);
        onPress?.();
      }}
      onLongPress={onLongPress}
      onPressIn={() => {
        if (disabled) return;
        scale.value = withSpring(scaleTo, SPRING);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING);
      }}
      style={style}
    >
      <Animated.View style={anim}>{children}</Animated.View>
    </Pressable>
  );
}
