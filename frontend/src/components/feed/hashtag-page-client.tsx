"use client";

/**
 * /hashtag/[tag] — every post carrying one tag, newest first, the X/Facebook
 * way. Reached by clicking a `#tag` in any post body.
 *
 * Reads go through the normal client, so RLS decides which posts a reader can
 * see, exactly as on the home feed. See lib/hashtag-feed.ts for why the
 * database match is followed by a client-side exact-tag filter.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Hash, Loader2 } from "@/components/ui/icons";
import { PostCard } from "@/components/feed/post-card";
import { btn } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchHashtagPosts } from "@/lib/hashtag-feed";
import { ensurePostInStore, type FeedPost } from "@/lib/store";

function PostSkeleton() {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-5/6" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
    </div>
  );
}

export function HashtagPageClient({ tag }: { tag: string }) {
  const router = useRouter();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const gen = useRef(0);

  /* One "Load more" should show something: rows that only matched a longer
     tag are dropped, so keep reading until this batch found a post or the
     table ran out (a few pages at most). */
  const loadFrom = useCallback(
    async (from: number) => {
      const my = gen.current;
      let at = from;
      const found: FeedPost[] = [];
      let more = true;
      for (let i = 0; i < 5 && more && found.length === 0; i++) {
        const page = await fetchHashtagPosts(tag, at);
        if (my !== gen.current) return null;
        if (!page) return null;
        found.push(...page.posts);
        at = page.nextOffset;
        more = page.hasMore;
      }
      for (const p of found) ensurePostInStore(p);
      return { found, at, more };
    },
    [tag],
  );

  useEffect(() => {
    gen.current += 1;
    const my = gen.current;
    setPosts([]);
    setOffset(0);
    setHasMore(false);
    setError(false);
    setLoading(true);
    void loadFrom(0).then((r) => {
      if (my !== gen.current) return;
      setLoading(false);
      if (!r) {
        setError(true);
        return;
      }
      setPosts(r.found);
      setOffset(r.at);
      setHasMore(r.more);
    });
  }, [loadFrom]);

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    const r = await loadFrom(offset);
    setLoadingMore(false);
    if (!r) return;
    setPosts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      return [...prev, ...r.found.filter((p) => !seen.has(p.id))];
    });
    setOffset(r.at);
    setHasMore(r.more);
  }

  const countLabel = loading
    ? "Loading posts…"
    : `${posts.length}${hasMore ? "+" : ""} ${posts.length === 1 && !hasMore ? "post" : "posts"}`;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3 pb-10">
      <div className="card flex items-center gap-3 p-4">
        <button
          type="button"
          onClick={() => router.back()}
          aria-label="Back"
          className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-card-2 hover:text-ink"
        >
          <ArrowLeft className="size-5" />
        </button>
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand">
          <Hash className="size-5" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-[18px] font-bold tracking-tight text-ink">#{tag}</h1>
          <p className="text-[12.5px] text-ink-3">{countLabel}</p>
        </div>
      </div>

      {loading ? (
        <>
          <PostSkeleton />
          <PostSkeleton />
          <PostSkeleton />
        </>
      ) : error ? (
        <div className="card p-8 text-center">
          <p className="text-[14px] font-semibold text-ink">Couldn’t load posts</p>
          <p className="mt-1 text-[12.5px] text-ink-3">Check your connection and try again.</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="card p-8 text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-card-2 text-ink-3">
            <Hash className="size-6" />
          </div>
          <p className="mt-3 text-[14px] font-semibold text-ink">No posts with #{tag} yet</p>
          <p className="mt-1 text-[12.5px] text-ink-3">Add #{tag} to a post and it will show up here.</p>
        </div>
      ) : (
        <>
          {posts.map((p) => (
            <PostCard key={p.id} post={p} className="card-hover" />
          ))}
          {hasMore && (
            <div className="flex justify-center pt-1">
              <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className={btn("soft", "sm")}>
                {loadingMore && <Loader2 className="size-3.5 animate-spin" />}
                Load more
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
