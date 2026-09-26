"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { VideoProvider } from "@/lib/lms";

export type MiniPlayerSession = {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  url: string;
  provider: VideoProvider | null;
  posterUrl?: string;
  /** Resume position when mini mounts */
  startAt: number;
  autoplay?: boolean;
};

type LearningPlayerContextValue = {
  session: MiniPlayerSession | null;
  /** True when mini player is visible and owning playback */
  poppedOut: boolean;
  popOut: (session: MiniPlayerSession) => void;
  updateSessionTime: (t: number) => void;
  dock: () => void;
  close: () => void;
};

const LearningPlayerContext = createContext<LearningPlayerContextValue | null>(null);

export function LearningPlayerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<MiniPlayerSession | null>(null);
  const [poppedOut, setPoppedOut] = useState(false);

  const popOut = useCallback((s: MiniPlayerSession) => {
    setSession({ ...s, autoplay: s.autoplay !== false });
    setPoppedOut(true);
  }, []);

  const updateSessionTime = useCallback((t: number) => {
    setSession((prev) => (prev ? { ...prev, startAt: t } : prev));
  }, []);

  const dock = useCallback(() => {
    // Keep session so course page can resume; hide mini chrome
    setPoppedOut(false);
  }, []);

  const close = useCallback(() => {
    setPoppedOut(false);
    setSession(null);
  }, []);

  const value = useMemo(
    () => ({ session, poppedOut, popOut, updateSessionTime, dock, close }),
    [session, poppedOut, popOut, updateSessionTime, dock, close],
  );

  return (
    <LearningPlayerContext.Provider value={value}>{children}</LearningPlayerContext.Provider>
  );
}

export function useLearningPlayer() {
  const ctx = useContext(LearningPlayerContext);
  if (!ctx) {
    // Safe no-op outside provider (SSR / edge)
    return {
      session: null,
      poppedOut: false,
      popOut: () => {},
      updateSessionTime: () => {},
      dock: () => {},
      close: () => {},
    } satisfies LearningPlayerContextValue;
  }
  return ctx;
}
