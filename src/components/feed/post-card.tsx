"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Ellipsis,
  FileText,
  Flag,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Send,
  Share2,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Vote,
  UsersRound,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { QuoteModal } from "@/components/market/quote-modal";
import { ReportModal } from "@/components/actions/report-modal";
import { EditPostModal } from "@/components/feed/edit-post-modal";
import { ShareSheet } from "@/components/feed/share-sheet";
import { PostTranslate } from "@/components/feed/post-translate";
import { LinkEmbed } from "@/components/feed/link-embed";
import { detectEmbed, stripUrl } from "@/lib/link-embed";
import { FeedVideo } from "@/components/feed/feed-video";
import { confirmDialog } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import type { PostMediaItem } from "@/lib/mock";
import {
  copyTextToClipboard,
  formatEditedAt,
  formatPostTime,
  postShareText,
  postShareUrl,
} from "@/lib/posts";
import { profilePath } from "@/lib/profiles";
import {
  addComment,
  deletePost,
  openViewer,
  sharePost,
  toast,
  toggleSave,
  useStore,
  pollMyVotes,
  votePoll,
  type FeedPost,
  type MediaItem,
  type Visibility,
} from "@/lib/store";
import { ReactionButton } from "@/components/feed/reaction-picker";
import { ReactionSummary } from "@/components/feed/reaction-summary";

const VIS: Record<Visibility, { label: string; icon: LucideIcon }> = {
  public: { label: "Public", icon: Globe },
  connections: { label: "Connections", icon: Users },
  communities: { label: "Communities", icon: UsersRound },
  followers: { label: "Followers", icon: UserPlus },
};

const KIND_CHIP = {
  requirement: { label: "Requirement", cls: "bg-market/10 text-market", icon: ClipboardList },
  achievement: { label: "Achievement", cls: "bg-gold/10 text-gold", icon: Trophy },
  question: { label: "Question", cls: "bg-learn/10 text-learn", icon: CircleHelp },
  poll: { label: "Poll", cls: "bg-analytics/10 text-analytics", icon: Vote },
} as const;

