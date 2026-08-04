import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewToken,
} from "react-native";
import { ShareIcon } from "@/components/ui/share-icon";
import { Touchable } from "@/components/ui/press";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { key, update } from "@/lib/query-cache";
import { useMe } from "@/lib/me";
import { useCached } from "@/lib/use-cached";
import { onColor } from "@/lib/color";
import { toastError, toastInfo, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { useVideoAspect } from "@/lib/video-aspect";
import { setPostReaction } from "@/lib/feed";
import { isRealId } from "@/lib/rfq";
import { profilePath, toggleSavedPost } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import type { FeedPost, PostMedia, Profile, ReactionKind } from "@/lib/types";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

/** Optional live reaction state, so a reel opened from a feed card stays in
 *  sync with that card's reaction (and writes back to it). */
export type ReelReactionState = { reaction: ReactionKind | null; total: number };

type Reel = { key: string; post: FeedPost; media: PostMedia };
type CommentRow = {
  id: string;
  text: string;
  createdAt: string;
  author: Profile;
};

function compactCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  return String(Math.max(0, value));
}

function postUrl(postId: string) {
  const origin = (
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.EXPO_PUBLIC_WEB_URL ||
    process.env.EXPO_PUBLIC_SITE_URL ||
    "https://unikbiz.com"
  ).replace(/\/$/, "");
  return `${origin}/post/${encodeURIComponent(postId)}`;
}

