/**
 * Modern Reaction glyphs (Google / Meta Facebook / X standard).
 * High-precision vector silhouettes for monochrome chip badges and reaction actions.
 */
import { Text, View } from "react-native";
import { ThumbsUp, PartyPopper, Heart, Lightbulb, Sparkles } from "@/components/ui/app-icon";
import type { ReactionKind } from "@/lib/types";
import { REACTION_UI } from "@/lib/reactions";

const META = Object.fromEntries(REACTION_UI.map((r) => [r.id, r])) as Record<
  ReactionKind,
  (typeof REACTION_UI)[number]
>;

type Props = {
  /** Currently selected reaction, or null when idle */
  kind?: ReactionKind | null;
  size?: number;
  mutedColor: string;
};

/** Feed action react control — modern stroke or active filled thumb when liked. */
export function ReactGlyph({ kind, size = 19, mutedColor }: Props) {
  if (kind && kind !== "like") {
    const emoji = META[kind]?.emoji ?? "✨";
    return (
      <Text style={{ fontSize: size - 1, lineHeight: size + 2, includeFontPadding: false }}>
        {emoji}
      </Text>
    );
  }

  const active = kind === "like";
  return (
    <ThumbsUp
      size={size}
      color={active ? META.like.color : mutedColor}
      fill={active ? META.like.color : "none"}
      strokeWidth={2}
    />
  );
}

export function reactionColor(kind: ReactionKind | null | undefined, fallback: string): string {
  if (!kind) return fallback;
  return META[kind]?.color ?? fallback;
}

function RenderReactionIcon({ kind, size, color }: { kind: ReactionKind; size: number; color: string }) {
  switch (kind) {
    case "celebrate":
      return <PartyPopper size={size} color={color} strokeWidth={2.2} />;
    case "support":
      return <Heart size={size} color={color} fill={color} strokeWidth={1.8} />;
    case "insightful":
      return <Lightbulb size={size} color={color} strokeWidth={2.2} />;
    case "interested":
      return <Sparkles size={size} color={color} strokeWidth={2.2} />;
    case "like":
    default:
      return <ThumbsUp size={size} color={color} fill={color} strokeWidth={1.8} />;
  }
}

/**
 * Stacked summary chip — coloured disc with a WHITE modern vector glyph.
 */
export function ReactionChip({
  kind,
  size = 20,
  ringColor,
  zIndex = 1,
  marginLeft = 0,
}: {
  kind: ReactionKind;
  size?: number;
  ringColor: string;
  zIndex?: number;
  marginLeft?: number;
}) {
  const m = META[kind] ?? META.like;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: m.color,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: ringColor,
        marginLeft,
        zIndex,
      }}
    >
      <RenderReactionIcon kind={kind} size={Math.round(size * 0.58)} color="#FFFFFF" />
    </View>
  );
}

/** The monochrome vector shape for a reaction. */
export function ReactionGlyph({
  kind,
  size = 14,
  color,
}: {
  kind: ReactionKind;
  size?: number;
  color: string;
}) {
  return <RenderReactionIcon kind={kind} size={size} color={color} />;
}

/** Single tinted chip badge. */
export function ReactionBadge({
  kind,
  size = 34,
}: {
  kind: ReactionKind;
  size?: number;
}) {
  const m = META[kind] ?? META.like;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `${m.color}1F`,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <RenderReactionIcon kind={kind} size={Math.round(size * 0.5)} color={m.color} />
    </View>
  );
}
