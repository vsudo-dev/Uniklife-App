import { useEffect } from "react";
import { Keyboard } from "react-native";
import {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

const SHOW = process.env.EXPO_OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
const HIDE = process.env.EXPO_OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
const EASE = Easing.bezier(0.25, 0.1, 0.25, 1);

/**
 * Smooth keyboard lift used by modern apps (X, Instagram, banking auth).
 *
 * Requires Android `softwareKeyboardLayoutMode: "pan"` so the OS does not
 * also resize the window (resize + our animation = jump / glitch).
 */
export function useKeyboardShift(extraGap = 12) {
  const height = useSharedValue(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    const show = Keyboard.addListener(SHOW, (e) => {
      const kb = Math.max(0, e.endCoordinates?.height ?? 0);
      // Match OS keyboard animation when available (iOS)
      const duration =
        process.env.EXPO_OS === "ios" ? Math.max(250, e.duration ?? 280) : 260;
      height.value = withTiming(kb + extraGap, { duration, easing: EASE });
      progress.value = withTiming(1, { duration, easing: EASE });
    });
    const hide = Keyboard.addListener(HIDE, (e) => {
      const duration =
        process.env.EXPO_OS === "ios" ? Math.max(220, e.duration ?? 250) : 220;
      height.value = withTiming(0, { duration, easing: EASE });
      progress.value = withTiming(0, { duration, easing: EASE });
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [extraGap, height, progress]);

  /** Pin a bottom sheet above the keypad. */
  const dockStyle = useAnimatedStyle(() => ({
    bottom: height.value,
  }));

  /** Optional hero fade while typing. */
  const heroStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.value * 0.45,
    transform: [{ scale: 1 - progress.value * 0.04 }],
  }));

  return { height, progress, dockStyle, heroStyle };
}
