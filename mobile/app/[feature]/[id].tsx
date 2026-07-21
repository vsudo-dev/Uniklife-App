import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Grid from "reicon-react-native/icons/Grid";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { colors } from "@/lib/theme";

export default function Detail() {
  const { feature, id } = useLocalSearchParams<{ feature: string; id: string }>();
  const title = String(id).replaceAll("-", " ");
  const insets = useSafeAreaInsets();

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
      >
        <View style={s.cover}>
          <View style={s.orb} />
          <Ionicons name={feature === "event" ? "calendar" : "business"} size={34} color="white" />
        </View>
        <View style={s.content}>
          <Text style={s.kicker}>{feature?.toUpperCase()}</Text>
          <Text style={s.title}>{title}</Text>
          <Text style={s.copy}>
            A full native detail experience connected to the same Unikbiz profile, commerce and
            community data.
          </Text>
          <View style={s.actions}>
            <Pressable style={s.primary} onPress={() => router.push("/(tabs)/messages")}>
              <Text style={s.primaryText}>Message</Text>
            </Pressable>
            <Pressable style={s.secondary}>
              <Ionicons name="bookmark-outline" color={colors.blue} size={20} />
            </Pressable>
            <Pressable style={s.secondary}>
              <Ionicons name="share-outline" color={colors.blue} size={20} />
            </Pressable>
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

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  cover: {
    height: 180,
    backgroundColor: "#1E63D8",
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
    backgroundColor: "#4D91FF",
    right: -70,
    top: -100,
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
  actions: { flexDirection: "row", gap: 9, marginTop: 22 },
  primary: {
    backgroundColor: colors.blue,
    paddingHorizontal: 26,
    paddingVertical: 13,
    borderRadius: 13,
    borderCurve: "continuous",
  },
  primaryText: { color: "white", fontWeight: "800" },
  secondary: {
    height: 47,
    width: 47,
    borderRadius: 13,
    borderCurve: "continuous",
    backgroundColor: colors.softBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { marginTop: 29, paddingTop: 21, borderTopWidth: 1, borderColor: colors.border },
  sectionTitle: { color: colors.text, fontSize: 19, fontWeight: "800" },
});
