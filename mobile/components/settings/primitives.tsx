/**
 * Settings design system — iOS density · Linear precision · Uniklife brand.
 * Shared primitives for the settings control surface.
 * Icons: modern Reicon set via SettingsGlyph (see icon-map).
 */
import type { ReactNode } from "react";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { glassChrome } from "@/components/glass-chrome";
import { ScreenEmpty } from "@/components/ui/layout";
import { onColor } from "@/lib/color";
import { haptic } from "@/lib/haptics";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  SettingsGlyph,
  type SettingsIconSource,
} from "@/components/settings/icon-map";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { GradientHero, useVivid, type Vivid } from "@/components/ui/premium";

/** Settings accent → vivid gradient pair used for the row's icon tile. */
export function accentVivid(accent: SettingsAccent): Vivid | null {
  switch (accent) {
    case "gold":
      return "amber";
    case "green":
      return "mint";
    case "learn":
      return "violet";
    case "events":
      return "coral";
    case "danger":
      return "coral";
    case "muted":
      return null;
    default:
      return "blue";
  }
}

/** Colourful gradient icon tile (Apple-Settings style) for a row. Neutral
 *  groups get a quiet grey tile so legal/info rows don't compete. */
export function SettingsIconTile({
  icon,
  accent = "brand",
  size = 34,
}: {
  icon: SettingsIconSource;
  accent?: SettingsAccent;
  size?: number;
}) {
  const { colors, isDark } = useTheme();
  const tone = accentVivid(accent);
  const stops = useVivid(tone ?? "blue");
  const grey: [string, string] = isDark ? ["#3A4150", "#262C38"] : ["#9AA3B2", "#6B7486"];
  const danger: [string, string] = [colors.danger as string, stops[1]];
  return (
    <LinearGradient
      colors={accent === "muted" ? grey : accent === "danger" ? danger : stops}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <SettingsGlyph icon={icon} size={size * 0.52} color="#FFFFFF" weight="Filled" />
    </LinearGradient>
  );
}

export type SettingsAccent =
  | "brand"
  | "gold"
  | "green"
  | "learn"
  | "events"
  | "danger"
  | "muted";

export function accentColor(
  colors: ReturnType<typeof useTheme>["colors"],
  accent: SettingsAccent,
): string {
  switch (accent) {
    case "gold":
      return colors.gold;
    case "green":
      return colors.green;
    case "learn":
      return colors.learn;
    case "events":
      return colors.events;
    case "danger":
      return colors.danger;
    case "muted":
      return colors.muted;
    default:
      return colors.blue;
  }
}

export function accentSoft(
  colors: ReturnType<typeof useTheme>["colors"],
  accent: SettingsAccent,
): string {
  switch (accent) {
    case "gold":
      return colors.softGold;
    case "green":
      return colors.softMint;
    case "learn":
      return colors.softPurple;
    case "events":
      return colors.softTeal;
    case "danger":
      return colors.softRed;
    /* Without this, a muted group fell through to the blue tint below — so
       "About & legal" drew a grey rail and grey glyphs on a blue wash, the one
       combination on this screen where the accent and its background disagreed.
       Neutral groups get the neutral surface. */
    case "muted":
      return colors.card2;
    default:
      return colors.blueSoft;
  }
}

/* ─── Chrome header ──────────────────────────────────────────────────── */

export function SettingsChrome({
  title,
  subtitle,
  onBack,
  trailing,
  topInset,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  trailing?: ReactNode;
  topInset: number;
}) {
  const { colors, isDark } = useTheme();
  const s = usePrim();
  const g = glassChrome(isDark);

  return (
    <View style={[s.chrome, { paddingTop: topInset }]}>
      {process.env.EXPO_OS === "ios" ? (
        <BlurView
          intensity={g.intensity}
          tint={g.tint}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View
          style={[StyleSheet.absoluteFill, { backgroundColor: g.solid }]}
        />
      )}
      <View style={[s.chromeEdge, { borderBottomColor: g.edge }]} />
      <View style={s.chromeRow}>
        <Touchable
          onPress={onBack}
          style={s.chromeBtn}
          hitSlop={10}
          scaleTo={0.88}
          accessibilityLabel="Back"
        >
          <ChevronLeft size={22} color={colors.text as string} weight="Outline" />
        </Touchable>
        <View style={s.chromeTitles}>
          <Text style={s.chromeTitle}>{title}</Text>
          {subtitle ? <Text style={s.chromeSub}>{subtitle}</Text> : null}
        </View>
        <View style={s.chromeTrail}>{trailing ?? <View style={{ width: 40 }} />}</View>
      </View>
    </View>
  );
}

