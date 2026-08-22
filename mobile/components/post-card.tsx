import { memo, useEffect, useState } from "react";
import { shadow } from "@/lib/shadow";
import { useMe } from "@/lib/me";
import { purgeAfterDelete } from "@/lib/purge";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { AppIcon, MessageCircle, Share2, Bookmark, Send, User, Edit3, Trash2, Flag, X, Box, ShieldCheck, ClipboardList, Clock, XCircle, MessageSquare, MoreHorizontal, CalendarDays, Users } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { Avatar } from "@/components/avatar";
import { VerifiedBadge } from "@/components/ui/verified-badge";
import { EditPostSheet } from "@/components/edit-post-sheet";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { EnquirySheet } from "@/components/enquiry-sheet";
import { PostMediaCarousel } from "@/components/post-media";
import { LinkEmbed } from "@/components/link-embed";
import { detectEmbed, stripUrl } from "@/lib/link-embed";
import { VideoReelFeed } from "@/components/video-reel-feed";
import { PostTranslate } from "@/components/post-translate";
import { PostPoll } from "@/components/post-poll";
import { QuoteSheet } from "@/components/quote-sheet";
import { ReactGlyph, reactionColor } from "@/components/reaction-icons";
import { useReactionBurst } from "@/components/ui/reaction-burst";
import { ReactionSummary } from "@/components/reaction-summary";
import { ReactionTray } from "@/components/reaction-tray";
import { ReportSheet } from "@/components/report-sheet";
import { ShareChoiceSheet } from "@/components/share-choice-sheet";
import { Touchable, slopFor } from "@/components/ui/press";
import { onColor } from "@/lib/color";
import { shareUrls } from "@/lib/share-links";
import type { AppColors } from "@/lib/theme";
import { deletePostRemote, relTime, setPostReaction } from "@/lib/feed";
import { supabase } from "@/lib/supabase";
import { isRealId, daysUntilClose, postedLabel } from "@/lib/rfq";
import {
  emptyReactionCounts,
  totalFromCounts,
} from "@/lib/reactions";
import { loadSavedPostIds, profilePath, toggleSavedPost } from "@/lib/profiles";
import type { FeedPost, Poll, ReactionCounts, ReactionKind, Reactor } from "@/lib/types";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useSurfaces } from "@/lib/surfaces";
import { useTheme } from "@/providers/theme-provider";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { confirm, toastError, toastSuccess, toastWarn } from "@/lib/feedback";

/** Kind chips — soft badge density (resolved per theme) */
function kindMetaFor(
  kind: string,
  c: AppColors,
): { label: string; icon: string; bg: string; fg: string } | null {
  const map: Record<
    string,
    { label: string; icon: string; bg: string; fg: string }
  > = {
    requirement: { label: "Requirement", icon: "clipboard-outline", bg: c.softOrange, fg: c.orange },
    achievement: { label: "Win", icon: "trophy-outline", bg: c.softGold, fg: c.gold },
    question: { label: "Q", icon: "help-circle-outline", bg: c.softBlue, fg: c.blue },
    poll: { label: "Poll", icon: "analytics-outline", bg: c.softTeal, fg: c.events },
    event: { label: "Event", icon: "calendar-outline", bg: c.softPurple, fg: c.ai },
    product: { label: "Product", icon: "bag-handle-outline", bg: c.softGold, fg: c.market },
  };
  return map[kind] ?? null;
}

/** Strip embedded RFQ meta lines from body when card shows structured fields. */
function cleanRfqBody(text: string): string {
  return text
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^(Category|Qty|Quantity|Budget|Deliver to|City|Closes|Deadline)\s*:/i.test(t)) {
        return false;
      }
      // Compact "Category: X · Qty: Y" footer line
      if (/Category\s*:/i.test(t) && /Qty\s*:/i.test(t)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

function cleanProductBody(text: string, title: string): string {
  return text
    .replace(/\n*#product:[0-9a-f-]{36}/gi, "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => {
      if (!l) return false;
      if (l === title) return false;
      if (/^₹/.test(l) || /MOQ\s*:/i.test(l)) return false;
      return true;
    })
    .join("\n")
    .trim();
}

type Props = {
  post: FeedPost;
  index: number;
  onDeleted?: (postId: string) => void;
  /** Full-bleed feed row (X / LinkedIn) vs card (Explore) */
  variant?: "feed" | "card";
  /** Feed-level viewport ownership: only this post may autoplay media. */
  mediaActive?: boolean;
  /**
   * Every video post in the surrounding feed, in feed order.
   *
   * Tapping a video opens the full-screen reel; without this the reel received
   * only `[post]`, so there was a single page and swiping up/down did nothing.
   * The reel opens on this post and pages through the rest. Omit it (profile
   * grids, single-post views) and the reel falls back to just this post.
   */
  reelPosts?: FeedPost[];
};

/**
 * memo(): the home feed re-renders on every scroll viewability change (the
 * active-video id rides in extraData), and this card re-rendered for every
 * mounted post each time — media subtree included. Shallow compare narrows
 * that to the two cards whose mediaActive flag actually flipped.
 */
