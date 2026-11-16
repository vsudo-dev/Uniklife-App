import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { setAudioModeAsync } from "expo-audio";
import { createVideoPlayer, type VideoPlayer } from "expo-video";
import { router } from "expo-router";
import { useStreamLease, type ActiveStream, type StreamLeaseState } from "@/lib/access-limits";
import { fetchSecureStream } from "@/lib/secure-stream";
import { createSecureRefresher, type SecureRefresher } from "@/lib/secure-refresh";
import { useSession } from "@/providers/session-provider";

export interface ActiveLessonInfo {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  videoUrl: string;
  posterUrl?: string | null;
  mentorName?: string | null;
  duration?: number;
  lessonIndex?: number;
  totalLessons?: number;
  mode?: "native" | "embed";
  /** Encrypted lesson: the stream URL is requested from the server (provider "secure"). */
  secure?: boolean;
  /** Drive video played by our own player (provider "drive_stream"): same server-asked, self-refreshing URL, but no watermark or PiP lock. */
  driveStream?: boolean;
  shareUrl?: string;
}

export interface PlayerController {
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
}

interface PlayerContextValue {
  activeLesson: ActiveLessonInfo | null;
  player: VideoPlayer | null;
  isPlaying: boolean;
  isMinimized: boolean;
  openLesson: (lesson: ActiveLessonInfo, startAt?: number) => void;
  setMinimized: (minimized: boolean) => void;
  minimize: () => void;
  expand: () => void;
  close: () => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  updatePlayback: (currentTime: number, duration: number, isPlaying?: boolean) => void;
  registerController: (controller: PlayerController) => void;
  unregisterController: () => void;
  /** Concurrent-stream lease for the active lesson (migration 0259). */
  stream: StreamGate;
  /** Why the active lesson cannot play (e.g. not enrolled) — set for secure lessons. */
  playbackError: string | null;
}

