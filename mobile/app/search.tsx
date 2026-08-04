/**
 * Universal search — dedicated screen. Same live search as the Explore bar:
 * people, businesses, products, RFQs, communities, events and learning,
 * grouped and tappable, scoped to what RLS allows.
 */
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { router } from "expo-router";
import Search from "reicon-react-native/icons/Search";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { useBackIntercept } from "@/providers/back-provider";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { createThemedStyles } from "@/lib/themed-styles";
import {
  liveSearch,
  SEARCH_GROUP_LABEL,
  SEARCH_GROUP_ORDER,
  SEARCH_KIND_GATE,
  SEARCH_KIND_ICON,
  type SearchHit,
  type SearchResults,
} from "@/lib/search";

export default function SearchScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const selfId = session?.user?.id ?? null;
  const surfaces = useSurfaces();

  const [q, setQ] = useState("");

  /**
   * Back clears the query before it leaves the screen.
   *
   * Matches how search behaves everywhere else: the first back undoes the search,
   * the second exits. Leaving straight from a full result set loses the query with
   * no way to get it back.
   */
  useBackIntercept(() => {
    if (!q) return false;
    setQ("");
    return true;
  }, !!q);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    let alive = true;
    const handle = setTimeout(() => {
      void liveSearch(term, { selfId, limitPerKind: 10 }).then((r) => {
        if (!alive) return;
        setResults(r);
        setLoading(false);
      });
    }, 260);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [q, selfId]);

  const groups = SEARCH_GROUP_ORDER.filter((kind) => {
    const gate = SEARCH_KIND_GATE[kind];
    return !gate || surfaces[gate];
  })
    .map((kind) => ({
      kind,
      label: SEARCH_GROUP_LABEL[kind],
      items: results?.byKind[kind] ?? [],
    }))
    .filter((g) => g.items.length > 0);

  const total = groups.reduce((count, group) => count + group.items.length, 0);
  const term = q.trim();
  const showEmpty = !loading && !!results && total === 0;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.content, { paddingTop: H + 16 }]}
      >
        <View style={s.box}>
          <Ionicons name="search" color={colors.muted} size={20} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder={t("People, businesses, products…")}
            placeholderTextColor={colors.muted}
            style={s.input}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {q.length > 0 ? (
            <Touchable onPress={() => setQ("")} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.muted3} />
            </Touchable>
          ) : null}
        </View>

        {term.length < 2 ? (
          <Text style={s.hint}>{t("Search the Unikbiz network.")}</Text>
        ) : loading && total === 0 ? (
          <View style={s.loading}>
            <ActivityIndicator color={colors.blue} />
            <Text style={s.loadingText}>{t("Searching the Unikbiz network…")}</Text>
          </View>
        ) : showEmpty ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Ionicons name="search-outline" size={26} color={colors.muted3} />
            </View>
            <Text style={s.emptyTitle}>{t("No matches")}</Text>
            <Text style={s.emptyCopy}>
              Try a name, business, product, community, event or course.
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 16 }}>
            <Text style={s.resultCount}>
              {total} result{total === 1 ? "" : "s"}
            </Text>
            {groups.map((g) => (
              <View key={g.kind} style={s.group}>
                <Text style={s.groupLabel}>{t(g.label)}</Text>
                <View style={s.card}>
                  {g.items.map((hit, i) => (
                    <HitRow key={hit.kind + hit.id} hit={hit} last={i === g.items.length - 1} />
                  ))}
                </View>
              </View>
            ))}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader title="Search" icon={Search} tint="sky" scrollY={scrollY} />
    </View>
  );
}

function HitRow({ hit, last }: { hit: SearchHit; last?: boolean }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable
      onPress={() => router.push(hit.href as never)}
      style={[s.row, !last && s.rowBorder]}
      accessibilityLabel={hit.title}
    >
      {hit.imageUrl ? (
        <Image source={{ uri: hit.imageUrl }} style={s.avatar} contentFit="cover" transition={120} cachePolicy="memory-disk" recyclingKey={hit.imageUrl} />
      ) : (
        <View style={[s.icon, { backgroundColor: colors.card2 }]}>
          <Ionicons
            name={SEARCH_KIND_ICON[hit.kind] as keyof typeof Ionicons.glyphMap}
            size={19}
            color={colors.blue}
          />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {hit.title}
        </Text>
        {hit.subtitle ? (
          <Text style={s.rowSub} numberOfLines={1}>
            {hit.subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted3} />
    </Touchable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  box: {
    minHeight: 53,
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
  loading: { alignItems: "center" as const, paddingVertical: 40, gap: 10 },
  loadingText: { color: colors.muted, fontSize: 12, fontWeight: "600" as const },
  resultCount: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: colors.muted,
    marginBottom: 12,
  },
  group: { marginBottom: 16 },
  groupLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.4,
    color: colors.muted3,
    textTransform: "uppercase" as const,
    marginBottom: 7,
    marginLeft: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden" as const,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card2 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowTitle: { fontSize: 14, fontWeight: "700" as const, color: colors.text },
  rowSub: { marginTop: 1, fontSize: 12, fontWeight: "500" as const, color: colors.muted },
  empty: { alignItems: "center" as const, paddingVertical: 44, gap: 8 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800" as const, color: colors.text },
  emptyCopy: {
    fontSize: 14,
    color: colors.muted,
    textAlign: "center" as const,
    maxWidth: 260,
    lineHeight: 18,
  },
}));
