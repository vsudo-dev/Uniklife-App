/**
 * The playback layer of the lesson player, kept apart from the chrome.
 *
 * The old player put transport, gestures, chrome timers and view code in one
 * 1,200-line component, which is why it drifted: a seek and a tooltip lived in
 * the same scope, so neither could be reasoned about alone. This file owns the
 * `VideoPlayer` and nothing that is drawn.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { VideoPlayer } from "expo-video";

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
/** One tap of the skip button, and one step of a double-tap seek. */
export const SKIP = 10;
/** Idle time before the chrome fades, matching YouTube's ~3s. */
export const HIDE_MS = 3200;

/**
 * How close the player has to land before a seek is considered done.
 *
 * Seeking is not exact: the decoder lands on the nearest keyframe, so asking
 * for 60.0 can report 59.6. Anything under a second is the seek arriving, not
 * playback moving.
 */
const SEEK_SETTLE = 1.0;
/**
 * A seek that never reports back must not freeze the scrubber forever — a
 * dropped frame or a stalled network read can swallow the confirming event.
 */
const SEEK_TIMEOUT_MS = 2500;

export function formatTime(t: number): string {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export type PlaybackState = {
  playing: boolean;
  muted: boolean;
  volume: number;
  time: number;
  duration: number;
  rate: number;
  buffering: boolean;
  ended: boolean;
};

/**
 * Playback state, and the one safe way to move the playhead.
 *
 * WHY SEEKING NEEDED ITS OWN GUARD
 *
 * `player.currentTime = t` is a request, not an assignment. The player keeps
 * emitting `timeUpdate` from where it still is until the decoder arrives, and
 * the old code wrote every one of those straight into React state. Seeking
 * forward hid it — the stale values were behind the target and were quickly
 * overtaken. Seeking BACKWARD did not: ask for −10s and the next few updates
 * still report the old, LATER position, so the scrubber snapped back to where
 * it started and then jumped again when the seek landed. That is the backwards
 * judder.
 *
 * So a seek records its target and ignores incoming times until the player
 * reports somewhere near it. The scrubber shows the place you asked for, once,
 * and stops arguing with itself.
 */
export function usePlayback(
  player: VideoPlayer,
  opts: {
    onProgress?: (p: { currentTime: number; duration: number; ratio: number; playing: boolean }) => void;
    onEnded?: () => void;
  },
): PlaybackState & {
  seekTo: (t: number) => number;
  skipBy: (delta: number) => number;
  togglePlay: () => void;
  setRate: (r: number) => void;
  setMuted: (m: boolean) => void;
  setVolume: (v: number) => void;
  replay: () => void;
  clearEnded: () => void;
} {
  const [playing, setPlaying] = useState(() => player.playing);
  const [muted, setMutedState] = useState(() => player.muted);
  const [volume, setVolumeState] = useState(() => player.volume ?? 1);
  const [time, setTime] = useState(() => player.currentTime || 0);
  const [duration, setDuration] = useState(() => player.duration || 0);
  const [rate, setRateState] = useState(() => player.playbackRate || 1);
  const [buffering, setBuffering] = useState(() => player.status === "loading");
  const [ended, setEnded] = useState(false);

  /** Target of a seek still in flight, or null when the playhead is trusted. */
  const pendingSeek = useRef<number | null>(null);
  const pendingSince = useRef(0);

  const { onProgress, onEnded } = opts;
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  useEffect(() => {
    onProgressRef.current = onProgress;
    onEndedRef.current = onEnded;
  }, [onProgress, onEnded]);

  useEffect(() => {
    const subs = [
      player.addListener("playingChange", ({ isPlaying }) => {
        setPlaying(isPlaying);
        if (isPlaying) setBuffering(false);
      }),
      player.addListener("timeUpdate", ({ currentTime }) => {
        const target = pendingSeek.current;
        if (target != null) {
          const arrived = Math.abs(currentTime - target) <= SEEK_SETTLE;
          const expired = Date.now() - pendingSince.current > SEEK_TIMEOUT_MS;
          if (!arrived && !expired) return; // still the pre-seek position
          pendingSeek.current = null;
        }
        setTime(currentTime);
        const d = player.duration || 0;
        if (d > 0) {
          setDuration(d);
          onProgressRef.current?.({
            currentTime,
            duration: d,
            ratio: Math.max(0, Math.min(1, currentTime / d)),
            playing: player.playing,
          });
        }
      }),
      player.addListener("statusChange", ({ status }) => {
        setBuffering(status === "loading");
      }),
      player.addListener("playToEnd", () => {
        setEnded(true);
        setPlaying(false);
        onEndedRef.current?.();
      }),
      player.addListener("volumeChange", ({ volume: v }) => {
        setVolumeState(v);
      }),
      player.addListener("mutedChange", ({ muted: m }) => {
        setMutedState(m);
      }),
      player.addListener("playbackRateChange", ({ playbackRate }) => {
        setRateState(playbackRate);
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player]);

  /** Move the playhead, and hold the UI there until the player agrees. */
  const seekTo = useCallback(
    (t: number) => {
      const d = player.duration || duration || 0;
      const next = Math.max(0, d > 0 ? Math.min(d, t) : Math.max(0, t));
      pendingSeek.current = next;
      pendingSince.current = Date.now();
      player.currentTime = next;
      setTime(next);
      // Seeking back out of the end card puts you in the video again.
      if (d > 0 && next < d - 0.5) setEnded(false);
      return next;
    },
    [player, duration],
  );

  const skipBy = useCallback(
    (delta: number) => {
      // From the pending target when one is in flight, so repeated taps add up
      // instead of each one starting again from the last reported position.
      const base = pendingSeek.current ?? player.currentTime ?? time;
      return seekTo(base + delta);
    },
    [player, seekTo, time],
  );

  const togglePlay = useCallback(() => {
    if (ended) {
      seekTo(0);
      setEnded(false);
      player.play();
      return;
    }
    if (player.playing) player.pause();
    else player.play();
  }, [player, ended, seekTo]);

  const setRate = useCallback(
    (r: number) => {
      player.playbackRate = r;
      setRateState(r);
    },
    [player],
  );

  const setMuted = useCallback(
    (m: boolean) => {
      player.muted = m;
      setMutedState(m);
    },
    [player],
  );

  const setVolume = useCallback(
    (v: number) => {
      const clamped = Math.max(0, Math.min(1, v));
      player.volume = clamped;
      setVolumeState(clamped);
      if (clamped > 0 && player.muted) {
        player.muted = false;
        setMutedState(false);
      }
    },
    [player],
  );

  const replay = useCallback(() => {
    seekTo(0);
    setEnded(false);
    player.play();
  }, [player, seekTo]);

  const clearEnded = useCallback(() => setEnded(false), []);

  return {
    playing, muted, volume, time, duration, rate, buffering, ended,
    seekTo, skipBy, togglePlay, setRate, setMuted, setVolume, replay, clearEnded,
  };
}
