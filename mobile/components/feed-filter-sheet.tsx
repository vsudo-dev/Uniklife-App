/**
 * The feed's reading modes, and the sheet that picks between them.
 *
 * These used to be four chips sitting permanently across the top of Home. That
 * row is now a two-segment capsule — Explore · the feed — so the modes moved
 * behind the capsule's chevron, the way X hides its feed picker behind "For you".
 * The catalogue lives here rather than in the Home screen because three places
 * need it: the sheet, the capsule label, and Home's ranking switch.
 */
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check } from "@/components/ui/app-icon";
import Sparkles from "reicon-react-native/icons/Sparkles";
import Clock from "reicon-react-native/icons/Clock";
import Users from "reicon-react-native/icons/Users";
import ChartBarTrendUp from "reicon-react-native/icons/ChartBarTrendUp";
import Bookmark from "reicon-react-native/icons/Bookmark";
import { Touchable } from "@/components/ui/press";
import { IconChip, type ReiconProps, type TintName } from "@/components/ui/tint-icon";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export type FeedFilter = "foryou" | "latest" | "following" | "trending" | "saved";

export type FeedFilterMeta = {
  id: FeedFilter;
  /** Shown on the capsule — deliberately short so the segment never truncates. */
  label: string;
  sub: string;
  icon: React.ComponentType<ReiconProps>;
  tint: TintName;
};

/**
 * Order is the order of the sheet. "For you" leads because it is the default
 * and has to be reachable again after picking anything else — a picker you can
 * enter but not leave is how people end up stuck on Saved.
 */
export const FEED_FILTERS: readonly FeedFilterMeta[] = [
  {
    id: "foryou",
    label: "For You",
    sub: "A personalised blend, ranked for you",
    icon: Sparkles,
    tint: "indigo",
  },
  {
    id: "latest",
    label: "Latest",
    sub: "Everything, newest first",
    icon: Clock,
    tint: "cyan",
  },
  {
    id: "following",
    label: "Following",
    sub: "People you're connected to and businesses you follow",
    icon: Users,
    tint: "emerald",
  },
  {
    id: "trending",
    label: "Trending",
    sub: "What the network is engaging with right now",
    icon: ChartBarTrendUp,
    tint: "orange",
  },
  {
    id: "saved",
    label: "Saved",
    sub: "Everything you bookmarked",
    icon: Bookmark,
    tint: "blue",
  },
];

export function feedFilterMeta(id: FeedFilter): FeedFilterMeta {
  return FEED_FILTERS.find((f) => f.id === id) ?? FEED_FILTERS[0];
}

/**
 * The picker itself — a bottom sheet of radio rows.
 *
 * Choosing closes it: this is a single-choice control, so leaving it open after
 * a pick would hide the feed the person just asked to see.
 */
export function FeedFilterSheet({
  visible,
  active,
  savedCount = 0,
  onSelect,
  onClose,
}: {
  visible: boolean;
  active: FeedFilter;
  /** Rendered beside "Saved" so the shelf shows its size before you open it. */
  savedCount?: number;
  onSelect: (id: FeedFilter) => void;
  onClose: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Dismiss" />
      <View style={[s.panel, { paddingBottom: Math.max(insets.bottom, 14) + 4 }]}>
        <View style={s.handle} />
        <Text style={s.title}>Your feed</Text>
        <Text style={s.sub}>Choose what you see on Home</Text>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.scroll}>
          {FEED_FILTERS.map((f) => {
            const on = f.id === active;
            return (
              <Touchable
                key={f.id}
                onPress={() => {
                  onSelect(f.id);
                  onClose();
                }}
                // Full-width rows dim rather than scale so they stay flush.
                scaleTo={1}
                dimTo={0.6}
                haptics="selection"
                style={[s.row, on && { backgroundColor: colors.blueSoft }]}
                accessibilityRole="radio"
                selected={on}
                accessibilityLabel={`${f.label}. ${f.sub}`}
              >
                <IconChip icon={f.icon} tint={f.tint} size={38} isDark={isDark} glow={false} />
                <View style={s.rowText}>
                  <View style={s.rowTitleLine}>
                    <Text style={[s.rowLabel, on && { color: colors.blue }]}>{f.label}</Text>
                    {f.id === "saved" && savedCount > 0 ? (
                      <View style={[s.count, { backgroundColor: colors.card2 }]}>
                        <Text style={[s.countText, { color: colors.muted }]}>{savedCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.rowSub} numberOfLines={2}>
                    {f.sub}
                  </Text>
                </View>
                {/* A tick rather than a switch: these are five states of one
                    setting, not five independent toggles. */}
                <View
                  style={[
                    s.radio,
                    { borderColor: on ? colors.blue : colors.borderStrong },
                    on && { backgroundColor: colors.blue },
                  ]}
                >
                  {on ? <Check size={13} color="#FFFFFF" strokeWidth={2.8} /> : null}
                </View>
              </Touchable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: c.overlay },
  panel: {
    marginTop: "auto" as const,
    backgroundColor: c.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderCurve: "continuous" as const,
    paddingTop: 8,
    maxHeight: "88%" as const,
  },
  handle: {
    alignSelf: "center" as const,
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginBottom: 10,
  },
  title: {
    textAlign: "center" as const,
    color: c.text,
    fontSize: 17,
    fontWeight: "800" as const,
    letterSpacing: -0.3,
  },
  sub: {
    textAlign: "center" as const,
    color: c.muted,
    fontSize: 12.5,
    fontWeight: "600" as const,
    marginTop: 3,
  },
  scroll: { paddingHorizontal: 12, paddingTop: 12, gap: 4 },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    minHeight: 62,
    borderRadius: 16,
    borderCurve: "continuous" as const,
  },
  rowText: { flex: 1, gap: 2, minWidth: 0 },
  rowTitleLine: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
  rowLabel: { color: c.text, fontSize: 15, fontWeight: "800" as const, letterSpacing: -0.2 },
  rowSub: { color: c.muted3, fontSize: 12, fontWeight: "600" as const, lineHeight: 16 },
  count: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    alignItems: "center" as const,
  },
  countText: { fontSize: 11, fontWeight: "800" as const },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
}));
