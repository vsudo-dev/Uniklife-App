import { useSurfaces } from "@/lib/surfaces";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { Touchable } from "@/components/ui/press";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon, Sparkles, ArrowRight } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useTheme } from "@/providers/theme-provider";
import { useMemberLevel } from "@/lib/use-member-level";
import type { AppColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import {
  enabledFlipCards,
  fetchFeedPromo,
  isExternalHref,
  isSurfaceEnabled,
  SHOWCASE_CARD,
  toMobilePath,
  type FeedFlipCard,
  type FeedPromoConfig,
  type FlipLinkKind,
} from "@/lib/feed-promo";

const H_PAD = 16;
const CARD_W = SHOWCASE_CARD.w;
const CARD_H = SHOWCASE_CARD.h;
const GAP = SHOWCASE_CARD.gap;

const KIND_ICON: Record<FlipLinkKind, string> = {
  page: "apps",
  blog: "book-open",
  video: "play",
  event: "calendar",
  community: "people",
  learning: "school",
  external: "open-outline",
};

function openCard(card: FeedFlipCard) {
  const href = card.href?.trim();
  if (!href) return;
  haptic("light");
  if (isExternalHref(href)) {
    void Linking.openURL(href);
    return;
  }
  router.push(toMobilePath(href) as never);
}

/**
 * Home-feed showcase rail. Reads the same `system_settings.feed_promo` config
 * the web app + admin use, so edits in Admin → Feed showcase appear here too.
 * Renders nothing unless the admin has it enabled for the "mobileApp" surface
 * and at least one card is on.
 */
export function FeedFlipRail() {
  const { colors, isDark } = useTheme();
  const userLevel = useMemberLevel();
  const communitiesOn = useSurfaces().communities;

  const [config, setConfig] = useState<FeedPromoConfig | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const cfg = await fetchFeedPromo();
      if (active) setConfig(cfg);
    })();
    return () => {
      active = false;
    };
  }, []);

  const cards = useMemo(
    () =>
      (config ? enabledFlipCards(config, { userLevel }) : []).filter(
        // Communities is opt-in (lib/surfaces.ts): drop cards that open it.
        (c) => communitiesOn || !/^\/(community|communities)(\/|\?|$)/i.test(toMobilePath(c.href ?? "")),
      ),
    [config, userLevel, communitiesOn],
  );

  const cardW = CARD_W;
  const cardH = CARD_H;
  const step = cardW + GAP;

  const styles = useMemo(
    () => makeStyles(colors, cardW, cardH),
    [colors, cardW, cardH],
  );

  // one card flipped at a time (auto-flip or tap)
  const [flippedId, setFlippedId] = useState<string | null>(null);

  const listRef = useRef<FlatList<FeedFlipCard>>(null);
  const indexRef = useRef(0);
  const dirRef = useRef<1 | -1>(1);
  const interactingRef = useRef(false);

  const onToggle = useCallback((id: string) => {
    haptic("selection");
    setFlippedId((cur) => (cur === id ? null : id));
  }, []);

  // Gentle ping-pong auto-advance through the (attractive) front faces.
  useEffect(() => {
    if (!config || cards.length <= 1 || config.autoplayMs <= 0) return;
    const period = Math.max(2600, config.autoplayMs);
    const id = setInterval(() => {
      if (interactingRef.current) return;
      let next = indexRef.current + dirRef.current;
      if (next >= cards.length) {
        dirRef.current = -1;
        next = indexRef.current - 1;
      } else if (next < 0) {
        dirRef.current = 1;
        next = indexRef.current + 1;
      }
      indexRef.current = next;
      listRef.current?.scrollToOffset({ offset: next * step, animated: true });
    }, period);
    return () => clearInterval(id);
  }, [config, cards, step]);

  // One-time "tap to flip" teaser: briefly reveal the first card's back, then
  // close it — teaches the gesture without leaving users on the plainer back.
  useEffect(() => {
    if (!config || !config.autoFlip || cards.length === 0) return;
    /* Teach the gesture on a card that HAS a back — a plain-image card
       would just sit there while the timer "flipped" it. */
    const first = cards.find((c) => c.overlay);
    if (!first) return;
    const open = setTimeout(() => {
      if (!interactingRef.current) setFlippedId(first.id);
    }, 1100);
    const close = setTimeout(() => {
      setFlippedId((cur) => (cur === first.id ? null : cur));
    }, 2700);
    return () => {
      clearTimeout(open);
      clearTimeout(close);
    };
  }, [config, cards]);

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const i = Math.max(
        0,
        Math.min(cards.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)),
      );
      if (i !== indexRef.current) {
        indexRef.current = i;
        // User-driven snap between showcase cards.
        if (interactingRef.current) haptic("segment");
      } else {
        indexRef.current = i;
      }
    },
    [cards.length, step],
  );

  if (!config || cards.length === 0) return null;
  if (!isSurfaceEnabled(config, "mobileApp")) return null;

  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <View style={styles.titleRow}>
          <Sparkles size={16} color={colors.blue} strokeWidth={2.2} />
          <Text style={styles.title}>Discover what&apos;s moving on Uniklife</Text>
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={cards}
        keyExtractor={(c) => c.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        snapToAlignment="start"
        contentContainerStyle={styles.row}
        onScrollBeginDrag={() => {
          interactingRef.current = true;
        }}
        onMomentumScrollEnd={(e) => {
          onScrollEnd(e);
          interactingRef.current = false;
        }}
        renderItem={({ item }) => (
          <FlipCard
            card={item}
            width={cardW}
            height={cardH}
            flipped={flippedId === item.id}
            onToggle={() => onToggle(item.id)}
            colors={colors}
            isDark={isDark}
            styles={styles}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ width: GAP }} />}
      />
    </View>
  );
}

