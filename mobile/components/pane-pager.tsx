/**
 * Full-width horizontal pager — X / Twitter Home behaviour.
 *
 * Two (or more) panes sit side by side and follow the finger 1:1. Release
 * springs to the nearest page. A short rubber-band at the ends; an overscroll
 * past the last page can hand off to the next bottom tab.
 *
 * This is not the peek-then-swap used by SwipeTabPager. That gesture is for
 * changing screens; this one is for changing panes on the same screen, so the
 * incoming page is already on stage while you drag.
 */
import { Children, useEffect, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";

const PAGE_SPRING = { damping: 28, stiffness: 280, mass: 0.72 };
const SNAP_SPRING = { damping: 32, stiffness: 340, mass: 0.6 };

export function PanePager({
  index,
  onIndexChange,
  progress,
  onOverscroll,
  children,
}: {
  /** Settled page, 0-based. Taps update this; the pager springs to match. */
  index: number;
  onIndexChange: (next: number) => void;
  /** 0 … count-1, including fractional values while the finger is down. */
  progress: SharedValue<number>;
  /** Fired when the user flings past the last (1) or first (-1) page. */
  onOverscroll?: (dir: -1 | 1) => void;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const panes = Children.toArray(children);
  const count = panes.length;
  const start = useSharedValue(index);
  const dragging = useSharedValue(false);

  useEffect(() => {
    if (dragging.value) return;
    const settled = Math.round(progress.value);
    if (settled === index && Math.abs(progress.value - index) < 0.02) return;
    progress.value = reduceMotion
      ? index
      : withSpring(index, PAGE_SPRING);
  }, [index, progress, reduceMotion, dragging]);

  const commit = (next: number) => {
    const clamped = Math.max(0, Math.min(count - 1, next));
    if (clamped !== index) {
      haptic("segment");
      onIndexChange(clamped);
    }
  };

  const overscroll = (dir: -1 | 1) => {
    onOverscroll?.(dir);
  };

  const canOverscroll = !!onOverscroll;

  const pan = Gesture.Pan()
    .activeOffsetX([-22, 22])
    .failOffsetY([-16, 16])
    .onBegin(() => {
      cancelAnimation(progress);
      start.value = progress.value;
      dragging.value = true;
    })
    .onUpdate((e) => {
      const raw = start.value - e.translationX / Math.max(width, 1);
      const lo = 0;
      const hi = Math.max(0, count - 1);
      if (raw < lo) {
        progress.value = lo + (raw - lo) * 0.32;
      } else if (raw > hi) {
        progress.value = hi + (raw - hi) * 0.32;
      } else {
        progress.value = raw;
      }
    })
    .onEnd((e) => {
      dragging.value = false;
      const hi = Math.max(0, count - 1);
      const vx = e.velocityX;
      const projected = progress.value - (vx / Math.max(width, 1)) * 0.28;
      let target = Math.round(projected);
      if (vx < -850) target = Math.ceil(progress.value - 0.08);
      else if (vx > 850) target = Math.floor(progress.value + 0.08);
      target = Math.max(0, Math.min(hi, target));

      const pastLast =
        progress.value > hi + 0.16 || (progress.value > hi + 0.05 && vx < -950);
      const pastFirst =
        progress.value < -0.16 || (progress.value < -0.05 && vx > 950);
      if (pastLast && canOverscroll) {
        runOnJS(overscroll)(1);
        progress.value = reduceMotion ? hi : withSpring(hi, SNAP_SPRING);
        return;
      }
      if (pastFirst && canOverscroll) {
        runOnJS(overscroll)(-1);
        progress.value = reduceMotion ? 0 : withSpring(0, SNAP_SPRING);
        return;
      }

      progress.value = reduceMotion ? target : withSpring(target, PAGE_SPRING);
      runOnJS(commit)(target);
    })
    .onFinalize(() => {
      dragging.value = false;
    });

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * width }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View style={{ flex: 1, overflow: "hidden" }}>
        <Animated.View
          style={[
            {
              flexDirection: "row",
              height: "100%",
              width: width * count,
            },
            rowStyle,
          ]}
        >
          {panes.map((child, i) => (
            <View key={i} style={{ width, height: "100%" }}>
              {child}
            </View>
          ))}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
