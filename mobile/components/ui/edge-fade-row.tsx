/**
 * Horizontal strip that tells you it scrolls.
 *
 * THE PROBLEM THIS SOLVES
 *
 * The profile tab strips are horizontal ScrollViews with the indicator hidden and the
 * content padded flush to the screen edge. With seven tabs the last visible chip gets
 * sliced mid-word at the boundary — "Review" — and two more tabs sit entirely
 * off-screen with nothing suggesting they exist. Hiding the scrollbar is right on
 * mobile; hiding it and giving no other affordance is what makes the row read as a
 * rendering fault rather than something you can swipe.
 *
 * Two things are needed, not one:
 *
 *  - a gradient fade at whichever edge still has content behind it, so the cut looks
 *    deliberate and points where to swipe
 *  - trailing padding, so the last chip can scroll clear of the fade instead of
 *    stopping underneath it
 *
 * The fades are CONDITIONAL on both overflow and scroll position. A permanent
 * right-hand fade on a row that happens to fit is just a smudge, and a left fade at
 * rest implies content that is not there.
 */

import { useCallback, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/** Width of each fade. Wide enough to read as a gradient rather than a hard edge. */
const FADE = 28;

/**
 * Same colour, zero alpha.
 *
 * The obvious `colors={[c, "transparent"]}` is wrong: RN resolves "transparent" to
 * transparent BLACK, so the gradient darkens as it fades and leaves a grey smear on
 * any light background. The fade has to end on the SAME hue at zero alpha.
 *
 * Handles #rgb, #rrggbb, #rrggbbaa and rgb()/rgba(). Anything else returns null and
 * the caller skips the fade rather than drawing a wrong one.
 */
function transparentOf(color: string): string | null {
  const c = color.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) {
    const [r, g, b] = m[1].split("");
    return `rgba(${parseInt(r + r, 16)},${parseInt(g + g, 16)},${parseInt(b + b, 16)},0)`;
  }
  m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(c);
  if (m) {
    const h = m[1];
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},0)`;
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c);
  if (m) return `rgba(${m[1]},${m[2]},${m[3]},0)`;
  return null;
}

export function EdgeFadeRow({
  children,
  contentContainerStyle,
  style,
  /**
   * Colour behind the row. Pass colors.card when the strip has a card background and
   * colors.bg when it sits directly on the page — a mismatch here is visible as a band.
   */
  fadeColor,
  fadeWidth = FADE,
}: {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  fadeColor: string;
  fadeWidth?: number;
}) {
  const [contentW, setContentW] = useState(0);
  const [viewW, setViewW] = useState(0);
  const [offset, setOffset] = useState(0);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setOffset(e.nativeEvent.contentOffset.x);
  }, []);

  const onContentSizeChange = useCallback((w: number) => setContentW(w), []);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => setViewW(e.nativeEvent.layout.width),
    [],
  );

  // Both measurements are required. Deriving overflow from content width alone (which
  // is always > 0) would show a fade on every row, including ones that fit.
  const overflowing = contentW > 0 && viewW > 0 && contentW > viewW + 2;
  // 2px slack: momentum scrolling rarely lands exactly on the boundary, and an exact
  // comparison leaves a fade sitting over a row that has reached its end.
  const atStart = offset <= 2;
  const atEnd = offset >= contentW - viewW - 2;

  const clear = transparentOf(fadeColor);

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        contentContainerStyle={[
          contentContainerStyle,
          // The last chip must be able to clear the fade, or the affordance ends up
          // covering the thing it points at.
          { paddingRight: fadeWidth + 8 },
        ]}
      >
        {children}
      </ScrollView>

      {clear && overflowing && !atStart ? (
        <LinearGradient
          pointerEvents="none"
          colors={[fadeColor, clear]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fade, { left: 0, width: fadeWidth }]}
        />
      ) : null}

      {clear && overflowing && !atEnd ? (
        <LinearGradient
          pointerEvents="none"
          colors={[clear, fadeColor]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fade, { right: 0, width: fadeWidth }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative" },
  fade: { position: "absolute", top: 0, bottom: 0 },
});
