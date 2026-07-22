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
 * immediately-released player and cached per URL, so it never competes with
 * the on-screen playback decoder.
 */
const cache = new Map<string, VideoThumbnail>();
const pending = new Map<string, Promise<VideoThumbnail | null>>();
let queue: Promise<unknown> = Promise.resolve();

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
    if (cached) return cached;
    let player: VideoPlayer | null = null;
    try {
      player = createVideoPlayer(uri);
      player.muted = true;
      await waitReady(player);
      const thumbs = await player.generateThumbnailsAsync(0.1, { maxWidth: 720 });
      const thumb = thumbs?.[0] ?? null;
      if (thumb) cache.set(uri, thumb);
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