export function VideoReelFeed({
  posts,
  topInset = 0,
  reactionByPost,
  onReactPost,
  initialPostId,
}: {
  posts: FeedPost[];
  /** Space to clear the status bar / notch when shown full-screen. */
  topInset?: number;
  /** Controlled reaction per post id — keeps the reel in sync with the feed card. */
  reactionByPost?: Record<string, ReelReactionState>;
  /** Bubble a reaction change back to the feed card (which owns the DB write). */
  onReactPost?: (postId: string, reaction: ReactionKind | null) => void;
  /**
   * Open on this post's video instead of the first.
   *
   * Keyed by post id rather than an index because `reels` is a FLATTENED
   * post x video-media list — a post with two videos occupies two slots, so a
   * caller's post index would not line up.
   */
  initialPostId?: string;
}) {
  const [viewportH, setViewportH] = useState(1);
  const [commentPost, setCommentPost] = useState<FeedPost | null>(null);
  const [sharePost, setSharePost] = useState<FeedPost | null>(null);
  // Pause playback (incl. unmuted audio) whenever this screen loses focus —
  // switching bottom tabs or pushing a route must never leave a reel playing.
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [commentAdjustments, setCommentAdjustments] = useState<Record<string, number>>({});
  const [shareAdjustments, setShareAdjustments] = useState<Record<string, number>>({});

  /**
   * Audio is ON when the reel opens — going full-screen is an explicit request
   * to watch, unlike the muted autoplay in the feed.
   *
   * Held here rather than per card so the choice survives swiping: mute on one
   * video and the next one stays muted, instead of every swipe resetting to
   * unmuted.
   */
  const [muted, setMuted] = useState(false);

  const reels = useMemo<Reel[]>(
    () =>
      posts.flatMap((post) =>
        (post.media ?? [])
          .filter((media) => media.kind === "video")
          .map((media) => ({ key: `${post.id}:${media.id}`, post, media })),
      ),
    [posts],
  );

  /** Slot of the post the viewer tapped; 0 when unspecified or not found. */
  const initialIndex = useMemo(() => {
    if (!initialPostId) return 0;
    const at = reels.findIndex((r) => r.post.id === initialPostId);
    return at >= 0 ? at : 0;
  }, [reels, initialPostId]);

  // Seeded from initialIndex so the tapped video is the one that plays on open.
  // Left at 0, the first reel would autoplay for the frame or two before
  // onViewableItemsChanged fires — audible, and it burns the single Android
  // decoder on the wrong video.
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  // A remount for a different post (tapping a second video without unmounting)
  // has to re-point the active index.
  useEffect(() => {
    setActiveIndex(initialIndex);
  }, [initialIndex]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<Reel>[] }) => {
      const next = viewableItems.find((token) => token.isViewable)?.index;
      if (typeof next === "number") setActiveIndex(next);
    },
  ).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 75, minimumViewTime: 120 }).current;

  if (!reels.length) {
    return (
      <View style={styles.empty}>
        <Ionicons name="videocam-outline" size={38} color="rgba(255,255,255,0.55)" />
        <Text style={styles.emptyTitle}>No videos yet</Text>
        <Text style={styles.emptyCopy}>New videos from your network will appear here.</Text>
      </View>
    );
  }

  return (
    <View
      style={styles.feed}
      onLayout={(event) => setViewportH(Math.max(1, Math.round(event.nativeEvent.layout.height)))}
    >
      {/* Mount the pager only once the strip height is known — a first layout
          at the wrong size leaves Android paging misaligned (cards offset,
          overlays clipped). keyed by height so size changes remount cleanly. */}
      {viewportH > 1 ? (
      <FlatList
        key={viewportH}
        data={reels}
        keyExtractor={(item) => item.key}
        pagingEnabled
        bounces={false}
        decelerationRate="fast"
        snapToInterval={viewportH}
        snapToAlignment="start"
        disableIntervalMomentum
        showsVerticalScrollIndicator={false}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        windowSize={5}
        removeClippedSubviews
        // Open on the tapped video. Safe with getItemLayout below (every row is
        // exactly viewportH), which is what initialScrollIndex needs to jump
        // without measuring.
        initialScrollIndex={initialIndex}
        getItemLayout={(_, index) => ({ length: viewportH, offset: viewportH * index, index })}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        renderItem={({ item, index }) => (
          <ReelCard
            reel={item}
            height={viewportH}
            topInset={topInset}
            active={focused && index === activeIndex && !commentPost && !sharePost}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            commentCount={(item.post.comment_count ?? 0) + (commentAdjustments[item.post.id] ?? 0)}
            shareCount={(item.post.share_count ?? 0) + (shareAdjustments[item.post.id] ?? 0)}
            controlledReaction={reactionByPost?.[item.post.id]}
            onReact={onReactPost ? (r) => onReactPost(item.post.id, r) : undefined}
            onComment={() => setCommentPost(item.post)}
            onShare={() => setSharePost(item.post)}
          />
        )}
      />
      ) : null}

      <CommentsSheet
        post={commentPost}
        onClose={() => setCommentPost(null)}
        onAdded={(postId) =>
          setCommentAdjustments((current) => ({ ...current, [postId]: (current[postId] ?? 0) + 1 }))
        }
      />
      <ShareSheet
        post={sharePost}
        onClose={() => setSharePost(null)}
        onShared={(postId) =>
          setShareAdjustments((current) => ({ ...current, [postId]: (current[postId] ?? 0) + 1 }))
        }
      />
    </View>
  );
}

