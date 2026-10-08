"use client";

import { Skeleton, SkeletonGrid } from "@/components/ui/skeleton";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTabUrl } from "@/components/ui/tabs";
import Link from "next/link";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  GraduationCap,
  Heart,
  Play,
  Search,
  Sparkles,
  Star,
  Users,
  X,
  Zap,
  HeartFilled,
  StarFilled,
} from "@/components/ui/icons";
import type { LucideIcon } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { LearningLeaderboard } from "@/components/learning/learning-leaderboard";
import {
  enrollInCourseResult,
  fetchMyCertificates,
  fetchMyLearningScore,
  fetchPublishedCourses,
  fetchUserEnrollments,
  fetchWishlistCourseIds,
  toggleCourseWishlist,
  toStoreCourse,
  courseAllowsLevel,
  type LmsCertificate,
  type LmsCourse,
  type MyLearningScore,
} from "@/lib/lms";
import { useMemberLevel } from "@/lib/use-member-level";
import { useMyMembership } from "@/lib/my-membership";
import { AccessEndedNotice } from "./access-ended-notice";
import { SpecialProgrammeBadge } from "./programme-access-notice";
import {
  LMS_STATS_EVENT,
  learningPointsBreakdown,
  loadLearningStats,
  type LearningStats,
} from "@/lib/learning-gamification";
import {
  LMS_PROGRESS_EVENT,
  loadAllCourseProgressMap,
  loadCourseProgress,
  type CourseProgressSummary,
} from "@/lib/lms-watch-progress";
import { markEnrolled, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ScrollChips } from "@/components/ui/scroll-chips";

type CourseShell = Omit<LmsCourse, "modules" | "resources">;
type HubTab = "catalog" | "mine" | "wishlist" | "certificates" | "board";
/** Declared once so the URL reader and the strip cannot disagree. */
const HUB_TAB_IDS = ["catalog", "mine", "wishlist", "certificates", "board"] as const;
type LevelFilter = "All" | "Beginner" | "Intermediate" | "Advanced";
type MyLearningFilter = "all" | "in_progress" | "completed";

