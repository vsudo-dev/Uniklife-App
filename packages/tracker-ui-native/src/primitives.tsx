import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import type { ThemeTokens } from "@uniklife/tracker-core";
import { useTrackerConfig } from "@uniklife/tracker-data";
import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";

/** Icon keys from core, mapped to Ionicons. Core stays dependency-free. */
const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  sunrise: "sunny-outline",
  footprints: "walk-outline",
  droplet: "water-outline",
  dumbbell: "barbell-outline",
  "book-open": "book-outline",
  "pen-line": "create-outline",
  "smartphone-off": "phone-portrait-outline",
  megaphone: "megaphone-outline",
  "bar-chart": "bar-chart-outline",
  "graduation-cap": "school-outline",
};

export function HabitIcon({ name, color, size = 18 }: { name: string; color: string; size?: number }) {
  return <Ionicons name={ICONS[name] ?? "ellipse-outline"} size={size} color={color} />;
}

export function useTheme(): ThemeTokens {
  return useTrackerConfig().theme;
}

/**
 * Token-aligned styles (see docs/tracker-ux-redesign.md).
 * Type: 18 title / 16 emphasis / 14 body. Screen padH 20. Cards radius 18,
 * hairline borders, no bottom-thick bases.
 */
export function useStyles() {
  const t = useTheme();
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 64, gap: 14 },
    card: {
      backgroundColor: t.surface,
      borderRadius: 18,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      padding: 16,
      gap: 12,
    },
    row: { flexDirection: "row", alignItems: "center", gap: 10 },
    between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    title: { color: t.text, fontSize: 18, fontWeight: "600", lineHeight: 24 },
    h2: { color: t.text, fontSize: 16, fontWeight: "600", lineHeight: 22 },
    label: { color: t.textMuted, fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1 },
    text: { color: t.text, fontSize: 14, lineHeight: 20 },
    muted: { color: t.textMuted, fontSize: 13, lineHeight: 18 },
    stat: { color: t.text, fontSize: 22, fontWeight: "700", fontVariant: ["tabular-nums"] },
    input: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.border,
      backgroundColor: t.bg,
      color: t.text,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
    },
    habitRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
    check: { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: t.border, alignItems: "center", justifyContent: "center" },
    checkOn: { backgroundColor: t.success, borderColor: t.success },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
    error: { color: t.danger, fontSize: 13 },
    empty: { padding: 32, alignItems: "center" },
  });
}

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
  const bg = variant === "primary" ? t.primary : t.surface;
  const fg = variant === "primary" ? t.primaryText : variant === "danger" ? t.danger : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: variant === "primary" ? t.primary : variant === "danger" ? t.danger : t.border,
        borderRadius: 12,
        paddingHorizontal: compact ? 12 : 16,
        paddingVertical: compact ? 7 : 11,
        opacity: disabled || busy ? 0.5 : pressed ? 0.85 : 1,
        alignItems: "center",
        flexDirection: "row",
        gap: 6,
      })}
    >
      {busy && <ActivityIndicator size="small" color={fg} />}
      <Text style={{ color: fg, fontWeight: "600", fontSize: compact ? 13 : 15 }}>{title}</Text>
    </Pressable>
  );
}

/**
 * Pill CTA per the app blueprint: 16px horizontal / 10px vertical, label with
 * 4px horizontal padding, no gap between text and icon.
 */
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
  const bg = variant === "primary" ? t.primary : t.surface;
  const fg = variant === "primary" ? t.primaryText : t.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: variant === "primary" ? t.primary : t.border,
        borderRadius: 999,
        paddingHorizontal: 16,
        paddingVertical: 10,
        opacity: disabled || busy ? 0.5 : pressed ? 0.85 : 1,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        gap: 0,
      })}
    >
      {busy && <ActivityIndicator size="small" color={fg} />}
      <Text style={{ color: fg, fontWeight: "600", fontSize: 14, paddingHorizontal: 4 }}>{title}</Text>
      {icon}
    </Pressable>
  );
}

export function Badge({ label, tone = "muted" }: { label: string; tone?: "muted" | "success" | "warning" | "danger" | "primary" }) {
  const t = useTheme();
  const color = tone === "success" ? t.success : tone === "warning" ? t.warning : tone === "danger" ? t.danger : tone === "primary" ? t.primary : t.textMuted;
  return (
    <View style={{ borderWidth: StyleSheet.hairlineWidth, borderColor: color, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (status === "approved") return <Badge label="Approved" tone="success" />;
  if (status === "rejected") return <Badge label="To redo" tone="danger" />;
  if (status === "pending") return <Badge label="In review" tone="warning" />;
  if (status === "locked") return <Badge label="Locked" />;
  return <Badge label="Open" tone="primary" />;
}

export function Bar({ ratio }: { ratio: number }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 999, backgroundColor: t.surfaceAlt, overflow: "hidden" }}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`, height: "100%", backgroundColor: t.primary }} />
    </View>
  );
}

export function ProgressBar({ ratio, color }: { ratio: number; color?: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 8, borderRadius: 999, backgroundColor: t.surfaceAlt, overflow: "hidden" }}>
      <View style={{ width: `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`, height: "100%", backgroundColor: color ?? t.primary }} />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}

/** 12px semibold uppercase eyebrow — opens every screen and hero. */
export function Eyebrow({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: "600", letterSpacing: 1.2, textTransform: "uppercase" }}>
      {children}
    </Text>
  );
}

/** Shared screen heading: eyebrow + 18px title + 14px muted sub. */
export function ScreenHeader({ eyebrow, title, sub }: { eyebrow: string; title: string; sub?: string }) {
  const s = useStyles();
  return (
    <View style={{ gap: 4 }}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Text style={s.title}>{title}</Text>
      {sub ? <Text style={s.muted}>{sub}</Text> : null}
    </View>
  );
}

/** Section divider: 12px label left, muted count right. */
export function SectionLabel({ title, count }: { title: string; count?: string }) {
  const s = useStyles();
  return (
    <View style={[s.between, { paddingHorizontal: 4, marginTop: 14 }]}>
      <Text style={s.label}>{title}</Text>
      {count ? <Text style={s.muted}>{count}</Text> : null}
    </View>
  );
}

/** The one hero card shared by all three tabs. Ring/visual left, copy right. */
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
