/**
 * Presentation pieces shared by the own-profile tab and the other-member
 * profile screen, so both read as one system.
 *
 * 2026-10 refinement (after the 1.6.3 review): the cover is a true 3:1 band
 * (the profile_cover preset, 1500×500) instead of a tall washed-out block, the
 * avatar has a solid ring with a camera badge that is never clipped, and stats
 * are one quiet row. Brand fills come from useVivid("blue") so every surface
 * shares the single light brand gradient defined in components/ui/premium.tsx.
 * Pure RN + expo-linear-gradient + reanimated — identical on Android and iOS.
 */
import { useEffect, type ReactNode } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  cancelAnimation,
} from "react-native-reanimated";
import { useTheme } from "@/providers/theme-provider";
import { BrandFill, useBrandGradient, type Vivid } from "@/components/ui/premium";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { Camera } from "@/components/ui/app-icon";

/** Vivid gradient stops for a cover with no photo (kept for business screens). */
export function useCoverStops(): [string, string, string] {
  const [a, b] = useBrandGradient();
  return [a, b, b];
}

/** Gradient ring that wraps the avatar (kept for business screens). */
export function AvatarGlow({
  children,
  tone = "violet",
  pad = 3,
  radius = 60,
}: {
  children: ReactNode;
  tone?: Vivid;
  pad?: number;
  radius?: number;
}) {
  const { colors } = useTheme();
  void tone; // one brand treatment everywhere; tone kept for call-site compatibility
  const [a, b] = useBrandGradient();
  return (
    <LinearGradient
      colors={[a, b]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[st.glow, { borderRadius: radius, padding: pad }]}
    >
      <View style={{ borderRadius: radius, padding: 2, backgroundColor: colors.card as string }}>
        {children}
      </View>
    </LinearGradient>
  );
}

/**
 * The one brand fill used on the profile (primary buttons, empty cover):
 * the shared light brand gradient from premium.tsx, never a hand-rolled navy.
 */
export function BrandSurface({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <BrandFill radius={0} style={style}>
      {children}
    </BrandFill>
  );
}

/**
 * Visible cover height for a 3:1 cover. `topInset` is added on top so the
 * photo runs under the glass header while the part below it is still a true
 * 3:1 band — what you crop in the editor is what the profile shows.
 */
export function useCoverHeight(topInset = 0): number {
  const { width } = useWindowDimensions();
  return Math.round(width / 3) + topInset;
}

/** Profile cover: the photo, or the brand fill, with a light scrim under the header. */
export function ProfileCover({ uri, topInset = 0 }: { uri?: string | null; topInset?: number }) {
  const { colors } = useTheme();
  const h = useCoverHeight(topInset);
  return (
    <View style={{ height: h, backgroundColor: colors.blue as string, overflow: "hidden" }}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : (
        <BrandSurface style={StyleSheet.absoluteFill} />
      )}
      {topInset > 0 ? (
        <LinearGradient
          colors={["rgba(0,0,0,0.28)", "rgba(0,0,0,0)"]}
          style={[st.scrim, { height: topInset + 12 }]}
          pointerEvents="none"
        />
      ) : null}
    </View>
  );
}

/**
 * Avatar with a solid card-coloured ring that overlaps the cover. The camera
 * badge sits outside every clipping view but inside the wrapper's bounds, so
 * it is never cut off.
 */
export function ProfileAvatar({
  name,
  uri,
  size = 92,
  onPress,
  busy,
  label = "Change profile photo",
}: {
  name: string;
  uri?: string | null;
  size?: number;
  onPress?: () => void;
  busy?: boolean;
  label?: string;
}) {
  const { colors } = useTheme();
  const ring = 4;
  const outer = size + ring * 2;
  const body = (
    <View style={{ width: outer, height: outer }}>
      <View
        style={[
          st.ring,
          { width: outer, height: outer, borderRadius: outer / 2, padding: ring, backgroundColor: colors.card as string },
        ]}
      >
        <Avatar name={name} uri={uri} size={size} />
      </View>
      {onPress ? (
        <View style={[st.camBadge, { backgroundColor: colors.blue as string, borderColor: colors.card as string }]}>
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Camera size={14} color="#FFFFFF" strokeWidth={2.2} />
          )}
        </View>
      ) : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Touchable onPress={onPress} disabled={busy} scaleTo={0.96} accessibilityLabel={label}>
      {body}
    </Touchable>
  );
}