export interface StreamGate {
  state: StreamLeaseState;
  /** Other streams holding the account's slots (when blocked). */
  active: ActiveStream[];
  /** End another device's stream, then start playing here. */
  takeOverAndPlay: (leaseId: string) => Promise<void>;
  /** After "ended": ask for a slot again and play (may land on "blocked"). */
  watchHere: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

/*
 * WHY PROGRESS HAS ITS OWN CONTEXT
 *
 * Position updates arrive ~4×/s (and twice per tick for an embed, once from
 * the WebView bridge and once from onProgress). They used to live in the one
 * context value, which was also a fresh object every render — so every
 * usePlayer() consumer, the whole 1,500-line course screen included,
 * re-rendered four times a second for as long as a lesson played. That was
 * the mini player lag and the course page jank. Only the progress bar needs
 * the position; it reads it from here, and nothing else re-renders.
 */
export interface PlayerProgress {
  currentTime: number;
  duration: number;
  progressPct: number;
}
const PlayerProgressContext = createContext<PlayerProgress>({ currentTime: 0, duration: 0, progressPct: 0 });

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [activeLesson, setActiveLesson] = useState<ActiveLessonInfo | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMinimized, setIsMinimizedState] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [player, setPlayer] = useState<VideoPlayer | null>(null);

  const playerRef = useRef<VideoPlayer | null>(null);
  const playerSubsRef = useRef<{ remove: () => void }[]>([]);
  const controllerRef = useRef<PlayerController | null>(null);
  /** What the active lesson plays through — decides who answers the mini player. */
  const modeRef = useRef<"native" | "embed">("native");
  /** Guards against a slow replaceAsync landing after a newer lesson was opened. */
  const openSeq = useRef(0);

  /* ---- secure (encrypted) lessons ------------------------------------------
     The server returns a playlist URL whose tokens expire (~30 min). Before that
     we ask again — which also re-checks access — and swap the source in place at
     the same position and play state. */
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const secureRef = useRef<SecureRefresher | null>(null);
  const sourceMetaRef = useRef<{ title?: string; artist?: string; artwork?: string } | undefined>(undefined);

  const stopSecureTimer = useCallback(() => {
    secureRef.current?.stop();
    secureRef.current = null;
  }, []);

  // Initialize audio session for sustained background playback & lockscreen controls
  useEffect(() => {
    void (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: "doNotMix",
          allowsRecording: false,
        });
      } catch (err) {
        if (__DEV__) console.warn("[PlayerProvider] audioMode init warning:", err);
      }
    })();
  }, []);

  // Request notification permissions on Android 13+ so system media notification displays
  useEffect(() => {
    if (Platform.OS === "android") {
      void (async () => {
        try {
          const Notifications = await import("expo-notifications");
          const { status } = await Notifications.getPermissionsAsync();
          if (status !== "granted") {
            await Notifications.requestPermissionsAsync();
          }
        } catch {
          // Non-fatal if notification permissions request fails
        }
      })();
    }
  }, []);

  const cleanPlayerSubs = useCallback(() => {
    if (playerSubsRef.current.length > 0) {
      playerSubsRef.current.forEach((sub) => {
        try {
          sub.remove();
        } catch {}
      });
      playerSubsRef.current = [];
    }
  }, []);

  const beginSecureRefresh = useCallback((lessonId: string, afterSeconds: number, seq: number) => {
    secureRef.current?.stop();
    const refresher = createSecureRefresher({
      lessonId,
      fetchStream: fetchSecureStream,
      getPlayer: () => playerRef.current,
      makeSource: (uri: string) => ({ uri, metadata: sourceMetaRef.current }),
      isCurrent: () => seq === openSeq.current,
      onDenied: (message) => {
        setIsPlaying(false);
        setPlaybackError(message);
      },
    });
    secureRef.current = refresher;
    refresher.start(afterSeconds);
  }, []);

  const openLesson = useCallback(
    (lesson: ActiveLessonInfo, startAt?: number) => {
      setActiveLesson(lesson);
      setIsMinimizedState(false);
      setIsPlaying(true);
      setCurrentTime(typeof startAt === "number" && startAt > 0 ? startAt : 0);
      setDuration(0);
      const seq = ++openSeq.current;
      stopSecureTimer();
      setPlaybackError(null);
      modeRef.current = lesson.mode === "embed" ? "embed" : "native";

      /*
       * An embed (YouTube/Vimeo) plays in its own WebView. The native decoder
       * from the previous lesson must stop, or its audio keeps running under
       * the new lesson — and the mini player's controls would drive it.
       */
      if (lesson.mode === "embed") {
        try {
          playerRef.current?.pause();
        } catch {}
        return;
      }

      // Initialize persistent native player for direct video streams
      const startNative = (uri: string) => {
        const mediaSource = {
          uri,
          metadata: {
            title: lesson.lessonTitle || "Uniklife Learning",
            artist: lesson.courseTitle || lesson.mentorName || "Uniklife",
            // Resolved by lessonArtwork() at the call site (poster → cover →
            // the video's own thumbnail), so the lock screen and notification
            // show the lesson, not a generic music note.
            artwork: /^https:\/\//i.test(lesson.posterUrl || "") ? (lesson.posterUrl as string) : undefined,
          },
        };
        sourceMetaRef.current = mediaSource.metadata;

        if (playerRef.current) {
          const p = playerRef.current;
          try {
            /*
             * WHY TAPPING A LESSON SOMETIMES DID NOT PLAY
             *
             * The sync `replace()` returns before the new source is loaded;
             * setting currentTime and calling play() straight after raced the
             * load, and on Android the play request was dropped with the old
             * item — the lesson opened paused on its poster. replaceAsync
             * resolves once the item is in, so resume + play land on it.
             */
            p.pause();
            void p
              .replaceAsync(mediaSource)
              .then(() => {
                if (seq !== openSeq.current) return;
                if (typeof startAt === "number" && startAt > 0) p.currentTime = startAt;
                p.play();
              })
              .catch((err: unknown) => {
                if (__DEV__) console.warn("[PlayerProvider] replaceAsync failed:", err);
                try {
                  p.replace(mediaSource);
                  p.play();
                } catch {}
              });
            return;
          } catch (err) {
            if (__DEV__) console.warn("[PlayerProvider] replace error, recreating player:", err);
          }
        }

        try {
          cleanPlayerSubs();
          const p = createVideoPlayer(mediaSource);
          p.loop = false;
          p.timeUpdateEventInterval = 0.25;
          p.preservesPitch = true;
          p.staysActiveInBackground = true;
          p.showNowPlayingNotification = true;
          p.audioMixingMode = "doNotMix";

          const s1 = p.addListener("playingChange", ({ isPlaying: pl }) => {
            setIsPlaying(pl);
          });
          const s2 = p.addListener("timeUpdate", ({ currentTime: t }) => {
            setCurrentTime(t);
            if (p.duration > 0) {
              setDuration(p.duration);
            }
          });
          const s3 = p.addListener("statusChange", ({ status }) => {
            if (status === "readyToPlay" && p.duration > 0) {
              setDuration(p.duration);
            }
            if (status === "error") secureRef.current?.retryNow();
          });

          playerSubsRef.current = [s1, s2, s3];
          playerRef.current = p;
          setPlayer(p);

          /* Seek once the source is ready — a seek before load is ignored. */
          if (typeof startAt === "number" && startAt > 0) {
            const ready = p.addListener("statusChange", ({ status }) => {
              if (status !== "readyToPlay") return;
              ready.remove();
              if (seq === openSeq.current) p.currentTime = startAt;
            });
          }
          p.play();
        } catch (err) {
          if (__DEV__) console.warn("[PlayerProvider] createVideoPlayer error:", err);
        }
      };

      if (lesson.secure || lesson.driveStream) {
        // Stop whatever was playing, then ask the server for this lesson's stream.
        try {
          playerRef.current?.pause();
        } catch {}
        void (async () => {
          const r = await fetchSecureStream(lesson.lessonId);
          if (seq !== openSeq.current) return;
          if (!r.ok) {
            setIsPlaying(false);
            setPlaybackError(r.message);
            return;
          }
          startNative(r.stream.url);
          beginSecureRefresh(lesson.lessonId, r.stream.refreshInSeconds, seq);
        })();
        return;
      }

      if (lesson.videoUrl) startNative(lesson.videoUrl);
    },
    [cleanPlayerSubs, stopSecureTimer, beginSecureRefresh],
  );

  const minimize = useCallback(() => {
    setIsMinimizedState(true);
  }, []);

  const expand = useCallback(() => {
    if (!activeLesson) return;
    setIsMinimizedState(false);
    router.navigate(`/course/${activeLesson.courseSlug || activeLesson.courseId}?watch=1` as never);
  }, [activeLesson]);

  const close = useCallback(() => {
    try {
      controllerRef.current?.pause();
    } catch {}
    if (playerRef.current) {
      try {
        playerRef.current.pause();
      } catch {}
    }
    setIsPlaying(false);
    setActiveLesson(null);
    setIsMinimizedState(false);
    setCurrentTime(0);
    setDuration(0);
    stopSecureTimer();
    setPlaybackError(null);
  }, [stopSecureTimer]);

  const togglePlay = useCallback(() => {
    if (modeRef.current === "embed" && controllerRef.current) {
      controllerRef.current.togglePlay();
    } else if (playerRef.current) {
      if (playerRef.current.playing) {
        playerRef.current.pause();
      } else {
        playerRef.current.play();
      }
    } else if (controllerRef.current) {
      controllerRef.current.togglePlay();
    } else {
      setIsPlaying((p) => !p);
    }
  }, []);

  const seekTo = useCallback((seconds: number) => {
    if (modeRef.current === "embed" && controllerRef.current) {
      controllerRef.current.seekTo(seconds);
    } else if (playerRef.current) {
      playerRef.current.currentTime = seconds;
      setCurrentTime(seconds);
    } else if (controllerRef.current) {
      controllerRef.current.seekTo(seconds);
    }
  }, []);

  const updatePlayback = useCallback((time: number, dur: number, playing?: boolean) => {
    setCurrentTime(time);
    if (dur > 0) setDuration(dur);
    if (typeof playing === "boolean") setIsPlaying(playing);
  }, []);

  const registerController = useCallback((ctrl: PlayerController) => {
    controllerRef.current = ctrl;
  }, []);

  const unregisterController = useCallback(() => {
    controllerRef.current = null;
  }, []);

  // Clean up listeners on provider unmount
  useEffect(() => {
    return () => {
      cleanPlayerSubs();
      stopSecureTimer();
      try {
        playerRef.current?.pause();
      } catch {}
    };
  }, [cleanPlayerSubs, stopSecureTimer]);

  /*
   * STREAM LIMIT
   *
   * The provider owns the lease because it owns playback: the full player and
   * the mini player are two views of the same stream. Signed-out previews
   * never ask (no auth). While blocked or ended, anything that starts playback
   * is paused straight back; the overlay on the player (and the note in the
   * mini player) is the way forward.
   */
  const { session } = useSession();
  const leaseLessonId = session && activeLesson ? activeLesson.lessonId : null;
  const lease = useStreamLease(leaseLessonId, isPlaying);
  const { takeOver, retry } = lease;

  const pauseAll = useCallback(() => {
    try {
      controllerRef.current?.pause();
    } catch {}
    try {
      playerRef.current?.pause();
    } catch {}
    setIsPlaying(false);
  }, []);

  const playActive = useCallback(() => {
    try {
      if (modeRef.current === "embed" && controllerRef.current) controllerRef.current.play();
      else if (playerRef.current) playerRef.current.play();
      else controllerRef.current?.play();
    } catch {}
    setIsPlaying(true);
  }, []);

  const gated = lease.state === "blocked" || lease.state === "ended";
  useEffect(() => {
    if (gated && isPlaying) pauseAll();
  }, [gated, isPlaying, pauseAll]);

  const takeOverAndPlay = useCallback(
    async (leaseId: string) => {
      await takeOver(leaseId);
      playActive();
    },
    [takeOver, playActive],
  );
  const watchHere = useCallback(() => {
    retry();
    playActive();
  }, [retry, playActive]);

  const stream = useMemo<StreamGate>(
    () => ({ state: lease.state, active: lease.active, takeOverAndPlay, watchHere }),
    [lease.state, lease.active, takeOverAndPlay, watchHere],
  );

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const progress = useMemo(
    () => ({ currentTime, duration, progressPct }),
    [currentTime, duration, progressPct],
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
        activeLesson,
        player,
        isPlaying,
        isMinimized,
        openLesson,
        setMinimized: setIsMinimizedState,
        minimize,
        expand,
        close,
        setIsPlaying,
        togglePlay,
        seekTo,
        updatePlayback,
        registerController,
        unregisterController,
        stream,
        playbackError,
    }),
    [
      activeLesson, player, isPlaying, isMinimized, openLesson, minimize, expand,
      close, togglePlay, seekTo, updatePlayback, registerController, unregisterController,
      stream, playbackError,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>
      <PlayerProgressContext.Provider value={progress}>{children}</PlayerProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

/** Playback position — subscribe only where a bar or clock is drawn. */
export function usePlayerProgress() {
  return useContext(PlayerProgressContext);
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return ctx;
}
