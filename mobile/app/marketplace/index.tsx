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
import { isRealId } from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastWarn } from "@/lib/feedback";

type Tab = "products" | "suppliers" | "rfqs";

const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: "products", label: "Products", icon: "cube-outline" },
  { id: "suppliers", label: "Suppliers", icon: "car-outline" },
  { id: "rfqs", label: "RFQs", icon: "clipboard-outline" },
];

const PRODUCT_FILTERS = ["All", "Top rated", "Fast reply"] as const;
const SUPPLIER_FILTERS = ["All", "Verified", "Top rated", "Exporters"] as const;

const SUBTITLE: Record<Tab, string> = {
  products: "Browse catalogue — request quotes from verified sellers.",
  suppliers: "Find trusted suppliers by category, city and response time.",
  rfqs: "Open requirements — send quotes, win business.",
};

export default function MarketplaceScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<Tab>("products");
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
        : `RFQ${resultCount === 1 ? "" : "s"}`;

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
        {/* Segmented tabs */}
        <View style={s.tabShell}>
          {TABS.map((t) => {
            const on = tab === t.id;
            return (
              <Touchable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[s.tab, on && { backgroundColor: market }]}
              >
                <Ionicons
                  name={t.icon}
                  size={14}
                  color={on ? "#fff" : colors.muted}
                />
                <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
              </Touchable>
            );
          })}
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
            <View style={s.liveDot}>
              <View style={s.livePulse} />
              <Text style={s.liveText}>Live</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={market} style={{ marginTop: 48 }} />
        ) : tab === "products" ? (
          shownProducts.length === 0 ? (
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
                  : {
                      label: "List a product",
                      onPress: () =>
                        router.navigate({
                          pathname: "/(tabs)/create",
                          params: { kind: "product" },
                        } as never),
                    }
              }
            />
          ) : (
            <View style={s.grid}>
              {shownProducts.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  onOpen={() => router.push(productPath(p) as never)}
                  onQuote={() => setEnquiryProduct(p)}
                  onChat={() => router.push("/(tabs)/messages" as never)}
                />
              ))}
            </View>
          )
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
              <View style={{ flex: 1 }}>
                <Text style={s.rfqBannerTitle}>Need something made or moved?</Text>
                <Text style={s.rfqBannerCopy}>
                  Post one requirement — verified suppliers respond with quotes.
                </Text>
              </View>
              <Touchable
                style={[s.rfqBannerCta, { backgroundColor: market }]}
                onPress={() =>
                  router.navigate({
                    pathname: "/(tabs)/create",
                    params: { kind: "requirement" },
                  } as never)
                }
              >
                <Text style={s.rfqBannerCtaText}>Post RFQ</Text>
              </Touchable>
            </View>

            {shownRfqs.length === 0 ? (
              <Empty
                icon="clipboard-outline"
                title={q ? "No matching RFQs" : "No open requirements"}
                copy={
                  q
                    ? "Try a different search term."
                    : "Post a requirement to get quotes from verified suppliers."
                }
                action={{
                  label: "Post a requirement",
                  onPress: () =>
                    router.navigate({
                      pathname: "/(tabs)/create",
                      params: { kind: "requirement" },
                    } as never),
                }}
              />
            ) : (
              shownRfqs.map((r) => (
                <RfqCard
                  key={r.id}
                  rfq={r}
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
          <GlassHeaderAction
            name="add"
            label="List a product"
            color={market}
            onPress={() =>
              router.navigate({
                pathname: "/(tabs)/create",
                params: { kind: tab === "rfqs" ? "requirement" : "product" },
              } as never)
            }
          />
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

function ProductCard({
  product,
  onOpen,
  onQuote,
  onChat,
}: {
  product: MarketProduct;
  onOpen: () => void;
  onQuote: () => void;
  onChat: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const hasRating = product.rating > 0;

  return (
    <Touchable style={s.productCard} onPress={onOpen}>
      <View style={s.productHero}>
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
        ) : null}
        <View style={s.verifiedBadge}>
          <Ionicons name="shield-checkmark" size={10} color="#fff" />
          <Text style={s.verifiedBadgeText}>Verified</Text>
        </View>
      </View>

      <View style={s.productBody}>
        <Text style={s.productTitle} numberOfLines={2}>
          {product.title}
        </Text>
        <View style={s.priceRow}>
          <Text style={s.price}>{product.price}</Text>
          {(product.unit || product.moq) && (
            <Text style={s.unit}>
              {[product.unit, product.moq].filter(Boolean).join(" · ")}
            </Text>
          )}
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
          {product.response ? (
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
          >
            <Text style={s.ctaPrimaryText}>Get quote</Text>
          </Touchable>
          <Touchable onPress={onChat} style={s.ctaSoft}>
            <Text style={s.ctaSoftText}>Chat</Text>
          </Touchable>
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
        {business.phone ? (
          <Touchable
            onPress={() =>
              void Linking.openURL(`tel:${business.phone!.replace(/\s/g, "")}`)
            }
            style={s.ctaIcon}
          >
            <Ionicons name="call-outline" size={16} color={colors.blue} />
          </Touchable>
        ) : null}
      </View>
    </Touchable>
  );
}

function RfqCard({
  rfq,
  onQuote,
}: {
  rfq: MarketRfq;
  onQuote: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const open = rfq.status === "open";

  return (
    <View style={s.rfqCard}>
      <View style={s.rfqTop}>
        <View style={[s.statusPill, open ? s.statusOpen : s.statusOther]}>
          <Text style={[s.statusText, open ? s.statusTextOpen : s.statusTextOther]}>
            {open ? "Open" : rfq.status.replace(/_/g, " ")}
          </Text>
        </View>
        <Text style={s.rfqCat} numberOfLines={1}>
          {[rfq.category, rfq.city].filter(Boolean).join(" · ") || "Requirement"}
        </Text>
      </View>
      <Text style={s.rfqTitle} numberOfLines={2}>
        {rfq.title}
      </Text>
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
            {rfq.budget}
          </Text>
        </View>
        <View style={s.rfqCell}>
          <Text style={s.rfqCellLabel}>Closes</Text>
          <Text style={s.rfqCellVal} numberOfLines={1}>
            {rfq.closes}
          </Text>
        </View>
      </View>
      <Text style={s.rfqQuotes}>
        {rfq.quotes === 0
          ? "No quotes yet — be first"
          : `${rfq.quotes} quote${rfq.quotes === 1 ? "" : "s"} received`}
      </Text>
      <Touchable
        onPress={onQuote}
        style={[s.ctaPrimary, { backgroundColor: colors.market, marginTop: 10 }]}
      >
        <Text style={s.ctaPrimaryText}>Send quote</Text>
      </Touchable>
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

  tabShell: {
    flexDirection: "row" as const,
    marginHorizontal: 14,
    marginTop: 12,
    padding: 4,
    borderRadius: 14,
    backgroundColor: c.card,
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
    paddingVertical: 10,
    borderRadius: 11,
  },
  tabText: {
    fontSize: 12.5,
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

  grid: {
    paddingHorizontal: 14,
    paddingTop: 14,
    gap: 12,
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
  productHero: {
    height: 128,
    backgroundColor: c.softGold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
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
    fontSize: 10,
    fontWeight: "800" as const,
  },
  productBody: { padding: 14, gap: 6 },
  productTitle: {
    fontSize: 15,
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
    fontSize: 10,
    fontWeight: "700" as const,
    color: c.muted,
  },
  tagSuccess: {
    backgroundColor: c.softMint,
    borderColor: c.green + "33",
  },
  tagSuccessText: {
    fontSize: 10,
    fontWeight: "800" as const,
    color: c.green,
  },
  tagBrand: {
    backgroundColor: c.blueSoft,
    borderColor: c.blue + "33",
  },
  tagBrandText: {
    fontSize: 10,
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
    fontSize: 13,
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
    fontSize: 13,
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
    fontSize: 15,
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
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500" as const,
    color: c.muted,
  },

  rfqBanner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.softOrange,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.market + "40",
  },
  rfqBannerTitle: {
    fontSize: 13.5,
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
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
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
    fontSize: 10,
    fontWeight: "800" as const,
    textTransform: "capitalize" as const,
  },
  statusTextOpen: { color: c.green },
  statusTextOther: { color: c.muted },
  rfqCat: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: "600" as const,
    color: c.muted,
  },
  rfqTitle: {
    marginTop: 8,
    fontSize: 15,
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
  rfqQuotes: {
    marginTop: 10,
    fontSize: 11.5,
    fontWeight: "600" as const,
    color: c.muted,
  },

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
    fontSize: 13.5,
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
