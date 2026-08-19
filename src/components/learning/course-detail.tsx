"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  Download,
  FileText,
  Flame,
  GraduationCap,
  Heart,
  Loader2,
  Lock,
  PictureInPicture2,
  Play,
  Share2,
  Star,
  Target,
  Zap,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Chip } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import {
  enrollInCourse,
  ensureCertificate,
  fetchCourseBySlug,
  fetchCourseReviews,
  fetchMyCourseReview,
  isCourseWishlisted,
  markLessonComplete,
  recordLessonView,
  toggleCourseWishlist,
  upsertCourseReview,
  planMeetsCourse,
  coursePlanLabel,
  type CourseReview,
  type LmsCourse,
  type LmsLesson,
} from "@/lib/lms";
import { useEntitlements } from "@/lib/entitlements";
import {
  clearWatchProgress,
  formatResumeLabel,
  loadWatchProgress,
  markLessonDoneLocal,
  registerCourseCurriculum,
  resumeTimeFromProgress,
  saveWatchProgress,
} from "@/lib/lms-watch-progress";
import {
  awardCourseComplete,
  awardLessonComplete,
  loadLearningStats,
} from "@/lib/learning-gamification";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useLearningPlayer } from "./learning-player-context";
import { LessonPlayer } from "./lesson-player";
import { supabase } from "@/lib/supabase/client";

type ContentTab = "overview" | "resources" | "curriculum";