function ReelCard({
  reel,
  height,
  topInset = 0,
  active,
  muted,
  onToggleMute,
  commentCount,
  shareCount,
  controlledReaction,
  onReact,
  onComment,
  onShare,
}: {
  reel: Reel;
  height: number;
  topInset?: number;
  active: boolean;
  /** Reel-wide audio preference — starts unmuted, persists across swipes. */
  muted: boolean;
  onToggleMute: () => void;
  commentCount: number;
  shareCount: number;
  /** When provided, the feed card owns the reaction — reel mirrors it. */
  controlledReaction?: ReelReactionState;
  onReact?: (reaction: ReactionKind | null) => void;
  onComment: () => void;
  onShare: () => void;
}) {
  const { session } = useSession();
  const author = reel.post.author ?? { id: reel.post.author_id || "", name: "Unikbiz member" };
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [localLiked, setLocalLiked] = useState(reel.post.my_reaction != null);
  const [localLikes, setLocalLikes] = useState(reel.post.like_count ?? 0);
  const [saved, setSaved] = useState(false);
  const [trackW, setTrackW] = useState(0);

  // Controlled by the feed card when opened from a post; otherwise self-managed
  // (e.g. a standalone reels feed). Either way `liked`/`likes` drive the UI.
  const controlled = controlledReaction != null;
  const liked = controlled ? controlledReaction.reaction != null : localLiked;
  const likes = controlled ? controlledReaction.total : localLikes;

  const player = useVideoPlayer(
    {
      uri: reel.media.url,
      metadata: {
        title: reel.post.text?.slice(0, 80) || `Video by ${author.name}`,
        artist: author.name,
        artwork: author.avatar_url,
      },
    },
    (instance) => {
      instance.loop = true;
      // Reels open with sound. The effect below keeps this in step with the
      // reel-wide preference as the viewer toggles and swipes.
      instance.muted = muted;
      instance.timeUpdateEventInterval = 0.25;
    },
  );

  // Mirror the shared preference onto this player. Needed because the init
  // callback above runs once at creation, while `muted` can change afterwards
  // (the viewer toggles it, possibly on a different card).
  useEffect(() => {
    player.muted = muted;
  }, [muted, player]);

  useEffect(() => {
    const subscriptions = [
      player.addListener("playingChange", ({ isPlaying }) => setPlaying(isPlaying)),
      player.addListener("statusChange", ({ status }) => setBuffering(status === "loading")),
      player.addListener("timeUpdate", ({ currentTime }) => {
        setTime(currentTime);
        if (player.duration > 0) setDuration(player.duration);
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [player]);

  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [active, player]);

  // Vertical videos fill the reel (cover); landscape videos play letterboxed
  // (contain) inside the same vertical strip — full picture, never cropped.
  const aspect = useVideoAspect(player);
  const videoFit = aspect != null && aspect >= 1 ? "contain" : "cover";

  const progress = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;

  function openProfile() {
    if (!author.id) return;
    router.push(profilePath({ id: author.id, handle: author.handle, selfId: session?.user?.id }) as never);
  }

  async function toggleLike() {
    const next = !liked;
    haptic("selection");
    if (controlled) {
      // The feed card applies the optimistic update + DB write and pushes the
      // new reaction back down through controlledReaction.
      onReact?.(next ? "like" : null);
      return;
    }
    setLocalLiked(next);
    setLocalLikes((current) => Math.max(0, current + (next ? 1 : -1)));
    const ok = await setPostReaction(reel.post.id, next ? "like" : null);
    if (!ok) {
      setLocalLiked(!next);
      setLocalLikes((current) => Math.max(0, current + (next ? -1 : 1)));
    }
  }

  async function toggleSave() {
    const next = await toggleSavedPost(reel.post.id);
    setSaved(next);
    haptic("selection");
  }

  return (
    <View style={[styles.reel, { height }]}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit={videoFit}
        nativeControls={false}
        fullscreenOptions={{ enable: false }}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => (player.playing ? player.pause() : player.play())}
        accessibilityLabel={playing ? "Pause video" : "Play video"}
      />

      <LinearGradient
        colors={["rgba(0,0,0,0.38)", "transparent", "transparent", "rgba(0,0,0,0.82)"]}
        locations={[0, 0.2, 0.54, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {!playing && !buffering ? (
        <View style={styles.centerPlay} pointerEvents="none">
          <Ionicons name="play" size={38} color="#fff" style={{ marginLeft: 4 }} />
        </View>
      ) : null}
      {buffering && active ? (
        <View style={styles.centerLoading} pointerEvents="none">
          <ActivityIndicator size="large" color="#fff" />
        </View>
      ) : null}

      <Touchable
        style={[styles.mute, { top: 12 + topInset }]}
        // Flips the reel-wide preference; the effect above applies it to this
        // player and to every other card, so the choice carries across swipes.
        onPress={onToggleMute}
        haptics="selection"
        scaleTo={0.88}
        accessibilityLabel={muted ? "Unmute video" : "Mute video"}
      >
        <Ionicons name={muted ? "volume-mute" : "volume-high"} size={18} color="#fff" />
      </Touchable>

      <View style={styles.reelBottom} pointerEvents="box-none">
        <View style={styles.reelCopy}>
          <Touchable style={styles.authorRow} onPress={openProfile}>
            <Avatar name={author.name} uri={author.avatar_url} size={42} />
            <View style={styles.authorMeta}>
              <View style={styles.authorNameRow}>
                <Text style={styles.authorName} numberOfLines={1}>{author.name}</Text>
                {/* White on video: the surface is a dark frame, so the brand blue
                    disappears into it. The only place an override is correct. */}
                {author.verified ? <VerifiedBadge size={14} color="#FFFFFF" /> : null}
              </View>
              {author.handle || author.company ? (
                <Text style={styles.authorHandle} numberOfLines={1}>
                  {author.handle ? `@${author.handle.replace(/^@/, "")}` : author.company}
                </Text>
              ) : null}
            </View>
            <View style={styles.profileButton}>
              <Text style={styles.profileButtonText}>View profile</Text>
            </View>
          </Touchable>

          {reel.post.text?.trim() ? (
            <Text style={styles.caption} numberOfLines={3}>{reel.post.text.trim()}</Text>
          ) : null}
          <Text style={styles.engagementSummary}>
            {compactCount(likes)} likes · {compactCount(commentCount)} comments
          </Text>
        </View>

        <View style={styles.actionRail}>
          <ReelAction
            icon={liked ? "heart" : "heart-outline"}
            color={liked ? "#FF3040" : "#fff"}
            label={compactCount(likes)}
            onPress={() => void toggleLike()}
          />
          <ReelAction icon="chatbubble-outline" label={compactCount(commentCount)} onPress={onComment} />
          <ReelAction icon="paper-plane-outline" label={compactCount(shareCount)} onPress={onShare} />
          <ReelAction
            icon={saved ? "bookmark" : "bookmark-outline"}
            label={saved ? "Saved" : "Save"}
            onPress={() => void toggleSave()}
          />
        </View>
      </View>

      <Pressable
        style={styles.timeline}
        onLayout={(event) => setTrackW(event.nativeEvent.layout.width)}
        onPress={(event) => {
          if (duration <= 0 || trackW <= 0) return;
          player.currentTime = Math.max(0, Math.min(duration, event.nativeEvent.locationX / trackW * duration));
        }}
      >
        <View style={[styles.timelineFill, { width: `${progress * 100}%` }]} />
      </Pressable>
    </View>
  );
}

function ReelAction({
  icon,
  label,
  color = "#fff",
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color?: string;
  onPress: () => void;
}) {
  return (
    <Touchable style={styles.action} onPress={onPress} hitSlop={6}>
      <View style={styles.actionIcon}>
        <Ionicons name={icon} size={27} color={color} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </Touchable>
  );
}

function CommentsSheet({
  post,
  onClose,
  onAdded,
}: {
  post: FeedPost | null;
  onClose: () => void;
  onAdded: (postId: string) => void;
}) {
  const { session } = useSession();
  // The platform profile — an optimistic comment must not flash the provider name and
  // then correct itself on refresh.
  const me = useMe();
  const { colors } = useTheme();
  const sheet = useSheetStyles();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!post || !supabase || !isRealId(post.id)) {
      setComments([]);
      return;
    }
    let live = true;
    setLoading(true);
    void supabase
      .from("comments")
      .select("id,text,created_at,author:profiles!comments_author_id_fkey(id,name,handle,avatar_url)")
      .eq("post_id", post.id)
      .is("parent_id", null)
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        if (!live) return;
        setComments(
          (data ?? []).map((raw) => {
            const row = raw as Record<string, unknown>;
            const authorRaw = Array.isArray(row.author) ? row.author[0] : row.author;
            const author = (authorRaw && typeof authorRaw === "object" ? authorRaw : {}) as Record<string, unknown>;
            return {
              id: String(row.id ?? ""),
              text: String(row.text ?? ""),
              createdAt: String(row.created_at ?? ""),
              author: {
                id: String(author.id ?? ""),
                name: String(author.name ?? "Member"),
                handle: typeof author.handle === "string" ? author.handle : undefined,
                avatar_url: typeof author.avatar_url === "string" ? author.avatar_url : undefined,
              },
            };
          }),
        );
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [post]);

  async function send() {
    const text = draft.trim();
    const userId = session?.user?.id;
    if (!post || !text || !userId || !supabase || !isRealId(post.id)) return;
    setSending(true);
    const { data, error } = await supabase
      .from("comments")
      .insert({ post_id: post.id, author_id: userId, text })
      .select("id,created_at")
      .single();
    setSending(false);
    if (error) {
      toastError("Couldn’t add comment", error.message);
      return;
    }
    const name = me.name;
    setComments((current) => [
      {
        id: String(data.id),
        text,
        createdAt: String(data.created_at),
        author: { id: userId, name },
      },
      ...current,
    ]);
    setDraft("");
    onAdded(post.id);
    haptic("success");
  }

  return (
    <Modal visible={!!post} transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheetRoot} behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} />
        <View style={sheet.sheet}>
          <View style={sheet.sheetHandle} />
          <View style={sheet.sheetHeader}>
            <Text style={sheet.sheetTitle}>Comments</Text>
            <Touchable onPress={onClose} style={sheet.sheetClose}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Touchable>
          </View>
          {loading ? (
            <ActivityIndicator style={{ flex: 1 }} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(item) => item.id}
              style={styles.commentList}
              contentContainerStyle={comments.length ? styles.commentListContent : styles.commentEmptyContent}
              ListEmptyComponent={<Text style={sheet.commentEmpty}>No comments yet. Start the conversation.</Text>}
              renderItem={({ item }) => (
                <View style={styles.commentRow}>
                  <Avatar name={item.author.name} uri={item.author.avatar_url} size={36} />
                  <View style={sheet.commentBubble}>
                    <Text style={sheet.commentAuthor}>{item.author.name}</Text>
                    <Text style={sheet.commentText}>{item.text}</Text>
                  </View>
                </View>
              )}
            />
          )}
          <View style={sheet.commentComposer}>
            <Avatar name={session?.user?.email || "You"} size={34} />
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              style={sheet.commentInput}
              multiline
            />
            <Touchable disabled={!draft.trim() || sending} onPress={() => void send()} style={[sheet.commentSend, (!draft.trim() || sending) && { opacity: 0.4 }]}>
              {sending ? <ActivityIndicator size="small" color={onColor(colors.blue)} /> : <Ionicons name="arrow-up" size={18} color={onColor(colors.blue)} />}
            </Touchable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function ShareSheet({
  post,
  onClose,
  onShared,
}: {
  post: FeedPost | null;
  onClose: () => void;
  onShared: (postId: string) => void;
}) {
  const { session } = useSession();
  const { colors } = useTheme();
  const sheet = useSheetStyles();
  const [busy, setBusy] = useState(false);
  if (!post) return null;
  const target = post;
  const authorName = target.author?.name || "a Unikbiz member";
  const url = postUrl(target.id);

  async function recordShare(channel: string) {
    const userId = session?.user?.id;
    if (!supabase || !userId || !isRealId(target.id)) return;
    await supabase.from("shares").insert({ post_id: target.id, user_id: userId, channel });
  }

  async function shareInside() {
    const userId = session?.user?.id;
    if (!supabase || !userId || !isRealId(target.id)) {
      toastInfo("Sign in required", "Sign in to share posts inside Unikbiz.");
      return;
    }
    setBusy(true);
    const text = `Shared from ${authorName}\n\n${target.text?.trim() || "Watch this video"}\n\n${url}`;
    const { data: sharedPost, error } = await supabase
      .from("posts")
      .insert({
        author_id: userId,
        kind: "update",
        text,
        visibility: "public",
      })
      .select("id")
      .single();
    let shareError = error;
    if (!shareError && sharedPost) {
      const mediaRows = (target.media ?? []).map((media, index) => ({
        post_id: sharedPost.id,
        kind: media.kind,
        url: media.url,
        label: media.label || `Shared from ${authorName}`,
        position: index,
      }));
      if (mediaRows.length) {
        const { error: mediaError } = await supabase.from("post_media").insert(mediaRows);
        if (mediaError) {
          shareError = mediaError;
          await supabase.from("posts").delete().eq("id", sharedPost.id);
        }
      }
    }
    if (!shareError) await recordShare("unikbiz_feed");
    setBusy(false);
    if (shareError) {
      toastError("Couldn’t share to Unikbiz", shareError.message);
      return;
    }
    onShared(target.id);
    onClose();
    haptic("success");
    toastSuccess("Shared to Unikbiz", "The video post was shared with your network.");
  }

  async function shareExternal() {
    try {
      const result = await Share.share({
        title: `Video by ${authorName}`,
        message: `${target.text?.trim() || `Watch ${authorName}'s video on Unikbiz`}\n${url}`,
        url,
      });
      if (result.action === Share.sharedAction) {
        await recordShare("external");
        onShared(target.id);
      }
    } finally {
      onClose();
    }
  }

  async function copyLink() {
    await Clipboard.setStringAsync(url);
    await recordShare("copy");
    onShared(target.id);
    onClose();
    haptic("selection");
  }

  return (
    <Modal visible transparent statusBarTranslucent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} />
        <View style={sheet.shareSheet}>
          <View style={sheet.sheetHandle} />
          <Text style={sheet.shareTitle}>Share video</Text>
          <Text style={sheet.shareHint}>Choose where you want to share this post.</Text>
          <Touchable style={sheet.sharePrimary} onPress={() => void shareInside()} disabled={busy}>
            <View style={[styles.shareIcon, sheet.shareIconInternal]}>
              {busy ? <ActivityIndicator color={onColor(colors.blue)} /> : <Ionicons name="people" size={21} color={onColor(colors.blue)} />}
            </View>
            <View style={styles.shareCopy}>
              <Text style={sheet.shareOptionTitle}>Share inside Unikbiz</Text>
              <Text style={sheet.shareOptionText}>Post it to your network feed</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted3} />
          </Touchable>
          <Touchable style={sheet.sharePrimary} onPress={() => void shareExternal()}>
            <View style={[styles.shareIcon, sheet.shareIconExternal]}>
              <ShareIcon kind="media" size={21} color={onColor(colors.text)} />
            </View>
            <View style={styles.shareCopy}>
              <Text style={sheet.shareOptionTitle}>Share outside Unikbiz</Text>
              <Text style={sheet.shareOptionText}>WhatsApp, Messages, email and more</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted3} />
          </Touchable>
          <Touchable style={sheet.copyButton} onPress={() => void copyLink()}>
            <Ionicons name="link-outline" size={19} color={colors.text} />
            <Text style={sheet.copyText}>Copy link</Text>
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  feed: { flex: 1, backgroundColor: "#000" },
  reel: { width: "100%", backgroundColor: "#000", overflow: "hidden" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#090909", gap: 8, padding: 28 },
  emptyTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
  emptyCopy: { color: "rgba(255,255,255,0.58)", fontSize: 14, textAlign: "center" },
  centerPlay: { position: "absolute", top: "44%", alignSelf: "center", width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.42)" },
  centerLoading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  // The reel strip is constrained between the top bar and the bottom tab bar,
  // so overlays only need small paddings inside the strip itself.
  mute: { position: "absolute", top: 12, right: 14, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.2)" },
  reelBottom: { position: "absolute", left: 14, right: 10, bottom: 0, paddingBottom: 18, flexDirection: "row", alignItems: "flex-end", gap: 10 },
  reelCopy: { flex: 1, minWidth: 0, paddingBottom: 16 },
  authorRow: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 10 },
  authorMeta: { flex: 1, minWidth: 0 },
  authorNameRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  authorName: { color: "#fff", fontSize: 14, fontWeight: "800", flexShrink: 1, textShadowColor: "rgba(0,0,0,0.5)", textShadowRadius: 4 },
  authorHandle: { color: "rgba(255,255,255,0.72)", fontSize: 12, marginTop: 1 },
  profileButton: { paddingHorizontal: 11, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.65)" },
  profileButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  caption: { color: "#fff", fontSize: 14, lineHeight: 18.5, fontWeight: "500", textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 5 },
  engagementSummary: { color: "rgba(255,255,255,0.78)", fontSize: 12, fontWeight: "700", marginTop: 7 },
  actionRail: { width: 54, alignItems: "center", gap: 17, paddingBottom: 12 },
  action: { alignItems: "center", minWidth: 48 },
  actionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.24)" },
  actionLabel: { color: "#fff", fontSize: 11, fontWeight: "800", marginTop: 2, textShadowColor: "rgba(0,0,0,0.65)", textShadowRadius: 4 },
  timeline: { position: "absolute", left: 0, right: 0, bottom: 0, height: 14, justifyContent: "flex-end", backgroundColor: "transparent", borderBottomWidth: 2, borderBottomColor: "rgba(255,255,255,0.28)" },
  timelineFill: { position: "absolute", left: 0, bottom: -2, height: 2, backgroundColor: "#fff" },
  sheetRoot: { flex: 1, justifyContent: "flex-end" },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.58)" },
  commentList: { flex: 1 },
  commentListContent: { padding: 16, gap: 14 },
  commentEmptyContent: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  commentRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  shareIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  shareCopy: { flex: 1 },
});

