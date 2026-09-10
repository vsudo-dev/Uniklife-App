"use client";

import { Skeleton, SkeletonGrid } from "@/components/ui/skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Flame,
  GraduationCap,
  Heart,
  Loader2,
  Play,
  Search,
  Users,
  Zap,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Chip } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { LearningLeaderboard } from "@/components/learning/learning-leaderboard";
import {
  enrollInCourse,
  fetchMyCertificates,
  fetchMyLearningScore,
  fetchPublishedCourses,
  fetchUserEnrollments,
  fetchWishlistCourseIds,
  toggleCourseWishlist,
  toStoreCourse,
  planMeetsCourse,
  coursePlanLabel,
  type CoursePlan,
  type LmsCertificate,
  type LmsCourse,
  type MyLearningScore,
} from "@/lib/lms";
import { useEntitlements } from "@/lib/entitlements";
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
import { toast, toggleEnroll, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type CourseShell = Omit<LmsCourse, "modules" | "resources">;

type HubTab = "home" | "catalog" | "mine" | "wishlist" | "certificates" | "board";

/**
 * TagMango-style Learning hub (desktop-first).
 * Structure: sticky subnav · continue strip · category pills · featured hero ·
 * course library grid · compact progress rail on xl.
 */
export function LearningScreen() {
  const authUser = useStore((s) => s.authUser);
  /** Cumulative plan gate for course cards — see planMeetsCourse. */
  const { plan } = useEntitlements();
  const courseLocked = (minPlan?: CoursePlan) =>
    !!minPlan && !planMeetsCourse(plan, minPlan);
  const enrolledMap = useStore((s) => s.enrolled);
  const [courses, setCourses] = useState<CourseShell[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<LearningStats>(() => loadLearningStats());
  /** Authoritative, DB-derived score; local stats are only a pre-hydration hint. */
  const [serverScore, setServerScore] = useState<MyLearningScore | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, CourseProgressSummary>>({});
  const [tab, setTab] = useState<HubTab>("mine");
  /* A failed load used to render as an empty hub, which reads as "you have no
     courses" rather than "this did not load". */
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [certificates, setCertificates] = useState<LmsCertificate[]>([]);
  const pts = learningPointsBreakdown();

  // Deep-link: /learning?tab=certificates (from the course-complete banner).
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "certificates" || t === "wishlist" || t === "mine" || t === "catalog" || t === "board") {
      setTab(t as HubTab);
    }
  }, []);

  /* Show the server score once it lands; fall back to local so the numbers
     aren't blank on first paint. */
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
        setCourses(list);
        if (authUser?.id) {
          // Server score is authoritative (derived from lesson_views).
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
        // Without this the hub sat on "Loading Learning…" forever if any
        // fetch rejected.
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, retry]);

  // Live updates when lessons complete / watch progress changes / tab focus
  useEffect(() => {
    const pullScore = () => {
      if (!authUser?.id) return;
      void fetchMyLearningScore(authUser.id).then((s) => s && setServerScore(s));
    };
    const onStats = () => {
      setStats(loadLearningStats());
      pullScore(); // completion just wrote lesson_views → score recomputed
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
      else if (c.level?.trim()) set.add(c.level.trim());
    }
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [courses]);

  const featured = useMemo(() => {
    const list = [...courses];
    list.sort((a, b) => (b.learnerCount || 0) - (a.learnerCount || 0));
    return list[0] ?? null;
  }, [courses]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return courses.filter((c) => {
      if (category !== "All") {
        const cat = (c.category || c.level || "").trim();
        if (cat !== category) return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.mentorName.toLowerCase().includes(q) ||
        (c.description || "").toLowerCase().includes(q) ||
        (c.category || "").toLowerCase().includes(q)
      );
    });
  }, [courses, query, category]);

  const popular = useMemo(() => {
    return [...filtered]
      .sort((a, b) => (b.learnerCount || 0) - (a.learnerCount || 0))
      .slice(0, 8);
  }, [filtered]);

  /* One write per tap. Both actions fire from cards that carry no disabled
     state, so the guard lives here rather than on every call site — a slow
     network otherwise made every extra tap another enrollment write. */
  const busyRef = useRef<Set<string>>(new Set());

  async function enroll(courseId: string) {
    if (!authUser?.id) {
      toast("Sign in to enroll", "danger");
      return;
    }
    if (busyRef.current.has(courseId)) return;
    busyRef.current.add(courseId);
    const ok = await enrollInCourse(authUser.id, courseId).finally(() =>
      busyRef.current.delete(courseId),
    );
    if (!ok) {
      toast("Enrollment failed — check connection", "danger");
      return;
    }
    toggleEnroll(courseId);
    setEnrolledIds((ids) => (ids.includes(courseId) ? ids : [...ids, courseId]));
    toast("Enrolled — open the course to start", "success");
  }

  async function onToggleWishlist(courseId: string) {
    if (!authUser?.id) {
      toast("Sign in to save courses", "danger");
      return;
    }
    if (busyRef.current.has("w:" + courseId)) return;
    busyRef.current.add("w:" + courseId);
    const next = await toggleCourseWishlist(authUser.id, courseId).finally(() => busyRef.current.delete("w:" + courseId));
    setWishlistIds((prev) => (next ? [...prev, courseId] : prev.filter((id) => id !== courseId)));
    toast(next ? "Saved to wishlist" : "Removed from wishlist", next ? "success" : "info");
  }

  if (loading) {
    /* The shape of the page, not a spinner in a void — hero, then the course
       grid, so nothing jumps when the data lands. */
    return (
      <div className="space-y-5" aria-hidden>
        <Skeleton className="h-44 w-full rounded-2xl" />
        <SkeletonGrid className="lg:grid-cols-3" />
      </div>
    );
  }

  return (
    <div className="ub-lms space-y-5 sm:space-y-6">
      {/* An empty hub after a failed fetch reads as "you have no courses",
          which is a lie, and leaves nothing to do about it. Say what happened
          and offer the one action that helps. */}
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

      {/* ── Sticky TagMango-style subnav ─────────────────────────── */}
      <div className="ub-lms-subnav sticky top-[calc(var(--topbar-h,3.5rem)+0.25rem)] z-20 -mx-1 px-1">
        <div className="flex flex-col gap-2.5 rounded-2xl border border-line/80 bg-card/90 px-3 py-2.5 shadow-soft backdrop-blur-xl sm:flex-row sm:flex-wrap sm:items-center sm:gap-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-learn/12 text-learn">
              <GraduationCap className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-extrabold tracking-tight text-ink">
                Learning
              </p>
              <p className="hidden text-[11px] font-medium text-ink-3 sm:block">
                Your courses, saved lessons and progress
              </p>
            </div>
          </div>

          <nav
            className="-mx-1 flex w-full justify-start gap-1 overflow-x-auto px-1 sm:mx-0 sm:w-auto sm:flex-1 sm:justify-center sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Learning sections"
          >
            {(
              [
                { id: "home" as const, label: "Home" },
                { id: "catalog" as const, label: "Browse" },
                { id: "mine" as const, label: "My learning" },
                { id: "wishlist" as const, label: "Saved" },
                { id: "certificates" as const, label: "Progress" },
                { id: "board" as const, label: "Leaders" },
              ] as const
            ).map((t) => {
              const badge =
                t.id === "mine"
                  ? mine.length
                  : t.id === "wishlist"
                    ? wishlistCourses.length
                    : t.id === "certificates"
                      ? certificates.length
                      : 0;
              return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition",
                  tab === t.id
                    ? "bg-learn text-white shadow-soft"
                    : "text-ink-2 hover:bg-card-2 hover:text-ink",
                )}
              >
                {t.label}
                {badge > 0 ? (
                  <span
                    className={cn(
                      "ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                      tab === t.id ? "bg-white/20" : "bg-card-2 text-ink-3",
                    )}
                  >
                    {badge}
                  </span>
                ) : null}
              </button>
              );
            })}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <div className="hidden items-center gap-1.5 rounded-full border border-learn/20 bg-learn/[0.06] px-2.5 py-1 text-[11px] font-bold text-learn sm:inline-flex">
              <Flame className="size-3.5 text-learn" />
              {shown.streak}d
              <span className="text-learn/30">·</span>
              <Zap className="size-3.5" />
              {shown.points} pts
            </div>
          </div>
        </div>
      </div>

      {/* ── Desktop: main + optional insight rail ───────────────── */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_17.5rem] xl:items-start">
        <div className="min-w-0 space-y-5 sm:space-y-6">
          {/* Search + categories */}
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search courses, mentors, skills…"
                className="ub-lms-search w-full rounded-2xl border border-line bg-card py-3 pr-4 pl-10 text-[14px] font-medium text-ink shadow-soft outline-none transition placeholder:text-ink-3 focus:border-learn/40 focus:ring-4 focus:ring-learn/10"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat);
                    if (tab === "home") setTab("catalog");
                  }}
                  className={cn(
                    "shrink-0 rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition",
                    category === cat
                      ? "border-line-strong bg-card-2 text-ink shadow-soft"
                      : "border-line bg-card text-ink-2 hover:border-line-strong hover:bg-card-2",
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* HOME */}
          {tab === "home" && (
            <>
              {/* Continue learning */}
              {mine.length > 0 && (
                <section className="space-y-3">
                  <SectionHead
                    title="Continue learning"
                    sub="Pick up where you left off"
                    action={
                      <button
                        type="button"
                        onClick={() => setTab("mine")}
                        className="inline-flex items-center gap-0.5 text-[12px] font-bold text-learn hover:underline"
                      >
                        See all <ChevronRight className="size-3.5" />
                      </button>
                    }
                  />
                  <div className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {mine.slice(0, 6).map((c) => (
                      <ContinueCard
                        key={c.id}
                        course={c}
                        progress={progressMap[c.id] ?? loadCourseProgress(authUser?.id, c.id)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Featured hero */}
              {featured && (
                <section className="ub-lms-hero relative overflow-hidden rounded-[1.35rem] border border-line shadow-lift">
                  <div
                    className="absolute inset-0 bg-card-2"
                    style={
                      featured.coverUrl
                        ? {
                            backgroundImage: `linear-gradient(105deg, rgb(15 23 42 / 0.92) 0%, rgb(15 23 42 / 0.55) 48%, rgb(15 23 42 / 0.25) 100%), url(${featured.coverUrl})`,
                            backgroundSize: "cover",
                            backgroundPosition: "center",
                          }
                        : undefined
                    }
                  />
                  {!featured.coverUrl && (
                    <div className="absolute inset-0 bg-gradient-to-br from-learn via-brand to-ai opacity-90" />
                  )}
                  <div className="relative grid gap-6 p-5 sm:grid-cols-[1.2fr_0.8fr] sm:p-7 lg:p-8">
                    <div className="min-w-0 text-white">
                      <Chip className="border-0 bg-white/15 font-bold text-white backdrop-blur-md">
                        Featured course
                      </Chip>
                      <h1 className="mt-3 max-w-xl text-[1.55rem] leading-[1.15] font-extrabold tracking-[-0.03em] sm:text-[1.85rem] lg:text-[2rem]">
                        {featured.title}
                      </h1>
                      <p className="mt-2 max-w-lg text-[13px] leading-relaxed text-white/80 sm:text-[14px]">
                        {featured.description ||
                          "A practical course for Uniklife operators and founders — watch, practice, earn points."}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-semibold text-white/85">
                        <span>{featured.mentorName}</span>
                        {featured.duration ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock3 className="size-3.5 opacity-80" /> {featured.duration}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center gap-1">
                          <Users className="size-3.5 opacity-80" /> {featured.learnerCount} learners
                        </span>
                        <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold">
                          {featured.isFree ? "Free" : `₹${featured.price}`}
                        </span>
                      </div>
                      <div className="mt-5 flex flex-wrap gap-2">
                        <Link
                          href={`/course/${featured.slug}`}
                          /*
                            The hero CTA sits on a learn → brand → ai gradient, so its
                            contrast must not depend on a utility class surviving
                            whatever else is on the page. Set inline, which no class or
                            descendant rule can outrank, with a ring so the white pill
                            still separates from a light stretch of the gradient.
                          */
                          style={{ backgroundColor: "#ffffff", color: "#0f172a" }}
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-[13.5px] font-bold shadow-md ring-1 ring-black/10 transition hover:opacity-95 active:scale-[0.97]"
                        >
                          <Play className="size-4" style={{ fill: "#0f172a", color: "#0f172a" }} />
                          {enrolledSet.has(featured.id) ? "Continue course" : "Start learning"}
                        </Link>
                        {!enrolledSet.has(featured.id) &&
                          (courseLocked(featured.minPlan) ? (
                            <Link
                              href="/pricing"
                              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-[13px] font-bold text-white backdrop-blur-md transition hover:bg-white/15"
                            >
                              Upgrade to {coursePlanLabel(featured.minPlan)}
                            </Link>
                          ) : (
                            <button
                              type="button"
                              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-[13px] font-bold text-white backdrop-blur-md transition hover:bg-white/15"
                              onClick={() => void enroll(featured.id)}
                            >
                              Enroll free access
                            </button>
                          ))}
                      </div>
                    </div>
                    <div className="hidden sm:flex sm:items-end sm:justify-end">
                      <div className="w-full max-w-[16rem] rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                        <p className="text-[11px] font-bold tracking-wide text-white/70 uppercase">
                          What you get
                        </p>
                        <ul className="mt-2.5 space-y-2 text-[12.5px] font-semibold text-white">
                          {[
                            "HD lesson player",
                            "Progress & streak points",
                            "Resources & downloads",
                            "Certificate on completion",
                          ].map((t) => (
                            <li key={t} className="flex items-start gap-2">
                              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                              {t}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Popular */}
              <section className="space-y-3">
                <SectionHead
                  title="Popular courses"
                  sub={`${courses.length} published on Uniklife`}
                  action={
                    <button
                      type="button"
                      onClick={() => setTab("catalog")}
                      className="inline-flex items-center gap-0.5 text-[12px] font-bold text-learn hover:underline"
                    >
                      Browse all <ChevronRight className="size-3.5" />
                    </button>
                  }
                />
                <CourseGrid
                  courses={popular.length ? popular : filtered}
                  enrolledIds={enrolledSet}
                  onEnroll={(id) => void enroll(id)}
                  courseLocked={courseLocked}
                  wishlistIds={wishlistSet}
                  onToggleWishlist={(id) => void onToggleWishlist(id)}
                />
              </section>
            </>
          )}

          {/* CATALOG */}
          {tab === "catalog" && (
            <section className="space-y-3">
              <SectionHead
                title="Course library"
                sub={
                  query || category !== "All"
                    ? `${filtered.length} match${filtered.length === 1 ? "" : "es"}`
                    : "All published courses"
                }
              />
              <CourseGrid
                courses={filtered}
                enrolledIds={enrolledSet}
                onEnroll={(id) => void enroll(id)}
                  courseLocked={courseLocked}
                wishlistIds={wishlistSet}
                onToggleWishlist={(id) => void onToggleWishlist(id)}
              />
            </section>
          )}

          {/* MY LEARNING */}
          {tab === "mine" && (
            <section className="space-y-3">
              <SectionHead
                title="My learning"
                sub={
                  mine.length
                    ? `${mine.length} enrolled · keep your streak alive`
                    : "Enroll to build your library"
                }
              />
              {mine.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No enrollments yet"
                  description="Browse the catalog and enroll — your streak starts with the first completed lesson."
                  action={
                    <button
                      type="button"
                      className={btn("primary", "sm")}
                      onClick={() => setTab("catalog")}
                    >
                      Browse courses
                    </button>
                  }
                />
              ) : (
                <CourseGrid
                  courses={mine}
                  enrolledIds={enrolledSet}
                  onEnroll={(id) => void enroll(id)}
                  courseLocked={courseLocked}
                  continueMode
                  progressMap={progressMap}
                  userId={authUser?.id}
                />
              )}
            </section>
          )}

          {/* WISHLIST */}
          {tab === "wishlist" && (
            <section className="space-y-3">
              <SectionHead
                title="Wishlist"
                sub={
                  wishlistCourses.length
                    ? `${wishlistCourses.length} saved course${wishlistCourses.length === 1 ? "" : "s"}`
                    : "Save courses to come back to"
                }
              />
              {wishlistCourses.length === 0 ? (
                <EmptyState
                  icon={Heart}
                  title="Your wishlist is empty"
                  description="Tap the heart on any course to save it here for later."
                  action={
                    <button type="button" className={btn("primary", "sm")} onClick={() => setTab("catalog")}>
                      Browse courses
                    </button>
                  }
                />
              ) : (
                <CourseGrid
                  courses={wishlistCourses}
                  enrolledIds={enrolledSet}
                  onEnroll={(id) => void enroll(id)}
                  courseLocked={courseLocked}
                  progressMap={progressMap}
                  userId={authUser?.id}
                  wishlistIds={wishlistSet}
                  onToggleWishlist={(id) => void onToggleWishlist(id)}
                />
              )}
            </section>
          )}

          {/* CERTIFICATES */}
          {tab === "certificates" && (
            <section className="space-y-3">
              <SectionHead
                title="Certificates"
                sub={certificates.length ? `${certificates.length} earned` : "Complete a course to earn one"}
              />
              {certificates.length === 0 ? (
                <EmptyState
                  icon={Award}
                  title="No certificates yet"
                  description="Finish every lesson in a course to unlock its completion certificate."
                  action={
                    <button type="button" className={btn("primary", "sm")} onClick={() => setTab("mine")}>
                      Go to my courses
                    </button>
                  }
                />
              ) : (
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {certificates.map((cert) => (
                    <CertificateCard key={cert.id} cert={cert} />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* LEARNING LEADERBOARD (page-only) */}
          {tab === "board" && (
            <section className="space-y-3">
              <SectionHead
                title="Learning leaders"
                sub="Ranked by LMS points — separate from the global Uniklife board"
              />
              <LearningLeaderboard limit={25} />
            </section>
          )}
        </div>

        {/* ── Right insight rail (desktop) — learning-only leaderboard ─ */}
        <aside className="hidden space-y-3 xl:sticky xl:top-[calc(var(--topbar-h,3.5rem)+4.25rem)] xl:block">
          <div className="overflow-hidden rounded-2xl border border-learn/15 bg-card p-4 shadow-soft">
            <p className="text-[11px] font-bold tracking-[0.08em] text-learn uppercase">
              Your progress
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <MiniStat
                icon={Flame}
                iconCls="text-learn bg-learn/10"
                label="Streak"
                value={`${shown.streak}d`}
              />
              <MiniStat
                icon={Zap}
                iconCls="text-learn bg-learn/10"
                label="Points"
                value={String(shown.points)}
              />
              <MiniStat
                icon={CheckCircle2}
                iconCls="text-learn bg-learn/10"
                label="Lessons"
                value={String(shown.lessonsCompleted)}
              />
              <MiniStat
                icon={GraduationCap}
                iconCls="text-learn bg-learn/10"
                label="Courses"
                value={String(stats.coursesCompleted)}
              />
            </div>
            <p className="mt-3 text-[11px] leading-snug text-ink-3">
              +{pts.lesson} pts / lesson · +{pts.course} pts / course · Best {stats.longestStreak}d
            </p>
          </div>

          <LearningLeaderboard compact limit={8} />

          {mine[0] && (
            <div className="overflow-hidden rounded-2xl border border-learn/15 bg-card shadow-soft">
              <div
                className="h-20 bg-card-2"
                style={
                  mine[0].coverUrl
                    ? {
                        backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.5), transparent), url(${mine[0].coverUrl})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }
                    : undefined
                }
              />
              <div className="p-3.5">
                <p className="text-[10px] font-bold tracking-wide text-learn uppercase">
                  Keep going
                </p>
                <p className="mt-0.5 line-clamp-2 text-[13px] font-extrabold text-ink">
                  {mine[0].title}
                </p>
                <Link
                  href={`/course/${mine[0].slug}`}
                  className={btn("primary", "sm", "mt-3 w-full")}
                >
                  <Play className="size-3.5" /> Resume
                </Link>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function SectionHead({
  title,
  sub,
  action,
}: {
  title: string;
  sub?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[1.05rem] font-extrabold tracking-tight text-ink sm:text-[1.15rem]">
          {title}
        </h2>
        {sub ? <p className="mt-0.5 text-[12px] font-medium text-ink-3">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

function MiniStat({
  icon: Icon,
  iconCls,
  label,
  value,
}: {
  icon: typeof Flame;
  iconCls: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-bg px-2.5 py-2">
      <span className={cn("inline-flex size-7 items-center justify-center rounded-lg", iconCls)}>
        <Icon className="size-3.5" />
      </span>
      <p className="mt-1.5 text-[15px] font-extrabold tabular-nums text-ink">{value}</p>
      <p className="text-[10px] font-semibold text-ink-3">{label}</p>
    </div>
  );
}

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
        ? `${pct}% complete${total ? ` · ${done}/${total} lessons` : ""}`
        : "Not started · open to begin";

  return (
    <Link
      href={`/course/${course.slug}`}
      className="group relative w-[16.5rem] shrink-0 overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
    >
      <div
        className="h-28 bg-card-2"
        style={
          course.coverUrl
            ? {
                backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.65), transparent 55%), url(${course.coverUrl})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : undefined
        }
      >
        {!course.coverUrl && (
          <div className="absolute inset-0 flex h-28 items-center justify-center bg-gradient-to-br from-learn/20 via-brand/10 to-card-2">
            <GraduationCap className="size-8 text-learn/25" />
          </div>
        )}
        <span className="absolute top-2.5 right-2.5 flex size-9 items-center justify-center rounded-full bg-white text-learn shadow-soft transition group-hover:scale-105">
          <Play className="size-4 fill-learn" />
        </span>
        {pct > 0 && (
          <span className="absolute bottom-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-extrabold text-white backdrop-blur-sm">
            {pct}%
          </span>
        )}
      </div>
      <div className="p-3">
        <p className="line-clamp-2 text-[13px] font-extrabold leading-snug text-ink">
          {course.title}
        </p>
        <p className="mt-1 text-[11px] font-medium text-ink-3">{course.mentorName}</p>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-learn transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1.5 text-[10px] font-bold text-ink-3">{label}</p>
      </div>
    </Link>
  );
}

function CertificateCard({ cert }: { cert: LmsCertificate }) {
  const issued = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/10 via-card to-card shadow-soft">
      <div className="relative h-28 overflow-hidden bg-card-2">
        {cert.coverUrl ? (
          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${cert.coverUrl})` }} />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-learn/20 to-card-2" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card/85 to-transparent" />
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
          <Award className="size-3" /> Certificate
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="line-clamp-2 text-[14px] font-extrabold text-ink">{cert.courseTitle}</p>
        <p className="mt-1 text-[11px] text-ink-3">Issued {issued}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="rounded-lg bg-card-2 px-2 py-1 font-mono text-[11px] text-ink-2">
            {cert.verifyCode}
          </span>
          {cert.courseSlug ? (
            <Link href={`/course/${cert.courseSlug}`} className={cn(btn("soft", "sm"))}>
              Open course
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CourseGrid({
  courses,
  enrolledIds,
  onEnroll,
  continueMode,
  progressMap,
  userId,
  wishlistIds,
  onToggleWishlist,
  courseLocked,
}: {
  courses: CourseShell[];
  enrolledIds: Set<string>;
  onEnroll: (id: string) => void;
  continueMode?: boolean;
  progressMap?: Record<string, CourseProgressSummary>;
  userId?: string | null;
  wishlistIds?: Set<string>;
  onToggleWishlist?: (id: string) => void;
  /** From the parent's entitlements — true when the viewer's plan is too low. */
  courseLocked: (minPlan?: CoursePlan) => boolean;
}) {
  if (courses.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="No courses found"
        description="Try another category or clear your search."
      />
    );
  }

  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
      {courses.map((c) => {
        const enrolled = enrolledIds.has(c.id);
        const storeShape = toStoreCourse(c);
        const prog =
          progressMap?.[c.id] ?? (continueMode ? loadCourseProgress(userId, c.id) : null);
        const pct = prog?.pct ?? 0;
        return (
          <article
            key={c.id}
            className="ub-lms-card group flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
          >
            <div className="relative">
            {onToggleWishlist && (
              <button
                type="button"
                onClick={() => onToggleWishlist(c.id)}
                aria-label={wishlistIds?.has(c.id) ? "Remove from wishlist" : "Save to wishlist"}
                aria-pressed={wishlistIds?.has(c.id) ?? false}
                className={cn(
                  "absolute top-2.5 right-2.5 z-10 inline-flex size-8 items-center justify-center rounded-full backdrop-blur-sm transition",
                  wishlistIds?.has(c.id)
                    ? "bg-rose-500 text-white shadow-soft"
                    : "bg-black/35 text-white hover:bg-black/50",
                )}
              >
                <Heart className={cn("size-3.5", wishlistIds?.has(c.id) && "fill-current")} />
              </button>
            )}
            <Link href={`/course/${c.slug}`} className="relative block h-40 overflow-hidden bg-card-2">
              <div
                className="absolute inset-0 transition duration-500 group-hover:scale-[1.03]"
                style={
                  c.coverUrl
                    ? {
                        backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 0.62) 0%, transparent 55%), url(${c.coverUrl})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }
                    : undefined
                }
              />
              {!c.coverUrl && (
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-learn/20 via-brand/10 to-card-2">
                  <GraduationCap className="size-10 text-learn/25" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
                <span className="rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase backdrop-blur-sm">
                  {c.category || c.level || "Course"}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold text-ink shadow-soft">
                  {c.isFree ? "Free" : storeShape.price}
                </span>
              </div>
              {enrolled && (
                <span className="absolute top-2.5 left-2.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
                  Enrolled
                </span>
              )}
            </Link>
            </div>

            <div className="flex flex-1 flex-col p-4">
              <Link href={`/course/${c.slug}`}>
                <h3 className="line-clamp-2 text-[15px] font-extrabold leading-snug tracking-tight text-ink transition group-hover:text-learn">
                  {c.title}
                </h3>
              </Link>
              <p className="mt-1.5 text-[12px] font-medium text-ink-3">
                {c.mentorName}
                {c.duration ? ` · ${c.duration}` : ""}
              </p>
              {c.description ? (
                <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed text-ink-2">
                  {c.description}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-3 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-0.5">
                  <Users className="size-3" /> {c.learnerCount}
                </span>
                {c.level ? <Chip className="bg-bg text-[10px] font-semibold">{c.level}</Chip> : null}
              </div>
              {(continueMode || (enrolled && pct > 0)) && (
                <div className="mt-2.5">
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
              <div className="mt-3 flex gap-2">
                <Link
                  href={`/course/${c.slug}`}
                  className={cn(btn("primary", "sm", "flex-1"))}
                >
                  <Play className="size-3.5" />{" "}
                  {enrolled || continueMode ? (pct >= 100 ? "Review" : "Continue") : "View course"}
                </Link>
                {!enrolled &&
                  (courseLocked(c.minPlan) ? (
                    <Link href="/pricing" className={btn("outline", "sm")}>
                      Upgrade to {coursePlanLabel(c.minPlan)}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className={btn("outline", "sm")}
                      onClick={() => onEnroll(c.id)}
                    >
                      Enroll
                    </button>
                  ))}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