/**
 * TagMango-style course player (desktop-first).
 * Sticky course chrome · large media stage · sticky curriculum rail ·
 * overview/resources tabs · progress + next-lesson CTAs.
 */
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
    rating: number;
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
  const [pointsFlash, setPointsFlash] = useState<string | null>(null);
  const [tab, setTab] = useState<ContentTab>("overview");
  /** Live playhead for pop-out handoff + local resume (not written to DB each tick). */
  const [playhead, setPlayhead] = useState(0);
  const [resumeHint, setResumeHint] = useState(0);
  const [wishlisted, setWishlisted] = useState(false);
  const [hasCertificate, setHasCertificate] = useState(false);
  const lastCloudFlush = useRef(0);
  const autoCompleteGuard = useRef<Set<string>>(new Set());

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
        // Wishlist + certificate status for this course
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
      // Seed local course % (Continue Learning) from curriculum + cloud completions
      registerCourseCurriculum(
        authUser?.id,
        c.id,
        flat.map((l) => l.id),
        completedIds,
      );
    }
    setLoading(false);
    // `enrolledMap` is a store object whose identity changes on any enroll
    // toggle; including it re-ran load() mid-video and snapped the learner
    // back to lesson 1.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugOrId, initialShell.title, authUser?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const lessonsFlat = useMemo(
    () => tree?.modules.flatMap((m) => m.lessons) ?? [],
    [tree],
  );
  const active: LmsLesson | null =
    lessonsFlat.find((l) => l.id === activeLessonId) ?? lessonsFlat[0] ?? null;

  // Load local resume point once per lesson (never on every mini playhead tick).
  useEffect(() => {
    if (!active?.id) {
      setResumeHint(0);
      setPlayhead(0);
      return;
    }
    if (poppedOut && miniSession?.lessonId === active.id) {
      setResumeHint(miniSession.startAt);
      setPlayhead(miniSession.startAt);
      return;
    }
    const saved = loadWatchProgress(authUser?.id, active.id);
    const t = resumeTimeFromProgress(saved);
    setResumeHint(t);
    setPlayhead(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when lesson / popout ownership changes
  }, [active?.id, authUser?.id, poppedOut, miniSession?.lessonId]);

  const total = lessonsFlat.length;
  const completed = lessonsFlat.filter((l) => done.has(l.id)).length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const activeIndex = active ? lessonsFlat.findIndex((l) => l.id === active.id) : -1;
  const nextLesson = activeIndex >= 0 ? lessonsFlat[activeIndex + 1] : null;
  const prevLesson = activeIndex > 0 ? lessonsFlat[activeIndex - 1] : null;

  const canPlay = (l: LmsLesson) => enrolled || l.isPreview;

  /**
   * Plan gate. `min_plan` is cumulative, so a Max member clears a Pro course.
   * Locked never hides the page — preview lessons still play, the curriculum is
   * still visible — it only turns Enrol into an upgrade prompt. Already-enrolled
   * members are never re-gated: an admin raising a tier must not evict people
   * mid-course.
   */
  const { plan } = useEntitlements();
  const locked = !enrolled && !!tree && !planMeetsCourse(plan, tree.minPlan);
  const needPlanLabel = tree ? coursePlanLabel(tree.minPlan) : "Pro";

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
      toast("Enrolled — start learning", "success");
    } else toast("Enrollment failed", "danger");
  }

  async function onToggleWishlist() {
    if (!authUser?.id || !tree) {
      toast("Sign in to save courses", "danger");
      return;
    }
    const next = await toggleCourseWishlist(authUser.id, tree.id);
    setWishlisted(next);
    toast(next ? "Saved to wishlist" : "Removed from wishlist", next ? "success" : "info");
  }

  async function onComplete() {
    if (!authUser?.id || !active || !tree) return;
    if (!enrolled && !active.isPreview) {
      toast("Enroll to track progress", "info");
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
    // Points/streak are derived from lesson_views, so stamp completion there
    // immediately — otherwise the score only moved on the next 90s flush.
    await recordLessonView({
      userId: authUser.id,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: Math.floor(playhead),
      completed: true,
    });
    const { gained, isNew, stats } = awardLessonComplete(active.id);
    if (isNew && gained > 0) {
      setPointsFlash(`+${gained} pts`);
      window.setTimeout(() => setPointsFlash(null), 2200);
      toast(
        `Lesson complete · +${gained} pts · streak ${stats.streak}d · ${stats.points} total`,
        "success",
      );
    } else {
      toast("Lesson complete", "success");
    }

    const nextDone = new Set(done).add(active.id);
    const allDone = lessonsFlat.every((l) => nextDone.has(l.id));
    if (allDone && lessonsFlat.length > 0) {
      const courseAward = awardCourseComplete(tree.id);
      if (courseAward.gained > 0) {
        toast(`Course complete · +${courseAward.gained} points`, "success");
      }
      // Issue the completion certificate (idempotent) and reveal it.
      const issued = await ensureCertificate(authUser.id, tree.id);
      if (issued) setHasCertificate(true);
    }
    // Keep curriculum registry in sync for Continue Learning %
    registerCourseCurriculum(
      authUser.id,
      tree.id,
      lessonsFlat.map((l) => l.id),
      Array.from(nextDone),
    );

    if (nextLesson && canPlay(nextLesson)) {
      setActiveLessonId(nextLesson.id);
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
    // Persist outgoing lesson locally before switch
    if (active?.id && playhead > 2) {
      saveWatchProgress(authUser?.id, active.id, playhead, 0, tree?.id, { force: true });
    }
    setActiveLessonId(id);
    setTab("overview");
  }

  function handleLocalProgress(currentTime: number, duration: number) {
    setPlayhead(currentTime);
    if (!active || !tree) return;
    // Local-only — free, frequent, enables mid-video resume + Continue Learning %
    saveWatchProgress(authUser?.id, active.id, currentTime, duration, tree.id);
    // Cloud analytics: rare (every 90s) so we don't burden Supabase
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
    // Auto-complete near end so streak / points / leaderboard update without extra click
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
      toast("This lesson has no video to pop out", "info");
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
    toast("Mini player on — keep exploring Unikbiz", "success");
  }

  const miniOwnsActive =
    poppedOut && miniSession?.lessonId === active?.id && !!active;

  async function shareCourse() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: tree?.title || "Course", url });
      } else {
        await navigator.clipboard.writeText(url);
        toast("Link copied", "success");
      }
    } catch {
      /* cancelled */
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-ink-3">
        <Loader2 className="size-8 animate-spin text-learn" />
      </div>
    );
  }

  if (!tree) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-16 text-center">
        <p className="text-sm font-bold">Course not found</p>
        <p className="text-xs text-ink-3">It may be unpublished or the link is invalid.</p>
        <button type="button" className={btn("soft", "sm")} onClick={() => router.push("/learning")}>
          Back to Learning
        </button>
      </div>
    );
  }

  const stats = loadLearningStats();
  const lessonResources = active?.resources ?? [];
  const allResources = [
    ...lessonResources,
    ...tree.resources.map((r) => ({ ...r, _course: true as const })),
  ];

  return (
    <div className="ub-lms-player space-y-0">
      {/* ── Sticky course chrome ─────────────────────────────────── */}
      <header className="ub-lms-player-bar sticky top-[calc(var(--topbar-h,3.5rem)+0.15rem)] z-20 -mx-1 mb-3 px-1 sm:mb-4">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line/80 bg-card/95 px-3 py-2.5 shadow-soft backdrop-blur-xl sm:gap-3 sm:px-4">
          <button
            type="button"
            onClick={() => router.push("/learning")}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-line bg-bg text-ink-2 transition hover:bg-card-2 hover:text-ink"
            aria-label="Back to Learning"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-extrabold tracking-tight text-ink sm:text-[14px]">
              {tree.title}
            </p>
            <p className="truncate text-[11px] font-medium text-ink-3">
              {tree.mentorName}
              {tree.duration ? ` · ${tree.duration}` : ""}
              {active ? ` · ${active.title}` : ""}
            </p>
          </div>

          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2 py-1 text-[11px] font-bold text-orange-600">
              <Flame className="size-3" /> {stats.streak}d
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-bg px-2 py-1 text-[11px] font-bold text-amber-600">
              <Zap className="size-3" /> {stats.points}
            </span>
            {pointsFlash && (
              <span className="animate-pop rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
                {pointsFlash}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onToggleWishlist()}
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-xl border transition",
                wishlisted
                  ? "border-rose-200 bg-rose-50 text-rose-500"
                  : "border-line bg-bg text-ink-2 hover:bg-card-2",
              )}
              aria-label={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
              aria-pressed={wishlisted}
            >
              <Heart className={cn("size-3.5", wishlisted && "fill-current")} />
            </button>
            <button
              type="button"
              onClick={() => void shareCourse()}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-line bg-bg text-ink-2 transition hover:bg-card-2"
              aria-label="Share"
            >
              <Share2 className="size-3.5" />
            </button>
            {!enrolled ? (
              <button type="button" className={btn("primary", "sm")} onClick={() => void onEnroll()}>
                {locked ? `Upgrade to ${needPlanLabel}` : "Enroll"}
              </button>
            ) : (
              <Chip className="hidden bg-success/10 font-bold text-success sm:inline-flex">
                <CheckCircle2 className="size-3" /> Enrolled
              </Chip>
            )}
          </div>
        </div>

        {/* Thin course progress under chrome */}
        <div className="mx-1 mt-1.5 h-1 overflow-hidden rounded-full bg-line/70">
          <div
            className="h-full rounded-full bg-[var(--color-learn)] transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
        {/* ── Main stage ─────────────────────────────────────────── */}
        <div className="min-w-0 space-y-3 sm:space-y-4">
          {active && canPlay(active) ? (
            <>
              {(active.type === "video" || !!active.contentUrl?.trim()) && (
                <div className="ub-lms-stage overflow-hidden rounded-2xl border border-line bg-[#050508] shadow-lift ring-1 ring-black/10">
                  {miniOwnsActive ? (
                    <div className="flex h-full min-h-[12rem] flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0a0a12] to-[#12121c] px-6 text-center">
                      <span className="flex size-14 items-center justify-center rounded-2xl bg-learn/20 text-learn">
                        <PictureInPicture2 className="size-7" />
                      </span>
                      <div>
                        <p className="text-[15px] font-extrabold text-white">Playing in mini player</p>
                        <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-white/60">
                          Video keeps going while you explore Unikbiz. Open the mini player or dock it back here.
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          className={cn(btn("primary", "sm"), "!bg-learn")}
                          onClick={() => {
                            // Dock mini → full stage remounts with same playhead
                            dock();
                          }}
                        >
                          Dock here
                        </button>
                        <button
                          type="button"
                          className={btn("outline", "sm", "border-white/20 text-white hover:bg-white/10")}
                          onClick={() => closeMini()}
                        >
                          Stop mini player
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
                      className="!rounded-none !shadow-none !ring-0"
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

              {/* Lesson title + actions */}
              <div className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip className="bg-learn/10 text-[10px] font-bold text-learn">
                        Lesson {activeIndex >= 0 ? activeIndex + 1 : "—"} / {total}
                      </Chip>
                      {active.durationLabel ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3">
                          <Clock3 className="size-3" /> {active.durationLabel}
                        </span>
                      ) : null}
                      {resumeHint > 8 && !done.has(active.id) && !miniOwnsActive ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">
                          Resume {formatResumeLabel(resumeHint)}
                        </span>
                      ) : null}
                      {done.has(active.id) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success">
                          <CheckCircle2 className="size-3.5" /> Completed
                        </span>
                      )}
                    </div>
                    <h1 className="mt-1.5 text-lg font-extrabold tracking-tight text-ink sm:text-xl">
                      {active.title}
                    </h1>
                    <p className="mt-1 text-[12px] font-medium text-ink-3">
                      {tree.mentorName}
                      {tree.level ? ` · ${tree.level}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={btn(done.has(active.id) ? "soft" : "primary", "sm", "shrink-0")}
                    onClick={() => void onComplete()}
                  >
                    <CheckCircle2 className="size-3.5" />
                    {done.has(active.id) ? "Completed" : "Mark complete"}
                  </button>
                </div>

                {/* Prev / next / pop-out */}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!prevLesson}
                    onClick={() => prevLesson && selectLesson(prevLesson.id)}
                    className={cn(btn("outline", "sm"), "disabled:opacity-40")}
                  >
                    Previous
                  </button>
                  {nextLesson && canPlay(nextLesson) ? (
                    <button
                      type="button"
                      onClick={() => selectLesson(nextLesson.id)}
                      className={btn("soft", "sm", "flex-1 sm:flex-none")}
                    >
                      Next: {nextLesson.title}
                      <ChevronRight className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Content tabs — TagMango detail area */}
              <div className="rounded-2xl border border-line bg-card shadow-soft">
                <div
                  role="tablist"
                  className="flex gap-0.5 overflow-x-auto border-b border-line px-2 pt-2 [scrollbar-width:none] sm:px-3"
                >
                  {(
                    [
                      { id: "overview" as const, label: "Overview", mobileOnly: false },
                      {
                        id: "resources" as const,
                        label: "Resources",
                        badge: allResources.length || undefined,
                        mobileOnly: false,
                      },
                      {
                        id: "curriculum" as const,
                        label: "Curriculum",
                        badge: total || undefined,
                        mobileOnly: true,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={tab === t.id}
                      onClick={() => setTab(t.id)}
                      className={cn(
                        "shrink-0 border-b-2 px-3.5 py-2.5 text-[13px] font-bold transition",
                        t.mobileOnly && "lg:hidden",
                        tab === t.id
                          ? "border-learn text-learn"
                          : "border-transparent text-ink-3 hover:text-ink",
                      )}
                    >
                      {t.label}
                      {"badge" in t && t.badge ? (
                        <span className="ml-1.5 rounded-full bg-card-2 px-1.5 py-0.5 text-[10px] tabular-nums text-ink-3">
                          {t.badge}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>

                <div className="p-4 sm:p-5">
                  {tab === "overview" && (
                    <div className="space-y-4 animate-fade">
                      {active.description ? (
                        <p className="text-[14px] leading-relaxed text-ink-2">{active.description}</p>
                      ) : (
                        <p className="text-[13px] text-ink-3">
                          Watch this lesson, mark it complete, and move to the next chapter.
                        </p>
                      )}
                      {active.bodyMd ? (
                        <div className="whitespace-pre-wrap rounded-xl border border-line bg-bg/60 px-3.5 py-3 text-[13.5px] leading-relaxed text-ink-2">
                          {active.bodyMd}
                        </div>
                      ) : null}

                      <div className="grid gap-2 sm:grid-cols-3">
                        <InfoTile label="Course" value={tree.title} />
                        <InfoTile label="Mentor" value={tree.mentorName} />
                        <InfoTile
                          label="Progress"
                          value={`${completed}/${total} · ${pct}%`}
                        />
                      </div>

                      {nextLesson && canPlay(nextLesson) && (
                        <button
                          type="button"
                          onClick={() => selectLesson(nextLesson.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-learn/20 bg-learn/[0.06] px-3.5 py-3 text-left transition hover:bg-learn/10"
                        >
                          <span>
                            <span className="block text-[10px] font-bold tracking-wide text-learn uppercase">
                              Up next
                            </span>
                            <span className="text-[14px] font-extrabold text-ink">
                              {nextLesson.title}
                            </span>
                          </span>
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-learn text-white shadow-soft">
                            <Play className="size-4 fill-white" />
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {tab === "resources" && (
                    <div className="animate-fade">
                      {allResources.length === 0 ? (
                        <p className="py-8 text-center text-[13px] text-ink-3">
                          No downloads for this lesson yet.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {allResources.map((r) => (
                            <li key={r.id}>
                              <a
                                href={r.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-3 rounded-xl border border-line bg-bg px-3 py-2.5 transition hover:border-learn/30 hover:bg-learn/5"
                              >
                                <span className="flex size-9 items-center justify-center rounded-lg bg-card text-ink-2">
                                  <Download className="size-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[13px] font-bold text-ink">
                                    {r.title}
                                  </span>
                                  <span className="text-[11px] text-ink-3">
                                    {"_course" in r && r._course ? "Course resource" : "Lesson resource"}
                                  </span>
                                </span>
                                <FileText className="size-4 shrink-0 text-ink-3" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {tab === "curriculum" && (
                    <div className="animate-fade lg:hidden">
                      <CurriculumList
                        tree={tree}
                        openMods={openMods}
                        toggleMod={toggleMod}
                        activeId={active?.id}
                        done={done}
                        canPlay={canPlay}
                        onSelect={selectLesson}
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : active ? (
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-card p-12 text-center shadow-soft">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-card-2 text-ink-3">
                <Lock className="size-8" />
              </span>
              <div>
                <p className="text-base font-extrabold text-ink">
                  {locked ? `A ${needPlanLabel} plan unlocks this course` : "Enroll to unlock this lesson"}
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-3">
                  {locked
                    ? `Preview lessons stay free. Upgrade to ${needPlanLabel} to enrol and unlock the full curriculum.`
                    : "Preview lessons stay free — the full curriculum unlocks after enrollment."}
                </p>
              </div>
              <button type="button" className={btn("primary", "md")} onClick={() => void onEnroll()}>
                {locked ? `Upgrade to ${needPlanLabel}` : "Enroll now"}
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-line bg-card p-12 text-center text-sm text-ink-3 shadow-soft">
              No lessons in this course yet.
            </div>
          )}

          {pct === 100 && total > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-4">
              <Award className="size-8 shrink-0 text-gold" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-extrabold text-ink">
                  {hasCertificate ? "Course complete — certificate earned" : "Course complete"}
                </p>
                <p className="text-[12px] text-ink-2">
                  {hasCertificate
                    ? "You finished every lesson. Find your certificate under Learning → Certificates."
                    : "You finished every lesson — claim the points and keep your streak going."}
                </p>
              </div>
              {hasCertificate && (
                <button
                  type="button"
                  onClick={() => router.push("/learning?tab=certificates")}
                  className={cn(btn("soft", "sm"), "shrink-0")}
                >
                  <GraduationCap className="size-3.5" /> View certificate
                </button>
              )}
            </div>
          )}

          {/* ── Course "about" — What you'll learn / Requirements / Audience / Instructor ── */}
          <CourseAbout course={tree} />

          {/* ── Reviews ───────────────────────────────────────────── */}
          <CourseReviews
            courseId={tree.id}
            userId={authUser?.id ?? null}
            enrolled={enrolled}
            ratingAvg={tree.rating}
            ratingCount={tree.reviewCount}
          />
        </div>

        {/* ── Curriculum rail (desktop) ──────────────────────────── */}
        <aside className="ub-lms-curriculum hidden max-h-[min(82dvh,44rem)] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-lift lg:sticky lg:top-[calc(var(--topbar-h,3.5rem)+5.25rem)] lg:flex">
          <div className="border-b border-line bg-gradient-to-br from-learn/[0.08] via-card to-card px-4 py-3.5">
            <div className="flex items-start gap-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-learn/12 text-learn">
                <BookOpen className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold tracking-[0.1em] text-ink-3 uppercase">
                  Curriculum
                </p>
                <h2 className="mt-0.5 line-clamp-2 text-[13.5px] font-extrabold tracking-tight text-ink">
                  {tree.title}
                </h2>
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex justify-between text-[11px] font-semibold text-ink-3">
                <span>
                  {completed}/{total} lessons
                </span>
                <span className="tabular-nums font-bold text-learn">{pct}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-learn transition-[width] duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>

            {!enrolled ? (
              <button
                type="button"
                className={btn("primary", "sm", "mt-3 w-full")}
                onClick={() => void onEnroll()}
              >
                {locked ? `Upgrade to ${needPlanLabel}` : "Enroll to unlock"}
              </button>
            ) : (
              <p className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                <CheckCircle2 className="size-3.5" /> You&apos;re enrolled
              </p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            <CurriculumList
              tree={tree}
              openMods={openMods}
              toggleMod={toggleMod}
              activeId={active?.id}
              done={done}
              canPlay={canPlay}
              onSelect={selectLesson}
            />
          </div>

          <div className="border-t border-line px-4 py-2.5">
            <div className="flex flex-wrap gap-1.5">
              {/* The plan tier a member needs to enrol. Only shown when it is a
                  paid tier — a "Free" tier chip beside a "Free" price chip would
                  say the same thing twice. */}
              {tree.minPlan !== "free" ? (
                <Chip className="bg-brand/10 text-[10px] font-semibold text-brand">
                  {coursePlanLabel(tree.minPlan)} plan
                </Chip>
              ) : null}
              {tree.isFree ? (
                <Chip className="bg-success/10 text-[10px] font-semibold text-success">Free</Chip>
              ) : (
                <Chip className="bg-card-2 text-[10px] font-semibold">₹{tree.price}</Chip>
              )}
              {tree.level ? (
                <Chip className="bg-bg text-[10px] font-semibold">{tree.level}</Chip>
              ) : null}
              {tree.category ? (
                <Chip className="bg-bg text-[10px] font-semibold">{tree.category}</Chip>
              ) : null}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-bg px-3 py-2.5">
      <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">{label}</p>
      <p className="mt-0.5 truncate text-[12.5px] font-bold text-ink">{value}</p>
    </div>
  );
}

/* ── Course "about" sections (Tutor-style) ──────────────────────────────── */

function Bullets({
  items,
  icon: Icon,
  iconClass,
}: {
  items: string[];
  icon: LucideIcon;
  iconClass?: string;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map((t, i) => (
        <li key={i} className="flex items-start gap-2 text-[13px] leading-snug text-ink-2">
          <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} />
          <span className="min-w-0">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function CourseAbout({ course }: { course: LmsCourse }) {
  const hasLearn = course.learnPoints.length > 0;
  const hasReq = course.requirements.length > 0;
  const hasAud = course.targetAudience.length > 0;
  const hasInstructor = !!(course.instructorBio || course.instructorTitle || course.mentorName);
  if (!hasLearn && !hasReq && !hasAud && !hasInstructor) return null;
  return (
    <div className="space-y-3">
      {hasLearn && (
        <section className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-[14px] font-extrabold text-ink">
            <span className="flex size-7 items-center justify-center rounded-lg bg-learn/12 text-learn">
              <GraduationCap className="size-4" />
            </span>
            What you&apos;ll learn
          </h2>
          <Bullets items={course.learnPoints} icon={CheckCircle2} iconClass="text-learn" />
        </section>
      )}
      {hasReq && (
        <section className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
          <h2 className="mb-3 text-[14px] font-extrabold text-ink">Requirements</h2>
          <Bullets items={course.requirements} icon={Circle} iconClass="text-ink-3" />
        </section>
      )}
      {hasAud && (
        <section className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 text-[14px] font-extrabold text-ink">
            <Target className="size-4 text-learn" /> Who this course is for
          </h2>
          <Bullets items={course.targetAudience} icon={ChevronRight} iconClass="text-ink-3" />
        </section>
      )}
      {hasInstructor && (
        <section className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
          <h2 className="mb-3 text-[14px] font-extrabold text-ink">Instructor</h2>
          <div className="flex items-start gap-3">
            <Avatar name={course.mentorName} src={course.instructorAvatarUrl} size={52} />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-extrabold text-ink">{course.mentorName}</p>
              {course.instructorTitle ? (
                <p className="text-[12px] font-semibold text-learn">{course.instructorTitle}</p>
              ) : null}
              {course.instructorBio ? (
                <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">
                  {course.instructorBio}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/* ── Star rating (display + optional picker) ────────────────────────────── */

function Stars({
  value,
  size = 14,
  onPick,
}: {
  value: number;
  size?: number;
  onPick?: (n: number) => void;
}) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((nStar) => {
        const filled = nStar <= Math.round(value);
        const star = (
          <Star
            className={cn(filled ? "fill-amber-400 text-amber-400" : "fill-none text-line-strong")}
            style={{ width: size, height: size }}
          />
        );
        return onPick ? (
          <button
            key={nStar}
            type="button"
            onClick={() => onPick(nStar)}
            aria-label={`${nStar} star${nStar > 1 ? "s" : ""}`}
            className="transition hover:scale-110"
          >
            {star}
          </button>
        ) : (
          <span key={nStar}>{star}</span>
        );
      })}
    </span>
  );
}

function CourseReviews({
  courseId,
  userId,
  enrolled,
  ratingAvg,
  ratingCount,
}: {
  courseId: string;
  userId: string | null;
  enrolled: boolean;
  ratingAvg: number;
  ratingCount: number;
}) {
  const [reviews, setReviews] = useState<CourseReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [avg, setAvg] = useState(ratingAvg);
  const [count, setCount] = useState(ratingCount);
  const [myRating, setMyRating] = useState(0);
  const [myBody, setMyBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasMine, setHasMine] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await fetchCourseReviews(courseId);
    setReviews(list);
    if (list.length) {
      setCount(list.length);
      setAvg(Math.round((list.reduce((sum, r) => sum + r.rating, 0) / list.length) * 10) / 10);
    }
    if (userId) {
      const mine = await fetchMyCourseReview(userId, courseId);
      if (mine) {
        setHasMine(true);
        setMyRating(mine.rating);
        setMyBody(mine.body);
      }
    }
    setLoading(false);
  }, [courseId, userId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!userId) {
      toast("Sign in to review", "danger");
      return;
    }
    if (myRating < 1) {
      toast("Pick a star rating", "info");
      return;
    }
    setSaving(true);
    const ok = await upsertCourseReview(userId, courseId, myRating, myBody);
    setSaving(false);
    if (!ok) {
      toast("Could not save review", "danger");
      return;
    }
    toast(hasMine ? "Review updated" : "Thanks for your review", "success");
    setEditing(false);
    setHasMine(true);
    await load();
  }

  return (
    <section className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[14px] font-extrabold text-ink">
          <Star className="size-4 fill-amber-400 text-amber-400" /> Reviews
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-[20px] font-extrabold tabular-nums text-ink">
            {(avg || 0).toFixed(1)}
          </span>
          <div>
            <Stars value={avg} />
            <p className="text-[11px] text-ink-3">
              {count} review{count === 1 ? "" : "s"}
            </p>
          </div>
        </div>
      </div>

      {enrolled && userId ? (
        <div className="mt-4 rounded-xl border border-line bg-bg/60 p-3.5">
          {hasMine && !editing ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Stars value={myRating} />
                <span className="text-[12px] font-semibold text-ink-2">Your review</span>
              </div>
              <button type="button" className={btn("ghost", "sm")} onClick={() => setEditing(true)}>
                Edit
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-bold text-ink-2">Your rating</span>
                <Stars value={myRating} size={20} onPick={setMyRating} />
              </div>
              <textarea
                value={myBody}
                onChange={(e) => setMyBody(e.target.value)}
                rows={3}
                placeholder="Share what you thought of this course…"
                className="w-full resize-none rounded-xl border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-learn/40 focus:ring-2 focus:ring-learn/15"
              />
              <div className="flex justify-end gap-2">
                {hasMine && (
                  <button type="button" className={btn("ghost", "sm")} onClick={() => setEditing(false)}>
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className={btn("learn", "sm")}
                  onClick={() => void submit()}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                  {hasMine ? "Update review" : "Post review"}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : !enrolled ? (
        <p className="mt-3 text-[12px] text-ink-3">Enroll to leave a review.</p>
      ) : null}

      <div className="mt-4 space-y-3">
        {loading ? (
          <p className="py-4 text-center text-[12px] text-ink-3">Loading reviews…</p>
        ) : reviews.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-ink-3">No reviews yet — be the first.</p>
        ) : (
          reviews.map((r) => (
            <div
              key={r.id}
              className="flex items-start gap-3 border-t border-line pt-3 first:border-t-0 first:pt-0"
            >
              <Avatar name={r.authorName} src={r.authorAvatarUrl} size={34} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13px] font-bold text-ink">{r.authorName}</p>
                  <Stars value={r.rating} size={12} />
                </div>
                {r.body ? (
                  <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">
                    {r.body}
                  </p>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function CurriculumList({
  tree,
  openMods,
  toggleMod,
  activeId,
  done,
  canPlay,
  onSelect,
}: {
  tree: LmsCourse;
  openMods: Set<string>;
  toggleMod: (id: string) => void;
  activeId?: string;
  done: Set<string>;
  canPlay: (l: LmsLesson) => boolean;
  onSelect: (id: string) => void;
}) {
  if (tree.modules.length === 0) {
    return <p className="px-2 py-8 text-center text-[12px] text-ink-3">No chapters yet.</p>;
  }

  return (
    <div className="space-y-1">
      {tree.modules.map((mod, mi) => {
        const open = openMods.has(mod.id);
        const modDone = mod.lessons.filter((l) => done.has(l.id)).length;
        return (
          <div key={mod.id} className="rounded-xl">
            <button
              type="button"
              onClick={() => toggleMod(mod.id)}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-card-2"
            >
              {open ? (
                <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
              ) : (
                <ChevronRight className="size-3.5 shrink-0 text-ink-3" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-bold text-ink">
                  <span className="mr-1 text-ink-3">{mi + 1}.</span>
                  {mod.title}
                </span>
                <span className="text-[10px] font-medium text-ink-3">
                  {modDone}/{mod.lessons.length} complete
                  {mod.lessons.length
                    ? ` · ${mod.lessons.length} lesson${mod.lessons.length === 1 ? "" : "s"}`
                    : ""}
                </span>
              </span>
            </button>
            {open && (
              <ul className="mb-1 ml-2 space-y-0.5 border-l border-line/80 pl-2">
                {mod.lessons.map((les, li) => {
                  const locked = !canPlay(les);
                  const isActive = les.id === activeId;
                  const isDone = done.has(les.id);
                  return (
                    <li key={les.id}>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => onSelect(les.id)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12px] transition",
                          isActive
                            ? "bg-learn/10 font-bold text-learn ring-1 ring-learn/20"
                            : "font-medium text-ink-2 hover:bg-bg",
                          locked && "cursor-not-allowed opacity-50",
                        )}
                      >
                        {isDone ? (
                          <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                        ) : locked ? (
                          <Lock className="size-3.5 shrink-0 text-ink-3" />
                        ) : isActive ? (
                          <Play className="size-3.5 shrink-0 fill-learn" />
                        ) : les.type === "video" ? (
                          <Play className="size-3.5 shrink-0" />
                        ) : (
                          <Circle className="size-3.5 shrink-0" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            {li + 1}. {les.title}
                          </span>
                          {les.durationLabel ? (
                            <span className="text-[10px] font-medium text-ink-3">
                              {les.durationLabel}
                            </span>
                          ) : null}
                        </span>
                        {les.isPreview && (
                          <span className="text-[9px] font-bold tracking-wide text-community uppercase">
                            Free
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