/**
 * The reel surfaces above stay literally black — a video player is black in
 * both themes. The comment and share sheets are different: they slide up as
 * normal app chrome and were hardcoded light, so in dark mode they flashed a
 * full-height white panel over the reel. These follow the palette.
 */
const useSheetStyles = createThemedStyles((colors) => ({
  sheet: {
    height: "72%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    overflow: "hidden",
  },
  sheetHandle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: 8,
  },
  sheetHeader: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sheetTitle: { color: colors.text, fontSize: 16, fontWeight: "800" },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card2,
  },
  commentEmpty: { color: colors.muted, fontSize: 14, textAlign: "center" },
  commentBubble: {
    flex: 1,
    backgroundColor: colors.card2,
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  commentAuthor: { color: colors.text, fontSize: 12, fontWeight: "800", marginBottom: 2 },
  commentText: { color: colors.text, fontSize: 14, lineHeight: 18 },
  commentComposer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  commentInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 96,
    borderRadius: 20,
    backgroundColor: colors.inputBg,
    color: colors.text,
    paddingHorizontal: 13,
    paddingVertical: 9,
    fontSize: 14,
  },
  commentSend: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  shareSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 30,
  },
  shareTitle: { color: colors.text, fontSize: 18, fontWeight: "900", marginTop: 4 },
  shareHint: { color: colors.muted, fontSize: 14, marginTop: 3, marginBottom: 16 },
  sharePrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  shareIconInternal: { backgroundColor: colors.blue },
  shareIconExternal: { backgroundColor: colors.text },
  shareOptionTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  shareOptionText: { color: colors.muted, fontSize: 12, marginTop: 2 },
  copyButton: {
    marginTop: 14,
    height: 46,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.card2,
  },
  copyText: { color: colors.text, fontSize: 14, fontWeight: "800" },
}));
