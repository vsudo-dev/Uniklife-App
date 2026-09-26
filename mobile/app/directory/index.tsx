import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { key as qkey } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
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
  Phone,
  Sparkles,
  Building2,
  ChevronRight,
} from "@/components/ui/app-icon";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { useSession } from "@/providers/session-provider";
import { PromoBanner } from "@/components/promo-banner";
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
  type DirectoryBusiness,
  type MapPinLite,
  type PinKind,
} from "@/lib/businesses";
import { bucketOf, categoryByKey, BUSINESS_CATEGORIES, OTHER_CATEGORY } from "@/lib/business-categories";
import { ScreenEmpty } from "@/components/ui/layout";
import { alpha, onColor, readableOn } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";
import {
  DISTRICT_ICON_RADIUS,
  DISTRICT_ICON_SIZE,
  districtIconFor,
  fetchDistrictIcons,
} from "@/lib/district-icons";

const FILTERS = ["All", "Verified", "Near Me", "Exporters", "Open Now"] as const;
type FilterKey = (typeof FILTERS)[number];
type ViewMode = "list" | "map";

type SortKey = "relevance" | "trusted" | "nearest" | "recent";
const SORTS: { id: SortKey; label: string; icon: string }[] = [
  { id: "relevance", label: "Recommended", icon: "sparkles" },
  { id: "trusted", label: "Top Rated", icon: "shield-checkmark" },
  { id: "nearest", label: "Closest", icon: "navigation" },
  { id: "recent", label: "Newest", icon: "time" },
];

const VIEW_TABS: readonly { id: ViewMode; label: string }[] = [
  { id: "list", label: "Directory" },
  { id: "map", label: "Map View" },
];

const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };

/* The explicit "every district" choice. A sentinel rather than null, because
   null means "has not chosen yet" and still shows the district step. */
const ALL_DISTRICTS = "__all__";

/**
 * Where a business sits, for browsing: its district, or its city when it has
 * no district yet.
 *
 * The fallback is not a convenience. `businesses.district` is filled by the
 * bulk importer and the settings form, so a listing created any other way has
 * a city and nothing else — and district-only browsing would have made those
 * listings unreachable the moment the first business DID get a district,
 * because they would belong to no tile at all. Mirrors the web.
 */
function placeOf(b: { district?: string; city?: string }): string {
  return (b.district || b.city || "").trim();
}

