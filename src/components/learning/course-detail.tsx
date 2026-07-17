"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Download,
  FileText,
  Flame,
  Loader2,
  Lock,
  Play,
  Zap,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Chip } from "@/components/ui/badge";
import {
  enrollInCourse,
  fetchCourseBySlug,
  markLessonComplete,
  type LmsCourse,
  type LmsLesson,
} from "@/lib/lms";
import {
  awardCourseComplete,
  awardLessonComplete,
  loadLearningStats,
} from "@/lib/learning-gamification";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { LessonPlayer } from "./lesson-player";
import { supabase } from "@/lib/supabase/client";

/**
 * Premium course player — Netflix-style media + Udemy-style curriculum.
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

  const [tree, setTree] = useState<LmsCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [enrolled, setEnrolled] = useState(false);
  const [openMods, setOpenMods] = useState<Set<string>>(new Set());
  const [pointsFlash, setPointsFlash] = useState<string | null>(null);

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
      const first = c.modules.flatMap((m) => m.lessons)[0];
      setActiveLessonId(first?.id ?? null);
      setOpenMods(new Set(c.modules.map((m) => m.id)));
      setEnrolled(!!enrolledMap[c.id]);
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
        if (prog) setDone(new Set(prog.map((p) => String(p.lesson_id))));
      }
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

  const total = lessonsFlat.length;
  const completed = lessonsFlat.filter((l) => done.has(l.id)).length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const activeIndex = active ? lessonsFlat.findIndex((l) => l.id === active.id) : -1;
  const nextLesson = activeIndex >= 0 ? lessonsFlat[activeIndex + 1] : null;

  const canPlay = (l: LmsLesson) => enrolled || l.isPreview;

  async function onEnroll() {
    if (!authUser?.id || !tree) {
      toast("Sign in to enroll", "danger");
      return;
    }
    const ok = await enrollInCourse(authUser.id, tree.id);
    if (ok) {
      setEnrolled(true);
      toast("Enrolled — start learning", "success");
    } else toast("Enrollment failed", "danger");
  }

  async function onComplete() {
    if (!authUser?.id || !active || !tree) return;
    if (!enrolled && !active.isPreview) {
      toast("Enroll to track progress", "info");
      return;
    }
    const ok = await markLessonComplete(authUser.id, active.id);
    if (!ok) {
      toast("Could not save progress", "danger");
      return;
    }
    setDone((d) => new Set(d).add(active.id));
    const { gained, isNew } = awardLessonComplete(active.id);
    if (isNew && gained > 0) {
      setPointsFlash(`+${gained} pts`);
      window.setTimeout(() => setPointsFlash(null), 2200);
      toast(`Lesson complete · +${gained} learning points`, "success");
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
    }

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

  return (
    <div className="space-y-0">
      {/* Top bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => router.push("/learning")}
          className="inline-flex items-center gap-1 text-[12px] font-semibold text-ink-2 transition hover:text-ink"
        >
          <ArrowLeft className="size-4" /> Learning
        </button>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-3">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2 py-0.5 text-orange-600">
            <Flame className="size-3" /> {stats.streak}d streak
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-card px-2 py-0.5 text-amber-600">
            <Zap className="size-3" /> {stats.points} pts
          </span>
          {pointsFlash && (
            <span className="animate-pop rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
              {pointsFlash}
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20.5rem] lg:items-start">
        {/* Main column */}
        <div className="min-w-0 space-y-3">
          {active && canPlay(active) ? (
            <>
              {/* Always mount player chrome for video/media lessons */}
              {(active.type === "video" || !!active.contentUrl?.trim()) && (
                <div className="overflow-hidden rounded-2xl border border-line bg-[#0a0a0b] shadow-lift">
                  <LessonPlayer
                    key={active.id}
                    url={active.contentUrl}
                    provider={active.videoProvider}
                    title={active.title}
                    posterUrl={active.posterUrl || tree.coverUrl}
                    className="!rounded-none !shadow-none !ring-0"
                    onEnded={() => {
                      if (!done.has(active.id)) void onComplete();
                    }}
                  />
                </div>
              )}

              <div className="card border-line bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wide text-brand uppercase">
                      {tree.title}
                    </p>
                    <h1 className="mt-0.5 text-lg font-extrabold tracking-tight text-ink sm:text-xl">
                      {active.title}
                    </h1>
                    <p className="mt-1 text-[12px] text-ink-3">
                      {tree.mentorName}
                      {active.durationLabel ? ` · ${active.durationLabel}` : ""}
                      {activeIndex >= 0 ? ` · Lesson ${activeIndex + 1} of ${total}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={btn(done.has(active.id) ? "soft" : "primary", "sm")}
                    onClick={() => void onComplete()}
                  >
                    <CheckCircle2 className="size-3.5" />
                    {done.has(active.id) ? "Completed" : "Mark complete"}
                  </button>
                </div>

                {active.description && (
                  <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{active.description}</p>
                )}
                {active.bodyMd && (
                  <div className="mt-3 whitespace-pre-wrap border-t border-line/70 pt-3 text-[13px] leading-relaxed text-ink-2">
                    {active.bodyMd}
                  </div>
                )}

                {active.resources.length > 0 && (
                  <div className="mt-4 border-t border-line/70 pt-3">
                    <p className="mb-2 text-[12px] font-bold text-ink-2">Lesson resources</p>
                    <ul className="space-y-1.5">
                      {active.resources.map((r) => (
                        <li key={r.id}>
                          <a
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:underline"
                          >
                            <Download className="size-3.5" />
                            {r.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {nextLesson && canPlay(nextLesson) && (
                  <button
                    type="button"
                    onClick={() => setActiveLessonId(nextLesson.id)}
                    className="mt-4 flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2.5 text-left transition hover:border-brand/30 hover:bg-brand/5"
                  >
                    <span>
                      <span className="block text-[10px] font-bold tracking-wide text-ink-3 uppercase">
                        Up next
                      </span>
                      <span className="text-[13px] font-bold text-ink">{nextLesson.title}</span>
                    </span>
                    <Play className="size-4 shrink-0 text-brand" />
                  </button>
                )}
              </div>
            </>
          ) : active ? (
            <div className="card flex flex-col items-center gap-3 p-12 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-card-2 text-ink-3">
                <Lock className="size-7" />
              </span>
              <p className="text-sm font-bold">Enroll to unlock this lesson</p>
              <p className="max-w-xs text-[12px] text-ink-3">
                Preview lessons stay free — full curriculum unlocks after enrollment.
              </p>
              <button type="button" className={btn("primary", "sm")} onClick={() => void onEnroll()}>
                Enroll now
              </button>
            </div>
          ) : (
            <div className="card p-12 text-center text-sm text-ink-3">
              No lessons in this course yet.
            </div>
          )}

          {tree.resources.length > 0 && (
            <div className="card p-4">
              <p className="mb-2 flex items-center gap-2 text-[13px] font-bold">
                <FileText className="size-4 text-ink-3" /> Course resources
              </p>
              <ul className="space-y-1.5">
                {tree.resources.map((r) => (
                  <li key={r.id}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[13px] font-semibold text-brand hover:underline"
                    >
                      {r.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Curriculum sidebar */}
        <aside className="card flex max-h-[min(78dvh,40rem)] flex-col overflow-hidden border-line bg-card p-0 shadow-soft lg:sticky lg:top-[4.5rem]">
          <div className="border-b border-line bg-bg/80 px-4 py-3">
            <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Curriculum</p>
            <h2 className="mt-0.5 line-clamp-2 text-[14px] font-extrabold tracking-tight text-ink">
              {tree.title}
            </h2>
            <div className="mt-2.5">
              <div className="mb-1 flex justify-between text-[11px] font-semibold text-ink-3">
                <span>
                  {completed}/{total} lessons
                </span>
                <span className="tabular-nums font-bold text-brand">{pct}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
            {!enrolled && (
              <button type="button" className={btn("primary", "sm", "mt-3 w-full")} onClick={() => void onEnroll()}>
                Enroll to unlock
              </button>
            )}
            {enrolled && (
              <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                <CheckCircle2 className="size-3.5" /> Enrolled
              </p>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            {tree.modules.map((mod) => {
              const open = openMods.has(mod.id);
              const modDone = mod.lessons.filter((l) => done.has(l.id)).length;
              return (
                <div key={mod.id} className="mb-1">
                  <button
                    type="button"
                    onClick={() => toggleMod(mod.id)}
                    className="flex w-full items-center gap-2 rounded-xl px-2 py-2.5 text-left transition hover:bg-card-2"
                  >
                    {open ? (
                      <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
                    ) : (
                      <ChevronRight className="size-3.5 shrink-0 text-ink-3" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-bold text-ink">{mod.title}</span>
                      <span className="text-[10px] text-ink-3">
                        {modDone}/{mod.lessons.length} complete
                      </span>
                    </span>
                  </button>
                  {open && (
                    <ul className="mb-1 ml-1 space-y-0.5 border-l border-line/70 pl-2">
                      {mod.lessons.map((les) => {
                        const locked = !canPlay(les);
                        const isActive = les.id === active?.id;
                        const isDone = done.has(les.id);
                        return (
                          <li key={les.id}>
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => setActiveLessonId(les.id)}
                              className={cn(
                                "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12px] transition",
                                isActive
                                  ? "bg-brand/10 font-bold text-brand"
                                  : "font-medium text-ink-2 hover:bg-bg",
                                locked && "cursor-not-allowed opacity-50",
                              )}
                            >
                              {isDone ? (
                                <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                              ) : locked ? (
                                <Lock className="size-3.5 shrink-0 text-ink-3" />
                              ) : les.type === "video" ? (
                                <Play className="size-3.5 shrink-0" />
                              ) : (
                                <Circle className="size-3.5 shrink-0" />
                              )}
                              <span className="min-w-0 flex-1 truncate">{les.title}</span>
                              {les.isPreview && (
                                <span className="text-[9px] font-bold text-community uppercase">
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
            {tree.modules.length === 0 && (
              <p className="px-2 py-8 text-center text-[12px] text-ink-3">No chapters yet.</p>
            )}
          </div>

          {pct === 100 && total > 0 && (
            <div className="border-t border-line bg-gold/10 px-4 py-3 text-center">
              <Award className="mx-auto size-6 text-gold" />
              <p className="mt-1 text-[12px] font-bold text-gold">Course complete</p>
            </div>
          )}

          <div className="border-t border-line px-4 py-2.5 text-[10px] text-ink-3">
            <p className="flex flex-wrap gap-x-2">
              {tree.level && <span>{tree.level}</span>}
              {tree.duration && <span>· {tree.duration}</span>}
              {tree.category && <span>· {tree.category}</span>}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              {tree.isFree ? (
                <Chip className="bg-success/10 text-[10px] font-semibold text-success">Free</Chip>
              ) : (
                <Chip className="bg-card-2 text-[10px] font-semibold">₹{tree.price}</Chip>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
