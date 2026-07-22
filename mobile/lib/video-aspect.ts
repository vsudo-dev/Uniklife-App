import { useEffect, useState } from "react";
import type { VideoPlayer } from "expo-video";

/**
 * Natural width/height ratio of the player's loaded video, or `null` while
 * unknown.
 *
 * Resolution is belt-and-braces because platforms surface the size at
 * different moments (Android often binds the track only around `readyToPlay`):
 *   1. direct `player.videoTrack.size` read (now + on `readyToPlay` + short poll)
 *   2. `videoTrackChange` event
 *   3. `sourceLoad` event → `availableVideoTracks[0].size`
 *
 * Deliberately NO `generateThumbnailsAsync` fallback: each probe spins up an
 * extra decoder, and with several feed videos mounted that exhausts Android's
 * MediaCodec pool (players keep "playing" but render black frames).
 *
 * Drives orientation-aware layout: feed frames size to the real video shape
 * and reels choose cover (portrait) vs contain (landscape).
 */
export function useVideoAspect(player: VideoPlayer): number | null {
  const [aspect, setAspect] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    let found = false;

    const apply = (width?: number | null, height?: number | null): boolean => {
      if (!alive || found) return found;
      if (width && height && width > 0 && height > 0) {
        found = true;
        setAspect(width / height);
      }
      return found;
    };

    const readTrack = (): boolean => {
      try {
        const size = player.videoTrack?.size;
        return apply(size?.width, size?.height);
      } catch {
        return false; // player mid-release — ignore
      }
    };

    readTrack();

    const subscriptions = [
      player.addListener("videoTrackChange", ({ videoTrack }) => {
        apply(videoTrack?.size?.width, videoTrack?.size?.height);
      }),
      player.addListener("sourceLoad", ({ availableVideoTracks }) => {
        const size = availableVideoTracks?.[0]?.size;
        apply(size?.width, size?.height);
      }),
      player.addListener("statusChange", ({ status }) => {
        if (status === "readyToPlay") readTrack();
      }),
    ];

    // Backstop: some sources bind the track late without any event.
    const poll = setInterval(() => {
      if (found) {
        clearInterval(poll);
        return;
      }
      readTrack();
    }, 600);
    const stopPoll = setTimeout(() => clearInterval(poll), 6000);

    return () => {
      alive = false;
      subscriptions.forEach((subscription) => subscription.remove());
      clearInterval(poll);
      clearTimeout(stopPoll);
    };
  }, [player]);

  return aspect;
}
