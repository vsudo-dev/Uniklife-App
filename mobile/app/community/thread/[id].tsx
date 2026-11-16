/**
 * A community thread, opened.
 *
 * This screen is why "threads" were the worst part of the app: the discussions tab
 * rendered every thread as a static card with no tap target, so you could start a
 * conversation and then never read it, reply to it, or remove it. The thread existed
 * in the database and had no way in.
 *
 * Reddit's shape, not a chat's: the original post keeps its own weight at the top,
 * replies read top-to-bottom oldest-first so the discussion follows in order, and the
 * composer stays pinned so replying never means hunting for a button. Chat is the
 * other tab and is deliberately a different thing — see the community screen.
 */
import { CommunityGate } from "@/components/community-gate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Pin, Trash2, ArrowUp } from "@/components/ui/app-icon";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { Avatar } from "@/components/avatar";
import { Touchable } from "@/components/ui/press";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import {
  communityRelTime,
  deleteDiscussion,
  deleteDiscussionReply,
  fetchDiscussion,
  listDiscussionReplies,
  postDiscussionReply,
  type DiscussionReply,
} from "@/lib/community-ops";
import { key } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { confirm, toastError, toastInfo, toastSuccess } from "@/lib/feedback";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/* Nothing community-shaped mounts (or queries) until surface.communities is
   positively on — see components/community-gate.tsx. */
export default function ThreadScreenGated() {
  return (
    <CommunityGate>
      <ThreadScreen />
    </CommunityGate>
  );
}

function ThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = String(id ?? "");
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  /* Same gate as the community screen this thread lives under. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.communities) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home" as never);
  }, [surfaces.ready, surfaces.communities]);

  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const listRef = useRef<FlatList<DiscussionReply>>(null);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const { data: thread, loading: loadingThread, refresh: reloadThread } = useCached(
    threadId ? key("discussion", threadId, userId ?? "anon") : null,
    () => fetchDiscussion(threadId, userId ?? null),
    { ttl: 30_000 },
  );

  const {
    data: replies = [],
    loading: loadingReplies,
    refresh: reloadReplies,
  } = useCached(
    threadId ? key("discussion-replies", threadId, userId ?? "anon") : null,
    () => listDiscussionReplies(threadId, userId ?? null),
    { ttl: 20_000 },
  );

  const headerH = glassHeaderHeight(insets.top);

  async function send() {
    const body = draft.trim();
    if (!body) return;
    if (!userId) return toastInfo("Sign in to reply");
    setSending(true);
    const res = await postDiscussionReply(threadId, userId, body);
    setSending(false);
    if (res.error) return toastError("Could not reply", res.error);
    setDraft("");
    await Promise.all([reloadReplies(), reloadThread()]);
    // The newest reply is at the bottom, which is where the reader now wants to be.
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
  }

  const removeThread = useCallback(async () => {
    const ok = await confirm({
      title: "Delete this thread?",
      message: "The thread and every reply on it are removed. This cannot be undone.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const res = await deleteDiscussion(threadId);
    if (res.error) return toastError("Could not delete", res.error);
    toastSuccess("Thread deleted");
    router.back();
  }, [threadId]);

  const removeReply = useCallback(
    async (reply: DiscussionReply) => {
      const ok = await confirm({
        title: "Delete this reply?",
        confirmLabel: "Delete",
        tone: "danger",
      });
      if (!ok) return;
      const res = await deleteDiscussionReply(reply.id);
      if (res.error) return toastError("Could not delete", res.error);
      await Promise.all([reloadReplies(), reloadThread()]);
    },
    [reloadReplies, reloadThread],
  );

  const header = useMemo(
    () =>
      thread ? (
        <View style={s.op}>
          <View style={s.opTop}>
            {thread.tag ? (
              <View style={s.tag}>
                <Text style={s.tagText}>{thread.tag}</Text>
              </View>
            ) : null}
            {thread.pinned ? (
              <View style={[s.tag, s.tagPin]}>
                <Pin size={10} color={colors.blue} strokeWidth={2} />
                <Text style={[s.tagText, { color: colors.blue }]}>Pinned</Text>
              </View>
            ) : null}
            {thread.solved ? (
              <View style={[s.tag, s.tagSolved]}>
                <Text style={[s.tagText, { color: colors.green }]}>Solved</Text>
              </View>
            ) : null}
          </View>

          <Text style={s.opTitle}>{thread.title}</Text>
          {thread.body ? <Text style={s.opBody}>{thread.body}</Text> : null}

          <View style={s.opMeta}>
            <Text style={s.opMetaText}>
              {thread.authorName} · {communityRelTime(thread.createdAt)}
            </Text>
            {thread.mine ? (
              <Touchable onPress={removeThread} style={s.deleteBtn} hitSlop={8}>
                <Trash2 size={14} color={colors.danger} strokeWidth={2} />
                <Text style={s.deleteBtnText}>Delete</Text>
              </Touchable>
            ) : null}
          </View>

          <View style={s.divider} />
          <Text style={s.replyHead}>
            {thread.replyCount === 1 ? "1 reply" : `${thread.replyCount} replies`}
          </Text>
        </View>
      ) : null,
    [thread, colors, s, removeThread],
  );

  if (!threadId) return null;

  return (
    <View style={s.screen}>
      <GlassHeader title="Thread" onBack={() => router.back()} />

      {/* Plain View — see the composer below, lifted by useKeyboardInset(). */}
      <View style={s.flex}>
        {loadingThread && !thread ? (
          <View style={s.center}>
            <ActivityIndicator color={colors.blue} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={replies}
            keyExtractor={(r) => r.id}
            ListHeaderComponent={header}
            contentContainerStyle={{ paddingTop: headerH + 8, paddingBottom: 12 }}
            ListEmptyComponent={
              loadingReplies ? null : (
                <View style={s.empty}>
                  <Text style={s.emptyTitle}>No replies yet</Text>
                  <Text style={s.emptyCopy}>Be the first to say something.</Text>
                </View>
              )
            }
            renderItem={({ item }) => <ReplyRow reply={item} onDelete={removeReply} />}
            // Replies are short and the list is capped at 200, so a modest window
            // keeps scrolling smooth without holding every row mounted.
            initialNumToRender={12}
            maxToRenderPerBatch={10}
            windowSize={7}
            removeClippedSubviews
            keyboardShouldPersistTaps="handled"
          />
        )}

        <View style={[s.composer, { marginBottom: kb, paddingBottom: kb > 0 ? 10 : Math.max(insets.bottom, 10) }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a reply…"
            placeholderTextColor={colors.muted}
            style={s.input}
            multiline
          />
          <Touchable
            onPress={() => void send()}
            disabled={sending || !draft.trim()}
            style={[s.send, (!draft.trim() || sending) && s.sendOff]}
          >
            <ArrowUp size={18} color="#fff" strokeWidth={2.4} />
          </Touchable>
        </View>
      </View>
    </View>
  );
}

