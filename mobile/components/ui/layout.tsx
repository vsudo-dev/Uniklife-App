/**
 * The blueprint's building blocks.
 *
 * Section, SectionLabel, ListGroup, ListRow and PillButton encode the parts of
 * the system that are about RHYTHM and GEOMETRY rather than colour: 12px from a
 * label to its list, 28px between sections, 12/20 row padding, 28px list icons,
 * and the pill's 16/10 with a 4px-padded label sitting flush against its icon.
 *
 * These exist so those numbers are applied, not remembered. A screen that builds
 * its own row out of a raw View will drift from the system the first time someone
 * types 16 instead of 20; a screen that uses ListRow cannot.
 */

import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Touchable } from "@/components/ui/press";
import { GAP, ICON, LIST, PILL, TEXT } from "@/lib/design";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/* ---- Section ------------------------------------------------------------- */

/**
 * One idea on the page. Carries the 28px breath that separates it from the next.
 * The first section on a screen should pass `first` so the page does not open
 * with a gap above its own content.
 */
export function Section({
  children,
  first,
  style,
}: {
  children: ReactNode;
  first?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View style={[!first && { marginTop: GAP.section }, style]}>{children}</View>
  );
}

/**
 * The line that names a section. Secondary colour and body size — it labels, it
 * does not compete with the content underneath. The 12px below it is the
 * blueprint's label-to-list gap and belongs to the label, not the list, so every
 * list looks the same wherever it is used.
 */
export function SectionLabel({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.sectionLabel}>{children}</Text>;
}

/** A section's title, when it needs to lead rather than label. */
export function SectionTitle({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.sectionTitle}>{children}</Text>;
}

/* ---- List ---------------------------------------------------------------- */

/**
 * Groups rows on a card with hairline separators between them — never above the
 * first or below the last, which is the detail that makes a grouped list look
 * finished rather than boxed.
 */
export function ListGroup({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <View style={s.group}>{children}</View>;
}

/**
 * One row: 12 vertical, 20 horizontal, a 28px leading icon, a title, an optional
 * second line, and an optional trailing element.
 *
 * The chevron only appears when the row actually goes somewhere. A row with no
 * onPress renders as a plain View, so it is not announced as a button to a screen
 * reader and does not depress under a finger that will get nothing back.
 */
export function ListRow({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  destructive,
  first,
  showChevron = true,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
  first?: boolean;
  showChevron?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const tint = destructive ? colors.danger : colors.text;

  const body = (
    <>
      {icon ? (
        <Ionicons
          name={icon}
          size={ICON.list}
          color={destructive ? colors.danger : colors.muted}
        />
      ) : null}
      <View style={s.rowCopy}>
        <Text style={[s.rowTitle, { color: tint }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={s.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
      {onPress && showChevron && !trailing ? (
        <Ionicons name="chevron-forward" size={18} color={colors.muted3} />
      ) : null}
    </>
  );

  const rowStyle = [s.row, !first && s.rowDivided];

  if (!onPress) return <View style={rowStyle}>{body}</View>;

  return (
    <Touchable style={rowStyle} onPress={onPress} haptics="selection">
      {body}
    </Touchable>
  );
}

/* ---- Pill CTA ------------------------------------------------------------ */

/**
 * The blueprint's pill, exactly.
 *
 * 16 horizontal and 10 vertical on the pill; the label carries its own 4px of
 * horizontal padding inside that; and there is NO gap between the label and its
 * icon. That last part is the one people get wrong — a gap makes the icon read as
 * a second object sharing a box with the text, where flush makes it read as part
 * of the word.
 */
export function PillButton({
  label,
  icon,
  onPress,
  tone = "primary",
  disabled,
  iconLeading,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  tone?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  iconLeading?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const fill =
    tone === "primary"
      ? colors.blue
      : tone === "danger"
        ? colors.danger
        : colors.card2;
  const ink =
    tone === "secondary" ? colors.text : colors.card;

  const glyph = icon ? (
    <Ionicons name={icon} size={16} color={ink} />
  ) : null;

  return (
    <Touchable
      style={[s.pill, { backgroundColor: fill }, disabled && s.pillDisabled]}
      onPress={onPress}
      disabled={disabled}
      haptics="medium"
      accessibilityLabel={label}
    >
      {iconLeading ? glyph : null}
      <Text style={[s.pillLabel, { color: ink }]} numberOfLines={1}>
        {label}
      </Text>
      {iconLeading ? null : glyph}
    </Touchable>
  );
}

/* ---- Styles -------------------------------------------------------------- */

const useStyles = createThemedStyles((c) => ({
  sectionLabel: {
    ...TEXT.body,
    color: c.muted,
    paddingHorizontal: LIST.padH,
    // The blueprint's label-to-list distance. Owned by the label so every list
    // sits the same way under its heading.
    marginBottom: GAP.label,
  },
  sectionTitle: {
    ...TEXT.title,
    color: c.text,
    paddingHorizontal: LIST.padH,
    marginBottom: GAP.label,
  },
  group: {
    backgroundColor: c.card,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    paddingVertical: LIST.padV,
    paddingHorizontal: LIST.padH,
    // Rows grow with their text rather than clipping it at larger font scales.
    minHeight: 52,
  },
  rowDivided: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.border,
  },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { ...TEXT.rowTitle },
  rowSubtitle: { ...TEXT.body, color: c.muted, marginTop: 1 },
  pill: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    // Flush by design — see the note above.
    gap: PILL.gap,
    paddingHorizontal: PILL.padH,
    paddingVertical: PILL.padV,
    borderRadius: PILL.radius,
    borderCurve: "continuous" as const,
    alignSelf: "flex-start" as const,
  },
  pillDisabled: { opacity: 0.5 },
  pillLabel: {
    ...TEXT.rowTitle,
    // The label's own padding, inside the pill's.
    paddingHorizontal: PILL.labelPadH,
  },
}));
