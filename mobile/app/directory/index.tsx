import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { key as qkey } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { WebView } from "react-native-webview";
import {
  AppIcon,
  Search,
  XCircle,
  MapPin,
  CheckCircle2,
  X,
  Navigation,
  ArrowRight,
  FilledStar,
  Tag,
  Phone,
} from "@/components/ui/app-icon";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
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
  type DirectoryBusiness,
  type MapPinLite,
  type PinKind,
} from "@/lib/businesses";
import { ScreenEmpty } from "@/components/ui/layout";
import { alpha, onColor, readableOn } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const FILTERS = ["All", "Verified", "Exporters", "Mapped"] as const;
type ViewMode = "list" | "map";

type SortKey = "relevance" | "trusted" | "nearest" | "recent";
const SORTS: { id: SortKey; label: string; icon: string }[] = [
  { id: "relevance", label: "Relevance", icon: "sparkles" },
  { id: "trusted", label: "Most trusted", icon: "shield-checkmark" },
  { id: "nearest", label: "Nearest", icon: "navigation" },
  { id: "recent", label: "Recent", icon: "time" },
];

const SUBTITLE: Record<ViewMode, string> = {
  list: "Real businesses across India — your listing appears first.",
  map: "Live Google Maps view — explore verified businesses category-wise.",
};

const VIEW_TABS: readonly { id: ViewMode; label: string }[] = [
  { id: "list", label: "Directory" },
  { id: "map", label: "Google Map" },
];

const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };

