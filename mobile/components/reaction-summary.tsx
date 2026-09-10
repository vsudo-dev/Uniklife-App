/**
 * Who reacted — web ReactionSummary + ReactionDetailsModal parity.
 * Compact stacked chips → bottom sheet with filter tabs + people list.
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown, SlideInDown } from "react-native-reanimated";
import { Touchable } from "@/components/ui/press";
import { haptic } from "@/lib/haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { ReactionBadge, ReactionChip, ReactionGlyph } from "@/components/reaction-icons";
import {
  formatReactionCount,
  loadReactionsForPost,
  REACTION_LABELS,
  REACTION_ORDER,
  REACTION_UI,
  topReactions,
  totalFromCounts,
  type PostReactions,
} from "@/lib/reactions";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import type { FeedPost, ReactionKind, Reactor } from "@/lib/types";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { profilePath } from "@/lib/profiles";
import { router } from "expo-router";

const META = Object.fromEntries(REACTION_UI.map((r) => [r.id, r])) as Record<
  ReactionKind,
  (typeof REACTION_UI)[number]
>;

type Tab = "all" | ReactionKind;

export function ReactionSummary({
  post,
  counts,
  total,
  reactors,
}: {
  post: FeedPost;
  counts?: FeedPost["reaction_counts"];
  total: number;
  reactors?: Reactor[];
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [open, setOpen] = useState(false);

  const tops = topReactions(counts, 3);
  const icons = tops.length ? tops : total > 0 ? (["like"] as ReactionKind[]) : [];

  if (total <= 0) return null;

  return (
    <>
      <Touchable
        onPress={() => setOpen(true)}
        hitSlop={10}
        scaleTo={0.97}
        haptics="selection"
        style={styles.summaryBtn}
        accessibilityLabel={`${total} reaction${total === 1 ? "" : "s"}. See who reacted.`}
      >
        <View style={styles.chipStack}>
          {icons.map((id, i) => (
            <ReactionChip
              key={id}
              kind={id}
              size={20}
              ringColor={colors.card}
              zIndex={icons.length - i}
              // Overlap scales with the disc: -4 at 20px left too much of each
              // glyph covered, so the stack read as one shape.
              marginLeft={i > 0 ? -6 : 0}
            />
          ))}
        </View>
        <Text style={styles.summaryCount}>{formatReactionCount(total)}</Text>
      </Touchable>

      <ReactionDetailsSheet
        open={open}
        onClose={() => setOpen(false)}
        postId={post.id}
        seedCounts={counts}
        seedReactors={reactors}
        seedTotal={total}
      />
    </>
  );
}

function ReactionDetailsSheet({
  open,
  onClose,
  postId,
  seedCounts,
  seedReactors,
  seedTotal,
}: {
  open: boolean;
  onClose: () => void;
  postId: string;
  seedCounts?: FeedPost["reaction_counts"];
  seedReactors?: Reactor[];
  seedTotal: number;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useStyles();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [tab, setTab] = useState<Tab>("all");
  const [people, setPeople] = useState<Reactor[]>(seedReactors ?? []);
  const [counts, setCounts] = useState(seedCounts);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = Math.max(seedTotal, totalFromCounts(counts));

  useEffect(() => {
    if (!open) return;
    haptic("medium");
    setTab("all");
    setError(null);
    setPeople(seedReactors ?? []);
    setCounts(seedCounts);

    if (!/^[0-9a-f-]{36}$/i.test(postId)) return;

    let cancelled = false;
    setLoading(true);
    void loadReactionsForPost(postId, myId)
      .then((r: PostReactions) => {
        if (cancelled) return;
        setPeople(r.reactors);
        setCounts(r.counts);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Couldn’t load reactions");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, postId, myId, seedCounts, seedReactors]);

  const tabs = useMemo(() => {
    const list: { id: Tab; label: string; count: number }[] = [
      { id: "all", label: "All", count: total },
    ];
    for (const id of REACTION_ORDER) {
      const n = counts?.[id] || 0;
      if (n > 0) {
        list.push({ id, label: REACTION_LABELS[id], count: n });
      }
    }
    return list;
  }, [counts, total]);

  const filtered = tab === "all" ? people : people.filter((r) => r.reaction === tab);

  function openProfile(userId: string) {
    onClose();
    router.push(profilePath({ id: userId, selfId: myId }) as never);
  }

  // navigationBarTranslucent, together with statusBarTranslucent, is what lets
  // this modal's window reach the bottom of the screen. Without it the window
  // stopped above the navigation bar, the sheet was cut off at that line, and the
  // floating tab bar showed through the gap.
  return (
    <Modal
      visible={open}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={onClose}
    >
      <View style={styles.sheetRoot}>
        <Animated.View entering={FadeIn.duration(160)} style={StyleSheet.absoluteFill}>
          <Pressable style={styles.sheetBackdrop} onPress={onClose} />
        </Animated.View>
        <Animated.View
          entering={SlideInDown.springify().damping(18).stiffness(220).mass(0.8)}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
        >
          <View style={styles.handle} />
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>Reactions</Text>
            <Text style={styles.sheetSub}>{total} total</Text>
          </View>

          {/* Filter chips */}
          <View style={styles.tabRow}>
            {tabs.map((t) => {
              const on = tab === t.id;
              return (
                <Touchable
                  key={t.id}
                  onPress={() => setTab(t.id)}
                  haptics="selection"
                  scaleTo={0.96}
                  style={[
                    styles.tabChip,
                    on && {
                      backgroundColor:
                        t.id === "all" ? colors.blueSoft : `${META[t.id as ReactionKind]?.color ?? colors.blue}22`,
                      borderColor:
                        t.id === "all" ? colors.blue : META[t.id as ReactionKind]?.color ?? colors.blue,
                    },
                  ]}
                >
                  {t.id !== "all" ? (
                    <ReactionGlyph
                      kind={t.id as ReactionKind}
                      size={13}
                      color={
                        (META[t.id as ReactionKind]?.color ?? colors.blue) as string
                      }
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.tabText,
                      on && {
                        color:
                          t.id === "all"
                            ? colors.blue
                            : META[t.id as ReactionKind]?.color ?? colors.blue,
                      },
                    ]}
                  >
                    {t.label} {t.count}
                  </Text>
                </Touchable>
              );
            })}
          </View>

          {loading ? (
            <ActivityIndicator color={colors.blue} style={{ marginVertical: 28 }} />
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : filtered.length === 0 ? (
            <Text style={styles.empty}>No one here yet.</Text>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) => `${item.userId}-${item.reaction}`}
              style={styles.list}
              showsVerticalScrollIndicator={false}
              ItemSeparatorComponent={() => <View style={styles.personDivider} />}
              renderItem={({ item, index }) => {
                return (
                  <Animated.View entering={FadeInDown.delay(Math.min(index * 22, 160)).duration(180)}>
                  <Touchable style={styles.person} onPress={() => openProfile(item.userId)} haptics="selection">
                    <Avatar name={item.name} uri={item.avatarUrl} size={40} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.personName} numberOfLines={1}>
                        {item.name}
                        {item.userId === myId ? " · You" : ""}
                      </Text>
                      <Text style={styles.personMeta} numberOfLines={1}>
                        {[item.role, item.company].filter(Boolean).join(" · ") ||
                          REACTION_LABELS[item.reaction]}
                      </Text>
                    </View>
                    <ReactionBadge kind={item.reaction} size={34} />
                  </Touchable>
                  </Animated.View>
                );
              }}
            />
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  /**
   * 44pt tall. This was paddingVertical: 2 around a 15px chip — about 19px, and
   * even with hitSlop it fell short of the minimum touch target for a control that
   * opens a sheet.
   */
  summaryBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 7,
    minHeight: 44,
    paddingRight: 6,
  },
  chipStack: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  /**
   * The count is the point of this row, so it takes text colour rather than muted.
   * At muted 12 it was the faintest element in the group it was meant to quantify.
   * tabular-nums keeps the stack from shifting as the number grows.
   */
  summaryCount: {
    color: c.text,
    fontSize: 14,
    fontWeight: "800" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
  },

  sheetRoot: { flex: 1, justifyContent: "flex-end" as const },
  sheetBackdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "72%",
    paddingTop: 8,
    // Rounded top corners only clip their content when overflow is hidden;
    // without it a scrolling row paints over the curve.
    overflow: "hidden" as const,
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.hairline,
    marginBottom: 10,
  },
  sheetHead: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  sheetSub: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  tabRow: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  tabChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.bg,
  },
  tabText: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  list: { paddingHorizontal: 8 },
  person: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  /* The separator belongs BETWEEN people, not under the last one. It starts
     past the avatar so the list reads as one column rather than a table. */
  personDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: c.border,
    marginLeft: 58,
  },
  personName: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  personMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  empty: {
    textAlign: "center" as const,
    color: c.muted,
    paddingVertical: 28,
    fontWeight: "600" as const,
  },
  error: {
    textAlign: "center" as const,
    color: c.danger,
    paddingVertical: 28,
    fontWeight: "600" as const,
  },
}));
