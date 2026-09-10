"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Heart,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  Volume2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import {
  enrollInCourse,
  ensureCertificate,
  fetchCourseBySlug,
  isCourseWishlisted,
  markLessonComplete,
  recordLessonView,
  toggleCourseWishlist,
  planMeetsCourse,
  type LmsCourse,
  type LmsLesson,
  type LmsModule,
} from "@/lib/lms";
import { useEntitlements } from "@/lib/entitlements";
import {
  clearWatchProgress,
  loadWatchProgress,
  markLessonDoneLocal,
  registerCourseCurriculum,
  resumeTimeFromProgress,
  saveWatchProgress,
} from "@/lib/lms-watch-progress";
import {
  awardCourseComplete,
  awardLessonComplete,
} from "@/lib/learning-gamification";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useLearningPlayer } from "./learning-player-context";
import { LessonPlayer } from "./lesson-player";
import { supabase } from "@/lib/supabase/client";

type StageMode = "video" | "listen" | "reader";
/* "curriculum" is deliberately absent: the chapter list is the rail beside the
   stage (and inline under the player on phones), not a tab competing with it. */
type DetailTab = "overview" | "resources" | "notes";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const SLEEP_TIMER_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "15 min", minutes: 15 },
  { label: "30 min", minutes: 30 },
  { label: "45 min", minutes: 45 },
  { label: "End of Lesson", minutes: -1 },
] as const;

