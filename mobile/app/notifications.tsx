import { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useTheme } from "@/providers/theme-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { supabase } from "@/lib/supabase";

type Notice = { id: string; title?: string; body?: string; created_at?: string };

export default function Notifications() {
  const { colors } = useTheme();
  const s = useStyles();
  const [items, setItems] = useState<Notice[]>([]);

  useEffect(() => {
    supabase
      ?.from("notifications")
      .select("id,title,body,created_at")
      .order("created_at", { ascending: false })
      .then(({ data }) => setItems((data || []) as Notice[]));
  }, []);

  return (
    <View style={s.page}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Notifications",
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerShadowVisible: false,
        }}
      />
      <FlatList
        data={items}
        keyExtractor={(x) => x.id}
        ListEmptyComponent={<Text style={s.empty}>You’re all caught up.</Text>}
        renderItem={({ item }) => (
          <View style={s.item}>
            <Text style={s.title}>{item.title || "Unikbiz update"}</Text>
            <Text style={s.body}>{item.body}</Text>
          </View>
        )}
      />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  empty: { color: colors.muted, textAlign: "center" as const, marginTop: 60 },
  item: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  title: { color: colors.text, fontWeight: "700" as const },
  body: { color: colors.muted, marginTop: 4, lineHeight: 19 },
}));
