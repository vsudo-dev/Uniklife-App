/**
 * Premium building blocks for the 2026-10 engagement redesign.
 *
 * The brand palette is unchanged; these lean on the `vivid*` accent pairs in
 * lib/theme.ts to give heroes, stats and feature tiles some energy. Every
 * screen in the redesign composes from here so the look stays one system on
 * Android and iOS alike (pure RN + expo-linear-gradient, no platform forks).
 */
import type { ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../providers/theme-provider";
import { FONT } from "../../lib/design";
import { Touchable } from "./press";
import { gradientFor } from "../../lib/color";

export type Vivid = "blue" | "violet" | "coral" | "mint" | "amber";

/** Gradient stops for a vivid accent, read from the live theme. */
export function useVivid(tone: Vivid): [string, string] {
  const { colors } = useTheme();
  // "blue" IS the brand fill — one treatment app-wide, tracking the live
  // (remote-configurable) brand colour.
  if (tone === "blue") return gradientFor(colors.blue);
  const c = colors as unknown as Record<string, string>;
  const key = `vivid${tone[0].toUpperCase()}${tone.slice(1)}`;
  return [c[key], c[`${key}End`]];
}

/** Stops of the one brand fill treatment (same pair as Btn primary). */
export function useBrandGradient(): [string, string] {
  const { colors } = useTheme();
  return gradientFor(colors.blue);
}

/**
 * The single brand surface: solid brand colour with a subtle diagonal sheen
 * and a faint top highlight. Use for primary CTAs, active chips and brand
 * hero cards so every "navy" spot looks identical.
 */
export function BrandFill({
  children,
  style,
  radius = 14,
}: {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const stops = useBrandGradient();
  return (
    <LinearGradient
      colors={stops}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ borderRadius: radius, overflow: "hidden" }, style]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.10)", "rgba(255,255,255,0)"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 0.6 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </LinearGradient>
  );
}

/** Rounded gradient panel — screen heroes, feature banners. */
export function GradientHero({
  tone = "blue",
  children,
  style,
  radius = 24,
}: {
  tone?: Vivid;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const stops = useVivid(tone);
  return (
    <LinearGradient
      colors={stops}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[{ borderRadius: radius, padding: 20, overflow: "hidden" }, style]}
    >
      {/* soft light orb for depth */}
      <View pointerEvents="none" style={[s.orb, { top: -60, right: -40 }]} />
      <View pointerEvents="none" style={[s.orb, { bottom: -80, left: -50, opacity: 0.08 }]} />
      {children}
    </LinearGradient>
  );
}

/** Small gradient circle holding an icon — feature identity in rows/tiles. */
export function GradientIcon({
  name,
  tone = "blue",
  size = 40,
}: {
  name: keyof typeof Ionicons.glyphMap;
  tone?: Vivid;
  size?: number;
}) {
  const stops = useVivid(tone);
  return (
    <LinearGradient
      colors={stops}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={name} size={size * 0.5} color="#FFFFFF" />
    </LinearGradient>
  );
}

/** Big number + label, used in stat strips on profile, events, LMS, affiliate. */
export function StatTile({
  value,
  label,
  tone,
  onPress,
}: {
  value: string | number;
  label: string;
  tone?: Vivid;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const stops = useVivid(tone ?? "blue");
  const body = (
    <View style={[s.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[s.statValue, { color: tone ? stops[0] : colors.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={[s.statLabel, { color: colors.muted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  return onPress ? (
    <Touchable onPress={onPress} accessibilityLabel={`${value} ${label}`} style={{ flex: 1 }}>
      {body}
    </Touchable>
  ) : (
    <View style={{ flex: 1 }}>{body}</View>
  );
}

/** Tinted pill label — status, category, "Live", "New". */
export function AccentChip({
  label,
  tone = "blue",
  icon,
  solid,
}: {
  label: string;
  tone?: Vivid;
  icon?: keyof typeof Ionicons.glyphMap;
  solid?: boolean;
}) {
  const [c] = useVivid(tone);
  const fg = solid ? "#FFFFFF" : c;
  return (
    <View style={[s.chip, { backgroundColor: solid ? c : `${c}1F` }]}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[s.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
}

/** Section heading with optional "See all" action. */
export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={s.head}>
      <Text style={[s.headTitle, { color: colors.text }]}>{title}</Text>
      {action && onAction ? (
        <Touchable onPress={onAction} accessibilityLabel={action}>
          <Text style={[s.headAction, { color: colors.blue }]}>{action}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

/** Elevated card with consistent radius, hairline and soft shadow on both OSes. */
export function PremiumCard({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, mode } = useTheme() as { colors: Record<string, string>; mode?: string };
  return (
    <View
      style={[
        s.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          shadowOpacity: mode === "dark" ? 0 : 0.06,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  orb: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "#FFFFFF",
    opacity: 0.12,
  },
  stat: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 2,
  },
  statValue: { fontFamily: FONT.bold, fontSize: 20, lineHeight: 26 },
  statLabel: { fontFamily: FONT.medium, fontSize: 12, lineHeight: 16 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  chipText: { fontFamily: FONT.semibold, fontSize: 12, lineHeight: 16 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  headTitle: { fontFamily: FONT.semibold, fontSize: 18, lineHeight: 24 },
  headAction: { fontFamily: FONT.medium, fontSize: 14, lineHeight: 20 },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    shadowColor: "#0B1626",
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
    elevation: 2,
  },
});