export function CourseDetail({
  course: initialShell,
}: {
  course: {
    id: string;
    title: string;
    mentor: string;
    duration: string;
    level: string;
    price: string;
    learners: string;
    grad?: string;
  };
}) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const enrolledMap = useStore((s) => s.enrolled);
  const { session: miniSession, poppedOut, popOut, dock, close: closeMini } =
    useLearningPlayer();

  const [tree, setTree] = useState<LmsCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [enrolled, setEnrolled] = useState(false);
  const [openMods, setOpenMods] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<DetailTab>("overview");
  const [stageMode, setStageMode] = useState<StageMode>("video");
  const [theaterMode, setTheaterMode] = useState(false);

  // Audio / Listen Mode State
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioRate, setAudioRate] = useState<number>(1);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [sleepTimer, setSleepTimer] = useState<number>(0);

  // Notes state
  const [notesText, setNotesText] = useState("");

  // Playhead for local progress
  const [playhead, setPlayhead] = useState(0);
  const [resumeHint, setResumeHint] = useState(0);
  const [wishlisted, setWishlisted] = useState(false);
  const [, setHasCertificate] = useState(false);
  const lastCloudFlush = useRef(0);
  const autoCompleteGuard = useRef<Set<string>>(new Set());
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  const slugOrId = initialShell.id;

  const load = useCallback(async () => {
    setLoading(true);
    let c = await fetchCourseBySlug(slugOrId);
    if (!c && /^[0-9a-f-]{36}$/i.test(slugOrId)) {
      const { fetchCourseById } = await import("@/lib/lms");
      c = await fetchCourseById(slugOrId);
    }
    if (!c && initialShell.title) {
      const { fetchPublishedCourses, fetchCourseById } = await import("@/lib/lms");
      const all = await fetchPublishedCourses();
      const hit = all.find(
        (x) => x.slug === slugOrId || x.id === slugOrId || x.title === initialShell.title,
      );
      if (hit) c = await fetchCourseById(hit.id);
    }
    setTree(c);
    if (c) {
      const flat = c.modules.flatMap((m) => m.lessons);
      const first = flat[0];
      setActiveLessonId(first?.id ?? null);
      setOpenMods(new Set(c.modules.map((m) => m.id)));
      setEnrolled(!!enrolledMap[c.id]);
      let completedIds: string[] = [];
      if (authUser?.id && supabase) {
        const { data } = await supabase
          .from("enrollments")
          .select("course_id")
          .eq("user_id", authUser.id)
          .eq("course_id", c.id)
          .maybeSingle();
        if (data) setEnrolled(true);
        const { data: prog } = await supabase
          .from("lesson_progress")
          .select("lesson_id")
          .eq("user_id", authUser.id);
        if (prog) {
          completedIds = prog.map((p) => String(p.lesson_id));
          setDone(new Set(completedIds));
        }
        const [wl, cert] = await Promise.all([
          isCourseWishlisted(authUser.id, c.id),
          supabase
            .from("certificates")
            .select("id")
            .eq("user_id", authUser.id)
            .eq("course_id", c.id)
            .maybeSingle(),
        ]);
        setWishlisted(wl);
        setHasCertificate(!!cert.data);
      }
      registerCourseCurriculum(
        authUser?.id,
        c.id,
        flat.map((l) => l.id),
        completedIds,
      );
    }
    setLoading(false);
  }, [slugOrId, initialShell.title, authUser?.id, enrolledMap]);

  useEffect(() => {
    void load();
  }, [load]);

  const lessonsFlat = useMemo(
    () => tree?.modules.flatMap((m) => m.lessons) ?? [],
    [tree],
  );
  const active: LmsLesson | null =
    lessonsFlat.find((l) => l.id === activeLessonId) ?? lessonsFlat[0] ?? null;

  // Load saved notes for active lesson
  useEffect(() => {
    if (!active?.id) return;
    try {
      const saved = localStorage.getItem(`ub_lms_notes_${active.id}`);
      setNotesText(saved || "");
    } catch {
      setNotesText("");
    }
  }, [active?.id]);

  const handleSaveNotes = (val: string) => {
    setNotesText(val);
    if (!active?.id) return;
    try {
      localStorage.setItem(`ub_lms_notes_${active.id}`, val);
    } catch {
      /* ignore storage fail */
    }
  };

  // Sync mode to lesson type if changed
  useEffect(() => {
    if (!active) return;
    if (active.type === "article" || !active.contentUrl?.trim()) {
      setStageMode("reader");
    } else if (stageMode === "reader") {
      setStageMode("video");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  // Load resume point
  useEffect(() => {
    if (!active?.id) {
      setResumeHint(0);
      setPlayhead(0);
      setAudioCurrentTime(0);
      return;
    }
    if (poppedOut && miniSession?.lessonId === active.id) {
      setResumeHint(miniSession.startAt);
      setPlayhead(miniSession.startAt);
      setAudioCurrentTime(miniSession.startAt);
      return;
    }
    const saved = loadWatchProgress(authUser?.id, active.id);
    const t = resumeTimeFromProgress(saved);
    setResumeHint(t);
    setPlayhead(t);
    setAudioCurrentTime(t);
  }, [active?.id, authUser?.id, poppedOut, miniSession?.lessonId, miniSession?.startAt]);

  const total = lessonsFlat.length;
  const completed = lessonsFlat.filter((l) => done.has(l.id)).length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const activeIndex = active ? lessonsFlat.findIndex((l) => l.id === active.id) : -1;
  const nextLesson = activeIndex >= 0 ? lessonsFlat[activeIndex + 1] : null;
  const prevLesson = activeIndex > 0 ? lessonsFlat[activeIndex - 1] : null;

  const canPlay = (l: LmsLesson) => enrolled || l.isPreview;

  const { plan } = useEntitlements();
  /* Kept, though nothing in production currently trips it: no course is
     plan-gated and the platform is free. The gate still routes to /pricing if
     an admin ever sets `min_plan` on a course again. */
  const locked = !enrolled && !!tree && !planMeetsCourse(plan, tree.minPlan);

  async function onEnroll() {
    if (!authUser?.id || !tree) {
      toast("Sign in to enroll", "danger");
      return;
    }
    if (locked) {
      router.push("/pricing");
      return;
    }
    const ok = await enrollInCourse(authUser.id, tree.id);
    if (ok) {
      setEnrolled(true);
      toast("Enrolled successfully — welcome to the course!", "success");
    } else toast("Enrollment failed", "danger");
  }

  async function onToggleWishlist() {
    if (!authUser?.id || !tree) {
      toast("Sign in to save courses", "danger");
      return;
    }
    const next = await toggleCourseWishlist(authUser.id, tree.id);
    setWishlisted(next);
    toast(next ? "Added to your wishlist" : "Removed from wishlist", next ? "success" : "info");
  }

  async function onComplete() {
    if (!authUser?.id || !active || !tree) return;
    if (!enrolled && !active.isPreview) {
      toast("Enroll to track your progress", "info");
      return;
    }
    clearWatchProgress(authUser.id, active.id);
    markLessonDoneLocal(authUser.id, tree.id, active.id);
    const ok = await markLessonComplete(authUser.id, active.id);
    if (!ok) {
      toast("Could not save progress", "danger");
      return;
    }
    setDone((d) => new Set(d).add(active.id));
    await recordLessonView({
      userId: authUser.id,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: Math.floor(playhead),
      completed: true,
    });
    awardLessonComplete(active.id);
    toast("Lesson completed ✓", "success");

    const nextDone = new Set(done).add(active.id);
    const allDone = lessonsFlat.every((l) => nextDone.has(l.id));
    if (allDone && lessonsFlat.length > 0) {
      awardCourseComplete(tree.id);
      const issued = await ensureCertificate(authUser.id, tree.id);
      if (issued) setHasCertificate(true);
      toast("Congratulations! You completed the course! 🎉", "success");
    }
    registerCourseCurriculum(
      authUser.id,
      tree.id,
      lessonsFlat.map((l) => l.id),
      Array.from(nextDone),
    );

    if (nextLesson && canPlay(nextLesson)) {
      selectLesson(nextLesson.id);
    }
  }

  function toggleMod(id: string) {
    setOpenMods((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function selectLesson(id: string) {
    if (active?.id && playhead > 2) {
      saveWatchProgress(authUser?.id, active.id, playhead, 0, tree?.id, { force: true });
    }
    setActiveLessonId(id);
    setIsPlayingAudio(false);
  }

  function handleLocalProgress(currentTime: number, duration: number) {
    setPlayhead(currentTime);
    setAudioCurrentTime(currentTime);
    if (duration > 0) setAudioDuration(duration);

    if (!active || !tree) return;
    saveWatchProgress(authUser?.id, active.id, currentTime, duration, tree.id);

    const now = Date.now();
    if (now - lastCloudFlush.current > 90_000 && authUser?.id) {
      lastCloudFlush.current = now;
      void recordLessonView({
        userId: authUser.id,
        lessonId: active.id,
        courseId: tree.id,
        watchedSeconds: Math.floor(currentTime),
        completed: done.has(active.id),
      });
    }

    if (
      authUser?.id &&
      enrolled &&
      duration > 15 &&
      currentTime / duration >= 0.95 &&
      !done.has(active.id) &&
      !autoCompleteGuard.current.has(active.id)
    ) {
      autoCompleteGuard.current.add(active.id);
      void onComplete();
    }
  }

  function handlePopOut() {
    if (!active || !tree || !canPlay(active)) return;
    if (!(active.type === "video" || active.contentUrl?.trim())) {
      toast("This lesson has no media to pop out", "info");
      return;
    }
    saveWatchProgress(authUser?.id, active.id, playhead, 0, tree.id, { force: true });
    popOut({
      courseId: tree.id,
      courseSlug: tree.slug,
      courseTitle: tree.title,
      lessonId: active.id,
      lessonTitle: active.title,
      url: active.contentUrl,
      provider: active.videoProvider,
      posterUrl: active.posterUrl || tree.coverUrl,
      startAt: playhead > 3 ? playhead : resumeHint,
      autoplay: true,
    });
    toast("Mini player active — feel free to explore", "success");
  }

  // Audio Mode Controls
  const toggleAudioPlay = () => {
    if (!audioElementRef.current) return;
    if (isPlayingAudio) {
      audioElementRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioElementRef.current.play().catch(() => {});
      setIsPlayingAudio(true);
    }
  };

  const skipAudio = (seconds: number) => {
    if (!audioElementRef.current) return;
    const next = Math.max(0, Math.min(audioElementRef.current.currentTime + seconds, audioDuration || 9999));
    audioElementRef.current.currentTime = next;
    setAudioCurrentTime(next);
    setPlayhead(next);
  };

  const changeAudioSpeed = (rate: number) => {
    setAudioRate(rate);
    if (audioElementRef.current) {
      audioElementRef.current.playbackRate = rate;
    }
  };

  async function shareCourse() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: tree?.title || "Course", url });
      } else {
        await navigator.clipboard.writeText(url);
        toast("Course link copied to clipboard", "success");
      }
    } catch {
      /* cancelled */
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="mt-3 text-sm font-semibold text-ink-3">Loading classroom…</p>
      </div>
    );
  }

  if (!tree) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-24 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-surface-2 text-ink-3">
          <BookOpen className="size-8" />
        </div>
        <h2 className="text-lg font-bold text-ink">Course Not Found</h2>
        <p className="text-xs text-ink-3">This course may be unpublished or the link may have expired.</p>
        <button type="button" className={btn("primary", "md")} onClick={() => router.push("/learning")}>
          Back to Courses Hub
        </button>
      </div>
    );
  }

  const lessonResources = active?.resources ?? [];
  const allResources = [
    ...lessonResources,
    ...tree.resources.map((r) => ({ ...r, _course: true as const })),
  ];

  const miniOwnsActive = poppedOut && miniSession?.lessonId === active?.id && !!active;

  /* Which stages this lesson can actually be shown in. Offering "Listen" for a
     lesson with no media, or "Read" for one with no text, is an empty promise
     the learner has to click to discover. */
  const modes: { id: StageMode; label: string; icon: typeof Play }[] = [];
  if (active?.contentUrl) {
    modes.push({ id: "video", label: "Watch", icon: Play });
    modes.push({ id: "listen", label: "Listen", icon: Volume2 });
  }
  if (active?.bodyMd) modes.push({ id: "reader", label: "Read", icon: FileText });
  const mode: StageMode = modes.some((m) => m.id === stageMode)
    ? stageMode
    : (modes[0]?.id ?? "video");

  const rail = (
    <CurriculumRail
      modules={tree.modules}
      openMods={openMods}
      toggleMod={toggleMod}
      activeId={active?.id}
      done={done}
      canPlay={canPlay}
      onSelect={selectLesson}
      completed={completed}
      total={total}
      pct={pct}
      allOpen={openMods.size === tree.modules.length}
      onToggleAll={() =>
        setOpenMods(
          openMods.size === tree.modules.length
            ? new Set()
            : new Set(tree.modules.map((m) => m.id)),
        )
      }
    />
  );

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4">
      {/* ── Header ──────────────────────────────────────────────────────────
          One row, three jobs: where am I, how far am I, and the single action
          worth taking. Everything else that used to live up here is either in
          the rail now or gone. */}
      <header className="sticky top-[calc(var(--topbar-h,3.5rem)+0.25rem)] z-30 -mx-2 rounded-2xl border border-line bg-card/90 px-3 py-2.5 shadow-sm backdrop-blur-xl sm:px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push("/learning")}
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-card-2 text-ink-2 transition hover:text-ink"
            aria-label="Back to courses"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-3">
              <BookOpen className="size-3 shrink-0 text-learn" />
              <span className="truncate">
                {activeIndex >= 0
                  ? "Lesson " + (activeIndex + 1) + " of " + total
                  : total + " lessons"}
              </span>
            </p>
            <h1 className="truncate text-sm font-extrabold text-ink sm:text-base">
              {tree.title}
            </h1>
          </div>

          {/* Progress reads as one number with a rail under it, rather than a
              meter competing with the buttons beside it. */}
          <div className="hidden shrink-0 sm:block">
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-black tabular-nums text-ink">{pct}%</span>
              <span className="text-[11px] text-ink-3">complete</span>
            </div>
            <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-learn transition-all duration-500"
                style={{ width: pct + "%" }}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onToggleWishlist()}
              className={cn(
                "grid size-9 place-items-center rounded-xl border transition",
                wishlisted
                  ? "border-learn/30 bg-learn/10 text-learn"
                  : "border-line bg-card-2 text-ink-3 hover:text-ink",
              )}
              aria-label={wishlisted ? "Saved" : "Save course"}
              title={wishlisted ? "Saved" : "Save course"}
            >
              <Heart className={cn("size-4", wishlisted && "fill-current")} />
            </button>

            <button
              type="button"
              onClick={() => void shareCourse()}
              className="grid size-9 place-items-center rounded-xl border border-line bg-card-2 text-ink-3 transition hover:text-ink"
              aria-label="Share course"
              title="Share course"
            >
              <Share2 className="size-4" />
            </button>

            {!enrolled ? (
              <button type="button" className={btn("primary", "sm")} onClick={() => void onEnroll()}>
                Enroll
              </button>
            ) : (
              <span
                className="hidden items-center gap-1 rounded-xl border border-success/25 bg-success/10 px-2.5 py-1.5 text-xs font-bold text-success sm:inline-flex"
                title="You are enrolled"
              >
                <CheckCircle2 className="size-3.5" /> Enrolled
              </span>
            )}
          </div>
        </div>

        {/* Phones get the progress rail full width instead of a cramped column. */}
        <div className="mt-2 flex items-center gap-2 sm:hidden">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-learn transition-all duration-500"
              style={{ width: pct + "%" }}
            />
          </div>
          <span className="text-[11px] font-bold tabular-nums text-ink-3">{pct}%</span>
        </div>
      </header>

      <div
        className={cn(
          "grid gap-4",
          theaterMode
            ? "grid-cols-1"
            : "grid-cols-1 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_26rem]",
        )}
      >
        <div className="min-w-0 space-y-4">
          {/* ── Stage ───────────────────────────────────────────────────────
              The stage opens directly onto the lesson. Controls sit underneath,
              where they do not compete with what you came to look at. */}
          <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-sm">
            {active && canPlay(active) ? (
              <>
                {mode === "video" && (
                  <div className="relative aspect-video w-full bg-black">
                    {miniOwnsActive ? (
                      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                        <span className="grid size-12 place-items-center rounded-2xl bg-white/10">
                          <PictureInPicture2 className="size-6" />
                        </span>
                        <p className="text-sm font-bold">Playing in the mini player</p>
                        <div className="flex gap-2">
                          <button type="button" className={btn("primary", "sm")} onClick={() => dock()}>
                            Bring it back
                          </button>
                          <button type="button" className={btn("soft", "sm")} onClick={() => closeMini()}>
                            Close
                          </button>
                        </div>
                      </div>
                    ) : (
                      <LessonPlayer
                        key={active.id}
                        url={active.contentUrl}
                        provider={active.videoProvider}
                        title={active.title}
                        posterUrl={active.posterUrl || tree.coverUrl}
                        startAt={resumeHint}
                        className="!rounded-none !shadow-none"
                        onPopOut={handlePopOut}
                        onEnded={() => {
                          clearWatchProgress(authUser?.id, active.id);
                          if (authUser?.id) {
                            void recordLessonView({
                              userId: authUser.id,
                              lessonId: active.id,
                              courseId: tree.id,
                              watchedSeconds: Math.floor(playhead),
                              completed: true,
                            });
                          }
                          if (!done.has(active.id)) void onComplete();
                        }}
                        onProgress={({ currentTime, duration }) => {
                          handleLocalProgress(currentTime, duration);
                        }}
                      />
                    )}
                  </div>
                )}

                {/* Listen — a calm surface. Cover, scrubber, three transport
                    controls, speed, sleep timer. The pulse halo and the twelve
                    animated bars are gone: they moved whether or not the audio
                    had any amplitude, so they encoded nothing while being the
                    loudest thing on a screen meant for listening. */}
                {mode === "listen" && (
                  <div className="bg-ink px-5 py-8 text-white sm:px-8 sm:py-10">
                    {active.contentUrl && (
                      <audio
                        ref={audioElementRef}
                        src={active.contentUrl}
                        onTimeUpdate={(e) => {
                          const el = e.currentTarget;
                          handleLocalProgress(el.currentTime, el.duration || audioDuration);
                        }}
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (dur) setAudioDuration(dur);
                        }}
                        onEnded={() => {
                          setIsPlayingAudio(false);
                          if (!done.has(active.id)) void onComplete();
                        }}
                      />
                    )}

                    <div className="mx-auto flex max-w-md flex-col items-center gap-6 text-center">
                      <div className="size-28 overflow-hidden rounded-2xl bg-white/10 shadow-lg">
                        {(active.posterUrl || tree.coverUrl || tree.instructorAvatarUrl) && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={active.posterUrl || tree.coverUrl || tree.instructorAvatarUrl || ""}
                            alt=""
                            className="size-full object-cover"
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <h2 className="text-balance text-base font-bold leading-snug">{active.title}</h2>
                        <p className="mt-1 text-xs text-white/60">{tree.mentorName}</p>
                      </div>

                      <div className="w-full">
                        <input
                          type="range"
                          min={0}
                          max={audioDuration || 100}
                          value={audioCurrentTime}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setAudioCurrentTime(val);
                            if (audioElementRef.current) audioElementRef.current.currentTime = val;
                          }}
                          className="h-1.5 w-full cursor-pointer rounded-lg bg-white/20 accent-[var(--color-learn)]"
                          aria-label="Seek"
                        />
                        <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/60">
                          <span>{fmtClock(audioCurrentTime)}</span>
                          <span>{fmtClock(audioDuration)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-7">
                        <button
                          type="button"
                          onClick={() => skipAudio(-15)}
                          className="grid size-11 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
                          aria-label="Back 15 seconds"
                        >
                          <RotateCcw className="size-5" />
                        </button>
                        <button
                          type="button"
                          onClick={toggleAudioPlay}
                          className="grid size-16 place-items-center rounded-full bg-white text-ink shadow-xl transition active:scale-95"
                          aria-label={isPlayingAudio ? "Pause" : "Play"}
                        >
                          {isPlayingAudio ? (
                            <Pause className="size-6 fill-current" />
                          ) : (
                            <Play className="ml-0.5 size-6 fill-current" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => skipAudio(15)}
                          className="grid size-11 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
                          aria-label="Forward 15 seconds"
                        >
                          <RotateCw className="size-5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                        <div className="flex items-center gap-0.5 rounded-xl bg-white/10 p-0.5">
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => changeAudioSpeed(rate)}
                              className={cn(
                                "rounded-lg px-2 py-1 font-bold tabular-nums transition",
                                audioRate === rate ? "bg-white text-ink" : "text-white/70 hover:text-white",
                              )}
                            >
                              {rate}&times;
                            </button>
                          ))}
                        </div>

                        <select
                          value={sleepTimer}
                          onChange={(e) => setSleepTimer(Number(e.target.value))}
                          className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                          aria-label="Sleep timer"
                        >
                          {SLEEP_TIMER_OPTIONS.map((opt) => (
                            <option key={opt.minutes} value={opt.minutes} className="bg-ink text-white">
                              {opt.minutes === 0 ? "No timer" : "Sleep: " + opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {mode === "reader" && (
                  <article className="mx-auto max-w-2xl space-y-4 p-6 sm:p-10">
                    <div className="border-b border-line pb-4">
                      <h2 className="text-xl font-black text-ink">{active.title}</h2>
                      {active.durationLabel && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-ink-3">
                          <Clock className="size-3" /> {active.durationLabel}
                        </p>
                      )}
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">
                      {active.bodyMd || active.description}
                    </div>
                  </article>
                )}
              </>
            ) : active ? (
              <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
                <div className="grid size-14 place-items-center rounded-2xl bg-card-2 text-ink-3">
                  <Lock className="size-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">Enroll to open this lesson</h3>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-ink-3">
                    Enrolling is free and keeps your progress across every chapter.
                  </p>
                </div>
                <button type="button" className={btn("primary", "md")} onClick={() => void onEnroll()}>
                  Enroll free
                </button>
              </div>
            ) : null}

            {/* ── One control bar, under the stage ─────────────────────────
                This used to be two stacked bars: modes and theater above the
                video, prev/next and complete below it. They are one row of
                decisions, so they are one row. */}
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-card-2 px-3 py-2.5">
              {modes.length > 1 && (
                <div className="flex items-center rounded-xl border border-line bg-card p-0.5">
                  {modes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (m.id === "listen" && playhead > 0 && audioElementRef.current) {
                          audioElementRef.current.currentTime = playhead;
                        }
                        setStageMode(m.id);
                      }}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                        mode === m.id ? "bg-learn/10 text-learn" : "text-ink-3 hover:text-ink",
                      )}
                    >
                      <m.icon className="size-3.5" />
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && selectLesson(prevLesson.id)}
                  className="grid size-9 place-items-center rounded-xl border border-line bg-card text-ink-3 transition hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                  aria-label="Previous lesson"
                  title={prevLesson ? prevLesson.title : "This is the first lesson"}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && selectLesson(nextLesson.id)}
                  className="grid size-9 place-items-center rounded-xl border border-line bg-card text-ink-3 transition hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                  aria-label="Next lesson"
                  title={nextLesson ? nextLesson.title : "This is the last lesson"}
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>

              {mode === "video" && (
                <button
                  type="button"
                  onClick={() => setTheaterMode(!theaterMode)}
                  className={cn(
                    "hidden size-9 place-items-center rounded-xl border border-line transition lg:grid",
                    theaterMode ? "bg-learn/10 text-learn" : "bg-card text-ink-3 hover:text-ink",
                  )}
                  aria-label={theaterMode ? "Exit wide mode" : "Wide mode"}
                  title={theaterMode ? "Exit wide mode" : "Wide mode"}
                >
                  {theaterMode ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </button>
              )}

              <div className="ml-auto">
                {active &&
                  (done.has(active.id) ? (
                    <button
                      type="button"
                      onClick={() => void onComplete()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-success/25 bg-success/10 px-3 py-2 text-xs font-bold text-success transition"
                    >
                      <Check className="size-3.5" /> Completed
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onComplete()}
                      className={btn("primary", "sm")}
                    >
                      <CheckCircle2 className="size-3.5" /> Mark complete
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* On phones the curriculum belongs directly under the player, not
              below three tabs of supporting material. */}
          {!theaterMode && <div className="lg:hidden">{rail}</div>}

          {/* ── Supporting material ─────────────────────────────────────────
              Three tabs, not four. Curriculum is not a tab, because it is the
              rail — printing it in both places meant two things to keep in
              step and two places to look. */}
          <div className="rounded-3xl border border-line bg-card shadow-sm">
            <div className="scrollbar-none flex items-center gap-1 overflow-x-auto border-b border-line px-3">
              {(
                [
                  { id: "overview" as const, label: "About", count: 0 },
                  { id: "resources" as const, label: "Resources", count: allResources.length },
                  { id: "notes" as const, label: "Notes", count: 0 },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-bold transition",
                    tab === t.id
                      ? "border-learn text-learn"
                      : "border-transparent text-ink-3 hover:text-ink",
                  )}
                >
                  {t.label}
                  {t.count > 0 && (
                    <span className="rounded-full bg-card-2 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-ink-3">
                      {t.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-6">
              {tab === "overview" && (
                <div className="space-y-6">
                  <p className="text-sm leading-relaxed text-ink-2">
                    {active?.description || tree.description || "No description for this lesson yet."}
                  </p>

                  {tree.learnPoints?.length > 0 && (
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-ink-3">
                        What you will learn
                      </h3>
                      <ul className="mt-3 grid gap-2.5 text-sm text-ink-2 sm:grid-cols-2">
                        {tree.learnPoints.map((pt, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <Check className="mt-0.5 size-4 shrink-0 text-learn" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-start gap-3 rounded-2xl border border-line bg-card-2 p-4">
                    <Avatar name={tree.mentorName} src={tree.instructorAvatarUrl} size={44} />
                    <div className="min-w-0">
                      <h4 className="text-sm font-black text-ink">{tree.mentorName}</h4>
                      {tree.instructorTitle && (
                        <p className="text-xs text-ink-3">{tree.instructorTitle}</p>
                      )}
                      {tree.instructorBio && (
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{tree.instructorBio}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "resources" &&
                (allResources.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-10 text-center">
                    <Download className="size-6 text-ink-3" />
                    <p className="text-xs text-ink-3">No downloads attached to this course.</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {allResources.map((r, i) => (
                      <li key={i}>
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-3 rounded-2xl border border-line bg-card-2 p-3 transition hover:border-learn/40"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-learn/10 text-learn">
                            <FileText className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-ink">{r.title}</span>
                            {"_course" in r && (
                              <span className="text-[11px] text-ink-3">Course resource</span>
                            )}
                          </span>
                          <ExternalLink className="size-4 shrink-0 text-ink-3" />
                        </a>
                      </li>
                    ))}
                  </ul>
                ))}

              {tab === "notes" && (
                <div className="space-y-3">
                  <textarea
                    value={notesText}
                    onChange={(e) => handleSaveNotes(e.target.value)}
                    placeholder="Write a note for this lesson…"
                    rows={7}
                    className="w-full resize-y rounded-2xl border border-line bg-card-2 p-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-learn focus:outline-none"
                  />
                  <p className="text-[11px] text-ink-3">Notes are kept on this device.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {!theaterMode && <aside className="hidden lg:block">{rail}</aside>}
      </div>
    </div>
  );
}

function fmtClock(secs: number) {
  const v = Number.isFinite(secs) && secs > 0 ? secs : 0;
  const m = Math.floor(v / 60);
  const s = Math.floor(v % 60);
  return m + ":" + String(s).padStart(2, "0");
}

/* ── The curriculum, defined once ─────────────────────────────────────────
   Rendered in two places — inline under the player on phones, in the sticky
   rail on desktop — but from one component, so the two cannot drift apart the
   way the old tab and sidebar pair could. */
function CurriculumRail({
  modules,
  openMods,
  toggleMod,
  activeId,
  done,
  canPlay,
  onSelect,
  completed,
  total,
  pct,
  onToggleAll,
  allOpen,
}: {
  modules: LmsModule[];
  openMods: Set<string>;
  toggleMod: (id: string) => void;
  activeId?: string;
  done: Set<string>;
  canPlay: (l: LmsLesson) => boolean;
  onSelect: (id: string) => void;
  completed: number;
  total: number;
  pct: number;
  onToggleAll: () => void;
  allOpen: boolean;
}) {
  return (
    <div className="rounded-3xl border border-line bg-card shadow-sm lg:sticky lg:top-[calc(var(--topbar-h,3.5rem)+5.5rem)]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-ink">Chapters</h3>
          <p className="text-[11px] text-ink-3">
            {completed} of {total} done · {pct}%
          </p>
        </div>
        {modules.length > 1 && (
          <button
            type="button"
            onClick={onToggleAll}
            className="shrink-0 text-[11px] font-bold text-learn transition hover:underline"
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        )}
      </div>

      <div className="scrollbar-thin max-h-[min(65vh,38rem)] space-y-1.5 overflow-y-auto p-2.5">
        {modules.length === 0 ? (
          <p className="py-8 text-center text-xs text-ink-3">No chapters yet.</p>
        ) : (
          modules.map((mod, mi) => {
            const isOpen = openMods.has(mod.id);
            const modDone = mod.lessons.filter((l) => done.has(l.id)).length;
            const modComplete = mod.lessons.length > 0 && modDone === mod.lessons.length;

            return (
              <div key={mod.id} className="overflow-hidden rounded-2xl border border-line">
                <button
                  type="button"
                  onClick={() => toggleMod(mod.id)}
                  className="flex w-full items-center gap-2.5 bg-card-2 p-3 text-left transition hover:bg-line/40"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-card text-ink-3">
                    {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-ink">
                      {mi + 1}. {mod.title}
                    </span>
                    <span className="text-[10px] text-ink-3">
                      {modDone}/{mod.lessons.length} lessons
                    </span>
                  </span>
                  {modComplete && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success/10 text-success">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>

                {isOpen && (
                  <ul className="divide-y divide-line/50 border-t border-line bg-card">
                    {mod.lessons.map((lesson, li) => {
                      const isActive = lesson.id === activeId;
                      const isDone = done.has(lesson.id);
                      const isLocked = !canPlay(lesson);

                      return (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onSelect(lesson.id)}
                            className={cn(
                              "flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition",
                              isActive ? "bg-learn/10" : "hover:bg-card-2",
                              isLocked && "cursor-not-allowed opacity-45",
                            )}
                          >
                            {/* One glyph, one meaning: done, locked, playing, or
                                the lesson's own kind. */}
                            <span className="shrink-0">
                              {isDone ? (
                                <CheckCircle2 className="size-4 text-success" />
                              ) : isLocked ? (
                                <Lock className="size-3.5 text-ink-3" />
                              ) : isActive ? (
                                <Play className="size-3.5 fill-current text-learn" />
                              ) : lesson.type === "article" ? (
                                <FileText className="size-3.5 text-ink-3" />
                              ) : (
                                <Circle className="size-3.5 text-ink-3" />
                              )}
                            </span>

                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "block truncate text-xs",
                                  isActive ? "font-bold text-learn" : "text-ink-2",
                                )}
                              >
                                {li + 1}. {lesson.title}
                              </span>
                            </span>

                            <span className="flex shrink-0 items-center gap-1.5">
                              {lesson.isPreview && !isDone && (
                                <span className="rounded bg-card-2 px-1.5 py-0.5 text-[9px] font-black uppercase text-ink-3">
                                  Free
                                </span>
                              )}
                              {lesson.durationLabel && (
                                <span className="text-[10px] tabular-nums text-ink-3">
                                  {lesson.durationLabel}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
