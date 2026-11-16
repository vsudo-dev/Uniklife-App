/**
 * Feed motion primitives — small, UI-thread, reduce-motion aware.
 *
 *  · cardEntering   fade + 10px rise for a card the FIRST time its id mounts in
 *                   this app session. FlatList unmounts rows outside its window
 *                   and remounts them on the way back; replaying the entrance
 *                   then reads as flicker, so ids are remembered module-wide.
 *  · usePop         spring "pop" scale for toggles (bookmark), fired on press so
 *                   it lands with the optimistic state flip, not the network.
 *  · AnimatedCount  a count that rolls up/down a few px when it changes —
 *                   only the changed number animates, never on first paint.
 *
 * Every entry point checks the OS "reduce motion" setting and becomes a no-op.
 */
import { useCallback, useEffect, useRef } from "react";
import { type StyleProp, type TextStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type EntryAnimationsValues,
} from "react-native-reanimated";

const entered = new Set<string>();

/**
 * Entering animation for a feed card, or undefined when it should appear still.
 * Stagger only applies to the first screenful (index < 5) so cards streaming in
 * while scrolling are never held back.
 */
export function cardEntering(id: string, index: number, reduce: boolean) {
  if (reduce || entered.has(id)) return undefined;
  entered.add(id);
  const delay = index < 5 ? index * 45 : 0;
  return (_v: EntryAnimationsValues) => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 10 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: 240 })),
        transform: [
          {
            translateY: withDelay(
              delay,
              withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) }),
            ),
          },
        ],
      },
    };
  };
}

/** Spring pop: 1 → 0.8 → overshoot back to 1. Returns [style, fire]. */
export function usePop() {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const fire = useCallback(() => {
    if (reduce) return;
    cancelAnimation(s);
    s.value = withSequence(
      withTiming(0.8, { duration: 70 }),
      withSpring(1, { damping: 9, stiffness: 420, mass: 0.6 }),
    );
  }, [reduce, s]);
  return [style, fire] as const;
}

function rollIn(dir: number) {
  return (_v: EntryAnimationsValues) => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 7 * dir }] },
      animations: {
        opacity: withTiming(1, { duration: 160 }),
        transform: [
          { translateY: withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) }) },
        ],
      },
    };
  };
}

/** A number that rolls in from below when it rises and from above when it falls. */
export function AnimatedCount({
  value,
  style,
  format,
}: {
  value: number;
  style?: StyleProp<TextStyle>;
  format?: (n: number) => string;
}) {
  const reduce = useReducedMotion();
  const prev = useRef(value);
  const first = useRef(true);
  const dir = value >= prev.current ? 1 : -1;
  const changed = !first.current && value !== prev.current;
  useEffect(() => {
    first.current = false;
    prev.current = value;
  }, [value]);
  const text = format ? format(value) : String(value);
  return (
    <Animated.Text
      key={value}
      entering={changed && !reduce ? rollIn(dir) : undefined}
      style={style}
    >
      {text}
    </Animated.Text>
  );
}
