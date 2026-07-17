"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Flame,
  GraduationCap,
  Loader2,
  Play,
  Star,
  Trophy,
  Zap,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Chip } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import {
  enrollInCourse,
  fetchPublishedCourses,
  fetchUserEnrollments,
  toStoreCourse,
  type LmsCourse,
} from "@/lib/lms";
import {
  learningPointsBreakdown,
  loadLearningStats,
  type LearningStats,
} from "@/lib/learning-gamification";
import { toast, toggleEnroll, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type CourseShell = Omit<LmsCourse, "modules" | "resources">;

/** Premium LMS hub — light-theme friendly, Udemy-style catalog. */
export function LearningScreen() {
  const authUser = useStore((s) => s.authUser);
  const enrolledMap = useStore((s) => s.enrolled);
  const [courses, setCourses] = useState<CourseShell[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LearningStats>(() => loadLearningStats());
  const pts = learningPointsBreakdown();

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setStats(loadLearningStats());
      const list = await fetchPublishedCourses();
      if (cancelled) return;
      setCourses(list);
      if (authUser?.id) {
        const ids = await fetchUserEnrollments(authUser.id);
        if (!cancelled) setEnrolledIds(ids);
      } else setEnrolledIds([]);
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  const enrolledSet = useMemo(
    () =>
      new Set([
        ...enrolledIds,
        ...Object.keys(enrolledMap).filter((k) => enrolledMap[k]),
      ]),
    [enrolledIds, enrolledMap],
  );

  const mine = useMemo(
    () => courses.filter((c) => enrolledSet.has(c.id)),
    [courses, enrolledSet],
  );

  const featured = useMemo(() => {
    const list = [...courses];
    list.sort(
      (a, b) =>
        (b.learnerCount || 0) - (a.learnerCount || 0) || (b.rating || 0) - (a.rating || 0),
    );
    return list[0] ?? null;
  }, [courses]);

  async function enroll(courseId: string) {
    if (!authUser?.id) {
      toast("Sign in to enroll", "danger");
      return;
    }
    const ok = await enrollInCourse(authUser.id, courseId);
    if (!ok) {
      toast("Enrollment failed — check connection", "danger");
      return;
    }
    toggleEnroll(courseId);
    setEnrolledIds((ids) => (ids.includes(courseId) ? ids : [...ids, courseId]));
    toast("Enrolled — open the course to start", "success");
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-2 py-24 text-ink-3">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="text-sm font-medium">Loading Learning…</p>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Clean light hero */}
      <header className="overflow-hidden rounded-3xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <p className="text-[11px] font-bold tracking-[0.12em] text-brand uppercase">
              Learning
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-[-0.03em] text-ink sm:text-[1.75rem]">
              Skills that grow your business
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-2 sm:text-sm">
              Stream lessons in our player, keep a daily streak, and earn points for the leaderboard.
            </p>
          </div>
          <Link href="/leaderboard" className={btn("outline", "sm", "shrink-0")}>
            <Trophy className="size-3.5 text-gold" /> Leaderboard
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <StatCard
            icon={Flame}
            iconCls="bg-orange-500/10 text-orange-600"
            label="Day streak"
            value={String(stats.streak)}
            hint={stats.streak > 0 ? "Keep learning today" : "Complete a lesson"}
          />
          <StatCard
            icon={Zap}
            iconCls="bg-amber-500/10 text-amber-600"
            label="Points"
            value={String(stats.points)}
            hint={`+${pts.lesson} lesson · +${pts.course} course`}
          />
          <StatCard
            icon={CheckCircle2}
            iconCls="bg-emerald-500/10 text-emerald-600"
            label="Lessons done"
            value={String(stats.lessonsCompleted)}
            hint={`Best ${stats.longestStreak}d streak`}
          />
          <StatCard
            icon={GraduationCap}
            iconCls="bg-brand/10 text-brand"
            label="Courses done"
            value={String(stats.coursesCompleted)}
            hint={`${mine.length} enrolled`}
          />
        </div>
      </header>

      {featured && (
        <section className="card overflow-hidden p-0 shadow-soft">
          <div className="grid sm:grid-cols-2">
            <div
              className="relative min-h-[12rem] bg-card-2 sm:min-h-full"
              style={
                featured.coverUrl
                  ? {
                      backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.55), rgb(0 0 0 / 0.15)), url(${featured.coverUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : undefined
              }
            >
              {!featured.coverUrl && (
                <div className="absolute inset-0 bg-gradient-to-br from-brand/20 to-card-2" />
              )}
              <div className="absolute inset-x-0 bottom-0 p-4">
                <Chip className="bg-white/90 font-bold text-ink shadow-soft">Featured</Chip>
                <h2 className="mt-2 text-lg font-extrabold text-white drop-shadow-sm sm:text-xl">
                  {featured.title}
                </h2>
              </div>
            </div>
            <div className="flex flex-col justify-between gap-4 bg-card p-5">
              <div>
                <p className="text-[12px] font-semibold text-ink-3">
                  {featured.mentorName}
                  {featured.duration ? ` · ${featured.duration}` : ""}
                </p>
                <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink-2">
                  {featured.description || "A practical course for Unikbiz operators and founders."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-ink-3">
                  {featured.rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
                      <Star className="size-3 fill-amber-400 text-amber-400" />{" "}
                      {featured.rating.toFixed(1)}
                    </span>
                  )}
                  <span>{featured.learnerCount} learners</span>
                  <span className="font-semibold text-ink">
                    {featured.isFree ? "Free" : `₹${featured.price}`}
                  </span>
                </div>
              </div>
              <div className="flex gap-2">
                <Link href={`/course/${featured.slug}`} className={btn("primary", "sm", "flex-1")}>
                  <Play className="size-3.5" />{" "}
                  {enrolledSet.has(featured.id) ? "Continue" : "Start learning"}
                </Link>
                {!enrolledSet.has(featured.id) && (
                  <button
                    type="button"
                    className={btn("outline", "sm")}
                    onClick={() => void enroll(featured.id)}
                  >
                    Enroll
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <Tabs
        defaultId="catalog"
        items={[
          {
            id: "catalog",
            label: "Catalog",
            badge: courses.length || undefined,
            content: (
              <CourseGrid
                courses={courses}
                enrolledIds={enrolledSet}
                onEnroll={(id) => void enroll(id)}
              />
            ),
          },
          {
            id: "mine",
            label: "My learning",
            badge: mine.length || undefined,
            content:
              mine.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No enrollments yet"
                  description="Browse the catalog and enroll — your streak starts with the first completed lesson."
                />
              ) : (
                <CourseGrid
                  courses={mine}
                  enrolledIds={enrolledSet}
                  onEnroll={(id) => void enroll(id)}
                  continueMode
                />
              ),
          },
        ]}
      />
    </div>
  );
}

function StatCard({
  icon: Icon,
  iconCls,
  label,
  value,
  hint,
}: {
  icon: typeof Flame;
  iconCls: string;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-bg px-3 py-3 sm:px-3.5">
      <span className={cn("flex size-8 items-center justify-center rounded-xl", iconCls)}>
        <Icon className="size-4" />
      </span>
      <p className="mt-2 text-xl font-extrabold tracking-tight tabular-nums text-ink">{value}</p>
      <p className="text-[11px] font-bold text-ink">{label}</p>
      <p className="mt-0.5 text-[10px] leading-snug text-ink-3">{hint}</p>
    </div>
  );
}

function CourseGrid({
  courses,
  enrolledIds,
  onEnroll,
  continueMode,
}: {
  courses: CourseShell[];
  enrolledIds: Set<string>;
  onEnroll: (id: string) => void;
  continueMode?: boolean;
}) {
  if (courses.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No published courses"
        description="New courses appear here when they go live."
      />
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((c) => {
        const enrolled = enrolledIds.has(c.id);
        const storeShape = toStoreCourse(c);
        return (
          <article
            key={c.id}
            className="card group flex flex-col overflow-hidden p-0 transition hover:shadow-lift"
          >
            <div
              className="relative h-36 bg-card-2"
              style={
                c.coverUrl
                  ? {
                      backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.55), transparent 50%), url(${c.coverUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : undefined
              }
            >
              {!c.coverUrl && (
                <div className="absolute inset-0 bg-gradient-to-br from-brand/15 to-card-2" />
              )}
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-3">
                <p className="text-[10px] font-bold tracking-wide text-white uppercase drop-shadow">
                  {c.category || c.level || "Course"}
                </p>
                {enrolled && (
                  <Chip className="bg-white font-bold text-emerald-700 shadow-soft">Enrolled</Chip>
                )}
              </div>
            </div>
            <div className="flex flex-1 flex-col bg-card p-4">
              <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-ink">
                {c.title}
              </h3>
              <p className="mt-1 text-[12px] text-ink-3">
                {c.mentorName}
                {c.duration ? ` · ${c.duration}` : ""}
              </p>
              {c.description && (
                <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-2">
                  {c.description}
                </p>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] text-ink-3">
                {c.rating > 0 && (
                  <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
                    <Star className="size-3 fill-amber-400 text-amber-400" /> {c.rating.toFixed(1)}
                  </span>
                )}
                <span className="font-semibold text-ink">{storeShape.price}</span>
                <span>{c.learnerCount} learners</span>
              </div>
              <div className="mt-3 flex gap-2">
                <Link href={`/course/${c.slug}`} className={btn("primary", "sm", "flex-1")}>
                  <Play className="size-3.5" />{" "}
                  {enrolled || continueMode ? "Continue" : "View"}
                </Link>
                {!enrolled && (
                  <button type="button" className={btn("outline", "sm")} onClick={() => onEnroll(c.id)}>
                    Enroll
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
