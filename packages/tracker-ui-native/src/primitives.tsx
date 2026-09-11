/**
 * The tracker's design system on the phone.
 *
 * THE DIRECTION
 *
 * Playful and chunky — the language of Duolingo, not of a dashboard. Thick
 * rounded shapes, big bold numbers, buttons and nodes with a solid darker base
 * that presses down under the thumb, a streak flame, XP, a mascot that reacts
 * when you do something. A habit tracker is a game you play against yourself
 * every day, and the screen should feel like one.
 *
 * The previous pass went the other way on purpose (hairlines, no mascot, a
 * timeline instead of a path) and the verdict was that it read as a form. This
 * reverses that direction rather than layering on it.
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
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import type { ThemeTokens } from "@uniklife/tracker-core";
import { useTrackerConfig } from "@uniklife/tracker-data";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, type ReactNode } from "react";

/* ------------------------------------------------------------------ colour */

/** Game colours. Semantic, so they do not follow the brand. */
export const GAME = {
  fire: "#FF9600",
  gold: "#FFC800",
  green: "#58CC02",
  sky: "#1CB0F6",
  purple: "#CE82FF",
  pink: "#FF4B4B",
  lock: "#AFAFAF",
} as const;

/** Darken a hex colour by mixing toward black. Non-hex input comes back as is. */
export function shade(hex: string, amount = 0.22): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 - amount))));
  const r = ch((n >> 16) & 255), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** A colour at an alpha, for tints behind icons and rows. */
export function tint(hex: string, alpha = 0.16): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0");
  return `#${m[1]}${a}`;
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

/* ------------------------------------------------------------------ styles */

export function useStyles() {
  const t = useTheme();
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 72, gap: 16 },
    card: {
      backgroundColor: t.surface,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: t.border,
      padding: 16,
      gap: 12,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    title: { color: t.text, fontSize: 24, fontWeight: "800", lineHeight: 30, letterSpacing: -0.4 },
    h2: { color: t.text, fontSize: 17, fontWeight: "700", lineHeight: 22 },
    label: { color: t.textMuted, fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 1.1 },
    text: { color: t.text, fontSize: 15, lineHeight: 21 },
    muted: { color: t.textMuted, fontSize: 13, lineHeight: 18, fontWeight: "500" },
    stat: { color: t.text, fontSize: 24, fontWeight: "800", fontVariant: ["tabular-nums"] },
    input: {
      borderWidth: 2,
      borderColor: t.border,
      backgroundColor: t.bg,
      color: t.text,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 11,
      fontSize: 15,
    },
    habitRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: 2, borderTopColor: t.border },
    check: { width: 30, height: 30, borderRadius: 10, borderWidth: 2, borderColor: t.border, alignItems: "center", justifyContent: "center" },
    checkOn: { backgroundColor: GAME.green, borderColor: GAME.green },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
    error: { color: t.danger, fontSize: 13, fontWeight: "600" },
    empty: { padding: 32, alignItems: "center", gap: 8 },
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
  radius = 18,
  depth = 4,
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
  const reduced = useReducedMotion();
  const down = useSharedValue(0);
  const motion = useAnimatedStyle(() => ({
    transform: [{ translateY: down.value * depth }],
    borderBottomWidth: depth - down.value * depth,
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
        <Text style={{ color: textColor, fontWeight: "800", fontSize: compact ? 14 : 16, letterSpacing: 0.4, textTransform: "uppercase" }}>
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
      <Text style={{ color: t.text, fontWeight: "800", fontSize: 18, fontVariant: ["tabular-nums"] }}>{value}</Text>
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
      <Text style={{ color, fontSize: 12, fontWeight: "800", letterSpacing: 0.3 }}>{label.toUpperCase()}</Text>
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
export function ProgressBar({ ratio, color, height = 14 }: { ratio: number; color?: string; height?: number }) {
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
    <Text style={{ color: color ?? t.textMuted, fontSize: 12, fontWeight: "800", letterSpacing: 1.1, textTransform: "uppercase" }}>
      {children}
    </Text>
  );
}

export function ScreenHeader({ eyebrow, title, sub, right }: { eyebrow: string; title: string; sub?: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flex: 1, gap: 3 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Text style={s.title}>{title}</Text>
        {sub ? <Text style={s.muted}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function SectionLabel({ title, count }: { title: string; count?: string }) {
  const s = useStyles();
  return (
    <View style={[s.between, { paddingHorizontal: 4, marginTop: 6 }]}>
      <Text style={s.label}>{title}</Text>
      {count ? <Text style={[s.muted, { fontWeight: "700" }]}>{count}</Text> : null}
    </View>
  );
}

/**
 * A unit banner, the coloured block that opens a section of the path. Solid
 * colour, white type, darker base — the same shape as a button, deliberately,
 * because it is the one thing on the screen that is not one.
 */
export function UnitBanner({ color, eyebrow, title, right }: { color: string; eyebrow: string; title: string; right?: ReactNode }) {
  return (
    <View style={{ backgroundColor: color, borderRadius: 20, borderBottomWidth: 5, borderBottomColor: shade(color, 0.28), padding: 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" }}>{eyebrow}</Text>
        <Text style={{ color: "#FFFFFF", fontSize: 19, fontWeight: "800", lineHeight: 24 }}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function HeroCard({ visual, title, sub, meta }: { visual: ReactNode; title: string; sub: string; meta?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.card}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        {visual}
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.h2}>{title}</Text>
          <Text style={s.muted}>{sub}</Text>
        </View>
      </View>
      {meta}
    </View>
  );
}
