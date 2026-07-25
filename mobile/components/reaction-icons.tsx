/**
 * Reaction glyphs, split by surface — the split is the whole point.
 *
 * PICKING a reaction uses emoji: the tray and picker draw them at 22px on a
 * neutral or lightly-tinted background, where a full-colour glyph is expressive
 * and perfectly legible. Those are untouched.
 *
 * VIEWING who reacted uses monochrome shapes, because the summary draws small
 * discs filled with each reaction's own colour, and a coloured emoji on a
 * same-hue disc has no contrast — a red heart on red simply disappears. Monochrome
 * ink can be set to whatever the background needs:
 *
 *   ReactionChip   white glyph on the solid colour disc  (small, stacked)
 *   ReactionBadge  coloured glyph on a 12% wash of it    (larger, single)
 *   ReactionGlyph  bare shape in any ink                 (inline, beside a label)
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

/**
 * Monochrome stand-ins for the emoji, per reaction.
 *
 * Emoji are full-colour glyphs, which is why they cannot sit on a solid disc of
 * their own hue — see ReactionChip. These single-colour shapes take the ink colour
 * they are given, so contrast is controllable at any size.
 */
const GLYPH: Record<ReactionKind, keyof typeof MaterialCommunityIcons.glyphMap> = {
  like: "thumb-up",
  celebrate: "party-popper",
  support: "heart",
  insightful: "lightbulb-on",
  interested: "star-four-points",
};

/**
 * Stacked summary chip — coloured disc with a WHITE monochrome glyph.
 *
 * This previously drew the reaction's emoji on a disc filled with that reaction's
 * own colour, which destroys the glyph:
 *
 *   Love        red ❤️  on #E11D48 red     → invisible
 *   Celebrate   🎉      on #D97706 amber   → muddy
 *   Insightful  yellow 💡 on #0891B2 cyan  → poor
 *   Curious     yellow ✨ on #7C3AED violet → poor
 *   Like        👍      on #2563EB blue    → only one that worked, by accident
 *
 * A white glyph clears 3:1 against all five brand colours (measured: 3.19:1 for
 * amber up to 5.70:1 for violet), so every reaction reads at a glance in light and
 * dark mode alike. This is the same reason Facebook uses white symbols on its
 * reaction discs rather than the emoji.
 *
 * Default size is 20, not 15: at 15 with a 1.5px ring the inner area was 12px and
 * the emoji rendered at 8.25px — small enough to be a coloured smudge rather than
 * a symbol.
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
        // Ring is the surface colour behind the stack, so overlapping discs stay
        // visually separate instead of merging into one blob.
        borderWidth: 1.5,
        borderColor: ringColor,
        marginLeft,
        zIndex,
      }}
    >
      <MaterialCommunityIcons
        name={GLYPH[kind] ?? GLYPH.like}
        size={Math.round(size * 0.58)}
        color="#FFFFFF"
      />
    </View>
  );
}

/** The monochrome shape for a reaction, in whatever ink the caller needs. */
export function ReactionGlyph({
  kind,
  size = 14,
  color,
}: {
  kind: ReactionKind;
  size?: number;
  color: string;
}) {
  return (
    <MaterialCommunityIcons name={GLYPH[kind] ?? GLYPH.like} size={size} color={color} />
  );
}

/**
 * Single tinted chip — coloured glyph on a low-alpha wash of the same hue.
 *
 * The inverse treatment to ReactionChip and for the same reason: on a 10%-alpha
 * background a white glyph would vanish, so the ink carries the colour instead.
 * Used where one reaction is shown at a larger size (the who-reacted list).
 */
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
      <MaterialCommunityIcons
        name={GLYPH[kind] ?? GLYPH.like}
        size={Math.round(size * 0.5)}
        color={m.color}
      />
    </View>
  );
}