/** One quiet stat row — numbers first, hairline dividers, optional tap. */
export function ProfileStatRow({
  items,
  surface = "bg",
}: {
  items: { label: string; value: number | string; onPress?: () => void }[];
  /** Fill — "bg" inside a card, "card" when it sits on the page. */
  surface?: "bg" | "card";
}) {
  const { colors } = useTheme();
  return (
    <View style={[st.statRow, { borderColor: colors.hairline as string, backgroundColor: colors[surface] as string }]}>
      {items.map((it, i) => {
        const inner = (
          <>
            <Text style={[st.statValue, { color: colors.text as string }]} numberOfLines={1}>
              {it.value}
            </Text>
            <Text style={[st.statLabel, { color: colors.muted as string }]} numberOfLines={1}>
              {it.label}
            </Text>
          </>
        );
        return (
          <View key={it.label} style={st.statCellWrap}>
            {i > 0 ? <View style={[st.statDivider, { backgroundColor: colors.hairline as string }]} /> : null}
            {it.onPress ? (
              <Touchable
                onPress={it.onPress}
                haptics="selection"
                scaleTo={0.97}
                style={st.statCell}
                accessibilityLabel={`${it.value} ${it.label}`}
              >
                {inner}
              </Touchable>
            ) : (
              <View style={st.statCell}>{inner}</View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Pulsing placeholder block. */
export function SkeletonBlock({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const o = useSharedValue(0.5);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
    return () => cancelAnimation(o);
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[{ backgroundColor: colors.border as string, borderRadius: 10 }, style, anim]} />
  );
}

/** Whole-profile skeleton: cover, avatar, name lines, stat row, cards. */
export function ProfileSkeleton({ coverHeight }: { coverHeight: number }) {
  const { colors } = useTheme();
  return (
    <View>
      <SkeletonBlock style={{ height: coverHeight, borderRadius: 0 }} />
      <View style={{ paddingHorizontal: 16, marginTop: -46, gap: 12 }}>
        <View
          style={{
            width: 100,
            height: 100,
            borderRadius: 50,
            borderWidth: 4,
            borderColor: colors.bg as string,
            backgroundColor: colors.border as string,
          }}
        />
        <SkeletonBlock style={{ width: "55%", height: 22 }} />
        <SkeletonBlock style={{ width: "35%", height: 14 }} />
        <SkeletonBlock style={{ width: "80%", height: 14 }} />
        <SkeletonBlock style={{ height: 60, borderRadius: 16, marginTop: 4 }} />
        <SkeletonBlock style={{ height: 40, borderRadius: 12 }} />
        <SkeletonBlock style={{ height: 110, borderRadius: 20 }} />
      </View>
    </View>
  );
}

/** Horizontal strip of premium stat tiles (kept for business screens). */
export function StatStrip({ children }: { children: ReactNode }) {
  return <View style={st.strip}>{children}</View>;
}

const st = StyleSheet.create({
  glow: {
    shadowColor: "#0B1626",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
  },
  ring: {
    shadowColor: "#0B1626",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  strip: { flexDirection: "row", gap: 10, marginTop: 14 },
  scrim: { position: "absolute", left: 0, right: 0, top: 0 },
  camBadge: {
    position: "absolute",
    right: 2,
    bottom: 4,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  statRow: {
    flexDirection: "row",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    marginTop: 16,
  },
  statCellWrap: { flex: 1, flexDirection: "row", alignItems: "stretch" },
  statDivider: { width: StyleSheet.hairlineWidth, marginVertical: 2 },
  statCell: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  statValue: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  statLabel: { marginTop: 2, fontSize: 12, fontWeight: "600" },
});
