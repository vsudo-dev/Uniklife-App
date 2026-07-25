import { useEffect, useState } from "react";
import { createVideoPlayer, type VideoPlayer, type VideoThumbnail } from "expo-video";

/**
 * First-frame poster images for feed videos.
 *
 * Why: only ONE live video surface renders reliably at a time on Android
 * (the MediaCodec pool is tiny — extra ExoPlayer surfaces go black). So a feed
 * video card plays only while it's the focused item; the rest would otherwise
 * be black boxes. This gives every card a still poster to sit behind the
 * player, so nothing is ever black — the focused card just plays over its own
 * poster (no load flash either).
 *
 * Generation is GLOBALLY SERIALIZED (one at a time) with a short-lived,
 * immediately-released player, so it never competes with the on-screen
 * playback decoder.
 *
 * MEMORY: a VideoThumbnail is a SharedRef holding a NATIVE IMAGE BITMAP, not a
 * URI. At maxWidth 720 that is megabytes each, and the JS garbage collector
 * cannot free it while a Map still references it. This cache used to be
 * unbounded, so scrolling a video-heavy feed retained one bitmap per video for
 * the life of the process. It is now a small LRU whose evicted entries are
 * explicitly released() — precisely the manual-memory case the expo
 * SharedObject docs call out for image bitmaps.
 */

/**
 * Enough for the visible feed plus a scroll buffer both ways. Anything evicted
 * is far off-screen, so freeing its bitmap is not observable; scrolling back
 * simply regenerates it.
 */
const MAX_POSTERS = 24;

/** Insertion-ordered: Map preserves order, so the first key is the coldest. */
const cache = new Map<string, VideoThumbnail>();
const pending = new Map<string, Promise<VideoThumbnail | null>>();
let queue: Promise<unknown> = Promise.resolve();

function releaseThumb(thumb: VideoThumbnail): void {
  try {
    thumb.release();
  } catch {
    // Already detached, or a platform without manual release — ignore.
  }
}

/** Mark `uri` most-recently-used so the LRU evicts genuinely cold entries. */
function touch(uri: string): void {
  const hit = cache.get(uri);
  if (hit === undefined) return;
  cache.delete(uri);
  cache.set(uri, hit);
}

function remember(uri: string, thumb: VideoThumbnail): void {
  cache.delete(uri);
  cache.set(uri, thumb);
  while (cache.size > MAX_POSTERS) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    const evicted = cache.get(oldest.value);
    cache.delete(oldest.value);
    if (evicted) releaseThumb(evicted);
  }
}

/**
 * Drop every cached poster and free its bitmap.
 *
 * Called on sign-out: posters are frames of content the previous account could
 * see, so holding them across a user switch is both a memory and a privacy
 * problem.
 */
export function clearVideoPosters(): void {
  for (const thumb of cache.values()) releaseThumb(thumb);
  cache.clear();
  pending.clear();
}

function waitReady(player: VideoPlayer, ms = 5000): Promise<void> {
  if (player.status === "readyToPlay") return Promise.resolve();
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      sub.remove();
      clearTimeout(timer);
      resolve();
    };
    const sub = player.addListener("statusChange", ({ status }) => {
      if (status === "readyToPlay" || status === "error") finish();
    });
    const timer = setTimeout(finish, ms);
  });
}

function generatePoster(uri: string): Promise<VideoThumbnail | null> {
  const inFlight = pending.get(uri);
  if (inFlight) return inFlight;

  const task = queue.then(async () => {
    const cached = cache.get(uri);
    if (cached) {
      touch(uri);
      return cached;
    }
    let player: VideoPlayer | null = null;
    try {
      player = createVideoPlayer(uri);
      player.muted = true;
      await waitReady(player);
      const thumbs = await player.generateThumbnailsAsync(0.1, { maxWidth: 720 });
      const thumb = thumbs?.[0] ?? null;
      // Only the first frame is kept, so release any extras rather than
      // letting their bitmaps sit unreferenced-but-unfreed.
      if (thumbs && thumbs.length > 1) {
        for (const extra of thumbs.slice(1)) releaseThumb(extra);
      }
      if (thumb) remember(uri, thumb);
      return thumb;
    } catch {
      return null;
    } finally {
      try {
        player?.release();
      } catch {
        /* already gone */
      }
    }
  });

  // Chain the queue on completion (never reject the chain).
  queue = task.catch(() => {});
  pending.set(uri, task);
  void task.finally(() => {
    if (pending.get(uri) === task) pending.delete(uri);
  });
  return task;
}

/** Poster frame for a video URL, or `null` until generated (or on failure). */
export function useVideoPoster(uri: string | null | undefined): VideoThumbnail | null {
  const [poster, setPoster] = useState<VideoThumbnail | null>(() =>
    uri ? cache.get(uri) ?? null : null,
  );

  useEffect(() => {
    if (!uri) {
      setPoster(null);
      return;
    }
    const cached = cache.get(uri);
    if (cached) {
      touch(uri);
      setPoster(cached);
      return;
    }
    let alive = true;
    void generatePoster(uri).then((thumb) => {
      if (alive) setPoster(thumb);
    });
    return () => {
      alive = false;
    };
  }, [uri]);

  return poster;
}
