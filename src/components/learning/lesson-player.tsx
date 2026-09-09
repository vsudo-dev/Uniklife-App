"use client";

import type { VideoProvider } from "@/lib/lms";
import { NativeMediaPlayer } from "./native-media-player";

/** Always uses Uniklife native player (never stock YouTube/Vimeo chrome). */
export function LessonPlayer(props: {
  url: string;
  provider: VideoProvider | null;
  title?: string;
  posterUrl?: string;
  className?: string;
  onEnded?: () => void;
  onProgress?: (payload: {
    currentTime: number;
    duration: number;
    ratio: number;
    playing: boolean;
  }) => void;
  startAt?: number;
  autoplay?: boolean;
  compact?: boolean;
  progressIntervalMs?: number;
  onPopOut?: () => void;
  onClose?: () => void;
  onExpand?: () => void;
}) {
  return <NativeMediaPlayer {...props} />;
}
