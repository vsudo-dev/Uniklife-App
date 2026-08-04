/**
 * Marketplace — web Products / Suppliers / RFQs parity.
 * Framer density: market accent tabs, search, filters, rich cards, quote CTAs.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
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
  useWindowDimensions,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Shop from "reicon-react-native/icons/Shop";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { EnquirySheet } from "@/components/enquiry-sheet";
import { QuoteSheet } from "@/components/quote-sheet";
import {
  businessPathSlug,
  type DirectoryBusiness,
} from "@/lib/businesses";
import {
  fetchMarketplaceBundle,
  productPath,
  type MarketProduct,
  type MarketRfq,
} from "@/lib/marketplace";
import { useSurfaces } from "@/lib/surfaces";
import { telHref, whatsappHref, whatsappIntro } from "@/lib/contact-links";
import {
  canQuoteRfq,
  daysUntilClose,
  formatIndianBudget,
  isRealId,
  isRfqExpired,
  postedLabel,
} from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastWarn } from "@/lib/feedback";

type Tab = "products" | "suppliers" | "rfqs";

/**
 * Product layout.
 *
 * The container style was already called "grid" but had no flexDirection and no
 * flexWrap — just paddingHorizontal and gap — so every product rendered as a
 * full-width card, one per row. It was a list wearing a grid's name.
 *
 * Grid is the default: for browsing a catalogue, twice the products per screen
 * matters more than the extra metadata a wide row can hold. List stays available
 * because it is genuinely better for comparing price, MOQ and response side by
 * side, which is a real B2B task.
 */
type ProductView = "grid" | "list";

/** 2-up grid geometry. Kept here so the card and its image agree exactly. */
const GRID_EDGE = 14;
const GRID_GUTTER = 12;

/* `gate` names the surface switch a tab needs. Suppliers has none, so the hub
   always has at least one tab left however the others are set. */
const TABS: {
  id: Tab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  gate?: "products" | "requirements";
}[] = [
  { id: "products", label: "Products", icon: "cube-outline", gate: "products" },
  { id: "suppliers", label: "Suppliers", icon: "car-outline" },
  // "Requirements", not "RFQs" — see the note on the web TABS constant.
  { id: "rfqs", label: "Requirements", icon: "clipboard-outline", gate: "requirements" },
];

const PRODUCT_FILTERS = ["All", "Top rated", "Fast reply"] as const;
const SUPPLIER_FILTERS = ["All", "Verified", "Top rated", "Exporters"] as const;

const SUBTITLE: Record<Tab, string> = {
  products: "What sellers have ready. Ask any of them for a price.",
  suppliers: "Businesses you can check before you call — GST, years, reviews.",
  rfqs: "Post what you need. Verified sellers send you quotes.",
};

