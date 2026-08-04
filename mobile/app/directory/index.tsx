import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { key as qkey } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import * as Location from "expo-location";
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
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { EnquirySheet } from "@/components/enquiry-sheet";
import {
  buildMapHtml,
  businessPathSlug,
  distanceKm,
  fetchDirectoryBusinesses,
  filterDirectory,
  hasCoords,
  isOpenNow,
  kindOf,
  KIND_META,
  relativeUpdated,
  todayHoursLabel,
  type DirectoryBusiness,
  type MapPinLite,
} from "@/lib/businesses";
import {
  buildDirectoryRecs,
  REC_CATS,
  type DirectoryRec,
  type RecCat,
  type RecType,
} from "@/lib/directory-recs";
import { isRealId } from "@/lib/rfq";
import { Touchable } from "@/components/ui/press";
import { alpha, onColor } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSurfaces } from "@/lib/surfaces";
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
  map: "Live pins — suppliers, buyers and partners near you.",
  foryou: "AI picks that grow your business — with reasons you can see.",
};

const VIEW_TABS: readonly { id: ViewMode; label: string }[] = [
  { id: "list", label: "List" },
  { id: "map", label: "Map" },
  { id: "foryou", label: "For You" },
];

const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };

export default function DirectoryScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const surfaces = useSurfaces();

  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewMode>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  // Cached so returning to the directory (very common — you tap into a business
  // and come back) paints the list and the map pins immediately.
  const {
    data: rows = [],
    loading,
    refresh: load,
  } = useCached(qkey("directory"), fetchDirectoryBusinesses, {
    ttl: 60_000,
    persist: true,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [me, setMe] = useState(INDIA_CENTER);
  const [meReal, setMeReal] = useState(false);
  const [sort, setSort] = useState<SortKey>("relevance");
  const [enquiryBiz, setEnquiryBiz] = useState<DirectoryBusiness | null>(null);

  // Map controls
  const webRef = useRef<WebView>(null);
  const [mapMode, setMapMode] = useState<"standard" | "dark">("standard");
  const [industry, setIndustry] = useState<string | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  // For You controls
  const [recCat, setRecCat] = useState<RecCat>("all");
  const [recs, setRecs] = useState<DirectoryRec[]>([]);
  const [signals, setSignals] = useState<string[]>([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [hiddenRecs, setHiddenRecs] = useState<Record<string, true>>({});
  const [whyOpen, setWhyOpen] = useState<Record<string, boolean>>({});

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  // Revalidate on focus; useCached already fetched on mount and shows cached rows
  // meanwhile, so this never blanks the screen.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Real device GPS — for distance labels + the "you are here" dot.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!alive || status !== "granted") return;

        // Last-known is instant (if available); refine with a fresh fix.
        const last = await Location.getLastKnownPositionAsync();
        if (alive && last) {
          setMe({ lat: last.coords.latitude, lng: last.coords.longitude });
          setMeReal(true);
        }

        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (alive) {
          setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setMeReal(true);
        }
      } catch {
        /* permission denied / no fix — keep India center or owner fallback */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Fall back to the owner's own pinned business as "me" when GPS is unavailable.
  useEffect(() => {
    if (meReal) return;
    const own = rows.find((b) => b.isOwn && hasCoords(b));
    if (own) {
      setMe({ lat: own.lat, lng: own.lng });
      setMeReal(true);
    }
  }, [rows, meReal]);

  // Build the For You feed lazily when the tab is opened / data refreshes.
  useEffect(() => {
    if (view !== "foryou") return;
    let alive = true;
    setRecsLoading(true);
    void buildDirectoryRecs(rows)
      .then((r) => {
        if (!alive) return;
        setRecs(r.recs);
        setSignals(r.signals);
      })
      .finally(() => {
        if (alive) setRecsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [view, rows]);

  async function refresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      // The old loader reset this in its own finally; useCached does not own it.
      setRefreshing(false);
    }
  }

  /* ── List view data ── */
  const filtered = useMemo(() => filterDirectory(rows, query, filter), [rows, query, filter]);

  const distanceOf = useCallback(
    (b: DirectoryBusiness) =>
      hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : Number.POSITIVE_INFINITY,
    [me],
  );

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
      return 0;
    });
    return arr;
  }, [filtered, sort, distanceOf]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of rows) {
      const c = (b.category || "").trim();
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 10);
  }, [rows]);

  /* ── Map view data ── */
  const industries = useMemo(() => {
    const set = new Set<string>();
    for (const b of rows) if (hasCoords(b) && b.category?.trim()) set.add(b.category.trim());
    return [...set].sort();
  }, [rows]);

  const mapBusinesses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((b) => {
      if (!hasCoords(b)) return false;
      if (industry && !(b.category || "").toLowerCase().includes(industry.toLowerCase())) return false;
      if (verifiedOnly && !(b.gst || b.verified)) return false;
      if (openNow && isOpenNow(b.hours) === false) return false;
      if (
        q &&
        !(
          b.name.toLowerCase().includes(q) ||
          (b.category || "").toLowerCase().includes(q) ||
          (b.city || "").toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [rows, industry, verifiedOnly, openNow, query]);

  const pins = useMemo<MapPinLite[]>(
    () =>
      mapBusinesses.map((b) => {
        const kind = kindOf(b.category);
        const open = isOpenNow(b.hours);
        return {
          id: b.id,
          name: b.name,
          lat: b.lat,
          lng: b.lng,
          kind,
          color: KIND_META[kind].color,
          verified: b.gst || b.verified,
          open: open === null ? true : open,
          logoUrl: b.logoUrl,
        };
      }),
    [mapBusinesses],
  );

  const nearby = useMemo(
    () => pins.map((p) => ({ p, d: distanceKm(me, { lat: p.lat, lng: p.lng }) })).sort((a, b) => a.d - b.d),
    [pins, me],
  );

  const selected = selectedId ? rows.find((b) => b.id === selectedId) ?? null : null;
  const selectedKind = selected ? kindOf(selected.category) : null;
  const selectedOpen = selected ? isOpenNow(selected.hours) : null;
  const selectedDist = selected && hasCoords(selected) ? distanceKm(me, { lat: selected.lat, lng: selected.lng }) : null;

  // Rebuild the map HTML only when the pin *set* changes (mode / selection are
  // injected live to avoid a full WebView reload).
  const pinSig = useMemo(
    () =>
      pins.map((p) => `${p.id}:${p.open ? 1 : 0}:${p.logoUrl ? 1 : 0}`).join(",") +
      `|${meReal ? 1 : 0}|${me.lat.toFixed(3)},${me.lng.toFixed(3)}`,
    [pins, me, meReal],
  );

  const mapHtml = useMemo(() => {
    const center = pins.length === 1 ? { lat: pins[0].lat, lng: pins[0].lng } : me;
    return buildMapHtml(pins, center, meReal ? me : null, mapMode, selectedId);
    // Only pinSig drives rebuilds; mapMode/selectedId apply the current values at
    // reload time and are otherwise pushed via injectJavaScript below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinSig]);

  // A fresh HTML payload means the page reloads → wait for its ready ping again.
  useEffect(() => {
    setMapReady(false);
  }, [mapHtml]);

  useEffect(() => {
    if (mapReady) webRef.current?.injectJavaScript(`window.__setMode&&window.__setMode('${mapMode}');true;`);
  }, [mapMode, mapReady]);

  useEffect(() => {
    if (mapReady && selectedId)
      webRef.current?.injectJavaScript(`window.__select&&window.__select(${JSON.stringify(selectedId)});true;`);
  }, [selectedId, mapReady]);

  const recenterMe = useCallback(() => {
    webRef.current?.injectJavaScript(
      `window.__recenter&&window.__recenter(${me.lat},${me.lng},${meReal ? 11 : 5});true;`,
    );
  }, [me, meReal]);

  const shownRecs = useMemo(
    () =>
      recs.filter(
        (r) =>
          !hiddenRecs[r.id] &&
          (r.type !== "product" || surfaces.products) &&
          (r.type !== "lead" || surfaces.requirements) &&
          (r.type !== "course" || surfaces.learning) &&
          (recCat === "all" || r.cat === recCat),
      ),
    [recs, hiddenRecs, recCat, surfaces.products, surfaces.requirements, surfaces.learning],
  );

  return (
    <View style={s.page}>
      {view === "map" ? (
        /* ─────────────────────────── MAP ─────────────────────────── */
        <View style={s.mapWrap}>
          <View style={{ paddingTop: H }}>
            <View style={s.mapSearchWrap}>
              <Ionicons name="search" size={17} color={colors.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search mapped businesses or a city…"
                placeholderTextColor={colors.muted}
                style={s.search}
              />
              {query ? (
                <Touchable onPress={() => setQuery("")} hitSlop={12} scaleTo={0.85} accessibilityLabel="Clear search">
                  <Ionicons name="close-circle" size={17} color={colors.muted} />
                </Touchable>
              ) : null}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.industryRow}
            >
              <MapChip active={!industry} onPress={() => setIndustry(null)}>
                All
              </MapChip>
              {industries.slice(0, 14).map((i) => (
                <MapChip
                  key={i}
                  active={industry === i}
                  onPress={() => setIndustry(industry === i ? null : i)}
                >
                  {i}
                </MapChip>
              ))}
              <MapChip active={verifiedOnly} onPress={() => setVerifiedOnly((v) => !v)}>
                ✓ GST verified
              </MapChip>
              <MapChip active={openNow} onPress={() => setOpenNow((v) => !v)}>
                Open now
              </MapChip>
            </ScrollView>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 60 }} />
          ) : pins.length === 0 ? (
            <Empty
              title="No mapped businesses"
              copy={
                rows.length
                  ? "No listings match these map filters. Clear them or pin your location in Edit business."
                  : "Pin your shop or factory from Profile so it appears on the map."
              }
              actionLabel="Open profile"
              onAction={() => router.push("/(tabs)/profile")}
            />
          ) : (
            <View style={{ flex: 1 }}>
              <WebView
                ref={webRef}
                originWhitelist={["*"]}
                source={{ html: mapHtml }}
                style={s.map}
                onMessage={(e) => {
                  try {
                    const msg = JSON.parse(e.nativeEvent.data) as { type?: string; id?: string };
                    if (msg.type === "ready") setMapReady(true);
                    else if (msg.type === "select" && msg.id) setSelectedId(msg.id);
                  } catch {
                    /* ignore */
                  }
                }}
              />

              {/* Basemap toggle + Near me */}
              <View style={s.mapControls}>
                <View style={s.modeToggle}>
                  {(["standard", "dark"] as const).map((m) => (
                    <Touchable
                      key={m}
                      onPress={() => setMapMode(m)}
                      haptics={mapMode === m ? null : "selection"}
                      scaleTo={0.94}
                      dimTo={mapMode === m ? 1 : 0.65}
                      selected={mapMode === m}
                      accessibilityLabel={`${m} map style`}
                      style={[s.modeBtn, mapMode === m && s.modeBtnOn]}
                    >
                      <Text style={[s.modeText, mapMode === m && s.modeTextOn]}>{m}</Text>
                    </Touchable>
                  ))}
                </View>
                <Touchable style={s.nearMeBtn} onPress={recenterMe} scaleTo={0.94} accessibilityLabel="Centre map on me">
                  <Ionicons name="locate" size={14} color={colors.blue} />
                  <Text style={s.nearMeText}>Near me</Text>
                </Touchable>
              </View>

              <View style={s.pinCount}>
                <Text style={s.pinCountText}>
                  {pins.length} pin{pins.length === 1 ? "" : "s"} · OpenStreetMap · live
                </Text>
              </View>

              {selected ? (
                <View style={s.selCard}>
                  <View style={s.selTop}>
                    <Avatar name={selected.name} uri={selected.logoUrl} size={46} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.selPills}>
                        {selectedKind ? (
                          <View
                            style={[
                              s.kindPill,
                              { backgroundColor: KIND_META[selectedKind].color + "1a" },
                            ]}
                          >
                            <Text style={[s.kindPillText, { color: KIND_META[selectedKind].color }]}>
                              {KIND_META[selectedKind].label}
                            </Text>
                          </View>
                        ) : null}
                        {selected.gst || selected.verified ? (
                          <Ionicons name="checkmark-circle" size={15} color={colors.green} />
                        ) : null}
                      </View>
                      <Text style={s.cardName} numberOfLines={1}>
                        {selected.name}
                      </Text>
                      <View style={s.selMetaRow}>
                        {selected.rating > 0 ? (
                          <Text style={s.rating}>★ {selected.rating.toFixed(1)}</Text>
                        ) : null}
                        {selectedDist != null && selectedDist < 20000 ? (
                          <Text style={s.cardMeta}>
                            {selectedDist < 10 ? selectedDist.toFixed(1) : Math.round(selectedDist)} km
                          </Text>
                        ) : null}
                        <Text
                          style={[
                            s.openText,
                            selectedOpen === true && { color: colors.green },
                            selectedOpen === false && { color: "#DC2626" },
                          ]}
                        >
                          {selectedOpen === true
                            ? "Open now"
                            : selectedOpen === false
                              ? "Closed"
                              : selected.city || ""}
                        </Text>
                      </View>
                    </View>
                    <Touchable onPress={() => setSelectedId(null)} hitSlop={12} scaleTo={0.85} accessibilityLabel="Close">
                      <Ionicons name="close" size={18} color={colors.muted} />
                    </Touchable>
                  </View>
                  <View style={s.selActions}>
                    <Touchable
                      onPress={() => setEnquiryBiz(selected)}
                      disabled={!isRealId(selected.id)}
                      scaleTo={0.94}
                      accessibilityLabel="Enquire"
                      style={[s.selSoft, !isRealId(selected.id) && { opacity: 0.5 }]}
                    >
                      <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.blue} />
                      <Text style={s.selSoftText}>Enquire</Text>
                    </Touchable>
                    <Touchable
                      scaleTo={0.94}
                      haptics="medium"
                      accessibilityLabel="Directions"
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`,
                        )
                      }
                      style={[s.selPrimary, { backgroundColor: colors.blue }]}
                    >
                      <Ionicons name="navigate" size={14} color={onColor(colors.blue)} />
                      <Text style={s.selPrimaryText}>Directions</Text>
                    </Touchable>
                    <Touchable
                      onPress={() => router.push(`/business/${businessPathSlug(selected)}` as never)}
                      scaleTo={0.94}
                      accessibilityLabel="View business"
                      style={s.selGhost}
                    >
                      <Text style={s.selGhostText}>View</Text>
                      <Ionicons name="arrow-forward" size={13} color={colors.text} />
                    </Touchable>
                  </View>
                </View>
              ) : (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={s.nearStrip}
                  contentContainerStyle={{ gap: 10, paddingHorizontal: 12 }}
                >
                  {nearby.slice(0, 20).map(({ p, d }) => (
                    <Touchable
                      key={p.id}
                      onPress={() => setSelectedId(p.id)}
                      scaleTo={0.95}
                      accessibilityLabel={p.name}
                      style={s.nearCard}
                    >
                      <View style={[s.nearDot, { backgroundColor: p.color }]}>
                        {p.logoUrl ? (
                          <Image source={{ uri: p.logoUrl }} style={s.nearLogo} contentFit="cover" />
                        ) : (
                          <Ionicons name="location" size={13} color="#fff" />
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        {/* Badge is a SIBLING of the name, not text inside it: as a
                            literal "✓" character it inherited the name's colour and
                            weight and rendered as a flat black tick, and it was also
                            subject to the same numberOfLines truncation as the name. */}
                        <View style={s.nameLine}>
                          <Text style={[s.nearName, s.nameShrink]} numberOfLines={1}>
                            {p.name}
                          </Text>
                          {p.verified ? <VerifiedBadge size={13} /> : null}
                        </View>
                        <Text style={s.nearMeta} numberOfLines={1}>
                          {KIND_META[p.kind].label} · {meReal ? `${d < 10 ? d.toFixed(1) : Math.round(d)} km` : ""}
                        </Text>
                      </View>
                    </Touchable>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </View>
      ) : view === "foryou" ? (
        /* ─────────────────────────── FOR YOU ─────────────────────────── */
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
          {/* Signals — "tuned from your live data" */}
          <View style={s.signalsCard}>
            <View style={s.signalsHead}>
              <View style={s.signalsTitle}>
                <Ionicons name="sparkles" size={15} color="#7C3AED" />
                <Text style={s.signalsTitleText}>Tuned from your live data</Text>
              </View>
              <Touchable onPress={() => router.push("/(tabs)/profile")} style={s.improveBtn} scaleTo={0.94} accessibilityLabel="Improve your profile">
                <Text style={s.improveText}>Improve</Text>
              </Touchable>
            </View>
            <View style={s.signalChips}>
              {signals.map((sig) => (
                <View key={sig} style={s.signalChip}>
                  <Text style={s.signalChipText}>{sig}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Category tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.catTabs}
          >
            {REC_CATS.map((c) => {
              const on = recCat === c.id;
              return (
                <Touchable
                  key={c.id}
                  onPress={() => setRecCat(c.id)}
                  haptics={on ? null : "selection"}
                  scaleTo={0.94}
                  dimTo={on ? 1 : 0.65}
                  selected={on}
                  accessibilityRole="tab"
                  accessibilityLabel={c.label}
                  style={[s.catTab, on && s.catTabOn]}
                >
                  <Text style={[s.catTabText, on && s.catTabTextOn]}>{c.label}</Text>
                </Touchable>
              );
            })}
          </ScrollView>

          {recsLoading && recs.length === 0 ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
          ) : shownRecs.length === 0 ? (
            <Empty
              title="Nothing here yet"
              copy="When more businesses, products, communities and events are live, picks appear here. Complete your business profile to personalize."
              actionLabel="Complete profile"
              onAction={() => router.push("/(tabs)/profile")}
            />
          ) : (
            shownRecs.map((r) => (
              <RecCard
                key={r.id}
                rec={r}
                open={!!whyOpen[r.id]}
                onWhy={() => setWhyOpen((w) => ({ ...w, [r.id]: !w[r.id] }))}
                onDismiss={() => setHiddenRecs((h) => ({ ...h, [r.id]: true }))}
                onAction={() => {
                  if (r.href.startsWith("/")) router.push(r.href as never);
                }}
              />
            ))
          )}

          <View style={s.foryouFoot}>
            <Ionicons name="rocket-outline" size={15} color={colors.blue} />
            <Text style={s.foryouFootText}>
              Picks use your city, category and real directory data — not demo placeholders.
            </Text>
          </View>
        </Animated.ScrollView>
      ) : (
        /* ─────────────────────────── LIST ─────────────────────────── */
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
              <Touchable onPress={() => setQuery("")} hitSlop={12} scaleTo={0.85} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={colors.muted} />
              </Touchable>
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
                <Touchable key={f} onPress={() => setFilter(f)} haptics={on ? null : "selection"} scaleTo={0.94} dimTo={on ? 1 : 0.65} selected={on} accessibilityLabel={f} style={[s.chip, on && s.chipOn]}>
                  <Text style={[s.chipText, on && s.chipTextOn]}>{f}</Text>
                </Touchable>
              );
            })}
          </ScrollView>

          <View style={s.sortRow}>
            {SORTS.map((so) => {
              const on = sort === so.id;
              return (
                <Touchable
                  key={so.id}
                  onPress={() => setSort(so.id)}
                  haptics={on ? null : "selection"}
                  scaleTo={0.94}
                  dimTo={on ? 1 : 0.65}
                  selected={on}
                  accessibilityLabel={`Sort by ${so.label}`}
                  style={[s.sortChip, on && s.sortChipOn]}
                >
                  <Ionicons name={so.icon} size={13} color={on ? colors.blue : colors.muted} />
                  <Text style={[s.sortText, on && { color: colors.blue }]}>{so.label}</Text>
                </Touchable>
              );
            })}
          </View>

          {categories.length > 0 && !query.trim() ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.catRow}
            >
              {categories.map((cat) => (
                <Touchable key={cat} onPress={() => setQuery(cat)} scaleTo={0.94} accessibilityLabel={`Search ${cat}`} style={s.catChip}>
                  <Ionicons name="pricetag-outline" size={11} color={colors.muted} />
                  <Text style={s.catChipText}>{cat}</Text>
                </Touchable>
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

/* ─────────────────────────── sub-components ─────────────────────────── */

function MapChip({
  active,
  onPress,
  children,
}: {
  active: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const s = useStyles();
  return (
    <Touchable onPress={onPress} haptics={active ? null : "selection"} scaleTo={0.94} dimTo={active ? 1 : 0.65} selected={active} style={[s.mapChip, active && s.mapChipOn]}>
      <Text style={[s.mapChipText, active && s.mapChipTextOn]} numberOfLines={1}>
        {children}
      </Text>
    </Touchable>
  );
}

const TYPE_META: Record<
  RecType,
  { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; tint: string; action: string }
> = {
  business: { icon: "business", label: "Business", color: "#2563EB", tint: "#DBEAFE", action: "View" },
  product: { icon: "cube", label: "Product", color: "#0EA5E9", tint: "#E0F2FE", action: "View" },
  lead: { icon: "pricetag", label: "RFQ / Lead", color: "#D97706", tint: "#FEF3C7", action: "View RFQ" },
  community: { icon: "people", label: "Community", color: "#10B981", tint: "#D1FAE5", action: "Open" },
  event: { icon: "calendar", label: "Event", color: "#EC4899", tint: "#FCE7F3", action: "Open" },
  course: { icon: "school", label: "Course", color: "#14B8A6", tint: "#CCFBF1", action: "Open" },
  ai: { icon: "sparkles", label: "Next step", color: "#7C3AED", tint: "#F3E8FF", action: "Do this" },
};

function RecCard({
  rec,
  open,
  onWhy,
  onDismiss,
  onAction,
}: {
  rec: DirectoryRec;
  open: boolean;
  onWhy: () => void;
  onDismiss: () => void;
  onAction: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const meta = TYPE_META[rec.type];

  return (
    <View style={s.recCard}>
      <View style={s.recTop}>
        <View style={[s.recIcon, { backgroundColor: meta.tint }]}>
          <Ionicons name={meta.icon} size={18} color={meta.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.recBadges}>
            <View style={[s.recBadge, { backgroundColor: meta.tint }]}>
              <Text style={[s.recBadgeText, { color: meta.color }]}>{meta.label}</Text>
            </View>
            {rec.score != null ? (
              <View style={s.matchBadge}>
                <Text style={s.matchText}>{rec.score}% match</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.recTitle} numberOfLines={2}>
            {rec.title}
          </Text>
          {rec.subtitle ? (
            <Text style={s.recSub} numberOfLines={1}>
              {rec.subtitle}
            </Text>
          ) : null}
        </View>
        <Touchable onPress={onDismiss} hitSlop={12} scaleTo={0.85} accessibilityLabel="Dismiss recommendation" style={s.recClose}>
          <Ionicons name="close" size={16} color={colors.muted} />
        </Touchable>
      </View>

      <Touchable onPress={onWhy} scaleTo={1} dimTo={0.6} accessibilityLabel="Why am I seeing this?" style={s.whyBtn}>
        <Ionicons name="help-circle-outline" size={14} color={colors.muted} />
        <Text style={s.whyText}>Why am I seeing this?</Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-forward"}
          size={12}
          color={colors.muted}
        />
      </Touchable>
      {open ? (
        <View style={s.reasons}>
          {rec.reasons.map((why, i) => (
            <View key={i} style={s.reasonRow}>
              <View style={s.reasonDot} />
              <Text style={s.reasonText}>{why}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={s.recActions}>
        <Touchable onPress={onAction} scaleTo={0.95} haptics="medium" accessibilityLabel={meta.action} style={[s.recAction, { backgroundColor: colors.blue }]}>
          <Text style={s.recActionText}>{meta.action}</Text>
          <Ionicons name="arrow-forward" size={13} color={onColor(colors.blue)} />
        </Touchable>
        <View style={{ flex: 1 }} />
        <Touchable style={s.thumb} hitSlop={12} scaleTo={0.85} accessibilityLabel="Helpful" onPress={() => {}}>
          <Ionicons name="thumbs-up-outline" size={16} color={colors.muted} />
        </Touchable>
        <Touchable style={s.thumb} hitSlop={12} scaleTo={0.85} accessibilityLabel="Not helpful" onPress={onDismiss}>
          <Ionicons name="thumbs-down-outline" size={16} color={colors.muted} />
        </Touchable>
      </View>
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

  const dist = hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : null;
  const canEnquire = isRealId(b.id);
  const open = isOpenNow(b.hours);

  return (
    <Touchable onPress={onPress} scaleTo={0.97} accessibilityLabel={b.name} style={[s.card, b.isOwn && s.cardOwn]}>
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
            <View style={s.nameLine}>
              <Text style={[s.cardName, s.nameShrink]} numberOfLines={1}>
                {b.name}
              </Text>
              {b.gst || b.verified ? <VerifiedBadge size={14} /> : null}
            </View>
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
              {open != null ? (
                <Text style={[s.cardMeta, { color: open ? colors.green : "#DC2626", fontWeight: "800" }]}>
                  {" "}
                  · {open ? "Open" : "Closed"}
                </Text>
              ) : null}
            </View>
            {b.updatedAt ? <Text style={s.updated}>{relativeUpdated(b.updatedAt)}</Text> : null}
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

        <View style={s.actionRow}>
          <Touchable onPress={onPress} scaleTo={0.94} accessibilityLabel="View business" style={s.actOutline}>
            <Text style={s.actOutlineText}>View</Text>
          </Touchable>
          {b.isOwn ? (
            <Touchable
              onPress={() => router.push("/(tabs)/profile" as never)}
              scaleTo={0.94}
              haptics="medium"
              accessibilityLabel="Manage your business"
              style={[s.actPrimary, { backgroundColor: colors.blue }]}
            >
              <Text style={s.actPrimaryText}>Manage</Text>
            </Touchable>
          ) : (
            <Touchable
              onPress={onEnquire}
              disabled={!canEnquire}
              scaleTo={0.94}
              haptics="medium"
              accessibilityLabel="Enquire"
              style={[s.actPrimary, { backgroundColor: colors.blue }, !canEnquire && { opacity: 0.5 }]}
            >
              <Text style={s.actPrimaryText}>Enquire</Text>
            </Touchable>
          )}
          {!b.isOwn && onCall ? (
            <Touchable onPress={onCall} scaleTo={0.9} haptics="medium" accessibilityLabel="Call business" style={s.actIcon}>
              <Ionicons name="call-outline" size={16} color={colors.blue} />
            </Touchable>
          ) : null}
        </View>
      </View>
    </Touchable>
  );
}

function Badge({ label }: { label: string }) {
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
  const s = useStyles();
  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {actionLabel && onAction ? (
        <Touchable onPress={onAction} scaleTo={0.95} haptics="medium" accessibilityLabel={actionLabel} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{actionLabel}</Text>
        </Touchable>
      ) : null}
    </View>
  );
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
    minHeight: 48,
  },
  search: { flex: 1, color: colors.text, fontSize: 14 },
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
  chipTextOn: { color: onColor(colors.blue) },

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
  sortText: { fontSize: 12, fontWeight: "800", color: colors.muted },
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
  catChipText: { fontSize: 12, fontWeight: "700", color: colors.text },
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
  actOutlineText: { fontSize: 14, fontWeight: "800", color: colors.text },
  actPrimary: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 12,
  },
  actPrimaryText: { fontSize: 14, fontWeight: "800", color: onColor(colors.blue) },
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
  ownBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  cardCover: { height: 88, width: "100%", backgroundColor: colors.softBlue },
  cardCoverFallback: { backgroundColor: colors.softBlue },
  cardBody: { padding: 12, gap: 8 },
  cardTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  nameLine: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4 },
  nameShrink: { flexShrink: 1 },
  cardName: { color: colors.text, fontWeight: "800", fontSize: 14 },
  cardMeta: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  cardStats: { flexDirection: "row", alignItems: "center", marginTop: 3, flexWrap: "wrap" },
  rating: { color: "#D97706", fontWeight: "800", fontSize: 12 },
  updated: { color: colors.blue, fontSize: 11, fontWeight: "700", marginTop: 3 },
  blurb: { color: colors.muted, fontSize: 14, lineHeight: 18 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  miniBadge: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  miniBadgeText: { color: colors.green, fontSize: 11, fontWeight: "800" },
  empty: {
    margin: 14,
    padding: 24,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
  },
  emptyTitle: { color: colors.text, fontWeight: "800", fontSize: 14 },
  emptyCopy: { color: colors.muted, textAlign: "center", marginTop: 6, lineHeight: 18, fontSize: 14 },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  emptyBtnText: { color: onColor(colors.blue), fontWeight: "800", fontSize: 14 },

  /* ── Map ── */
  mapWrap: { flex: 1 },
  map: { flex: 1, backgroundColor: colors.card2 },
  mapSearchWrap: {
    marginHorizontal: 14,
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    minHeight: 46,
  },
  industryRow: { paddingHorizontal: 14, gap: 8, paddingVertical: 10 },
  mapChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 180,
  },
  mapChipOn: { backgroundColor: colors.text, borderColor: colors.text },
  mapChipText: { color: colors.text, fontWeight: "700", fontSize: 12 },
  mapChipTextOn: { color: colors.bg },
  mapControls: { position: "absolute", top: 12, left: 12, gap: 8 },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    boxShadow: shadow(0, 2, 8, "#000", 0.12),
  },
  modeBtn: { paddingHorizontal: 14, paddingVertical: 7 },
  modeBtnOn: { backgroundColor: colors.text },
  modeText: { fontSize: 12, fontWeight: "800", color: colors.muted, textTransform: "capitalize" },
  modeTextOn: { color: colors.bg },
  nearMeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    boxShadow: shadow(0, 2, 8, "#000", 0.12),
  },
  nearMeText: { fontSize: 12, fontWeight: "800", color: colors.text },
  pinCount: {
    position: "absolute",
    bottom: 6,
    left: 8,
    backgroundColor: "rgba(15,23,42,0.55)",
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  pinCountText: { color: "#fff", fontSize: 9.5, fontWeight: "600" },

  selCard: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 16,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
    boxShadow: shadow(0, 6, 18, "#000", 0.18),
  },
  selTop: { flexDirection: "row", gap: 12, alignItems: "center" },
  selPills: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  kindPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  kindPillText: { fontSize: 11, fontWeight: "800" },
  selMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" },
  openText: { fontSize: 12, fontWeight: "700", color: colors.muted },
  selActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  selSoft: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.softBlue,
  },
  selSoftText: { fontSize: 12, fontWeight: "800", color: colors.blue },
  selPrimary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  selPrimaryText: { fontSize: 12, fontWeight: "800", color: onColor(colors.blue) },
  selGhost: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: "auto",
    paddingVertical: 9,
    paddingHorizontal: 8,
  },
  selGhostText: { fontSize: 12, fontWeight: "800", color: colors.text },

  nearStrip: { position: "absolute", left: 0, right: 0, bottom: 14, maxHeight: 64 },
  nearCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 9,
    width: 190,
    boxShadow: shadow(0, 3, 10, "#000", 0.12),
  },
  nearDot: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  nearLogo: { width: "100%", height: "100%" },
  nearName: { color: colors.text, fontWeight: "800", fontSize: 12 },
  nearMeta: { color: colors.muted, fontSize: 11, marginTop: 1, fontWeight: "600" },

  /* ── For You ── */
  signalsCard: {
    marginTop: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: alpha(colors.ai, 0.2),
    backgroundColor: colors.surface,
    padding: 14,
  },
  signalsHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  signalsTitle: { flexDirection: "row", alignItems: "center", gap: 7 },
  signalsTitleText: { color: colors.text, fontWeight: "800", fontSize: 14 },
  improveBtn: {
    backgroundColor: colors.softBlue,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  improveText: { color: colors.blue, fontWeight: "800", fontSize: 12 },
  signalChips: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 },
  signalChip: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  signalChipText: { color: colors.text, fontWeight: "700", fontSize: 12 },

  catTabs: { gap: 8, paddingVertical: 14 },
  catTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catTabOn: { backgroundColor: colors.text, borderColor: colors.text },
  catTabText: { color: colors.muted, fontWeight: "800", fontSize: 14 },
  catTabTextOn: { color: colors.bg },

  recCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 12,
  },
  recTop: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  recIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  recBadges: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  recBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  recBadgeText: { fontSize: 11, fontWeight: "800" },
  matchBadge: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  matchText: { fontSize: 11, fontWeight: "800", color: "#16A34A" },
  recTitle: { color: colors.text, fontWeight: "800", fontSize: 14, marginTop: 5, lineHeight: 19 },
  recSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  recClose: { padding: 2 },
  whyBtn: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 12 },
  whyText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  reasons: { marginTop: 8, backgroundColor: colors.bg, borderRadius: 12, padding: 12, gap: 8 },
  reasonRow: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  reasonDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ai, marginTop: 6 },
  reasonText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 17 },
  recActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  recAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  recActionText: { color: onColor(colors.blue), fontWeight: "800", fontSize: 14 },
  thumb: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
  },
  foryouFoot: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginTop: 4,
  },
  foryouFootText: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 16 },
}));
