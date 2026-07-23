/**
 * Horizontal swipe navigation between the primary bottom-nav tabs.
 *
 * Wrap a tab screen's root view in <SwipeTabPager>. A left/right drag that is
 * clearly horizontal (and not a vertical scroll) nudges the page under the
 * finger and, past a threshold, navigates to the adjacent tab — Instagram /
 * X-style paging. The floating bottom bar lives outside each screen, so only
 * the content moves; the nav bar stays put.
 *
 * Premium feel / correctness:
 *  - A themed backing layer sits BEHIND the moving content, so the strip
 *    revealed mid-drag is the app background (never a white flash in dark mode).
 *  - The drag is clamped to a small "peek" with end-resistance, so it reads as
 *    an intentional acknowledgement instead of dragging a page off into a void.
 *  - A subtle opacity dip adds depth; a spring settles it back.
 *
 * Coexistence rules (why this doesn't fight the UI):
 *  - activeOffsetX gates activation on real horizontal intent, so taps and
 *    vertical scrolls never trigger it.
 *  - failOffsetY hands the gesture back to vertical lists the moment the drag
 *    reads as vertical — the feed still scrolls normally.
 *  - Inner horizontal rails own their native scroll; the wider activation
 *    offset keeps the pager from stealing them.
 *  - At the first/last tab the drag rubber-bands instead of paging.
 */
import type { ReactNode } from "react";
import { useCallback } from "react";
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { router, usePathname } from "expo-router";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";

/** Left-to-right order of the swipeable tabs (the center Create "+" is skipped). */
const TAB_ORDER = ["/home", "/explore", "/messages", "/profile"] as const;

const RESET_SPRING = { damping: 20, stiffness: 220, mass: 0.5 };
/** Max on-screen travel of the peek — keeps the revealed strip small + intentional. */
const MAX_PEEK = 64;

/**
 * Optional in-page sub-tabs (e.g. the home feed's For You / Following / …).
 * A swipe cycles these first; only past the ends does it page to the adjacent
 * bottom tab.
 */
export type SwipePages = {
  index: number;
  count: number;
  onChange: (nextIndex: number) => void;
};

export function SwipeTabPager({
  children,
  style,
  pages,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  pages?: SwipePages;
}) {
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const pathname = usePathname();
  const tx = useSharedValue(0);

  const index = TAB_ORDER.indexOf(pathname as (typeof TAB_ORDER)[number]);
  const hasPrevTab = index > 0;
  const hasNextTab = index >= 0 && index < TAB_ORDER.length - 1;
  // With sub-tabs, a swipe still has somewhere to go until BOTH ends are hit.
  const canPrev = pages ? pages.index > 0 || hasPrevTab : hasPrevTab;
  const canNext = pages ? pages.index < pages.count - 1 || hasNextTab : hasNextTab;

  const go = useCallback(
    (dir: -1 | 1) => {
      const next = index + dir;
      if (index < 0 || next < 0 || next >= TAB_ORDER.length) return;
      haptic("selection");
      router.navigate(TAB_ORDER[next] as never);
    },
    [index],
  );

  // Cycle the in-page sub-tab first; only page to the next screen at the edges.
  const commit = useCallback(
    (dir: -1 | 1) => {
      if (pages) {
        const target = pages.index + dir;
        if (target >= 0 && target < pages.count) {
          haptic("selection");
          pages.onChange(target);
          return;
        }
      }
      go(dir);
    },
    [pages, go],
  );

  const pan = Gesture.Pan()
    // Only take over once the drag is decisively horizontal…
    .activeOffsetX([-18, 18])
    // …and bail out the instant it reads as a vertical scroll.
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      const goingBack = e.translationX > 0;
      const blocked = (goingBack && !canPrev) || (!goingBack && !canNext);
      // Diminishing-returns follow so a long drag never pulls the page far.
      const dx = e.translationX;
      const eased = Math.sign(dx) * MAX_PEEK * (1 - Math.exp(-Math.abs(dx) / (MAX_PEEK * 2)));
      tx.value = blocked ? eased * 0.35 : eased;
    })
    .onEnd((e) => {
      const committed = Math.abs(e.translationX) > width * 0.25 || Math.abs(e.velocityX) > 800;
      if (committed && e.translationX < 0 && canNext) {
        runOnJS(commit)(1);
      } else if (committed && e.translationX > 0 && canPrev) {
        runOnJS(commit)(-1);
      }
      tx.value = withSpring(0, RESET_SPRING);
    });

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }],
    opacity: interpolate(Math.abs(tx.value), [0, MAX_PEEK], [1, 0.94], "clamp"),
  }));

  return (
    // Themed backing layer — whatever the peek reveals is the app background,
    // so dark mode never flashes white behind the moving content.
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fill, style, anim]}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