export default function MarketplaceScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  /**
   * Tabs follow the surface switches, and the selected one has to stay real:
   * an admin can switch Products off while somebody is standing on that tab,
   * and leaving them on a tab that no longer exists shows an empty list with no
   * way back. Falling through to the first surviving tab is the honest move.
   */
  const surfaces = useSurfaces();
  const tabs = useMemo(() => TABS.filter((t) => !t.gate || surfaces[t.gate]), [surfaces]);
  const [wantedTab, setTab] = useState<Tab>("products");
  const tab: Tab = tabs.some((t) => t.id === wantedTab) ? wantedTab : (tabs[0]?.id ?? "suppliers");
  const [query, setQuery] = useState("");
  const [productFilter, setProductFilter] = useState<string>("All");
  const [supplierFilter, setSupplierFilter] = useState<string>("All");
  // One cached bundle for the whole hub — products, suppliers and RFQs arrive
  // together, so they cache and revalidate together.
  const MARKET_KEY = key("marketplace");
  const {
    data: bundle,
    loading,
    refresh: load,
  } = useCached(MARKET_KEY, fetchMarketplaceBundle, { ttl: 60_000, persist: true });
  const products = bundle?.products ?? [];
  const suppliers = bundle?.suppliers ?? [];
  const rfqs = bundle?.rfqs ?? [];
  const [refreshing, setRefreshing] = useState(false);
  const [productView, setProductView] = useState<ProductView>("grid");

  // Measured rather than a percentage: the hero is a square derived from this, and
  // "48%" leaves a sub-pixel rounding gap that shows as a hairline seam mid-row.
  const { width: winW } = useWindowDimensions();
  const gridCardW = Math.floor((winW - GRID_EDGE * 2 - GRID_GUTTER) / 2);

  const [enquiryProduct, setEnquiryProduct] = useState<MarketProduct | null>(null);
  const [enquiryBiz, setEnquiryBiz] = useState<DirectoryBusiness | null>(null);
  const [quoteRfq, setQuoteRfq] = useState<MarketRfq | null>(null);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);


  const q = query.trim().toLowerCase();

  const shownProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.seller.toLowerCase().includes(q) ||
        (p.city || "").toLowerCase().includes(q);
      const matchesFilter =
        productFilter === "All" ||
        (productFilter === "Top rated" && p.rating >= 4) ||
        (productFilter === "Fast reply" &&
          /min|h\b|hour|same/i.test(p.response || ""));
      return matchesQuery && matchesFilter;
    });
    return [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  }, [products, q, productFilter]);

  const shownSuppliers = useMemo(() => {
    const list = suppliers.filter((b) => {
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        (b.city || "").toLowerCase().includes(q) ||
        (b.blurb || "").toLowerCase().includes(q);
      const matchesFilter =
        supplierFilter === "All" ||
        (supplierFilter === "Verified" && (b.gst || b.verified)) ||
        (supplierFilter === "Exporters" && b.exporter) ||
        (supplierFilter === "Top rated" && b.rating >= 4 && b.reviews > 0);
      return matchesQuery && matchesFilter;
    });
    return [...list].sort((a, b) => {
      const score = (x: DirectoryBusiness) =>
        (x.rating || 0) * 20 + (x.reviews || 0) * 2 + (x.gst ? 5 : 0);
      return score(b) - score(a);
    });
  }, [suppliers, q, supplierFilter]);

  const shownRfqs = useMemo(() => {
    if (!q) return rfqs;
    return rfqs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q) ||
        (r.city || "").toLowerCase().includes(q),
    );
  }, [rfqs, q]);

  const resultCount =
    tab === "products"
      ? shownProducts.length
      : tab === "suppliers"
        ? shownSuppliers.length
        : shownRfqs.length;

  const resultLabel =
    tab === "products"
      ? `product${resultCount === 1 ? "" : "s"}`
      : tab === "suppliers"
        ? `supplier${resultCount === 1 ? "" : "s"}`
        : `requirement${resultCount === 1 ? "" : "s"}`;

  const hasFilters =
    query.trim().length > 0 ||
    (tab === "products" && productFilter !== "All") ||
    (tab === "suppliers" && supplierFilter !== "All");

  function clearFilters() {
    setQuery("");
    setProductFilter("All");
    setSupplierFilter("All");
  }

  const market = colors.market;

  return (
    <View style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: H, paddingBottom: 40 + insets.bottom }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={market}
            progressViewOffset={H}
          />
        }
      >
        {/* Hero strip — matches web: eyebrow, title, outcome copy, full-width tabs. */}
        <View style={s.heroCard}>
          <LinearGradient
            colors={[
              colors.market + "22",
              colors.market + "0A",
              "transparent",
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={s.heroRow}>
            <View style={[s.heroIcon, { backgroundColor: colors.market + "22" }]}>
              <Ionicons name="storefront" size={20} color={market} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[s.heroEyebrow, { color: market }]}>B2B MARKETPLACE</Text>
              <Text style={s.heroTitle}>Marketplace</Text>
              <Text style={s.heroSub} numberOfLines={2}>
                {SUBTITLE[tab]}
              </Text>
            </View>
          </View>
          <View style={s.tabShell}>
            {tabs.map((t) => {
              const on = tab === t.id;
              return (
                <Touchable
                  key={t.id}
                  onPress={() => setTab(t.id)}
                  haptics={on ? null : "selection"}
                  selected={on}
                  accessibilityLabel={t.label}
                  style={[s.tab, on && { backgroundColor: market }]}
                >
                  <Ionicons
                    name={t.icon}
                    size={14}
                    color={on ? "#fff" : colors.muted}
                  />
                  <Text style={[s.tabText, on && s.tabTextOn]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </Touchable>
              );
            })}
          </View>
        </View>

        {/* Search + filters card */}
        <View style={s.searchCard}>
          <View style={s.searchWrap}>
            <Ionicons name="search" size={16} color={colors.muted3} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={
                tab === "products"
                  ? "Search products, sellers or cities…"
                  : tab === "suppliers"
                    ? "Search suppliers by name, category or city…"
                    : "Search requirements by title or city…"
              }
              placeholderTextColor={colors.muted3}
              style={s.searchInput}
              returnKeyType="search"
            />
            {query ? (
              <Touchable onPress={() => setQuery("")} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.muted3} />
              </Touchable>
            ) : null}
          </View>

          {(tab === "products" || tab === "suppliers") && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.filterRow}
            >
              {(tab === "products" ? PRODUCT_FILTERS : SUPPLIER_FILTERS).map((f) => {
                const active =
                  tab === "products" ? productFilter === f : supplierFilter === f;
                return (
                  <Touchable
                    key={f}
                    onPress={() =>
                      tab === "products"
                        ? setProductFilter(f)
                        : setSupplierFilter(f)
                    }
                    style={[
                      s.filterChip,
                      active && { backgroundColor: market, borderColor: market },
                    ]}
                  >
                    <Text style={[s.filterText, active && s.filterTextOn]}>{f}</Text>
                  </Touchable>
                );
              })}
              {hasFilters ? (
                <Touchable onPress={clearFilters} style={s.clearBtn}>
                  <Ionicons name="close" size={12} color={colors.muted} />
                  <Text style={s.clearText}>Clear</Text>
                </Touchable>
              ) : null}
            </ScrollView>
          )}

          <View style={s.metaRow}>
            <Text style={s.metaCount}>
              <Text style={s.metaNum}>{resultCount}</Text>
              {" · "}
              {resultLabel}
            </Text>
            <View style={s.metaRight}>
              {tab === "products" ? (
                <View style={s.viewToggle}>
                  {(["grid", "list"] as ProductView[]).map((v) => (
                    <Touchable
                      key={v}
                      onPress={() => setProductView(v)}
                      style={[s.viewBtn, productView === v && s.viewBtnOn]}
                      scaleTo={0.92}
                      haptics="selection"
                      hitSlop={4}
                      accessibilityLabel={v === "grid" ? "Grid view" : "List view"}
                      selected={productView === v}
                    >
                      <Ionicons
                        name={v === "grid" ? "grid" : "list"}
                        size={15}
                        color={productView === v ? colors.text : colors.muted}
                      />
                    </Touchable>
                  ))}
                </View>
              ) : null}
              <View style={s.liveDot}>
                <View style={s.livePulse} />
                <Text style={s.liveText}>Live</Text>
              </View>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={market} style={{ marginTop: 48 }} />
        ) : tab === "products" ? (
          <View style={s.list}>
            {/* Sell-side twin of the RFQ banner: whoever is browsing listings is
                the one with something to list. Same shape, same position — and
                gone entirely while product posting is switched off, rather than
                inviting people into a form that will refuse them. */}
            {surfaces.productCreate ? (
              <View style={s.rfqBanner}>
                <View style={[s.bannerIcon, { backgroundColor: colors.market + "22" }]}>
                  <Ionicons name="cube-outline" size={18} color={market} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rfqBannerTitle}>Have something to sell?</Text>
                  <Text style={s.rfqBannerCopy}>
                    List one product — buyers find you and send enquiries to your inbox.
                  </Text>
                </View>
                <Touchable
                  style={[s.rfqBannerCta, { backgroundColor: market }]}
                  onPress={() => router.navigate("/create/product" as never)}
                >
                  <Text style={s.rfqBannerCtaText}>List</Text>
                </Touchable>
              </View>
            ) : null}

            {shownProducts.length === 0 ? (
              <Empty
                icon="cube-outline"
                title="No products found"
                copy={
                  hasFilters
                    ? "Try clearing search or filters."
                    : "Products from verified sellers will show up here."
                }
                action={
                  hasFilters
                    ? { label: "Clear filters", onPress: clearFilters }
                    : surfaces.productCreate
                      ? {
                          label: "List a product",
                          onPress: () =>
                            router.navigate("/create/product" as never),
                        }
                      : undefined
                }
              />
            ) : (
              <View style={productView === "grid" ? s.gridWrap : s.list}>
                {shownProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    variant={productView}
                    width={productView === "grid" ? gridCardW : undefined}
                    onOpen={() => router.push(productPath(p) as never)}
                    onQuote={() => setEnquiryProduct(p)}
                    onChat={() => router.push("/(tabs)/messages" as never)}
                  />
                ))}
              </View>
            )}
          </View>
        ) : tab === "suppliers" ? (
          shownSuppliers.length === 0 ? (
            <Empty
              icon="car-outline"
              title="No suppliers found"
              copy={
                hasFilters
                  ? "Try clearing search or filters."
                  : "Verified businesses will appear as suppliers here."
              }
              action={
                hasFilters
                  ? { label: "Clear filters", onPress: clearFilters }
                  : {
                      label: "Open directory",
                      onPress: () => router.push("/directory" as never),
                    }
              }
            />
          ) : (
            <View style={s.list}>
              {shownSuppliers.map((b) => (
                <SupplierCard
                  key={b.id}
                  business={b}
                  onOpen={() =>
                    router.push(`/business/${businessPathSlug(b)}` as never)
                  }
                  onEnquire={() => setEnquiryBiz(b)}
                />
              ))}
            </View>
          )
        ) : (
          <View style={s.list}>
            {/* RFQ CTA banner */}
            <View style={s.rfqBanner}>
              <View style={[s.bannerIcon, { backgroundColor: colors.market + "22" }]}>
                <Ionicons name="clipboard-outline" size={18} color={market} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.rfqBannerTitle}>Need something made or moved?</Text>
                <Text style={s.rfqBannerCopy}>
                  Post one requirement — verified suppliers respond with quotes.
                </Text>
              </View>
              <Touchable
                style={[s.rfqBannerCta, { backgroundColor: market }]}
                onPress={() =>
                  router.navigate("/create/requirement" as never)
                }
              >
                <Text style={s.rfqBannerCtaText}>Post</Text>
              </Touchable>
            </View>

            {shownRfqs.length === 0 ? (
              <Empty
                icon="clipboard-outline"
                title={q ? "No matching requirements" : "No open requirements"}
                copy={
                  q
                    ? "Try a different search term."
                    : "Post a requirement to get quotes from verified suppliers."
                }
                action={{
                  label: "Post a requirement",
                  onPress: () =>
                    router.navigate("/create/requirement" as never),
                }}
              />
            ) : (
              shownRfqs.map((r) => (
                <RfqCard
                  key={r.id}
                  rfq={r}
                  onOpen={() => router.push(`/rfq/${r.id}` as never)}
                  onQuote={() => {
                    if (!isRealId(r.id)) {
                      toastWarn(
                        "Quote unavailable",
                        "This requirement is not linked yet. Ask the buyer to re-post it.",
                      );
                      return;
                    }
                    setQuoteRfq(r);
                  }}
                />
              ))
            )}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title="Marketplace"
        subtitle={SUBTITLE[tab]}
        icon={Shop}
        tint="amber"
        scrollY={scrollY}
        actions={
          /* Nothing to add when the only thing this button could open is
             switched off. On the Requirements tab it posts a requirement, and
             that tab exists only while requirements do. */
          tab !== "rfqs" && !surfaces.productCreate ? null : (
          <GlassHeaderAction
            name="add"
            label={tab === "rfqs" ? "Post a requirement" : "List a product"}
            color={market}
            /**
             * The focused create screens, the same ones the business workspace
             * opens — NOT the post composer.
             *
             * Product and requirement stopped being modes of `/(tabs)/create`
             * when they moved to their own routes (see components/create-sheet),
             * but this button kept passing `kind` to the composer. It was the
             * primary way into listing a product, so the composer — status box,
             * audience picker, "Post" — is what most people got, instead of the
             * catalogue form with price, MOQ and photos.
             *
             * The empty-state and banner CTAs on this screen already route here.
             */
            onPress={() =>
              router.navigate(
                (tab === "rfqs" ? "/create/requirement" : "/create/product") as never,
              )
            }
          />
          )
        }
      />

      {enquiryProduct ? (
        <EnquirySheet
          visible
          onClose={() => setEnquiryProduct(null)}
          productId={enquiryProduct.id}
          productTitle={enquiryProduct.title}
          sellerName={enquiryProduct.seller}
        />
      ) : null}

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

      {quoteRfq ? (
        isRealId(quoteRfq.id) ? (
          <QuoteSheet
            visible
            onClose={() => setQuoteRfq(null)}
            rfqId={quoteRfq.id}
            rfqTitle={quoteRfq.title}
            defaultItem={quoteRfq.quantity !== "—" ? quoteRfq.quantity : ""}
            onSent={() => {
              update<typeof bundle>(MARKET_KEY, (prev) =>
                prev
                  ? {
                      ...prev,
                      rfqs: prev.rfqs.map((x) =>
                        x.id === quoteRfq.id ? { ...x, quotes: x.quotes + 1 } : x,
                      ),
                    }
                  : prev,
              );
              setQuoteRfq(null);
            }}
          />
        ) : null
      ) : null}
    </View>
  );
}

