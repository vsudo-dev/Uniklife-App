/**
 * What an immersive screen needs to know, and the one thing it has to do.
 *
 * A screen going edge-to-edge has to answer two questions — how far down does my
 * floating header reach, and how do I tell the status-bar scrim that I am
 * scrolling — and it has to answer them without hardcoding a number. This returns
 * the insets it should use and a scroll handler that feeds the shared value.
 *
 * The returned handler is a Reanimated worklet, so it runs on the UI thread and
 * the scrim reacts in the same frame as the finger. Wiring the scroll position
 * through React state instead would put a setState on every scroll event, which is
 * how a feed ends up dropping frames.
 *
 * Screens that already own a scrollY (the home feed does) can pass it in, and this
 * mirrors into the shared value rather than making them keep two.
 */
import { useCallback } from "react";
import { useAnimatedScrollHandler, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSystemUI } from "@/providers/system-ui-provider";

export function useEdgeToEdge(opts?: {
  /** A scroll value the screen already maintains; kept in step with the shared one. */
  mirror?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const { scrollY } = useSystemUI();
  const mirror = opts?.mirror;

  /**
   * Attach to the screen's scrollable. Publishes the offset for the scrim.
   *
   * Clamped at zero: iOS rubber-banding reports negative offsets when you pull
   * down past the top, and a negative value would drive the scrim's interpolation
   * backwards past its resting point.
   */
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = Math.max(0, e.contentOffset.y);
      scrollY.value = y;
      if (mirror) mirror.value = y;
    },
  });

  /** Reset when a screen mounts or its list is replaced, so the scrim starts calm. */
  const resetScroll = useCallback(() => {
    scrollY.value = 0;
    if (mirror) mirror.value = 0;
  }, [scrollY, mirror]);

  return {
    /** Distance from the top of the display to below the status bar. */
    top: insets.top,
    /** Home indicator / navigation bar. */
    bottom: insets.bottom,
    insets,
    onScroll,
    resetScroll,
    /** The shared value, for screens that want to drive their own animations from it. */
    scrollY,
  };
}
