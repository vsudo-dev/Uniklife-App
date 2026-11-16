"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLearningPlayer } from "@/components/learning/learning-player-context";
import { LessonPlayer } from "@/components/learning/lesson-player";
import { StreamLimitPanel, useStreamGate } from "@/components/learning/stream-gate";
import { saveWatchProgress } from "@/lib/lms-watch-progress";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Floating mini player — true minimal chrome:
 * play / pause · mute · expand · close
 * (not a shrunk full player)
 */
export function LearningMiniPlayer() {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const { session, poppedOut, dock, close, updateSessionTime } = useLearningPlayer();
  /* While popped out the mini player owns playback, so it owns the stream lease. */
  const streamGate = useStreamGate(authUser?.id && poppedOut && session ? session.lessonId : null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragState = useRef<{
    ox: number;
    oy: number;
    sx: number;
    sy: number;
    dragging: boolean;
  } | null>(null);
  const playheadRef = useRef(0);

  // Anchor bottom-right when opened
  useEffect(() => {
    if (!poppedOut || !session) {
      setPos(null);
      return;
    }
    const place = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cardW = Math.min(300, w - 24);
      const cardH = Math.round(cardW * (9 / 16)) + 36;
      setPos({
        x: Math.max(12, w - cardW - 16),
        y: Math.max(12, h - cardH - 20),
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [poppedOut, session?.lessonId]);

  useEffect(() => {
    if (session) playheadRef.current = session.startAt;
  }, [session?.lessonId, session?.startAt]);

  const onDragStart = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("[data-mini-no-drag]")) return;
      if (!pos || !shellRef.current) return;
      shellRef.current.setPointerCapture(e.pointerId);
      dragState.current = {
        ox: e.clientX,
        oy: e.clientY,
        sx: pos.x,
        sy: pos.y,
        dragging: true,
      };
    },
    [pos],
  );

  const onDragMove = useCallback((e: React.PointerEvent) => {
    const d = dragState.current;
    if (!d?.dragging) return;
    const cardW = shellRef.current?.offsetWidth ?? 300;
    const cardH = shellRef.current?.offsetHeight ?? 180;
    const nx = d.sx + (e.clientX - d.ox);
    const ny = d.sy + (e.clientY - d.oy);
    setPos({
      x: Math.min(window.innerWidth - cardW - 8, Math.max(8, nx)),
      y: Math.min(window.innerHeight - cardH - 8, Math.max(8, ny)),
    });
  }, []);

  const onDragEnd = useCallback((e: React.PointerEvent) => {
    dragState.current = null;
    try {
      shellRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  }, []);

  const persistAndClose = useCallback(() => {
    if (!session) return;
    saveWatchProgress(
      authUser?.id,
      session.lessonId,
      playheadRef.current,
      0,
      session.courseId,
      { force: true },
    );
    close();
  }, [authUser?.id, session, close]);

  const expandToCourse = useCallback(() => {
    if (!session) return;
    saveWatchProgress(
      authUser?.id,
      session.lessonId,
      playheadRef.current,
      0,
      session.courseId,
      { force: true },
    );
    dock();
    router.push(`/course/${session.courseSlug}`);
  }, [authUser?.id, session, dock, router]);

  if (!poppedOut || !session || !pos) return null;

  return (
    <div
      ref={shellRef}
      className={cn(
        "ub-lms-mini fixed z-[92] w-[min(18.75rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl",
        "border border-white/12 bg-[#0a0a0c]",
        "shadow-[0_20px_50px_-12px_rgb(0_0_0/0.7)]",
        "ring-1 ring-[var(--color-learn)]/35",
        "animate-[ub-mini-in_0.28s_var(--ease-emphasized,ease)_both]",
      )}
      style={{ left: pos.x, top: pos.y }}
      onPointerDown={onDragStart}
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
      onPointerCancel={onDragEnd}
      role="dialog"
      aria-label="Course mini player"
    >
      {/* Slim drag handle + title */}
      <div className="flex cursor-grab items-center gap-2 border-b border-white/10 bg-black/70 px-2.5 py-1.5 active:cursor-grabbing">
        <span
          className="size-1.5 shrink-0 rounded-full bg-learn shadow-[0_0_8px_var(--color-learn)]"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold leading-tight text-white/95">
            {session.lessonTitle}
          </p>
          <p className="truncate text-[9.5px] font-medium text-white/45">
            {session.courseTitle}
          </p>
        </div>
      </div>

      {/* Minimal player surface */}
      <div data-mini-no-drag className="relative w-full bg-black">
        {streamGate.gated ? (
          <StreamLimitPanel gate={streamGate} compact />
        ) : (
        <LessonPlayer
          key={`mini-${session.lessonId}:${streamGate.playerKey}`}
          url={session.url}
          provider={session.provider}
          lessonId={session.lessonId}
          watermark={authUser?.email || undefined}
          title={session.lessonTitle}
          posterUrl={session.posterUrl}
          startAt={session.startAt}
          autoplay
          compact
          className="!rounded-none !shadow-none !ring-0"
          onClose={persistAndClose}
          onExpand={expandToCourse}
          onProgress={({ currentTime, duration, playing }) => {
            streamGate.report(playing);
            playheadRef.current = currentTime;
            updateSessionTime(currentTime);
            saveWatchProgress(
              authUser?.id,
              session.lessonId,
              currentTime,
              duration,
              session.courseId,
            );
          }}
        />
        )}
      </div>
    </div>
  );
}
