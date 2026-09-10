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

/** Trendy tint pairs — [glyph, gradFrom, gradTo, shadow]. */
export const TINTS = {
  blue: ["#14406E", "#DBEAFE", "#EFF6FF", "rgba(20, 64, 110,0.35)"],
  indigo: ["#14406E", "#E0E7FF", "#EEF2FF", "rgba(20, 64, 110,0.35)"],
  violet: ["#14406E", "#EDE9FE", "#F5F3FF", "rgba(20, 64, 110,0.35)"],
  pink: ["#8A6A1F", "#FCE7F3", "#FDF2F8", "rgba(219,39,119,0.32)"],
  rose: ["#8A6A1F", "#FFE4E6", "#FFF1F2", "rgba(225,29,72,0.32)"],
  orange: ["#EA580C", "#FFEDD5", "#FFF7ED", "rgba(234,88,12,0.35)"],
  amber: ["#8A6A1F", "#F5EFE0", "#F5EFE0", "rgba(217,119,6,0.35)"],
  emerald: ["#14406E", "#E7EDF6", "#E7EDF6", "rgba(5,150,105,0.32)"],
  teal: ["#14406E", "#CCFBF1", "#F0FDFA", "rgba(20, 64, 110,0.32)"],
  cyan: ["#14406E", "#CFFAFE", "#ECFEFF", "rgba(20, 64, 110,0.32)"],
  sky: ["#0284C7", "#E0F2FE", "#F0F9FF", "rgba(2,132,199,0.32)"],
} as const;

export type TintName = keyof typeof TINTS;

const DARK_CHIP: Record<TintName, [string, string]> = {
  blue: ["#16294F", "#0F1D3A"],
  indigo: ["#221F4F", "#171536"],
  violet: ["#2C1B4F", "#1E1338"],
  pink: ["#43152E", "#2E0F20"],
  rose: ["#471421", "#301016"],
  orange: ["#40200C", "#2C1608"],
  amber: ["#3D2A08", "#2A1D06"],
  emerald: ["#0E3327", "#0A241C"],
  teal: ["#0C332F", "#082421"],
  cyan: ["#0B3341", "#07242E"],
  sky: ["#0C2E44", "#082130"],
};

const DARK_GLYPH: Record<TintName, string> = {
  blue: "#7CA5F8", indigo: "#9BA3F5", violet: "#B79CF6", pink: "#F397C4",
  rose: "#F79BAB", orange: "#F8A268", amber: "#F5BE58", emerald: "#5DD3A8",
  teal: "#5CD1C6", cyan: "#67D3EC", sky: "#68C1F0",
};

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