export default function DirectoryScreen() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const kindTone = (kind?: PinKind | null) =>
    readableOn((kind && KIND_META[kind]?.color) || colors.blue, colors.bg);

  const insets = useSafeAreaInsets();
  const [view, setView] = useState<ViewMode>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [category, setCategory] = useState<string | null>(null);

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

  // Map controls
  const webRef = useRef<WebView>(null);
  const [mapMode, setMapMode] = useState<"standard" | "satellite" | "dark">("standard");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [openNow, setOpenNow] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Real GPS fix
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!alive || status !== "granted") return;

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
        /* ignore */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Fallback to own pinned business coords
  useEffect(() => {
    if (meReal) return;
    const own = rows.find((b) => b.isOwn && hasCoords(b));
    if (own) {
      setMe({ lat: own.lat, lng: own.lng });
      setMeReal(true);
    }
  }, [rows, meReal]);

  async function refresh() {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  // Extract dynamic categories with live business counts
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of rows) {
      const c = (b.category || "").trim();
      if (c) counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  /* ── List view filtering ── */
  const distanceOf = useCallback(
    (b: DirectoryBusiness) =>
      hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : Number.POSITIVE_INFINITY,
    [me],
  );

  const filtered = useMemo(() => {
    const list = filterDirectory(rows, query, filter);
    if (!category) return list;
    return list.filter((b) =>
      (b.category || "").toLowerCase().includes(category.toLowerCase()),
    );
  }, [rows, query, filter, category]);

  const shown = useMemo(() => {
    const arr = [...filtered];
    const own = (b: DirectoryBusiness) => Number(!!b.isOwn);
    const trust = (b: DirectoryBusiness) => (b.gst ? 5 : 0) + (b.verified ? 3 : 0);
    const time = (b: DirectoryBusiness) => (b.updatedAt ? new Date(b.updatedAt).getTime() : 0);
    arr.sort((a, b) => {
      if (own(a) !== own(b)) return own(b) - own(a);
      if (sort === "trusted") return trust(b) - trust(a);
      if (sort === "recent") return time(b) - time(a);
      if (sort === "nearest") return distanceOf(a) - distanceOf(b);
      return 0;
    });
    return arr;
  }, [filtered, sort, distanceOf]);

  /* ── Map view pins & filtering ── */
  const mapBusinesses = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((b) => {
      if (!hasCoords(b)) return false;
      if (category && !(b.category || "").toLowerCase().includes(category.toLowerCase())) {
        return false;
      }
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
  }, [rows, category, verifiedOnly, openNow, query]);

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
          color: kindTone(kind),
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

  const pinSig = useMemo(
    () =>
      pins.map((p) => `${p.id}:${p.open ? 1 : 0}:${p.logoUrl ? 1 : 0}`).join(",") +
      `|${meReal ? 1 : 0}|${me.lat.toFixed(3)},${me.lng.toFixed(3)}`,
    [pins, me, meReal],
  );

  const mapHtml = useMemo(() => {
    const center = pins.length === 1 ? { lat: pins[0].lat, lng: pins[0].lng } : me;
    return buildMapHtml(pins, center, meReal ? me : null, mapMode, selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinSig]);

  useEffect(() => {
    setMapReady(false);
  }, [mapHtml]);

  useEffect(() => {
    if (mapReady) {
      webRef.current?.injectJavaScript(`window.__setMode&&window.__setMode('${mapMode}');true;`);
    }
  }, [mapMode, mapReady]);

  useEffect(() => {
    if (mapReady && selectedId) {
      webRef.current?.injectJavaScript(`window.__select&&window.__select(${JSON.stringify(selectedId)});true;`);
    }
  }, [selectedId, mapReady]);

  const recenterMe = useCallback(() => {
    webRef.current?.injectJavaScript(
      `window.__recenter&&window.__recenter(${me.lat},${me.lng},${meReal ? 12 : 5});true;`,
    );
  }, [me, meReal]);

  function handleCategoryPress(cat: string | null) {
    const next = category === cat ? null : cat;
    setCategory(next);
    if (next) {
      const match = rows.filter(
        (b) => hasCoords(b) && (b.category || "").toLowerCase().includes(next.toLowerCase()),
      );
      if (match.length > 0) {
        webRef.current?.injectJavaScript(
          `window.__recenter&&window.__recenter(${match[0].lat},${match[0].lng},${match.length === 1 ? 12 : 7});true;`,
        );
      }
    }
  }

  return (
    <View style={s.page}>
      {view === "map" ? (
        /* ─────────────────────────── GOOGLE MAP VIEW ─────────────────────────── */
        <View style={s.mapWrap}>
          {/* Top Floating Google Maps Search & Category Bar */}
          <View style={{ paddingTop: H }}>
            <View style={s.mapSearchWrap}>
              <Search size={17} color={colors.muted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search businesses, category, city…"
                placeholderTextColor={colors.muted}
                keyboardAppearance={isDark ? "dark" : "light"}
                style={s.search}
              />
              {query ? (
                <Touchable onPress={() => setQuery("")} hitSlop={12} scaleTo={0.85} accessibilityLabel="Clear search">
                  <XCircle size={17} color={colors.muted} strokeWidth={2} />
                </Touchable>
              ) : null}
            </View>

            {/* Dynamic Category Chips Carousel */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.categoryRow}
            >
              <MapChip active={!category} onPress={() => handleCategoryPress(null)}>
                All ({rows.filter(hasCoords).length})
              </MapChip>
              {categoryCounts.slice(0, 12).map(([c, count]) => {
                const kind = kindOf(c);
                const color = kindTone(kind);
                return (
                  <MapChip
                    key={c}
                    active={category === c}
                    colorDot={color}
                    onPress={() => handleCategoryPress(c)}
                  >
                    {c} ({count})
                  </MapChip>
                );
              })}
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

              {/* Google Maps Floating Controls: Layers & Recenter */}
              <View style={s.mapControls}>
                <View style={s.modeToggle}>
                  {(["standard", "satellite", "dark"] as const).map((m) => (
                    <Touchable
                      key={m}
                      onPress={() => setMapMode(m)}
                      haptics={mapMode === m ? null : "selection"}
                      scaleTo={0.94}
                      selected={mapMode === m}
                      accessibilityLabel={`${m} map style`}
                      style={[s.modeBtn, mapMode === m && s.modeBtnOn]}
                    >
                      <Text style={[s.modeText, mapMode === m && s.modeTextOn]}>
                        {m === "standard" ? "Map" : m === "satellite" ? "Sat" : "Dark"}
                      </Text>
                    </Touchable>
                  ))}
                </View>

                <Touchable style={s.nearMeBtn} onPress={recenterMe} scaleTo={0.94} accessibilityLabel="Centre map on me">
                  <Navigation size={13} color={colors.blue} strokeWidth={2} />
                  <Text style={s.nearMeText}>Near me</Text>
                </Touchable>
              </View>

              <View style={s.pinCount}>
                <Text style={s.pinCountText}>
                  {pins.length} pin{pins.length === 1 ? "" : "s"} · Google Maps Live
                </Text>
              </View>

              {/* ── Place Preview Bottom Card ── */}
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
                              { backgroundColor: alpha(kindTone(selectedKind), 0.12) },
                            ]}
                          >
                            <Text style={[s.kindPillText, { color: kindTone(selectedKind) }]}>
                              {KIND_META[selectedKind].label}
                            </Text>
                          </View>
                        ) : null}
                        {selected.gst || selected.verified ? (
                          <CheckCircle2 size={15} color={colors.green} strokeWidth={2.2} />
                        ) : null}
                      </View>
                      <Text style={s.cardName} numberOfLines={1}>
                        {selected.name}
                      </Text>
                      <View style={s.selMetaRow}>
                        {selectedDist != null && selectedDist < 20000 ? (
                          <Text style={s.cardMeta}>
                            {selectedDist < 10 ? selectedDist.toFixed(1) : Math.round(selectedDist)} km away
                          </Text>
                        ) : null}
                        <Text
                          style={[
                            s.openText,
                            selectedOpen === true && { color: colors.green },
                            selectedOpen === false && { color: "#8A6A1F" },
                          ]}
                        >
                          {selectedOpen === true
                            ? " · Open now"
                            : selectedOpen === false
                              ? " · Closed"
                              : selected.city ? ` · ${selected.city}` : ""}
                        </Text>
                      </View>
                    </View>
                    <Touchable onPress={() => setSelectedId(null)} hitSlop={12} scaleTo={0.85} accessibilityLabel="Close">
                      <X size={18} color={colors.muted} strokeWidth={2.2} />
                    </Touchable>
                  </View>

                  {/* 1-Tap Google Maps Directions + Actions */}
                  <View style={s.selActions}>
                    <Touchable
                      scaleTo={0.94}
                      haptics="medium"
                      accessibilityLabel="Directions in Google Maps"
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`,
                        )
                      }
                      style={[s.selPrimary, { backgroundColor: colors.blue }]}
                    >
                      <Navigation size={14} color={onColor(colors.blue)} strokeWidth={2} />
                      <Text style={s.selPrimaryText}>Directions</Text>
                    </Touchable>
                    {selected.phone ? (
                      <Touchable
                        onPress={() => void Linking.openURL(`tel:${selected.phone!.replace(/\s/g, "")}`)}
                        scaleTo={0.94}
                        accessibilityLabel="Call business"
                        style={s.selCallBtn}
                      >
                        <Phone size={14} color={colors.blue} strokeWidth={2} />
                        <Text style={s.selCallText}>Call</Text>
                      </Touchable>
                    ) : null}
                    <Touchable
                      onPress={() => router.push(`/business/${businessPathSlug(selected)}` as never)}
                      scaleTo={0.94}
                      accessibilityLabel="View business"
                      style={s.selGhost}
                    >
                      <Text style={s.selGhostText}>View</Text>
                      <ArrowRight size={13} color={colors.text} strokeWidth={2.2} />
                    </Touchable>
                  </View>
                </View>
              ) : (
                /* Horizontal Nearby Places Strip */
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={s.nearStrip}
                  contentContainerStyle={{ gap: 10, paddingHorizontal: 12 }}
                >
                  {nearby.slice(0, 16).map(({ p, d }) => (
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
                          <Text style={s.nearInitial}>{(p.name || "B").charAt(0).toUpperCase()}</Text>
                        )}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={s.nameLine}>
                          <Text style={[s.nearName, s.nameShrink]} numberOfLines={1}>
                            {p.name}
                          </Text>
                          {p.verified ? <VerifiedBadge size={13} /> : null}
                        </View>
                        <Text style={s.nearMeta} numberOfLines={1}>
                          {KIND_META[p.kind]?.label || "Business"} · {meReal ? `${d < 10 ? d.toFixed(1) : Math.round(d)} km` : ""}
                        </Text>
                      </View>
                    </Touchable>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </View>
      ) : (
        /* ─────────────────────────── DIRECTORY LIST VIEW ─────────────────────────── */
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
              colors={[colors.blue]}
              progressBackgroundColor={colors.surface}
              progressViewOffset={H}
            />
          }
        >
          {/* Search Input */}
          <View style={s.searchWrap}>
            <Search size={18} color={colors.muted} strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search by business, category or city…"
              placeholderTextColor={colors.muted}
              style={s.search}
            />
            {query ? (
              <Touchable onPress={() => setQuery("")} hitSlop={12} scaleTo={0.85} accessibilityLabel="Clear search">
                <XCircle size={18} color={colors.muted} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>

          {/* Dynamic Category Chips Carousel */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.categoryListRow}
          >
            <Touchable
              onPress={() => setCategory(null)}
              scaleTo={0.94}
              style={[s.catChip, !category && s.catChipOn]}
            >
              <Text style={[s.catChipText, !category && s.catChipTextOn]}>
                All Categories ({rows.length})
              </Text>
            </Touchable>
            {categoryCounts.map(([cat, count]) => {
              const active = category === cat;
              const kind = kindOf(cat);
              const color = kindTone(kind);
              return (
                <Touchable
                  key={cat}
                  onPress={() => setCategory(active ? null : cat)}
                  scaleTo={0.94}
                  style={[s.catChip, active && s.catChipOn]}
                >
                  <View style={[s.catDot, { backgroundColor: color }]} />
                  <Text style={[s.catChipText, active && s.catChipTextOn]}>
                    {cat} ({count})
                  </Text>
                </Touchable>
              );
            })}
          </ScrollView>

          {/* Quick Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filters}
          >
            {FILTERS.map((f) => {
              const on = filter === f;
              return (
                <Touchable
                  key={f}
                  onPress={() => setFilter(f)}
                  haptics={on ? null : "selection"}
                  scaleTo={0.94}
                  dimTo={on ? 1 : 0.65}
                  selected={on}
                  accessibilityLabel={f}
                  style={[s.chip, on && s.chipOn]}
                >
                  <Text style={[s.chipText, on && s.chipTextOn]}>{f}</Text>
                </Touchable>
              );
            })}
          </ScrollView>

          {/* Sort Row */}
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
                  <AppIcon name={so.icon} size={13} color={on ? colors.blue : colors.muted} strokeWidth={2} />
                  <Text style={[s.sortText, on && { color: colors.blue }]}>{so.label}</Text>
                </Touchable>
              );
            })}
          </View>

          {/* Results Summary Count */}
          <View style={s.countRow}>
            <Text style={s.count}>
              {shown.length} business{shown.length === 1 ? "" : "es"}
              {category ? ` in ${category}` : ""}
              {rows.some((b) => b.isOwn) ? " · pinned first" : ""}
            </Text>
            <Touchable
              onPress={() => setView("map")}
              scaleTo={0.94}
              style={s.mapSwitchLink}
            >
              <MapPin size={12} color={colors.blue} strokeWidth={2} />
              <Text style={s.mapSwitchText}>View on Google Map</Text>
            </Touchable>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
          ) : shown.length === 0 ? (
            <Empty
              title="No businesses found"
              copy="No matches for this category or search. Clear filters to see all listings."
              actionLabel="Clear filters"
              onAction={() => {
                setCategory(null);
                setQuery("");
                setFilter("All");
              }}
            />
          ) : (
            <View style={s.list}>
              {shown.map((b) => (
                <BusinessCard
                  key={b.id}
                  business={b}
                  me={me}
                  onPress={() => router.push(`/business/${businessPathSlug(b)}` as never)}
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

      {/* GlassHeader: Clean 2-Way Tab Switch */}
      <GlassHeader
        title="Business Directory"
        scrollY={scrollY}
        tabs={VIEW_TABS}
        activeTab={view}
        onTabChange={(id) => {
          scrollY.value = 0;
          setView(id as ViewMode);
        }}
      />
    </View>
  );
}

/* ─────────────────────────── sub-components ─────────────────────────── */

function MapChip({
  active,
  colorDot,
  onPress,
  children,
}: {
  active: boolean;
  colorDot?: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const s = useStyles();
  return (
    <Touchable
      onPress={onPress}
      haptics={active ? null : "selection"}
      scaleTo={0.94}
      selected={active}
      style={[s.mapChip, active && s.mapChipOn]}
    >
      {colorDot && <View style={[s.catDot, { backgroundColor: colorDot }]} />}
      <Text style={[s.mapChipText, active && s.mapChipTextOn]} numberOfLines={1}>
        {children}
      </Text>
    </Touchable>
  );
}

function BusinessCard({
  business: b,
  me,
  onPress,
  onCall,
}: {
  business: DirectoryBusiness;
  me: { lat: number; lng: number };
  onPress: () => void;
  onCall?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const dist = hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : null;
  const open = isOpenNow(b.hours);

  return (
    <Touchable onPress={onPress} scaleTo={0.97} accessibilityLabel={b.name} style={[s.card, b.isOwn && s.cardOwn]}>
      {b.isOwn ? (
        <View style={s.ownBadge}>
          <FilledStar size={10} color="#fff" />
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
              {dist != null && dist < 500 ? (
                <Text style={s.cardMeta}>{dist < 10 ? dist.toFixed(1) : Math.round(dist)} km away</Text>
              ) : (
                <Text style={s.cardMeta}>MSME Verified</Text>
              )}
              {open != null ? (
                <Text style={[s.cardMeta, { color: open ? colors.green : "#8A6A1F", fontWeight: "800" }]}>
                  {" · "}{open ? "Open now" : "Closed"}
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
          {hasCoords(b) ? (
            <Touchable
              onPress={() =>
                void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`)
              }
              scaleTo={0.94}
              accessibilityLabel="Directions in Google Maps"
              style={s.actOutline}
            >
              <Navigation size={13} color={colors.blue} strokeWidth={2} />
              <Text style={[s.actOutlineText, { color: colors.blue }]}>Directions</Text>
            </Touchable>
          ) : (
            <Touchable onPress={onPress} scaleTo={0.94} accessibilityLabel="View business" style={s.actOutline}>
              <Text style={s.actOutlineText}>View</Text>
            </Touchable>
          )}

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
              onPress={onPress}
              scaleTo={0.94}
              haptics="medium"
              accessibilityLabel="Open business"
              style={[s.actPrimary, { backgroundColor: colors.blue }]}
            >
              <Text style={s.actPrimaryText}>Open</Text>
            </Touchable>
          )}
          {!b.isOwn && onCall ? (
            <Touchable onPress={onCall} scaleTo={0.9} haptics="medium" accessibilityLabel="Call business" style={s.actIcon}>
              <Phone size={16} color={colors.blue} strokeWidth={2} />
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
  return (
    <ScreenEmpty title={title} body={copy} cta={actionLabel} onCta={onAction} />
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
  categoryListRow: { paddingHorizontal: 14, gap: 8, paddingTop: 10, paddingBottom: 4 },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipOn: { backgroundColor: colors.text, borderColor: colors.text },
  catChipText: { fontSize: 12, fontWeight: "700", color: colors.text },
  catChipTextOn: { color: colors.bg },
  catDot: { width: 7, height: 7, borderRadius: 999 },

  filters: { paddingHorizontal: 14, gap: 8, paddingVertical: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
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

  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  count: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  mapSwitchLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  mapSwitchText: {
    color: colors.blue,
    fontSize: 11.5,
    fontWeight: "800",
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
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  actOutline: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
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
  actPrimaryText: { fontSize: 13, fontWeight: "800", color: onColor(colors.blue) },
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
  updated: { color: colors.blue, fontSize: 11, fontWeight: "700", marginTop: 3 },
  blurb: { color: colors.muted, fontSize: 13, lineHeight: 17 },
  badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  miniBadge: {
    backgroundColor: colors.softMint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  miniBadgeText: { color: colors.green, fontSize: 11, fontWeight: "800" },

  /* ── Google Map View ── */
  mapWrap: { flex: 1 },
  map: { flex: 1, backgroundColor: colors.card2 },
  mapSearchWrap: {
    marginHorizontal: 14,
    marginTop: 8,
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
  categoryRow: { paddingHorizontal: 14, gap: 7, paddingVertical: 8 },
  mapChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 210,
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
  modeBtn: { paddingHorizontal: 11, paddingVertical: 7 },
  modeBtnOn: { backgroundColor: colors.text },
  modeText: { fontSize: 11.5, fontWeight: "800", color: colors.muted, textTransform: "capitalize" },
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
    backgroundColor: "rgba(15,23,42,0.65)",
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
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
    boxShadow: shadow(0, 6, 18, "#000", 0.2),
  },
  selTop: { flexDirection: "row", gap: 12, alignItems: "center" },
  selPills: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  kindPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  kindPillText: { fontSize: 11, fontWeight: "800" },
  selMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3, flexWrap: "wrap" },
  openText: { fontSize: 12, fontWeight: "700", color: colors.muted },
  selActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  selPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  selPrimaryText: { fontSize: 13, fontWeight: "800", color: onColor(colors.blue) },
  selCallBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  selCallText: { fontSize: 13, fontWeight: "800", color: colors.blue },
  selGhost: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  selGhostText: { fontSize: 13, fontWeight: "800", color: colors.text },

  nearStrip: { position: "absolute", left: 0, right: 0, bottom: 14, maxHeight: 66 },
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
    width: 195,
    boxShadow: shadow(0, 3, 10, "#000", 0.12),
  },
  nearDot: {
    width: 32,
    height: 32,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  nearLogo: { width: "100%", height: "100%" },
  nearInitial: { color: "#fff", fontSize: 13, fontWeight: "900" },
  nearName: { color: colors.text, fontWeight: "800", fontSize: 12 },
  nearMeta: { color: colors.muted, fontSize: 11, marginTop: 1, fontWeight: "600" },
}));
