import { Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { LearningPhoto } from "./launch-splash";
import { LinearGradient } from "expo-linear-gradient";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/* Bundled, so the mark is on screen before any network call. */
const MARK = require("../assets/brand-mark.png");

export function BusinessLoginHero({ safeTop }: { safeTop: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(180, width * 0.44);
  return <View style={[styles.hero, { paddingTop: safeTop + 18 }]}>
    <View style={styles.brand}>
      <Image source={MARK} style={styles.mark} contentFit="cover" accessible={false} />
      <Text style={styles.name} allowFontScaling={false} numberOfLines={1}>
        Uniklife
      </Text>
    </View>
    <View style={styles.editorial}>
      <View style={styles.copy}>
        <Text style={styles.kicker}>LEARN WITH PURPOSE</Text>
        <Text style={styles.heading}>Your next chapter starts here.</Text>
        <Text style={styles.caption}>Courses. Guidance. Community.</Text>
      </View>
      <View style={[styles.photo, { width: imageWidth }]}>
        <LearningPhoto index={0} width={imageWidth} height={164} />
        <LinearGradient colors={["transparent", alpha(colors.launch, 0.5)]} style={{ position: "absolute", inset: 0 }} />
      </View>
    </View>
  </View>;
}
const useStyles = createThemedStyles(colors => ({
  hero: { backgroundColor: colors.launch, paddingHorizontal: 24, paddingBottom: 24 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 },
  mark: { width: 34, height: 34, borderRadius: 10 },
  name: {
    color: colors.white,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "700",
    paddingRight: 8,
    flexShrink: 0,
  },
  editorial: { flexDirection: "row", alignItems: "center", marginTop: 20, gap: 16 },
  copy: { flex: 1, gap: 10 },
  kicker: {
    color: colors.launchAccent,
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: 1.2,
    fontWeight: "600",
    paddingRight: 6,
  },
  heading: { color: colors.white, fontSize: 23, lineHeight: 29, fontWeight: "700" },
  caption: { color: alpha(colors.white, 0.7), fontSize: 11, lineHeight: 17 },
  photo: { height: 164, borderRadius: 24, overflow: "hidden", backgroundColor: colors.launchMid },
}));
