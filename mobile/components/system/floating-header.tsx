/**
 * A header that floats over content instead of sitting above it.
 *
 * The distinction that matters: an opaque toolbar occupies space and the content
 * begins beneath it. This occupies none — it is absolutely positioned, and the
 * screen clears it with padding on its scroll content. So the content is
 * genuinely behind the header and visible through it, which is what makes X's
 * chrome read as glass rather than as a bar.
 *
 * BLUR
 *
 * expo-blur where it is real. On iOS a system material actually samples what is
 * behind it. On Android the same component is a much cheaper approximation, so the
 * tint carries more of the work there and the blur intensity is lower — matching
 * iOS's number would cost frames for an effect the platform cannot deliver.
 *
 * At rest the header is barely tinted, so a feed at the top looks continuous. It
 * firms up over the first 120px, at which point content is passing behind it and
 * separation is what the eye wants. Same ramp as the status-bar scrim, so the top
 * of the screen resolves as one movement rather than two things fading at
 * different speeds.
 */
import type { ReactNode } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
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
  const { isDark, colors } = useTheme();
  const { scrollY } = useSystemUI();

  const tint = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, RAMP], [0, 1], Extrapolation.CLAMP),
  }));

  const ios = Platform.OS === "ios";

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
      {/* Fills in as content arrives behind it. */}
      <Animated.View style={[StyleSheet.absoluteFill, tint]}>
        <BlurView
          intensity={ios ? 60 : 24}
          tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              // Android's blur is an approximation, so the tint does more there.
              backgroundColor: isDark
                ? ios
                  ? "rgba(0,0,0,0.35)"
                  : "rgba(0,0,0,0.72)"
                : ios
                  ? "rgba(255,255,255,0.55)"
                  : "rgba(255,255,255,0.86)",
            },
          ]}
        />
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
