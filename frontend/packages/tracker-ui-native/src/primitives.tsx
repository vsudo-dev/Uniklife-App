/**
 * The tracker's design system on the phone.
 *
 * THE DIRECTION
 *
 * A training log, the way a fitness app is one: a date and a ring, a week you
 * can scan, habit rows with the action on the row, and the coached week
 * directly under the week you picked. Streaks stay fire-orange and a finished
 * habit stays green — those are facts, not decoration.
 *
 * An earlier pass drew this as a Duolingo path (a mascot, a sine of giant day
 * nodes, the same habit twice as "up next"). It could not be scanned. Do not
 * put that path back.
 *
 * WHAT STAYS TOKEN-DRIVEN
 *
 * Surfaces, text and the brand colour come from the host theme — the app's
 * dark mode and the brand colour set in admin both flow through. Only the
 * SEMANTIC game colours are fixed: a streak is fire-orange and XP is gold on
 * every phone in the world, and a green tick means done. Those are not brand
 * decisions.
 *
 * `shade()` derives every "pressed base" from the colour above it, so a chunky
 * button in any colour is one prop, not two.
 */

import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import type { ThemeTokens } from "@uniklife/tracker-core";
import { useTrackerConfig } from "@uniklife/tracker-data";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, type ReactNode } from "react";

/* ------------------------------------------------------------------ colour */

/**
 * Game colours. Semantic, so they do not follow the brand.
 *
 * Left deliberately off-theme: see the direction note at the top of this file.
 * A streak is fire-orange and XP is gold on every phone in the world, and that
 * is not a brand decision. `docs/tracker-ux-redesign.md` proposes folding these
 * into the theme; that plan was built once and reversed, so do not re-apply it
 * without checking which direction is current.
 */
export const GAME = {
  fire: "#FF9600",
  gold: "#FFC800",
  green: "#58CC02",
  sky: "#1CB0F6",
  purple: "#CE82FF",
  pink: "#FF4B4B",
  lock: "#AFAFAF",
} as const;

export type GamePalette = Record<keyof typeof GAME, string>;

/**
 * Normalise a hex colour to six digits.
 *
 * `shade()` and `tint()` both used to match `^#?([0-9a-f]{6})$` and return the
 * input untouched on anything else. That is the right behaviour for a named or
 * `rgb()` colour, and the wrong one for `#fff`: `tint("#fff", 0.2)` handed back
 * an **opaque** `#fff` instead of a 20% wash, so a tint meant to sit behind an
 * icon would have covered it — silently, with no error and nothing in the tree
 * to suggest the colour was the problem. No token in the app is short-form
 * today, so this was latent rather than live; it is fixed here because the next
 * person to write `#fff` in a theme should not have to find this out.
 */
function hex6(input: string): string | null {
  const v = input.trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(v)) return v;
  if (/^[0-9a-f]{3}$/i.test(v)) return v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
  return null;
}

/** Darken a hex colour by mixing toward black. Non-hex input comes back as is. */
export function shade(hex: string, amount = 0.22): string {
  const m = hex6(hex);
  if (!m) return hex;
  const n = parseInt(m, 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - amount))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** A colour at an alpha, for tints behind icons and rows. */
export function tint(hex: string, alpha = 0.16): string {
  const m = hex6(hex);
  if (!m) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0");
  return `#${m}${a}`;
}

/* ------------------------------------------------------------------- icons */

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  sunrise: "sunny",
  footprints: "walk",
  droplet: "water",
  dumbbell: "barbell",
  "book-open": "book",
  "pen-line": "create",
  "smartphone-off": "phone-portrait",
  megaphone: "megaphone",
  "bar-chart": "bar-chart",
  "graduation-cap": "school",
};

export function HabitIcon({ name, color, size = 18 }: { name: string; color: string; size?: number }) {
  return <Ionicons name={ICONS[name] ?? "ellipse"} size={size} color={color} />;
}

export function useTheme(): ThemeTokens {
  return useTrackerConfig().theme;
}

/* ------------------------------------------------------------------- scale

   ONE type scale, ONE rhythm, ONE shape language.

   The audit in `docs/tracker-ux-redesign.md` §1 named the problem exactly:
   "800/900 everywhere, 12-32px mix", "gaps 10-22 mix", "radius 24, 3-5px
   bottom border". Four tabs each picked their own numbers, which is why the
   tracker reads as cramped and misaligned even where no single view is wrong —
   nothing lines up with anything else because there was no shared ruler.

   These are that ruler. Screens should reach for `TYPE`, `SPACE` and `RADIUS`
   rather than literals; a number that is not in here is a number that will
   drift.
--------------------------------------------------------------------------- */

