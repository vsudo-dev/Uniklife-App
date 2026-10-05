import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gradientFor } from "@/lib/color";
import { key as qkey } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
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
  X,
  Navigation,
  Crosshair,
  ArrowRight,
  Phone,
  ChevronRight,
} from "@/components/ui/app-icon";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { BusinessAvatar, categoryLook } from "@/components/business/business-avatar";
import { LinearGradient } from "expo-linear-gradient";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import { useSession } from "@/providers/session-provider";
import { PromoBanner } from "@/components/promo-banner";
import {
  buildMapHtml,
  businessPathSlug,
  directionsUrl,
  distanceKm,
  distanceLabel,
  fetchBusinessesByIds,
  fetchDirectoryIndex,
  formatPhone,
  hasCoords,
  isOpenNow,
  kindOf,
  mapPinsScript,
  searchDirectory,
  fetchCategoryCounts,
  fetchDistrictCounts,
  fetchMyDistrict,
  type FacetCount,
  type DirectoryBusiness,
  type MapPinLite,
} from "@/lib/businesses";
import { bucketOf, categoryByKey, BUSINESS_CATEGORIES, OTHER_CATEGORY } from "@/lib/business-categories";
import { ScreenEmpty } from "@/components/ui/layout";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { haptic } from "@/lib/haptics";
import {
  DISTRICT_ICON_RADIUS,
  DISTRICT_ICON_SIZE,
  districtIconFor,
  fetchDistrictIcons,
} from "@/lib/district-icons";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

/* A render error on this screen (one malformed imported row) shows the error
   screen for this route instead of unwinding the whole app. */
export { ErrorBoundary } from "expo-router";

const FILTERS = ["All", "Verified", "Near Me", "Exporters", "Open Now"] as const;
type FilterKey = (typeof FILTERS)[number];
type ViewMode = "list" | "map";

type SortKey = "relevance" | "trusted" | "nearest" | "recent";
const SORTS: { id: SortKey; label: string; icon: string }[] = [
  { id: "relevance", label: "Recommended", icon: "sparkles" },
  { id: "trusted", label: "Top Rated", icon: "shield-checkmark" },
  { id: "nearest", label: "Closest", icon: "location-outline" },
  { id: "recent", label: "Newest", icon: "time" },
];

const VIEW_TABS: readonly { id: ViewMode; label: string }[] = [
  { id: "list", label: "Directory" },
  { id: "map", label: "Map View" },
];

type BrowseBy = "category" | "district";

type Tile = {
  kind: "district" | "category";
  key: string;
  /** Bucket key, for a category tile. */
  id?: string;
  label: string;
  count: number;
  icon?: string;
  color?: string;
  /** The viewer's own district — pinned first. */
  mine?: boolean;
};

type Row =
  | { kind: "tiles"; key: string; tiles: (Tile | null)[] }
  | { kind: "biz"; key: string; b: DirectoryBusiness };

const INDIA_CENTER = { lat: 20.5937, lng: 78.9629 };

/** Cards per page, list and search alike. */
const PAGE = 30;

/* The explicit "every district" choice. A sentinel rather than null, because
   null means "has not chosen yet" and still shows the district step. */
const ALL_DISTRICTS = "__all__";

/**
 * Full card rows already fetched this session, by id. Module-level so a
 * revisit paints instantly; in memory only — nothing of the directory is
 * written to disk any more (it was 200 full rows serialised on every refresh).
 */
const cardCache = new Map<string, DirectoryBusiness>();

function openUrl(url: string) {
  Linking.openURL(url).catch(() => {
    /* no handler (no maps / dialer app) — nothing useful to do */
  });
}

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
  const v = (b.district || (b.city && b.city !== "—" ? b.city : "") || "").trim();
  return v;
}

