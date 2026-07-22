/**
 * Horizontal swipe navigation between the primary bottom-nav tabs.
 *
 * Wrap a tab screen's root view in <SwipeTabPager>. A left/right drag that is
 * clearly horizontal (and not a vertical scroll) slides the page under the
 * finger and, past a threshold, navigates to the adjacent tab — Instagram /
 * X-style paging. The floating bottom bar lives outside each screen, so only
 * the content moves; the nav bar stays put.
 *
 * Coexistence rules (why this doesn't fight the UI):
 *  - activeOffsetX gates activation on real horizontal intent, so taps and
 *    vertical scrolls never trigger it.
 *  - failOffsetY hands the gesture back to vertical FlatlLists/ScrollViews the
 *    moment the drag reads as vertical — the feed still scrolls normally.
 *  - Inner horizontal rails (event chips, flip cards, media carousels) own
 *    their own native scroll; the wider activation offset keeps the pager from
 *    stealing them.
 *  - At the first/last tab the drag rubber-bands instead of paging.
 */
import type { ReactNode } from "react";
import { useCallback } from "react";
import { StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { router, usePathname } from "expo-router";
import { haptic } from "@/lib/haptics";

/** Left-to-right order of the swipeable tabs (the center Create "+" is skipped). */
const TAB_ORDER = ["/home", "/explore", "/messages", "/profile"] as const;

const RESET_SPRING = { damping: 22, stiffness: 240, mass: 0.6 };

export function SwipeTabPager({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const tx = useSharedValue(0);

  const index = TAB_ORDER.indexOf(pathname as (typeof TAB_ORDER)[number]);
  const canPrev = index > 0;
  const canNext = index >= 0 && index < TAB_ORDER.length - 1;

  const go = useCallback(
    (dir: -1 | 1) => {
      const next = index + dir;
      if (index < 0 || next < 0 || next >= TAB_ORDER.length) return;
      haptic("selection");
      router.navigate(TAB_ORDER[next] as never);
    },
    [index],
  );

  const pan = Gesture.Pan()
    // Only take over once the drag is decisively horizontal…
    .activeOffsetX([-18, 18])
    // …and bail out the instant it reads as a vertical scroll.
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      const goingBack = e.translationX > 0;
      const blocked = (goingBack && !canPrev) || (!goingBack && !canNext);
      // Follow the finger, with rubber-band resistance at the ends.
      const follow = blocked ? 0.16 : 0.42;
      tx.value = e.translationX * follow;
    })
    .onEnd((e) => {
      const passed = Math.abs(e.translationX) > width * 0.25;
      const flung = Math.abs(e.velocityX) > 800;
      if ((passed || flung) && e.translationX < 0 && canNext) {
        runOnJS(go)(1);
      } else if ((passed || flung) && e.translationX > 0 && canPrev) {
        runOnJS(go)(-1);
      }
      tx.value = withSpring(0, RESET_SPRING);
    });

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.fill, style, anim]}>{children}</Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