export function LearningScreen() {
  const authUser = useStore((s) => s.authUser);
  const memberLevel = useMemberLevel();
  const myMembership = useMyMembership();
  const courseLocked = (course: CourseShell) => !courseAllowsLevel(course, memberLevel, myMembership);
  const enrolledMap = useStore((s) => s.enrolled);
  const [allCourses, setAllCourses] = useState<CourseShell[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LearningStats>(() => loadLearningStats());
  const [serverScore, setServerScore] = useState<MyLearningScore | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, CourseProgressSummary>>({});
  const [tab, setTab] = useState<HubTab>("catalog");
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);

  // Filters & Search
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("All");
  const [mineFilter, setMineFilter] = useState<MyLearningFilter>("all");

  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [certificates, setCertificates] = useState<LmsCertificate[]>([]);

  /* Two-way, not one.

     This used to read ?tab= on mount and never write it, so you could ARRIVE at
     Certificates by URL but copying the address while standing there gave a link
     to the catalogue. useTabUrl also handles browser back between tabs, which
     the hand-rolled version did not. */
  const writeTabUrl = useTabUrl(
    "tab",
    HUB_TAB_IDS,
    "catalog",
    (id) => setTab(id as HubTab),
  );
  const selectTab = useCallback(
    (id: HubTab) => {
      setTab(id);
      writeTabUrl(id);
    },
    [writeTabUrl],
  );

  const shown = {
    streak: serverScore?.streak ?? stats.streak,
    points: serverScore?.points ?? stats.points,
    lessonsCompleted: serverScore?.lessonsCompleted ?? stats.lessonsCompleted,
  };

  const refreshLocal = () => {
    setStats(loadLearningStats());
    setProgressMap(loadAllCourseProgressMap(authUser?.id));
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(false);
      try {
        refreshLocal();
        const list = await fetchPublishedCourses();
        if (cancelled) return;
        setAllCourses(list);
        if (authUser?.id) {
          const [ids, score, wl, certs] = await Promise.all([
            fetchUserEnrollments(authUser.id),
            fetchMyLearningScore(authUser.id),
            fetchWishlistCourseIds(authUser.id),
            fetchMyCertificates(authUser.id),
          ]);
          if (cancelled) return;
          setEnrolledIds(ids);
          setServerScore(score);
          setWishlistIds(wl);
          setCertificates(certs);
        } else {
          setEnrolledIds([]);
          setServerScore(null);
          setWishlistIds([]);
          setCertificates([]);
        }
        if (!cancelled) setProgressMap(loadAllCourseProgressMap(authUser?.id));
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, retry]);

  // Live updates
  useEffect(() => {
    const pullScore = () => {
      if (!authUser?.id) return;
      void fetchMyLearningScore(authUser.id).then((s) => s && setServerScore(s));
    };
    const onStats = () => {
      setStats(loadLearningStats());
      pullScore();
    };
    const onProg = () => setProgressMap(loadAllCourseProgressMap(authUser?.id));
    const onVis = () => {
      if (document.visibilityState === "visible") {
        refreshLocal();
        pullScore();
      }
    };
    window.addEventListener(LMS_STATS_EVENT, onStats);
    window.addEventListener(LMS_PROGRESS_EVENT, onProg);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.removeEventListener(LMS_STATS_EVENT, onStats);
      window.removeEventListener(LMS_PROGRESS_EVENT, onProg);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id]);

  const enrolledSet = useMemo(
    () =>
      new Set([
        ...enrolledIds,
        ...Object.keys(enrolledMap).filter((k) => enrolledMap[k]),
      ]),
    [enrolledIds, enrolledMap],
  );

  /* The catalogue only shows what this member's level is for.
     Hiding rather than locking is the point of levels: a SIP course is not a
     teaser for everyone else, it is simply not theirs, and a wall of padlocks
     makes the library look smaller than it is. The one exception is a course
     they are already enrolled in — staff can grant access across levels, and
     a course should never vanish out from under someone mid-way through. */
  const courses = useMemo(
    () => allCourses.filter((c) => enrolledSet.has(c.id) || courseAllowsLevel(c, memberLevel, myMembership)),
    [allCourses, enrolledSet, memberLevel, myMembership],
  );

  const mine = useMemo(
    () => courses.filter((c) => enrolledSet.has(c.id)),
    [courses, enrolledSet],
  );

  const wishlistSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);
  const wishlistCourses = useMemo(
    () => courses.filter((c) => wishlistSet.has(c.id)),
    [courses, wishlistSet],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.category?.trim()) set.add(c.category.trim());
    }
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [courses]);

  // OTT Binge collections
  const collections = useMemo(() => {
    return categories
      .filter((name) => name !== "All")
      .map((name) => ({
        name,
        courses: courses.filter((c) => (c.category || "").trim() === name),
      }))
      .filter((g) => g.courses.length > 0);
  }, [categories, courses]);

  // Courses currently in progress
  const continuing = useMemo(() => {
    return mine.filter((c) => {
      const p = progressMap[c.id]?.pct ?? 0;
      return p > 0 && p < 100;
    });
  }, [mine, progressMap]);

  // Featured Course for OTT Billboard Hero
  const featured = useMemo(() => {
    if (courses.length === 0) return null;
    const sorted = [...courses].sort(
      (a, b) => (b.learnerCount || 0) - (a.learnerCount || 0),
    );
    return sorted[0];
  }, [courses]);

  // Filtered courses for Udemy search / level / category
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((c) => {
      if (category !== "All") {
        const cat = (c.category || "").trim();
        if (cat.toLowerCase() !== category.toLowerCase()) return false;
      }
      if (levelFilter !== "All") {
        const lvl = (c.level || "").trim().toLowerCase();
        if (lvl !== levelFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.mentorName.toLowerCase().includes(q) ||
        (c.description || "").toLowerCase().includes(q) ||
        (c.category || "").toLowerCase().includes(q)
      );
    });
  }, [courses, query, category, levelFilter]);

  // Filtered My Learning
  const filteredMine = useMemo(() => {
    return mine.filter((c) => {
      const pct = progressMap[c.id]?.pct ?? 0;
      if (mineFilter === "in_progress") return pct > 0 && pct < 100;
      if (mineFilter === "completed") return pct >= 100;
      return true;
    });
  }, [mine, mineFilter, progressMap]);

  const busyRef = useRef<Set<string>>(new Set());

  async function enroll(courseId: string) {
    if (!authUser?.id) {
      toast("Sign in to enroll", "danger");
      return;
    }
    if (busyRef.current.has(courseId)) return;
    busyRef.current.add(courseId);
    const res = await enrollInCourseResult(authUser.id, courseId).finally(() =>
      busyRef.current.delete(courseId),
    );
    if (!res.ok) {
      toast(res.error, "danger");
      return;
    }
    /* markEnrolled, not toggleEnroll: toggleEnroll flips the flag and writes
       again, so a course already true in the store was un-enrolled (its row
       deleted) straight after a successful insert. */
    markEnrolled(courseId);
    setEnrolledIds((ids) => (ids.includes(courseId) ? ids : [...ids, courseId]));
    toast(res.already ? "You're already enrolled — open the course to continue" : "Enrolled — open course to start learning!", "success");
  }

  async function onToggleWishlist(courseId: string) {
    if (!authUser?.id) {
      toast("Sign in to save courses", "danger");
      return;
    }
    if (busyRef.current.has("w:" + courseId)) return;
    busyRef.current.add("w:" + courseId);
    const next = await toggleCourseWishlist(authUser.id, courseId).finally(() =>
      busyRef.current.delete("w:" + courseId),
    );
    setWishlistIds((prev) =>
      next ? [...prev, courseId] : prev.filter((id) => id !== courseId),
    );
    toast(
      next ? "Saved to your wishlist" : "Removed from wishlist",
      next ? "success" : "info",
    );
  }

  const isFiltering = !!query.trim() || category !== "All" || levelFilter !== "All";

  if (loading) {
    return (
      <div className="space-y-6" aria-hidden>
        <Skeleton className="h-64 w-full rounded-3xl sm:h-80" />
        <div className="flex gap-3">
          <Skeleton className="h-10 w-28 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-full" />
        </div>
        <SkeletonGrid className="lg:grid-cols-3" />
      </div>
    );
  }

  return (
    <div className="ub-lms space-y-6">
      <AccessEndedNotice />
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/25 bg-danger/5 px-4 py-3"
        >
          <p className="text-[13px] font-semibold text-ink">
            Your learning hub could not load. Check your connection.
          </p>
          <button
            type="button"
            className={btn("soft", "sm")}
            onClick={() => setRetry((n) => n + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {/* ── Subnav Tabs (TagMango & Udemy Inspired) ─────────────────────────── */}
      <div className="ub-lms-subnav sticky top-[calc(var(--topbar-h,3.5rem)+0.25rem)] z-20 -mx-1 px-1">
        <div className="flex flex-col gap-2.5 rounded-2xl border border-line/80 bg-card/90 px-3 py-2.5 shadow-soft backdrop-blur-xl sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-learn/15 text-learn shadow-xs">
              <GraduationCap className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-black tracking-tight text-ink">
                Masterclasses & Courses
              </p>
              <p className="hidden text-[11px] font-medium text-ink-3 sm:block">
                Curated founder guides, video masterclasses and certificates
              </p>
            </div>
          </div>

          {/* Centred with auto margins, not justify-center: a centred row that
              overflows clips its first tab off the left edge ("…cover"). */}
          <ScrollChips
            as="nav"
            activeKey={tab}
            className="-mx-1 w-full gap-1 px-1 sm:mx-0 sm:w-auto sm:flex-1 sm:px-0 sm:[&>:first-child]:ml-auto sm:[&>:last-child]:mr-auto"
            aria-label="Learning sections"
          >
            {(
              [
                { id: "catalog" as const, label: "Discover", badge: 0 },
                { id: "mine" as const, label: "My Learning", badge: mine.length },
                { id: "wishlist" as const, label: "Saved", badge: wishlistCourses.length },
                {
                  id: "certificates" as const,
                  label: "Achievements",
                  badge: certificates.length,
                },
              ] as const
            ).map((t) => {
              const active = tab === t.id || (t.id === "certificates" && tab === "board");
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectTab(t.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-bold transition",
                    active
                      ? "bg-learn text-white shadow-soft"
                      : "text-ink-2 hover:bg-card-2 hover:text-ink",
                  )}
                >
                  <span>{t.label}</span>
                  {t.badge > 0 && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums",
                        active ? "bg-white/25 text-white" : "bg-card-2 text-ink-3",
                      )}
                    >
                      {t.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </ScrollChips>
        </div>
      </div>

      {/* ── DISCOVER TAB (OTT Platform + Udemy + TagMango) ─────────────────── */}
      {tab === "catalog" && (
        <div className="space-y-8">
          {/* 1. OTT Cinematic Billboard Hero (When not in search/filter mode) */}
          {!isFiltering && featured && (
            <HeroBillboard
              course={featured}
              isEnrolled={enrolledSet.has(featured.id)}
              progress={progressMap[featured.id] ?? null}
              isWishlisted={wishlistSet.has(featured.id)}
              onEnroll={() => void enroll(featured.id)}
              onToggleWishlist={() => void onToggleWishlist(featured.id)}
            />
          )}

          {/* 2. Search & Udemy-Style Filter Bar */}
          <div className="rounded-2xl border border-line bg-card p-4 shadow-soft space-y-3.5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search courses"
                  placeholder="Search masterclasses, mentors, topics (e.g. Marketing, AI, Finance)…"
                  className="w-full rounded-xl border border-line bg-card-2 py-2.5 pr-9 pl-10 text-[13.5px] font-medium text-ink shadow-xs outline-none transition placeholder:text-ink-3 focus:border-learn/50 focus:ring-3 focus:ring-learn/15"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-3 hover:text-ink"
                    aria-label="Clear search"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>

              {/* Difficulty Level Filter */}
              <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                <span className="text-[11px] font-bold text-ink-3 uppercase tracking-wider shrink-0 mr-1">
                  Level:
                </span>
                {(["All", "Beginner", "Intermediate", "Advanced"] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition shrink-0",
                      levelFilter === lvl
                        ? "bg-learn/15 text-learn border border-learn/30"
                        : "bg-card-2 text-ink-2 hover:bg-line/40 border border-transparent",
                    )}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Category Pills with counts */}
            <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((cat) => {
                const count =
                  cat === "All"
                    ? courses.length
                    : courses.filter((c) => (c.category || "").trim() === cat).length;
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition",
                      active
                        ? "border-learn bg-learn text-white shadow-soft"
                        : "border-line bg-card-2 text-ink-2 hover:border-line-strong hover:bg-card",
                    )}
                  >
                    <span>{cat}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                        active ? "bg-white/20 text-white" : "bg-line/60 text-ink-3",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Continue Watching Rail (OTT Keep Watching) */}
          {!isFiltering && continuing.length > 0 && (
            <RailSection
              title="Continue Watching"
              sub="Pick up your masterclasses right where you stopped"
            >
              {continuing.map((c) => (
                <ContinueCard
                  key={c.id}
                  course={c}
                  progress={progressMap[c.id] ?? null}
                />
              ))}
            </RailSection>
          )}

          {/* 4. OTT Curated Binge Rails (Default view) */}
          {!isFiltering && (
            <div className="space-y-9">
              {/* Trending Masterclasses */}
              {courses.length > 0 && (
                <RailSection
                  title="Trending Masterclasses"
                  icon={Flame}
                  sub="Most engaged courses this week by founders & creators"
                >
                  {[...courses]
                    .sort((a, b) => (b.learnerCount || 0) - (a.learnerCount || 0))
                    .map((c) => (
                      <div key={c.id} className="w-[18.5rem] shrink-0">
                        <CourseCard
                          course={c}
                          enrolled={enrolledSet.has(c.id)}
                          progress={progressMap[c.id] ?? null}
                          wishlisted={wishlistSet.has(c.id)}
                          onEnroll={() => void enroll(c.id)}
                          onToggleWishlist={() => void onToggleWishlist(c.id)}
                          courseLocked={courseLocked}
                        />
                      </div>
                    ))}
                </RailSection>
              )}

              {/* Category-by-Category OTT Rails */}
              {collections.map((group) => (
                <RailSection
                  key={group.name}
                  title={group.name}
                  sub={`Deep dives and practical frameworks in ${group.name.toLowerCase()}`}
                  count={group.courses.length}
                  onSeeAll={() => {
                    setCategory(group.name);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  {group.courses.map((c) => (
                    <div key={c.id} className="w-[18.5rem] shrink-0">
                      <CourseCard
                        course={c}
                        enrolled={enrolledSet.has(c.id)}
                        progress={progressMap[c.id] ?? null}
                        wishlisted={wishlistSet.has(c.id)}
                        onEnroll={() => void enroll(c.id)}
                        onToggleWishlist={() => void onToggleWishlist(c.id)}
                        courseLocked={courseLocked}
                      />
                    </div>
                  ))}
                </RailSection>
              ))}

              {courses.length === 0 && (
                <EmptyState
                  icon={BookOpen}
                  title="Courses are on the way"
                  description="New masterclasses will appear here once published."
                />
              )}
            </div>
          )}

          {/* 5. Filtered / Searched Grid (Udemy Style catalog) */}
          {isFiltering && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-[1.2rem] font-black tracking-tight text-ink">
                    Course Catalog
                  </h2>
                  <p className="text-[12px] font-medium text-ink-3">
                    Found {filtered.length} masterclass
                    {filtered.length === 1 ? "" : "es"}{" "}
                    {category !== "All" ? `in "${category}"` : ""}{" "}
                    {levelFilter !== "All" ? `· ${levelFilter} level` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setCategory("All");
                    setLevelFilter("All");
                  }}
                  className="text-[12px] font-bold text-learn hover:underline"
                >
                  Reset all filters
                </button>
              </div>

              {filtered.length === 0 ? (
                <EmptyState
                  icon={GraduationCap}
                  title="No courses matched your filters"
                  description="Try adjusting your keywords or clearing category filters to find what you need."
                  action={
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => {
                        setQuery("");
                        setCategory("All");
                        setLevelFilter("All");
                      }}
                    >
                      Browse all courses
                    </button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filtered.map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      enrolled={enrolledSet.has(c.id)}
                      progress={progressMap[c.id] ?? null}
                      wishlisted={wishlistSet.has(c.id)}
                      onEnroll={() => void enroll(c.id)}
                      onToggleWishlist={() => void onToggleWishlist(c.id)}
                      courseLocked={courseLocked}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* ── MY LEARNING TAB ──────────────────────────────────────────────── */}
      {tab === "mine" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div>
              <h2 className="text-[1.25rem] font-black tracking-tight text-ink">
                My Learning
              </h2>
              <p className="text-[12px] font-medium text-ink-3">
                {mine.length} enrolled course{mine.length === 1 ? "" : "s"} · Continue
                your momentum
              </p>
            </div>

            {mine.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-xl border border-line bg-card p-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "in_progress", label: "In Progress" },
                    { id: "completed", label: "Completed" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMineFilter(f.id)}
                    className={cn(
                      "rounded-lg px-3 py-1 text-[12px] font-bold transition",
                      mineFilter === f.id
                        ? "bg-learn text-white shadow-soft"
                        : "text-ink-3 hover:text-ink",
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {mine.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No courses enrolled yet"
              description="Explore the course library and enroll in your first masterclass to start learning."
              action={
                <button
                  type="button"
                  className={btn("primary", "sm")}
                  onClick={() => setTab("catalog")}
                >
                  Browse masterclasses
                </button>
              }
            />
          ) : filteredMine.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={`No ${mineFilter.replace("_", " ")} courses`}
              description="No courses match the selected status filter."
              action={
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => setMineFilter("all")}
                >
                  Show all enrolled
                </button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredMine.map((c) => (
                <CourseCard
                  key={c.id}
                  course={c}
                  enrolled={true}
                  progress={progressMap[c.id] ?? null}
                  wishlisted={wishlistSet.has(c.id)}
                  onEnroll={() => void enroll(c.id)}
                  onToggleWishlist={() => void onToggleWishlist(c.id)}
                  courseLocked={courseLocked}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── WISHLIST TAB ─────────────────────────────────────────────────── */}
      {tab === "wishlist" && (
        <div className="space-y-5">
          <div className="border-b border-line pb-4">
            <h2 className="text-[1.25rem] font-black tracking-tight text-ink">
              Saved Masterclasses
            </h2>
            <p className="text-[12px] font-medium text-ink-3">
              {wishlistCourses.length} saved course
              {wishlistCourses.length === 1 ? "" : "s"} to learn next
            </p>
          </div>

          {wishlistCourses.length === 0 ? (
            <EmptyState
              icon={Heart}
              title="Your wishlist is empty"
              description="Tap the heart icon on any masterclass card to save it for later review."
              action={
                <button
                  type="button"
                  className={btn("primary", "sm")}
                  onClick={() => setTab("catalog")}
                >
                  Explore library
                </button>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {wishlistCourses.map((c) => (
                <CourseCard
                  key={c.id}
                  course={c}
                  enrolled={enrolledSet.has(c.id)}
                  progress={progressMap[c.id] ?? null}
                  wishlisted={true}
                  onEnroll={() => void enroll(c.id)}
                  onToggleWishlist={() => void onToggleWishlist(c.id)}
                  courseLocked={courseLocked}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── ACHIEVEMENTS & LEADERBOARD TAB ───────────────────────────────── */}
      {(tab === "certificates" || tab === "board") && (
        <div className="space-y-6">
          {/* Gamification summary pill bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-gradient-to-r from-card via-card-2 to-card p-4 shadow-soft">
            <div>
              <h2 className="text-[1.2rem] font-black text-ink">
                Learning Achievements
              </h2>
              <p className="text-[12px] font-medium text-ink-3">
                Track your certificates, daily streaks, and platform rankings
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-1.5">
                <Flame className="size-4 text-orange-500" />
                <span className="text-[13px] font-black text-ink">
                  {shown.streak} day streak
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-1.5">
                <Zap className="size-4 text-amber-500" />
                <span className="text-[13px] font-black text-ink">
                  {shown.points} LMS pts
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-line bg-card px-3 py-1.5">
                <CheckCircle2 className="size-4 text-emerald-500" />
                <span className="text-[13px] font-black text-ink">
                  {shown.lessonsCompleted} completed
                </span>
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab("certificates")}
              className={cn(
                "rounded-xl border px-4 py-2 text-[13px] font-bold transition",
                tab === "certificates"
                  ? "border-learn bg-learn/10 text-learn"
                  : "border-line bg-card text-ink-3 hover:text-ink",
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="size-4" aria-hidden />
                Earned Certificates ({certificates.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("board")}
              className={cn(
                "rounded-xl border px-4 py-2 text-[13px] font-bold transition",
                tab === "board"
                  ? "border-learn bg-learn/10 text-learn"
                  : "border-line bg-card text-ink-3 hover:text-ink",
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <Award className="size-4" aria-hidden />
                LMS Leaderboard
              </span>
            </button>
          </div>

          {tab === "certificates" && (
            <div>
              {certificates.length === 0 ? (
                <EmptyState
                  icon={Award}
                  title="No certificates earned yet"
                  description="Complete 100% of lessons in any masterclass to earn your verified credential."
                  action={
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => setTab("mine")}
                    >
                      Continue learning
                    </button>
                  }
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {certificates.map((cert) => (
                    <CertificateCard key={cert.id} cert={cert} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "board" && (
            <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
              <LearningLeaderboard limit={25} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   OTT BILLBOARD HERO (Netflix / Hotstar Spotlight)
─────────────────────────────────────────────────────────────────────────── */
function HeroBillboard({
  course,
  isEnrolled,
  progress,
  isWishlisted,
  onEnroll,
  onToggleWishlist,
}: {
  course: CourseShell;
  isEnrolled: boolean;
  progress: CourseProgressSummary | null;
  isWishlisted: boolean;
  onEnroll: () => void;
  onToggleWishlist: () => void;
}) {
  const pct = Math.min(100, Math.max(0, progress?.pct ?? 0));
  const destination = isEnrolled
    ? `/course/${course.slug}?watch=1`
    : `/course/${course.slug}`;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-learn/25 bg-gradient-to-br from-[#0e2a47] via-[#14406E] to-[#1e3a5f] text-white shadow-lift transition">
      {/* Cinematic Ambient Glows */}
      <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-blue-400/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/4 size-80 rounded-full bg-indigo-500/20 blur-3xl" />

      {/* Cover Background Image blended with rich luminous gradients */}
      {course.coverUrl ? (
        <div
          className="absolute inset-0 bg-cover bg-center transition-transform duration-700 hover:scale-101"
          style={{
            backgroundImage: `linear-gradient(to right, rgba(14, 42, 71, 0.95) 0%, rgba(20, 64, 110, 0.75) 50%, rgba(14, 42, 71, 0.35) 100%), url(${course.coverUrl})`,
          }}
        />
      ) : null}
      <div className="absolute inset-0 bg-gradient-to-t from-[#0e2a47]/90 via-[#14406E]/40 to-transparent sm:bg-gradient-to-r sm:from-[#0e2a47]/95 sm:via-[#14406E]/70 sm:to-transparent" />

      {/* Hero Content */}
      <div className="relative z-10 flex flex-col justify-end p-6 sm:max-w-2xl sm:p-9 lg:p-11">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-white shadow-soft">
            <Sparkles className="size-3" /> Masterclass Spotlight
          </span>
          <span className="rounded-full bg-white/20 border border-white/25 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-md">
            {course.category || "Business Growth"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 border border-amber-300/30 px-2.5 py-0.5 text-[11px] font-black text-amber-200 backdrop-blur-md">
            <StarFilled className="size-3 text-amber-300" /> 4.9 Rating
          </span>
        </div>

        <h1 className="text-2xl font-black leading-tight tracking-tight text-white sm:text-3xl lg:text-4xl drop-shadow-xs">
          {course.title}
        </h1>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-white/90 sm:text-base">
          {course.description ||
            "Master essential business strategies, framework execution, and creator growth with this masterclass."}
        </p>

        {/* Mentor & Metadata Strip */}
        <div className="mt-3.5 flex flex-wrap items-center gap-3 text-xs font-semibold text-white/85">
          <div className="flex items-center gap-2">
            <Avatar name={course.mentorName} size={28} />
            <span className="font-bold text-white">{course.mentorName}</span>
          </div>
          <span className="text-white/40">•</span>
          <span className="flex items-center gap-1">
            <Clock className="size-3.5 text-blue-200" />
            {course.duration || "Self-paced"}
          </span>
          <span className="text-white/40">•</span>
          <span className="flex items-center gap-1">
            <Users className="size-3.5 text-blue-200" />
            {course.learnerCount || 0} learners
          </span>
          <span className="text-white/40">•</span>
          <span className="rounded bg-white/20 border border-white/25 px-2 py-0.5 text-[10px] font-extrabold uppercase text-white">
            {course.level || "All levels"}
          </span>
        </div>

        {/* In-progress bar if enrolled */}
        {isEnrolled && pct > 0 && (
          <div className="mt-4 w-full max-w-sm space-y-1">
            <div className="flex justify-between text-[11px] font-bold text-white/90">
              <span>Your progress</span>
              <span className="tabular-nums text-amber-300 font-black">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {/* CTA Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            href={destination}
            className={cn(
              btn("primary", "md"),
              "gap-2 px-6 shadow-lift text-sm font-black transition hover:scale-102 bg-white text-[#14406E] hover:bg-white/95",
            )}
          >
            <Play className="size-4 fill-current text-[#14406E]" />
            {isEnrolled
              ? pct >= 100
                ? "Review Course"
                : pct > 0
                  ? "Resume Masterclass"
                  : "Start Watching"
              : "Start Masterclass"}
          </Link>

          {!isEnrolled && (
            <button
              type="button"
              onClick={onEnroll}
              className={cn(
                btn("soft", "md"),
                "border border-white/30 bg-white/15 text-white hover:bg-white/25 font-bold",
              )}
            >
              Enroll · Bonus
            </button>
          )}

          <button
            type="button"
            onClick={onToggleWishlist}
            aria-label={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
            className={cn(
              "grid size-10 place-items-center rounded-xl border backdrop-blur-md transition",
              isWishlisted
                ? "border-rose-400 bg-rose-500/30 text-rose-300"
                : "border-white/25 bg-white/15 text-white hover:bg-white/25",
            )}
            title={isWishlisted ? "Saved in wishlist" : "Save to wishlist"}
          >
            {isWishlisted ? <HeartFilled className="size-4" /> : <Heart className="size-4" />}
          </button>

          <Link
            href={`/course/${course.slug}`}
            className="text-xs font-bold text-white/90 hover:text-white underline underline-offset-4 ml-1"
          >
            Course Details →
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   OTT RAIL SECTION (Smooth Horizontal Carousels)
─────────────────────────────────────────────────────────────────────────── */
function RailSection({
  title,
  icon: Icon,
  sub,
  count,
  onSeeAll,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  sub?: string;
  /** Cards in the rail. A short rail (fewer than 3) hides the scroll arrows
      and ends in a "browse" tile, so one card is never followed by a dead
      band of whitespace. */
  count?: number;
  onSeeAll?: () => void;
  children: React.ReactNode;
}) {
  const short = count !== undefined && count < 3;
  const railRef = useRef<HTMLDivElement>(null);

  const scrollRail = (offset: number) => {
    railRef.current?.scrollBy({ left: offset, behavior: "smooth" });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[1.15rem] font-black tracking-tight text-ink sm:text-[1.25rem]">
            {Icon ? <Icon className="size-5 shrink-0 text-learn" aria-hidden /> : null}
            {title}
          </h2>
          {sub ? <p className="mt-0.5 text-[12px] font-medium text-ink-3">{sub}</p> : null}
        </div>

        <div className={cn("hidden items-center gap-1.5", !short && "sm:flex")}>
          <button
            type="button"
            onClick={() => scrollRail(-340)}
            className="grid size-8 place-items-center rounded-full border border-line bg-card text-ink-2 shadow-xs transition hover:bg-card-2 hover:text-ink"
            aria-label="Scroll left"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollRail(340)}
            className="grid size-8 place-items-center rounded-full border border-line bg-card text-ink-2 shadow-xs transition hover:bg-card-2 hover:text-ink"
            aria-label="Scroll right"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>

      <div
        ref={railRef}
        className="flex gap-4 overflow-x-auto pb-3 pt-1 scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
        {short && onSeeAll ? (
          <button
            type="button"
            onClick={onSeeAll}
            className="flex w-[18.5rem] shrink-0 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card-2/60 p-6 text-center transition hover:border-learn/40 hover:bg-card-2"
          >
            <span className="grid size-11 place-items-center rounded-full bg-learn/10 text-learn">
              <BookOpen className="size-5" />
            </span>
            <span className="text-[13.5px] font-black text-ink">More courses coming</span>
            <span className="text-[11.5px] font-medium text-ink-3">
              Explore the full library while this collection grows
            </span>
            <span className="mt-1 flex items-center gap-0.5 text-[12px] font-bold text-learn">
              Browse categories <ChevronRight className="size-3.5" />
            </span>
          </button>
        ) : null}
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   CONTINUE WATCHING CARD (OTT Style)
─────────────────────────────────────────────────────────────────────────── */
function ContinueCard({
  course,
  progress,
}: {
  course: CourseShell;
  progress: CourseProgressSummary | null;
}) {
  const pct = Math.min(100, Math.max(0, progress?.pct ?? 0));
  const done = progress?.completedCount ?? 0;
  const total = progress?.totalLessons ?? 0;
  const label =
    pct >= 100
      ? "Completed"
      : pct > 0
        ? `${pct}% done · ${done}/${total} lessons`
        : "Start lesson";

  return (
    <Link
      href={`/course/${course.slug}?watch=1`}
      className="group relative w-[17.5rem] shrink-0 overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition duration-300 hover:-translate-y-1 hover:border-learn/40 hover:shadow-lift"
    >
      <div
        className="relative h-32 bg-card-2"
        style={
          course.coverUrl
            ? {
                backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.8) 0%, transparent 60%), url(${course.coverUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {!course.coverUrl && (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-learn/20 via-brand/10 to-card-2">
            <GraduationCap className="size-9 text-learn/30" />
          </div>
        )}

        {/* Play Icon Reveal */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
          <span className="flex size-11 items-center justify-center rounded-full bg-learn text-white shadow-soft transition transform group-hover:scale-110">
            <Play className="size-5 fill-current ml-0.5" />
          </span>
        </div>

        <span className="absolute top-2.5 left-2.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
          {course.category || "Course"}
        </span>

        <span className="absolute bottom-2 right-2 rounded-full bg-learn px-2 py-0.5 text-[10px] font-black text-white shadow-xs">
          {pct}%
        </span>
      </div>

      <div className="p-3.5 space-y-2">
        <div>
          <p className="line-clamp-1 text-[13.5px] font-black text-ink group-hover:text-learn transition">
            {course.title}
          </p>
          <p className="mt-0.5 text-[11.5px] font-medium text-ink-3">
            {course.mentorName}
          </p>
        </div>

        {/* Animated Progress Bar */}
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-learn transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-bold">
          <span className="text-ink-3">{label}</span>
          <span className="text-learn flex items-center gap-0.5 group-hover:underline">
            Resume <ChevronRight className="size-3" />
          </span>
        </div>
      </div>
    </Link>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   UNIFIED COURSE CARD (UDEMY + TAGMANGO STYLE)
─────────────────────────────────────────────────────────────────────────── */
export function CourseCard({
  course,
  enrolled,
  progress,
  wishlisted,
  onEnroll,
  onToggleWishlist,
  courseLocked,
}: {
  course: CourseShell;
  enrolled: boolean;
  progress: CourseProgressSummary | null;
  wishlisted: boolean;
  onEnroll: () => void;
  onToggleWishlist: () => void;
  courseLocked: (course: CourseShell) => boolean;
}) {
  const storeShape = toStoreCourse(course);
  const pct = Math.min(100, Math.max(0, progress?.pct ?? 0));
  /* Only a course they are NOT in can be locked. An enrolled course outside
     the member's level is a deliberate staff grant, not something to offer
     them a "request access" button for. */
  const isLocked = !enrolled && courseLocked(course);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition duration-300 hover:-translate-y-1 hover:border-learn/40 hover:shadow-lift">
      {/* 16:9 Thumbnail Stage */}
      <div className="relative aspect-video w-full overflow-hidden bg-card-2">
        <Link href={`/course/${course.slug}`} className="block size-full">
          <div
            className="size-full transition-transform duration-500 group-hover:scale-103"
            style={
              course.coverUrl
                ? {
                    backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 60%), url(${course.coverUrl})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : undefined
            }
          />
          {!course.coverUrl && (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-learn/15 via-brand/10 to-card-2">
              <GraduationCap className="size-10 text-learn/25" />
            </div>
          )}

          {/* Hover Play Button Overlay */}
          <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <span className="flex size-11 items-center justify-center rounded-full bg-learn text-white shadow-soft transition transform group-hover:scale-110">
              <Play className="size-5 fill-current ml-0.5" />
            </span>
          </div>
        </Link>

        {/* Wishlist Heart */}
        <button
          type="button"
          onClick={onToggleWishlist}
          aria-label={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
          className={cn(
            "absolute top-2.5 right-2.5 z-10 grid size-8 place-items-center rounded-full backdrop-blur-md transition shadow-soft",
            wishlisted
              ? "bg-rose-500 text-white"
              : "bg-black/40 text-white hover:bg-black/60",
          )}
          title={wishlisted ? "Saved" : "Save"}
        >
          {wishlisted ? <HeartFilled className="size-3.5" /> : <Heart className="size-3.5" />}
        </button>

        {/* Bottom Badges on Image */}
        <div className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center justify-between text-[10.5px]">
          <span className="rounded bg-black/60 px-1.5 py-0.5 font-bold text-white backdrop-blur-md">
            {course.level || "All levels"}
          </span>
          <span className="rounded bg-white/95 px-2 py-0.5 font-black text-ink shadow-soft">
            {course.isFree ? "Bonus" : storeShape.price}
          </span>
        </div>
      </div>

      {/* Course Details (Udemy & TagMango) */}
      <div className="flex flex-1 flex-col p-4 space-y-2.5">
        {/* Category / enrolled chips sit below the thumbnail: uploaded covers
            carry their own title artwork, and an overlaid chip covered it. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-learn">
            {course.category || "Course"}
          </span>
          <SpecialProgrammeBadge course={course} />
          {enrolled && (
            <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
              Enrolled
            </span>
          )}
        </div>
        <Link href={`/course/${course.slug}`}>
          <h3 className="line-clamp-2 text-[14.5px] font-extrabold leading-snug tracking-tight text-ink transition group-hover:text-learn">
            {course.title}
          </h3>
        </Link>

        {/* Mentor Row */}
        <div className="flex items-center gap-2 text-[12px] text-ink-3">
          <Avatar name={course.mentorName} size={20} />
          <span className="truncate font-semibold text-ink-2">{course.mentorName}</span>
        </div>

        {/* Star Rating & Learners */}
        <div className="flex items-center gap-2 text-[11.5px]">
          <span className="flex items-center gap-1 font-extrabold text-amber-500">
            <StarFilled className="size-3.5 text-amber-500" />
            4.9
          </span>
          <span className="text-ink-3">
            ({course.learnerCount || 120} learners)
          </span>
          {course.duration && (
            <>
              <span className="text-ink-3">•</span>
              <span className="text-ink-3 flex items-center gap-0.5 font-medium">
                <Clock className="size-3" /> {course.duration}
              </span>
            </>
          )}
        </div>

        {/* In-Progress Bar if enrolled */}
        {enrolled && pct > 0 && (
          <div className="pt-1">
            <div className="mb-1 flex justify-between text-[10px] font-bold text-ink-3">
              <span>Progress</span>
              <span className="tabular-nums text-learn">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-learn transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Action Button */}
        <div className="mt-auto pt-2 flex items-center gap-2">
          <Link
            href={`/course/${course.slug}${enrolled ? "?watch=1" : ""}`}
            className={cn(btn("primary", "sm", "flex-1"), "gap-1.5 font-bold")}
          >
            <Play className="size-3.5 fill-current" />
            {enrolled
              ? pct >= 100
                ? "Review"
                : pct > 0
                  ? "Continue"
                  : "Start Course"
              : "View Course"}
          </Link>

          {!enrolled &&
            (isLocked ? (
              // Not for sale — course access is set per account.
              <a
                href="mailto:info@uniklife.com?subject=Course%20access"
                className={btn("outline", "sm")}
              >
                Request access
              </a>
            ) : (
              <button
                type="button"
                className={btn("outline", "sm")}
                onClick={onEnroll}
              >
                Enroll
              </button>
            ))}
        </div>
      </div>
    </article>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   CERTIFICATE CARD
─────────────────────────────────────────────────────────────────────────── */
function CertificateCard({ cert }: { cert: LmsCertificate }) {
  const issued = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-card to-card shadow-soft">
      <div className="relative h-28 overflow-hidden bg-card-2">
        {cert.coverUrl ? (
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${cert.coverUrl})` }}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-learn/20 to-card-2" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card/90 to-transparent" />
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
          <Award className="size-3" /> Official Certificate
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="line-clamp-2 text-[14px] font-extrabold text-ink">
          {cert.courseTitle}
        </p>
        <p className="mt-1 text-[11px] text-ink-3">Issued {issued}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="rounded-lg bg-card-2 px-2 py-1 font-mono text-[11px] text-ink-2">
            {cert.verifyCode}
          </span>
          {cert.courseSlug && (
            <Link
              href={`/course/${cert.courseSlug}`}
              className={cn(btn("soft", "sm"))}
            >
              Open course
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
