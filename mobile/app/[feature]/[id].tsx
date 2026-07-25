import { StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Grid from "reicon-react-native/icons/Grid";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Btn, IconBtn } from "@/components/ui/press";
import { gradientFor, onColor } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export default function Detail() {
  const { feature, id } = useLocalSearchParams<{ feature: string; id: string }>();
  const title = String(id).replaceAll("-", " ");
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const s = useStyles();

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  const [orbTint, coverTint] = gradientFor(colors.blue);

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
      >
        <View style={[s.cover, { backgroundColor: coverTint }]}>
          <View style={[s.orb, { backgroundColor: orbTint }]} />
          <Ionicons
            name={feature === "event" ? "calendar" : "business"}
            size={34}
            color={onColor(colors.blue)}
          />
        </View>
        <View style={s.content}>
          <Text style={s.kicker}>{feature?.toUpperCase()}</Text>
          <Text style={s.title}>{title}</Text>
          <Text style={s.copy}>
            A full native detail experience connected to the same Unikbiz profile, commerce and
            community data.
          </Text>
          <View style={s.actions}>
            <Btn label="Message" size="lg" onPress={() => router.push("/(tabs)/messages")} />
            <IconBtn
              size={47}
              variant="tonal"
              color={colors.blue}
              glyphSize={20}
              accessibilityLabel="Save"
              icon={(c, sz) => <Ionicons name="bookmark-outline" color={c} size={sz} />}
            />
            <IconBtn
              size={47}
              variant="tonal"
              color={colors.blue}
              glyphSize={20}
              accessibilityLabel="Share"
              icon={(c, sz) => <Ionicons name="share-outline" color={c} size={sz} />}
            />
          </View>
          <View style={s.section}>
            <Text style={s.sectionTitle}>About</Text>
            <Text style={s.copy}>
              Details, activity, reviews, updates and relevant actions are presented in native
              mobile sections rather than a scaled desktop page.
            </Text>
          </View>
        </View>
      </Animated.ScrollView>

      <GlassHeader title="Details" subtitle={title} icon={Grid} tint="blue" scrollY={scrollY} />
    </View>
  );
}

/**
 * Themed factory rather than a module-level StyleSheet.create. The previous
 * version built every style once at import time from the mutable `colors`
 * export, so this screen stayed light in dark mode and never picked up an admin
 * brand color. The cover and orb tints are derived from the brand for the same
 * reason — they were pinned to #1E63D8 / #4D91FF.
 */
const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  cover: {
    height: 180,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  orb: {
    position: "absolute",
    height: 250,
    width: 250,
    borderRadius: 125,
    borderCurve: "continuous",
    right: -70,
    top: -100,
    opacity: 0.6,
  },
  content: { padding: 20 },
  kicker: { color: colors.blue, fontSize: 12, fontWeight: "800", letterSpacing: 1 },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "800",
    textTransform: "capitalize",
    marginTop: 6,
  },
  copy: { color: colors.muted, lineHeight: 22, marginTop: 10 },
  actions: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 22 },
  section: {
    marginTop: 29,
    paddingTop: 21,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  sectionTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
}));
