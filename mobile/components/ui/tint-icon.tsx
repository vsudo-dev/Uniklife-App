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
  blue: ["#2563EB", "#DBEAFE", "#EFF6FF", "rgba(37,99,235,0.35)"],
  indigo: ["#4F46E5", "#E0E7FF", "#EEF2FF", "rgba(79,70,229,0.35)"],
  violet: ["#7C3AED", "#EDE9FE", "#F5F3FF", "rgba(124,58,237,0.35)"],
  pink: ["#DB2777", "#FCE7F3", "#FDF2F8", "rgba(219,39,119,0.32)"],
  rose: ["#E11D48", "#FFE4E6", "#FFF1F2", "rgba(225,29,72,0.32)"],
  orange: ["#EA580C", "#FFEDD5", "#FFF7ED", "rgba(234,88,12,0.35)"],
  amber: ["#D97706", "#FEF3C7", "#FFFBEB", "rgba(217,119,6,0.35)"],
  emerald: ["#059669", "#D1FAE5", "#ECFDF5", "rgba(5,150,105,0.32)"],
  teal: ["#0D9488", "#CCFBF1", "#F0FDFA", "rgba(13,148,136,0.32)"],
  cyan: ["#0891B2", "#CFFAFE", "#ECFEFF", "rgba(8,145,178,0.32)"],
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
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.85, y: 1 }}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.34,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: glow ? `0 4px 10px ${isDark ? "rgba(0,0,0,0.35)" : shadow}` : undefined,
        },
        style,
      ]}
    >
      <Icon
        size={iconSize ?? Math.round(size * 0.52)}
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
