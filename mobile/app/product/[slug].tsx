/**
 * Product detail — web ProductDetail parity for mobile.
 * Hero gallery · buy box · specifications · seller · reviews · related.
 * "Request quote" opens the product enquiry (create_product_enquiry RPC).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { shareIconFor } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import { sharePayload, shareUrls } from "@/lib/share-links";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import Shop from "reicon-react-native/icons/Shop";
import { Avatar } from "@/components/avatar";
import {
  GlassHeader,
  GlassHeaderAction,
  glassHeaderHeight,
} from "@/components/glass-header";
import { EnquirySheet } from "@/components/enquiry-sheet";
import {
  fetchProductDetail,
  fetchRelatedProducts,
  productPath,
  type MarketProduct,
  type MarketProductDetail,
} from "@/lib/marketplace";
import { ensureDmConversation } from "@/lib/chat";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo } from "@/lib/feedback";

export default function ProductDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const market = colors.market;

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();

  /* A product link outlives the switch — shares, notifications and the back stack all still point here. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.products) return;
    if (router.canGoBack()) router.back();
    else router.replace("/marketplace" as never);
  }, [surfaces.ready, surfaces.products]);
  const userId = session?.user?.id ?? null;
  const H = glassHeaderHeight(insets.top);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });

  // Related products need the product first, so this stays two waves — but a
  // revisit paints from cache rather than re-running both behind a spinner.
  const {
    data: detail,
    loading,
    refresh: load,
  } = useCached(
    slug ? key("product", String(slug)) : null,
    async () => {
      const res = await fetchProductDetail(String(slug));
      const rel = res.product
        ? await fetchRelatedProducts({
            businessId: res.product.businessId,
            excludeId: res.product.id,
            limit: 6,
          })
        : [];
      return { product: res.product, related: rel };
    },
    { ttl: 60_000 },
  );
  const product = detail?.product ?? null;
  const related = detail?.related ?? [];
  const [activeMedia, setActiveMedia] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);

  // Reset the gallery when the product changes.
  useEffect(() => {
    setActiveMedia(0);
  }, [slug]);

  const isOwn = !!(userId && product?.sellerOwnerId && userId === product.sellerOwnerId);

  const specs = product?.specs ?? [];
  const imageUrls = product?.imageUrls ?? [];

  const ratingLabel = useMemo(() => {
    if (!product) return "New";
    return product.rating > 0 ? product.rating.toFixed(1) : "New";
  }, [product]);

  async function shareProduct() {
    if (!product) return;
    try {
      await Share.share(
        sharePayload({
          title: product.title,
          lines: [
            product.title,
            `${product.price}${product.unit ? ` · ${product.unit}` : ""}`,
            product.seller ? `by ${product.seller}` : null,
          ],
          url: shareUrls.product(product.slug || product.id),
        }),
      );
    } catch {
      /* cancelled */
    }
  }

  async function messageSeller() {
    if (!product) return;
    if (!userId) {
      toastInfo("Sign in required", "Sign in to message the seller.");
      return;
    }
    if (!product.sellerOwnerId || !/^[0-9a-f-]{36}$/i.test(product.sellerOwnerId)) {
      toastInfo("Seller unavailable", "This seller can’t be messaged yet.");
      return;
    }
    if (product.sellerOwnerId === userId) {
      router.push("/(tabs)/messages" as never);
      return;
    }
    setChatBusy(true);
    const res = await ensureDmConversation(product.sellerOwnerId);
    setChatBusy(false);
    if (res.error || !res.conversationId) {
      toastError("Couldn’t open chat", res.error);
      return;
    }
    router.push(`/chat/${res.conversationId}` as never);
  }

  function visitBusiness() {
    if (!product) return;
    const key = product.businessSlug || product.businessId;
    if (!key) {
      toastInfo("Business unavailable", "This seller has no public page yet.");
      return;
    }
    router.push(`/business/${encodeURIComponent(key)}` as never);
  }

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: H }]}>
          <ActivityIndicator color={market} size="large" />
          <Text style={s.loadingText}>Loading product…</Text>
        </View>
        <GlassHeader title="Product" icon={Shop} tint="amber" />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { paddingTop: H }]}>
          <Ionicons name="cube-outline" size={40} color={colors.muted} />
          <Text style={s.emptyTitle}>Product not found</Text>
          <Touchable onPress={() => backOr("/marketplace")} style={[s.primaryBtn, { backgroundColor: market }]}>
            <Text style={s.primaryBtnText}>Go back</Text>
          </Touchable>
        </View>
        <GlassHeader title="Product" icon={Shop} tint="amber" />
      </View>
    );
  }

  const heroUrl = imageUrls[activeMedia] ?? imageUrls[0];
  const metaLine = [product.unit, product.moq].filter(Boolean).join(" · ");

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 120 + insets.bottom }}
      >
        {/* Gallery */}
        <Touchable
          style={s.stage}
          onPress={() => imageUrls.length > 0 && setViewerOpen(true)}
          disabled={imageUrls.length === 0}
        >
          {heroUrl ? (
            <Image source={{ uri: heroUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={["#FEF3C7", "#FDE68A", "#FBBF24"]}
              style={StyleSheet.absoluteFill}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            />
          )}
          {!heroUrl ? (
            <View style={s.noPhoto}>
              <Ionicons name="cube" size={34} color={colors.muted} style={{ opacity: 0.6 }} />
              <Text style={s.noPhotoText}>No photos yet</Text>
            </View>
          ) : null}
          {imageUrls.length > 1 ? (
            <View style={s.countBadge}>
              <Ionicons name="images-outline" size={11} color="#fff" />
              <Text style={s.countBadgeText}>
                {activeMedia + 1} / {imageUrls.length}
              </Text>
            </View>
          ) : null}
        </Touchable>

        {imageUrls.length > 1 ? (
          <FlatList
            data={imageUrls}
            keyExtractor={(u, i) => `${u}-${i}`}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.thumbRow}
            renderItem={({ item, index }) => (
              <Touchable
                onPress={() => setActiveMedia(index)}
                style={[s.thumb, index === activeMedia && { borderColor: market, borderWidth: 2 }]}
              >
                <Image source={{ uri: item }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Touchable>
            )}
          />
        ) : null}

        {/* Buy box */}
        <View style={s.buyBox}>
          <View style={s.chipRow}>
            {product.sellerVerified !== false ? (
              <View style={[s.chip, s.chipBrand]}>
                <Ionicons name="shield-checkmark" size={11} color={colors.blue} />
                <Text style={[s.chipText, { color: colors.blue }]}>Verified supplier</Text>
              </View>
            ) : null}
            {product.city ? (
              <View style={s.chip}>
                <Ionicons name="location-outline" size={11} color={colors.muted} />
                <Text style={s.chipText}>{product.city}</Text>
              </View>
            ) : null}
            {product.featured ? (
              <View style={[s.chip, s.chipMarket]}>
                <Text style={[s.chipText, { color: market }]}>Featured</Text>
              </View>
            ) : null}
          </View>

          <Text style={s.title}>{product.title}</Text>

          <View style={s.priceRow}>
            <Text style={s.price}>{product.price}</Text>
            {metaLine ? <Text style={s.priceMeta}>{metaLine}</Text> : null}
          </View>

          <View style={s.statRow}>
            <View style={s.statItem}>
              <Ionicons name="star" size={13} color={colors.gold} />
              <Text style={s.statStrong}>{ratingLabel}</Text>
            </View>
            {product.response ? (
              <View style={s.statItem}>
                <Ionicons name="time-outline" size={13} color={colors.muted} />
                <Text style={s.statMuted}>Replies {product.response}</Text>
              </View>
            ) : null}
          </View>

          {product.description ? (
            <Text style={s.desc} numberOfLines={4}>
              {product.description}
            </Text>
          ) : null}

          <View style={s.ctaCol}>
            {isOwn ? (
              <Touchable style={[s.primaryCta, { backgroundColor: market }]} onPress={visitBusiness}>
                <Ionicons name="briefcase-outline" size={17} color="#fff" />
                <Text style={s.primaryCtaText}>Manage in business</Text>
              </Touchable>
            ) : (
              <Touchable style={[s.primaryCta, { backgroundColor: market }]} onPress={() => setEnquiryOpen(true)}>
                <Ionicons name="document-text-outline" size={17} color="#fff" />
                <Text style={s.primaryCtaText}>Request quote</Text>
              </Touchable>
            )}
            <View style={s.ctaSplit}>
              <Touchable style={s.softCta} onPress={() => void messageSeller()} disabled={chatBusy}>
                <Ionicons name="chatbubble-outline" size={16} color={colors.text} />
                <Text style={s.softCtaText}>{chatBusy ? "Opening…" : "Chat"}</Text>
              </Touchable>
              <Touchable style={s.softCta} onPress={visitBusiness}>
                <Ionicons name="storefront-outline" size={16} color={colors.text} />
                <Text style={s.softCtaText}>Business</Text>
              </Touchable>
            </View>
          </View>

          {/* Seller strip */}
          <Touchable style={s.sellerStrip} onPress={visitBusiness}>
            <Avatar name={product.seller} uri={product.sellerLogoUrl} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={s.sellerNameRow}>
                <Text style={s.sellerName} numberOfLines={1}>
                  {product.seller}
                </Text>
                {product.sellerVerified !== false ? (
                  <Ionicons name="checkmark-circle" size={14} color={colors.blue} />
                ) : null}
              </View>
              <Text style={s.sellerMeta} numberOfLines={1}>
                {[product.sellerCategory, product.city].filter(Boolean).join(" · ") || "Business on Unikbiz"}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Touchable>
        </View>

        {/* Specifications */}
        {specs.length > 0 ? (
          <View style={s.panel}>
            <Text style={s.panelTitle}>Specifications</Text>
            <View style={s.specList}>
              {specs.map((sp, i) => (
                <View key={`${sp.key}-${i}`} style={[s.specRow, i === specs.length - 1 && { borderBottomWidth: 0 }]}>
                  <Text style={s.specKey}>{sp.key}</Text>
                  <Text style={s.specVal}>{sp.value}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Seller panel */}
        <View style={s.panel}>
          <View style={s.panelHead}>
            <Text style={s.panelTitle}>Seller</Text>
            {product.sellerRating != null && product.sellerRating > 0 ? (
              <View style={s.trustPill}>
                <Ionicons name="shield-checkmark" size={11} color={colors.green} />
                <Text style={s.trustText}>Trust {Math.round(product.sellerRating * 20)}</Text>
              </View>
            ) : null}
          </View>
          <View style={s.sellerBig}>
            <Avatar name={product.seller} uri={product.sellerLogoUrl} size={52} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={s.sellerNameRow}>
                <Text style={s.sellerBigName} numberOfLines={1}>
                  {product.seller}
                </Text>
                {product.sellerVerified !== false ? (
                  <Ionicons name="checkmark-circle" size={15} color={colors.blue} />
                ) : null}
              </View>
              <Text style={s.sellerMeta} numberOfLines={1}>
                {[product.sellerCategory, product.city].filter(Boolean).join(" · ") || "Verified catalogue on Unikbiz"}
              </Text>
            </View>
          </View>
          <View style={s.sellerActions}>
            <Touchable style={s.outlineBtn} onPress={visitBusiness}>
              <Text style={s.outlineBtnText}>Visit business</Text>
            </Touchable>
            <Touchable
              style={[s.filledBtn, { backgroundColor: colors.blue }]}
              onPress={() => void messageSeller()}
              disabled={chatBusy}
            >
              <Text style={s.filledBtnText}>Message seller</Text>
            </Touchable>
          </View>
        </View>

        {/* Reviews */}
        <View style={s.panel}>
          <View style={s.panelHead}>
            <Text style={s.panelTitle}>Reviews</Text>
            <View style={s.statItem}>
              <Ionicons name="star" size={13} color={colors.gold} />
              <Text style={s.statStrong}>{product.rating > 0 ? product.rating.toFixed(1) : "—"}</Text>
            </View>
          </View>
          <View style={s.emptyReviews}>
            <Ionicons name="star-outline" size={22} color={colors.muted} />
            <Text style={s.emptyReviewsText}>
              No marketplace reviews yet. Buyers rate after deals — scores update this product automatically.
            </Text>
          </View>
        </View>

        {/* Related */}
        {related.length > 0 ? (
          <View style={s.relatedBlock}>
            <View style={s.relatedHead}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.panelTitle}>Related products</Text>
                <Text style={s.relatedSub}>More from similar suppliers</Text>
              </View>
              <Touchable onPress={() => router.push("/marketplace" as never)} hitSlop={8}>
                <Text style={[s.browseAll, { color: market }]}>Browse all</Text>
              </Touchable>
            </View>
            <FlatList
              data={related}
              keyExtractor={(p) => p.id}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.relatedRow}
              renderItem={({ item }) => (
                <RelatedCard
                  product={item}
                  onPress={() => router.push(productPath(item) as never)}
                />
              )}
            />
          </View>
        ) : null}
      </Animated.ScrollView>

      <GlassHeader
        title={product.title}
        subtitle={[product.seller, product.city].filter(Boolean).join(" · ")}
        icon={Shop}
        tint="amber"
        scrollY={scrollY}
        actions={
          <GlassHeaderAction icon={shareIconFor("entity")} label="Share product" onPress={() => void shareProduct()} />
        }
      />

      {/* Sticky enquiry bar */}
      {!isOwn ? (
        <View style={[s.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.stickyPrice} numberOfLines={1}>
              {product.price}
            </Text>
            <Text style={s.stickyMeta} numberOfLines={1}>
              {metaLine || `by ${product.seller}`}
            </Text>
          </View>
          <Touchable style={[s.stickyCta, { backgroundColor: market }]} onPress={() => setEnquiryOpen(true)}>
            <Text style={s.stickyCtaText}>Request quote</Text>
          </Touchable>
        </View>
      ) : null}

      {/* Enquiry sheet — "open product enquiry" */}
      {enquiryOpen ? (
        <EnquirySheet
          visible
          onClose={() => setEnquiryOpen(false)}
          productId={product.id}
          productTitle={product.title}
          sellerName={[product.seller, product.city].filter(Boolean).join(" · ")}
        />
      ) : null}

      {/* Fullscreen gallery viewer */}
      <GalleryViewer
        visible={viewerOpen}
        images={imageUrls}
        index={activeMedia}
        onIndexChange={setActiveMedia}
        onClose={() => setViewerOpen(false)}
      />
    </View>
  );
}

function RelatedCard({
  product,
  onPress,
}: {
  product: MarketProduct;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable style={s.relCard} onPress={onPress}>
      <View style={s.relHero}>
        {product.imageUrl ? (
          <Image source={{ uri: product.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <LinearGradient
            colors={["#FEF3C7", "#FDE68A", "#FBBF24"]}
            style={StyleSheet.absoluteFill}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          />
        )}
      </View>
      <View style={s.relBody}>
        <Text style={s.relTitle} numberOfLines={2}>
          {product.title}
        </Text>
        <Text style={s.relPrice}>{product.price}</Text>
        <Text style={s.relSeller} numberOfLines={1}>
          {product.seller}
        </Text>
      </View>
    </Touchable>
  );
}

function GalleryViewer({
  visible,
  images,
  index,
  onIndexChange,
  onClose,
}: {
  visible: boolean;
  images: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!images.length) return null;
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={viewerStyles.backdrop}>
        <FlatList
          data={images}
          keyExtractor={(u, i) => `${u}-${i}`}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={Math.min(index, images.length - 1)}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) =>
            onIndexChange(Math.round(e.nativeEvent.contentOffset.x / width))
          }
          renderItem={({ item }) => (
            <View style={{ width, flex: 1, alignItems: "center", justifyContent: "center" }}>
              <Image
                source={{ uri: item }}
                style={{ width, height: "80%" }}
                contentFit="contain"
              />
            </View>
          )}
        />
        <Touchable
          onPress={onClose}
          style={[viewerStyles.close, { top: insets.top + 8 }]}
          hitSlop={10}
        >
          <Ionicons name="close" size={26} color="#fff" />
        </Touchable>
        <View style={[viewerStyles.counter, { bottom: insets.bottom + 16 }]}>
          <Text style={viewerStyles.counterText}>
            {Math.min(index + 1, images.length)} / {images.length}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const viewerStyles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.94)" },
  close: {
    position: "absolute",
    right: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  counter: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  counterText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  loadingText: { color: c.muted, fontWeight: "600", marginTop: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: c.text },
  primaryBtn: { marginTop: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12 },
  primaryBtnText: { color: "#fff", fontWeight: "800" },

  stage: {
    height: 300,
    backgroundColor: c.softGold,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  noPhoto: { alignItems: "center", gap: 8 },
  noPhotoText: { fontSize: 12, fontWeight: "700", color: c.muted },
  countBadge: {
    position: "absolute",
    bottom: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  countBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  thumbRow: { gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  thumb: {
    width: 60,
    height: 60,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },

  buyBox: {
    marginHorizontal: 14,
    marginTop: 2,
    padding: 16,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 12,
    boxShadow: shadow(0, 4, 14, "#000", 0.06),
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: c.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  chipBrand: { backgroundColor: c.blueSoft, borderColor: c.blue + "33" },
  chipMarket: { backgroundColor: c.softGold, borderColor: c.market + "33" },
  chipText: { fontSize: 11, fontWeight: "800", color: c.muted },
  title: { fontSize: 20, fontWeight: "900", color: c.text, letterSpacing: -0.4, lineHeight: 26 },
  priceRow: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 8 },
  price: { fontSize: 22, fontWeight: "900", color: c.text, letterSpacing: -0.5 },
  priceMeta: { fontSize: 14, fontWeight: "600", color: c.muted },
  statRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  statItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  statStrong: { fontSize: 14, fontWeight: "800", color: c.text },
  statMuted: { fontSize: 12, fontWeight: "600", color: c.muted },
  desc: { fontSize: 14, lineHeight: 21, fontWeight: "500", color: c.muted },

  ctaCol: { gap: 8 },
  primaryCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 14,
    borderRadius: 14,
    minHeight: 48,
  },
  primaryCtaText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  ctaSplit: { flexDirection: "row", gap: 8 },
  softCta: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: c.card2,
    minHeight: 42,
  },
  softCtaText: { color: c.text, fontSize: 14, fontWeight: "800" },

  sellerStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  sellerName: { fontSize: 14, fontWeight: "800", color: c.text, flexShrink: 1 },
  sellerMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: c.muted },

  panel: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 16,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  panelTitle: { fontSize: 14, fontWeight: "800", color: c.text, letterSpacing: -0.2 },

  specList: { marginTop: 10 },
  specRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  specKey: { fontSize: 14, fontWeight: "600", color: c.muted, flexShrink: 1 },
  specVal: { fontSize: 14, fontWeight: "800", color: c.text, textAlign: "right", flexShrink: 1 },

  trustPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.softMint,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  trustText: { fontSize: 11, fontWeight: "800", color: c.green },
  sellerBig: { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 12 },
  sellerBigName: { fontSize: 14, fontWeight: "800", color: c.text, flexShrink: 1 },
  sellerActions: { marginTop: 14, flexDirection: "row", gap: 8 },
  outlineBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.borderStrong,
    backgroundColor: c.bg,
  },
  outlineBtnText: { fontSize: 14, fontWeight: "800", color: c.text },
  filledBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
  },
  filledBtnText: { fontSize: 14, fontWeight: "800", color: "#fff" },

  emptyReviews: {
    marginTop: 12,
    alignItems: "center",
    gap: 8,
    paddingVertical: 18,
    paddingHorizontal: 12,
  },
  emptyReviewsText: {
    fontSize: 14,
    fontWeight: "500",
    color: c.muted,
    textAlign: "center",
    lineHeight: 19,
  },

  relatedBlock: { marginTop: 16, paddingBottom: 4 },
  relatedHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  relatedSub: { marginTop: 2, fontSize: 12, fontWeight: "500", color: c.muted },
  browseAll: { fontSize: 12, fontWeight: "800" },
  relatedRow: { gap: 12, paddingHorizontal: 14 },
  relCard: {
    width: 160,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  relHero: { height: 100, backgroundColor: c.softGold },
  relBody: { padding: 11, gap: 3 },
  relTitle: { fontSize: 14, fontWeight: "800", color: c.text, lineHeight: 19 },
  relPrice: { fontSize: 14, fontWeight: "900", color: c.text },
  relSeller: { fontSize: 11, fontWeight: "600", color: c.muted },

  stickyBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    backgroundColor: c.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
    boxShadow: shadow(0, -4, 12, "#0F172A", 0.08),
  },
  stickyPrice: { fontSize: 16, fontWeight: "900", color: c.text },
  stickyMeta: { marginTop: 2, fontSize: 12, fontWeight: "600", color: c.muted },
  stickyCta: { paddingHorizontal: 22, paddingVertical: 13, borderRadius: 14 },
  stickyCtaText: { color: "#fff", fontWeight: "900", fontSize: 14 },
}));