/** Vertical and horizontal rhythm. Multiples of 4, and only these. */
export const SPACE = {
  /** Between tight siblings — icon and its label. */
  xs: 4,
  /** Inside a row: gap between an icon tile and its text. */
  sm: 8,
  /** The default gap inside a card. */
  md: 12,
  /** Card padding, and the gap between cards in a list. */
  lg: 16,
  /** Screen side padding. */
  screen: 20,
  /** Between one section and the next. Deliberately large: it is the only
      thing telling a reader that a new idea has started. */
  section: 28,
} as const;

/** Corner radii. Cards, controls, pills — nothing else. */
export const RADIUS = {
  /** Rows, inputs, small tiles. */
  sm: 12,
  /** Icon tiles and chips. */
  md: 14,
  /** Cards. */
  lg: 18,
  /** Pills and anything fully round. */
  pill: 999,
} as const;

/** Type. Weight is carried by size and colour, not by 800 on everything. */
export const TYPE = {
  /** Screen title. */
  title: { fontSize: 18, fontWeight: "600" },
  /** Card headline. */
  emphasis: { fontSize: 16, fontWeight: "600" },
  /** Body copy. */
  body: { fontSize: 14, fontWeight: "400" },
  /** A row's own title — lighter than a headline on purpose. */
  rowTitle: { fontSize: 14, fontWeight: "500" },
  /** The one big number on a screen. */
  figure: { fontSize: 28, fontWeight: "700" },
  /** Section eyebrow. */
  eyebrow: { fontSize: 12, fontWeight: "600", letterSpacing: 1.2 },
} as const;

/* ------------------------------------------------------------------ motion

   ONE entrance, everywhere.

   There were four recipes in five files — `i * 24` capped at 200 over 220ms,
   `i * 30` capped at 150 over 240ms, `index * 40` capped at 160 over 260ms,
   and a bare 300ms fade. Nobody can see a 20ms difference in isolation, but
   moving between tabs you feel that the app is not one thing, and the longest
   of them makes the last card in a list arrive a quarter-second after the
   first, which reads as jank rather than as polish.

   `STAGGER_STEP` x index, capped at `STAGGER_MAX` (120ms, the ceiling
   `docs/tracker-ux-redesign.md` §2 sets), over one duration.
--------------------------------------------------------------------------- */

const STAGGER_STEP = 28;
const STAGGER_MAX = 120;
const ENTER_MS = 240;

/**
 * The shared list entrance.
 *
 * Returns `undefined` when the device asks for reduced motion, which is what
 * Reanimated wants in order to skip the animation entirely — so every caller
 * gets the accessibility behaviour without remembering to.
 */
export function useEnter(): (index?: number) => ReturnType<typeof FadeInDown.delay> | undefined {
  const reduced = useReducedMotion();
  return (index = 0) =>
    reduced ? undefined : FadeInDown.delay(Math.min(index * STAGGER_STEP, STAGGER_MAX)).duration(ENTER_MS);
}

/* ------------------------------------------------------------------ styles */

export function useStyles() {
  const t = useTheme();
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: {
      paddingHorizontal: SPACE.screen,
      paddingTop: SPACE.md,
      paddingBottom: 72,
      gap: SPACE.section,
    },
    /* Hairline and a whisper of shadow, not a 2px outline. The old card had a
       2px border and a 4px bottom, which is what made every surface read as a
       toy brick and ate 6px of width on every nested card. */
    card: {
      backgroundColor: t.surface,
      borderRadius: RADIUS.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      padding: SPACE.lg,
      gap: SPACE.md,
      shadowColor: "#000",
      shadowOpacity: 0.06,
      shadowRadius: 2,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
    /* `minWidth: 0` is the fix for the squeeze: without it a long habit title
       or member name refuses to shrink and pushes whatever sits beside it off
       the right edge. Every row that holds text plus a trailing element wants
       this on the text side. */
    row: { flexDirection: "row", alignItems: "center", gap: SPACE.md },
    rowText: { flex: 1, minWidth: 0, gap: 2 },
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.md },
    title: { color: t.text, ...TYPE.title, lineHeight: 24, letterSpacing: -0.2 },
    h2: { color: t.text, ...TYPE.emphasis, lineHeight: 21 },
    label: { color: t.textMuted, ...TYPE.eyebrow, textTransform: "uppercase" },
    text: { color: t.text, ...TYPE.body, lineHeight: 20 },
    muted: { color: t.textMuted, ...TYPE.body, lineHeight: 19 },
    rowTitle: { color: t.text, ...TYPE.rowTitle, lineHeight: 19 },
    stat: { color: t.text, ...TYPE.figure, fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
    input: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      backgroundColor: t.bg,
      color: t.text,
      borderRadius: RADIUS.sm,
      paddingHorizontal: SPACE.md,
      paddingVertical: 11,
      ...TYPE.body,
    },
    habitRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: SPACE.md,
      paddingVertical: SPACE.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.border,
    },
    check: {
      width: 28,
      height: 28,
      borderRadius: RADIUS.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      alignItems: "center",
      justifyContent: "center",
    },
    checkOn: { backgroundColor: GAME.green, borderColor: GAME.green },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs },
    error: { color: t.danger, ...TYPE.body, fontWeight: "500" },
    empty: { padding: 32, alignItems: "center", gap: SPACE.sm },
  });
}

