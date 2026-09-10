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
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AppIcon, ChevronRight, Search, XCircle } from "@/components/ui/app-icon";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { FONT, GAP, ICON, LIST, PILL, TEXT, TYPE } from "@/lib/design";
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
  icon?: string;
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
        <AppIcon
          name={icon}
          size={ICON.list}
          color={destructive ? colors.danger : colors.muted}
          strokeWidth={2}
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
        <ChevronRight size={18} color={colors.muted3} strokeWidth={2} />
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
  icon?: string;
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
    <AppIcon name={icon} size={16} color={ink} strokeWidth={2.2} />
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

/* ---- Identity / search / empty (X-like screen grammar) ------------------- */

/**
 * The people/thread row: 48pt avatar, name keeps leftover width, verified does
 * not shrink, trailing clock cannot grow. Preview is a second line.
 */
export function IdentityLine({
  name,
  preview,
  time,
  avatarUri,
  avatarName,
  rounded,
  verified,
  unread,
  avatarSize = 48,
  onPress,
  onAvatarPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  avatarBadge,
}: {
  name: string;
  preview?: string;
  time?: string;
  avatarUri?: string | null;
  avatarName?: string;
  rounded?: boolean;
  verified?: boolean;
  unread?: boolean;
  avatarSize?: number;
  onPress?: () => void;
  onAvatarPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  avatarBadge?: ReactNode;
}) {
  const s = useStyles();
  const who = avatarName || name;

  const row = (
    <>
      <Touchable
        onPress={onAvatarPress ?? onPress}
        disabled={!onAvatarPress && !onPress}
        hitSlop={4}
        scaleTo={0.94}
        accessibilityLabel={onAvatarPress ? `${who} profile` : undefined}
      >
        <View>
          <Avatar name={who} uri={avatarUri} size={avatarSize} rounded={rounded} />
          {avatarBadge}
        </View>
      </Touchable>
      <View style={s.identityCopy}>
        <View style={s.identityTop}>
          <View style={s.identityNameWrap}>
            <Text
              style={[s.identityName, unread && s.identityNameUnread]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {name}
            </Text>
            {verified ? <VerifiedBadge size={14} /> : null}
          </View>
          {time ? (
            <Text style={[s.identityTime, unread && s.identityTimeUnread]} numberOfLines={1}>
              {time}
            </Text>
          ) : null}
        </View>
        {preview ? (
          <View style={s.identityPreviewRow}>
            <Text
              style={[s.identityPreview, unread && s.identityPreviewUnread]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {preview}
            </Text>
            {unread ? <View style={s.unreadPip} /> : null}
          </View>
        ) : unread ? (
          <View style={s.unreadPip} />
        ) : null}
      </View>
    </>
  );

  if (!onPress) {
    return <View style={s.identityRow}>{row}</View>;
  }

  return (
    <Touchable
      style={s.identityRow}
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={1}
      dimTo={0.72}
      accessibilityLabel={accessibilityLabel ?? name}
      accessibilityHint={accessibilityHint}
    >
      {row}
    </Touchable>
  );
}

export function ScreenSearch({
  value,
  onChangeText,
  placeholder,
  onClear,
  style,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  onClear?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.searchWrap, style]}>
      <Search size={16} color={colors.muted3 as string} strokeWidth={2} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3 as string}
        keyboardAppearance={isDark ? "dark" : "light"}
        style={s.searchInput}
        returnKeyType="search"
        clearButtonMode="never"
        selectionColor={colors.blue as string}
      />
      {value.length > 0 ? (
        <Touchable
          onPress={onClear ?? (() => onChangeText(""))}
          hitSlop={8}
          haptics="selection"
          accessibilityLabel="Clear search"
        >
          <XCircle size={18} color={colors.muted as string} strokeWidth={2} />
        </Touchable>
      ) : null}
    </View>
  );
}

export function ScreenEmpty({
  title,
  body,
  cta,
  onCta,
}: {
  title: string;
  body?: string;
  cta?: string;
  onCta?: () => void;
}) {
  const s = useStyles();
  return (
    <View style={s.empty}>
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Text style={s.emptyBody}>{body}</Text> : null}
      {cta && onCta ? (
        <PillButton label={cta} onPress={onCta} iconLeading icon="arrow-forward" />
      ) : null}
    </View>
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
  identityRow: {
    minHeight: 68,
    paddingVertical: LIST.padV,
    paddingHorizontal: LIST.padH,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: LIST.iconGap,
    backgroundColor: c.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  identityCopy: { flex: 1, minWidth: 0 },
  identityTop: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  identityNameWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
  },
  identityName: {
    flexShrink: 1,
    fontSize: TYPE.emphasis,
    lineHeight: 22,
    fontFamily: FONT.medium,
    color: c.text,
  },
  identityNameUnread: {
    fontFamily: FONT.semibold,
  },
  identityTime: {
    flexShrink: 0,
    ...TEXT.body,
    color: c.muted3,
  },
  identityTimeUnread: { color: c.blue },
  identityPreviewRow: {
    marginTop: 2,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
  },
  identityPreview: {
    flex: 1,
    minWidth: 0,
    ...TEXT.body,
    color: c.muted,
  },
  identityPreviewUnread: { color: c.text },
  unreadPip: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.blue,
    flexShrink: 0,
  },
  searchWrap: {
    marginHorizontal: LIST.padH,
    marginBottom: GAP.label,
    minHeight: 42,
    paddingHorizontal: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    backgroundColor: c.card2,
  },
  searchInput: {
    flex: 1,
    ...TEXT.emphasis,
    color: c.text,
    paddingVertical: 10,
  },
  empty: {
    paddingHorizontal: LIST.padH,
    paddingVertical: GAP.section,
    alignItems: "center" as const,
    gap: GAP.label,
  },
  emptyTitle: {
    ...TEXT.title,
    color: c.text,
    textAlign: "center" as const,
  },
  emptyBody: {
    ...TEXT.body,
    color: c.muted,
    textAlign: "center" as const,
    maxWidth: 280,
  },
}));