/**
 * Product card, two densities.
 *
 * Grid is not the list card at half width — that breaks in three specific ways,
 * each handled here:
 *
 *  1. The hero was a fixed 128px tall. Full-width that is a letterbox; at half
 *     width it becomes an awkward near-square. Grid uses aspectRatio 1, so every
 *     tile is square and rows align even with mixed source images.
 *  2. "Get quote" and "Chat" side by side get ~60px each in a half-width card and
 *     both labels truncate. Grid gives the full width to the primary action and
 *     demotes Chat to an icon button, so neither is lost.
 *  3. Two metadata tags wrap to a second line at half width, making card heights
 *     uneven and the grid ragged. Grid shows the rating only; the response time
 *     stays in list mode, where there is room for it.
 */
function ProductCard({
  product,
  variant = "list",
  width,
  onOpen,
  onQuote,
  onChat,
}: {
  product: MarketProduct;
  variant?: ProductView;
  /** Measured width in grid mode; undefined means full-width list mode. */
  width?: number;
  onOpen: () => void;
  onQuote: () => void;
  onChat: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const hasRating = product.rating > 0;
  const grid = variant === "grid";

  return (
    <Touchable
      style={[s.productCard, grid && s.productCardGrid, grid && width ? { width } : null]}
      onPress={onOpen}
      accessibilityLabel={product.title + " · " + product.price}
    >
      {/* Square hero in grid, sized from the measured card width rather than
          aspectRatio: React Native ignores aspectRatio once both width and height
          resolve, and relying on `height: undefined` to unset the base 128px is
          fragile. width is known here, so the square is exact. */}
      <View style={[s.productHero, grid && width ? { height: width } : null]}>
        {product.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <LinearGradient
            colors={["#FEF3C7", "#FDE68A", "#FBBF24"]}
            style={StyleSheet.absoluteFill}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          />
        )}
        {!product.imageUrl ? (
          <Ionicons name="cube" size={32} color={colors.muted} style={{ opacity: 0.55 }} />
        ) : (
          <LinearGradient
            colors={["transparent", "rgba(0,0,0,0.22)"]}
            style={s.heroFade}
            pointerEvents="none"
          />
        )}
        <View style={s.verifiedBadge}>
          <Ionicons name="shield-checkmark" size={10} color="#fff" />
          <Text style={s.verifiedBadgeText}>Verified</Text>
        </View>
      </View>

      <View style={[s.productBody, grid && s.productBodyGrid]}>
        <Text style={[s.productTitle, grid && s.productTitleGrid]} numberOfLines={2}>
          {product.title}
        </Text>
        <View style={s.priceRow}>
          <Text style={[s.price, grid && s.priceGrid]}>{product.price}</Text>
          {product.unit ? <Text style={s.unit}>{product.unit}</Text> : null}
          {product.moq ? (
            <Text style={s.unit}>
              {/^(?:MOQ)\b/i.test(product.moq) ? product.moq : `MOQ ${product.moq}`}
            </Text>
          ) : null}
        </View>
        <View style={s.tagRow}>
          {hasRating ? (
            <View style={s.tag}>
              <Ionicons name="star" size={10} color={colors.gold} />
              <Text style={s.tagText}>{product.rating.toFixed(1)}</Text>
            </View>
          ) : (
            <View style={s.tag}>
              <Text style={s.tagMuted}>New</Text>
            </View>
          )}
          {/* Omitted in grid: a second tag wraps at half width and makes card
              heights uneven, which reads as a broken grid. */}
          {!grid && product.response ? (
            <View style={s.tag}>
              <Ionicons name="time-outline" size={10} color={colors.muted} />
              <Text style={s.tagMuted}>{product.response}</Text>
            </View>
          ) : null}
        </View>
        <Text style={s.sellerLine} numberOfLines={1}>
          {product.seller}
          {product.city ? ` · ${product.city}` : ""}
        </Text>
        <View style={s.cardActions}>
          <Touchable
            onPress={onQuote}
            style={[s.ctaPrimary, { backgroundColor: colors.market }]}
            scaleTo={0.97}
            haptics="medium"
            accessibilityLabel={"Get a quote for " + product.title}
          >
            <Text style={s.ctaPrimaryText}>Get quote</Text>
          </Touchable>
          {grid ? (
            <Touchable
              onPress={onChat}
              style={s.ctaIcon}
              scaleTo={0.92}
              haptics="selection"
              accessibilityLabel={"Message " + product.seller}
            >
              <Ionicons name="chatbubble-outline" size={16} color={colors.text} />
            </Touchable>
          ) : (
            <Touchable
              onPress={onChat}
              style={s.ctaSoft}
              scaleTo={0.97}
              haptics="selection"
              accessibilityLabel={"Message " + product.seller}
            >
              <Text style={s.ctaSoftText}>Chat</Text>
            </Touchable>
          )}
        </View>
      </View>
    </Touchable>
  );
}

