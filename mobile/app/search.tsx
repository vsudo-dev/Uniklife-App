import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import Search from "reicon-react-native/icons/Search";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { useTheme } from "@/providers/theme-provider";
import { createThemedStyles } from "@/lib/themed-styles";

export default function SearchScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState("");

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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[s.content, { paddingTop: H + 16 }]}
      >
        <View style={s.box}>
          <Ionicons name="search" color={colors.muted} size={20} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="People, businesses, products…"
            placeholderTextColor={colors.muted}
            style={s.input}
          />
        </View>
        <Text style={s.hint}>
          {q ? "Searching the Unikbiz network…" : "Search the Unikbiz network."}
        </Text>
      </Animated.ScrollView>

      <GlassHeader title="Search" icon={Search} tint="sky" scrollY={scrollY} />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  box: {
    height: 53,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    paddingHorizontal: 14,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  input: { flex: 1, color: colors.text, fontSize: 16 },
  hint: { color: colors.muted, textAlign: "center" as const, marginTop: 45 },
}));