export default function DirectoryScreen({ inTab = false }: { inTab?: boolean } = {}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  /* The cache key must carry the viewer: fetchDirectoryIndex resolves
     currentUserId() for both the isOwn badge and isVisibleInDirectory(). */
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const [view, setView] = useState<ViewMode>("list");
  const [browseBy, setBrowseBy] = useState<BrowseBy>("district");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterKey>("All");
  /* Each browse mode keeps its OWN drill-down, so flipping between
     "By category" and "By district" (or out to the map and back) never
     throws away where the member was. Previously one shared category/district
     pair was reset on every switch, and a category picked inside a district
     leaked into the category mode. */
  const [catModeCategory, setCatModeCategory] = useState<string | null>(null);
  /* District mode: district first, then trade. Members look for suppliers
     near them, and the platform is already organised by district. */
  const [distModeDistrict, setDistrict] = useState<string | null>(null);
  const [distModeCategory, setDistModeCategory] = useState<string | null>(null);
  const district = browseBy === "district" ? distModeDistrict : null;
  const category = browseBy === "district" ? distModeCategory : catModeCategory;
  const setCategory = useCallback(
    (c: string | null) => (browseBy === "district" ? setDistModeCategory(c) : setCatModeCategory(c)),
    [browseBy],
  );
  /* Custom tile icons set in admin (0253); kept on disk so tiles never flash the pin. */
  const { data: districtIcons } = useCached("directory-district-icons", fetchDistrictIcons, {
    ttl: 10 * 60_000,
    persist: true,
  });

  /**
   * The lightweight index of every visible business (~5,000 since the import):
   * tile counts, map pins and list order all come from it. Memory only, never
   * persisted; the full card columns are fetched a page at a time below.
   */
  const {
    data: index = [],
    loading,
    error: indexError,
    refresh: load,
  } = useCached(myId ? qkey("directory-index", myId) : null, () => fetchDirectoryIndex(), {
    ttl: 5 * 60_000,
    revalidateOnFocus: true,
  });
  const indexById = useMemo(() => new Map(index.map((b) => [b.id, b])), [index]);

  const [refreshing, setRefreshing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [me, setMe] = useState(INDIA_CENTER);
  const [meReal, setMeReal] = useState(false);
  const [sort, setSort] = useState<SortKey>("relevance");

  // Map controls
  const webRef = useRef<WebView>(null);
  const [mapMode, setMapMode] = useState<"standard" | "dark">("standard");
  const [mapReady, setMapReady] = useState(false);
  /* Leaflet (unpkg) or the CARTO tiles failed to load — offer a retry. */
  const [mapLoadFailed, setMapLoadFailed] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top, { tabs: true });

  /* The map overlays are absolutely positioned, and this screen is the
     Directory TAB — so they must clear the floating tab bar.
     glassTabBarHeight() already includes the safe-area inset. */
  const overlayBottom = (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 12;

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

  // Fallback to own business location (only a real one — not a city centre).
  useEffect(() => {
    if (meReal) return;
    const own = index.find((b) => b.isOwn && hasCoords(b) && !b.approxLocation);
    if (own) {
      setMe({ lat: own.lat, lng: own.lng });
      setMeReal(true);
    }
  }, [index, meReal]);

  /* ── One universal search ──
     Debounced, server-side (search_directory RPC): business name, owner name,
     mobile number in any format, category, city, district. It is deliberately
     NOT scoped by the district or category chips — a typed query searches
     everything. */
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const h = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(h);
  }, [query]);
  const searching = debounced.length >= 2;
  const [hits, setHits] = useState<DirectoryBusiness[]>([]);
  const [hitsMore, setHitsMore] = useState(false);
  const [hitsLoading, setHitsLoading] = useState(false);
  const searchToken = useRef(0);

  useEffect(() => {
    const tok = ++searchToken.current;
    if (!searching) {
      setHits([]);
      setHitsMore(false);
      setHitsLoading(false);
      return;
    }
    setHitsLoading(true);
    void searchDirectory(debounced, PAGE, 0)
      .then((r) => {
        if (tok !== searchToken.current) return;
        setHits(r);
        setHitsMore(r.length >= PAGE);
      })
      .finally(() => {
        if (tok === searchToken.current) setHitsLoading(false);
      });
  }, [debounced, searching]);

  const loadMoreHits = useCallback(() => {
    if (!searching || !hitsMore || hitsLoading) return;
    const tok = searchToken.current;
    setHitsLoading(true);
    void searchDirectory(debounced, PAGE, hits.length)
      .then((r) => {
        if (tok !== searchToken.current) return;
        setHits((prev) => {
          const seen = new Set(prev.map((b) => b.id));
          return [...prev, ...r.filter((b) => !seen.has(b.id))];
        });
        setHitsMore(r.length >= PAGE);
      })
      .finally(() => {
        if (tok === searchToken.current) setHitsLoading(false);
      });
  }, [searching, hitsMore, hitsLoading, debounced, hits.length]);

  /* ── Browse facets ──
     Counts come from the server (0266: directory_district_counts /
     directory_category_counts) so a tile shows the real number however many
     rows exist; counting the loaded index is only the fallback. */
  const { data: districtRpc, loading: districtRpcLoading } = useCached(
    "directory-district-counts",
    fetchDistrictCounts,
    { ttl: 5 * 60_000, persist: true },
  );
  const districtKey = district && district !== ALL_DISTRICTS ? district : null;
  const { data: categoryRpc, loading: categoryRpcLoading } = useCached(
    qkey("directory-category-counts", districtKey ?? "all"),
    () => fetchCategoryCounts(districtKey),
    { ttl: 5 * 60_000, persist: true },
  );
  const { data: myDistrictRaw } = useCached(
    myId ? qkey("directory-my-district", myId) : null,
    fetchMyDistrict,
    { ttl: 30 * 60_000 },
  );
  /* The member's own district: their profile's, else their business's. */
  const myDistrict = useMemo(() => {
    if (myDistrictRaw) return myDistrictRaw;
    const own = index.find((b) => b.isOwn && placeOf(b));
    return own ? placeOf(own) : "";
  }, [myDistrictRaw, index]);

  const districtCounts = useMemo(() => {
    let list: FacetCount[];
    if (districtRpc && districtRpc.length) {
      list = districtRpc;
    } else {
      const counts = new Map<string, number>();
      for (const b of index) {
        const name = placeOf(b);
        if (name) counts.set(name, (counts.get(name) || 0) + 1);
      }
      list = [...counts.entries()].map(([name, count]) => ({ name, count }));
    }
    const mine = myDistrict.toLowerCase();
    return [...list].sort((a, b) => {
      const am = Number(a.name.toLowerCase() === mine);
      const bm = Number(b.name.toLowerCase() === mine);
      if (am !== bm) return bm - am;
      return b.count - a.count || a.name.localeCompare(b.name);
    });
  }, [districtRpc, index, myDistrict]);

  /* Within the chosen district, so the list matches the tile that was tapped. */
  const inDistrict = useMemo(() => {
    if (!districtKey) return index;
    const want = districtKey.toLowerCase();
    return index.filter((b) => placeOf(b).toLowerCase() === want);
  }, [index, districtKey]);

  /* Bucket per business, computed once per index (13 regexes × 5,000 rows is
     too much to redo on every render). The bucket is only for chips, tiles,
     colour and icon — cards show the business's own category text. */
  const bucketById = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of index) m.set(b.id, bucketOf(b.category).key);
    return m;
  }, [index]);

  /* Raw categories summed into the buckets, biggest first. */
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (categoryRpc && categoryRpc.length) {
      for (const r of categoryRpc) {
        const k = bucketOf(r.name).key;
        counts.set(k, (counts.get(k) || 0) + r.count);
      }
    } else {
      for (const b of inDistrict) {
        const k = bucketById.get(b.id) ?? OTHER_CATEGORY.key;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return [...BUSINESS_CATEGORIES, OTHER_CATEGORY]
      .map((cat) => ({ cat, count: counts.get(cat.key) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [categoryRpc, inDistrict, bucketById]);

  const selectedCategory = categoryByKey(category);

  /* ── Distance computation ── */
  const distanceOf = useCallback(
    (b: DirectoryBusiness) =>
      hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : Number.POSITIVE_INFINITY,
    [me],
  );

  /* ── Browse list: ids from the index, in one pass ── */
  const browseIds = useMemo(() => {
    let list = inDistrict;
    if (category) list = list.filter((b) => bucketById.get(b.id) === category);
    if (filter === "Verified") list = list.filter((b) => b.gst || b.verified);
    else if (filter === "Near Me")
      // Without a real fix "me" is the centre of India — nothing is "near" that.
      list = meReal ? list.filter((b) => hasCoords(b) && distanceOf(b) < 100) : [];
    else if (filter === "Exporters") list = list.filter((b) => b.exporter);
    else if (filter === "Open Now") list = list.filter((b) => isOpenNow(b.hours) === true);

    if (sort !== "relevance") {
      const own = (b: DirectoryBusiness) => Number(!!b.isOwn);
      const trust = (b: DirectoryBusiness) => (b.gst ? 5 : 0) + (b.verified ? 3 : 0);
      const time = (b: DirectoryBusiness) => (b.updatedAt ? Date.parse(b.updatedAt) || 0 : 0);
      list = [...list].sort((a, b) => {
        if (own(a) !== own(b)) return own(b) - own(a);
        if (sort === "trusted") return trust(b) - trust(a);
        if (sort === "recent") return time(b) - time(a);
        return distanceOf(a) - distanceOf(b);
      });
    }
    return list.map((b) => b.id);
    // distanceOf only matters for Near Me / Closest — avoid re-sorting on every GPS tick otherwise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inDistrict, category, bucketById, filter, sort, meReal, filter === "Near Me" || sort === "nearest" ? distanceOf : null]);

  const [limit, setLimit] = useState(PAGE);
  useEffect(() => setLimit(PAGE), [district, category, filter, sort]);
  const wanted = useMemo(() => browseIds.slice(0, limit), [browseIds, limit]);

  /* Full card rows for the visible page; the index row stands in meanwhile. */
  const [cardsVersion, setCardsVersion] = useState(0);
  const [pageLoading, setPageLoading] = useState(false);
  useEffect(() => {
    const missing = wanted.filter((id) => !cardCache.has(id));
    if (!missing.length) return;
    let alive = true;
    setPageLoading(true);
    void fetchBusinessesByIds(missing)
      .then((rows) => {
        for (const r of rows) cardCache.set(r.id, r);
        if (alive) setCardsVersion((v) => v + 1);
      })
      .finally(() => {
        if (alive) setPageLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [wanted]);

  const items = useMemo<DirectoryBusiness[]>(() => {
    if (searching) return hits;
    const out: DirectoryBusiness[] = [];
    for (const id of wanted) {
      const b = cardCache.get(id) ?? indexById.get(id);
      if (b) out.push(b);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, hits, wanted, indexById, cardsVersion]);

  const onEndReached = useCallback(() => {
    if (searching) loadMoreHits();
    else if (limit < browseIds.length) setLimit((l) => l + PAGE);
  }, [searching, loadMoreHits, limit, browseIds.length]);

  async function refresh() {
    setRefreshing(true);
    try {
      cardCache.clear();
      setCardsVersion((v) => v + 1);
      await load();
    } finally {
      setRefreshing(false);
    }
  }

  /* ── Map pins: every mapped business in the index, not just a page ── */
  const pins = useMemo<MapPinLite[]>(() => {
    const hitIds = searching ? new Set(hits.map((b) => b.id)) : null;
    /* Same scope as the list: inside a chosen district the map shows that
       district (it used to show every pin in India while the chips counted
       only the district). */
    const src = hitIds ? hits.map((b) => indexById.get(b.id) ?? b) : inDistrict;
    const out: MapPinLite[] = [];
    for (const b of src) {
      if (!hasCoords(b)) continue;
      if (!hitIds) {
        if (category && bucketById.get(b.id) !== category) continue;
        if (filter === "Verified" && !(b.gst || b.verified)) continue;
        if (filter === "Exporters" && !b.exporter) continue;
        if (filter === "Open Now" && isOpenNow(b.hours) !== true) continue;
        if (filter === "Near Me" && !(meReal && distanceKm(me, { lat: b.lat, lng: b.lng }) < 100)) continue;
      }
      const kind = kindOf(b.category);
      out.push({
        id: b.id,
        name: b.name,
        lat: b.lat,
        lng: b.lng,
        kind,
        // B-1: pin colour = the category bucket colour (same as chips/tiles).
        color: (categoryByKey(bucketById.get(b.id) ?? null) ?? bucketOf(b.category)).color,
        verified: b.gst || b.verified,
        open: null,
        logoUrl: b.logoUrl,
        city: placeOf(b),
        approx: !!b.approxLocation,
      });
    }
    return out;
  }, [inDistrict, indexById, hits, searching, category, bucketById, filter, meReal, me]);

  const selected = selectedId
    ? cardCache.get(selectedId) ?? hits.find((b) => b.id === selectedId) ?? indexById.get(selectedId) ?? null
    : null;
  const selectedDist =
    selected && hasCoords(selected)
      ? distanceKm(me, { lat: selected.lat, lng: selected.lng })
      : null;

  /* The selected pin's card needs the phone, which the index does not carry. */
  useEffect(() => {
    if (!selectedId || cardCache.has(selectedId)) return;
    let alive = true;
    void fetchBusinessesByIds([selectedId]).then((rows) => {
      for (const r of rows) cardCache.set(r.id, r);
      if (alive && rows.length) setCardsVersion((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, [selectedId]);

  /* The map page is built ONCE and, once opened, stays mounted (hidden while
     the list shows) — switching tabs never reloads Leaflet or the pins. */
  const mapSource = useMemo(
    () => ({ html: buildMapHtml(INDIA_CENTER, "standard"), baseUrl: "https://unikbiz.com" }),
    [],
  );
  const [mapOpened, setMapOpened] = useState(false);
  if (view === "map" && !mapOpened) setMapOpened(true);

  useEffect(() => {
    if (!mapReady) return;
    webRef.current?.injectJavaScript(mapPinsScript(pins, true));
  }, [pins, mapReady]);

  /* Showing the map tab: re-measure (it may have been laid out while hidden
     or mid-transition) and re-fit. Twice, because the tab switch animates. */
  useEffect(() => {
    if (!mapReady || view !== "map") return;
    const js = "window.__refresh&&window.__refresh(true);true;";
    webRef.current?.injectJavaScript(js);
    const t = setTimeout(() => webRef.current?.injectJavaScript(js), 350);
    return () => clearTimeout(t);
  }, [view, mapReady]);

  useEffect(() => {
    if (mapReady && meReal) {
      webRef.current?.injectJavaScript(`window.__setMe&&window.__setMe(${me.lat},${me.lng});true;`);
    }
  }, [me, meReal, mapReady]);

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

  /* One level up the drill-down: district-mode category → district → tiles. */
  const goUp = useCallback(() => {
    if (browseBy === "district") {
      if (distModeCategory) setDistModeCategory(null);
      else setDistrict(null);
    } else {
      setCatModeCategory(null);
    }
  }, [browseBy, distModeCategory]);

  const total = searching ? hits.length : browseIds.length;
  const listLoading = loading && !index.length && !searching;
  /* M-22: the index fetch failed and nothing is cached — say so, with a retry,
     instead of claiming there are "0 businesses". */
  const indexFailed = !!indexError && !index.length && !loading && !searching;

  /* Which step is on screen: a tile grid (pick a district / a category) or a
     paged list. A typed search always goes straight to the list. */
  const step: "tiles" | "list" =
    searching || (browseBy === "district" ? !!district : !!category) ? "list" : "tiles";

  /* Tiles for the current mode, chunked into rows of three so the grid is
     virtualised by the same FlatList as the cards (no nested lists, and the
     search box above never remounts). */
  const tiles = useMemo<Tile[]>(() => {
    if (browseBy === "district") {
      const mine = myDistrict.toLowerCase();
      return districtCounts.map(({ name, count }) => ({
        kind: "district" as const,
        key: `d:${name}`,
        label: name,
        count,
        mine: !!mine && name.toLowerCase() === mine,
      }));
    }
    return categoryCounts.map(({ cat, count }) => ({
      kind: "category" as const,
      key: `c:${cat.key}`,
      id: cat.key,
      label: cat.label,
      count,
      icon: cat.icon,
      color: cat.color,
    }));
  }, [browseBy, districtCounts, categoryCounts, myDistrict]);

  const tilesLoading =
    tiles.length === 0 &&
    (browseBy === "district" ? districtRpcLoading || loading : categoryRpcLoading || loading);

  const rows = useMemo<Row[]>(() => {
    if (step === "list") return items.map((b) => ({ kind: "biz" as const, key: b.id, b }));
    const src: (Tile | null)[] = tilesLoading
      ? Array.from({ length: 9 }, () => null)
      : tiles;
    const out: Row[] = [];
    for (let i = 0; i < src.length; i += 3) {
      out.push({ kind: "tiles", key: `t${i}`, tiles: src.slice(i, i + 3) });
    }
    return out;
  }, [step, items, tiles, tilesLoading]);

  const openTile = useCallback((t: Tile) => {
    haptic("selection");
    if (t.kind === "district") {
      setDistrict(t.label);
      setDistModeCategory(null);
    } else {
      setCatModeCategory(t.id ?? null);
    }
  }, []);

  /* Android back walks back through the screen before leaving it: close the
     map pin card, leave the map, clear a search, then climb the drill-down.
     Only while focused — this screen also lives inside a tab. */
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (view === "map") {
          if (selectedId) setSelectedId(null);
          else setView("list");
          return true;
        }
        if (query) {
          setQuery("");
          return true;
        }
        if (step === "list") {
          goUp();
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [view, selectedId, query, step, goUp]),
  );

  const renderRow = useCallback(
    ({ item }: { item: Row }) =>
      item.kind === "biz" ? (
        <BusinessCard business={item.b} me={me} />
      ) : (
        <TileRow tiles={item.tiles} icons={districtIcons} onOpen={openTile} />
      ),
    [me, districtIcons, openTile],
  );

  function switchBrowse(next: BrowseBy) {
    if (next === browseBy) return;
    haptic("selection");
    setBrowseBy(next);
  }

  /* Everything above the cards. A JSX element (not a component type) so the
     search input is never remounted — it keeps focus while typing. */
  const listHeader = (
    <View>
      {/* Promo Banner Strip (Filtered by user journey & mobile app) */}
      <PromoBanner placement="directory" inset={14} />

      {/* One search box for everything — not scoped by mode, district or chip. */}
      <View style={s.searchBar}>
        <Search size={16} color={colors.muted} strokeWidth={2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search name, owner, mobile, category, city…"
          placeholderTextColor={colors.muted}
          keyboardAppearance={isDark ? "dark" : "light"}
          autoCorrect={false}
          returnKeyType="search"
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

      {!searching ? (
        <>
          {/* By category | By district */}
          <View style={s.modeSwitch}>
            {(["category", "district"] as const).map((m) => {
              const on = browseBy === m;
              return (
                <Touchable
                  key={m}
                  onPress={() => switchBrowse(m)}
                  scaleTo={0.97}
                  style={s.modeSwitchBtn}
                  accessibilityRole="tab"
                  selected={on}
                >
                  {on ? (
                    <LinearGradient
                      colors={gradientFor(colors.blue)}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[StyleSheet.absoluteFill, { borderRadius: 10 }]}
                    />
                  ) : null}
                  {m === "category" ? (
                    <AppIcon name="grid-outline" size={15} color={on ? "#fff" : colors.muted} strokeWidth={2.2} />
                  ) : (
                    <MapPin size={15} color={on ? "#fff" : colors.muted} strokeWidth={2.2} />
                  )}
                  <Text style={[s.modeSwitchText, on && s.modeSwitchTextOn]}>
                    {m === "category" ? "By category" : "By district"}
                  </Text>
                </Touchable>
              );
            })}
          </View>

          {/* Where you are, and the way back up one level. */}
          {step === "list" ? (
            <View style={s.crumbRow}>
              <Touchable
                onPress={() => {
                  if (browseBy === "district") {
                    setDistrict(null);
                    setDistModeCategory(null);
                  } else setCatModeCategory(null);
                }}
                style={s.crumbBack}
                accessibilityLabel={browseBy === "district" ? "Back to all districts" : "Back to all categories"}
              >
                <ChevronRight size={13} color={colors.blue} strokeWidth={2.4} style={{ transform: [{ rotate: "180deg" }] }} />
                <Text style={[s.crumbLink, { color: colors.blue }]}>
                  {browseBy === "district" ? "All districts" : "All categories"}
                </Text>
              </Touchable>
              {browseBy === "district" && district ? (
                <>
                  <ChevronRight size={12} color={colors.muted} strokeWidth={2} />
                  <Text style={[s.crumbLink, { color: colors.text }]}>{district}</Text>
                </>
              ) : null}
              {browseBy === "category" && selectedCategory ? (
                <>
                  <ChevronRight size={12} color={colors.muted} strokeWidth={2} />
                  <Text style={[s.crumbLink, { color: colors.text }]}>{selectedCategory.label}</Text>
                </>
              ) : null}
            </View>
          ) : (
            <View style={s.categoryHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.categoryHeaderTitle}>
                  {browseBy === "district" ? "Pick a district" : "Pick a category"}
                </Text>
                <Text style={s.categoryHeaderSub}>
                  {tiles.length
                    ? `${tiles.length} ${browseBy === "district" ? "district" : "categor"}${
                        browseBy === "district" ? (tiles.length === 1 ? "" : "s") : tiles.length === 1 ? "y" : "ies"
                      } · ${tiles.reduce((n, x) => n + (Number.isFinite(x.count) ? x.count : 0), 0).toLocaleString("en-IN")} businesses`
                    : " "}
                </Text>
              </View>
            </View>
          )}

          {/* Inside a district: its categories as chips, with real counts. */}
          {step === "list" && browseBy === "district" && categoryCounts.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[s.categoryRail, { paddingBottom: 8 }]}
            >
              <Touchable
                onPress={() => setCategory(null)}
                style={[s.catChip, !category && s.catChipActive]}
              >
                <Text style={[s.catChipText, !category && s.catChipTextActive]}>All</Text>
              </Touchable>
              {categoryCounts.map(({ cat, count }) => {
                const active = category === cat.key;
                return (
                  <Touchable
                    key={cat.key}
                    onPress={() => handleCategorySelect(cat.key)}
                    style={[s.catChip, active && { backgroundColor: cat.color }]}
                  >
                    <AppIcon name={cat.icon} size={15} color={active ? "#fff" : cat.color} strokeWidth={2.2} />
                    <Text style={[s.catChipText, active && s.catChipTextActive]}>
                      {cat.label} ({count})
                    </Text>
                  </Touchable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Filter & Sort Pills — list step only. */}
          {step === "list" ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.filterRail}
            >
              {FILTERS.map((f) => {
                const active = filter === f;
                return (
                  <Touchable haptics="selection"
                    key={f}
                    onPress={() => {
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
                  <Touchable haptics="selection"
                    key={so.id}
                    onPress={() => {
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
          ) : null}
        </>
      ) : null}

      {/* Results Counter */}
      {step === "list" && !indexFailed ? (
        <View style={s.statusLine}>
          <Text style={s.statusText}>
            {searching
              ? `${total}${hitsMore ? "+" : ""} result${total === 1 ? "" : "s"} for “${debounced}”`
              : `${total} business${total === 1 ? "" : "es"}${selectedCategory ? ` in ${selectedCategory.label}` : ""}${filter !== "All" ? ` · ${filter}` : ""}`}
          </Text>

          <Touchable haptics="light"
            onPress={() => {
              setView("map");
            }}
            scaleTo={0.94}
            hitSlop={12}
            style={s.mapLink}
            accessibilityLabel="Show on map"
          >
            <AppIcon name="map-outline" size={15} color={colors.blue} strokeWidth={2} />
            <Text style={s.mapLinkText}>Map</Text>
          </Touchable>
        </View>
      ) : null}
    </View>
  );

  const busy = step === "list" && (listLoading || (searching && hitsLoading && hits.length === 0));

  return (
    <View style={s.page}>
      {mapOpened ? (
        /* ─────────────────────────── MAP VIEW ─────────────────────────── */
        <View style={[s.mapWrap, view !== "map" && s.hidden]}>
          {/* Top Floating Controls */}
          <View style={{ paddingTop: H }}>
            <View style={s.searchBar}>
              <Search size={16} color={colors.muted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search name, owner, mobile, city…"
                placeholderTextColor={colors.muted}
                keyboardAppearance={isDark ? "dark" : "light"}
                autoCorrect={false}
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
            {!searching ? (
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
                    All ({inDistrict.length})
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
                      <AppIcon name={cat.icon} size={15} color={active ? "#fff" : cat.color} strokeWidth={2.2} />
                      <Text style={[s.catChipText, active && s.catChipTextActive]}>
                        {cat.label} ({count})
                      </Text>
                    </Touchable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>

          {(
            <View style={{ flex: 1 }}>
              {/* Stays mounted while filters change — pins are pushed in. */}
              <WebView
                ref={webRef}
                originWhitelist={["*"]}
                source={mapSource}
                style={s.map}
                onMessage={(e) => {
                  try {
                    const msg = JSON.parse(e.nativeEvent.data) as { type?: string; id?: string };
                    if (msg.type === "ready") setMapReady(true);
                    else if (msg.type === "tilefail" || msg.type === "libfail") setMapLoadFailed(true);
                    else if (msg.type === "select" && msg.id) setSelectedId(msg.id);
                  } catch {
                    /* ignore */
                  }
                }}
                onContentProcessDidTerminate={() => {
                  /* iOS killed the web process (memory) — reload instead of a blank map. */
                  setMapReady(false);
                  webRef.current?.reload();
                }}
                onRenderProcessGone={() => {
                  /* Android equivalent; returning keeps the app alive. */
                  setMapReady(false);
                  webRef.current?.reload();
                }}
              />

              {mapLoadFailed ? (
                <Touchable
                  onPress={() => {
                    setMapLoadFailed(false);
                    setMapReady(false);
                    webRef.current?.reload();
                  }}
                  style={[s.selCard, { top: 12, bottom: undefined }]}
                  accessibilityRole="button"
                  accessibilityLabel="Map tiles unavailable. Retry"
                >
                  <Text style={s.cardMeta}>
                    Map tiles unavailable · <Text style={{ color: colors.blue, fontWeight: "700" }}>Retry</Text>
                  </Text>
                </Touchable>
              ) : null}

              {listLoading ? (
                <ActivityIndicator color={colors.blue} style={s.mapSpinner} />
              ) : null}

              {!listLoading && pins.length === 0 && !(searching && hitsLoading) ? (
                <View style={[s.selCard, { top: 12, bottom: undefined }]}>
                  <Text style={s.cardName}>No mapped businesses</Text>
                  <Text style={s.cardMeta}>
                    {searching ? "Nothing on the map matches this search." : "No listings match these map filters."}
                  </Text>
                </View>
              ) : null}

              {/* Floating Controls: Layers & Recenter */}
              <View style={[s.mapControls, { bottom: overlayBottom + 74 }]}>
                <View style={s.modeToggle}>
                  {(["standard", "dark"] as const).map((m) => (
                    <Touchable haptics="selection"
                      key={m}
                      onPress={() => {
                        setMapMode(m);
                      }}
                      scaleTo={0.94}
                      hitSlop={8}
                      style={[s.modeBtn, mapMode === m && s.modeBtnOn]}
                    >
                      <Text style={[s.modeText, mapMode === m && s.modeTextOn]}>
                        {m === "standard" ? "Map" : "Dark"}
                      </Text>
                    </Touchable>
                  ))}
                </View>

                <Touchable
                  style={s.nearMeBtn}
                  onPress={recenterMe}
                  scaleTo={0.94}
                  hitSlop={6}
                  accessibilityLabel="Centre map on me"
                >
                  <Crosshair size={16} color={colors.blue} strokeWidth={2} />
                  <Text style={s.nearMeText}>Near me</Text>
                </Touchable>
              </View>

              {/* Place Preview Bottom Card */}
              {selected ? (
                <View style={[s.selCard, { bottom: overlayBottom }]}>
                  <View style={s.selTop}>
                    <BusinessAvatar name={selected.name} logoUrl={selected.logoUrl} category={selected.category} size={44} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={s.nameLine}>
                        <Text style={s.cardName} numberOfLines={1}>
                          {selected.name}
                        </Text>
                        {selected.gst || selected.verified ? <VerifiedBadge size={13} /> : null}
                      </View>
                      <Text style={s.cardMeta} numberOfLines={1}>
                        {[selected.category, placeOf(selected)].filter(Boolean).join(" · ")}
                      </Text>
                      {selected.approxLocation ? (
                        <Text style={s.cardDist}>
                          Approximate location{placeOf(selected) ? ` — ${placeOf(selected)}` : ""}
                        </Text>
                      ) : selectedDist != null && distanceLabel(selected, selectedDist) ? (
                        <Text style={s.cardDist}>{distanceLabel(selected, selectedDist)} away</Text>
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
                      onPress={() => openUrl(directionsUrl(selected))}
                      style={[s.actPrimary, { backgroundColor: colors.blue }]}
                    >
                      <Navigation size={13} color="#fff" strokeWidth={2} />
                      <Text style={s.actPrimaryText}>Directions</Text>
                    </Touchable>
                    {selected.phone ? (
                      <Touchable
                        onPress={() => openUrl(`tel:${selected.phone!.replace(/[^\d+]/g, "")}`)}
                        scaleTo={0.96}
                        style={s.actIconBtn}
                        accessibilityLabel={`Call ${formatPhone(selected.phone)}`}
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
      ) : null}
      {/* ─────────────────────────── DIRECTORY LIST VIEW ───────────────────────────
          Hidden, not unmounted, while the map shows — keeps its scroll spot. */}
        <Animated.FlatList
          style={view === "map" ? s.hiddenList : s.page}
          data={busy || indexFailed ? [] : rows}
          keyExtractor={(r: Row) => r.key}
          renderItem={renderRow}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            busy ? (
              <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
            ) : indexFailed ? (
              <ScreenEmpty
                title="Couldn’t load the directory"
                body="Check your connection and try again."
                cta="Retry"
                onCta={() => {
                  haptic("light");
                  void load();
                }}
              />
            ) : (
              <ScreenEmpty
                title="No businesses found"
                body={
                  searching
                    ? "Nothing matches that name, owner, number, category or city."
                    : filter === "Near Me" && !meReal
                      ? "Turn on location access to see businesses near you."
                      : filter !== "All"
                        ? `No businesses here match “${filter}”.`
                        : "No businesses are listed here yet."
                }
                cta={searching ? "Clear search" : filter !== "All" ? "Clear filter" : "Go back"}
                onCta={() => {
                  if (searching) setQuery("");
                  else if (filter !== "All") setFilter("All");
                  else goUp();
                }}
              />
            )
          }
          ListFooterComponent={
            (searching ? hitsLoading && hits.length > 0 : pageLoading) ? (
              <ActivityIndicator color={colors.blue} style={{ marginVertical: 16 }} />
            ) : null
          }
          onEndReached={onEndReached}
          onEndReachedThreshold={0.6}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={40}
          windowSize={7}
          removeClippedSubviews={Platform.OS === "android"}
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 16 + miniInset,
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
        />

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

/**
 * Memoised: with paging, a new page must not re-render the cards already on
 * screen. Shows the business's OWN category text (the bucket is only for
 * chips and tiles) and hides anything that is zero or unknown — imported
 * listings carry no years, trust score or response time, and a row of zeros
 * read as wrong data.
 */
const BusinessCard = memo(function BusinessCard({
  business: b,
  me,
}: {
  business: DirectoryBusiness;
  me: { lat: number; lng: number };
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const dist = hasCoords(b) ? distanceKm(me, { lat: b.lat, lng: b.lng }) : null;
  const distText = distanceLabel(b, dist);
  const open = isOpenNow(b.hours);
  const place = placeOf(b);
  const { bucket, stops } = categoryLook(b.category);
  const onPress = () => router.push(`/business/${businessPathSlug(b)}` as never);

  return (
    <View style={s.businessListItem}>
    <Touchable
      onPress={onPress}
      scaleTo={0.98}
      accessibilityLabel={b.name}
      style={[s.card, b.isOwn && s.cardOwn]}
    >
      {/* Optional Slim Cover Banner (Only if real cover uploaded) */}
      {/* Category-tinted accent strip, or the real cover when one exists. */}
      {b.coverUrl ? (
        <Image source={{ uri: b.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        <LinearGradient colors={stops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.cardStrip} />
      )}

      <View style={s.cardInner}>
        {/* Header: Logo, Name, Category, City */}
        <View style={s.cardHeader}>
          <BusinessAvatar name={b.name} logoUrl={b.logoUrl} category={b.category} size={50} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <View style={s.nameLine}>
              <Text style={s.cardName} numberOfLines={1}>
                {b.name || "Business"}
              </Text>
              {b.gst || b.verified ? <VerifiedBadge size={13} /> : null}
              {b.isOwn ? (
                <View style={s.ownBadge}>
                  <Text style={s.ownBadgeText}>You</Text>
                </View>
              ) : null}
            </View>

            <View style={s.metaLine}>
              <View style={[s.catTag, { backgroundColor: alpha(bucket.color, 0.12) }]}>
                <Text style={[s.catTagText, { color: bucket.color }]} numberOfLines={1}>
                  {b.category || bucket.label}
                </Text>
              </View>
              {place ? (
                <View style={s.placeLine}>
                  <MapPin size={11} color={colors.muted} strokeWidth={2.2} />
                  <Text style={s.cardMeta} numberOfLines={1}>
                    {place}
                  </Text>
                </View>
              ) : null}
            </View>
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

          {distText && distText !== place ? (
            <View style={s.badge}>
              <Text style={s.badgeText}>{distText}</Text>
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
          {hasCoords(b) || place ? (
            <Touchable haptics="light"
              onPress={() => openUrl(directionsUrl(b))}
              scaleTo={0.95}
              accessibilityLabel="Directions"
              style={s.btnSecondary}
            >
              <Navigation size={13} color={colors.blue} strokeWidth={2} />
              <Text style={s.btnSecondaryText}>Directions</Text>
            </Touchable>
          ) : null}

          {b.phone ? (
            <Touchable
              onPress={() => {
                haptic("light");
                openUrl(`tel:${b.phone!.replace(/[^\d+]/g, "")}`);
              }}
              scaleTo={0.95}
              accessibilityLabel={`Call ${formatPhone(b.phone)}`}
              style={s.btnIcon}
            >
              <Phone size={14} color={colors.blue} strokeWidth={2} />
            </Touchable>
          ) : null}

          <Touchable
            onPress={onPress}
            scaleTo={0.96}
            accessibilityLabel="View profile"
            style={s.btnPrimary}
          >
            <LinearGradient
              colors={gradientFor(colors.blue)}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[StyleSheet.absoluteFill, { borderRadius: 999 }]}
            />
            <Text style={s.btnPrimaryText}>{b.isOwn ? "Manage" : "View Profile"}</Text>
            <ArrowRight size={13} color="#fff" strokeWidth={2.2} />
          </Touchable>
        </View>
      </View>
    </Touchable>
    </View>
  );
});

/* ─────────────────────────── Tile grid row ─────────────────────────── */

/**
 * Three district/category tiles. `null` is a loading skeleton. Every field is
 * read defensively — a district name or count straight from the server is
 * the only input, and a bad one must render as a plain tile, not throw.
 */
const TileRow = memo(function TileRow({
  tiles,
  icons,
  onOpen,
}: {
  tiles: (Tile | null)[];
  icons: Parameters<typeof districtIconFor>[0];
  onOpen: (t: Tile) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.tileRow}>
      {tiles.map((t, i) => {
        if (!t) {
          return (
            <View key={`sk${i}`} style={s.categoryTileWrap}>
              <View style={[s.categoryTile, s.tileSkeleton]}>
                <View style={[s.categoryTileIcon, { backgroundColor: colors.border }]} />
                <View style={[s.skelLine, { width: "70%" }]} />
                <View style={[s.skelLine, { width: "45%" }]} />
              </View>
            </View>
          );
        }
        const count = Number.isFinite(t.count) ? t.count : 0;
        const countText = `${count} business${count === 1 ? "" : "es"}`;
        if (t.kind === "district") {
          const icon = districtIconFor(icons, t.label);
          return (
            <View key={t.key} style={s.categoryTileWrap}>
              <Touchable
                onPress={() => onOpen(t)}
                style={[s.districtTile, t.mine && { borderColor: colors.blue }]}
                accessibilityLabel={`Open ${t.label}, ${countText}${t.mine ? ", your district" : ""}`}
              >
                <View style={[s.districtPin, { backgroundColor: alpha(colors.blue, 0.12) }]}>
                  {icon ? (
                    <Image
                      source={{ uri: icon }}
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
                  {t.label || "—"}
                </Text>
                <Text style={[s.districtCount, { color: colors.blue }]}>{countText}</Text>
                {t.mine ? (
                  <View style={[s.mineTag, { backgroundColor: alpha(colors.blue, 0.12) }]}>
                    <Text style={[s.mineTagText, { color: colors.blue }]}>Your district</Text>
                  </View>
                ) : null}
              </Touchable>
            </View>
          );
        }
        return (
          <View key={t.key} style={s.categoryTileWrap}>
            <Touchable
              onPress={() => onOpen(t)}
              scaleTo={0.96}
              style={s.categoryTile}
              accessibilityLabel={`Open ${t.label}, ${countText}`}
            >
              <BusinessAvatar bucketKey={t.id} size={40} />
              <Text style={s.categoryTileLabel} numberOfLines={2}>
                {t.label}
              </Text>
              <Text style={s.categoryTileCount}>{countText}</Text>
            </Touchable>
          </View>
        );
      })}
    </View>
  );
});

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
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
  },
  categoryHeaderSub: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.muted,
    marginTop: 2,
  },
  crumbBack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 4,
  },
  cardStrip: {
    height: 4,
    width: "100%",
  },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "nowrap",
  },
  catTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    maxWidth: "62%",
  },
  catTagText: {
    fontSize: 11,
    fontWeight: "700",
  },
  placeLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 1,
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
    // Same tile as the web (frontend/src/lib/district-icons.ts) so a custom icon is one size everywhere.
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
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  mapLinkText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.blue,
  },

  /* One card per FlatList row. */
  businessListItem: {
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  /* Three tiles per FlatList row — the virtualised grid. */
  tileRow: {
    flexDirection: "row",
    paddingHorizontal: 10,
    gap: 10,
    marginBottom: 10,
  },
  tileSkeleton: {
    opacity: 0.55,
  },
  skelLine: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.border,
  },
  mineTag: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  mineTagText: {
    fontSize: 10,
    fontWeight: "800",
  },
  /* By category | By district */
  modeSwitch: {
    flexDirection: "row",
    marginHorizontal: 14,
    marginTop: 4,
    marginBottom: 10,
    padding: 4,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modeSwitchBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    overflow: "hidden",
  },
  modeSwitchBtnOn: {
    backgroundColor: colors.blue,
  },
  modeSwitchText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.muted,
  },
  modeSwitchTextOn: {
    color: "#fff",
  },

  /* Business Cards */
  businessList: {
    paddingHorizontal: 14,
    gap: 10,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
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
    padding: 14,
    gap: 10,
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
    paddingVertical: 9,
    borderRadius: 999,
    overflow: "hidden",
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
  hidden: { display: "none" },
  // An Animated.FlatList can keep its flex share even with display:none on
  // some Android builds, splitting the screen with the map. Collapse it fully.
  hiddenList: { display: "none", flex: 0, height: 0, maxHeight: 0 },
  mapSpinner: { position: "absolute", top: 40, alignSelf: "center" },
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
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 32,
    justifyContent: "center",
    borderRadius: 8,
  },
  modeBtnOn: {
    backgroundColor: colors.card,
  },
  modeText: {
    fontSize: 12.5,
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
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  nearMeText: {
    fontSize: 13,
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
