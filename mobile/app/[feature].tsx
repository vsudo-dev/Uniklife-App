import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import Grid from "reicon-react-native/icons/Grid";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { RouteUnavailable } from "@/components/route-unavailable";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { supabase } from "@/lib/supabase";

type Config = {
  title: string;
  table?: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const config: Record<string, Config> = {
  businesses: {
    title: "Business directory",
    table: "businesses",
    description: "Discover verified businesses and build trusted partnerships.",
    icon: "business-outline",
  },
  marketplace: {
    title: "Marketplace",
    table: "products",
    description: "Products, suppliers, RFQs and quotations.",
    icon: "storefront-outline",
  },
  communities: {
    title: "Communities",
    table: "communities",
    description: "Join focused groups and valuable industry conversations.",
    icon: "people-outline",
  },
  ai: {
    title: "Unik AI",
    description: "Ask, plan and create with your business copilot.",
    icon: "sparkles-outline",
  },
  analytics: {
    title: "Analytics",
    description: "Your reach, growth and business activity will appear here.",
    icon: "bar-chart-outline",
  },
  leaderboard: {
    title: "Reputation & points",
    description: "Earn points by helping the business community.",
    icon: "ribbon-outline",
  },
  settings: {
    title: "Settings",
    description: "Manage notifications, privacy and account preferences.",
    icon: "settings-outline",
  },
};

export default function Feature() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  const { feature } = useLocalSearchParams<{ feature: string }>();
  const isLearning = feature === "learning";
  const isEvents = feature === "events";
  // Unknown single-segment paths used to fall back to a title of "Unikbiz" and
  // the invented line "This feature is ready for its native flow." — so a web
  // route with no mobile screen (reached via the catch-all App Link filter)
  // looked implemented. `known` gates that; see the RouteUnavailable branch.
  const known = config[feature || ""];
  const c =
    known ||
    ({
      title: "Unikbiz",
      description: "",
      icon: "apps-outline",
    } as Config);

  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(!!c.table && !isLearning && !isEvents);

  const isMarketplace = feature === "marketplace";
  const isBusinesses = feature === "businesses";
  const isLeaderboard = feature === "leaderboard";
  const isRefer = feature === "refer";
  const isSettings = feature === "settings";
  const isAi = feature === "ai";

  // Dedicated hubs
  useEffect(() => {
    if (isLearning) router.replace("/learning" as never);
    if (isEvents) router.replace("/events" as never);
    if (isMarketplace) router.replace("/marketplace" as never);
    if (isBusinesses) router.replace("/businesses" as never);
    if (isLeaderboard) router.replace("/leaderboard" as never);
    if (isRefer) router.replace("/refer" as never);
    if (isSettings) router.replace("/settings" as never);
    if (isAi) router.replace("/ai" as never);
  }, [
    isLearning,
    isEvents,
    isMarketplace,
    isBusinesses,
    isLeaderboard,
    isRefer,
    isSettings,
    isAi,
  ]);

  useEffect(() => {
    if (
      isLearning ||
      isEvents ||
      isMarketplace ||
      isBusinesses ||
      isLeaderboard ||
      isRefer ||
      isSettings ||
      isAi ||
      !c.table
    ) {
      setLoading(false);
      return;
    }
    // Guarded: c.table is a dependency, so switching feature mid-flight could
    // otherwise land one table's rows in another feature's list.
    let alive = true;
    supabase
      ?.from(c.table)
      .select("*")
      .limit(40)
      .then(({ data }) => {
        if (!alive) return;
        setRows((data || []) as Record<string, unknown>[]);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [
    c.table,
    isLearning,
    isEvents,
    isMarketplace,
    isBusinesses,
    isLeaderboard,
    isRefer,
    isSettings,
    isAi,
  ]);

  if (
    isLearning ||
    isEvents ||
    isMarketplace ||
    isBusinesses ||
    isLeaderboard ||
    isRefer ||
    isSettings ||
    isAi
  ) {
    return (
      <View style={s.page}>
        <ActivityIndicator color={colors.blue} style={{ marginTop: insets.top + 48 }} />
      </View>
    );
  }

  // No config and no dedicated hub — this segment simply isn't a mobile screen.
  if (!known) {
    return <RouteUnavailable path={`/${String(feature ?? "")}`} />;
  }

  const isAiHub = feature === "ai";

  return (
    <View style={s.page}>
      <Animated.FlatList
        contentInsetAdjustmentBehavior="never"
        data={isAiHub || loading ? [] : rows}
        keyExtractor={(x, i) => String(x.id || i)}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: H,
          paddingBottom: Math.max(insets.bottom, 24) + 16,
        }}
        ListHeaderComponent={
          <View style={s.hero}>
            <View style={s.icon}>
              <Ionicons name={c.icon} color={colors.blue} size={28} />
            </View>
            <Text style={s.description}>{c.description}</Text>
          </View>
        }
        ListEmptyComponent={
          isAiHub ? (
            <Empty title="How can Unik AI help?" />
          ) : loading ? (
            <ActivityIndicator color={colors.blue} />
          ) : (
            <Empty title={c.title} />
          )
        }
        renderItem={({ item }) => (
          <Touchable
            style={s.item}
            onPress={() => router.push(`/${feature}/${item.slug || item.id}` as never)}
          >
            <Text style={s.itemTitle}>
              {String(item.name || item.title || item.question || "Untitled")}
            </Text>
            <Text numberOfLines={2} style={s.itemCopy}>
              {String(item.description || item.category || item.city || "Open to view details")}
            </Text>
            <Ionicons name="chevron-forward" color={colors.muted} size={20} />
          </Touchable>
        )}
      />
      <GlassHeader
        title="Browse"
        subtitle={c.title}
        back
        icon={Grid}
        tint="blue"
        scrollY={scrollY}
      />
    </View>
  );
}

function Empty({ title }: { title: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>
        This screen uses the same live data as the web app.
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  hero: { padding: 20, flexDirection: "row", gap: 14, alignItems: "center" },
  icon: {
    height: 55,
    width: 55,
    borderRadius: 17,
    backgroundColor: colors.softBlue,
    justifyContent: "center",
    alignItems: "center",
  },
  description: { color: colors.muted, flex: 1, lineHeight: 20 },
  item: {
    minHeight: 73,
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
  },
  itemTitle: { color: colors.text, fontWeight: "700", fontSize: 16, flex: 1 },
  itemCopy: {
    color: colors.muted,
    fontSize: 14,
    position: "absolute",
    left: 16,
    right: 45,
    bottom: 13,
  },
  empty: { alignItems: "center", padding: 35 },
  emptyTitle: { color: colors.text, fontWeight: "800", fontSize: 16, textAlign: "center" },
  emptyCopy: { color: colors.muted, textAlign: "center", lineHeight: 20, marginTop: 8 },
}));
