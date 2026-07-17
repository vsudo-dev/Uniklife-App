import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { GlassTopBar, glassTopBarHeight } from "@/components/glass-top-bar";
import { useSession } from "@/providers/session-provider";
import { colors } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

const rows: [string, string, keyof typeof Ionicons.glyphMap][] = [
  ["businesses", "My business profiles", "business-outline"],
  ["analytics", "Analytics", "bar-chart-outline"],
  ["leaderboard", "Reputation & points", "ribbon-outline"],
  ["settings", "Settings", "settings-outline"],
];

export default function Profile() {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassTopBarHeight(insets.top, 52);
  const { session } = useSession();
  const name =
    (session?.user.user_metadata?.name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "Your profile";

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  async function logout() {
    await supabase?.auth.signOut();
    router.replace("/(auth)/login");
  }

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: headerH + 12,
          paddingHorizontal: 16,
          paddingBottom: 120 + insets.bottom,
        }}
      >
        <View style={s.hero}>
          <Avatar name={name} size={80} />
          <Text style={s.name}>{name}</Text>
          <Text style={s.email}>{session?.user.email || "Local preview mode"}</Text>
          <View style={s.stats}>
            <Stat value="0" label="Connections" />
            <Stat value="0" label="Followers" />
            <Stat value="New" label="Trust" />
          </View>
          <Pressable
            onPress={() =>
              Alert.alert(
                "Edit profile",
                "Profile editing is connected to the shared Supabase profiles table.",
              )
            }
            style={s.edit}
          >
            <Text style={s.editText}>Edit profile</Text>
          </Pressable>
        </View>
        <Text style={s.label}>YOUR WORKSPACE</Text>
        {rows.map((r) => (
          <Pressable key={r[0]} onPress={() => router.push(`/${r[0]}` as never)} style={s.row}>
            <Ionicons name={r[2]} color={colors.blue} size={22} />
            <Text style={s.rowText}>{r[1]}</Text>
            <Ionicons name="chevron-forward" color={colors.muted} size={20} />
          </Pressable>
        ))}
        <Pressable onPress={logout} style={s.logout}>
          <Ionicons name="log-out-outline" color={colors.danger} size={21} />
          <Text style={s.logoutText}>Sign out</Text>
        </Pressable>
      </Animated.ScrollView>

      <GlassTopBar scrollY={scrollY} barHeight={52}>
        <Text style={s.navTitle}>Profile</Text>
        <Pressable onPress={() => router.push("/settings")} hitSlop={10} style={s.iconBtn}>
          <Ionicons name="settings-outline" size={22} color={colors.text} />
        </Pressable>
      </GlassTopBar>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  navTitle: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  hero: { alignItems: "center", backgroundColor: colors.surface, borderRadius: 20, padding: 21 },
  name: { color: colors.text, fontSize: 22, fontWeight: "800", marginTop: 10 },
  email: { color: colors.muted, marginTop: 3 },
  stats: { width: "100%", marginTop: 21, flexDirection: "row", justifyContent: "space-around" },
  statValue: { color: colors.text, fontWeight: "800", fontSize: 17, textAlign: "center" },
  statLabel: { color: colors.muted, fontSize: 12, marginTop: 2, textAlign: "center" },
  edit: {
    marginTop: 19,
    borderWidth: 1,
    borderColor: colors.blue,
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 23,
  },
  editText: { color: colors.blue, fontWeight: "800" },
  label: { color: colors.muted, fontSize: 12, fontWeight: "800", marginTop: 25, marginBottom: 7 },
  row: {
    backgroundColor: colors.surface,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  rowText: { color: colors.text, flex: 1, fontWeight: "600", fontSize: 15 },
  logout: {
    marginTop: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 14,
  },
  logoutText: { color: colors.danger, fontWeight: "700" },
});