export const PostCard = memo(function PostCard({
  post,
  index,
  onDeleted,
  variant = "feed",
  mediaActive = false,
  reelPosts,
}: Props) {
  const { colors } = useTheme();
  const showTrust = useMobileConfig().config.features.trustScores;
  const styles = useStyles();
  const surfaces = useSurfaces();

  const { session } = useSession();
  const myId = session?.user?.id;
  const isOwner = !!(myId && post.author_id && post.author_id === myId);

  const [reaction, setReaction] = useState<ReactionKind | null>(post.my_reaction ?? null);
  const [likes, setLikes] = useState(post.like_count ?? 0);
  const [counts, setCounts] = useState<ReactionCounts>(
    post.reaction_counts ?? emptyReactionCounts(),
  );
  const [reactors, setReactors] = useState<Reactor[]>(post.reactors ?? []);
  const [picker, setPicker] = useState(false);
  const [poll, setPoll] = useState<Poll | undefined>(post.poll);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [liveText, setLiveText] = useState(post.text);
  const [editedAt, setEditedAt] = useState<string | null>(post.edited_at ?? null);
  const [reportOpen, setReportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reelOpen, setReelOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comments, setComments] = useState(post.comment_count ?? 0);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [rfqResponses, setRfqResponses] = useState(post.rfq?.responses ?? 0);

  /**
   * Reaction motion — squash-then-spring plus a randomised particle burst.
   *
   * Replaces a scale-UP-to-1.22 bounce with the squash-to-0.82-then-settle
   * formula, which is what the reference uses and reads as a press rather than a
   * jump. Burst colour follows the selected reaction, so a Like sprays brand blue
   * and a Love red rather than one fixed pink.
   */
  const burstColor = reactionColor(reaction, colors.blue as string);
  const { fire: fireBurst, iconStyle: anim, overlay: burstOverlay } =
    useReactionBurst(burstColor);

  useEffect(() => {
    setPoll(post.poll);
    setReaction(post.my_reaction ?? null);
    setLikes(post.like_count ?? 0);
    setCounts(post.reaction_counts ?? emptyReactionCounts());
    setReactors(post.reactors ?? []);
    setComments(post.comment_count ?? 0);
    setRfqResponses(post.rfq?.responses ?? 0);
    setLiveText(post.text);
    setEditedAt(post.edited_at ?? null);
  }, [
    post.id,
    post.poll,
    post.my_reaction,
    post.like_count,
    post.comment_count,
    post.reaction_counts,
    post.reactors,
    post.rfq?.responses,
    post.text,
    post.edited_at,
  ]);

  useEffect(() => {
    let active = true;
    void loadSavedPostIds().then((ids) => {
      if (active) setSaved(ids.has(post.id));
    });
    return () => {
      active = false;
    };
  }, [post.id]);

  const author = post.author ?? { id: post.author_id || "", name: "Unikbiz member" };
  /**
   * A post published AS a business shows the business in the byline.
   *
   * author_id is still the human who wrote it — that is what deletion and
   * moderation act on — but the identity the reader sees, and taps, is the company.
   * Anything else would be misleading: the post is in their feed because they
   * follow the business, not because they know this person.
   */
  const biz = post.business ?? null;
  const bylineName = biz ? biz.name : author.name;
  const bylineAvatar = biz ? biz.logoUrl : author.avatar_url;
  const bylineVerified = biz ? !!biz.verified : !!author.verified;
  const rfq = post.rfq;
  const linkedEvent = post.event;
  const linkedCommunity = post.community;
  const product = post.product;
  const kind = poll ? "poll" : product && post.kind === "update" ? "product" : post.kind;
  const kindMeta = kind && kind !== "update" ? kindMetaFor(kind, colors) : null;
  const rawBody = (liveText || "").trim();
  const body = rfq
    ? cleanRfqBody(rawBody)
    : product
      ? cleanProductBody(rawBody, product.title)
      : rawBody;
  const hasMedia = (post.media?.length ?? 0) > 0;

  /*
   * The body without the link its own card is already showing.
   *
   * Guarded by exactly the condition LinkEmbed renders under — media, a product,
   * an RFQ or a poll suppresses the card, and stripping the URL in those cases
   * would delete text nothing else is displaying. Any second link survives.
   */
  const embedded =
    !hasMedia && !product && !rfq && !poll ? detectEmbed(body) : null;
  const bodyText = embedded ? stripUrl(body, embedded.url) : body;
  const canQuote = !!(rfq?.rfqId && isRealId(rfq.rfqId) && !isOwner);
  const canEnquire = !!(product?.productId && isRealId(product.productId) && !isOwner);
  const isFeed = variant === "feed";
  const authorId = author.id || post.author_id || "";
  const reactionTotal = Math.max(likes, totalFromCounts(counts));
  const hasEngagement = reactionTotal > 0 || comments > 0 || post.share_count > 0;
  const meName = useMe().name;

  function openAuthorProfile() {
    // A business byline routes to the business, matching what was tapped.
    if (biz) {
      router.push(`/business/${encodeURIComponent(biz.slug || biz.id)}` as never);
      return;
    }
    if (!authorId || authorId === "u") return;
    const path = profilePath({
      id: authorId,
      handle: author.handle,
      selfId: myId,
    });
    router.push(path as never);
  }

  async function applyReaction(next: ReactionKind | null) {
    const prev = reaction;
    const same = prev === next;
    const cleared = same || next === null;
    const newReaction = cleared ? null : next;

    // Optimistic counts + reactors (web applyLocalReactionChange)
    const prevCounts = { ...counts };
    const prevReactors = reactors;
    const prevLikes = likes;

    const nextCounts = { ...counts };
    if (prev) nextCounts[prev] = Math.max(0, (nextCounts[prev] || 0) - 1);
    if (newReaction) nextCounts[newReaction] = (nextCounts[newReaction] || 0) + 1;

    let nextReactors = reactors.filter((r) => r.userId !== myId);
    if (newReaction && myId) {
      nextReactors = [
        {
          userId: myId,
          name: meName,
          reaction: newReaction,
        },
        ...nextReactors,
      ];
    }

    setReaction(newReaction);
    setCounts(nextCounts);
    setReactors(nextReactors);
    setLikes(totalFromCounts(nextCounts) || (newReaction ? Math.max(1, prevLikes) : Math.max(0, prevLikes - (prev ? 1 : 0))));

    // Haptic is owned by the Touchable that invoked this, so a press fires
    // exactly one tick no matter which entry point (strip, picker, reel) ran.
    // Only on a positive reaction: clearing one should not throw confetti.
    if (newReaction) fireBurst();
    setPicker(false);

    const ok = await setPostReaction(post.id, newReaction);
    if (!ok) {
      setReaction(prev);
      setCounts(prevCounts);
      setReactors(prevReactors);
      setLikes(prevLikes);
    }
  }

  async function confirmDelete() {
    setMenuOpen(false);
    const ok = await confirm({
      title: "Delete this post?",
      message: "This cannot be undone.",
      confirmLabel: "Delete post",
      cancelLabel: "Cancel",
      tone: "danger",
    });
    if (ok) void doDelete();
  }

  async function doDelete() {
    setDeleting(true);
    setHidden(true);
    const res = await deletePostRemote(post.id);
    setDeleting(false);
    if (res.error) {
      setHidden(false);
      toastError("Could not delete", res.error);
      return;
    }
    /**
     * setHidden only removes the card from the list currently on screen. The
     * same post is also cached in the home feed, the author's own profile and
     * any public profile, so without this it reappears the moment the user
     * navigates to one of those — or comes back after a restart, since the feed
     * is persisted.
     */
    purgeAfterDelete("post");
    onDeleted?.(post.id);
  }

  const shareText = body
    ? `${author.name} on Unikbiz:\n${body.slice(0, 280)}`
    : `Post by ${author.name} on Unikbiz`;

  async function onSave() {
    // Haptic fires on press in the Touchable; this only owns the state flip.
    const next = await toggleSavedPost(post.id);
    setSaved(next);
  }

  async function submitComment() {
    const t = commentDraft.trim();
    if (!t) return;

    // Optimistic — but actually persist to the same comments table web uses.
    setComments((c) => c + 1);
    setCommentDraft("");
    setCommentOpen(false);

    if (!supabase || !myId || !isRealId(post.id)) {
      // Local-only post (welcome card) or signed out — nothing to persist.
      toastSuccess("Comment added");
      return;
    }
    const { error } = await supabase
      .from("comments")
      .insert({ post_id: post.id, author_id: myId, text: t });
    if (error) {
      setComments((c) => Math.max(0, c - 1));
      setCommentDraft(t);
      toastError("Couldn’t post comment", error.message);
      return;
    }
    toastSuccess("Comment added");
  }

  if (hidden) return null;

  return (
    <Animated.View
      entering={FadeIn.delay(Math.min(index * 28, 200)).duration(220)}
      style={[styles.root, isFeed ? styles.feedRow : styles.card]}
    >
      {/* Header — tappable author → profile */}
      <View style={styles.header}>
        <Touchable
          onPress={openAuthorProfile}
          hitSlop={slopFor(36)}
          scaleTo={0.92}
          accessibilityLabel={biz ? `${bylineName} business page` : `${bylineName} profile`}
        >
          <Avatar name={bylineName} uri={bylineAvatar} size={36} rounded={!!biz} />
        </Touchable>
        <Touchable
          style={styles.author}
          onPress={openAuthorProfile}
          scaleTo={1}
          dimTo={0.6}
          accessibilityLabel={biz ? `${bylineName} business page` : `${bylineName} profile`}
        >
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {bylineName}
            </Text>
            {showTrust && bylineVerified ? (
              <VerifiedBadge size={14} />
            ) : null}
            {biz ? (
              <>
                <Text style={styles.dot}>·</Text>
                <Text style={styles.time}>Business</Text>
              </>
            ) : null}
            <Text style={styles.dot}>·</Text>
            <Text style={styles.time}>{relTime(post.created_at)}</Text>
            {editedAt ? (
              <>
                <Text style={styles.dot}>·</Text>
                <Text style={styles.time}>Edited</Text>
              </>
            ) : null}
          </View>
          {author.handle ? (
            <Text style={styles.meta} numberOfLines={1}>
              @{author.handle}
              {kindMeta ? ` · ${kindMeta.label}` : ""}
            </Text>
          ) : author.city || author.company ? (
            <Text style={styles.meta} numberOfLines={1}>
              {author.city || author.company}
              {kindMeta ? ` · ${kindMeta.label}` : ""}
            </Text>
          ) : kindMeta ? (
            <Text style={styles.meta}>{kindMeta.label}</Text>
          ) : null}
        </Touchable>
        <Touchable
          onPress={() => setMenuOpen(true)}
          hitSlop={12}
          scaleTo={0.88}
          disabled={deleting}
          style={styles.moreBtn}
          accessibilityLabel="More options"
        >
          {deleting ? (
            <ActivityIndicator size="small" color={colors.muted} />
          ) : (
            <MoreHorizontal size={20} color={colors.muted} strokeWidth={2} />
          )}
        </Touchable>
      </View>

      {bodyText ? (
        <PostTranslate
          text={bodyText}
          textStyle={styles.body}
          onLongPress={() => setMenuOpen(true)}
          /* Clamp only when a photo, video, poll or attachment follows — on a
             text-only post the words are the post. Mirrors web. */
          collapsible={hasMedia || !!poll || !!rfq || !!product}
          /* styles.body's paddingHorizontal — where the text's right edge is. */
          insetX={11}
        />
      ) : null}

      {poll ? (
        <PostPoll
          postId={post.id}
          poll={poll}
          postText={body}
          onChange={(next) => setPoll(next)}
        />
      ) : null}

      {/* Requirement / RFQ card — web post-card attachment parity */}
      {/*
        What this post announces.

        Until migration 0147 a post could only point at an RFQ, so a product or
        an event posted to the feed arrived as a line of text with nothing to
        show what had been created. These two cards are the other half of that
        fix; the product attachment already had a card and now gets its values
        from the catalogue row rather than from parsing the text.
      */}
      {linkedEvent && !poll && (
        <Touchable
          onPress={() =>
            router.push(
              ("/event/" + (linkedEvent.slug || linkedEvent.id)) as never,
            )
          }
          scaleTo={0.99}
          style={styles.attachCard}
          accessibilityRole="button"
          accessibilityLabel={"Event: " + linkedEvent.title}
        >
          <View style={[styles.attachIcon, { backgroundColor: colors.softBlue }]}>
            <CalendarDays size={16} color={colors.blue} strokeWidth={2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.attachKicker}>Event</Text>
            <Text style={styles.attachTitle} numberOfLines={1}>
              {linkedEvent.title}
            </Text>
            <Text style={styles.attachMeta} numberOfLines={1}>
              {[linkedEvent.venue, linkedEvent.city].filter(Boolean).join(" · ") ||
                linkedEvent.mode ||
                "Details"}
            </Text>
          </View>
        </Touchable>
      )}

      {linkedCommunity && !poll && (
        <Touchable
          onPress={() =>
            router.push(
              ("/community/" + (linkedCommunity.slug || linkedCommunity.id)) as never,
            )
          }
          scaleTo={0.99}
          style={styles.attachCard}
          accessibilityRole="button"
          accessibilityLabel={"Club: " + linkedCommunity.name}
        >
          <View style={[styles.attachIcon, { backgroundColor: colors.softMint }]}>
            <Users size={16} color={colors.green} strokeWidth={2} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.attachKicker}>Club</Text>
            <Text style={styles.attachTitle} numberOfLines={1}>
              {linkedCommunity.name}
            </Text>
            <Text style={styles.attachMeta} numberOfLines={1}>
              {linkedCommunity.memberCount
                ? linkedCommunity.memberCount.toLocaleString("en-IN") + " members"
                : "Open club"}
            </Text>
          </View>
        </Touchable>
      )}

      {rfq && surfaces.requirements && !poll && (
        <View style={styles.rfqCard}>
          <View style={styles.rfqHead}>
            <View style={styles.rfqHeadLeft}>
              <View style={styles.rfqIcon}>
                <ClipboardList size={16} color={colors.orange} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.rfqKicker}>Requirement</Text>
                {/* Who asked and when. The card previously showed only category and
                    a closing label, so a supplier could not tell whose requirement
                    this was or whether it was still fresh. */}
                <Text style={styles.rfqMeta} numberOfLines={1}>
                  {[
                    rfq.buyer?.name ? "by " + rfq.buyer.name : null,
                    postedLabel(rfq.postedAt),
                    rfq.category,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Open RFQ"}
                </Text>
              </View>
            </View>
            <View style={styles.rfqOpenPill}>
              <Text style={styles.rfqOpenText}>
                {rfq.status && rfq.status !== "open"
                  ? rfq.status.replace(/_/g, " ")
                  : "Open"}
              </Text>
            </View>
          </View>

          <View style={styles.rfqGrid}>
            <View style={styles.rfqCell}>
              <Text style={styles.rfqCellLabel}>Quantity</Text>
              <Text style={styles.rfqCellValue} numberOfLines={2}>
                {rfq.qty || "—"}
              </Text>
            </View>
            <View style={styles.rfqCell}>
              <Text style={styles.rfqCellLabel}>Budget</Text>
              <Text style={styles.rfqCellValue} numberOfLines={2}>
                {rfq.budget || "—"}
              </Text>
            </View>
            <View style={styles.rfqCell}>
              <Text style={styles.rfqCellLabel}>Deliver to</Text>
              <Text style={styles.rfqCellValue} numberOfLines={2}>
                {rfq.city || "—"}
              </Text>
            </View>
          </View>

          {/* Expiry and response count: both drive whether it is worth quoting, and
              neither was on the card. Expired requirements say so rather than
              continuing to invite quotes. */}
          <View style={styles.rfqStatusRow}>
            {(() => {
              const d = daysUntilClose(rfq.closesAt);
              const expired = d !== null && d < 0;
              const urgent = d !== null && d >= 0 && d <= 2;
              return (
                <View
                  style={[
                    styles.rfqChip,
                    expired && styles.rfqChipDead,
                    urgent && styles.rfqChipUrgent,
                  ]}
                >
                  {expired ? (
                    <XCircle size={12} color={colors.danger} strokeWidth={2} />
                  ) : (
                    <Clock size={12} color={urgent ? colors.orange : colors.muted} strokeWidth={2} />
                  )}
                  <Text
                    style={[
                      styles.rfqChipText,
                      expired && { color: colors.danger },
                      urgent && { color: colors.orange },
                    ]}
                  >
                    {d === null
                      ? "No deadline"
                      : expired
                        ? "Expired"
                        : d === 0
                          ? "Closes today"
                          : d === 1
                            ? "1 day left"
                            : d + " days left"}
                  </Text>
                </View>
              );
            })()}
            <View style={styles.rfqChip}>
              <MessageSquare size={12} color={colors.muted} strokeWidth={2} />
              <Text style={styles.rfqChipText}>
                {(rfq.responses ?? 0) > 0
                  ? (rfq.responses ?? 0) + ((rfq.responses ?? 0) === 1 ? " quote" : " quotes")
                  : "No quotes yet"}
              </Text>
            </View>
          </View>

          <View style={styles.rfqFoot}>
            <Text style={styles.rfqResponses}>
              {rfqResponses === 0
                ? "No quotes yet — be the first"
                : `${rfqResponses} supplier${rfqResponses === 1 ? "" : "s"} responded`}
            </Text>
            {!isOwner ? (
              <Touchable
                onPress={() => {
                  if (!canQuote) {
                    toastWarn(
                      "Quote unavailable",
                      "This requirement is not linked to the marketplace yet. Ask the buyer to re-post it.",
                    );
                    return;
                  }
                  setQuoteOpen(true);
                }}
                haptics={canQuote ? "medium" : "warning"}
                scaleTo={0.98}
                style={styles.rfqCta}
                accessibilityLabel="Respond with quote"
              >
                <Text style={styles.rfqCtaText}>Respond with quote</Text>
              </Touchable>
            ) : (
              <Text style={styles.rfqOwnerHint}>Your RFQ</Text>
            )}
          </View>
        </View>
      )}

      {/* Product catalogue card — marketplace style */}
      {product && surfaces.products && !poll && !rfq && (
        <View style={styles.productCard}>
          <View style={styles.productHero}>
            {hasMedia && post.media[0]?.url ? (
              <Image
                source={{ uri: post.media[0].url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            ) : (
              <Box size={36} color={colors.muted} strokeWidth={1.8} style={{ opacity: 0.7 }} />
            )}
            <View style={styles.productBadge}>
              <ShieldCheck size={10} color="#fff" strokeWidth={2.4} />
              <Text style={styles.productBadgeText}>Marketplace</Text>
            </View>
          </View>
          <View style={styles.productBody}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </Text>
            <View style={styles.productPriceRow}>
              <Text style={styles.productPrice}>{product.price}</Text>
              {(product.unit || product.moq) && (
                <Text style={styles.productUnit}>
                  {[product.unit, product.moq ? `MOQ ${product.moq}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              )}
            </View>
            {!isOwner ? (
              <Touchable
                onPress={() => {
                  if (!canEnquire) {
                    void (async () => {
                      const ok = await confirm({
                        title: "Message the seller",
                        message:
                          "Enquiry needs a published catalogue product. Open Messages to contact them.",
                        confirmLabel: "Messages",
                        cancelLabel: "Cancel",
                        tone: "brand",
                      });
                      if (ok) router.push("/(tabs)/messages" as never);
                    })();
                    return;
                  }
                  setEnquiryOpen(true);
                }}
                haptics={canEnquire ? "medium" : "warning"}
                scaleTo={0.98}
                style={styles.productCta}
                accessibilityLabel="Get quote"
              >
                <Text style={styles.productCtaText}>Get quote</Text>
              </Touchable>
            ) : (
              <Text style={styles.rfqOwnerHint}>Your listing</Text>
            )}
          </View>
        </View>
      )}

      {hasMedia && !product ? (
        (() => {
          // Video posts bleed to the screen edges (Instagram-reel look); image
          // posts stay inside the card with rounded corners.
          const isVideoPost = post.media.some((m) => m.kind === "video");
          const reel = isVideoPost && isFeed;
          return (
            <View style={reel ? styles.mediaVideoReel : isFeed ? styles.mediaBleed : styles.mediaInset}>
              <PostMediaCarousel
                items={post.media}
                fullBleed={reel}
                // While the full reel player is open, the inline feed video must
                // go idle — otherwise the same clip plays in two places at once.
                active={mediaActive && !reelOpen}
                onReport={() => setReportOpen(true)}
                onOpenVideo={() => setReelOpen(true)}
                viewerOverlay={
                  <ViewerActionBar
                    reaction={reaction}
                    reactionTotal={reactionTotal}
                    comments={comments}
                    shareCount={post.share_count}
                    saved={saved}
                    authorName={author.name}
                    avatarUrl={author.avatar_url}
                    caption={body}
                    onReact={(k) => void applyReaction(k)}
                    onComment={() => setCommentOpen(true)}
                    onShare={() => setShareOpen(true)}
                    onSave={() => void onSave()}
                  />
                }
              />
            </View>
          );
        })()
      ) : null}

      {/* Rich link embed — YouTube player / link card (Instagram-style) */}
      {!hasMedia && !product && !rfq && !poll ? <LinkEmbed text={body} /> : null}

      {/* Who reacted — stacked chips (web ReactionSummary), tappable */}
      {hasEngagement ? (
        <View style={styles.stats}>
          <View style={styles.statsLeft}>
            {reactionTotal > 0 ? (
              <ReactionSummary
                post={post}
                counts={counts}
                total={reactionTotal}
                reactors={reactors}
              />
            ) : null}
            {(comments > 0 || post.share_count > 0) && (
              <Text style={styles.statsText} numberOfLines={1}>
                {[
                  reactionTotal > 0 ? "·" : null,
                  comments > 0 ? `${comments} comment${comments === 1 ? "" : "s"}` : null,
                  post.share_count > 0
                    ? `${post.share_count} share${post.share_count === 1 ? "" : "s"}`
                    : null,
                ]
                  .filter(Boolean)
                  .join("  ")}
              </Text>
            )}
          </View>
        </View>
      ) : null}

      {/*
        Action strip — modern Material thumb-up · compact 36px row
        long-press → emoji reaction tray
      */}
      <View style={styles.actions}>
        <View style={styles.reactWrap}>
          <Touchable
            onPress={() => applyReaction(reaction ? null : "like")}
            onLongPress={() => setPicker((v) => !v)}
            hitSlop={6}
            scaleTo={1}
            dimTo={0.55}
            haptics={reaction ? "light" : "medium"}
            style={styles.action}
            selected={!!reaction}
            accessibilityLabel="React"
            accessibilityHint="Long press for more reactions"
          >
            <Animated.View style={[styles.actionHit, anim]}>
              {burstOverlay}
              <ReactGlyph kind={reaction} size={19} mutedColor={colors.muted} />
              {reactionTotal > 0 ? (
                <Text
                  style={[
                    styles.count,
                    reaction
                      ? { color: reactionColor(reaction, colors.muted) }
                      : null,
                  ]}
                >
                  {reactionTotal}
                </Text>
              ) : null}
            </Animated.View>
          </Touchable>

          {picker ? (
            <ReactionTray selected={reaction} onPick={(k) => void applyReaction(k)} />
          ) : null}
        </View>

        <Touchable
          style={styles.action}
          onPress={() => setCommentOpen(true)}
          hitSlop={6}
          scaleTo={1}
          dimTo={0.55}
          accessibilityLabel="Comment"
        >
          <View style={styles.actionHit}>
            <MessageCircle size={17} color={colors.muted} strokeWidth={2} />
            {comments > 0 ? (
              <Text style={styles.count}>{comments}</Text>
            ) : null}
          </View>
        </Touchable>

        <Touchable
          style={styles.action}
          onPress={() => setShareOpen(true)}
          hitSlop={6}
          scaleTo={1}
          dimTo={0.55}
          accessibilityLabel="Share"
        >
          <View style={styles.actionHit}>
            <Share2 size={18} color={colors.muted} strokeWidth={2} />
            {post.share_count > 0 ? (
              <Text style={styles.count}>{post.share_count}</Text>
            ) : null}
          </View>
        </Touchable>

        <Touchable
          style={styles.action}
          onPress={onSave}
          hitSlop={6}
          scaleTo={1}
          dimTo={0.55}
          // Saving is a state change the user should feel land, like reacting.
          haptics={saved ? "light" : "success"}
          selected={saved}
          accessibilityLabel={saved ? "Unsave" : "Save"}
        >
          <View style={styles.actionHit}>
            <Bookmark
              size={17}
              color={saved ? colors.blue : colors.muted}
              fill={saved ? colors.blue : "none"}
              strokeWidth={2}
            />
          </View>
        </Touchable>
      </View>

      {/* Comment sheet */}
      <Modal
        visible={commentOpen}
        transparent statusBarTranslucent
        animationType="slide"
        onRequestClose={() => setCommentOpen(false)}
      >
        {/* KeyboardAvoidingView is a no-op on Android inside a Modal — its
            behavior prop was literally undefined there — so the card is lifted
            by the measured keyboard height instead, on both platforms. */}
        <View style={styles.commentSheet}>
          <Pressable style={styles.commentBackdrop} onPress={() => setCommentOpen(false)} />
          <View style={[styles.commentCard, { marginBottom: kb }]}>
            <View style={styles.commentHandle} />
            <Text style={styles.commentTitle}>Comments</Text>
            <Text style={styles.commentHint}>
              {comments > 0
                ? `${comments} on this post — add yours below.`
                : "Be the first to leave a thoughtful business note."}
            </Text>
            <View style={styles.commentComposer}>
              <Avatar name={session?.user?.email || "You"} size={36} />
              <TextInput
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="Write a comment…"
                placeholderTextColor={colors.muted}
                style={styles.commentInput}
                multiline
              />
              <Touchable
                onPress={submitComment}
                haptics="success"
                scaleTo={0.9}
                style={[styles.commentSend, !commentDraft.trim() && { opacity: 0.4 }]}
                disabled={!commentDraft.trim()}
                accessibilityLabel="Send comment"
              >
                <Send size={18} color={onColor(colors.blue)} strokeWidth={2.2} />
              </Touchable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={menuOpen} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.menuBackdrop}>
          {/*
            Backdrop is a sibling, not a parent, of the card. When it wrapped
            the card, taps on the card's padding and the gaps between rows
            bubbled up and dismissed the menu.
          */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
            accessibilityLabel="Dismiss menu"
          />
          <View style={styles.menuCard}>
            <Touchable
              onPress={() => {
                setMenuOpen(false);
                openAuthorProfile();
              }}
              scaleTo={1}
              style={styles.menuItem}
              accessibilityLabel="View profile"
            >
              <User size={18} color={colors.text} strokeWidth={2} />
              <Text style={styles.menuText}>View profile</Text>
            </Touchable>
            {isOwner ? (
              <>
                <Touchable
                  onPress={() => {
                    setMenuOpen(false);
                    setEditOpen(true);
                  }}
                  scaleTo={1}
                  style={styles.menuItem}
                  accessibilityLabel="Edit post"
                >
                  <Edit3 size={18} color={colors.text} strokeWidth={2} />
                  <Text style={styles.menuText}>Edit post</Text>
                </Touchable>
                <Touchable
                  onPress={confirmDelete}
                  scaleTo={1}
                  haptics="warning"
                  style={styles.menuItem}
                  accessibilityLabel="Delete post"
                >
                  <Trash2 size={18} color={colors.danger} strokeWidth={2} />
                  <Text style={[styles.menuText, { color: colors.danger }]}>Delete post</Text>
                </Touchable>
              </>
            ) : (
              <Touchable
                onPress={() => {
                  setMenuOpen(false);
                  setReportOpen(true);
                }}
                scaleTo={1}
                haptics="warning"
                style={styles.menuItem}
                accessibilityLabel="Report post"
              >
                <Flag size={18} color={colors.danger} strokeWidth={2} />
                <Text style={styles.menuText}>Report post</Text>
              </Touchable>
            )}
            <Touchable
              onPress={() => setMenuOpen(false)}
              scaleTo={1}
              style={[styles.menuItem, styles.menuCancel]}
              accessibilityLabel="Cancel"
            >
              <Text style={[styles.menuText, { color: colors.muted }]}>Cancel</Text>
            </Touchable>
          </View>
        </View>
      </Modal>

      <EditPostSheet
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        postId={post.id}
        initialText={liveText}
        allowEmpty={hasMedia || !!poll}
        onSaved={({ text, editedAt: at }) => {
          setLiveText(text);
          setEditedAt(at);
          toastSuccess("Post updated");
        }}
      />

      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        subjectId={post.id}
        subjectLabel={author.name}
        onSubmitted={() =>
          toastSuccess("Report submitted", "Thanks — our team will review this post.")
        }
      />

      <ShareChoiceSheet
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        shareText={shareText}
        shareUrl={shareUrls.post(post.id)}
      />

      {/* Full reel-style player (Instagram/Shorts) for video posts. */}
      <Modal
        visible={reelOpen}
        animationType="slide"
        statusBarTranslucent
        presentationStyle="fullScreen"
        onRequestClose={() => setReelOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          {reelOpen ? (
            <VideoReelFeed
              // Page through the whole feed's videos, starting on this one.
              // Previously `[post]` — one page, so swiping did nothing.
              posts={reelPosts?.length ? reelPosts : [post]}
              initialPostId={post.id}
              topInset={insets.top}
              // Only THIS post's reaction is controlled (this card owns its DB
              // write). Sibling posts in the reel self-manage, which ReelCard
              // already supports when controlledReaction is undefined.
              reactionByPost={{ [post.id]: { reaction, total: reactionTotal } }}
              onReactPost={(postId, next) => {
                if (postId === post.id) void applyReaction(next);
              }}
            />
          ) : null}
          <Touchable
            onPress={() => setReelOpen(false)}
            style={[styles.reelClose, { top: Math.max(insets.top, 12) + 4 }]}
            hitSlop={10}
            scaleTo={0.88}
            accessibilityLabel="Close video"
          >
            <X size={24} color="#fff" strokeWidth={2.2} />
          </Touchable>
        </View>
      </Modal>

      {rfq?.rfqId && surfaces.requirements ? (
        <QuoteSheet
          visible={quoteOpen}
          onClose={() => setQuoteOpen(false)}
          rfqId={rfq.rfqId}
          rfqTitle={body.slice(0, 80) || rawBody.slice(0, 80)}
          buyerName={author.company || author.name}
          defaultItem={rfq.qty && rfq.qty !== "—" ? rfq.qty : ""}
          onSent={() => setRfqResponses((n) => n + 1)}
        />
      ) : null}

      {product && surfaces.products ? (
        <EnquirySheet
          visible={enquiryOpen}
          onClose={() => setEnquiryOpen(false)}
          productId={product.productId}
          productTitle={product.title}
          sellerName={author.company || author.name}
        />
      ) : null}
    </Animated.View>
  );
});

/* ═══════════════════════════════════════════════════════════════════════
   VIEWER ACTION BAR — overlaid on the fullscreen image viewer so opening an
   image behaves like X: react / comment / share / save on the same screen,
   wired to the exact same post-card handlers. Static dark theme (always over
   a black viewer), so no themed styles needed.
═══════════════════════════════════════════════════════════════════════ */

function ViewerActionBar({
  reaction,
  reactionTotal,
  comments,
  shareCount,
  saved,
  authorName,
  avatarUrl,
  caption,
  onReact,
  onComment,
  onShare,
  onSave,
}: {
  reaction: ReactionKind | null;
  reactionTotal: number;
  comments: number;
  shareCount: number;
  saved: boolean;
  authorName: string;
  avatarUrl?: string | null;
  caption?: string;
  onReact: (kind: ReactionKind | null) => void;
  onComment: () => void;
  onShare: () => void;
  onSave: () => void;
}) {
  const { colors } = useTheme();
  const [picker, setPicker] = useState(false);
  return (
    <View style={vb.wrap}>
      {authorName || caption ? (
        <View style={vb.head}>
          <Avatar name={authorName} uri={avatarUrl ?? undefined} size={32} />
          <View style={{ flex: 1 }}>
            {authorName ? (
              <Text style={vb.name} numberOfLines={1}>
                {authorName}
              </Text>
            ) : null}
            {caption ? (
              <Text style={vb.caption} numberOfLines={2}>
                {caption}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={vb.bar}>
        <View style={vb.reactWrap}>
          {picker ? (
            <ReactionTray
              selected={reaction}
              onPick={(k) => {
                setPicker(false);
                onReact(k);
              }}
              style={{ bottom: 52 }}
            />
          ) : null}
          <Touchable
            onPress={() => onReact(reaction ? null : "like")}
            onLongPress={() => setPicker((v) => !v)}
            hitSlop={8}
            scaleTo={0.9}
            haptics={reaction ? "light" : "medium"}
            style={vb.btn}
            selected={!!reaction}
            accessibilityLabel="React"
            accessibilityHint="Long press for more reactions"
          >
            <ReactGlyph kind={reaction} size={23} mutedColor="#fff" />
            {reactionTotal > 0 ? (
              <Text
                style={[vb.count, reaction ? { color: reactionColor(reaction, "#fff") } : null]}
              >
                {reactionTotal}
              </Text>
            ) : null}
          </Touchable>
        </View>

        <Touchable
          onPress={onComment}
          hitSlop={8}
          scaleTo={0.9}
          style={vb.btn}
          accessibilityLabel="Comment"
        >
          <MessageCircle size={21} color="#fff" strokeWidth={2} />
          {comments > 0 ? <Text style={vb.count}>{comments}</Text> : null}
        </Touchable>

        <Touchable
          onPress={onShare}
          hitSlop={8}
          scaleTo={0.9}
          style={vb.btn}
          accessibilityLabel="Share"
        >
          <Share2 size={22} color="#fff" strokeWidth={2} />
          {shareCount > 0 ? <Text style={vb.count}>{shareCount}</Text> : null}
        </Touchable>

        <Touchable
          onPress={onSave}
          hitSlop={8}
          scaleTo={0.9}
          haptics={saved ? "light" : "success"}
          style={vb.btn}
          selected={saved}
          accessibilityLabel={saved ? "Unsave" : "Save"}
        >
          <Bookmark
            size={21}
            color={saved ? colors.blue : "#fff"}
            fill={saved ? colors.blue : "none"}
            strokeWidth={2}
          />
        </Touchable>
      </View>
    </View>
  );
}

const vb = StyleSheet.create({
  wrap: {
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  name: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },
  caption: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reactWrap: {
    position: "relative",
    flex: 1,
  },
  btn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    minHeight: 44,
  },
  count: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },
  tray: {
    position: "absolute",
    bottom: 52,
    left: 0,
    flexDirection: "row",
    gap: 4,
    backgroundColor: "rgba(20,20,22,0.96)",
    borderRadius: 26,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  trayItem: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  trayEmoji: {
    fontSize: 26,
  },
});

const useStyles = createThemedStyles((colors) => ({
  root: {
    backgroundColor: colors.card,
  },
  /* Dense X / LinkedIn feed — no divider lines, tight vertical rhythm */
  feedRow: {
    marginHorizontal: 4,
    marginBottom: 9,
    paddingTop: 11,
    paddingBottom: 4,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    boxShadow: shadow(0, 2, 8, "#000", 0.055),
  },
  card: {
    marginHorizontal: 12,
    marginBottom: 10,
    borderRadius: 16,
    paddingTop: 12,
    paddingBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    gap: 0,
  },
  author: { flex: 1, marginLeft: 10, minWidth: 0, justifyContent: "center" },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
    flexWrap: "nowrap",
    gap: 4,
  },
  name: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 14,
    letterSpacing: -0.2,
    flexShrink: 1,
    minWidth: 0,
  },
  dot: {
    color: colors.muted3,
    marginHorizontal: 4,
    fontSize: 11,
    flexShrink: 0,
  },
  time: {
    color: colors.muted3,
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 0,
  },
  meta: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 1,
    fontWeight: "500",
  },
  moreBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginLeft: 2,
    flexShrink: 0,
  },
  body: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 7,
    paddingHorizontal: 11,
    letterSpacing: -0.1,
  },
  /* RFQ — web attachment card */
  attachCard: {
    marginTop: 8,
    marginHorizontal: 12,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card2,
  },
  attachIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  attachKicker: {
    fontSize: 11,
    fontWeight: "600" as const,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
    color: colors.muted3,
  },
  attachTitle: {
    fontSize: 15,
    fontWeight: "600" as const,
    color: colors.text,
    marginTop: 1,
  },
  attachMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  rfqCard: {
    marginTop: 8,
    marginHorizontal: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.orange + "40",
    backgroundColor: colors.softOrange,
    overflow: "hidden" as const,
  },
  rfqHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.orange + "28",
  },
  rfqHeadLeft: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  rfqIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.orange + "22",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  rfqKicker: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: colors.orange,
    letterSpacing: 0.4,
    textTransform: "uppercase" as const,
  },
  rfqMeta: {
    marginTop: 1,
    fontSize: 12,
    fontWeight: "700" as const,
    color: colors.text,
  },
  rfqOpenPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.softMint,
  },
  rfqOpenText: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: colors.green,
    textTransform: "capitalize" as const,
  },
  rfqGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  rfqCell: {
    flexGrow: 1,
    minWidth: "28%",
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  rfqCellLabel: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: colors.muted3,
    letterSpacing: 0.3,
    textTransform: "uppercase" as const,
  },
  rfqCellValue: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "800" as const,
    color: colors.text,
  },
  /* RFQ status strip — expiry urgency + how many suppliers already replied */
  rfqStatusRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginTop: 8 },
  rfqChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.bg,
  },
  rfqChipUrgent: { backgroundColor: colors.softGold },
  rfqChipDead: { backgroundColor: colors.softOrange },
  rfqChipText: { fontSize: 11, fontWeight: "700" as const, color: colors.muted },
  rfqFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.orange + "22",
  },
  rfqResponses: {
    flex: 1,
    fontSize: 11,
    fontWeight: "600" as const,
    color: colors.muted,
  },
  rfqCta: {
    backgroundColor: colors.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  rfqCtaText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800" as const,
  },
  rfqOwnerHint: {
    fontSize: 11,
    fontWeight: "700" as const,
    color: colors.muted,
  },

  /* Product marketplace card */
  productCard: {
    marginTop: 8,
    marginHorizontal: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card,
    overflow: "hidden" as const,
  },
  productHero: {
    height: 120,
    backgroundColor: colors.softGold,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    overflow: "hidden" as const,
  },
  productBadge: {
    position: "absolute" as const,
    top: 10,
    left: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  productBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800" as const,
  },
  productBody: {
    padding: 14,
    gap: 8,
  },
  productTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: colors.text,
    letterSpacing: -0.2,
  },
  productPriceRow: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    flexWrap: "wrap" as const,
    gap: 6,
  },
  productPrice: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: colors.text,
  },
  productUnit: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: colors.muted,
  },
  productCta: {
    marginTop: 4,
    alignSelf: "flex-start" as const,
    backgroundColor: colors.market,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  productCtaText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
  /* Full-bleed media — edge-to-edge, no side gaps */
  mediaBleed: {
    marginTop: 10,
    marginHorizontal: 2,
    alignSelf: "stretch",
    overflow: "hidden" as const,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  mediaInset: {
    marginTop: 10,
    marginHorizontal: 2,
    overflow: "hidden" as const,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  // Full-bleed reel: negate the card's 12px side margin so the video reaches
  // the screen edges (excluding safe area on notched devices).
  mediaVideoReel: {
    marginTop: 10,
    marginHorizontal: -12,
    overflow: "hidden" as const,
    backgroundColor: "#000",
  },
  reelClose: {
    position: "absolute" as const,
    left: 14,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(0,0,0,0.5)",
  },

  /* Stats — compact strip */
  stats: {
    paddingHorizontal: 11,
    paddingTop: 8,
    paddingBottom: 0,
    flexDirection: "row" as const,
    alignItems: "center" as const,
  },
  statsLeft: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    flex: 1,
    minWidth: 0,
  },
  statsText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600" as const,
    flexShrink: 1,
  },

  /*
   * Action strip — dense, no top border (continuous feed)
   */
  actions: {
    marginTop: 6,
    marginHorizontal: 11,
    paddingTop: 3,
    paddingBottom: 1,
    minHeight: 38,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  reactWrap: {
    position: "relative" as const,
    flex: 1,
  },
  action: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionHit: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    minHeight: 22,
  },
  count: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700" as const,
    fontVariant: ["tabular-nums"] as ("tabular-nums")[],
    letterSpacing: -0.2,
  },
  /* Reaction tray — emoji-only pill (Instagram / LinkedIn) */
  picker: {
    position: "absolute" as const,
    bottom: 34,
    left: 0,
    zIndex: 40,
  },
  pickerInner: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 5,
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: shadow(0, 6, 16, "#000", 0.16), },
  pickerItem: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  pickerEmoji: { fontSize: 22 },

  commentSheet: { flex: 1, justifyContent: "flex-end" },
  commentBackdrop: { flex: 1, backgroundColor: colors.overlay },
  commentCard: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 28,
  },
  commentHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.hairline,
    marginBottom: 12,
  },
  commentTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  commentHint: {
    marginTop: 4,
    fontSize: 14,
    color: colors.muted,
    fontWeight: "500",
    marginBottom: 14,
  },
  commentComposer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  commentInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.text,
    fontSize: 14,
    fontWeight: "500",
  },
  commentSend: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },

  menuBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
    padding: 16,
  },
  menuCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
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
  menuText: { color: colors.text, fontSize: 14, fontWeight: "700" },
}));