export function PostCard({
  post,
  className,
  style,
  initialCommentsOpen = false,
}: {
  post: FeedPost;
  className?: string;
  style?: React.CSSProperties;
  /** Open comment thread by default (post permalink page). */
  initialCommentsOpen?: boolean;
}) {
  const authUser = useStore((s) => s.authUser);
  const kind = post.kind !== "update" ? KIND_CHIP[post.kind] : null;
  const KindIcon = kind?.icon;
  const userProfile = useStore((s) => s.userProfile);
  // Owner only by stable user id — never match on display name (security).
  const isOwner = !!authUser?.id && !!post.authorId && post.authorId === authUser.id;
  /**
   * A post published AS a business shows the business in the byline.
   *
   * post.authorId stays the human who wrote it — deletion and moderation act on
   * that — but the identity a reader sees, and clicks, is the company. Anything
   * else misleads: the post is in their feed because they follow the business, not
   * because they know this person.
   */
  const biz = post.business ?? null;
  const bylineName = biz
    ? biz.name
    : (isOwner ? userProfile.name : null) || post.author.name || "Member";
  const bylineAvatar = biz
    ? biz.logoUrl || undefined
    : (isOwner ? userProfile.avatarUrl : undefined) || post.author.avatarUrl || undefined;
  const bylineVerified = biz
    ? !!biz.verified
    : !!(isOwner ? userProfile.verified : post.author.verified);

  const authorHref = profilePath({
    id: post.authorId || post.author.id,
    handle: isOwner ? userProfile.handle || post.author.handle : post.author.handle,
    name: isOwner ? userProfile.name || post.author.name : post.author.name,
    selfId: authUser?.id,
    selfName: userProfile.name || authUser?.name,
  });
  // Clicking a business byline goes to the business, matching what was clicked.
  const bylineHref = biz ? `/business/${biz.slug || biz.id}` : authorHref;
  const meLabel =
    (userProfile.name || authUser?.name || "").trim() || (authUser ? "You" : "Guest");

  const [showComments, setShowComments] = useState(initialCommentsOpen);
  const [draft, setDraft] = useState("");
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const commentCount = post.comments + post.commentList.length;
  const pollTotal = post.poll?.options.reduce((n, o) => n + o.votes, 0) ?? 0;
  const myPollVotes = post.poll ? pollMyVotes(post.poll) : [];
  const hasPollVoted = myPollVotes.length > 0;
  const vis = VIS[post.visibility ?? "public"];
  const VisIcon = vis.icon;
  // Public is the default — labelling it just adds a noisy third meta line
  // (X/LinkedIn don't). Only surface visibility when it's NOT public.
  const isPublic = (post.visibility ?? "public") === "public";
  const mediaAttachment = post.attachment?.type === "media" ? post.attachment : null;
  const mediaItems: PostMediaItem[] =
    mediaAttachment?.items?.length
      ? mediaAttachment.items
      : mediaAttachment
        ? [{ id: `${post.id}-media`, kind: "image", url: "", label: mediaAttachment.label }]
        : [];

  /*
   * The body without the link its own card is already showing.
   *
   * Only under the same condition LinkEmbed renders — a poll or an attachment
   * suppresses the card, and stripping the URL there would delete the post's
   * only content. Any second link in the body survives and stays clickable.
   */
  const embedded = useMemo(
    () => (!post.poll && !post.attachment ? detectEmbed(post.text || "") : null),
    [post.poll, post.attachment, post.text],
  );
  const bodyText = embedded ? stripUrl(post.text || "", embedded.url) : post.text || "";

  useEffect(() => {
    if (!menuOpen) return;
    function onDoc(e: MouseEvent | TouchEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
    };
  }, [menuOpen]);

  async function onDeletePost() {
    if (deleting) return;
    const ok = await confirmDialog({
      title: "Delete this post?",
      description: "This permanently removes the post from the feed. This can’t be undone.",
      confirmLabel: "Delete post",
      tone: "danger",
    });
    if (!ok) return;
    setDeleting(true);
    setMenuOpen(false);
    await deletePost(post.id);
    setDeleting(false);
  }

  async function copyPostLink() {
    const url = postShareUrl(post.id);
    const ok = await copyTextToClipboard(url);
    toast(ok ? "Post link copied — share it anywhere" : "Could not copy link", ok ? "success" : "danger");
    setMenuOpen(false);
  }

  function submitComment() {
    if (!draft.trim()) return;
    addComment(post.id, draft);
    setDraft("");
  }

  function openMediaAt(index: number) {
    const items: MediaItem[] = mediaItems.map((m, i) => ({
      id: m.id || `${post.id}-m${i}`,
      kind:
        m.kind === "video"
          ? "video"
          : m.kind === "gif"
            ? "gif"
            : m.kind === "doc"
              ? "doc"
              : "image",
      label: m.label || mediaAttachment?.label || "Post media",
      grad: mediaAttachment?.grad || "from-sky-500/30 to-indigo-500/30",
      url: m.url || undefined,
      thumb: m.thumb || undefined,
    }));
    openViewer(items, index, { postId: post.id, post });
  }

  const authorSub = [post.author.role, post.author.company, post.author.city]
    .map((x) => (typeof x === "string" ? x.trim() : ""))
    .filter(Boolean)
    .join(" · ");
  const timeLabel = formatPostTime(post.time);

  return (
    // Spacing follows LinkedIn's feed card: 12px of padding around the text
    // columns, the photo running edge to edge, and single 8px steps between
    // header → text → photo → actions. The previous 16–18px padding with a
    // 12px gap on every block made each post read as a mostly-empty card.
    <article className={cn("card overflow-visible p-3 sm:p-3.5", className)} style={style}>
      <header className="flex items-start gap-2 sm:gap-2.5">
        <Link
          href={bylineHref}
          className="mt-0.5 shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <Avatar
            name={bylineName}
            src={bylineAvatar}
            size={42}
            className={biz ? "rounded-xl" : undefined}
          />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <Link
              href={bylineHref}
              className="inline-flex max-w-full min-w-0 items-center gap-1 text-[14px] font-bold tracking-tight text-ink transition hover:text-brand"
            >
              <span className="truncate">{bylineName}</span>
              {bylineVerified && <Verified className="size-3.5 shrink-0" />}
            </Link>
            {biz && (
              <>
                <span className="text-[12px] text-ink-3" aria-hidden>
                  ·
                </span>
                <span className="shrink-0 text-[12px] font-medium text-ink-3">
                  Business
                </span>
              </>
            )}
            <span className="text-[12px] text-ink-3" aria-hidden>
              ·
            </span>
            <Link
              href={`/post/${post.id}`}
              className="shrink-0 text-[12px] font-medium tabular-nums text-ink-3 transition hover:text-ink hover:underline"
              title={timeLabel}
            >
              {timeLabel}
            </Link>
            {post.editedAt ? (
              <>
                <span className="text-[12px] text-ink-3" aria-hidden>
                  ·
                </span>
                <span
                  className="shrink-0 text-[12px] font-medium text-ink-3"
                  title={formatEditedAt(post.editedAt)}
                >
                  Edited
                </span>
              </>
            ) : null}
          </div>
          {/* One concise subtitle line — role · company · city. Visibility only
              shows (as a leading icon + label) when it's not public; the post
              type lives once in the chip, so no "Public · Requirement" noise. */}
          {(authorSub || !isPublic) && (
            <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] leading-snug text-ink-3">
              {!isPublic && (
                <>
                  <VisIcon className="size-3 shrink-0 opacity-80" aria-hidden />
                  <span className="shrink-0">{vis.label}</span>
                  {authorSub && (
                    <span aria-hidden className="shrink-0 opacity-60">
                      ·
                    </span>
                  )}
                </>
              )}
              {authorSub && <span className="truncate">{authorSub}</span>}
            </p>
          )}
        </div>
        {kind && KindIcon && (
          <Chip className={cn("mt-0.5 shrink-0 font-semibold", kind.cls)}>
            <KindIcon className="size-3.5" />
            {kind.label}
          </Chip>
        )}
        <div ref={menuRef} className="relative mt-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="More options"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="icon-btn-sm size-8 text-ink-3"
          >
            {deleting ? <Loader2 className="size-4 animate-spin" /> : <Ellipsis className="size-4" />}
          </button>
          {menuOpen && (
            <div
              role="menu"
              className="absolute top-full right-0 z-30 mt-1 min-w-[11.5rem] overflow-hidden rounded-2xl border border-line bg-card py-1 shadow-lift"
            >
              <button
                type="button"
                role="menuitem"
                onClick={copyPostLink}
                className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
              >
                <Link2 className="size-4 text-ink-3" /> Copy link
              </button>
              {isOwner ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      setEditOpen(true);
                    }}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
                  >
                    <Pencil className="size-4 text-ink-3" /> Edit post
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void onDeletePost()}
                    className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-danger transition hover:bg-danger/5"
                  >
                    <Trash2 className="size-4" /> Delete post
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setReportOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
                >
                  <Flag className="size-4 text-danger" /> Report post
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/*
        Two lines + "…more" only when something follows the text — a photo,
        video, poll or attachment. On a text-only post the words are the post,
        so clamping them buys nothing and costs the reader a click.
      */}
      {/*
        Trimmed, not just truthy. A photo-only post carries a blank or
        newline-only caption, and an empty paragraph still occupies a line box —
        that was the band of dead space sitting between the name and the image.
      */}
      {bodyText.trim() && (
        <PostTranslate
          text={bodyText}
          collapsible={mediaItems.length > 0 || !!post.poll || !!post.attachment}
        />
      )}

      {/* Rich link embed — player / link card. The URL it renders is stripped
          from the body above, so the post does not print the destination twice. */}
      {!post.poll && !post.attachment ? <LinkEmbed text={post.text} /> : null}

      {post.poll && (
        <div className="mt-2 space-y-2">
          {post.poll.question && post.poll.question !== post.text && (
            <p className="text-[13px] font-semibold text-ink">{post.poll.question}</p>
          )}
          {post.poll.options.map((o, i) => {
            const pct = pollTotal ? Math.round((o.votes / pollTotal) * 100) : 0;
            const mine = myPollVotes.includes(i);
            const showResults = hasPollVoted;
            const multi = !!post.poll!.allowMultiple;
            return (
              <button
                key={o.id || `${o.label}-${i}`}
                type="button"
                onClick={() => votePoll(post.id, i)}
                className={cn(
                  "relative w-full overflow-hidden rounded-xl border px-3 py-2.5 text-left text-sm transition",
                  mine
                    ? "border-brand/45 bg-brand/[0.04] ring-1 ring-brand/15"
                    : "border-line hover:bg-card-2",
                )}
              >
                {showResults && (
                  <span
                    className={cn(
                      "absolute inset-y-0 left-0 transition-[width]",
                      mine ? "bg-brand/15" : "bg-brand/8",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                )}
                <span className="relative flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center border transition",
                        multi ? "rounded-md" : "rounded-full",
                        mine
                          ? "border-brand bg-brand text-white"
                          : "border-line-strong bg-card",
                      )}
                      aria-hidden
                    >
                      {mine && (
                        <span className={cn(multi ? "text-[9px] font-black leading-none" : "size-1.5 rounded-full bg-white")} >
                          {multi ? "✓" : null}
                        </span>
                      )}
                    </span>
                    <span className={cn("font-medium", mine && "text-brand")}>{o.label}</span>
                  </span>
                  {showResults && (
                    <span className="shrink-0 text-xs font-bold tabular-nums text-ink-2">
                      {pct}%
                      <span className="ml-1 font-medium text-ink-3">· {o.votes}</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
            <span>
              {pollTotal} vote{pollTotal === 1 ? "" : "s"}
            </span>
            <span aria-hidden>·</span>
            <span>
              {post.poll.allowMultiple
                ? "Select multiple · tap again to uncheck"
                : hasPollVoted
                  ? "Tap another option to change your vote"
                  : "Choose one option"}
            </span>
          </p>
        </div>
      )}

      {mediaAttachment && mediaItems.length > 0 && (
        <PostMediaCarousel
          items={mediaItems}
          fallbackLabel={mediaAttachment.label}
          fallbackGrad={mediaAttachment.grad}
          onOpen={openMediaAt}
        />
      )}

      {post.attachment?.type === "rfq" && (
        <div className="mt-3 overflow-hidden rounded-2xl border border-market/25 bg-gradient-to-br from-market/[0.08] via-card to-card">
          <div className="flex items-center justify-between gap-2 border-b border-market/15 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-market/15 text-market">
                <ClipboardList className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wide text-market uppercase">
                  Requirement
                </p>
                <p className="truncate text-[12px] font-semibold text-ink">
                  {[post.attachment.category, post.attachment.closes].filter(Boolean).join(" · ") ||
                    "Open RFQ"}
                </p>
              </div>
            </div>
            <Chip className="shrink-0 bg-success/10 font-semibold text-success">Open</Chip>
          </div>
          <div className="grid grid-cols-1 gap-2 px-3.5 py-3 sm:grid-cols-3">
            <div className="rounded-xl bg-card/80 px-3 py-2 ring-1 ring-line/70">
              <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">Quantity</p>
              <p className="mt-0.5 text-[13px] font-bold text-ink">{post.attachment.qty || "—"}</p>
            </div>
            <div className="rounded-xl bg-card/80 px-3 py-2 ring-1 ring-line/70">
              <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">Budget</p>
              <p className="mt-0.5 text-[13px] font-bold text-ink">{post.attachment.budget || "—"}</p>
            </div>
            <div className="rounded-xl bg-card/80 px-3 py-2 ring-1 ring-line/70">
              <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">Deliver to</p>
              <p className="mt-0.5 text-[13px] font-bold text-ink">
                {post.attachment.city || "—"}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-market/10 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-ink-3">
              {post.attachment.responses === 0
                ? "No quotes yet — be the first"
                : `${post.attachment.responses} supplier${post.attachment.responses === 1 ? "" : "s"} responded`}
            </p>
            <button type="button" onClick={() => setQuoteOpen(true)} className={btn("market", "sm")}>
              Respond with quote
            </button>
          </div>
        </div>
      )}

      <footer className="relative z-10 mt-2.5 border-t border-line pt-1">
        {/*
          One row, not two.

          The reaction tally used to sit on a line of its own above the actions,
          which cost a full row of height and left an obvious gap in the middle
          of every card. The tally now leads the same row the buttons are on,
          and the comment / share totals ride on their own buttons instead of
          being repeated as sentences — so nothing was lost with the row.
        */}
        <div className="flex items-center gap-0.5">
          <ReactionSummary post={post} className="mr-1 shrink-0" />
          <div className="min-w-0 flex-1">
            <ReactionButton post={post} compact />
          </div>
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className="flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink sm:text-xs"
          >
            <MessageCircle className="size-3.5 shrink-0 sm:size-4" />
            <span className="hidden truncate sm:inline">Comment</span>
            {commentCount > 0 && (
              <span className="tabular-nums text-ink-3">{commentCount}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink sm:text-xs"
          >
            <Share2 className="size-3.5 shrink-0 sm:size-4" />
            <span className="hidden truncate sm:inline">Share</span>
            {post.shares > 0 && (
              <span className="tabular-nums text-ink-3">{post.shares}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => toggleSave(post.id)}
            className={cn(
              "flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition hover:bg-card-2 sm:text-xs",
              post.saved ? "text-brand" : "text-ink-2 hover:text-ink",
            )}
          >
            <Bookmark className={cn("size-3.5 shrink-0 sm:size-4", post.saved && "fill-brand")} />
            <span className="hidden truncate sm:inline">{post.saved ? "Saved" : "Save"}</span>
          </button>
        </div>

        {showComments && (
          <div className="mt-3 space-y-3 border-t border-line pt-3">
            {post.commentList.map((c) => (
              <div key={c.id} className="flex items-start gap-2.5">
                <Avatar name={c.author.name} src={c.author.avatarUrl} size={30} />
                <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm bg-card-2 px-3 py-2">
                  <p className="text-xs font-bold">{c.author.name}</p>
                  <p className="text-[13px] text-ink">{c.text}</p>
                </div>
              </div>
            ))}
            <div className="flex items-center gap-2.5">
              <Avatar name={meLabel} src={userProfile.avatarUrl || undefined} size={30} />
              <div className="relative flex-1">
                <input
                  className="input py-2 pr-10"
                  placeholder="Add a comment…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitComment()}
                />
                <button
                  onClick={submitComment}
                  aria-label="Send comment"
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-brand disabled:text-ink-3"
                  disabled={!draft.trim()}
                >
                  <Send className="size-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </footer>

      {post.attachment?.type === "rfq" && (
        <QuoteModal
          open={quoteOpen}
          onClose={() => setQuoteOpen(false)}
          rfqId={post.attachment.rfqId || post.id}
          rfqTitle={post.text.slice(0, 80)}
          buyerName={post.author.company || post.author.name}
          defaultItem={post.attachment.qty && post.attachment.qty !== "—" ? post.attachment.qty : ""}
        />
      )}

      {isOwner && (
        <EditPostModal open={editOpen} onClose={() => setEditOpen(false)} post={post} />
      )}

      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={`${post.author.name}'s post`}
        seed={post.id}
        url={postShareUrl(post.id)}
        text={postShareText(post.author.name, post.text)}
        onShared={() => sharePost(post.id)}
      />
      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        subject={`${post.author.name}'s post`}
        subjectType="post"
        subjectId={post.id}
        subjectLabel={`${post.author.name}: ${post.text.slice(0, 120) || "Media post"}`}
        metadata={{
          authorId: post.authorId,
          authorName: post.author.name,
          kind: post.kind,
          preview: post.text.slice(0, 280),
        }}
      />
    </article>
  );
}

/**
 * Every feed media frame is 4:5. Not a clamp — a constant.
 *
 * The frame used to adopt each item's own aspect within clamps, which meant a
 * column of posts stepped between 1.91:1 letterboxes and 4:5 portraits and the
 * feed never settled into a rhythm. Cards also reflowed as each image measured,
 * shifting everything below.
 *
 * One shape means the scroll cadence is predictable and nothing jumps. Detail is
 * not lost: tapping opens the full viewer, which renders object-contain at the
 * item's true aspect, so a 16:9 or 9:16 source is croppped for the feed and whole
 * in the viewer.
 */
const FEED_ASPECT = 4 / 5;

/**
 * Multi-image feed media — Instagram / X / LinkedIn style carousel:
 * full-width slides, snap scroll, chevrons, counter, dots.
 * Single image stays a simple full-width tile.
 *
 * The frame adopts the lead item's real aspect ratio (clamped) instead of a
 * hard-coded crop, and videos play inline via {@link FeedVideo} — a Facebook-
 * style player (muted autoplay on scroll, scrubber, mute, fullscreen).
 */
function PostMediaCarousel({
  items,
  fallbackLabel,
  fallbackGrad,
  onOpen,
}: {
  items: PostMediaItem[];
  fallbackLabel: string;
  fallbackGrad: string;
  onOpen: (index: number) => void;
}) {
  const count = items.length;
  const multi = count > 1;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);

  // No source measurement any more: the frame is fixed, so there is nothing to
  // measure and no post-measure reflow to cause.

  const syncIndex = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || !multi) return;
    const w = el.clientWidth || 1;
    const next = Math.round(el.scrollLeft / w);
    setIndex(Math.max(0, Math.min(count - 1, next)));
  }, [count, multi]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !multi) return;
    syncIndex();
    el.addEventListener("scroll", syncIndex, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncIndex) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", syncIndex);
      ro?.disconnect();
    };
  }, [multi, syncIndex, count]);

  function goTo(i: number) {
    const el = scrollerRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(count - 1, i));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
    setIndex(clamped);
  }

  function onKeyNav(e: React.KeyboardEvent) {
    if (!multi) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      goTo(index + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(index - 1);
    }
  }

  return (
    <div
      /* Full-bleed: the negative margin cancels the card's padding so the photo
         reaches both edges the way LinkedIn's does. Inset behind a rounded
         border it read as a picture of a picture. */
      className="group/media relative mt-2 -mx-3 overflow-hidden bg-card-2 sm:-mx-3.5"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onKeyDown={onKeyNav}
    >
      <div
        ref={scrollerRef}
        tabIndex={multi ? 0 : undefined}
        role={multi ? "region" : undefined}
        aria-roledescription={multi ? "carousel" : undefined}
        aria-label={multi ? `Post media, ${count} items` : undefined}
        style={{ aspectRatio: FEED_ASPECT }}
        className={cn(
          /*
            No max-height here, deliberately.

            aspect-ratio sets the height from the width, and a max-height then
            clamps that height WITHOUT narrowing the width — so the element silently
            renders wider than its declared ratio. With the old
            max-h-[min(34rem,76vh)] a 635px-wide card wanted 794px of height, got
            clamped to 544px, and displayed at 1.17:1 instead of 4:5. The frame
            looked roughly square and the fixed ratio did nothing.

            Height is bounded by the card column width instead, which is what makes
            4:5 exact rather than aspirational.
          */
          "flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain scroll-smooth bg-black",
          "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden",
          multi && "cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        )}
      >
        {items.map((m, i) => {
          const hasUrl = !!m.url;
          const isGif = m.kind === "gif" || m.url?.toLowerCase().includes(".gif");

          // Video plays inline — its own frame, no modal-opening wrapper.
          if (hasUrl && m.kind === "video") {
            return (
              <div
                key={m.id || i}
                className="relative h-full w-full min-w-full shrink-0 snap-center snap-always overflow-hidden"
              >
                <FeedVideo
                  src={m.url}
                  poster={m.thumb || undefined}
                  label={m.label || fallbackLabel}
                  active={i === index}
                  onExpand={() => onOpen(i)}
                />
              </div>
            );
          }

          return (
            <button
              key={m.id || i}
              type="button"
              onClick={() => onOpen(i)}
              aria-label={m.label || fallbackLabel || `Media ${i + 1}`}
              className={cn(
                "relative h-full w-full min-w-full shrink-0 snap-center snap-always overflow-hidden",
                !hasUrl && cn("flex flex-col items-center justify-center gap-2 bg-gradient-to-br", fallbackGrad),
              )}
            >
              {hasUrl ? (
                m.kind === "doc" ? (
                  <span className="flex size-full flex-col items-center justify-center gap-2.5 bg-card-2 px-6">
                    <span className="flex size-14 items-center justify-center rounded-2xl bg-card ring-1 ring-line">
                      <FileText className="size-7 text-brand" />
                    </span>
                    <span className="max-w-full truncate text-[13px] font-bold text-ink">
                      {m.label || fallbackLabel}
                    </span>
                    <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                      {(m.label || "").split(".").pop() || "file"} · Tap to view
                    </span>
                  </span>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.url}
                    alt={m.label || fallbackLabel}
                    className="size-full object-cover"
                    loading={i === 0 ? "eager" : "lazy"}
                    draggable={false}
                  />
                )
              ) : (
                <>
                  <ImageIcon className="size-8 text-ink-2" />
                  <p className="px-4 text-center text-xs font-medium text-ink-2">{fallbackLabel}</p>
                </>
              )}
              {isGif && (
                <span className="absolute bottom-3 left-3 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
                  GIF
                </span>
              )}
            </button>
          );
        })}
      </div>

      {multi && (
        <>
          {/* Counter — Instagram / X style */}
          <span className="pointer-events-none absolute top-2.5 right-2.5 z-[1] rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm">
            {index + 1} / {count}
          </span>

          <button
            type="button"
            aria-label="Previous media"
            disabled={index <= 0}
            onClick={(e) => {
              e.stopPropagation();
              goTo(index - 1);
            }}
            className={cn(
              "absolute top-1/2 left-2 z-[1] flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white shadow-md backdrop-blur-sm transition hover:bg-black/65 disabled:pointer-events-none disabled:opacity-0",
              /* Subtly visible at rest so multi-image posts are discoverable —
                 fully opaque on hover. (Was opacity-0: no affordance at all.) */
              "sm:opacity-70 sm:group-hover/media:opacity-100",
              (hovering || index > 0) && "max-sm:opacity-100",
              index <= 0 && "opacity-0",
            )}
          >
            <ChevronLeft className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Next media"
            disabled={index >= count - 1}
            onClick={(e) => {
              e.stopPropagation();
              goTo(index + 1);
            }}
            className={cn(
              "absolute top-1/2 right-2 z-[1] flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white shadow-md backdrop-blur-sm transition hover:bg-black/65 disabled:pointer-events-none disabled:opacity-0",
              /* Subtly visible at rest so multi-image posts are discoverable —
                 fully opaque on hover. (Was opacity-0: no affordance at all.) */
              "sm:opacity-70 sm:group-hover/media:opacity-100",
              index < count - 1 && "max-sm:opacity-100",
              index >= count - 1 && "opacity-0",
            )}
          >
            <ChevronRight className="size-5" />
          </button>

          {/* Dots — Facebook / LinkedIn style (cap at 10) */}
          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-[1] flex items-center justify-center gap-1.5">
            {count <= 10
              ? items.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Go to media ${i + 1}`}
                    aria-current={i === index}
                    onClick={(e) => {
                      e.stopPropagation();
                      goTo(i);
                    }}
                    className={cn(
                      "pointer-events-auto h-1.5 rounded-full transition-all",
                      i === index ? "w-4 bg-white shadow-sm" : "w-1.5 bg-white/50 hover:bg-white/80",
                    )}
                  />
                ))
              : (
                <span className="rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white backdrop-blur-sm">
                  {index + 1} of {count}
                </span>
              )}
          </div>
        </>
      )}
    </div>
  );
}
