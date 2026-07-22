import { useCallback, useEffect, useMemo, useState } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { WebView } from "react-native-webview";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import Buildings from "reicon-react-native/icons/Buildings";
import { Avatar } from "@/components/avatar";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { EnquirySheet } from "@/components/enquiry-sheet";
import {
  buildMapHtml,
  businessPathSlug,
  distanceKm,
  fetchDirectoryBusinesses,
  filterDirectory,
  hasCoords,
  relativeUpdated,
  type DirectoryBusiness,
} from "@/lib/businesses";
import { isRealId } from "@/lib/rfq";
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const FILTERS = ["All", "Verified", "Top rated", "With reviews", "Exporters", "Mapped"] as const;
type ViewMode = "list" | "map" | "foryou";

type SortKey = "relevance" | "rating" | "nearest" | "recent";
const SORTS: { id: SortKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "relevance", label: "Relevance", icon: "sparkles-outline" },
  { id: "rating", label: "Top rated", icon: "star-outline" },
  { id: "nearest", label: "Nearest", icon: "navigate-outline" },
  { id: "recent", label: "Recent", icon: "time-outline" },
];

const SUBTITLE: Record<ViewMode, string> = {
  list: "Real businesses on Unikbiz — yours appears first.",
  map: "Live pins from the directory — suppliers near you.",
  foryou: "AI-style picks with reasons you can see.",
};

const VIEW_TABS: readonly { id: ViewMode; label: string }[] = [
  { id: "list", label: "List" },
  { id: "map", label: "Map" },
  { id: "foryou", label: "For You" },
];

