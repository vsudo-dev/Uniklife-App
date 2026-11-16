/**
 * A club's identity header — always present, never scrolled away.
 *
 * THE PROBLEM THIS SOLVES
 *
 * The club screen used to put the cover, avatar, name and meta inside the page
 * scroller, and hide the whole top bar on scroll-down. Two frames in, you were
 * looking at an unlabelled list: no cover, no name, no way back to the other
 * panes without scrolling to the top first. That is what made the screen read as
 * bare — not a shortage of content, but the loss of the thing the content
 * belongs to.
 *
 * So the club's identity is a fixture. It starts expanded — cover, avatar, name,
 * the meta line, the actions — and as you scroll it condenses into a compact bar
 * carrying a small avatar and the name, with the pane switch pinned underneath
 * the whole way. You are never more than a glance from knowing which club you
 * are in, and never more than one tap from any of its five panes.
 *
 * HOW THE COLLAPSE IS BUILT
 *
 * Transforms only, no animated height. The hero and the pane switch ride one
 * stack that translates up by at most `collapseDistance`, which is exactly the
 * distance that leaves the switch sitting directly under the compact bar. The
 * hero's last (topInset + BAR) pixels are still on screen at full collapse —
 * they sit BEHIND the compact bar, which is opaque by then, so nothing shows
 * through. Animating a real height instead would re-layout every frame and drag
 * the pane's list along with it.
 *
 * The compact bar is a separate layer above the stack, transparent at rest so
 * the cover reads edge to edge, opaque by the time the hero is gone. Its avatar
 * and name fade in only over the last third of the travel, so they arrive as the
 * big ones leave rather than crossfading against them the whole way.
 *
 * The height is COMPUTED, not measured. `clubHeaderHeight()` derives it from the
 * same constants used below, so the panes can pad themselves correctly on the
 * very first frame — measuring would mean laying out at the wrong offset once
 * and jumping.
 */
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import {
  CheckCircle2,
  MessageSquare,
  UserPlus,
  HelpCircle,
  Share2,
  MoreHorizontal,
  ChevronLeft,
} from "@/components/ui/app-icon";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import {
  CommunitySegment,
  CLUB_SEGMENT_HEIGHT,
  type ClubTabId,
} from "@/components/community-segment";
import { createThemedStyles } from "@/lib/themed-styles";
import { monogram, tileColors } from "@/lib/community-face";
import { useTheme } from "@/providers/theme-provider";
import { useGoBack } from "@/providers/back-provider";
import { onColor } from "@/lib/color";
import { shadow } from "@/lib/shadow";
import { FONT, LINE, TEXT, TYPE } from "@/lib/design";

/* ---- Geometry ------------------------------------------------------------ */

/** The ink the app already uses on its gold Paid / Owner chips. */
const PAID_INK = "#8A6A1F";

const BAR = 54;
const COVER = 148;
const AV = 72;
const AV_SMALL = 30;
const AV_OVERLAP = 28;

/**
 * Everything below the cover, summed once so the panes and the collapse maths
 * agree with the layout instead of approximating it.
 *
 *   avatar below the cover   AV - AV_OVERLAP  = 44
 *   gap                                       = 10
 *   name row                                  = 26
 *   gap                                       =  6
 *   meta row                                  = 20
 *   gap + actions                        12 + 40
 *   bottom padding                            = 14
 *                                              --- 172
 */
const BODY = AV - AV_OVERLAP + 10 + 26 + 6 + 20 + 12 + 40 + 14;
/** A two-line blurb, when the club has one. */
const BLURB = 8 + 38;

/** Total sticky height — panes pad their scrollers by exactly this. */
export function clubHeaderHeight(topInset: number, hasBlurb: boolean) {
  return (
    Math.max(topInset, 0) + COVER + BODY + (hasBlurb ? BLURB : 0) + CLUB_SEGMENT_HEIGHT
  );
}

