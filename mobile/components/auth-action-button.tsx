import { useEffect } from "react";
import { AppIcon, ChevronRight } from "@/components/ui/app-icon";
import { LinearGradient } from "expo-linear-gradient";
import { type LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Touchable } from "@/components/ui/press";
import { gradientFor, onColor } from "@/lib/color";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";

const SHEEN_W = 48;

/**
 * Primary auth CTA. Beyond the press spring, it carries two idle motions that
 * read as "swipe to continue":
 *  · a soft light sheen that sweeps across the button on a slow loop
 *  · the arrow gently nudges right, with a faint chevron trailing it
 * Both pause when the button is disabled / busy.
 */
export function AuthActionButton({
  label,
  onPress,
  disabled = false,
  icon = "arrow-forward",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: string;
}) {
  const { colors } = useTheme();
  // A published brand color may be light enough that white label text fails
  // contrast, so derive readable ink instead of assuming white.
  const ink = onColor(colors.blue);
  const width = useSharedValue(0);
  const sweep = useSharedValue(0);
  const nudge = useSharedValue(0);

  useEffect(() => {
    if (disabled) {
      cancelAnimation(sweep);
      cancelAnimation(nudge);
      sweep.value = 0;
      nudge.value = 0;
      return;
    }
    sweep.value = 0;
    nudge.value = 0;
    sweep.value = withRepeat(
      withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.cubic) }),
      -1,
      false,
    );
    nudge.value = withRepeat(
      withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(sweep);
      cancelAnimation(nudge);
    };
  }, [disabled, sweep, nudge]);

  const onLayout = (e: LayoutChangeEvent) => {
    width.value = e.nativeEvent.layout.width;
  };

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sweep.value, [0, 0.12, 0.85, 1], [0, 0.85, 0.85, 0]),
    transform: [
      {
        translateX: interpolate(
          sweep.value,
          [0, 1],
          [-SHEEN_W - 24, (width.value || 320) + 24],
        ),
      },
      { skewX: "-18deg" },
    ],
  }));

  const arrowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(nudge.value, [0, 1], [0, 5]) }],
  }));

  const trailStyle = useAnimatedStyle(() => ({
    opacity: interpolate(nudge.value, [0, 0.5, 1], [0, 0.5, 0]),
    transform: [{ translateX: interpolate(nudge.value, [0, 1], [-5, 9]) }],
  }));

  return (
    <Touchable
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.975}
      dimTo={0.96}
      haptics="medium"
      style={[
        styles.press,
        { boxShadow: shadow(0, 8, 18, colors.blue, 0.28) },
        disabled && styles.disabled,
      ]}
      accessibilityLabel={label}
    >
      <LinearGradient
        colors={gradientFor(colors.blue)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.button}
        onLayout={onLayout}
      >
        {!disabled ? (
          <Animated.View pointerEvents="none" style={[styles.sheen, sheenStyle]}>
            <LinearGradient
              colors={[
                "rgba(255,255,255,0)",
                "rgba(255,255,255,0.38)",
                "rgba(255,255,255,0)",
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}

        <Text style={[styles.label, { color: ink }]}>{label}</Text>

        <View style={styles.iconWell}>
          <Animated.View
            pointerEvents="none"
            style={[styles.iconCenter, trailStyle]}
          >
            <ChevronRight color={ink} size={15} strokeWidth={2.4} />
          </Animated.View>
          <Animated.View style={arrowStyle}>
            <AppIcon name={icon} color={ink} size={17} strokeWidth={2.4} />
          </Animated.View>
        </View>
      </LinearGradient>
    </Touchable>
  );
}

const styles = sheet({
  press: {
    width: "100%",
    borderRadius: 17,
  },
  disabled: { opacity: 0.7 },
  button: {
    minHeight: 54,
    borderRadius: 17,
    borderCurve: "continuous",
    paddingLeft: 20,
    paddingRight: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    overflow: "hidden",
  },
  sheen: {
    position: "absolute",
    top: -6,
    bottom: -6,
    width: SHEEN_W,
  },
  label: {
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  iconWell: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconCenter: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
