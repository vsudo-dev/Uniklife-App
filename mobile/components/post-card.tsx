import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { Avatar } from "@/components/avatar";
import { PressableScale } from "@/components/pressable-scale";
import { PostMediaCarousel } from "@/components/post-media";
import { PostPoll } from "@/components/post-poll";
import { ReportSheet } from "@/components/report-sheet";
import { deletePostRemote, REACTION_META, relTime, setPostReaction } from "@/lib/feed";
import type { FeedPost, Poll, ReactionKind } from "@/lib/types";
import { useSession } from "@/providers/session-provider";
import { colors } from "@/lib/theme";

const KIND: Record<
  string,
  { label: string; icon: keyof typeof Ionicons.glyphMap; bg: string; fg: string }
> = {
  requirement: {
    label: "Requirement",
    icon: "briefcase-outline",
    bg: "#38271a",
    fg: "#fdba74",
  },
  achievement: {
    label: "Achievement",
    icon: "trophy-outline",
    bg: "#3b2f12",
    fg: "#fbbf24",
  },
  question: {
    label: "Question",
    icon: "help-circle-outline",
    bg: "#1e2a3d",
    fg: "#93c5fd",
  },
  poll: {
    label: "Poll",
    icon: "stats-chart-outline",
    bg: "#1a2e35",
    fg: "#5eead4",
  },
  event: {
    label: "Event",
    icon: "calendar-outline",
    bg: "#2d1f33",
    fg: "#e9d5ff",
  },
};

type Props = {
  post: FeedPost;
  index: number;
  /** Called after a successful delete so the feed can drop the row. */
  onDeleted?: (postId: string) => void;
};

