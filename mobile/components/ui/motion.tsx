/**
 * Motion primitives: numbers that count, bars that fill, rings that sweep.
 *
 * WHY
 *
 * The app had fifteen progress bars, every one a static `width: "58%"`. A bar that is
 * simply drawn at its final width is a picture of progress; a bar that fills is
 * progress happening. That difference is most of what separates a native-feeling
 * screen from a page that was designed for a browser and shipped in a WebView — and
 * it is why the leaderboard and referral screens read as converted rather than built.
 *
 * These are deliberately small and boring so they can be used everywhere without
 * thought. Nothing here owns layout: callers keep full control of size and colour.
 */

import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

/* ------------------------------- Counter --------------------------------- */

/**
 * Number that counts up to its value.
 *
 * Driven from JS with requestAnimationFrame rather than Reanimated. Animating text
 * CONTENT on the UI thread needs the animated-TextInput trick, which then fights the
 * Text styles it has to inherit; for a one-shot 600ms run on mount the frames cost
 * nothing and the result is predictable on both platforms.
 *
 * Re-runs when `value` changes so a pull-to-refresh that moves a number animates to
 * the new one instead of snapping.
 */
export function Counter({
  value,
  duration = 650,
  format,
  style,
}: {
  value: number;
  duration?: number;
  /** e.g. formatInr, or n => n.toLocaleString("en-IN") */
  format?: (n: number) => string;
  style?: StyleProp<TextStyle>;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    const start = from.current;
    const delta = value - start;
    if (delta === 0) {
      setShown(value);
      return;
    }
    const t0 = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / duration);
      // easeOutCubic: fast then settling, so the last digits land calmly instead of
      // stopping dead.
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + delta * eased));
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
      // Land on the target if unmounted mid-run, so a remount does not start from a
      // half-counted number.
      from.current = value;
    };
  }, [value, duration]);

  return (
    <Text style={style} numberOfLines={1}>
      {format ? format(shown) : String(shown)}
    </Text>
  );
}

/* -------------------------------- Meter ---------------------------------- */

/**
 * Horizontal progress bar that fills.
 *
 * `pct` is clamped, so a caller that computes 130% from a completed milestone gets a
 * full bar rather than one that overflows its track.
 */
export function Meter({
  pct,
  height = 8,
  color,
  trackColor,
  delay = 0,
  duration = 720,
  style,
}: {
  pct: number;
  height?: number;
  color: string;
  trackColor: string;
  /** Stagger a column of meters so they fill in sequence, not all at once. */
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const target = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const w = useSharedValue(0);

  useEffect(() => {
    w.value = withDelay(
      delay,
      withTiming(target, { duration, easing: Easing.out(Easing.cubic) }),
    );
  }, [target, delay, duration, w]);

  const fill = useAnimatedStyle(() => ({ width: `${w.value}%` }));

  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height / 2, backgroundColor: trackColor },
        style,
      ]}
    >
      <Animated.View
        style={[{ height, borderRadius: height / 2, backgroundColor: color }, fill]}
      />
    </View>
  );
}

/* ------------------------------ Segments --------------------------------- */

/**
 * Stepped meter — one segment per milestone, filled up to `done`.
 *
 * Used where progress is countable rather than continuous: "3 of 5 activated" is a
 * different fact from "62%", and drawing it as a smooth bar hides how many are left.
 */
export function Segments({
  total,
  done,
  color,
  trackColor,
  height = 8,
  gap = 4,
}: {
  total: number;
  done: number;
  color: string;
  trackColor: string;
  height?: number;
  gap?: number;
}) {
  const n = Math.max(1, total);
  return (
    <View style={[styles.segRow, { gap }]}>
      {Array.from({ length: n }, (_, i) => (
        <Meter
          key={i}
          pct={i < done ? 100 : 0}
          height={height}
          color={color}
          trackColor={trackColor}
          // Left to right, so the row reads as filling rather than blinking on.
          delay={i * 70}
          style={{ flex: 1 }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: "100%", overflow: "hidden" },
  segRow: { flexDirection: "row", alignItems: "center", width: "100%" },
});
