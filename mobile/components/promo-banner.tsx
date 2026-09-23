import { useEffect, useState } from "react";
import {
  Dimensions,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { ArrowRight } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { haptic } from "@/lib/haptics";
import { useMemberLevel } from "@/lib/use-member-level";
import {
  activeBannersFor,
  fetchFeedPromo,
  isExternalHref,
  SHOWCASE_BANNER,
  toMobilePath,
  type FeedBanner,
  type FeedPromoConfig,
} from "@/lib/feed-promo";

const { width: SCREEN_W } = Dimensions.get("window");

/**
 * Fixed promo strip / multi-banner slider — same 160px / 3:1 art as the web banner.
 * Filters dynamically by platform (Mobile App) and user journey level (UBM, BOSS, MSGB, SIP).
 */
export function PromoBanner({
  placement,
  inset = 16,
}: {
  placement: "home" | "events" | "directory" | "learning";
  inset?: number;
}) {
  const [config, setConfig] = useState<FeedPromoConfig | null>(null);
  const userLevel = useMemberLevel();

  useEffect(() => {
    let alive = true;
    void fetchFeedPromo().then((cfg) => {
      if (alive) setConfig(cfg);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!config) return null;

  const banners = activeBannersFor(config, {
    placement,
    platform: "mobileApp",
    userLevel,
  });

  if (banners.length === 0) return null;

  if (banners.length === 1) {
    return (
      <View style={{ paddingHorizontal: inset, paddingTop: placement === "home" ? 10 : 4, paddingBottom: 10 }}>
        <PromoBannerFace banner={banners[0]} />
      </View>
    );
  }

  // Multi-banner horizontal carousel
  return (
    <MultiBannerCarousel banners={banners} inset={inset} placement={placement} />
  );
}

function MultiBannerCarousel({
  banners,
  inset,
  placement,
}: {
  banners: FeedBanner[];
  inset: number;
  placement: "home" | "events" | "directory" | "learning";
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const cardWidth = SCREEN_W - inset * 2;

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / cardWidth);
    if (idx !== activeIdx && idx >= 0 && idx < banners.length) {
      setActiveIdx(idx);
    }
  }

  return (
    <View style={{ paddingTop: placement === "home" ? 10 : 4, paddingBottom: 10 }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingHorizontal: inset }}
        decelerationRate="fast"
        snapToInterval={cardWidth}
      >
        {banners.map((banner, i) => (
          <View key={banner.id || i} style={{ width: cardWidth }}>
            <PromoBannerFace banner={banner} />
          </View>
        ))}
      </ScrollView>

      {/* Pagination Dots */}
      <View style={styles.dotRow}>
        {banners.map((_, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              i === activeIdx ? styles.dotActive : styles.dotInactive,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function PromoBannerFace({ banner }: { banner: FeedBanner }) {
  const asImage = banner.mode === "image" && !!banner.imageUrl.trim();
  const showOverlay = banner.mode === "design" || !!banner.overlay;

  function open() {
    const href = banner.href?.trim();
    if (!href) return;
    haptic("light");
    if (isExternalHref(href)) {
      void Linking.openURL(href);
      return;
    }
    router.push(toMobilePath(href) as never);
  }

  return (
    <Touchable
      onPress={open}
      style={styles.wrap}
      accessibilityRole="link"
      accessibilityLabel={banner.title || banner.ctaLabel || "Open promotion"}
    >
      {asImage ? (
        <>
          <Image
            source={{ uri: banner.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={180}
          />
          {showOverlay ? (
            <>
              <LinearGradient
                colors={["rgba(0,0,0,0.65)", "rgba(0,0,0,0.25)", "transparent"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0.8, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.copy}>
                {banner.title ? (
                  <Text style={styles.title} numberOfLines={2}>
                    {banner.title}
                  </Text>
                ) : null}
                {banner.subtitle ? (
                  <Text style={styles.sub} numberOfLines={2}>
                    {banner.subtitle}
                  </Text>
                ) : null}
              </View>
              {banner.ctaLabel ? (
                <View style={styles.cta}>
                  <Text style={styles.ctaText}>{banner.ctaLabel}</Text>
                  <ArrowRight size={13} color="#0B1626" strokeWidth={2.4} />
                </View>
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <>
          <LinearGradient
            colors={[banner.gradientFrom || "#14406E", banner.gradientTo || "#06101C"]}
            start={{ x: 0, y: 0.2 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          {banner.imageUrl ? (
            <Image
              source={{ uri: banner.imageUrl }}
              style={[StyleSheet.absoluteFill, { opacity: 0.32 }]}
              contentFit="cover"
            />
          ) : null}
          <View style={styles.copy}>
            {banner.title ? (
              <Text style={styles.title} numberOfLines={2}>
                {banner.title}
              </Text>
            ) : null}
            {banner.subtitle ? (
              <Text style={styles.sub} numberOfLines={2}>
                {banner.subtitle}
              </Text>
            ) : null}
          </View>
          {banner.ctaLabel ? (
            <View style={styles.cta}>
              <Text style={styles.ctaText}>{banner.ctaLabel}</Text>
              <ArrowRight size={13} color="#0B1626" strokeWidth={2.4} />
            </View>
          ) : null}
        </>
      )}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    /* Was `height: SHOWCASE_BANNER.h` on a full-width row, which made the
       rendered aspect depend on the phone rather than on the 1500x500 the
       upload hint asks for. See the web renderer and SHOWCASE_BANNER. */
    aspectRatio: SHOWCASE_BANNER.aspect,
    minHeight: SHOWCASE_BANNER.minH,
    maxHeight: SHOWCASE_BANNER.maxH,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
  },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
    lineHeight: 22,
  },
  sub: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  ctaText: { color: "#0B1626", fontSize: 12, fontWeight: "700" },
  dotRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 8,
  },
  dot: {
    height: 4,
    borderRadius: 2,
  },
  dotActive: {
    width: 16,
    backgroundColor: "#3B82F6",
  },
  dotInactive: {
    width: 5,
    backgroundColor: "rgba(150,150,150,0.35)",
  },
});
