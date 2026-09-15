import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { setAudioModeAsync } from "expo-audio";
import { createVideoPlayer, type VideoPlayer } from "expo-video";
import { router } from "expo-router";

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
  currentTime: number;
  duration: number;
  progressPct: number;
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
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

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

  const openLesson = useCallback(
    (lesson: ActiveLessonInfo, startAt?: number) => {
      setActiveLesson(lesson);
      setIsMinimizedState(false);
      setIsPlaying(true);
      if (typeof startAt === "number" && startAt > 0) {
        setCurrentTime(startAt);
      }

      // Initialize persistent native player for direct video streams
      if (lesson.mode !== "embed" && lesson.videoUrl) {
        const mediaSource = {
          uri: lesson.videoUrl,
          metadata: {
            title: lesson.lessonTitle || "Uniklife Learning",
            artist: lesson.courseTitle || lesson.mentorName || "Uniklife",
            artwork: lesson.posterUrl || undefined,
          },
        };

        if (playerRef.current) {
          try {
            playerRef.current.replace(mediaSource);
            if (typeof startAt === "number" && startAt > 0) {
              playerRef.current.currentTime = startAt;
            }
            playerRef.current.play();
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
          });

          playerSubsRef.current = [s1, s2, s3];
          playerRef.current = p;
          setPlayer(p);

          if (typeof startAt === "number" && startAt > 0) {
            p.currentTime = startAt;
          }
          p.play();
        } catch (err) {
          if (__DEV__) console.warn("[PlayerProvider] createVideoPlayer error:", err);
        }
      }
    },
    [cleanPlayerSubs],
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
  }, []);

  const togglePlay = useCallback(() => {
    if (playerRef.current) {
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
    if (playerRef.current) {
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
      try {
        playerRef.current?.pause();
      } catch {}
    };
  }, [cleanPlayerSubs]);

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <PlayerContext.Provider
      value={{
        activeLesson,
        player,
        isPlaying,
        isMinimized,
        currentTime,
        duration,
        progressPct,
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
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error("usePlayer must be used within a PlayerProvider");
  }
  return ctx;
}
