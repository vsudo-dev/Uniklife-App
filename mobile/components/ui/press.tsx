/**
 * Canonical interaction primitives.
 *
 * Every tappable surface in the app should be one of these — not a bare
 * `Pressable`. A bare Pressable gives no press state, no haptic, no
 * accessibility role and no minimum touch target, which is why taps across the
 * app felt dead and inconsistent.
 *
 * Guarantees provided here, once, for all call sites:
 *  · visible press feedback (spring scale + optional dim), interruptible
 *  · one haptic per press, from the shared `haptic()` map (admin-toggleable)
 *  · accessibilityRole / Label / State wired, including `busy` and `disabled`
 *  · ≥44×44pt effective target via auto `hitSlop` on small controls
 *  · async `onPress` is single-flight — the second tap of a double-tap is
 *    dropped while the first is still in flight (prevents duplicate posts,
 *    double charges, double navigation pushes)
 *
 *  Touchable — base wrapper for cards, rows, custom content
 *  Btn       — labelled button with variants + loading state
 *  IconBtn   — icon-only control with a guaranteed hit target
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type Insets,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { fontFor } from "@/lib/design";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { haptic, type HapticKind } from "@/lib/haptics";
import { alpha, gradientFor, onColor, shade } from "@/lib/color";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** iOS HIG / Material minimum tappable size. */
export const MIN_TARGET = 44;

const SPRING = { damping: 20, stiffness: 320, mass: 0.55 };

/** hitSlop needed to grow a `size`-pt control to MIN_TARGET. */
export function slopFor(size: number): number {
  return Math.max(0, Math.ceil((MIN_TARGET - size) / 2));
}

type BaseProps = {
  /**
   * Return value is ignored, except that a Promise opts the press into the
   * single-flight guard. Typed `unknown` rather than `void` so idiomatic
   * short-circuit handlers (`() => cond && doThing()`) stay valid — Pressable
   * accepts those, and tightening it would only force churn at call sites.
   */
  onPress?: () => unknown;
  onLongPress?: () => void;
  disabled?: boolean;
  /** Haptic on press; `null` opts out (e.g. inside a scroll-heavy list row). */
  haptics?: HapticKind | null;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  /** Marks the control as currently-selected for screen readers. */
  selected?: boolean;
  /** Checked state for checkbox / radio / switch roles. */
  checked?: boolean;
  testID?: string;
};

/* ------------------------------------------------------------------ *
 * Touchable — the base
 * ------------------------------------------------------------------ */

export type TouchableProps = BaseProps & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Press scale target. `1` disables the scale (use `dim` alone). */
  scaleTo?: number;
  /** Opacity at full press. `1` disables dimming. */
  dimTo?: number;
  /** Uniform hitSlop or Insets. */
  hitSlop?: number | Insets;
  accessibilityRole?: "button" | "link" | "tab" | "checkbox" | "radio" | "switch" | "none";
  /** Measure the control — e.g. to position a segmented underline. */
  onLayout?: (e: LayoutChangeEvent) => void;
};

export function Touchable({
  children,
  style,
  scaleTo = 0.97,
  dimTo = 0.9,
  hitSlop,
  onPress,
  onLongPress,
  onLayout,
  disabled = false,
  haptics = "light",
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = "button",
  selected,
  checked,
  testID,
}: TouchableProps) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  // Single-flight guard: a ref (not state) so the check is synchronous and the
  // second tap of a rapid double-tap is dropped before it can schedule work.
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const press = useCallback(() => {
    if (disabled || inFlight.current || !onPress) return;
    if (haptics) haptic(haptics);
    const result = onPress();
    if (!(result instanceof Promise)) return;
    inFlight.current = true;
    setBusy(true);
    void result.finally(() => {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    });
  }, [disabled, haptics, onPress]);

  const down = useCallback(() => {
    if (disabled) return;
    if (scaleTo !== 1) scale.value = withSpring(scaleTo, SPRING);
    if (dimTo !== 1) opacity.value = withTiming(dimTo, { duration: 90 });
  }, [disabled, dimTo, opacity, scale, scaleTo]);

  const up = useCallback(() => {
    scale.value = withSpring(1, SPRING);
    opacity.value = withTiming(1, { duration: 140 });
  }, [opacity, scale]);

  return (
    <AnimatedPressable
      testID={testID}
      disabled={disabled}
      accessible
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{
        disabled: disabled || busy,
        busy,
        ...(selected === undefined ? null : { selected }),
        ...(checked === undefined ? null : { checked }),
      }}
      hitSlop={hitSlop}
      onLayout={onLayout}
      onPress={press}
      onLongPress={
        onLongPress
          ? () => {
              if (disabled) return;
              haptic("medium");
              onLongPress();
            }
          : undefined
      }
      onPressIn={down}
      onPressOut={up}
      style={[style, anim]}
    >
      {children}
    </AnimatedPressable>
  );
}

/* ------------------------------------------------------------------ *
 * Btn — labelled button
 * ------------------------------------------------------------------ */

export type BtnVariant =
  | "primary" // filled brand gradient — one per screen
  | "tonal" // soft brand fill, secondary weight
  | "neutral" // card fill + hairline, tertiary
  | "ghost" // text only
  | "danger"; // destructive

export type BtnSize = "sm" | "md" | "lg";

const SIZES: Record<BtnSize, { h: number; px: number; font: number; radius: number; gap: number }> = {
  sm: { h: 34, px: 12, font: 13, radius: 11, gap: 6 },
  md: { h: 44, px: 16, font: 14.5, radius: 14, gap: 7 },
  lg: { h: 52, px: 20, font: 15.5, radius: 16, gap: 8 },
};