export function CommunityHeader({
  name,
  coverUrl,
  avatarUrl,
  verified,
  membership,
  isOwner,
  isMember,
  memberCount,
  location,
  category,
  blurb,
  scrollY,
  active,
  onTabChange,
  progress,
  counts,
  joining,
  translate,
  onJoin,
  onChat,
  onShare,
  onMore,
}: {
  name: string;
  coverUrl?: string;
  avatarUrl?: string;
  verified?: boolean;
  membership: string;
  isOwner: boolean;
  isMember: boolean;
  memberCount: number;
  location?: string;
  category?: string;
  blurb?: string;
  scrollY: SharedValue<number>;
  active: ClubTabId;
  onTabChange: (id: ClubTabId) => void;
  progress?: SharedValue<number>;
  counts?: Partial<Record<ClubTabId, number>>;
  joining?: boolean;
  /** The screen's `t`, so this header's own copy is translated like the rest. */
  translate?: (s: string) => string;
  onJoin: () => void;
  onChat: () => void;
  onShare: () => void;
  onMore: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();

  const topPad = Math.max(insets.top, 0);
  const hasBlurb = !!blurb;
  const heroH = topPad + COVER + BODY + (hasBlurb ? BLURB : 0);
  /* Stop the stack exactly where the pane switch meets the compact bar. */
  const collapse = Math.max(1, heroH - (topPad + BAR));

  /**
   * Chrome is the platform's, not the club's.
   *
   * This header first tinted its primary action, its Paid chip and its coverless
   * fallback with `community.accent`. Community accents are seeded per club right
   * around the hue circle, so opening three clubs gave three differently coloured
   * primary buttons, most of them in hues the app's palette never uses. A club
   * says which club it is through its cover and its avatar — those are genuinely
   * its own. The controls stay brand blue so they mean the same thing here as
   * everywhere else in the app.
   */
  const ink = onColor(colors.blue);
  const tr = translate ?? ((v: string) => v);
  /*
   * A club with no cover gets its own colour, not a grey box — the same
   * stable-hue gradient + monogram the hub tiles use, so the club is the same
   * place on the list and on its own page.
   */
  const [c0, c1] = tileColors(name, isDark);

  const stackStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: -interpolate(
          scrollY.value,
          [0, collapse],
          [0, collapse],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  /* The cover drifts at half speed while it is on screen. Parallax here is not
     decoration — it is the cue that the header is a surface being pushed away
     rather than content that happens to be scrolling. */
  const coverStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: interpolate(
          scrollY.value,
          [0, collapse],
          [0, collapse * 0.5],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  /* Everything below the cover leaves before the cover does, so the hero empties
     out rather than sliding away as one slab. */
  const bodyStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [0, collapse * 0.55],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  const barFill = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [collapse * 0.45, collapse],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));

  /* Arrives over the last third, as the big avatar and name are leaving. */
  const barIdentity = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [collapse * 0.66, collapse],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));

  const metaBits = [
    `${memberCount.toLocaleString("en-IN")} ${tr(memberCount === 1 ? "member" : "members")}`,
    location || null,
    category || membership,
  ].filter(Boolean) as string[];

  return (
    <>
      {/* ---- Hero + pane switch, one translating stack ---- */}
      <Animated.View style={[s.stack, stackStyle]}>
        <View style={[s.coverWrap, { height: topPad + COVER }]}>
          {coverUrl ? (
            <Animated.View style={[StyleSheet.absoluteFill, coverStyle]}>
              <Image
                source={{ uri: coverUrl }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={160}
                cachePolicy="memory-disk"
                recyclingKey={coverUrl}
              />
            </Animated.View>
          ) : (
            /* No cover is not an empty box — the club's own colour stands in, so
               a club without a photo still arrives as somewhere specific. */
            <Animated.View style={[StyleSheet.absoluteFill, coverStyle]}>
              <LinearGradient
                colors={[c0, c1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={s.coverOrb} />
              <View style={s.coverMonoWrap} pointerEvents="none">
                <Text style={s.coverMono}>{monogram(name)}</Text>
              </View>
            </Animated.View>
          )}
          {/* Grounds the avatar and keeps the back button legible on a bright
              photo, without dimming the whole image. */}
          <LinearGradient
            colors={["rgba(0,0,0,0.28)", "rgba(0,0,0,0)", "rgba(0,0,0,0.20)"]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </View>

        <Animated.View style={[s.body, bodyStyle]}>
          <View style={s.avatarRow}>
            <View style={[s.avatarRing, { borderColor: colors.bg }]}>
              <Avatar name={name} uri={avatarUrl} size={AV} />
            </View>
          </View>

          <View style={s.nameRow}>
            <Text style={s.name} numberOfLines={1}>
              {name}
            </Text>
            {verified ? (
              <View style={[s.chip, { backgroundColor: colors.softBlue }]}>
                <CheckCircle2 size={11} color={colors.blue} strokeWidth={2.2} />
                <Text style={[s.chipText, { color: colors.blue }]}>{tr("Official")}</Text>
              </View>
            ) : null}
            {membership === "Paid" ? (
              <View style={[s.chip, { backgroundColor: colors.softGold }]}>
                <Text style={[s.chipText, { color: PAID_INK }]}>{tr("Paid")}</Text>
              </View>
            ) : null}
            {isOwner ? (
              <View style={[s.chip, { backgroundColor: colors.card2 }]}>
                <Text style={[s.chipText, { color: colors.muted }]}>{tr("Owner")}</Text>
              </View>
            ) : null}
          </View>

          <Text style={s.meta} numberOfLines={1}>
            {metaBits.join("  ·  ")}
          </Text>

          {hasBlurb ? (
            <Text style={s.blurb} numberOfLines={2}>
              {blurb}
            </Text>
          ) : null}

          <View style={s.ctaRow}>
            {isMember ? (
              <Touchable
                onPress={onChat}
                haptics="medium"
                scaleTo={0.96}
                style={[s.primary, { backgroundColor: colors.blue }]}
                accessibilityLabel={tr("Open group chat")}
              >
                <MessageSquare size={15} color={ink} strokeWidth={2.2} />
                <Text style={[s.primaryText, { color: ink }]}>{tr("Chat")}</Text>
              </Touchable>
            ) : (
              <Touchable
                onPress={onJoin}
                haptics="success"
                scaleTo={0.96}
                disabled={joining}
                style={[s.primary, { backgroundColor: colors.blue }]}
                accessibilityLabel={`${tr("Join club")}: ${name}`}
              >
                <UserPlus size={15} color={ink} strokeWidth={2.2} />
                <Text style={[s.primaryText, { color: ink }]}>
                  {joining ? tr("Joining…") : tr("Join club")}
                </Text>
              </Touchable>
            )}
            <Touchable
              onPress={onShare}
              style={s.iconBtn}
              accessibilityLabel={tr("Share this club")}
            >
              <Share2 size={16} color={colors.text} strokeWidth={2} />
            </Touchable>
          </View>
        </Animated.View>

        <View style={[s.switchWrap, { backgroundColor: colors.bg }]}>
          <CommunitySegment
            active={active}
            onChange={onTabChange}
            progress={progress}
            counts={counts}
            translate={translate}
          />
        </View>
      </Animated.View>

      {/* ---- Compact bar, painted over the stack ---- */}
      <View style={[s.bar, { height: topPad + BAR, paddingTop: topPad }]}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            s.barFill,
            { backgroundColor: colors.bg, borderBottomColor: colors.border },
            barFill,
          ]}
        />
        <BarButton onPress={goBack} label={tr("Go back")}>
          <ChevronLeft size={22} color={colors.text as string} weight="Outline" />
        </BarButton>

        <Animated.View style={[s.barIdentity, barIdentity]}>
          <Avatar name={name} uri={avatarUrl} size={AV_SMALL} />
          <Text style={s.barName} numberOfLines={1}>
            {name}
          </Text>
        </Animated.View>

        <BarButton onPress={onMore} label={tr("More options")}>
          <MoreHorizontal size={19} color={colors.text} strokeWidth={2.2} />
        </BarButton>
      </View>
    </>
  );
}

/**
 * A bar button that reads on a photo and on the page alike.
 *
 * At rest these sit on the cover, where a bare glyph disappears against a light
 * image; once collapsed they sit on the page, where a dark disc would look
 * stuck on. The translucent disc works on both, which is why it is always there
 * rather than fading in with the bar.
 */
function BarButton({
  onPress,
  label,
  children,
}: {
  onPress: () => void;
  label: string;
  children: ReactNode;
}) {
  const s = useStyles();
  return (
    <Touchable
      onPress={onPress}
      haptics="selection"
      hitSlop={10}
      scaleTo={0.86}
      style={s.barBtn}
      accessibilityLabel={label}
    >
      {children}
    </Touchable>
  );
}

const useStyles = createThemedStyles((c) => ({
  stack: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  coverWrap: {
    overflow: "hidden" as const,
    backgroundColor: c.card2,
  },
  coverOrb: {
    position: "absolute" as const,
    top: -70,
    right: -50,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  coverMonoWrap: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  coverMono: {
    color: "rgba(255,255,255,0.92)",
    fontSize: 44,
    fontWeight: "800" as const,
    letterSpacing: 2,
  },
  body: {
    paddingHorizontal: 16,
    backgroundColor: c.bg,
  },
  avatarRow: {
    marginTop: -AV_OVERLAP,
    flexDirection: "row" as const,
  },
  avatarRing: {
    borderRadius: 999,
    borderWidth: 3,
    /* The ring is the page colour, so the avatar reads as sitting ON the page
       rather than punched out of the cover. */
  },
  nameRow: {
    marginTop: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    height: 26,
  },
  name: {
    ...TEXT.title,
    fontFamily: FONT.bold,
    color: c.text,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  chip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 7,
  },
  chipText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700" as const,
    letterSpacing: 0.3,
  },
  meta: {
    marginTop: 6,
    height: 20,
    ...TEXT.body,
    color: c.muted,
  },
  blurb: {
    marginTop: 8,
    fontSize: TYPE.body,
    lineHeight: 19,
    color: c.muted,
    height: 38,
  },
  ctaRow: {
    marginTop: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    height: 40,
  },
  primary: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    height: 40,
    flex: 1,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderCurve: "continuous" as const,
  },
  primaryText: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontWeight: "600" as const,
  },
  secondary: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  secondaryText: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontWeight: "500" as const,
    color: c.text,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 999,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  switchWrap: {
    /* Opaque: the pane's own rows scroll under this strip, and a translucent
       switch over moving text is unreadable. */
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  bar: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    zIndex: 3,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 10,
    gap: 8,
  },
  barFill: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  barBtn: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.chromeVeil,
  },
  barIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  barName: {
    ...TEXT.emphasis,
    color: c.text,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
}));