export default function DirectoryScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewMode>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [rows, setRows] = useState<DirectoryBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [me, setMe] = useState({ lat: 20.5937, lng: 78.9629 });
  const [sort, setSort] = useState<SortKey>("relevance");
  const [enquiryBiz, setEnquiryBiz] = useState<DirectoryBusiness | null>(null);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      // Always re-hit cloud — no local cache of directory rows
      const data = await fetchDirectoryBusinesses();
      setRows(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Reload whenever the screen is focused so web edits show as current data
  useFocusEffect(
    useCallback(() => {
      void load({ silent: true });
    }, [load]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Optional geo — for distance labels
  useEffect(() => {
    // Optional browser geolocation when available (Expo web / some runtimes)
    try {
      const nav = globalThis as { navigator?: { geolocation?: {
        getCurrentPosition: (
          ok: (pos: { coords: { latitude: number; longitude: number } }) => void,
          err?: () => void,
          opts?: object,
        ) => void;
      } } };
      nav.navigator?.geolocation?.getCurrentPosition?.(
        (pos) => setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {},
        { timeout: 6000, maximumAge: 600_000 },
      );
    } catch {
      /* ignore — keep India center */
    }
  }, []);

  async function refresh() {
    setRefreshing(true);
    await load({ silent: true });
  }

  const filtered = useMemo(() => filterDirectory(rows, query, filter), [rows, query, filter]);

  const distanceOf = useCallback(
    (b: DirectoryBusiness) =>
      hasCoords(b) && me.lat ? distanceKm(me, { lat: b.lat, lng: b.lng }) : Number.POSITIVE_INFINITY,
    [me],
  );

  // Own listing always leads; then the chosen sort order.
  const shown = useMemo(() => {
    const arr = [...filtered];
    const own = (b: DirectoryBusiness) => Number(!!b.isOwn);
    const trust = (b: DirectoryBusiness) =>
      (b.rating || 0) * 20 + (b.reviews || 0) * 2 + (b.gst ? 5 : 0) + (b.verified ? 3 : 0);
    const time = (b: DirectoryBusiness) => (b.updatedAt ? new Date(b.updatedAt).getTime() : 0);
    arr.sort((a, b) => {
      if (own(a) !== own(b)) return own(b) - own(a);
      if (sort === "rating") return trust(b) - trust(a);
      if (sort === "recent") return time(b) - time(a);
      if (sort === "nearest") return distanceOf(a) - distanceOf(b);
      return 0; // relevance → keep fetchDirectory rank
    });
    return arr;
  }, [filtered, sort, distanceOf]);

  // Category quick-chips from live data (most common first).
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of rows) {
      const c = (b.category || "").trim();
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 10);
  }, [rows]);

  const mapped = useMemo(() => shown.filter(hasCoords), [shown]);

  const selected = selectedId ? rows.find((b) => b.id === selectedId) ?? null : null;

  const mapHtml = useMemo(() => {
    const pins = mapped.map((b) => ({
      id: b.id,
      name: b.name,
      lat: b.lat,
      lng: b.lng,
      verified: b.gst || b.verified,
    }));
    const center =
      pins.length === 1
        ? { lat: pins[0].lat, lng: pins[0].lng }
        : me;
    return buildMapHtml(pins, center);
  }, [mapped, me]);

  const recs = useMemo(() => buildRecommendations(rows), [rows]);

  return (
    <View style={s.page}>
      {view === "map" ? (
        <View style={s.mapWrap}>
          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: H + 40 }} />
          ) : mapped.length === 0 ? (
            <View style={{ paddingTop: H }}>
              <Empty
                title="No mapped businesses"
                copy="Listings with coordinates appear on the map. Try List view."
              />
            </View>
          ) : (
            <>
              <WebView
                originWhitelist={["*"]}
                source={{ html: mapHtml }}
                style={s.map}
                onMessage={(e) => {
                  try {
                    const msg = JSON.parse(e.nativeEvent.data) as { type?: string; id?: string };
                    if (msg.type === "select" && msg.id) setSelectedId(msg.id);
                  } catch {
                    /* ignore */
                  }
                }}
              />
              {selected ? (
                <Pressable
                  style={s.mapCard}
                  onPress={() => router.push(`/business/${businessPathSlug(selected)}` as never)}
                >
                  <Avatar name={selected.name} uri={selected.logoUrl} size={48} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.cardName} numberOfLines={1}>
                      {selected.name}
                    </Text>
                    <Text style={s.cardMeta} numberOfLines={1}>
                      {selected.category} · {selected.city}
                    </Text>
                    {selected.rating > 0 ? (
                      <Text style={s.rating}>
                        ★ {selected.rating.toFixed(1)} ({selected.reviews})
                      </Text>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              ) : (
                <View style={s.mapHint}>
                  <Text style={s.mapHintText}>
                    {mapped.length} pin{mapped.length === 1 ? "" : "s"} · tap a marker
                  </Text>
                </View>
              )}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.mapStrip}
                contentContainerStyle={{ gap: 10, paddingHorizontal: 12 }}
              >
                {mapped.map((b) => (
                  <Pressable
                    key={b.id}
                    onPress={() => setSelectedId(b.id)}
                    style={[s.stripChip, selectedId === b.id && s.stripChipOn]}
                  >
                    <Text style={[s.stripText, selectedId === b.id && { color: "#fff" }]} numberOfLines={1}>
                      {b.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          )}
        </View>
      ) : view === "foryou" ? (
        <Animated.ScrollView
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: 40 + insets.bottom,
            paddingHorizontal: 14,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.blue}
              progressViewOffset={H}
            />
          }
        >
          <Text style={s.sectionLabel}>Recommended for you</Text>
          <Text style={s.sectionCopy}>Based on live directory data — same spirit as web For You.</Text>
          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 24 }} />
          ) : recs.length === 0 ? (
            <Empty title="No recommendations yet" copy="Add businesses or complete your profile." />
          ) : (
            recs.map((r) => (
              <Pressable
                key={r.id}
                style={s.recCard}
                onPress={() => {
                  if (r.href.startsWith("/")) router.push(r.href as never);
                }}
              >
                <View style={[s.recIcon, { backgroundColor: r.tint }]}>
                  <Ionicons name={r.icon} size={18} color={r.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.recType}>{r.type}</Text>
                  <Text style={s.recTitle}>{r.title}</Text>
                  <Text style={s.recSub}>{r.subtitle}</Text>
                  {r.reasons.map((reason, i) => (
                    <Text key={i} style={s.reason}>
                      · {reason}
                    </Text>
                  ))}
                </View>
                <Ionicons name="arrow-forward" size={18} color={colors.blue} />
              </Pressable>
            ))
          )}
        </Animated.ScrollView>
      ) : (
        /* LIST VIEW */
        <Animated.ScrollView
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.blue}
              progressViewOffset={H}
            />
          }
        >
          <View style={s.searchWrap}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search by business, category or city…"
              placeholderTextColor={colors.muted}
              style={s.search}
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filters}
          >
            {FILTERS.map((f) => {
              const on = filter === f;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} style={[s.chip, on && s.chipOn]}>
                  <Text style={[s.chipText, on && s.chipTextOn]}>{f}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Sort control */}
          <View style={s.sortRow}>
            {SORTS.map((so) => {
              const on = sort === so.id;
              return (
                <Pressable
                  key={so.id}
                  onPress={() => setSort(so.id)}
                  style={[s.sortChip, on && s.sortChipOn]}
                >
                  <Ionicons
                    name={so.icon}
                    size={13}
                    color={on ? colors.blue : colors.muted}
                  />
                  <Text style={[s.sortText, on && { color: colors.blue }]}>{so.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Category quick-chips (from live data) */}
          {categories.length > 0 && !query.trim() ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.catRow}
            >
              {categories.map((cat) => (
                <Pressable key={cat} onPress={() => setQuery(cat)} style={s.catChip}>
                  <Ionicons name="pricetag-outline" size={11} color={colors.muted} />
                  <Text style={s.catChipText}>{cat}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <Text style={s.count}>
            {shown.length} business{shown.length === 1 ? "" : "es"} · live
            {rows.some((b) => b.isOwn) ? " · your listing pinned first" : ""}
          </Text>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
          ) : shown.length === 0 ? (
            <Empty
              title="No businesses yet"
              copy="No matches for this search. Clear filters or add a business from Profile."
              actionLabel="Open profile"
              onAction={() => router.push("/(tabs)/profile")}
            />
          ) : (
            <View style={s.list}>
              {shown.map((b) => (
                <BusinessCard
                  key={b.id}
                  business={b}
                  me={me}
                  onPress={() => router.push(`/business/${businessPathSlug(b)}` as never)}
                  onEnquire={() => setEnquiryBiz(b)}
                  onCall={
                    b.phone
                      ? () => void Linking.openURL(`tel:${b.phone!.replace(/\s/g, "")}`)
                      : undefined
                  }
                />
              ))}
            </View>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader
        title="Business Directory"
        subtitle={SUBTITLE[view]}
        icon={Buildings}
        tint="blue"
        scrollY={scrollY}
        tabs={VIEW_TABS}
        activeTab={view}
        onTabChange={(id) => {
          // Each view mounts its own scroller at offset 0 — resync the chrome.
          scrollY.value = 0;
          setView(id);
        }}
      />

      {enquiryBiz ? (
        <EnquirySheet
          visible
          onClose={() => setEnquiryBiz(null)}
          businessId={enquiryBiz.id}
          productTitle={enquiryBiz.name}
          sellerName={[enquiryBiz.category, enquiryBiz.city].filter(Boolean).join(" · ")}
          onSent={() => setEnquiryBiz(null)}
        />
      ) : null}
    </View>
  );
}

function BusinessCard({
  business: b,
  me,
  onPress,
  onEnquire,
  onCall,
}: {
  business: DirectoryBusiness;
  me: { lat: number; lng: number };
  onPress: () => void;
  onEnquire: () => void;
  onCall?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const dist =
    hasCoords(b) && me.lat
      ? distanceKm(me, { lat: b.lat, lng: b.lng })
      : null;
  const canEnquire = isRealId(b.id);

  return (
    <Pressable onPress={onPress} style={[s.card, b.isOwn && s.cardOwn]}>
      {b.isOwn ? (
        <View style={s.ownBadge}>
          <Ionicons name="star" size={10} color="#fff" />
          <Text style={s.ownBadgeText}>Your business</Text>
        </View>
      ) : null}
      {b.coverUrl ? (
        <Image source={{ uri: b.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        <View style={[s.cardCover, s.cardCoverFallback]} />
      )}
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <Avatar name={b.name} uri={b.logoUrl} size={48} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.cardName} numberOfLines={1}>
              {b.name}
              {(b.gst || b.verified) ? " ✓" : ""}
            </Text>
            <Text style={s.cardMeta} numberOfLines={1}>
              {b.category} · {b.city}
            </Text>
            <View style={s.cardStats}>
              {b.rating > 0 ? (
                <Text style={s.rating}>
                  ★ {b.rating.toFixed(1)} ({b.reviews})
                </Text>
              ) : (
                <Text style={s.cardMeta}>New</Text>
              )}
              {dist != null && dist < 500 ? (
                <Text style={s.cardMeta}> · {dist < 10 ? dist.toFixed(1) : Math.round(dist)} km</Text>
              ) : null}
            </View>
            {b.updatedAt ? (
              <Text style={s.updated}>{relativeUpdated(b.updatedAt)}</Text>
            ) : null}
          </View>
        </View>
        {b.blurb ? (
          <Text style={s.blurb} numberOfLines={2}>
            {b.blurb}
          </Text>
        ) : null}
        <View style={s.badgeRow}>
          {b.gst ? <Badge label="GST" /> : null}
          {b.exporter ? <Badge label="Exporter" /> : null}
          {hasCoords(b) ? <Badge label="Mapped" /> : null}
          {b.years > 0 ? <Badge label={`${b.years} yrs`} /> : null}
          {b.response && b.response !== "—" ? <Badge label={b.response} /> : null}
        </View>

        {/* Actions — web parity: View · Enquire/Manage · Call */}
        <View style={s.actionRow}>
          <Pressable onPress={onPress} style={s.actOutline}>
            <Text style={s.actOutlineText}>View</Text>
          </Pressable>
          {b.isOwn ? (
            <Pressable
              onPress={() => router.push("/(tabs)/profile" as never)}
              style={[s.actPrimary, { backgroundColor: colors.blue }]}
            >
              <Text style={s.actPrimaryText}>Manage</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={onEnquire}
              disabled={!canEnquire}
              style={[s.actPrimary, { backgroundColor: colors.blue }, !canEnquire && { opacity: 0.5 }]}
            >
              <Text style={s.actPrimaryText}>Enquire</Text>
            </Pressable>
          )}
          {!b.isOwn && onCall ? (
            <Pressable onPress={onCall} style={s.actIcon}>
              <Ionicons name="call-outline" size={16} color={colors.blue} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

function Badge({ label }: { label: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.miniBadge}>
      <Text style={s.miniBadgeText}>{label}</Text>
    </View>
  );
}

function Empty({
  title,
  copy,
  actionLabel,
  onAction,
}: {
  title: string;
  copy: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type Rec = {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  reasons: string[];
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  tint: string;
};

function buildRecommendations(rows: DirectoryBusiness[]): Rec[] {
  const list: Rec[] = [];
  const top = rows.filter((b) => b.rating >= 4 && b.reviews > 0).slice(0, 4);
  const exporters = rows.filter((b) => b.exporter).slice(0, 3);
  const mapped = rows.filter(hasCoords).slice(0, 3);

  if (!rows.length) {
    list.push({
      id: "ai-setup",
      type: "Next step",
      title: "Add your business to the directory",
      subtitle: "Profile → business listing appears first",
      reasons: ["Buyers search verified partners", "Show location, GST and hours"],
      href: "/(tabs)/profile",
      icon: "rocket-outline",
      color: "#7C3AED",
      tint: "#F3E8FF",
    });
    return list;
  }

  for (const b of top) {
    list.push({
      id: `biz-${b.id}`,
      type: "Business",
      title: b.name,
      subtitle: `${b.category} · ${b.city} · ★ ${b.rating.toFixed(1)}`,
      reasons: [
        b.reviews > 0 ? `${b.reviews} reviews on Unikbiz` : "Emerging listing",
        b.gst ? "GST verified" : "Growing trust profile",
        b.exporter ? "Exporter" : "Local & national supply",
      ],
      href: `/business/${businessPathSlug(b)}`,
      icon: "business-outline",
      color: colors.blue,
      tint: colors.softBlue,
    });
  }

  for (const b of exporters) {
    if (list.some((x) => x.id === `biz-${b.id}`)) continue;
    list.push({
      id: `exp-${b.id}`,
      type: "Exporter",
      title: b.name,
      subtitle: `Export-ready · ${b.city}`,
      reasons: ["Flagged as exporter", "Good fit for overseas leads"],
      href: `/business/${businessPathSlug(b)}`,
      icon: "globe-outline",
      color: "#0E9F6E",
      tint: colors.softMint,
    });
  }

  if (mapped.length) {
    list.push({
      id: "ai-map",
      type: "Next step",
      title: "Explore the map",
      subtitle: `${mapped.length} businesses with live pins`,
      reasons: ["See suppliers near you", "Open directions from profiles"],
      href: "/directory",
      icon: "map-outline",
      color: "#E87931",
      tint: "#FFF4EB",
    });
  }

  return list.slice(0, 12);
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  searchWrap: {
    marginHorizontal: 14,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    height: 48,
  },
  search: { flex: 1, color: colors.text, fontSize: 15 },
  filters: { paddingHorizontal: 14, gap: 8, paddingVertical: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { color: colors.text, fontWeight: "800", fontSize: 12 },
  chipTextOn: { color: "#fff" },

  sortRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  sortChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortChipOn: { backgroundColor: colors.softBlue, borderColor: colors.blue },
  sortText: { fontSize: 11.5, fontWeight: "800", color: colors.muted },
  catRow: { paddingHorizontal: 14, gap: 7, paddingBottom: 10 },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipText: { fontSize: 11.5, fontWeight: "700", color: colors.text },
  count: {
    paddingHorizontal: 16,
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 10,
  },
  list: { paddingHorizontal: 14, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardOwn: { borderColor: colors.blue + "55" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  actOutline: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  actOutlineText: { fontSize: 13, fontWeight: "800", color: colors.text },
  actPrimary: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
  },
  actPrimaryText: { fontSize: 13, fontWeight: "800", color: "#fff" },
  actIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.softBlue,
  },
  ownBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blue,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  ownBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  cardCover: { height: 88, width: "100%", backgroundColor: colors.softBlue },
  cardCoverFallback: {
    backgroundColor: "#DBEAFE",
  },
  cardBody: { padding: 12, gap: 8 },
  cardTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  cardName: { color: colors.text, fontWeight: "800", fontSize: 15 },
  cardMeta: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  cardStats: { flexDirection: "row", alignItems: "center", marginTop: 3 },
  rating: { color: "#D97706", fontWeight: "800", fontSize: 12 },
  updated: { color: colors.blue, fontSize: 10, fontWeight: "700", marginTop: 3 },
  blurb: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  miniBadge: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  miniBadgeText: { color: colors.green, fontSize: 10, fontWeight: "800" },
  empty: {
    margin: 14,
    padding: 24,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  emptyTitle: { color: colors.text, fontWeight: "800", fontSize: 15 },
  emptyCopy: { color: colors.muted, textAlign: "center", marginTop: 6, lineHeight: 18, fontSize: 13 },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  mapWrap: { flex: 1 },
  map: { flex: 1, backgroundColor: "#E8EEF6" },
  mapCard: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 70,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.12), },
  mapHint: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 70,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
  },
  mapHintText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  mapStrip: { position: "absolute", left: 0, right: 0, bottom: 16, maxHeight: 44 },
  stripChip: {
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 160,
  },
  stripChipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  stripText: { color: colors.text, fontWeight: "800", fontSize: 12 },
  sectionLabel: { color: colors.text, fontSize: 16, fontWeight: "800", marginTop: 8 },
  sectionCopy: { color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 14 },
  recCard: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 10,
    alignItems: "flex-start",
  },
  recIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  recType: { color: colors.muted, fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  recTitle: { color: colors.text, fontWeight: "800", fontSize: 15, marginTop: 2 },
  recSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  reason: { color: colors.muted, fontSize: 11, marginTop: 3, lineHeight: 15 },
}));