function FlipCard({
  card,
  width,
  height,
  flipped,
  onToggle,
  colors,
  styles,
}: {
  card: FeedFlipCard;
  width: number;
  height: number;
  flipped: boolean;
  onToggle: () => void;
  colors: AppColors;
  isDark: boolean;
  styles: ReturnType<typeof makeStyles>;
}) {
  const spin = useSharedValue(flipped ? 180 : 0);

  useEffect(() => {
    spin.value = withTiming(flipped ? 180 : 0, {
      duration: 480,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [flipped, spin]);


  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${spin.value}deg` }],
    opacity: spin.value <= 90 ? 1 : 0,
  }));
  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${spin.value + 180}deg` }],
    opacity: spin.value <= 90 ? 0 : 1,
  }));

  /**
   * Overlay off: the artwork IS the card. Designed posters carry their own
   * typography, so the badge/title layer and the flip both step aside —
   * tapping opens the card's link directly, exactly what the back CTA does.
   */
  if (!card.overlay) {
    return (
      <Touchable
        onPress={() => openCard(card)}
        style={[styles.plainCard, { width, height }]}
        accessibilityRole="link"
        accessibilityLabel={card.title || "Open"}
      >
        {card.imageUrl ? (
          <Image
            source={{ uri: card.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <LinearGradient
            colors={[card.accent, "#0B0B0F"]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
      </Touchable>
    );
  }

  const icon = KIND_ICON[card.linkKind] ?? "apps";
  const accentDark = "#0B0B0F";

  return (
    <Touchable
      onPress={onToggle}
      style={{ width, height }}
      accessibilityRole="button"
      accessibilityLabel={flipped ? `${card.title}, showing details` : `Flip ${card.title}`}
    >
      {/* FRONT */}
      <Animated.View style={[styles.face, frontStyle]}>
        {card.imageUrl ? (
          <Image
            source={{ uri: card.imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
          />
        ) : null}
        <LinearGradient
          colors={
            card.imageUrl
              ? ["rgba(9,9,11,0.12)", "rgba(9,9,11,0.82)"]
              : [card.accent, accentDark]
          }
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.faceInner}>
          <View style={styles.frontTop}>
            <View style={[styles.badge, { shadowColor: card.accent }]}>
              <Text style={styles.badgeText}>{card.badge || card.linkKind}</Text>
            </View>
            <View style={styles.iconChip}>
              <AppIcon name={icon} size={16} color="#fff" strokeWidth={2} />
            </View>
          </View>
          <View>
            <Text style={styles.frontTitle} numberOfLines={2}>
              {card.title}
            </Text>
            {card.subtitle ? (
              <Text style={styles.frontSub} numberOfLines={2}>
                {card.subtitle}
              </Text>
            ) : null}
            <Text style={styles.flipHint}>TAP TO FLIP</Text>
          </View>
        </View>
      </Animated.View>

      {/* BACK */}
      <Animated.View style={[styles.face, styles.back, backStyle]}>
        <View style={[styles.accentBar, { backgroundColor: card.accent }]} />
        <Text style={styles.backTitle} numberOfLines={2}>
          {card.title}
        </Text>
        <Text style={styles.backText} numberOfLines={5}>
          {card.backText}
        </Text>
        <Touchable
          onPress={() => openCard(card)}
          style={[styles.cta, { backgroundColor: card.accent }]}
          accessibilityRole="button"
          accessibilityLabel={card.ctaLabel}
        >
          <Text style={styles.ctaText}>{card.ctaLabel}</Text>
          <ArrowRight size={15} color="#fff" strokeWidth={2.4} />
        </Touchable>
      </Animated.View>
    </Touchable>
  );
}

function makeStyles(colors: AppColors, cardW: number, cardH: number) {
  return sheet({
    block: {
      backgroundColor: colors.card,
      paddingTop: 14,
      paddingBottom: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.hairline,
    },
    head: { paddingHorizontal: H_PAD, marginBottom: 12 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 7 },
    title: {
      fontSize: 16,
      fontWeight: "800",
      color: colors.text,
      letterSpacing: -0.3,
      flexShrink: 1,
    },
    row: { paddingHorizontal: H_PAD },

    face: {
      position: "absolute",
      top: 0,
      left: 0,
      width: cardW,
      height: cardH,
      borderRadius: 20,
      overflow: "hidden",
      backfaceVisibility: "hidden",
      boxShadow: "0 8px 22px rgba(9,9,11,0.16)",
    },
    /* The layer-off card is the ROOT of its list slot, so it must stay in
       flow — `face` is position:absolute for the two stacked flip faces, and
       borrowing it here collapsed the card's width and let neighbours overlap
       it. Same visual chrome, no positioning. */
    plainCard: {
      width: cardW,
      height: cardH,
      borderRadius: 20,
      overflow: "hidden",
      boxShadow: "0 8px 22px rgba(9,9,11,0.16)",
    },
    faceInner: {
      flex: 1,
      padding: 16,
      justifyContent: "space-between",
    },
    frontTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
    },
    badge: {
      backgroundColor: "rgba(0,0,0,0.38)",
      borderRadius: 999,
      paddingHorizontal: 9,
      paddingVertical: 3,
      shadowOpacity: 0.5,
      shadowRadius: 3,
    },
    badgeText: {
      color: "#fff",
      fontSize: 9,
      fontWeight: "900",
      letterSpacing: 1,
    },
    iconChip: {
      width: 32,
      height: 32,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(255,255,255,0.18)",
    },
    frontTitle: {
      color: "#fff",
      fontSize: 20,
      fontWeight: "900",
      letterSpacing: -0.4,
      lineHeight: 27,
    },
    frontSub: {
      color: "rgba(255,255,255,0.82)",
      fontSize: 12,
      fontWeight: "600",
      marginTop: 4,
    },
    flipHint: {
      color: "rgba(255,255,255,0.55)",
      fontSize: 9.5,
      fontWeight: "800",
      letterSpacing: 1,
      marginTop: 12,
    },

    back: {
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 16,
      justifyContent: "flex-start",
    },
    accentBar: { width: 40, height: 4, borderRadius: 999, marginBottom: 12 },
    backTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "900",
      letterSpacing: -0.2,
    },
    backText: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: "500",
      marginTop: 8,
      flex: 1,
    },
    cta: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      borderRadius: 13,
      paddingVertical: 12,
    },
    ctaText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  });
}