/** One reply. Memo-free on purpose: rows are cheap and the list is short. */
function ReplyRow({
  reply,
  onDelete,
}: {
  reply: DiscussionReply;
  onDelete: (r: DiscussionReply) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.reply}>
      <Avatar name={reply.authorName} uri={reply.authorAvatar} size={30} />
      <View style={s.replyBody}>
        <View style={s.replyHeadRow}>
          <Text style={s.replyAuthor} numberOfLines={1}>
            {reply.authorName}
          </Text>
          <Text style={s.replyTime}>{communityRelTime(reply.createdAt)}</Text>
          {reply.mine ? (
            <Touchable onPress={() => onDelete(reply)} hitSlop={8} style={s.replyDelete}>
              <Trash2 size={13} color={colors.muted} strokeWidth={2} />
            </Touchable>
          ) : null}
        </View>
        <Text style={s.replyText}>{reply.body}</Text>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  op: {
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  opTop: { flexDirection: "row", gap: 6, marginBottom: 8 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  tagPin: { backgroundColor: colors.softBlue },
  tagSolved: { backgroundColor: colors.softMint },
  tagText: { fontSize: 11, fontWeight: "800", color: colors.muted },

  opTitle: { fontSize: 19, fontWeight: "800", color: colors.text, lineHeight: 25 },
  opBody: { marginTop: 8, fontSize: 15, lineHeight: 22, color: colors.text },
  opMeta: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  opMetaText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  deleteBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  deleteBtnText: { fontSize: 12, fontWeight: "800", color: colors.danger },

  divider: { height: 1, backgroundColor: colors.hairline, marginTop: 12 },
  replyHead: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: "800",
    color: colors.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },

  reply: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  replyBody: { flex: 1 },
  replyHeadRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  replyAuthor: { fontSize: 13, fontWeight: "800", color: colors.text, flexShrink: 1 },
  replyTime: { fontSize: 11, fontWeight: "600", color: colors.muted },
  replyDelete: { marginLeft: "auto" },
  replyText: { marginTop: 2, fontSize: 14, lineHeight: 20, color: colors.text },

  empty: { alignItems: "center", paddingVertical: 40, gap: 4 },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: colors.text },
  emptyCopy: { fontSize: 13, color: colors.muted },

  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blue,
  },
  sendOff: { opacity: 0.4 },
}));

