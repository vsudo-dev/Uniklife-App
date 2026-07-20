/**
 * Manage businesses — list + switcher + open workspace.
 */
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { BusinessSwitcher } from "@/components/business-switcher";
import {
  getActiveBusinessId,
  listMyBusinesses,
  planLabel,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export default function BusinessesManage() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [list, setList] = useState<MyBusiness[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!myId) {
      setList([]);
      setLoading(false);
      return;
    }
    const [biz, stored] = await Promise.all([
      listMyBusinesses(myId),
      getActiveBusinessId(myId),
    ]);
    setList(biz);
    setActiveId(
      stored && biz.some((b) => b.id === stored) ? stored : biz[0]?.id ?? null,
    );
    setLoading(false);
  }, [myId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={s.topBar}>
        <Pressable onPress={() => router.back()} style={s.iconBtn} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={s.topTitle}>Businesses</Text>
        <Pressable
          onPress={() => router.push("/businesses/new" as never)}
          style={[s.iconBtn, s.addBtn]}
          hitSlop={8}
        >
          <Ionicons name="add" size={22} color="#fff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blue}
          />
        }
      >
        <View style={s.hero}>
          <Text style={s.heroTitle}>Your business profiles</Text>
          <Text style={s.heroCopy}>
            Switch the active business for marketplace, enquiries and workspace.
          </Text>
          <View style={{ marginTop: 12 }}>
            <BusinessSwitcher stayOnManage onSwitched={(b) => setActiveId(b.id)} />
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : list.length === 0 ? (
          <View style={s.empty}>
            <View style={s.emptyIcon}>
              <Ionicons name="business-outline" size={28} color={colors.blue} />
            </View>
            <Text style={s.emptyTitle}>Create your first business</Text>
            <Text style={s.emptyCopy}>
              List products, receive enquiries, and manage RFQs from one workspace.
            </Text>
            <Pressable
              style={s.primaryCta}
              onPress={() => router.push("/businesses/new" as never)}
            >
              <Text style={s.primaryCtaText}>Create business</Text>
            </Pressable>
          </View>
        ) : (
          <View style={s.list}>
            {list.map((b) => {
              const active = b.id === activeId;
              return (
                <View key={b.id} style={[s.card, active && s.cardActive]}>
                  <Pressable
                    style={s.cardMain}
                    onPress={() =>
                      router.push(
                        `/businesses/${encodeURIComponent(b.slug || b.id)}/workspace` as never,
                      )
                    }
                  >
                    <Avatar name={b.name} uri={b.logoUrl || undefined} size={52} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.nameRow}>
                        <Text style={s.name} numberOfLines={1}>
                          {b.name}
                        </Text>
                        {active ? (
                          <View style={s.activePill}>
                            <Text style={s.activePillText}>Active</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={s.meta} numberOfLines={1}>
                        {roleLabel(b.role)}
                        {b.city ? ` · ${b.city}` : ""}
                        {` · ${planLabel(b.planKey)}`}
                      </Text>
                      <View style={s.tags}>
                        {b.gst ? (
                          <View style={s.tag}>
                            <Text style={s.tagText}>GST</Text>
                          </View>
                        ) : null}
                        {b.published ? (
                          <View style={[s.tag, s.tagMint]}>
                            <Text style={s.tagMintText}>Published</Text>
                          </View>
                        ) : (
                          <View style={s.tag}>
                            <Text style={s.tagText}>Draft</Text>
                          </View>
                        )}
                        {b.rating > 0 ? (
                          <View style={s.tag}>
                            <Ionicons name="star" size={10} color={colors.gold} />
                            <Text style={s.tagText}>{b.rating.toFixed(1)}</Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                  </Pressable>
                  <View style={s.cardActions}>
                    {!active ? (
                      <Pressable
                        style={s.secondary}
                        onPress={() => {
                          void setActiveBusinessId(b.id, myId).then(() => setActiveId(b.id));
                        }}
                      >
                        <Text style={s.secondaryText}>Set active</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={s.secondary}
                      onPress={() =>
                        router.push(`/business/${encodeURIComponent(b.slug || b.id)}` as never)
                      }
                    >
                      <Text style={s.secondaryText}>Public page</Text>
                    </Pressable>
                    <Pressable
                      style={s.workspaceBtn}
                      onPress={() =>
                        router.push(
                          `/businesses/${encodeURIComponent(b.slug || b.id)}/workspace` as never,
                        )
                      }
                    >
                      <Text style={s.workspaceBtnText}>Workspace</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  addBtn: { backgroundColor: c.blue },
  topTitle: {
    flex: 1,
    textAlign: "center" as const,
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    ...Platform.select({
      ios: {
        shadowColor: "#1D4ED8",
        shadowOpacity: 0.08,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
      },
      android: { elevation: 3 },
    }),
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  heroCopy: {
    marginTop: 8,
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
  },
  list: { paddingHorizontal: 14, gap: 12 },
  card: {
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
  },
  cardActive: {
    borderColor: c.blue + "66",
    backgroundColor: c.card,
    ...Platform.select({
      ios: {
        shadowColor: c.blue,
        shadowOpacity: 0.14,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 3 },
    }),
  },
  cardMain: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
  },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
  },
  name: {
    fontSize: 15.5,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  activePill: {
    backgroundColor: c.blue,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activePillText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800" as const,
  },
  meta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  tags: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 6,
  },
  tag: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: c.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  tagText: {
    fontSize: 10,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tagMint: {
    backgroundColor: c.softMint,
    borderColor: c.green + "33",
  },
  tagMintText: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.green,
  },
  cardActions: {
    flexDirection: "row" as const,
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  secondary: {
    flex: 1,
    alignItems: "center" as const,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.card2,
  },
  secondaryText: {
    fontSize: 12.5,
    fontWeight: "800" as const,
    color: c.text,
  },
  workspaceBtn: {
    flex: 1.2,
    alignItems: "center" as const,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.blue,
  },
  workspaceBtnText: {
    fontSize: 12.5,
    fontWeight: "800" as const,
    color: "#fff",
  },
  empty: {
    alignItems: "center" as const,
    paddingTop: 48,
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.softBlue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 13.5,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 19,
    maxWidth: 280,
  },
  primaryCta: {
    marginTop: 12,
    backgroundColor: c.blue,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryCtaText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
}));
