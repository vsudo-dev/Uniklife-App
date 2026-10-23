"use client";

import type { VideoProvider } from "@/lib/lms";
import { isEmbedOnly, resolveDirect, resolveEmbed } from "@/lib/video-embed";
import { EmbedFrame } from "./embed-frame";
import { NativeMediaPlayer } from "./native-media-player";

/** Always uses Uniklife native player (never stock YouTube/Vimeo chrome). */
export function LessonPlayer(props: {
  url: string;
  provider: VideoProvider | null;
  /** Needed for providers "secure" and "drive_stream": the lesson whose stream to request. */
  lessonId?: string;
  /** Faint on-video text for secure lessons (the viewer's email). */
  watermark?: string;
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
  if (props.provider !== "secure" && props.provider !== "drive_stream") {
    // Services that only offer a player page (Google Drive, Loom, Wistia, …) play in
    // their own frame; YouTube and Vimeo keep the Uniklife chrome via the native player.
    const embed = resolveEmbed(props.url);
    if (embed && isEmbedOnly(embed)) {
      return (
        <EmbedFrame embed={embed} originalUrl={props.url} title={props.title} className={props.className} compact={props.compact} />
      );
    }
    // Dropbox share links are a page, not a file — rewrite to the file itself.
    const direct = resolveDirect(props.url);
    if (direct) return <NativeMediaPlayer {...props} url={direct} provider="mp4" />;
  }
  return <NativeMediaPlayer {...props} />;
}
