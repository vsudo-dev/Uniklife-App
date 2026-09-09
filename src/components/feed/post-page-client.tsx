"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Link2,
  Loader2,
  Share2,
  TriangleAlert,
} from "@/components/ui/icons";
import { PostCard } from "@/components/feed/post-card";
import { ShareSheet } from "@/components/feed/share-sheet";
import { btn } from "@/components/ui/button";
import {
  copyTextToClipboard,
  fetchPostById,
  formatPostTime,
  postShareText,
  postShareUrl,
} from "@/lib/posts";
import { ensurePostInStore, sharePost, toast, useStore, type FeedPost } from "@/lib/store";
import { trackContentView } from "@/lib/user-analytics";

/**
 * Public shared post — Twitter / LinkedIn / Facebook status page style.
 * Layout chrome comes from PublicShareShell; this is the post body only.
 */
export function PostPageClient({ postId }: { postId: string }) {
  const router = useRouter();
  const fromStore = useStore((s) => s.posts.find((p) => p.id === postId) ?? null);
  const authUser = useStore((s) => s.authUser);
  const signedIn = !!authUser?.id;
  const [remote, setRemote] = useState<FeedPost | null>(null);
  const [loading, setLoading] = useState(!fromStore);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const post = fromStore ?? remote;
  const shareUrl = postShareUrl(postId);

  useEffect(() => {
    let active = true;
    if (fromStore) {
      setLoading(false);
      setError(null);
    } else {
      setLoading(true);
    }
    void fetchPostById(postId).then(({ post: p, error: err }) => {
      if (!active) return;
      if (err) {
        if (!fromStore) setError(err);
      } else if (!p) {
        if (!fromStore) setError("This post is unavailable or was removed.");
      } else {
        ensurePostInStore(p);
        setRemote(p);
        setError(null);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [postId, fromStore]);

  useEffect(() => {
    if (!post) return;
    const title = post.text.trim().slice(0, 60) || `Post by ${post.author.name}`;
    document.title = `${title} · Uniklife`;
  }, [post]);

  useEffect(() => {
    if (!post?.id || !post.authorId) return;
    void trackContentView({
      kind: "post",
      subjectId: post.id,
      ownerId: post.authorId,
    });
  }, [post?.id, post?.authorId]);

  async function copyLink() {
    const ok = await copyTextToClipboard(shareUrl);
    toast(ok ? "Link copied — ready to share" : "Could not copy link", ok ? "success" : "danger");
  }

  if (loading && !post) {
    return (
      <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-3 px-4 py-16 text-ink-3">
        <Loader2 className="size-7 animate-spin text-brand" />
        <p className="text-sm font-medium">Opening post…</p>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
          <TriangleAlert className="size-7" />
        </span>
        <h1 className="mt-4 text-lg font-extrabold">Post not found</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-3">
          {error || "This link may be broken, or the post was deleted."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => router.back()} className={btn("outline", "md")}>
            <ArrowLeft className="size-4" /> Go back
          </button>
          <Link href={signedIn ? "/home" : "/explore"} className={btn("primary", "md")}>
            {signedIn ? "Open feed" : "Explore Uniklife"}
          </Link>
        </div>
      </div>
    );
  }

  const timeLabel = formatPostTime(post.time);

  return (
    <div className="space-y-0 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Mobile-friendly page chrome — never covers the post */}
      <div className="sticky top-[var(--topbar-h,3.5rem)] z-20 border-b border-line/70 bg-bg/90 px-3 py-2.5 backdrop-blur-md sm:static sm:top-auto sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && window.history.length > 1) router.back();
              else router.push(signedIn ? "/home" : "/explore");
            }}
            className={btn("ghost", "sm", "shrink-0 -ml-1")}
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">Back</span>
          </button>

          <div className="min-w-0 flex-1 text-center sm:text-left">
            <p className="truncate text-[12px] font-semibold text-ink">
              {post.author.name}
              <span className="font-medium text-ink-3"> · {timeLabel}</span>
            </p>
            <p className="hidden text-[11px] text-ink-3 sm:block">Post</p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void copyLink()}
              className={btn("soft", "sm")}
              aria-label="Copy link"
            >
              <Link2 className="size-3.5" />
              <span className="hidden sm:inline">Copy</span>
            </button>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className={btn("soft", "sm")}
              aria-label="Share"
            >
              <Share2 className="size-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>
      </div>

      {/* Post body — no overflow clip that hides header meta */}
      <div className="border-y border-line bg-card sm:mt-3 sm:rounded-2xl sm:border">
        <PostCard
          post={post}
          className="rounded-none border-0 shadow-none sm:rounded-2xl"
          initialCommentsOpen
        />
      </div>

      {!signedIn && (
        <div className="mx-3 mt-3 rounded-2xl border border-line bg-card-2/50 px-4 py-4 text-center sm:mx-0">
          <p className="text-[13px] font-semibold text-ink">Join the conversation on Uniklife</p>
          <p className="mt-1 text-[12px] text-ink-3">
            Sign in to react, comment, and follow {post.author.name}.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Link
              href={`/login?next=${encodeURIComponent(`/post/${postId}`)}`}
              className={btn("primary", "sm")}
            >
              Sign in
            </Link>
            <Link
              href={`/signup?next=${encodeURIComponent(`/post/${postId}`)}`}
              className={btn("outline", "sm")}
            >
              Create free account
            </Link>
          </div>
        </div>
      )}

      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title={`${post.author.name}'s post`}
        url={shareUrl}
        text={postShareText(post.author.name, post.text)}
        seed={post.id}
        onShared={() => sharePost(post.id)}
      />
    </div>
  );
}
