/**
 * Modern reaction glyphs — MaterialCommunityIcons thumb-up (LinkedIn density)
 * + emoji for rich reactions. Avoids stock Ionicons “old default” look.
 */
import { Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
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

/** Feed action react control — filled brand thumb when liked, emoji for others. */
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
    <MaterialCommunityIcons
      name={active ? "thumb-up" : "thumb-up-outline"}
      size={size}
      color={active ? META.like.color : mutedColor}
    />
  );
}

export function reactionColor(kind: ReactionKind | null | undefined, fallback: string): string {
  if (!kind) return fallback;
  return META[kind]?.color ?? fallback;
}

/** Stacked summary chip — colored disc + tiny emoji (web ReactionSummary). */
export function ReactionChip({
  kind,
  size = 15,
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
      <Text style={{ fontSize: size * 0.55, lineHeight: size * 0.7, marginTop: -0.5 }}>
        {m.emoji}
      </Text>
    </View>
  );
}