function SupplierCard({
  business,
  onOpen,
  onEnquire,
}: {
  business: DirectoryBusiness;
  onOpen: () => void;
  onEnquire: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const hasRating = business.rating > 0 || business.reviews > 0;
  const callHref = telHref(business.phone);
  const waHref = whatsappHref(
    business.phone,
    whatsappIntro(business.name, business.category || undefined),
  );

  return (
    <Touchable style={s.supplierCard} onPress={onOpen}>
      <View style={s.supplierHead}>
        <Avatar name={business.name} uri={business.logoUrl} size={48} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.nameRow}>
            <Text style={s.supplierName} numberOfLines={1}>
              {business.name}
            </Text>
            {(business.gst || business.verified) && (
              <Ionicons name="checkmark-circle" size={15} color={colors.blue} />
            )}
          </View>
          <Text style={s.supplierMeta} numberOfLines={1}>
            {[business.category || "Business", business.city].filter(Boolean).join(" · ")}
          </Text>
          <View style={s.tagRow}>
            {hasRating ? (
              <View style={s.tag}>
                <Ionicons name="star" size={10} color={colors.gold} />
                <Text style={s.tagText}>
                  {business.rating.toFixed(1)}
                  {business.reviews > 0 ? ` (${business.reviews})` : ""}
                </Text>
              </View>
            ) : (
              <View style={s.tag}>
                <Text style={s.tagMuted}>New</Text>
              </View>
            )}
            {business.gst ? (
              <View style={[s.tag, s.tagSuccess]}>
                <Text style={s.tagSuccessText}>GST</Text>
              </View>
            ) : null}
            {business.exporter ? (
              <View style={[s.tag, s.tagBrand]}>
                <Text style={s.tagBrandText}>Exporter</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
      <Text style={s.blurb} numberOfLines={2}>
        {business.blurb || "No description yet."}
      </Text>
      <View style={s.cardActions}>
        <Touchable
          onPress={onEnquire}
          style={[s.ctaPrimary, { backgroundColor: colors.market, flex: 1 }]}
        >
          <Text style={s.ctaPrimaryText}>Request quote</Text>
        </Touchable>
        <Touchable onPress={onOpen} style={s.ctaSoft}>
          <Text style={s.ctaSoftText}>View</Text>
        </Touchable>
        {/* Call and WhatsApp side by side.

            This audience reaches a new supplier by phone or WhatsApp long
            before they use an in-app form, so both get a real slot rather than
            a single grey icon tucked in at the end. */}
        {callHref ? (
          <Touchable
            onPress={() => void Linking.openURL(callHref)}
            style={s.ctaIcon}
            accessibilityLabel={`Call ${business.name}`}
          >
            <Ionicons name="call-outline" size={16} color={colors.blue} />
          </Touchable>
        ) : null}
        {waHref ? (
          <Touchable
            onPress={() => void Linking.openURL(waHref)}
            style={s.ctaIcon}
            accessibilityLabel={`WhatsApp ${business.name}`}
          >
            <Ionicons name="logo-whatsapp" size={16} color="#128C4A" />
          </Touchable>
        ) : null}
      </View>
    </Touchable>
  );
}

function RfqCard({
  rfq,
  onOpen,
  onQuote,
}: {
  rfq: MarketRfq;
  onOpen: () => void;
  onQuote: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  /* Not `status === "open"`. Nothing moves a requirement out of 'open' when
     its closing date passes, so the date has to be read too — otherwise a
     requirement that shut months ago shows a green Open pill and a live quote
     button, and the server rejects the quote after it is written. */
  const open = canQuoteRfq(rfq);
  const expired = isRfqExpired(rfq.closesAt);

  return (
    <View style={s.rfqCard}>
      <View
        style={[s.rfqRail, { backgroundColor: open ? colors.market : colors.border }]}
        pointerEvents="none"
      />
      <Touchable
        onPress={onOpen}
        style={s.rfqTapArea}
        accessibilityRole="link"
        accessibilityLabel={`${rfq.title}, view requirement details`}
      >
      <View style={s.rfqTop}>
        <View style={[s.statusPill, open ? s.statusOpen : s.statusOther]}>
          <Text style={[s.statusText, open ? s.statusTextOpen : s.statusTextOther]}>
            {open
              ? "Open"
              : expired && rfq.status === "open"
                ? "Closed"
                : rfq.status.replace(/_/g, " ")}
          </Text>
        </View>
        <Text style={s.rfqCat} numberOfLines={1}>
          {[rfq.category, rfq.city].filter(Boolean).join(" · ") || "Requirement"}
        </Text>
      </View>
      <Text style={s.rfqTitle} numberOfLines={2}>
        {rfq.title}
      </Text>
      {/* Who asked and when — neither was on the card, so a supplier could not tell
          whose requirement this was or whether it was still fresh. */}
      {rfq.buyer || rfq.postedAt ? (
        <View style={s.rfqByline}>
          {rfq.buyer ? (
            <Avatar name={rfq.buyer.name} uri={rfq.buyer.avatarUrl} size={18} />
          ) : null}
          <Text style={s.rfqBylineText} numberOfLines={1}>
            {[
              rfq.buyer?.name,
              rfq.buyer?.company,
              rfq.postedAt ? `Posted ${postedLabel(rfq.postedAt)}` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
      ) : null}
      <View style={s.rfqGrid}>
        <View style={s.rfqCell}>
          <Text style={s.rfqCellLabel}>Qty</Text>
          <Text style={s.rfqCellVal} numberOfLines={1}>
            {rfq.quantity}
          </Text>
        </View>
        <View style={s.rfqCell}>
          <Text style={s.rfqCellLabel}>Budget</Text>
          <Text style={s.rfqCellVal} numberOfLines={1}>
            {formatIndianBudget(rfq.budget)}
          </Text>
        </View>
        <View style={s.rfqCell}>
          <Text style={s.rfqCellLabel}>Closes</Text>
          <Text style={s.rfqCellVal} numberOfLines={1}>
            {rfq.closes}
          </Text>
        </View>
      </View>
      <View style={s.rfqFootRow}>
        <Text style={s.rfqQuotes}>
          {rfq.quotes === 0
            ? "No quotes yet — be first"
            : `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"} received`}
        </Text>
        {(() => {
          const d = daysUntilClose(rfq.closesAt);
          if (d === null) return null;
          const expired = d < 0;
          const urgent = d >= 0 && d <= 2;
          if (!expired && !urgent) return null;
          // Only surface the deadline when it actually changes the decision.
          return (
            <Text
              style={[s.rfqDeadline, { color: expired ? colors.danger : colors.orange }]}
            >
              {expired ? "Expired" : d === 0 ? "Closes today" : d + "d left"}
            </Text>
          );
        })()}
      </View>
      </Touchable>
      <View style={s.rfqActions}>
        <Touchable onPress={onOpen} style={s.rfqViewBtn} accessibilityRole="link">
          <Text style={s.rfqViewText}>View details</Text>
        </Touchable>
        <Touchable
          onPress={onQuote}
          disabled={!open}
          style={[
            s.ctaPrimary,
            { backgroundColor: colors.market },
            !open && s.rfqActionDisabled,
          ]}
        >
          <Text style={s.ctaPrimaryText}>{open ? "Send quote" : "Quotes closed"}</Text>
        </Touchable>
      </View>
    </View>
  );
}

function Empty({
  icon,
  title,
  copy,
  action,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  copy: string;
  action?: { label: string; onPress: () => void };
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.market} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {action ? (
        <Touchable
          onPress={action.onPress}
          style={[s.emptyCta, { backgroundColor: colors.market }]}
        >
          <Text style={s.ctaPrimaryText}>{action.label}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },

  heroCard: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
    gap: 14,
    boxShadow: shadow(0, 4, 14, "#000", 0.06),
  },
  heroRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 12,
  },
  heroIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: "800" as const,
    letterSpacing: 0.8,
  },
  heroTitle: {
    marginTop: 2,
    fontSize: 22,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.4,
  },
  heroSub: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 17,
  },

  tabShell: {
    flexDirection: "row" as const,
    padding: 4,
    borderRadius: 14,
    backgroundColor: c.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    paddingVertical: 11,
    borderRadius: 11,
    minHeight: 44,
  },
  tabText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tabTextOn: {
    color: "#fff",
    fontWeight: "800" as const,
  },

  searchCard: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 12,
    boxShadow: shadow(0, 3, 10, "#000", 0.05),
  },
  searchWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: c.bg,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
    paddingVertical: 10,
  },
  filterRow: { gap: 8, alignItems: "center" as const },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  filterText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  filterTextOn: { color: "#fff", fontWeight: "800" as const },
  clearBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: 8,
  },
  clearText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  metaRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    paddingTop: 10,
  },
  metaRight: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  /** Segmented grid/list switch, sized to the 44pt minimum via hitSlop. */
  viewToggle: {
    flexDirection: "row" as const,
    backgroundColor: c.card2,
    borderRadius: 10,
    padding: 2,
    gap: 2,
  },
  viewBtn: {
    width: 32,
    height: 28,
    borderRadius: 8,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  viewBtnOn: { backgroundColor: c.card },
  metaCount: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  metaNum: {
    fontWeight: "800" as const,
    color: c.text,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },
  liveDot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
  },
  livePulse: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.green,
  },
  liveText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.green,
  },

  /**
   * The real 2-up grid. The old style of this name had no flexDirection or
   * flexWrap, so it stacked. Cards carry a measured width, so this only needs to
   * wrap them and space the rows.
   */
  gridWrap: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    paddingHorizontal: GRID_EDGE,
    paddingTop: 14,
    gap: GRID_GUTTER,
  },
  list: {
    paddingHorizontal: 14,
    paddingTop: 14,
    gap: 12,
  },

  productCard: {
    borderRadius: 18,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 4, 12, "#000", 0.06),
  },
  productCardGrid: {
    // Width is applied inline from the measured value.
    boxShadow: shadow(0, 2, 8, "#000", 0.05),
  },
  productBodyGrid: { padding: 11, gap: 5 },
  productTitleGrid: { fontSize: 14, letterSpacing: -0.1 },
  priceGrid: { fontSize: 14 },
  productHero: {
    height: 128,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  },
  heroFade: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    bottom: 0,
    height: 40,
  },
  verifiedBadge: {
    position: "absolute" as const,
    top: 10,
    left: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verifiedBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  productBody: { padding: 14, gap: 6 },
  productTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  priceRow: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  price: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
  },
  unit: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  tagRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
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
    fontWeight: "800" as const,
    color: c.text,
  },
  tagMuted: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tagSuccess: {
    backgroundColor: c.softMint,
    borderColor: c.green + "33",
  },
  tagSuccessText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.green,
  },
  tagBrand: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue + "33",
  },
  tagBrandText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.blue,
  },
  sellerLine: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  cardActions: {
    flexDirection: "row" as const,
    gap: 8,
    marginTop: 8,
  },
  ctaPrimary: {
    flex: 1.2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 11,
    borderRadius: 12,
    minHeight: 40,
  },
  ctaPrimaryText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
  ctaSoft: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: c.card2,
    minHeight: 40,
  },
  ctaSoftText: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
  },
  ctaIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  supplierCard: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 10,
  },
  supplierHead: {
    flexDirection: "row" as const,
    gap: 12,
    alignItems: "flex-start" as const,
  },
  nameRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  supplierName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    flexShrink: 1,
  },
  supplierMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  blurb: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "500" as const,
    color: c.muted,
  },

  rfqBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.softOrange,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.market + "40",
  },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rfqBannerTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  rfqBannerCopy: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 16,
  },
  rfqBannerCta: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  rfqBannerCtaText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800" as const,
  },

  rfqCard: {
    borderRadius: 18,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    position: "relative" as const,
  },
  rfqRail: {
    position: "absolute" as const,
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  rfqTapArea: { padding: 14, paddingBottom: 8, paddingLeft: 16 },
  rfqTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusOpen: { backgroundColor: c.softMint },
  statusOther: { backgroundColor: c.card2 },
  statusText: {
    fontSize: 11,
    fontWeight: "800" as const,
    textTransform: "capitalize" as const,
  },
  statusTextOpen: { color: c.green },
  statusTextOther: { color: c.muted },
  rfqCat: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  rfqTitle: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  rfqGrid: {
    flexDirection: "row" as const,
    gap: 8,
    marginTop: 12,
  },
  rfqCell: {
    flex: 1,
    backgroundColor: c.bg,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rfqCellLabel: {
    fontSize: 9,
    fontWeight: "800" as const,
    color: c.muted3,
    letterSpacing: 0.3,
    textTransform: "uppercase" as const,
  },
  rfqCellVal: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.text,
  },
  rfqByline: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    marginTop: 6,
  },
  rfqBylineText: { fontSize: 12, fontWeight: "600" as const, color: c.muted, flex: 1 },
  rfqFootRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  rfqDeadline: { fontSize: 12, fontWeight: "800" as const },
  rfqQuotes: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  rfqActions: {
    flexDirection: "row" as const,
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 2,
  },
  rfqViewBtn: {
    flex: 1,
    minHeight: 40,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    borderRadius: 12,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  rfqViewText: { color: c.text, fontSize: 13, fontWeight: "800" as const },
  rfqActionDisabled: { opacity: 0.5 },

  empty: {
    alignItems: "center" as const,
    paddingTop: 40,
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.softGold,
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
  emptyCta: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
  },
}));