/* --------------------------------------------------------------- pressing */

/**
 * The chunky press. A solid block sitting on a darker base; pressing it drops
 * the block onto the base. One spring on one value, and nothing at all under
 * Reduce Motion.
 */
export function ChunkyPress({
  onPress,
  disabled,
  color,
  base,
  radius = RADIUS.lg,
  depth = 0,
  style,
  children,
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
}: {
  onPress?: () => void;
  disabled?: boolean;
  color: string;
  base?: string;
  radius?: number;
  depth?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "checkbox" | "tab";
  accessibilityState?: { checked?: boolean; selected?: boolean; disabled?: boolean; busy?: boolean };
}) {
  /* THE PRESS.
     This used to sink the button into a solid darker base — the Duolingo
     "3D block" press, `depth` defaulting to 4. `depth` still works and a
     caller can ask for it, but it now defaults to 0 and the feedback is a
     scale instead: the surface dips 2% under the thumb and springs back.
     Same immediacy, none of the toy edge, and it costs no layout height —
     the old version reserved `depth` pixels of border on every button,
     which is part of why rows sat unevenly next to anything that was not
     a button. */
  const reduced = useReducedMotion();
  const down = useSharedValue(0);
  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateY: down.value * depth },
      { scale: 1 - down.value * 0.02 },
    ],
    borderBottomWidth: depth - down.value * depth,
    opacity: 1 - down.value * 0.06,
  }));
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      onPressIn={() => { down.value = reduced ? 1 : withTiming(1, { duration: 60 }); }}
      onPressOut={() => { down.value = reduced ? 0 : withSpring(0, { damping: 14, stiffness: 320 }); }}
      style={[{ opacity: disabled ? 0.45 : 1 }, style]}
    >
      <Animated.View
        style={[
          {
            backgroundColor: color,
            borderRadius: radius,
            borderBottomColor: base ?? shade(color),
            alignItems: "center",
            justifyContent: "center",
          },
          motion,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Full-width chunky CTA. */
export function ChunkyButton({
  title,
  onPress,
  color,
  textColor = "#FFFFFF",
  icon,
  disabled,
  busy,
  compact,
}: {
  title: string;
  onPress: () => void;
  color?: string;
  textColor?: string;
  icon?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  compact?: boolean;
}) {
  const t = useTheme();
  const c = color ?? t.primary;
  return (
    <ChunkyPress onPress={onPress} disabled={disabled || busy} color={c} radius={compact ? 14 : 18} accessibilityLabel={title}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: compact ? 14 : 20, paddingVertical: compact ? 10 : 15 }}>
        {busy ? <ActivityIndicator size="small" color={textColor} /> : icon}
        <Text style={{ color: textColor, fontWeight: "600", fontSize: compact ? 14 : 16 }}>
          {title}
        </Text>
      </View>
    </ChunkyPress>
  );
}

/* ---------------------------------------------------------------- mascot */

/**
 * The companion. A round friend with two eyes and a smile, drawn from views so
 * it takes the brand colour. It reacts — a hop when `pulse` changes — and is
 * otherwise still: no idle loop, nothing running while nobody is doing
 * anything. Under Reduce Motion it never moves.
 */
