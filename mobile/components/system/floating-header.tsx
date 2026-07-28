/**
 * A header that floats over content instead of sitting above it.
 *
 * The distinction that matters: an opaque toolbar occupies space and the content
 * begins beneath it. This occupies none — it is absolutely positioned, and the
 * screen clears it with padding on its scroll content. So the content is
 * genuinely behind the header and visible through it, which is what makes X's
 * chrome read as glass rather than as a bar.
 *
 * MATERIAL
 *
 * Delegated to SystemGlass, which picks the best available per platform — Apple's
 * Liquid Glass on iOS 26+, a real backdrop blur elsewhere. Deliberately not
 * hand-rolled here: the old top bar stacked an opaque base under a BlurView and
 * ended up an opaque toolbar with a decorative blur on top, and duplicating that
 * logic per header is how that mistake gets made twice.
 *
 * At rest the header is barely tinted, so a feed at the top looks continuous. It
 * firms up over the first 120px, at which point content is passing behind it and
 * separation is what the eye wants — close to the status-bar overlay's own ramp, so
 * the top of the screen resolves as one movement rather than two things fading at
 * different speeds.
 */
import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { SystemGlass } from "@/components/system/system-glass";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/theme-provider";
import { useSystemUI } from "@/providers/system-ui-provider";

const RAMP = 120;

export function FloatingHeader({
  children,
  /** Extra style for the animated container — a slide-away transform, typically. */
  style,
  /** Hairline at the bottom edge once the header has firmed up. */
  hairline = true,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
  hairline?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const { scrollY } = useSystemUI();

  const tint = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, RAMP], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <Animated.View
      style={[
        styles.wrap,
        // The safe-area inset belongs to the header's padding, not to a spacer
        // above it — that is what lets content sit behind the status bar while the
        // header's own controls stay clear of it.
        { paddingTop: insets.top },
        style,
      ]}
    >
      {/* One material, not a stack. See system-glass for why that matters. */}
      <Animated.View style={[StyleSheet.absoluteFill, tint]}>
        <SystemGlass style={StyleSheet.absoluteFill as never} strength={0.85} />
        {hairline ? (
          <View
            style={[
              styles.hairline,
              { backgroundColor: isDark ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.08)" },
            ]}
          />
        ) : null}
      </Animated.View>
      {children}
    </Animated.View>
  );
}

/** Height a screen must clear with contentContainerStyle padding. */
export function floatingHeaderHeight(topInset: number, contentHeight: number) {
  return Math.max(topInset, 0) + contentHeight;
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    // Under the status-bar scrim (60), over screen content.
    zIndex: 40,
  },
  hairline: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
  },
});
