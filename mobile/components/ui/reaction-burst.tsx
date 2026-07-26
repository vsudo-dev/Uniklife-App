/**
 * Reaction motion for React Native — fill, spring pop, and a randomised burst.
 *
 * The web version of this is CSS: custom properties, keyframes and a class
 * toggle. None of that exists here, so this is a genuine port rather than a copy:
 *
 *   fill      the icon colour is driven by the caller (already reaction-coloured)
 *   pop       withSequence(timing 0.82 -> spring 1). The web uses
 *             cubic-bezier(0.34, 1.96, 0.64, 1), whose >1 control point IS an
 *             overshoot, so a spring is the honest equivalent — not an easing curve
 *             that only looks similar.
 *   burst     eight Views, each driven by one shared progress value, with its own
 *             vector / duration / delay / end-scale / size read from the same
 *             seedBurst() formula the web uses.
 *
 * One shared value per particle rather than one per property: five separate
 * animations per dot across eight dots is forty timing callbacks a press, and the
 * derived style can interpolate all five from a single 0->1 progress.
 */
import { useCallback, useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  type SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { seedBurst, type BurstParticle } from "@/lib/reaction-burst";

const COUNT = 8;
const BASE_DUR = 600;

export type ReactionBurstHandle = {
  /** Play the pop and the burst. Safe to call repeatedly. */
  fire: () => void;
};

/**
 * Pop scale for the icon, and the burst overlay.
 *
 * Returns a style to spread onto the icon wrapper plus the overlay element, so the
 * caller keeps full control of layout — this component never wraps or positions
 * the icon itself.
 */
export function useReactionBurst(color: string) {
  const pop = useSharedValue(1);
  /**
   * One progress value per particle, called explicitly.
   *
   * Eight literal useSharedValue calls rather than a loop: hooks cannot be called
   * from inside a callback, and while useRef(Array.from(...)) happens to keep the
   * order stable it also allocates eight values per render and discards them.
   * COUNT is fixed at 8, so writing them out is the honest form.
   */
  const p0 = useSharedValue(0);
  const p1 = useSharedValue(0);
  const p2 = useSharedValue(0);
  const p3 = useSharedValue(0);
  const p4 = useSharedValue(0);
  const p5 = useSharedValue(0);
  const p6 = useSharedValue(0);
  const p7 = useSharedValue(0);
  const progress = useMemo(
    () => [p0, p1, p2, p3, p4, p5, p6, p7],
    [p0, p1, p2, p3, p4, p5, p6, p7],
  );
  const seeds = useRef<BurstParticle[]>(seedBurst(COUNT));

  const fire = useCallback(() => {
    // Re-seed every press: a fixed spray reads as a canned asset after two taps.
    seeds.current = seedBurst(COUNT);

    cancelAnimation(pop);
    pop.value = 1;
    pop.value = withSequence(
      withTiming(0.82, { duration: 105, easing: Easing.out(Easing.quad) }),
      // damping/stiffness tuned to overshoot once, matching the web's 1.96 control
      // point, then settle without visible ringing.
      withSpring(1, { damping: 9, stiffness: 320, mass: 0.5 }),
    );

    progress.forEach((p, i) => {
      const seed = seeds.current[i];
      cancelAnimation(p);
      p.value = 0;
      p.value = withDelay(
        seed?.delay ?? 0,
        withTiming(1, {
          duration: BASE_DUR * (seed?.durScale ?? 1),
          easing: Easing.out(Easing.cubic),
        }),
      );
    });
  }, [pop, progress]);

  // Never leave an animation running on an unmounted node.
  useEffect(
    () => () => {
      cancelAnimation(pop);
      progress.forEach((p) => cancelAnimation(p));
    },
    [pop, progress],
  );

  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  const overlay = (
    <View style={styles.overlay} pointerEvents="none">
      {progress.map((p, i) => (
        <Particle key={i} progress={p} seedRef={seeds} index={i} color={color} />
      ))}
    </View>
  );

  return { fire, iconStyle, overlay };
}

/**
 * One dot. Reads its seed through a ref so a re-press changes the vector without
 * remounting eight components.
 */
function Particle({
  progress,
  seedRef,
  index,
  color,
}: {
  progress: SharedValue<number>;
  seedRef: React.MutableRefObject<BurstParticle[]>;
  index: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const seed = seedRef.current[index];
    const dx = seed?.dx ?? 0;
    const dy = seed?.dy ?? 0;
    const endScale = seed?.endScale ?? 0.6;
    const size = 2.5 * (seed?.sizeScale ?? 1);
    const t = progress.value;

    // Mirrors the web keyframes: 0 invisible and small, 20% full and a quarter of
    // the way out, 100% faded at the full vector.
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      opacity: interpolate(t, [0, 0.2, 1], [0, 1, 0]),
      transform: [
        { translateX: interpolate(t, [0, 0.2, 1], [0, dx * 0.25, dx]) },
        { translateY: interpolate(t, [0, 0.2, 1], [0, dy * 0.25, dy]) },
        { scale: interpolate(t, [0, 0.2, 1], [0.4, 1, endScale]) },
      ],
    };
  });

  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { position: "absolute" },
});