export function Mascot({ size = 64, pulse = 0, mood = "happy" }: { size?: number; pulse?: number; mood?: "happy" | "sleepy" | "proud" }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const hop = useSharedValue(0);
  const seen = useRef(pulse);
  useEffect(() => {
    if (pulse !== seen.current && !reduced) {
      hop.value = withSequence(withSpring(-8, { damping: 6, stiffness: 400 }), withSpring(0, { damping: 10 }));
    }
    seen.current = pulse;
  }, [pulse, reduced, hop]);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value }] }));
  const eye = Math.round(size * 0.11);
  const body = mood === "proud" ? GAME.gold : t.primary;
  return (
    <Animated.View accessible={false} style={[{ width: size, height: size }, motion]}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.38,
          backgroundColor: body,
          borderBottomWidth: Math.max(3, size * 0.07),
          borderBottomColor: shade(body, 0.3),
          alignItems: "center",
          justifyContent: "center",
          gap: size * 0.1,
        }}
      >
        <View style={{ flexDirection: "row", gap: size * 0.22 }}>
          <View style={{ width: eye, height: mood === "sleepy" ? eye * 0.4 : eye * 1.4, borderRadius: eye, backgroundColor: "#0B1626" }} />
          <View style={{ width: eye, height: mood === "sleepy" ? eye * 0.4 : eye * 1.4, borderRadius: eye, backgroundColor: "#0B1626" }} />
        </View>
        <View style={{ width: size * 0.26, height: size * 0.12, borderBottomWidth: 3, borderColor: "#0B1626", borderRadius: size * 0.2 }} />
      </View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ chips */

/** Streak, XP, and the like: icon + big number, no border. */
export function StatChip({ icon, value, label, color }: { icon: keyof typeof Ionicons.glyphMap; value: string; label?: string; color: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ color: t.text, fontWeight: "600", fontSize: 18, fontVariant: ["tabular-nums"] }}>{value}</Text>
      {label ? <Text style={{ color: t.textMuted, fontWeight: "600", fontSize: 12 }}>{label}</Text> : null}
    </View>
  );
}

/* --------------------------------------------------- kept for callers */

export function Button({
  title,
  onPress,
  variant = "default",
  disabled,
  busy,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: "default" | "primary" | "danger";
  disabled?: boolean;
  busy?: boolean;
  compact?: boolean;
}) {
  const t = useTheme();
  const color = variant === "primary" ? t.primary : variant === "danger" ? t.danger : t.surface;
  const fg = variant === "default" ? t.text : "#FFFFFF";
  return (
    <ChunkyButton
      title={title}
      onPress={onPress}
      color={color}
      textColor={fg}
      disabled={disabled}
      busy={busy}
      compact={compact}
    />
  );
}

export function PillButton({
  title,
  onPress,
  variant = "default",
  disabled,
  busy,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: "default" | "primary";
  disabled?: boolean;
  busy?: boolean;
  icon?: ReactNode;
}) {
  const t = useTheme();
  return (
    <ChunkyButton
      title={title}
      onPress={onPress}
      color={variant === "primary" ? t.primary : t.surface}
      textColor={variant === "primary" ? "#FFFFFF" : t.text}
      disabled={disabled}
      busy={busy}
      icon={icon}
    />
  );
}

export function Badge({ label, tone = "muted" }: { label: string; tone?: "muted" | "success" | "warning" | "danger" | "primary" }) {
  const t = useTheme();
  const color = tone === "success" ? GAME.green : tone === "warning" ? GAME.fire : tone === "danger" ? t.danger : tone === "primary" ? t.primary : t.textMuted;
  return (
    <View style={{ backgroundColor: tint(color, 0.18), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color, fontSize: 12, fontWeight: "600", letterSpacing: 0.3 }}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (status === "approved") return <Badge label="Approved" tone="success" />;
  if (status === "rejected") return <Badge label="Redo" tone="danger" />;
  if (status === "pending") return <Badge label="In review" tone="warning" />;
  if (status === "locked") return <Badge label="Locked" />;
  return <Badge label="Open" tone="primary" />;
}

export function Bar({ ratio }: { ratio: number }) {
  return <ProgressBar ratio={ratio} />;
}

/** Thick rounded bar with a highlight, the way a game draws a bar. */
export function ProgressBar({ ratio, color, height = 8 }: { ratio: number; color?: string; height?: number }) {
  const t = useTheme();
  const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  const c = color ?? GAME.green;
  return (
    <View style={{ height, borderRadius: 999, backgroundColor: t.surfaceAlt, overflow: "hidden" }}>
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: c, borderRadius: 999 }}>
        <View style={{ position: "absolute", top: 3, left: 8, right: 8, height: Math.max(2, height * 0.28), borderRadius: 999, backgroundColor: "rgba(255,255,255,0.35)", opacity: pct > 8 ? 1 : 0 }} />
      </View>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

export function Eyebrow({ children, color }: { children: ReactNode; color?: string }) {
  const t = useTheme();
  return (
    <Text
      style={{ color: color ?? t.textMuted, ...TYPE.eyebrow, textTransform: "uppercase" }}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
}

/**
 * The three lines that open every tab: where you are, what this screen is for,
 * and today's numbers.
 *
 * Identical on all four tabs on purpose. The audit's first line was "three tabs
 * feel like three apps", and the cheapest fix for that is the same opening
 * shape everywhere — a reader learns it once.
 *
 * `minWidth: 0` on the text column and `flexShrink: 0` on `right`: without the
 * pair, a long title shoves a trailing control off the edge instead of wrapping.
 */
export function ScreenHeader({ eyebrow, title, sub, right }: { eyebrow: string; title: string; sub?: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: SPACE.md }}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Text style={s.title}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      {right ? <View style={{ flexShrink: 0 }}>{right}</View> : null}
    </View>
  );
}

