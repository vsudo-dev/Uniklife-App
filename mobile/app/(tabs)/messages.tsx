import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { GlassTopBar, glassTopBarHeight } from "@/components/glass-top-bar";
import { colors } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

type Conversation = {
  id: string;
  last_message?: string;
  last_message_at?: string;
  peer?: { name: string };
};

const fallback: Conversation[] = [
  {
    id: "welcome",
    last_message: "Welcome to Unikbiz messages. Start a business conversation.",
    last_message_at: "Now",
    peer: { name: "Unikbiz Support" },
  },
];

export default function Messages() {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const headerH = glassTopBarHeight(insets.top, 52);
  const [rows, setRows] = useState(fallback);

  useEffect(() => {
    supabase
      ?.from("conversations")
      .select("id,last_message,last_message_at")
      .order("last_message_at", { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (data?.length) setRows(data as Conversation[]);
      });
  }, []);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  return (
    <View style={s.page}>
      <Animated.FlatList
        data={rows}
        keyExtractor={(x) => x.id}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: headerH + 8,
          paddingHorizontal: 16,
          paddingBottom: 110 + insets.bottom,
        }}
        renderItem={({ item }) => {
          const name = item.peer?.name ?? "Business conversation";
          return (
            <Pressable onPress={() => router.push(`/chat/${item.id}` as never)} style={s.item}>
              <Avatar name={name} size={52} />
              <View style={s.info}>
                <Text style={s.name}>{name}</Text>
                <Text style={s.last} numberOfLines={1}>
                  {item.last_message || "Start a conversation"}
                </Text>
              </View>
              <Text style={s.time}>{item.last_message_at ? "Today" : ""}</Text>
            </Pressable>
          );
        }}
      />

      <GlassTopBar scrollY={scrollY} barHeight={52}>
        <Text style={s.navTitle}>Messages</Text>
        <View style={{ width: 40 }} />
      </GlassTopBar>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  navTitle: { color: colors.text, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  info: { flex: 1, marginLeft: 12 },
  name: { color: colors.text, fontSize: 16, fontWeight: "700" },
  last: { color: colors.muted, fontSize: 14, marginTop: 4 },
  time: { color: colors.muted, fontSize: 12 },
});
