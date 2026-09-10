import { Text, useWindowDimensions, View } from "react-native";
import { BookOpen, Users, Video } from "lucide-react-native";
import { LearningPhoto } from "./launch-splash";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/**
 * Static companion to the launch sequence — keeps authentication calm and quick.
 *
 * Shares the launch screen's palette exactly: the same three blue tokens and
 * white-at-alpha for everything else. Signing in is the second screen a member
 * sees, and it arriving in a different colour than the first is the kind of
 * seam people notice without being able to say why.
 */
export function BusinessLoginHero({ safeTop }: { safeTop: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const tileWidth = Math.min(100, (width - 68) / 4);
  const tileHeight = tileWidth * 1.12;
  const accent = colors.launchAccent;

  return (
    <View style={[styles.hero, { paddingTop: safeTop + 16 }]}>
      <View style={styles.brand}>
        <BookOpen size={22} color={accent} />
        <Text style={styles.name}>Uniklife</Text>
        <Text style={styles.badge} numberOfLines={1}>LEARN &amp; BELONG</Text>
      </View>

      <View style={styles.photos}>
        {[0, 1, 2, 3].map((index) => (
          <View
            key={index}
            style={[styles.photo, { width: tileWidth, height: tileHeight, transform: [{ rotate: `${[-5, 4, -3, 6][index]}deg` }] }]}
          >
            <LearningPhoto index={index} width={tileWidth} height={tileHeight} />
          </View>
        ))}
      </View>

      <View style={styles.tags}>
        <BookOpen size={14} color={accent} />
        <Text style={styles.tag}>Courses</Text>
        <Video size={14} color={accent} />
        <Text style={styles.tag}>Live sessions</Text>
        <Users size={14} color={accent} />
        <Text style={styles.tag}>Community</Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  hero: { backgroundColor: colors.launch, paddingBottom: 22, overflow: "hidden" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 22 },
  /* See launch-splash: the name never shrinks, the badge does. */
  name: { color: colors.white, fontWeight: "700", fontSize: 22, flexShrink: 0 },
  badge: { marginLeft: "auto", color: colors.launchAccent, fontSize: 9, letterSpacing: 1, flexShrink: 1 },
  photos: { flexDirection: "row", justifyContent: "center", gap: 10, marginVertical: 18 },
  photo: {
    width: 100,
    height: 125,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: alpha(colors.white, 0.22),
    backgroundColor: colors.launchMid,
  },
  tags: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, flexWrap: "wrap", paddingHorizontal: 16 },
  tag: { color: alpha(colors.white, 0.8), fontSize: 11, marginRight: 6, flexShrink: 0 },
}));