/**
 * A group heading. Sits `SPACE.md` above its list and nothing below, so the
 * label-to-list distance is the same in every group on every tab rather than
 * whatever margin each screen happened to pick.
 */
export function SectionLabel({ title, count }: { title: string; count?: string }) {
  const s = useStyles();
  return (
    <View style={[s.between, { marginBottom: -SPACE.lg + SPACE.md }]}>
      <Text style={s.label} numberOfLines={1}>{title}</Text>
      {count ? <Text style={[s.muted, { fontWeight: "500" }]}>{count}</Text> : null}
    </View>
  );
}

/**
 * A unit banner, the coloured block that opens a section of the path. Solid
 * colour, white type, darker base — the same shape as a button, deliberately,
 * because it is the one thing on the screen that is not one.
 */
/**
 * A phase heading.
 *
 * Was a full-bleed slab of saturated colour — a solid blue block, then a solid
 * teal one, then a solid orange one, each as loud as the content under it. On
 * the Program tab that is three of them stacked down one screen, and the eye
 * goes to the headings rather than to the week you are actually on.
 *
 * Now a tinted surface with a colour bar down the leading edge: the phase is
 * still instantly identifiable, at a fraction of the weight. This is what
 * `docs/tracker-ux-redesign.md` §2 means by "habit accents kept at 14% tint
 * fills, never full-bleed".
 */
export function UnitBanner({ color, eyebrow, title, right }: { color: string; eyebrow: string; title: string; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: tint(color, 0.14),
        borderRadius: RADIUS.lg,
        borderLeftWidth: 3,
        borderLeftColor: color,
        paddingVertical: SPACE.md,
        paddingHorizontal: SPACE.lg,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE.md,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: t.textMuted, ...TYPE.eyebrow, textTransform: "uppercase" }} numberOfLines={1}>
          {eyebrow}
        </Text>
        <Text style={{ color: t.text, ...TYPE.emphasis, lineHeight: 21 }} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {right ? <View style={{ flexShrink: 0 }}>{right}</View> : null}
    </View>
  );
}

/**
 * The one card that answers "how am I doing?", used unchanged by all four tabs.
 *
 * Ring or figure on the left, a headline and one line of context, and an
 * optional meta row under a hairline. `meta` is separated by a rule rather
 * than only by a gap, because it is a different kind of information from the
 * headline and the tabs previously distinguished the two by inventing
 * different spacing each time.
 */
export function HeroCard({ visual, title, sub, meta }: { visual: ReactNode; title: string; sub: string; meta?: ReactNode }) {
  const s = useStyles();
  const t = useTheme();
  return (
    <View style={s.card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.lg }}>
        {visual ? <View style={{ flexShrink: 0 }}>{visual}</View> : null}
        <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
          <Text style={s.h2}>{title}</Text>
          <Text style={s.muted}>{sub}</Text>
        </View>
      </View>
      {meta ? (
        <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border, paddingTop: SPACE.md }}>
          {meta}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A row of small figures for the hero's meta slot.
 *
 * Wraps rather than overflows, and each cell shrinks — three stats plus a long
 * label used to push the last one off the card on a 320pt screen.
 */
export function MetaRow({ items }: { items: { label: string; value: string }[] }) {
  const s = useStyles();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.lg }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexShrink: 1, minWidth: 0 }}>
          <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{it.label}</Text>
          <Text style={[s.text, { fontWeight: "600", fontVariant: ["tabular-nums"] }]} numberOfLines={1}>
            {it.value}
          </Text>
        </View>
      ))}
    </View>
  );
}
