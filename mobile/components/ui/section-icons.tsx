/**
 * Section icons — Reicon (Filled), drawn with react-native-svg.
 *
 * These are the doors out of Explore, and the job of the icon is to let
 * someone find the one they want without reading the label. So each is a
 * concrete object rather than an abstract mark — a trophy, a graduation cap, a
 * calendar — and each sits on its own colour.
 *
 * Hues are chosen twice, once per theme, then lifted with readableOn against
 * the card they sit on. Navy-on-black was how every chip in this app vanished;
 * the dark values here already clear 4.5:1 on the Lights Out card.
 *
 * Filled weight throughout: at 22–26px on a phone, outline icons of this
 * density lose their interior detail and every one of them collapses into the
 * same grey smudge.
 */
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  Bullhorn,
  CalendarDays,
  GraduationCap,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from "reicon-react-native";
import { AppIcon } from "@/components/ui/app-icon";
import { alpha, mix, onColor, readableOn } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";

export type SectionIconId =
  | "directory"
  | "community"
  | "events"
  | "ai"
  | "learning"
  | "leaderboard"
  | "affiliate"
  | "channels";

type Props = { size?: number; color: string };

/*
 * Every glyph is a real Reicon (Filled) — no hand-drawn paths — so Explore
 * draws from the same family as the drawer and the tab bar. Directory is the
 * storefront everywhere (drawer, tab bar, Explore); Affiliate is the wallet
 * everywhere.
 */

export function DirectoryIcon({ size = 24, color }: Props) {
  return <AppIcon name="storefront-outline" weight="filled" size={size} color={color} />;
}

export function CommunityIcon({ size = 24, color }: Props) {
  return <Users size={size} color={color} weight="Filled" />;
}

export function EventsIcon({ size = 24, color }: Props) {
  return <CalendarDays size={size} color={color} weight="Filled" />;
}

export function AiIcon({ size = 24, color }: Props) {
  return <Sparkles size={size} color={color} weight="Filled" />;
}

export function LearningIcon({ size = 24, color }: Props) {
  return <GraduationCap size={size} color={color} weight="Filled" />;
}

export function LeaderboardIcon({ size = 24, color }: Props) {
  return <Trophy size={size} color={color} weight="Filled" />;
}

export function AffiliateIcon({ size = 24, color }: Props) {
  return <Wallet size={size} color={color} weight="Filled" />;
}

export function ChannelsIcon({ size = 24, color }: Props) {
  return <Bullhorn size={size} color={color} weight="Filled" />;
}

export const SECTION_ICONS: Record<
  SectionIconId,
  (p: Props) => React.ReactElement
> = {
  directory: DirectoryIcon,
  community: CommunityIcon,
  events: EventsIcon,
  ai: AiIcon,
  learning: LearningIcon,
  leaderboard: LeaderboardIcon,
  affiliate: AffiliateIcon,
  channels: ChannelsIcon,
};

/**
 * Per-section hues. Light values are picked against a white card; dark values
 * against the Lights Out card (#16181C). `exploreHue` still runs them through
 * readableOn so a future surface change cannot make them vanish.
 */
const HUES: Record<SectionIconId, { light: string; dark: string }> = {
  directory: { light: "#1D4ED8", dark: "#60A5FA" },
  community: { light: "#047857", dark: "#34D399" },
  events: { light: "#BE185D", dark: "#F472B6" },
  ai: { light: "#6D28D9", dark: "#C4B5FD" },
  learning: { light: "#C2410C", dark: "#FB923C" },
  leaderboard: { light: "#B45309", dark: "#FBBF24" },
  affiliate: { light: "#0F766E", dark: "#2DD4BF" },
  /* Indigo: the free slot between Directory's blue and Unik AI's violet, and
     far enough from Community's green that the two conversational tiles do not
     read as one section split in half. */
  channels: { light: "#4338CA", dark: "#A5B4FC" },
};

export function exploreHue(
  id: SectionIconId,
  surface: string,
  isDark: boolean,
): { ink: string; well: string; fill: string; onFill: string } {
  const raw = isDark ? HUES[id].dark : HUES[id].light;
  const ink = readableOn(raw, surface, 4.5);
  return {
    ink,
    well: alpha(ink, isDark ? 0.2 : 0.12),
    fill: ink,
    onFill: onColor(ink),
  };
}

/** @deprecated Use exploreHue. Kept so older call sites compile. */
export function sectionTint(
  id: SectionIconId,
  colors: Record<string, string>,
): string {
  return exploreHue(id, colors.card || "#FFFFFF", false).ink;
}

/**
 * The badge.
 *
 * Rest: coloured glyph on a quiet tint of the same hue — you can tell
 * Directory from Learning by colour, not only by shape.
 * Pressed: the well fills with the hue and the glyph goes white, so a tap
 * reads as colour lighting up rather than the tile merely shrinking.
 */
export function SectionIconTile({
  id,
  size = 38,
  radius,
  pressed = false,
  variant = "soft",
}: {
  id: SectionIconId;
  size?: number;
  /** Defaults to a squircle. Pass size/2 for a circle. */
  radius?: number;
  /** Solid fill + white glyph. Drive this from press-in. */
  pressed?: boolean;
  /** "soft" (default): glyph on a quiet tint. "gradient": white glyph on a
      two-stop gradient of the section hue — the premium Explore tile look. */
  variant?: "soft" | "gradient";
}) {
  const { colors, isDark } = useTheme();
  const hue = exploreHue(id, colors.card, isDark);
  const Icon = SECTION_ICONS[id];
  const r = radius ?? Math.round(size * 0.32);
  if (variant === "gradient") {
    const raw = isDark ? HUES[id].dark : HUES[id].light;
    const deep = mix(raw, isDark ? "#000000" : "#0B1626", 0.28);
    return (
      <LinearGradient
        colors={pressed ? [deep, raw] : [raw, deep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          width: size,
          height: size,
          borderRadius: r,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 6px 14px ${alpha(raw, isDark ? 0.28 : 0.32)}`,
        }}
      >
        <Icon size={Math.round(size * 0.5)} color="#FFFFFF" />
      </LinearGradient>
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: r,
        borderCurve: "continuous",
        backgroundColor: pressed ? hue.fill : hue.well,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        size={Math.round(size * 0.52)}
        color={pressed ? hue.onFill : hue.ink}
      />
    </View>
  );
}