export function PostCard({ post, index, onDeleted }: Props) {
  const { session } = useSession();
  const myId = session?.user?.id;
  const isOwner = !!(myId && post.author_id && post.author_id === myId);

  const [reaction, setReaction] = useState<ReactionKind | null>(post.my_reaction ?? null);
  const [likes, setLikes] = useState(post.like_count ?? 0);
  const [picker, setPicker] = useState(false);
  const [poll, setPoll] = useState<Poll | undefined>(post.poll);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [hidden, setHidden] = useState(false);

  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    setPoll(post.poll);
  }, [post.id, post.poll]);

  const author = post.author ?? {
    id: "",
    name: "Unikbiz member",
  };
  const kind = poll ? "poll" : post.kind;
  const kindMeta = kind && kind !== "update" ? KIND[kind] : null;
  const body = (post.text || "").trim();
  const hasMedia = (post.media?.length ?? 0) > 0;
  const activeReaction = REACTION_META.find((r) => r.id === reaction);

  async function applyReaction(next: ReactionKind | null) {
    const prev = reaction;
    const same = prev === next;
    const cleared = same || next === null;
    const newReaction = cleared ? null : next;

    setReaction(newReaction);
    if (!prev && newReaction) setLikes((v) => v + 1);
    else if (prev && !newReaction) setLikes((v) => Math.max(0, v - 1));

    scale.value = withSequence(withSpring(1.25), withSpring(1));
    setPicker(false);

    const ok = await setPostReaction(post.id, newReaction);
    if (!ok) {
      setReaction(prev);
      if (!prev && newReaction) setLikes((v) => Math.max(0, v - 1));
      else if (prev && !newReaction) setLikes((v) => v + 1);
    }
  }

  function confirmDelete() {
    setMenuOpen(false);
    Alert.alert("Delete this post?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete post",
        style: "destructive",
        onPress: () => void doDelete(),
      },
    ]);
  }

  async function doDelete() {
    setDeleting(true);
    // Optimistic hide
    setHidden(true);
    const res = await deletePostRemote(post.id);
    setDeleting(false);
    if (res.error) {
      setHidden(false);
      Alert.alert("Could not delete", res.error);
      return;
    }
    onDeleted?.(post.id);
  }

  if (hidden) return null;

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 40, 320)).springify()}
      style={styles.card}
    >
      <View style={styles.header}>
        <Avatar name={author.name} uri={author.avatar_url} />
        <View style={styles.author}>
          <Text style={styles.name} numberOfLines={1}>
            {author.name}
            {author.verified ? <Text style={styles.verify}> ✓</Text> : null}
            <Text style={styles.metaInline}>{"  ·  " + relTime(post.created_at)}</Text>
          </Text>
          {[author.role, author.company, author.city].filter(Boolean).length ? (
            <Text style={styles.meta} numberOfLines={1}>
              {[author.role, author.company, author.city].filter(Boolean).join(" · ")}
            </Text>
          ) : null}
        </View>
        {kindMeta ? (
          <View style={[styles.kindChip, { backgroundColor: kindMeta.bg }]}>
            <Ionicons name={kindMeta.icon} size={13} color={kindMeta.fg} />
            <Text style={[styles.kindText, { color: kindMeta.fg }]}>{kindMeta.label}</Text>
          </View>
        ) : null}
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={10}
          style={styles.moreBtn}
          accessibilityLabel="More options"
        >
          {deleting ? (
            <ActivityIndicator size="small" color={colors.muted} />
          ) : (
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
          )}
        </Pressable>
      </View>

      {body ? <Text style={styles.body}>{body}</Text> : null}

      {poll ? (
        <PostPoll
          postId={post.id}
          poll={poll}
          postText={body}
          onChange={(next) => setPoll(next)}
        />
      ) : null}

      {post.kind === "requirement" && !poll && (
        <View style={styles.requirement}>
          <Ionicons name="briefcase-outline" size={18} color={colors.orange} />
          <View style={{ flex: 1 }}>
            <Text style={styles.requirementTitle}>Business requirement</Text>
            <Text style={styles.requirementSub}>
              {post.rfq?.qty || post.rfq?.budget || post.rfq?.city
                ? [post.rfq.qty, post.rfq.budget, post.rfq.city].filter(Boolean).join(" · ")
                : "Looking for suppliers / partners — respond if you can help"}
            </Text>
          </View>
        </View>
      )}

      {hasMedia ? <PostMediaCarousel items={post.media} /> : null}

      <View style={styles.stats}>
        <Text style={styles.statsText}>
          {activeReaction ? `${activeReaction.emoji} ` : ""}
          {likes} · {post.comment_count} comments · {post.share_count} shares
        </Text>
      </View>

      <View style={styles.actions}>
        <View style={styles.reactWrap}>
          <Pressable
            onPress={() => applyReaction(reaction ? null : "like")}
            onLongPress={() => setPicker((v) => !v)}
            delayLongPress={280}
            style={styles.action}
          >
            <Animated.View style={anim}>
              {activeReaction ? (
                <Text style={styles.emoji}>{activeReaction.emoji}</Text>
              ) : (
                <Ionicons name="thumbs-up-outline" size={21} color={colors.muted} />
              )}
            </Animated.View>
            <Text
              style={[
                styles.count,
                activeReaction ? { color: activeReaction.color, fontWeight: "800" } : null,
              ]}
            >
              {activeReaction?.label ?? "Like"}
            </Text>
          </Pressable>

          {picker && (
            <View style={styles.picker}>
              {REACTION_META.map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => applyReaction(r.id)}
                  style={[styles.pickerItem, reaction === r.id && styles.pickerOn]}
                >
                  <Text style={styles.pickerEmoji}>{r.emoji}</Text>
                  <Text style={styles.pickerLabel}>{r.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <PressableScale style={styles.action}>
          <Ionicons name="chatbubble-outline" size={20} color={colors.muted} />
          <Text style={styles.count}>Comment</Text>
        </PressableScale>
        <PressableScale style={styles.action}>
          <Ionicons name="paper-plane-outline" size={20} color={colors.muted} />
          <Text style={styles.count}>Share</Text>
        </PressableScale>
      </View>

      {/* Overflow menu — same actions as web: delete (owner) / report (others) */}
      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={styles.menuCard}>
            {isOwner ? (
              <Pressable onPress={confirmDelete} style={styles.menuItem}>
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
                <Text style={[styles.menuText, { color: colors.danger }]}>Delete post</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  setMenuOpen(false);
                  setReportOpen(true);
                }}
                style={styles.menuItem}
              >
                <Ionicons name="flag-outline" size={18} color={colors.danger} />
                <Text style={styles.menuText}>Report post</Text>
              </Pressable>
            )}
            <Pressable onPress={() => setMenuOpen(false)} style={[styles.menuItem, styles.menuCancel]}>
              <Text style={[styles.menuText, { color: colors.muted }]}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        subjectId={post.id}
        subjectLabel={author.name}
        onSubmitted={() =>
          Alert.alert("Report submitted", "Thanks — our team will review this post.")
        }
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  header: { flexDirection: "row", alignItems: "center" },
  author: { flex: 1, marginLeft: 10, minWidth: 0 },
  name: { color: colors.text, fontWeight: "700", fontSize: 15 },
  verify: { color: colors.blue },
  meta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  metaInline: { color: colors.muted, fontSize: 12, fontWeight: "500" },
  kindChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    marginRight: 4,
  },
  kindText: { fontSize: 11, fontWeight: "800" },
  moreBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
  },
  requirement: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: "#38271a",
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  requirementTitle: { color: "#fdba74", fontWeight: "800", fontSize: 13 },
  requirementSub: { color: "#fdba74cc", fontSize: 12, marginTop: 2, lineHeight: 17 },
  stats: { marginTop: 12 },
  statsText: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  actions: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 10,
    paddingTop: 8,
    flexDirection: "row",
    justifyContent: "space-around",
  },
  reactWrap: { position: "relative" },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  count: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  emoji: { fontSize: 18 },
  picker: {
    position: "absolute",
    bottom: 40,
    left: -8,
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 999,
    padding: 6,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
    zIndex: 10,
  },
  pickerItem: {
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    minWidth: 52,
  },
  pickerOn: { backgroundColor: colors.softBlue },
  pickerEmoji: { fontSize: 20 },
  pickerLabel: { fontSize: 9, fontWeight: "700", color: colors.muted, marginTop: 2 },
  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.4)",
    justifyContent: "flex-end",
    padding: 16,
  },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  menuCancel: { justifyContent: "center", borderBottomWidth: 0 },
  menuText: { color: colors.text, fontSize: 15, fontWeight: "700" },
});