export default function DirectoryScreen({ inTab = false }: { inTab?: boolean } = {}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const kindTone = (kind?: PinKind | null) =>
    readableOn((kind && KIND_META[kind]?.color) || colors.blue, colors.bg);

  const insets = useSafeAreaInsets();
  /* The cache key must carry the viewer. fetchDirectoryBusinesses resolves
     currentUserId() and uses it for BOTH the isOwn badge and
     isVisibleInDirectory() — so it decides which rows exist at all, not just
     how they are decorated. Cached globally AND with persist: true, one
     account's filtered directory was being written to disk under a key any
     other account on the device would read. The invalidate() on sign-out is
     what has been covering this; a crash mid-sign-out would not. */
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const [view, setView] = useState<ViewMode>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("All");
  const [category, setCategory] = useState<string | null>(null);
  /* First step of the drill-down: district, then trade. Members look for
     suppliers near them, and the platform is already organised by district. */
  const [district, setDistrict] = useState<string | null>(null);
  /* Custom tile icons set in admin (0253); kept on disk so tiles never flash the pin. */
  const { data: districtIcons } = useCached("directory-district-icons", fetchDistrictIcons, {
    ttl: 10 * 60_000,
    persist: true,
  });

  const {
    data: rows = [],
    loading,
    refresh: load,
  } = useCached(myId ? qkey("directory", myId) : null, fetchDirectoryBusinesses, {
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
  const [mapReady, setMapReady] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  /* The map overlays are absolutely positioned, and this screen is the
     Directory TAB — so `bottom: 16` put the selected-business card, and its
     whole Directions / Call / View Profile row, underneath the floating tab
     bar. The list branch already cleared the bar; the map branch never did.
     glassTabBarHeight() already includes the safe-area inset, so it must not
     be added again on top. */
  const overlayBottom = (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 12;

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // GPS fix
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

  // Fallback to own business location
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

  /* Districts that actually have a listing, biggest first.

     Derived from the businesses themselves rather than from the 58-district
     catalog the communities use, so a tile can never promise rows that tapping
     it will not show. Empty means no business carries a district yet — the
     state today — and the browse step then skips this level entirely rather
     than showing 58 empty tiles. Mirrors the web. */
  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of rows) {
      const name = placeOf(b);
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [rows]);

  /* Within the chosen district, so the category counts match what tapping one
     actually shows. */
  const inDistrict = useMemo(
    () =>
      !district || district === ALL_DISTRICTS
        ? rows
        : rows.filter((b) => placeOf(b) === district),
    [rows, district],
  );

  /* Every business bucketed into one of the 13 industry categories (see
     business-categories.ts) — this drives both the browsing tile grid and
     the category filter, so a tile's count and what tapping it shows are
     always the same set of rows. Empty buckets don't get a tile. */
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of inDistrict) {
      const k = bucketOf(b.category).key;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return [...BUSINESS_CATEGORIES, OTHER_CATEGORY]
      .map((cat) => ({ cat, count: counts.get(cat.key) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [inDistrict]);

  const selectedCategory = categoryByKey(category);

  /* ── Distance computation ── */
  const distanceOf = useCallback(
    (b: DirectoryBusiness) =>
      hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : Number.POSITIVE_INFINITY,
    [me],
  );

  /* ── Filtered listings ── */
  const filtered = useMemo(() => {
    let list = rows;

    // Search query
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          (b.category || "").toLowerCase().includes(q) ||
          (b.city || "").toLowerCase().includes(q) ||
          (b.blurb || "").toLowerCase().includes(q),
      );
    }

    // Category filter — by bucket, so "Technology & IT" catches "software",
    // "IT services", "digital agency" etc., not just literal text matches.
    if (category) {
      list = list.filter((b) => bucketOf(b.category).key === category);
    }

    // Search cuts across the district on purpose: somebody typing a business
    // name wants that business, not "nothing in Guntur".
    if (district && district !== ALL_DISTRICTS && !query.trim()) {
      list = list.filter((b) => placeOf(b) === district);
    }

    // Secondary filters
    if (filter === "Verified") {
      list = list.filter((b) => b.gst || b.verified);
    } else if (filter === "Near Me") {
      list = list.filter((b) => hasCoords(b) && distanceOf(b) < 100);
    } else if (filter === "Exporters") {
      list = list.filter((b) => b.exporter);
    } else if (filter === "Open Now") {
      list = list.filter((b) => isOpenNow(b.hours) === true);
    }

    return list;
  }, [rows, query, category, filter, distanceOf]);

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
      if (category && bucketOf(b.category).key !== category) {
        return false;
      }
      if (filter === "Verified" && !(b.gst || b.verified)) return false;
      if (filter === "Open Now" && isOpenNow(b.hours) === false) return false;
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
  }, [rows, category, filter, query]);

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

  const selected = selectedId ? rows.find((b) => b.id === selectedId) ?? null : null;
  const selectedKind = selected ? kindOf(selected.category) : null;
  const selectedOpen = selected ? isOpenNow(selected.hours) : null;
  const selectedDist =
    selected && hasCoords(selected)
      ? distanceKm(me, { lat: selected.lat, lng: selected.lng })
      : null;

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
      webRef.current?.injectJavaScript(
        `window.__select&&window.__select(${JSON.stringify(selectedId)});true;`,
      );
    }
  }, [selectedId, mapReady]);

  const recenterMe = useCallback(() => {
    haptic("light");
    webRef.current?.injectJavaScript(
      `window.__recenter&&window.__recenter(${me.lat},${me.lng},${meReal ? 12 : 5});true;`,
    );
  }, [me, meReal]);

  function handleCategorySelect(cat: string | null) {
    haptic("selection");
    const next = category === cat ? null : cat;
    setCategory(next);
  }

  return (
    <View style={s.page}>
      {view === "map" ? (
        /* ─────────────────────────── GOOGLE MAP VIEW ─────────────────────────── */
        <View style={s.mapWrap}>
          {/* Top Floating Controls */}
          <View style={{ paddingTop: H }}>
            <View style={s.searchBar}>
              <Search size={16} color={colors.muted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search businesses or city on map…"
                placeholderTextColor={colors.muted}
                keyboardAppearance={isDark ? "dark" : "light"}
                style={s.searchInput}
              />
              {query ? (
                <Touchable
                  onPress={() => setQuery("")}
                  hitSlop={10}
                  scaleTo={0.9}
                  accessibilityLabel="Clear search"
                >
                  <XCircle size={16} color={colors.muted} strokeWidth={2} />
                </Touchable>
              ) : null}
            </View>

            {/* Category Chips Bar */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.categoryRail}
            >
              <Touchable
                onPress={() => handleCategorySelect(null)}
                style={[s.catChip, !category && s.catChipActive]}
              >
                <Text style={[s.catChipText, !category && s.catChipTextActive]}>
                  All ({rows.filter(hasCoords).length})
                </Text>
              </Touchable>
              {categoryCounts.map(({ cat, count }) => {
                const active = category === cat.key;
                return (
                  <Touchable
                    key={cat.key}
                    onPress={() => handleCategorySelect(cat.key)}
                    style={[s.catChip, active && { backgroundColor: cat.color }]}
                  >
                    <AppIcon name={cat.icon} size={13} color={active ? "#fff" : cat.color} strokeWidth={2.2} />
                    <Text style={[s.catChipText, active && s.catChipTextActive]}>
                      {cat.label} ({count})
                    </Text>
                  </Touchable>
                );
              })}
            </ScrollView>
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 60 }} />
          ) : pins.length === 0 ? (
            <ScreenEmpty
              title="No mapped businesses"
              body="No listings match these map filters. Clear them or pin your location from Profile."
              cta="Clear filter"
              onCta={() => {
                setCategory(null);
                setQuery("");
                setFilter("All");
              }}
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

              {/* Floating Controls: Layers & Recenter */}
              <View style={[s.mapControls, { bottom: overlayBottom + 74 }]}>
                <View style={s.modeToggle}>
                  {(["standard", "satellite", "dark"] as const).map((m) => (
                    <Touchable
                      key={m}
                      onPress={() => {
                        haptic("selection");
                        setMapMode(m);
                      }}
                      scaleTo={0.94}
                      style={[s.modeBtn, mapMode === m && s.modeBtnOn]}
                    >
                      <Text style={[s.modeText, mapMode === m && s.modeTextOn]}>
                        {m === "standard" ? "Map" : m === "satellite" ? "Sat" : "Dark"}
                      </Text>
                    </Touchable>
                  ))}
                </View>

                <Touchable
                  style={s.nearMeBtn}
                  onPress={recenterMe}
                  scaleTo={0.94}
                  accessibilityLabel="Centre map on me"
                >
                  <Navigation size={13} color={colors.blue} strokeWidth={2} />
                  <Text style={s.nearMeText}>Near me</Text>
                </Touchable>
              </View>

              {/* Place Preview Bottom Card */}
              {selected ? (
                <View style={[s.selCard, { bottom: overlayBottom }]}>
                  <View style={s.selTop}>
                    <Avatar name={selected.name} uri={selected.logoUrl} size={44} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.nameLine}>
                        <Text style={s.cardName} numberOfLines={1}>
                          {selected.name}
                        </Text>
                        {selected.gst || selected.verified ? <VerifiedBadge size={13} /> : null}
                      </View>
                      <Text style={s.cardMeta} numberOfLines={1}>
                        {selected.category} · {selected.city}
                      </Text>
                      {selectedDist != null ? (
                        <Text style={s.cardDist}>
                          {selectedDist < 10 ? selectedDist.toFixed(1) : Math.round(selectedDist)} km away
                        </Text>
                      ) : null}
                    </View>
                    <Touchable
                      onPress={() => setSelectedId(null)}
                      hitSlop={12}
                      scaleTo={0.9}
                      accessibilityLabel="Close"
                    >
                      <X size={18} color={colors.muted} strokeWidth={2} />
                    </Touchable>
                  </View>

                  <View style={s.selActions}>
                    <Touchable
                      scaleTo={0.96}
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`,
                        )
                      }
                      style={[s.actPrimary, { backgroundColor: colors.blue }]}
                    >
                      <Navigation size={13} color="#fff" strokeWidth={2} />
                      <Text style={s.actPrimaryText}>Directions</Text>
                    </Touchable>
                    {selected.phone ? (
                      <Touchable
                        onPress={() =>
                          void Linking.openURL(`tel:${selected.phone!.replace(/\s/g, "")}`)
                        }
                        scaleTo={0.96}
                        style={s.actIconBtn}
                      >
                        <Phone size={15} color={colors.blue} strokeWidth={2} />
                      </Touchable>
                    ) : null}
                    <Touchable
                      onPress={() =>
                        router.push(`/business/${businessPathSlug(selected)}` as never)
                      }
                      scaleTo={0.96}
                      style={s.actOutline}
                    >
                      <Text style={s.actOutlineText}>View Profile</Text>
                      <ChevronRight size={14} color={colors.text} strokeWidth={2} />
                    </Touchable>
                  </View>
                </View>
              ) : null}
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
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 16,
          }}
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
          {/* Promo Banner Strip (Filtered by user journey & mobile app) */}
          <PromoBanner placement="directory" inset={14} />

          {/* Sleek Floating Search Bar */}
          <View style={s.searchBar}>
            <Search size={16} color={colors.muted} strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search enterprises, products, cities..."
              placeholderTextColor={colors.muted}
              keyboardAppearance={isDark ? "dark" : "light"}
              style={s.searchInput}
            />
            {query ? (
              <Touchable
                onPress={() => setQuery("")}
                hitSlop={10}
                scaleTo={0.9}
                accessibilityLabel="Clear search"
              >
                <XCircle size={16} color={colors.muted} strokeWidth={2} />
              </Touchable>
            ) : null}
          </View>

          {/* ── Where you are in the drill-down, and the way back up one
              level rather than clearing everything. ───────────────────── */}
          {(district || category) && !query.trim() ? (
            <View style={s.crumbRow}>
              <Touchable
                onPress={() => {
                  setDistrict(null);
                  setCategory(null);
                }}
              >
                <Text style={[s.crumbLink, { color: colors.blue }]}>All districts</Text>
              </Touchable>
              {district ? (
                <>
                  <ChevronRight size={12} color={colors.muted} strokeWidth={2} />
                  <Touchable onPress={() => setCategory(null)}>
                    <Text style={[s.crumbLink, { color: category ? colors.blue : colors.text }]}>
                      {district === ALL_DISTRICTS ? "Every district" : district}
                    </Text>
                  </Touchable>
                </>
              ) : null}
              {category ? (
                <>
                  <ChevronRight size={12} color={colors.muted} strokeWidth={2} />
                  <Text style={[s.crumbLink, { color: colors.text }]}>
                    {selectedCategory?.label ?? category}
                  </Text>
                </>
              ) : null}
            </View>
          ) : null}

          {/* ── District browsing — the first step.

              Members look for suppliers near them, and this platform is
              already organised by district: every member is auto-joined to
              their district community. Location before trade is also what the
              local directories people here already use do.

              Shown only when there is something to browse. Districts arrive
              with the bulk import; until then every business has a city and no
              district, and a grid of empty tiles would read as a broken
              directory rather than an empty one. ─────────────────────── */}
          {districtCounts.length > 0 && !district && !category && !query.trim() ? (
            <View style={s.categorySection}>
              <View style={s.categoryHeader}>
                <Text style={s.categoryHeaderTitle}>Browse by district</Text>
                <Text style={s.categoryHeaderCount}>{districtCounts.length}</Text>
              </View>
              <View style={s.categoryGrid}>
                {districtCounts.map(({ name, count }, i) => (
                  <Animated.View
                    key={name}
                    entering={FadeInDown.delay(Math.min(i, 8) * 28).duration(220)}
                    style={s.categoryTileWrap}
                  >
                    <Touchable
                      onPress={() => {
                        haptic("selection");
                        setDistrict(name);
                        setCategory(null);
                      }}
                      style={s.districtTile}
                      accessibilityLabel={`Open ${name}, ${count} business${count === 1 ? "" : "es"}`}
                    >
                      <View style={[s.districtPin, { backgroundColor: alpha(colors.blue, 0.12) }]}>
                        {districtIconFor(districtIcons, name) ? (
                          <Image
                            source={{ uri: districtIconFor(districtIcons, name) as string }}
                            style={{ width: "100%", height: "100%" }}
                            contentFit="cover"
                            cachePolicy="memory-disk"
                            transition={120}
                          />
                        ) : (
                          <MapPin size={15} color={colors.blue} strokeWidth={2.2} />
                        )}
                      </View>
                      <Text style={s.districtName} numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={s.districtCount}>
                        {count} business{count === 1 ? "" : "es"}
                      </Text>
                    </Touchable>
                  </Animated.View>
                ))}
              </View>
              <Touchable
                onPress={() => {
                  haptic("selection");
                  setDistrict(ALL_DISTRICTS);
                }}
              >
                <Text style={[s.crumbLink, { color: colors.blue, paddingHorizontal: 4 }]}>
                  Or browse every district by category →
                </Text>
              </Touchable>
            </View>
          ) : null}

          {/* ── Category browsing — the Communities hub's own pattern: a tile
              grid to browse, and "opening" one is just filtering the same
              screen to that category, the way opening a district filters
              Communities to it rather than navigating away.

              Second step now: the counts are for the chosen district, so a
              tile never promises rows that tapping it will not show. ──── */}
          {!category && !query.trim() && (district || districtCounts.length === 0) ? (
            <View style={s.categorySection}>
              <View style={s.categoryHeader}>
                <Text style={s.categoryHeaderTitle}>Categories</Text>
                <Text style={s.categoryHeaderCount}>{categoryCounts.length}</Text>
              </View>
              <View style={s.categoryGrid}>
                {categoryCounts.map(({ cat, count }, i) => (
                  <Animated.View
                    key={cat.key}
                    entering={FadeInDown.delay(Math.min(i, 8) * 28).duration(220)}
                    style={s.categoryTileWrap}
                  >
                    <Touchable
                      onPress={() => handleCategorySelect(cat.key)}
                      scaleTo={0.96}
                      style={s.categoryTile}
                      accessibilityLabel={`Open ${cat.label}, ${count} business${count === 1 ? "" : "es"}`}
                    >
                      <View style={[s.categoryTileIcon, { backgroundColor: cat.color }]}>
                        <AppIcon name={cat.icon} size={20} color="#fff" strokeWidth={2.1} />
                      </View>
                      <Text style={s.categoryTileLabel} numberOfLines={2}>
                        {cat.label}
                      </Text>
                      <Text style={s.categoryTileCount}>
                        {count} business{count === 1 ? "" : "es"}
                      </Text>
                    </Touchable>
                  </Animated.View>
                ))}
              </View>
            </View>
          ) : category ? (
            <View style={s.openedCategoryBar}>
              <View style={[s.openedCategoryIcon, { backgroundColor: selectedCategory?.color ?? colors.blue }]}>
                {selectedCategory ? (
                  <AppIcon name={selectedCategory.icon} size={15} color="#fff" strokeWidth={2.1} />
                ) : null}
              </View>
              <Text style={s.openedCategoryLabel} numberOfLines={1}>
                {selectedCategory?.label ?? "Category"}
              </Text>
              <Touchable onPress={() => handleCategorySelect(null)} scaleTo={0.92} hitSlop={8}>
                <Text style={s.clearCategoryText}>All categories</Text>
              </Touchable>
            </View>
          ) : null}

          {/* ── Streamlined Filter & Sort Pills ───────────────────────────── */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.filterRail}
          >
            {FILTERS.map((f) => {
              const active = filter === f;
              return (
                <Touchable
                  key={f}
                  onPress={() => {
                    haptic("selection");
                    setFilter(f);
                  }}
                  scaleTo={0.94}
                  style={[s.filterPill, active && s.filterPillActive]}
                >
                  <Text style={[s.filterPillText, active && s.filterPillTextActive]}>{f}</Text>
                </Touchable>
              );
            })}

            {/* Quick Sort Switcher */}
            <View style={s.sortDivider} />
            {SORTS.map((so) => {
              const active = sort === so.id;
              return (
                <Touchable
                  key={so.id}
                  onPress={() => {
                    haptic("selection");
                    setSort(so.id);
                  }}
                  scaleTo={0.94}
                  style={[s.sortPill, active && s.sortPillActive]}
                >
                  <AppIcon
                    name={so.icon}
                    size={12}
                    color={active ? colors.blue : colors.muted}
                    strokeWidth={2}
                  />
                  <Text style={[s.sortPillText, active && s.sortPillTextActive]}>
                    {so.label}
                  </Text>
                </Touchable>
              );
            })}
          </ScrollView>

          {/* Results Counter / Active Filter Bar */}
          <View style={s.statusLine}>
            <Text style={s.statusText}>
              {shown.length} business{shown.length === 1 ? "" : "es"}
              {selectedCategory ? ` in ${selectedCategory.label}` : ""}
              {filter !== "All" ? ` · ${filter}` : ""}
            </Text>

            <Touchable
              onPress={() => {
                haptic("light");
                setView("map");
              }}
              scaleTo={0.94}
              style={s.mapLink}
            >
              <MapPin size={12} color={colors.blue} strokeWidth={2} />
              <Text style={s.mapLinkText}>Map</Text>
            </Touchable>
          </View>

          {/* Listings List */}
          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
          ) : shown.length === 0 ? (
            <ScreenEmpty
              title="No businesses found"
              body="No enterprises match this category and filter. Clear filters to see all listings."
              cta="Clear Filters"
              onCta={() => {
                setCategory(null);
                setQuery("");
                setFilter("All");
              }}
            />
          ) : (
            <View style={s.businessList}>
              {shown.map((b) => (
                <BusinessCard
                  key={b.id}
                  business={b}
                  me={me}
                  onPress={() => router.push(`/business/${businessPathSlug(b)}` as never)}
                  onCall={
                    b.phone
                      ? () => {
                          haptic("light");
                          void Linking.openURL(`tel:${b.phone!.replace(/\s/g, "")}`);
                        }
                      : undefined
                  }
                />
              ))}
            </View>
          )}
        </Animated.ScrollView>
      )}

      {/* Glass Header */}
      <GlassHeader
        title="Business Directory"
        scrollY={scrollY}
        tabs={VIEW_TABS}
        activeTab={view}
        onTabChange={(id) => {
          haptic("selection");
          scrollY.value = 0;
          setView(id as ViewMode);
        }}
      />
    </View>
  );
}

/* ─────────────────────────── Business Card Component ─────────────────────────── */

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
    <Touchable
      onPress={onPress}
      scaleTo={0.98}
      accessibilityLabel={b.name}
      style={[s.card, b.isOwn && s.cardOwn]}
    >
      {/* Optional Slim Cover Banner (Only if real cover uploaded) */}
      {b.coverUrl ? (
        <Image source={{ uri: b.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : null}

      <View style={s.cardInner}>
        {/* Header: Logo, Name, Category, City */}
        <View style={s.cardHeader}>
          <Avatar name={b.name} uri={b.logoUrl} size={46} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={s.nameLine}>
              <Text style={s.cardName} numberOfLines={1}>
                {b.name}
              </Text>
              {b.gst || b.verified ? <VerifiedBadge size={13} /> : null}
              {b.isOwn ? (
                <View style={s.ownBadge}>
                  <Text style={s.ownBadgeText}>You</Text>
                </View>
              ) : null}
            </View>

            <Text style={s.cardMeta} numberOfLines={1}>
              {b.category} · {b.city}
            </Text>
          </View>
        </View>

        {/* Status / Trust Badges in Clean Compact Row */}
        <View style={s.badgeRow}>
          {open != null ? (
            <View
              style={[
                s.badge,
                { backgroundColor: open ? alpha(colors.green, 0.1) : alpha(colors.muted, 0.1) },
              ]}
            >
              <View
                style={[
                  s.dot,
                  { backgroundColor: open ? colors.green : colors.muted },
                ]}
              />
              <Text
                style={[
                  s.badgeText,
                  { color: open ? colors.green : colors.muted },
                ]}
              >
                {open ? "Open" : "Closed"}
              </Text>
            </View>
          ) : null}

          {b.gst ? (
            <View style={[s.badge, { backgroundColor: alpha(colors.green, 0.1) }]}>
              <Text style={[s.badgeText, { color: colors.green }]}>GST</Text>
            </View>
          ) : null}

          {b.exporter ? (
            <View style={[s.badge, { backgroundColor: alpha(colors.blue, 0.1) }]}>
              <Text style={[s.badgeText, { color: colors.blue }]}>Exporter</Text>
            </View>
          ) : null}

          {dist != null && dist < 1000 ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>
                {dist < 10 ? `${dist.toFixed(1)} km` : `${Math.round(dist)} km`}
              </Text>
            </View>
          ) : null}

          {b.years > 0 ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>{b.years}+ yrs</Text>
            </View>
          ) : null}
        </View>

        {/* Clean Blurb (1-2 lines max) */}
        {b.blurb ? (
          <Text style={s.blurb} numberOfLines={2}>
            {b.blurb}
          </Text>
        ) : null}

        {/* Action Toolbar */}
        <View style={s.cardFooter}>
          {hasCoords(b) ? (
            <Touchable
              onPress={() => {
                haptic("light");
                void Linking.openURL(
                  `https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`,
                );
              }}
              scaleTo={0.95}
              accessibilityLabel="Directions"
              style={s.btnSecondary}
            >
              <Navigation size={13} color={colors.blue} strokeWidth={2} />
              <Text style={s.btnSecondaryText}>Directions</Text>
            </Touchable>
          ) : null}

          {onCall ? (
            <Touchable
              onPress={onCall}
              scaleTo={0.95}
              accessibilityLabel="Call"
              style={s.btnIcon}
            >
              <Phone size={14} color={colors.blue} strokeWidth={2} />
            </Touchable>
          ) : null}

          <Touchable
            onPress={onPress}
            scaleTo={0.96}
            accessibilityLabel="View profile"
            style={[s.btnPrimary, { backgroundColor: colors.blue }]}
          >
            <Text style={s.btnPrimaryText}>{b.isOwn ? "Manage" : "View Profile"}</Text>
            <ArrowRight size={13} color="#fff" strokeWidth={2.2} />
          </Touchable>
        </View>
      </View>
    </Touchable>
  );
}

/* ─────────────────────────── Styles (Obsidian-OLED & Clean Light Theme) ─────────────────────────── */

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },

  /* Search Input */
  searchBar: {
    marginHorizontal: 14,
    marginTop: 10,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: "500",
  },

  /* Category Section */
  categorySection: {
    marginTop: 6,
    marginBottom: 4,
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  categoryHeaderTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  categoryHeaderCount: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted3,
  },
  clearCategoryText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.blue,
  },

  /* Category tile grid — the Communities hub's tile language, applied to
     industries instead of districts: a coloured icon badge stands in for
     the gradient+monogram since a category has no place-name to abbreviate. */
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 10,
    gap: 10,
  },
  categoryTileWrap: {
    width: "31%",
    minWidth: 100,
  },
  /* The district step. Same tile footprint as a category so the two levels of
     the drill-down feel like one grid moving, not two different screens. */
  districtTile: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 6,
  },
  districtPin: {
    // Same tile as the web (src/lib/district-icons.ts) so a custom icon is one size everywhere.
    width: DISTRICT_ICON_SIZE,
    height: DISTRICT_ICON_SIZE,
    borderRadius: DISTRICT_ICON_RADIUS,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  districtName: {
    fontSize: 12.5,
    fontWeight: "800",
    color: colors.text,
  },
  districtCount: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },
  crumbRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexWrap: "wrap",
  },
  crumbLink: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  categoryTile: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    gap: 8,
    minHeight: 108,
  },
  categoryTileIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryTileLabel: {
    fontSize: 12.5,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.1,
    lineHeight: 16,
  },
  categoryTileCount: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted3,
  },

  /* Compact bar shown once a category is "opened" — the reset affordance,
     mirroring the Communities hub's "Show all" once a state is expanded. */
  openedCategoryBar: {
    marginHorizontal: 14,
    marginTop: 6,
    marginBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  openedCategoryIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  openedCategoryLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "800",
    color: colors.text,
  },
  categoryRail: {
    paddingHorizontal: 14,
    gap: 8,
    paddingBottom: 4,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catChipActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  catEmoji: {
    fontSize: 13,
  },
  catChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  catChipTextActive: {
    color: "#fff",
    fontWeight: "700",
  },

  /* Filter & Sort Strip */
  filterRail: {
    paddingHorizontal: 14,
    gap: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.text,
    borderColor: colors.text,
  },
  filterPillText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: colors.muted,
  },
  filterPillTextActive: {
    color: colors.bg,
    fontWeight: "700",
  },
  sortDivider: {
    width: 1,
    height: 16,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  sortPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortPillActive: {
    backgroundColor: colors.surface,
    borderColor: colors.blue,
  },
  sortPillText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: colors.muted,
  },
  sortPillTextActive: {
    color: colors.blue,
    fontWeight: "700",
  },

  /* Status Line */
  statusLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginBottom: 4,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: colors.muted,
  },
  mapLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  mapLinkText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.blue,
  },

  /* Business Cards */
  businessList: {
    paddingHorizontal: 14,
    gap: 10,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardOwn: {
    borderColor: colors.blue + "50",
  },
  cardCover: {
    height: 64,
    width: "100%",
  },
  cardInner: {
    padding: 12,
    gap: 8,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  cardName: {
    fontSize: 14.5,
    fontWeight: "700",
    color: colors.text,
    flexShrink: 1,
  },
  ownBadge: {
    backgroundColor: colors.blue + "20",
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  ownBadgeText: {
    fontSize: 9.5,
    fontWeight: "800",
    color: colors.blue,
  },
  cardMeta: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.muted,
  },
  cardDist: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.blue,
    marginTop: 1,
  },

  /* Badges */
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.surface,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "600",
    color: colors.muted,
  },

  /* Blurb */
  blurb: {
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.muted,
  },

  /* Card Actions */
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingTop: 4,
  },
  btnPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
  },
  btnPrimaryText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#fff",
  },
  btnSecondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  btnSecondaryText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  btnIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },

  /* ── Google Map View ── */
  mapWrap: { flex: 1 },
  map: { flex: 1, backgroundColor: colors.card2 },
  mapControls: {
    position: "absolute",
    right: 12,
    bottom: 90,
    gap: 8,
    alignItems: "flex-end",
  },
  modeToggle: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 2,
  },
  modeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modeBtnOn: {
    backgroundColor: colors.card,
  },
  modeText: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
  },
  modeTextOn: {
    color: colors.text,
    fontWeight: "700",
  },
  nearMeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  nearMeText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: colors.blue,
  },

  /* Selected Place Card on Map */
  selCard: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 16,
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  selTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actPrimary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 10,
  },
  actPrimaryText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#fff",
  },
  actIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actOutline: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  actOutlineText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
}));
