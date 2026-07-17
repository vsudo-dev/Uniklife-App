"use client";

import type { VideoProvider } from "@/lib/lms";
import { NativeMediaPlayer } from "./native-media-player";

/** Always uses Unikbiz native player (never stock YouTube/Vimeo chrome). */
export function LessonPlayer(props: {
  url: string;
  provider: VideoProvider | null;
  title?: string;
  posterUrl?: string;
  className?: string;
  onEnded?: () => void;
}) {
  return <NativeMediaPlayer {...props} />;
}
