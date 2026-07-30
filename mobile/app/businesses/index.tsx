/**
 * Manage businesses — list + switcher + open workspace.
 */
import { useCallback, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Buildings from "reicon-react-native/icons/Buildings";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { BusinessSwitcher } from "@/components/business-switcher";
import {
  getActiveBusinessId,
  listMyBusinesses,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useMyPlanLabel } from "@/lib/tier-tag";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export default function BusinessesManage() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();

  const [activeIdOverride, setActiveId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  // Cached: your own businesses barely change, so this should never spin.
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(
    myId ? key("my-businesses", myId) : null,
    async () => {
      const [biz, stored] = await Promise.all([
        listMyBusinesses(myId!),
        getActiveBusinessId(myId!),
      ]);
      return {
        list: biz,
        activeId:
          stored && biz.some((b) => b.id === stored) ? stored : biz[0]?.id ?? null,
      };
    },
    { ttl: 60_000, persist: true },
  );
  const list = bundle?.list ?? [];
  // Local override wins so tapping a business in the switcher is immediate,
  // otherwise fall back to whatever the cached bundle resolved.
  const activeId = activeIdOverride ?? bundle?.activeId ?? null;

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blue}
            progressViewOffset={H}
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
            <Touchable
              style={s.primaryCta}
              onPress={() => router.push("/businesses/new" as never)}
            >
              <Text style={s.primaryCtaText}>Create business</Text>
            </Touchable>
          </View>
        ) : (
          <View style={s.list}>
            {list.map((b) => {
              const active = b.id === activeId;
              return (
                <View key={b.id} style={[s.card, active && s.cardActive]}>
                  <Touchable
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
                            <Ionicons name="star" size={9} color="#fff" />
                            <Text style={s.activePillText}>Primary</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={s.meta} numberOfLines={1}>
                        {roleLabel(b.role)}
                        {b.city ? ` · ${b.city}` : ""}
                        {planText ? ` · ${planText}` : ""}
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
                  </Touchable>
                  <View style={s.cardActions}>
                    {!active ? (
                      <Touchable
                        style={s.secondary}
                        onPress={() => {
                          void setActiveBusinessId(b.id, myId).then(() => setActiveId(b.id));
                        }}
                      >
                        <Ionicons name="star-outline" size={13} color={colors.blue} />
                        <Text style={s.secondaryText}>Make primary</Text>
                      </Touchable>
                    ) : null}
                    <Touchable
                      style={s.secondary}
                      onPress={() =>
                        router.push(`/business/${encodeURIComponent(b.slug || b.id)}` as never)
                      }
                    >
                      <Text style={s.secondaryText}>Public page</Text>
                    </Touchable>
                    <Touchable
                      style={s.workspaceBtn}
                      onPress={() =>
                        router.push(
                          `/businesses/${encodeURIComponent(b.slug || b.id)}/workspace` as never,
                        )
                      }
                    >
                      <Text style={s.workspaceBtnText}>Workspace</Text>
                    </Touchable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title="Business Profiles"
        subtitle="Switch, publish and manage"
        back
        icon={Buildings}
        tint="blue"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction
            name="add"
            label="Create business"
            onPress={() => router.push("/businesses/new" as never)}
          />
        }
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  hero: {
    margin: 14,
    padding: 18,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 6, 16, "#1D4ED8", 0.08),
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  heroCopy: {
    marginTop: 8,
    fontSize: 14,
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
    boxShadow: shadow(0, 4, 14, c.blue, 0.14),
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
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  activePill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    backgroundColor: c.blue,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  activePillText: {
    color: "#fff",
    fontSize: 11,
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
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tagMint: {
    backgroundColor: c.softMint,
    borderColor: c.green + "33",
  },
  tagMintText: {
    fontSize: 11,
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
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: c.card2,
  },
  secondaryText: {
    fontSize: 12,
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
    fontSize: 12,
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
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyCopy: {
    fontSize: 14,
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
