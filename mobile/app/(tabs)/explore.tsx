import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassTopBar, glassTopBarHeight } from "@/components/glass-top-bar";
import { colors } from "@/lib/theme";

type Destination = [string, string, string, keyof typeof Ionicons.glyphMap];
const destinations: Destination[] = [
  ["directory", "Business Directory", "Find verified suppliers and services", "business-outline"],
  ["marketplace", "Marketplace", "Products, RFQs and quote requests", "storefront-outline"],
  ["communities", "Communities", "Meet people building in your industry", "people-outline"],
  ["events", "Events", "Network at relevant industry events", "calendar-outline"],
  ["learning", "Learning", "Courses, mentors and certificates", "school-outline"],
  ["ai", "Unik AI", "Your always-on business copilot", "sparkles-outline"],
];

export default function Explore() {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassTopBarHeight(insets.top, 52);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(destinations);

  useEffect(() => {
    setItems(destinations.filter((x) => x.join(" ").toLowerCase().includes(query.toLowerCase())));
  }, [query]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  return (
    <View style={s.page}>
      <Animated.FlatList
        data={items}
        keyExtractor={(x) => x[0]}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: headerH + 12,
          paddingHorizontal: 16,
          paddingBottom: 110 + insets.bottom,
        }}
        ListHeaderComponent={
          <View style={{ marginBottom: 8 }}>
            <View style={s.search}>
              <Ionicons name="search" color={colors.muted} size={20} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search people, businesses, products"
                placeholderTextColor={colors.muted}
                style={s.input}
              />
            </View>
            <Text style={s.label}>Grow your network</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/${item[0]}` as never)} style={s.item}>
            <View style={s.icon}>
              <Ionicons name={item[3]} color={colors.blue} size={23} />
            </View>
            <View style={s.detail}>
              <Text style={s.name}>{item[1]}</Text>
              <Text style={s.copy}>{item[2]}</Text>
            </View>
            <Ionicons name="chevron-forward" color={colors.muted} size={20} />
          </Pressable>
        )}
      />

      <GlassTopBar scrollY={scrollY} barHeight={52}>
        <Text style={s.navTitle}>Explore</Text>
        <View style={{ width: 40 }} />
      </GlassTopBar>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  navTitle: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  search: {
    backgroundColor: colors.surface,
    height: 50,
    borderRadius: 14,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { color: colors.text, flex: 1, fontSize: 15 },
  label: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 22,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  item: {
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    height: 47,
    width: 47,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.softBlue,
  },
  detail: { flex: 1, marginLeft: 13 },
  name: { color: colors.text, fontSize: 16, fontWeight: "700" },
  copy: { color: colors.muted, fontSize: 13, marginTop: 3, lineHeight: 18 },
});