/* ─── Segment rail ───────────────────────────────────────────────────── */

export type SegmentItem<T extends string> = {
  id: T;
  label: string;
  icon: SettingsIconSource;
  accent: SettingsAccent;
};

export function SegmentRail<T extends string>({
  items,
  value,
  onChange,
}: {
  items: SegmentItem<T>[];
  value: T;
  onChange: (id: T) => void;
}) {
  const { colors } = useTheme();
  const s = usePrim();

  return (
    <View style={s.railWrap}>
      <View style={s.rail}>
        {items.map((item) => {
          const on = value === item.id;
          const ac = accentColor(colors, item.accent);
          return (
            <Touchable
              key={item.id}
              onPress={() => onChange(item.id)}
              haptics="selection"
              scaleTo={0.96}
              dimTo={on ? 1 : 0.7}
              selected={on}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              style={[s.seg, on && { backgroundColor: ac }]}
            >
              <SettingsGlyph
                icon={item.icon}
                size={16}
                color={on ? onColor(ac as string) : (colors.muted as string)}
                weight={on ? "Filled" : "Outline"}
              />
              <Text
                style={[
                  s.segText,
                  on && s.segTextOn,
                  on && { color: onColor(ac as string) },
                ]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </View>
  );
}

/* ─── Identity hero ──────────────────────────────────────────────────── */

export function IdentityHero({
  name,
  email,
  score,
  scoreLabel,
  avatar,
  onPressProfile,
}: {
  name: string;
  email: string;
  score: number;
  scoreLabel: string;
  avatar?: ReactNode;
  onPressProfile?: () => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const s = usePrim();
  const band =
    score >= 80 ? colors.green : score >= 60 ? colors.blue : colors.gold;

  return (
    <Touchable
      onPress={onPressProfile}
      scaleTo={0.985}
      accessibilityLabel="Open your profile"
    >
      <GradientHero tone="blue" radius={26} style={s.hero}>
        <View style={s.heroRow}>
          <View style={s.heroAvatar}>
            {avatar}
            <View style={[s.heroRing, { borderColor: "rgba(255,255,255,0.55)" }]} />
          </View>
          <View style={s.heroCopy}>
            <Text style={s.heroEyebrow}>{t("YOUR ACCOUNT")}</Text>
            <Text style={s.heroName} numberOfLines={1}>
              {name}
            </Text>
            <Text style={s.heroEmail} numberOfLines={1}>
              {email}
            </Text>
          </View>
          <View style={s.heroGo}>
            <ChevronRight size={18} color="#FFFFFF" weight="Outline" />
          </View>
        </View>
        <View style={s.heroMeter}>
          <View style={s.heroMeterHead}>
            <Text style={s.heroMeterLabel}>{t("Account security")}</Text>
            <View style={[s.pill, { backgroundColor: "rgba(255,255,255,0.18)" }]}>
              <View style={[s.scoreDot, { backgroundColor: band }]} />
              <Text style={[s.pillText, { color: "#FFFFFF" }]}>
                {score} · {scoreLabel}
              </Text>
            </View>
          </View>
          <View style={s.heroTrack}>
            <View style={[s.heroFill, { width: `${Math.max(4, Math.min(100, score))}%`, backgroundColor: band }]} />
          </View>
        </View>
      </GradientHero>
    </Touchable>
  );
}

/* ─── Section group ──────────────────────────────────────────────────── */

export function SettingsGroup({
  title,
  hint,
  children,
  accent = "brand",
}: {
  title?: string;
  hint?: string;
  children: ReactNode;
  accent?: SettingsAccent;
}) {
  const { colors } = useTheme();
  const s = usePrim();
  const ac = accentColor(colors, accent);

  return (
    <View style={s.group}>
      {title ? (
        <View style={s.groupHead}>
          <View style={[s.groupBar, { backgroundColor: ac }]} />
          <Text style={s.groupTitle}>{title}</Text>
          {hint ? <Text style={s.groupHint}>{hint}</Text> : null}
        </View>
      ) : null}
      <View style={s.groupCard}>{children}</View>
    </View>
  );
}

/* ─── Rows ───────────────────────────────────────────────────────────── */

export function SettingsNavRow({
  icon,
  label,
  value,
  description,
  accent = "brand",
  onPress,
  last,
}: {
  icon: SettingsIconSource;
  label: string;
  value?: string;
  description?: string;
  accent?: SettingsAccent;
  onPress?: () => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const s = usePrim();

  return (
    <Touchable
      onPress={onPress}
      disabled={!onPress}
      // Rows are full-width targets, so dim rather than scale — a scaling row
      // pulls away from its neighbours' hairlines and looks detached.
      scaleTo={1}
      dimTo={onPress ? 0.6 : 1}
      haptics={onPress ? "light" : null}
      accessibilityRole={onPress ? "button" : "none"}
      accessibilityLabel={[label, value, description].filter(Boolean).join(", ")}
      style={[s.row, !last && s.rowBorder]}
    >
      <SettingsIconTile icon={icon} accent={accent} />
      <View style={s.rowBody}>
        <Text style={s.rowLabel}>{label}</Text>
        {description ? <Text style={s.rowDesc}>{description}</Text> : null}
      </View>
      {value ? (
        <Text style={s.rowValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress ? (
        <ChevronRight size={16} color={colors.muted3 as string} weight="Outline" />
      ) : null}
    </Touchable>
  );
}

export function SettingsToggleRow({
  icon,
  label,
  description,
  on,
  busy,
  accent = "brand",
  onToggle,
  last,
}: {
  icon: SettingsIconSource;
  label: string;
  description?: string;
  on: boolean;
  busy?: boolean;
  accent?: SettingsAccent;
  onToggle: () => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const s = usePrim();

  // The whole row toggles, not just the switch — tapping a setting's label is
  // the expected gesture and the switch alone is a small target.
  return (
    <Touchable
      onPress={onToggle}
      disabled={busy}
      scaleTo={1}
      dimTo={0.6}
      haptics="selection"
      accessibilityRole="switch"
      accessibilityLabel={[label, description].filter(Boolean).join(", ")}
      selected={on}
      style={[s.row, !last && s.rowBorder]}
    >
      <SettingsIconTile icon={icon} accent={accent} />
      <View style={s.rowBody}>
        <Text style={s.rowLabel}>{label}</Text>
        {description ? <Text style={s.rowDesc}>{description}</Text> : null}
      </View>
      {busy ? (
        <ActivityIndicator color={colors.blue} />
      ) : (
        <Switch
          value={on}
          onValueChange={() => {
            haptic("selection");
            onToggle();
          }}
          trackColor={{ false: colors.borderStrong, true: accentColor(colors, accent) }}
          thumbColor="#fff"
          ios_backgroundColor={colors.borderStrong}
        />
      )}
    </Touchable>
  );
}

export function SettingsInfoRow({
  icon,
  label,
  value,
  hint,
  accent = "brand",
  last,
}: {
  icon: SettingsIconSource;
  label: string;
  value: string;
  hint?: string;
  accent?: SettingsAccent;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const s = usePrim();

  return (
    <View style={[s.row, !last && s.rowBorder]}>
      <SettingsIconTile icon={icon} accent={accent} />
      <View style={s.rowBody}>
        <Text style={s.rowLabel}>{label}</Text>
        {hint ? <Text style={s.rowDesc}>{hint}</Text> : null}
      </View>
      <Text style={s.rowValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/* ─── Choice chips ───────────────────────────────────────────────────── */

export function ChoiceChip({
  label,
  sub,
  selected,
  onPress,
  accent = "brand",
  wide,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
  accent?: SettingsAccent;
  wide?: boolean;
}) {
  const { colors } = useTheme();
  const s = usePrim();
  const ac = accentColor(colors, accent);

  return (
    <Touchable
      onPress={onPress}
      haptics="selection"
      scaleTo={0.96}
      accessibilityRole="radio"
      accessibilityLabel={[label, sub].filter(Boolean).join(", ")}
      selected={selected}
      style={[
        s.choice,
        wide && s.choiceWide,
        selected && {
          borderColor: ac,
          backgroundColor: accentSoft(colors, accent),
        },
      ]}
    >
      <Text style={[s.choiceLabel, selected && { color: ac }]} numberOfLines={1}>
        {label}
      </Text>
      {sub ? (
        <Text style={[s.choiceSub, selected && { color: ac }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
      {selected ? (
        <View style={{ marginTop: 4 }}>
          <CheckCircle size={14} color={ac as string} weight="Filled" />
        </View>
      ) : null}
    </Touchable>
  );
}

export function StatusChip({
  label,
  tone = "brand",
}: {
  label: string;
  tone?: SettingsAccent;
}) {
  const { colors } = useTheme();
  const s = usePrim();
  const ac = accentColor(colors, tone);
  return (
    <View style={[s.statusChip, { backgroundColor: ac + "18" }]}>
      <View style={[s.statusDot, { backgroundColor: ac }]} />
      <Text style={[s.statusText, { color: ac }]}>{label}</Text>
    </View>
  );
}

export function SectionIntro({
  eyebrow,
  title,
  body,
  accent = "brand",
}: {
  eyebrow?: string;
  title: string;
  body?: string;
  accent?: SettingsAccent;
}) {
  const { colors } = useTheme();
  const s = usePrim();
  return (
    <View style={s.intro}>
      {eyebrow ? (
        <Text style={[s.introEye, { color: accentColor(colors, accent) }]}>
          {eyebrow}
        </Text>
      ) : null}
      <Text style={s.introTitle}>{title}</Text>
      {body ? <Text style={s.introBody}>{body}</Text> : null}
    </View>
  );
}

export function EmptyInset({
  title,
  body,
}: {
  icon?: SettingsIconSource;
  title: string;
  body: string;
}) {
  return <ScreenEmpty title={title} body={body} />;
}

const usePrim = createThemedStyles((c) => ({
  chrome: {
    zIndex: 20,
    backgroundColor: "transparent",
  },
  chromeEdge: {
    ...StyleSheet.absoluteFill,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chromeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 10,
    paddingBottom: 10,
    paddingTop: 6,
    gap: 8,
  },
  chromeBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  chromeTitles: { flex: 1, minWidth: 0 },
  chromeTitle: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.4,
  },
  chromeSub: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  chromeTrail: {
    minWidth: 40,
    alignItems: "flex-end" as const,
    justifyContent: "center" as const,
  },
  pressed: { opacity: 0.72 },

  railWrap: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 6,
  },
  rail: {
    flexDirection: "row" as const,
    backgroundColor: c.card2,
    borderRadius: 16,
    padding: 4,
    gap: 3,
    borderWidth: 1,
    borderColor: c.border,
  },
  seg: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
    paddingVertical: 8,
    borderRadius: 12,
    minWidth: 0,
  },
  segText: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: c.muted,
    letterSpacing: -0.1,
  },
  /* Colour is supplied inline as onColor(accent) at the call site */
  segTextOn: {
    fontWeight: "800" as const,
  },

  hero: {
    marginHorizontal: 14,
    marginTop: 12,
    padding: 18,
    boxShadow: shadow(0, 10, 24, c.blue, 0.22),
  },
  heroRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
  },
  heroAvatar: {
    width: 62,
    height: 62,
    borderRadius: 31,
    overflow: "hidden" as const,
  },
  heroRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 31,
    borderWidth: 2,
  },
  heroGo: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  heroMeter: {
    marginTop: 16,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.12)",
    gap: 8,
  },
  heroMeterHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
  },
  heroMeterLabel: { fontSize: 12, fontWeight: "700" as const, color: "rgba(255,255,255,0.9)" },
  heroTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.22)",
    overflow: "hidden" as const,
  },
  heroFill: { height: 6, borderRadius: 3 },
  heroCopy: { flex: 1, minWidth: 0 },
  heroEyebrow: {
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.9,
    color: "rgba(255,255,255,0.75)",
    marginBottom: 3,
  },
  heroName: {
    fontSize: 20,
    fontWeight: "900" as const,
    color: "#FFFFFF",
    letterSpacing: -0.4,
  },
  heroEmail: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: "rgba(255,255,255,0.82)",
  },
  heroPills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    marginTop: 8,
  },
  pill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 11,
    fontWeight: "800" as const,
  },
  scoreDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  group: { marginTop: 4 },
  groupHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 8,
    marginLeft: 8,
    flexWrap: "wrap" as const,
  },
  groupBar: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.muted,
    letterSpacing: 0.2,
    textTransform: "uppercase" as const,
  },
  groupHint: {
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted3,
    marginLeft: "auto" as const,
  },
  groupCard: {
    backgroundColor: c.card,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden" as const,
    boxShadow: shadow(0, 6, 16, "#0B1626", 0.06),
  },

  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 58,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  rowPressed: { backgroundColor: c.card2 },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rowBody: { flex: 1, minWidth: 0, gap: 2 },
  rowLabel: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.text,
    letterSpacing: -0.15,
  },
  rowDesc: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 15.5,
  },
  rowValue: {
    maxWidth: 110,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
    textAlign: "right" as const,
  },

  choice: {
    width: "30%",
    flexGrow: 1,
    minWidth: "28%",
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: c.card2,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  choiceWide: {
    width: "100%",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    minWidth: "100%",
  },
  choiceLabel: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  choiceSub: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted,
  },

  statusChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: {
    fontSize: 11,
    fontWeight: "800" as const,
  },

  intro: { marginBottom: 4, gap: 4 },
  introEye: {
    fontSize: 11,
    fontWeight: "800" as const,
    letterSpacing: 0.8,
  },
  introTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  introBody: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 19,
    maxWidth: 340,
  },

  empty: {
    alignItems: "center" as const,
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  emptyBody: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 17,
  },
}));
