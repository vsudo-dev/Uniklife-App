/**
 * GlassStatusCap — a permanent frosted slice over the status-bar inset.
 *
 * Mounted once at the app root, beneath every screen header (zIndex 30 vs 40).
 * Screens scroll their content under it, so the clock and signal icons always
 * sit on live, blurred content instead of colliding with raw text — including
 * when a collapsing header has slid away.
 */
import { StyleSheet, View } from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { glassChrome } from "@/components/glass-chrome";
import { useTheme } from "@/providers/theme-provider";

export function GlassStatusCap() {
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const g = glassChrome(isDark);
  if (insets.top <= 0) return null;

  return (
    <View pointerEvents="none" style={[styles.cap, { height: insets.top }]}>
      <BlurView intensity={g.intensity} tint={g.tint} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: g.fill }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  cap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    overflow: "hidden",
  },
});