export type BtnProps = BaseProps & {
  label: string;
  variant?: BtnVariant;
  size?: BtnSize;
  /** Rendered left of the label; receives the resolved ink color. */
  icon?: (color: string, size: number) => ReactNode;
  /** Stretch to the container width. */
  block?: boolean;
  /** Force the spinner (e.g. state owned by the parent). */
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
};

export function Btn({
  label,
  variant = "primary",
  size = "md",
  icon,
  block = false,
  loading = false,
  style,
  labelStyle,
  onPress,
  onLongPress,
  disabled = false,
  haptics,
  accessibilityLabel,
  accessibilityHint,
  selected,
  testID,
}: BtnProps) {
  const { colors, isDark } = useTheme();
  const [selfBusy, setSelfBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const dims = SIZES[size];
  const busy = loading || selfBusy;
  const off = disabled || busy;

  // Default haptic weight tracks the button's prominence.
  const kind: HapticKind | null =
    haptics === undefined
      ? variant === "primary"
        ? "medium"
        : variant === "danger"
          ? "warning"
          : "light"
      : haptics;

  const ink =
    variant === "primary"
      ? onColor(colors.blue)
      : variant === "danger"
        ? colors.white
        : variant === "tonal"
          ? colors.blue
          : variant === "ghost"
            ? colors.blue
            : colors.text;

  const fill: ViewStyle =
    variant === "tonal"
      ? { backgroundColor: colors.blueSoft }
      : variant === "neutral"
        ? {
            backgroundColor: colors.card2,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
          }
        : variant === "ghost"
          ? { backgroundColor: "transparent" }
          : variant === "danger"
            ? { backgroundColor: colors.danger }
            : {};

  const handle = useCallback(() => {
    if (!onPress) return;
    const result = onPress();
    if (!(result instanceof Promise)) return;
    setSelfBusy(true);
    void result.finally(() => {
      if (alive.current) setSelfBusy(false);
    });
  }, [onPress]);

  const body = (
    <View style={[styles.row, { gap: dims.gap, opacity: busy ? 0 : 1 }]}>
      {icon ? icon(ink, Math.round(dims.font + 2)) : null}
      <Text
        numberOfLines={1}
        style={[
          {
            color: ink,
            fontSize: dims.font,
            /* fontFamily, not fontWeight. This style is inline, so it never
               passes through `applyInter()` in lib/sheet.ts — a bare weight
               here falls back to the system face, which meant the single most
               prominent text on any screen ("Enroll", "Join", "Pay ₹…") was
               rendering in Roboto/SF while the card text just above it was
               Inter. On Android the 800 was also being synthesised into the
               smeared fake-bold lib/design.ts exists to avoid. */
            fontFamily: fontFor(variant === "ghost" ? 700 : 800),
            letterSpacing: -0.2,
          },
          labelStyle,
        ]}
      >
        {label}
      </Text>
    </View>
  );

  const frame: ViewStyle = {
    height: dims.h,
    paddingHorizontal: variant === "ghost" ? Math.round(dims.px * 0.5) : dims.px,
    borderRadius: dims.radius,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: block ? "stretch" : "flex-start",
    overflow: "hidden",
  };

  return (
    <Touchable
      testID={testID}
      onPress={handle}
      onLongPress={onLongPress}
      disabled={off}
      haptics={kind}
      // Fall back to the visible label so no button is unlabelled to a reader.
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      selected={selected}
      scaleTo={0.975}
      dimTo={variant === "ghost" ? 0.55 : 0.94}
      style={[
        frame,
        fill,
        variant === "primary" && {
          boxShadow: shadow(0, 6, 14, colors.blue, isDark ? 0.34 : 0.26),
        },
        disabled && { opacity: 0.45 },
        style,
      ]}
    >
      {variant === "primary" ? (
        <LinearGradient
          colors={gradientFor(colors.blue)}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {body}
      {busy ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={styles.center}>
            <ActivityIndicator size="small" color={ink} />
          </View>
        </View>
      ) : null}
    </Touchable>
  );
}

/* ------------------------------------------------------------------ *
 * IconBtn — icon-only
 * ------------------------------------------------------------------ */

export type IconBtnProps = BaseProps & {
  /** Receives the resolved ink color + glyph size. */
  icon: (color: string, size: number) => ReactNode;
  /** Visual diameter. Hit target is padded to MIN_TARGET automatically. */
  size?: number;
  glyphSize?: number;
  variant?: "plain" | "tonal" | "solid" | "veil";
  /** Overrides the variant ink. */
  color?: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function IconBtn({
  icon,
  size = 36,
  glyphSize,
  variant = "plain",
  color,
  active = false,
  style,
  onPress,
  onLongPress,
  disabled = false,
  haptics = "light",
  accessibilityLabel,
  accessibilityHint,
  selected,
  testID,
}: IconBtnProps) {
  const { colors, isDark } = useTheme();

  const ink =
    color ??
    (active
      ? colors.blue
      : variant === "solid"
        ? onColor(colors.blue)
        : variant === "veil"
          ? colors.white
          : colors.text);

  const fill: ViewStyle =
    variant === "tonal"
      ? { backgroundColor: active ? colors.blueSoft : colors.card2 }
      : variant === "solid"
        ? { backgroundColor: colors.blue }
        : variant === "veil"
          ? { backgroundColor: alpha(isDark ? "#000000" : "#0A0A0B", 0.42) }
          : {};

  return (
    <Touchable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      haptics={haptics}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      selected={selected}
      hitSlop={slopFor(size)}
      scaleTo={0.9}
      dimTo={0.6}
      style={[
        {
          width: size,
          height: size,
          borderRadius: variant === "plain" ? size / 2 : size * 0.3,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
        },
        fill,
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {icon(ink, glyphSize ?? Math.round(size * 0.52))}
    </Touchable>
  );
}

const styles = sheet({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
