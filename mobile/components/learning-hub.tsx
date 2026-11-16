import { SpecialProgrammeBadge } from "@/components/learning/programme-access";
import { gradientFor } from "@/lib/color";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { glassTabBarHeight } from "@/components/glass-tab-bar";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { AccentChip, BrandFill, GradientHero, GradientIcon, StatTile } from "@/components/ui/premium";
import { toastError, toastInfo } from "@/lib/feedback";
import Animated, {
  FadeIn,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import {
  AppIcon,
  Search,
  XCircle,
  Flame,
  Zap,
  ChevronRight,
  GraduationCap,
  Play,
  CheckCircle2,
  Check,
  Plus,
  Heart,
  Users,
  Award,
  Lock,
  Share2,
  Compass,
  TrendingUp,
  Copy,
  BookOpen,
} from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import {
  enrollInCourseResult,
  fetchCoursesProgress,
  fetchLearningLeaderboard,
  fetchMyCertificates,
  fetchMyLearningScore,
  fetchPublishedCourses,
  fetchUserEnrollments,
  fetchWishlistCourseIds,
  formatPrice,
  toggleCourseWishlist,
  type CourseProgress,
  type LmsCertificate,
  type LmsCourseShell,
  type MyLearningScore,
} from "@/lib/lms";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { haptic } from "@/lib/haptics";
import { useSession } from "@/providers/session-provider";
import { courseAllowsLevel, courseAudienceLabel } from "@/lib/lms";
import { useMemberLevel } from "@/lib/use-member-level";
import { useMyMembership } from "@/lib/my-membership";
import { AccessEndedNotice } from "@/components/access-ended-notice";
import { useSurfaces } from "@/lib/surfaces";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useMiniPlayerInset } from "@/components/lms-mini-player";

type HubTab = "catalog" | "mine" | "wishlist" | "certificates" | "board";

export function LearningHub({
  /** Header wording — the tab and the pushed route can differ. */
  title = "Learning",
  /** Rendered as a bottom tab: no back chevron, and room for the floating bar. */
  inTab = false,
}: {
  title?: string;
  inTab?: boolean;
} = {}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const reduceMotion = useReducedMotion();

  const insets = useSafeAreaInsets();
  const miniInset = useMiniPlayerInset();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;
  const memberLevel = useMemberLevel();
  const myMembership = useMyMembership();

  /* Learning is switchable platform-wide. Its nav entries go with it, so
     reaching this screen with the switch off means a deep link or a stale
     back-stack — turn around rather than render a hub nobody may use. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.learning) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home" as never);
  }, [surfaces.ready, surfaces.learning]);

  /**
   * Derived from the cached bundle, NOT local state.
   *
   * This was `useState<LmsCourseShell[]>([])` and setCourses was never called once
   * — a leftover from moving this screen onto useCached. The fetcher put the list in
   * `hub.courses` and nothing ever copied it across, so `courses` stayed [] forever
   * and every list derived from it (mine, wishlist, filtered, popular, categories)
   * was empty. The whole page rendered its empty states with one published course
   * sitting in the database. It typechecks perfectly, which is exactly why it
   * survived: nothing about an unused setter is a type error.
   */
  /**
   * The whole Learning hub in one cached bundle.
   *
   * This screen was the slowest in the app: four SEQUENTIAL waves of requests
   * (courses+stats, then the four per-user lists, then progress, then the
   * leaderboard) before anything rendered — roughly 4 x 195ms of pure waiting on
   * top of a spinner, on every single visit.
   *
   * Only course progress genuinely depends on an earlier result (it needs the
   * enrolled ids), so everything else now goes out at once: two waves instead of
   * four. Combined with the cache, a revisit renders immediately.
   */
  const LEARNING_KEY = key("learning-hub", userId);
  const {
    data: hub,
    loading,
    error: loadError,
    refresh: load,
  } = useCached(
    LEARNING_KEY,
    async () => {
      const [list, ids, wl, certs, score, board] = await Promise.all([
        fetchPublishedCourses(),
        userId ? fetchUserEnrollments(userId) : Promise.resolve([] as string[]),
        userId ? fetchWishlistCourseIds(userId) : Promise.resolve([] as string[]),
        userId ? fetchMyCertificates(userId) : Promise.resolve([] as LmsCertificate[]),
        userId
          ? fetchMyLearningScore(userId)
          : Promise.resolve(null as MyLearningScore | null),
        fetchLearningLeaderboard(25),
      ]);
      // The only real dependency in the set.
      const progress =
        userId && ids.length
          ? await fetchCoursesProgress(userId, ids)
          : ({} as Record<string, CourseProgress>);
      return {
        courses: list,
        enrolledIds: ids,
        wishlistIds: wl,
        certificates: certs,
        serverScore: score,
        leaders: board,
        progressMap: progress,
      };
    },
    { ttl: 60_000, persist: true },
  );
  const allCourses = hub?.courses ?? [];
  const enrolledIds = hub?.enrolledIds ?? [];
  const wishlistIds = hub?.wishlistIds ?? [];
  const certificates = hub?.certificates ?? [];
  const progressMap = hub?.progressMap ?? {};
  const leaders = hub?.leaders ?? [];
  const serverScore = hub?.serverScore ?? null;

  /** Optimistic wishlist edit, written through the cache so it survives a re-read. */
  const patchWishlist = useCallback(
    (fn: (prev: string[]) => string[]) => {
      update<typeof hub>(LEARNING_KEY, (cur) =>
        cur ? { ...cur, wishlistIds: fn(cur.wishlistIds) } : cur,
      );
    },
    [LEARNING_KEY],
  );
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<HubTab>("catalog");
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => { scrollRef.current?.scrollTo({ y: 0, animated: false }); }, [tab]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [mineFilter, setMineFilter] = useState<"all" | "in_progress" | "completed">("all");
  const [enrolling, setEnrolling] = useState<string | null>(null);

  const H = glassHeaderHeight(insets.top);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });


  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  // learning_scores is server-derived (migration 0064); no row yet reads as zero.
  const shown = {
    streak: serverScore?.streak ?? 0,
    points: serverScore?.points ?? 0,
    lessonsCompleted: serverScore?.lessonsCompleted ?? 0,
    coursesCompleted: serverScore?.coursesCompleted ?? 0,
  };

  const enrolledSet = useMemo(() => new Set(enrolledIds), [enrolledIds]);

  /* Mirrors the web catalogue: a course outside this member's level is not
     theirs, so it is not listed at all. Hiding beats a wall of padlocks —
     it makes the library look like what they actually have. A course they are
     already enrolled in always stays, because that access was a staff grant
     and a course must not vanish mid-way through. */
  const courses = useMemo(
    () =>
      allCourses.filter((c) => enrolledSet.has(c.id) || courseAllowsLevel(c, memberLevel, myMembership)),
    [allCourses, enrolledSet, memberLevel, myMembership],
  );
  const wishlistSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);

  const mine = useMemo(
    () => courses.filter((c) => enrolledSet.has(c.id)),
    [courses, enrolledSet],
  );
  const wishlistCourses = useMemo(
    () => courses.filter((c) => wishlistSet.has(c.id)),
    [courses, wishlistSet],
  );

  const filteredMine = useMemo(() => {
    return mine.filter((c) => {
      const pct = progressMap[c.id]?.pct ?? 0;
      if (mineFilter === "in_progress") return pct > 0 && pct < 100;
      if (mineFilter === "completed") return pct >= 100;
      return true;
    });
  }, [mine, mineFilter, progressMap]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.category?.trim()) set.add(c.category.trim());
      else if (c.level?.trim()) set.add(c.level.trim());
    }
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [courses]);

  const collections = useMemo(() => categories.filter(name => name !== "All").map(name => ({
    name, courses: courses.filter(course => (course.category || course.level || "").trim() === name),
  })).filter(group => group.courses.length > 0), [categories, courses]);
  const continuing = mine.filter(course => (progressMap[course.id]?.pct ?? 0) > 0 && (progressMap[course.id]?.pct ?? 0) < 100);

  const featured = useMemo(() => {
    const list = [...courses];
    list.sort(
      (a, b) =>
        (b.learnerCount || 0) - (a.learnerCount || 0),
    );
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

  async function enroll(courseId: string) {
    if (!userId) return;
    /* Level gate, same as the course screen. The server trigger is the real
       guard; this is the courteous version of it. Nothing is sold any more, so
       there is nowhere to send them — naming the audience at least tells them
       which programme to ask about. */
    const course = courses.find((c) => c.id === courseId);
    if (myMembership?.expired) {
      toastInfo("Your LMS access has ended", "Email info@uniklife.com to renew or extend it.");
      return;
    }
    if (course && !courseAllowsLevel(course, memberLevel, myMembership)) {
      toastInfo(
        `This course is for ${courseAudienceLabel(course)}`,
        "Ask your Uniklife mentor about joining that programme.",
      );
      return;
    }
    // Press tick is owned by the Touchable that invoked this; the success tick
    // below is the completion confirm.
    /* Paid courses are never self-enrolled (DB-enforced). Hand off to the
       course screen, which opens the Enrol sheet with checkout — the old code
       attempted a free insert here and toasted the purchase_required error. */
    const openEnrolSheet = () => {
      const routeKey = course?.slug || courseId;
      router.push(`/course/${routeKey}?enrol=1` as never);
    };
    if (course && !course.isFree && course.price > 0) {
      openEnrolSheet();
      return;
    }
    if (enrolling) return;
    setEnrolling(courseId);
    let ok = false;
    try {
      const res = await enrollInCourseResult(userId, courseId);
      ok = res.ok;
      if (!res.ok) {
        if (res.reason === "purchase_required") openEnrolSheet();
        else toastError("Could not enrol", res.error);
      }
    } finally {
      setEnrolling(null);
    }
    if (ok) {
      /* The course screen caches its own bundle; mark it enrolled too. */
      const slug = courses.find((c) => c.id === courseId)?.slug;
      for (const routeKey of [slug, courseId]) {
        if (routeKey) update<{ enrolled: boolean }>(key("course", routeKey, userId), (cur) => (cur ? { ...cur, enrolled: true } : cur));
      }
      haptic("success");
      update<typeof hub>(LEARNING_KEY, (cur) =>
        cur
          ? {
              ...cur,
              enrolledIds: cur.enrolledIds.includes(courseId)
                ? cur.enrolledIds
                : [...cur.enrolledIds, courseId],
            }
          : cur,
      );
    }
  }

  async function onToggleWishlist(courseId: string) {
    if (!userId) return;
    // Press tick is owned by the Touchable that invoked this.
    // Optimistic — flip immediately, reconcile with the server result.
    const wasSaved = wishlistSet.has(courseId);
    patchWishlist((prev) =>
      wasSaved ? prev.filter((id) => id !== courseId) : [...prev, courseId],
    );
    const next = await toggleCourseWishlist(userId, courseId);
    patchWishlist((prev) => {
      const without = prev.filter((id) => id !== courseId);
      return next ? [...without, courseId] : without;
    });
  }

  function openCourse(c: LmsCourseShell) {
    haptic("selection");
    router.push(`/course/${c.slug || c.id}` as never);
  }

  const canWishlist = !!userId;

  return (
    <View style={s.page}>
      {loading ? (
        <ActivityIndicator color={colors.blue} style={{ marginTop: H + 48 }} />
      ) : loadError && !hub ? (
        <View style={{ paddingTop: H + 24, paddingHorizontal: 20 }}><Empty error title="Unable to load learning" copy="Check your connection and try again." cta="Try again" onCta={() => void load()} /></View>
      ) : (
        <Animated.ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="never"
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: H,
            // On the tab the floating glass bar sits over the bottom of the page.
            paddingBottom: (inTab ? glassTabBarHeight(insets.bottom) : insets.bottom) + 16 + miniInset,
            paddingHorizontal: 14,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={colors.blue}
              colors={[colors.blue]}
              progressBackgroundColor={colors.surface}
              progressViewOffset={H}
            />
          }
        >
          <AccessEndedNotice />
          {!!loadError && <Empty error title="Unable to load learning" copy="Check your connection and try again." cta="Try again" onCta={() => void load()} />}
          {/* Section rail — the communities hub's chip language, in content
              rather than in the top bar, so the header stays a calm title. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[s.catRow, { marginTop: 14 }]}
          >
            {(
              [
                { id: "catalog", label: "Discover", icon: Compass },
                { id: "mine", label: "My learning", icon: BookOpen, count: mine.length },
                { id: "wishlist", label: "Saved", icon: Heart, count: wishlistCourses.length },
                { id: "certificates", label: "Progress", icon: TrendingUp },
              ] as const
            ).map((item) => {
              const on = tab === item.id || (tab === "board" && item.id === "certificates");
              const Icon = item.icon;
              return (
                <Touchable haptics="selection"
                  key={item.id}
                  onPress={() => {
                    setTab(item.id);
                  }}
                  selected={on}
                  scaleTo={0.97}
                  accessibilityLabel={item.label}
                  style={[s.railChip, on && s.railChipOn]}
                >
                  <Icon size={15} color={on ? "#fff" : colors.muted} strokeWidth={2.2} />
                  <Text style={[s.railChipText, on && s.railChipTextOn]}>{item.label}</Text>
                  {"count" in item && item.count > 0 ? (
                    <Text style={[s.railChipCount, on && s.railChipCountOn]}>{item.count}</Text>
                  ) : null}
                </Touchable>
              );
            })}
          </ScrollView>
          {(tab === "certificates" || tab === "board") && <View style={{ gap: 14, paddingVertical: 16 }}>
            <Text style={s.sectionTitle}>Your progress</Text>
            <Text style={s.sectionSub}>{shown.lessonsCompleted} lessons completed · {shown.streak} day streak</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {([{id: "certificates", label: "Certificates"}, {id: "board", label: "Leaderboard"}] as const).map(item => <Touchable key={item.id} selected={tab === item.id} onPress={() => setTab(item.id)} style={[s.cat, tab === item.id && s.catOn]}><Text style={[s.catText, tab === item.id && s.catTextOn]}>{item.label}</Text></Touchable>)}
            </View>
          </View>}
          {/* Browse filters */}
          {(tab === "catalog") && (
            <View style={s.searchBlock}>
              <View style={s.search}>
                <Search size={18} color={colors.muted} strokeWidth={2.2} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  accessibilityLabel="Search courses"
                  placeholder="Search courses, mentors, skills…"
                  placeholderTextColor={colors.muted}
                  keyboardAppearance={isDark ? "dark" : "light"}
                  style={s.searchInput}
                  returnKeyType="search"
                />
                {query.length > 0 && (
                  <Touchable onPress={() => setQuery("")} hitSlop={8}>
                    <XCircle size={18} color={colors.muted} strokeWidth={2} />
                  </Touchable>
                )}
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.catRow}
              >
                {categories.map((cat) => {
                  const on = category === cat;
                  return (
                    <Touchable
                      key={cat}
                      onPress={() => {
                        setCategory(cat);

                      }}
                      haptics={on ? null : "selection"}
                      selected={on}
                      scaleTo={0.97}
                      dimTo={0.9}
                      accessibilityLabel={cat}
                      style={[s.cat, on && s.catOn]}
                    >
                      <Text style={[s.catText, on && s.catTextOn]}>{cat}</Text>
                    </Touchable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {tab === "catalog" && !query.trim() && category === "All" && (
            <View style={{ gap: 24, paddingVertical: 10 }}>
              {continuing[0] && (
                <ContinueHero
                  course={continuing[0]}
                  pct={progressMap[continuing[0].id]?.pct ?? 0}
                  progress={progressMap[continuing[0].id] ?? null}
                  onPress={() => router.push(`/course/${continuing[0].slug || continuing[0].id}?watch=1` as never)}
                />
              )}
              {featured && (
                <FeaturedHero
                  course={featured}
                  enrolled={enrolledSet.has(featured.id)}
                  enrolling={enrolling === featured.id}
                  pct={progressMap[featured.id]?.pct ?? 0}
                  wishlisted={wishlistSet.has(featured.id)}
                  onOpen={() => openCourse(featured)}
                  onEnroll={() => void enroll(featured.id)}
                  onToggleWishlist={() => void onToggleWishlist(featured.id)}
                />
              )}

              {/* Duolingo strip: streak, XP and lessons at a glance. */}
              <ProgressCard shown={shown} onPress={() => setTab("certificates")} />

              {continuing.length > 0 && (
                <Section index={2} title="Continue watching" sub="Pick up your unfinished lessons">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                    {continuing.map((c) => (
                      <ContinueCard
                        key={c.id}
                        course={c}
                        progress={progressMap[c.id] ?? null}
                        onPress={() => router.push(`/course/${c.slug || c.id}?watch=1` as never)}
                      />
                    ))}
                  </ScrollView>
                </Section>
              )}

              {popular.length >= 3 && (
                <Section index={3} title="Top 10 courses" sub="Most watched by founders this week">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
                    {popular.slice(0, 10).map((c, i) => (
                      <TopTenCard
                        key={c.id}
                        course={c}
                        rank={i + 1}
                        index={i}
                        onPress={() => openCourse(c)}
                      />
                    ))}
                  </ScrollView>
                </Section>
              )}

              {collections.map((group, gi) => (
                <Section key={group.name} index={4 + gi} title={group.name} sub={`${group.courses.length} course${group.courses.length === 1 ? "" : "s"}`}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                    {group.courses.map((c) => (
                      <View key={c.id} style={{ width: 270 }}>
                        <CourseCard
                          course={c}
                          enrolled={enrolledSet.has(c.id)}
                          enrolling={enrolling === c.id}
                          progress={progressMap[c.id] ?? null}
                          wishlisted={wishlistSet.has(c.id)}
                          canWishlist={canWishlist}
                          onOpen={() => openCourse(c)}
                          onEnroll={() => void enroll(c.id)}
                          onToggleWishlist={() => void onToggleWishlist(c.id)}
                        />
                      </View>
                    ))}
                  </ScrollView>
                </Section>
              ))}

              {!courses.length && (
                <Empty title="Courses are on the way" copy="New courses will appear here when they are published." />
              )}
            </View>
          )}

          {tab === "catalog" && (!!query.trim() || category !== "All") && (
            <Section
              title="Course library"
              sub={
                query || category !== "All"
                  ? `${filtered.length} match${filtered.length === 1 ? "" : "es"}`
                  : "All published courses"
              }
            >
              <View style={s.grid}>
                {filtered.map((c) => (
                  <Animated.View
                    key={c.id}
                    entering={FadeIn.duration(140)}
                  >
                    <CourseCard
                      course={c}
                      enrolled={enrolledSet.has(c.id)}
                      enrolling={enrolling === c.id}
                      progress={progressMap[c.id] ?? null}
                      wishlisted={wishlistSet.has(c.id)}
                      canWishlist={canWishlist}
                      onOpen={() => openCourse(c)}
                      onEnroll={() => void enroll(c.id)}
                      onToggleWishlist={() => void onToggleWishlist(c.id)}
                    />
                  </Animated.View>
                ))}
              </View>
              {!filtered.length && (
                <Empty title="No matches" copy="Try another search or category." />
              )}
            </Section>
          )}

          {/* MY LEARNING */}
          {tab === "mine" && (
            <Section
              title="My learning"
              sub={
                mine.length
                  ? `${mine.length} courses · pick up where you left off`
                  : "Enrol to build your library"
              }
            >
              {mine.length > 0 && (
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "in_progress", label: "In Progress" },
                      { id: "completed", label: "Completed" },
                    ] as const
                  ).map((f) => (
                    <Touchable
                      key={f.id}
                      onPress={() => setMineFilter(f.id)}
                      style={[s.cat, mineFilter === f.id && s.catOn]}
                    >
                      <Text style={[s.catText, mineFilter === f.id && s.catTextOn]}>
                        {f.label}
                      </Text>
                    </Touchable>
                  ))}
                </View>
              )}

              {mine.length === 0 ? (
                <Empty
                  title="No enrollments yet"
                  copy="Find a course you want to learn. Your enrolled courses will appear here."
                  cta="Browse courses"
                  onCta={() => setTab("catalog")}
                />
              ) : filteredMine.length === 0 ? (
                <Empty
                  title="No courses found"
                  copy="No enrolled courses match this filter."
                />
              ) : (
                <View style={s.grid}>
                  {filteredMine.map((c) => (
                    <Animated.View
                      key={c.id}
                      entering={FadeIn.duration(140)}
                    >
                      <CourseCard
                        course={c}
                        enrolled
                        continueMode
                        enrolling={false}
                        progress={progressMap[c.id] ?? null}
                        wishlisted={wishlistSet.has(c.id)}
                        canWishlist={canWishlist}
                        onOpen={() => openCourse(c)}
                        onEnroll={() => {}}
                        onToggleWishlist={() => void onToggleWishlist(c.id)}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}
            </Section>
          )}

          {/* WISHLIST */}
          {tab === "wishlist" && (
            <Section
              title="Saved courses"
              sub={
                wishlistCourses.length
                  ? `${wishlistCourses.length} saved course${wishlistCourses.length === 1 ? "" : "s"}`
                  : "Save courses to come back to"
              }
            >
              {wishlistCourses.length === 0 ? (
                <Empty
                  title={userId ? "No saved courses yet" : "Sign in to save courses"}
                  copy={
                    userId
                      ? "Tap the heart on any course to save it here for later."
                      : "Saved courses sync across the app and web once you sign in."
                  }
                  cta="Browse courses"
                  onCta={() => setTab("catalog")}
                />
              ) : (
                <View style={s.grid}>
                  {wishlistCourses.map((c) => (
                    <Animated.View
                      key={c.id}
                      entering={FadeIn.duration(140)}
                    >
                      <CourseCard
                        course={c}
                        enrolled={enrolledSet.has(c.id)}
                        enrolling={enrolling === c.id}
                        progress={progressMap[c.id] ?? null}
                        wishlisted
                        canWishlist={canWishlist}
                        onOpen={() => openCourse(c)}
                        onEnroll={() => void enroll(c.id)}
                        onToggleWishlist={() => void onToggleWishlist(c.id)}
                      />
                    </Animated.View>
                  ))}
                </View>
              )}
            </Section>
          )}

          {/* CERTIFICATES */}
          {tab === "certificates" && (
            <Section
              title="Certificates"
              sub={certificates.length ? `${certificates.length} earned${continuing.length ? ` · ${continuing.length} in progress` : ""}` : "Complete a course to earn one"}
            >
              {certificates.length === 0 && continuing.length === 0 ? (
                <Empty
                  title="Your first certificate is a course away"
                  copy="Finish every lesson in a course to unlock a verifiable completion certificate you can share."
                  cta="Go to my courses"
                  onCta={() => setTab("mine")}
                />
              ) : (
                <View style={{ gap: 12 }}>
                  {certificates.map((cert) => (
                    <CertificateCard
                      key={cert.id}
                      cert={cert}
                      onOpen={() =>
                        cert.courseSlug &&
                        router.push(`/course/${cert.courseSlug}` as never)
                      }
                    />
                  ))}
                  {continuing.length ? <Text style={s.certGroup}>On the way</Text> : null}
                  {continuing.map((c) => (
                    <LockedCertificate
                      key={c.id}
                      title={c.title}
                      pct={progressMap[c.id]?.pct ?? 0}
                      onOpen={() => router.push(`/course/${c.slug || c.id}?watch=1` as never)}
                    />
                  ))}
                </View>
              )}
            </Section>
          )}

          {/* LEADERBOARD */}
          {tab === "board" && (
            <Section
              title="Learning leaders"
              sub="Ranked by LMS points — separate from global reputation"
            >
              {(() => {
                const me = leaders.find((r) => r.userId === userId);
                return (
                  <BrandFill radius={20} style={s.youCard}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                      <View style={s.youRank}>
                        <Text style={s.youRankText}>{me ? `#${me.rank}` : "—"}</Text>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.youLabel}>Your rank</Text>
                        <Text style={s.youScore}>{shown.points.toLocaleString("en-IN")} pts</Text>
                      </View>
                      <View style={s.youStreak}>
                        <Flame size={13} color={colors.gold} strokeWidth={2.2} />
                        <Text style={s.youStreakText}>{shown.streak}d</Text>
                      </View>
                    </View>
                    <Text style={s.youMetaText}>
                      {shown.lessonsCompleted} lessons · {shown.coursesCompleted} courses · +4 pts / lesson · +30 pts / course
                    </Text>
                  </BrandFill>
                );
              })()}
              {leaders.length >= 3 ? <Podium rows={leaders.slice(0, 3)} meId={userId} /> : null}
              {leaders.length ? (
                leaders.length > 3 || leaders.length < 3 ? (
                  <View style={s.leaderList}>
                    {(leaders.length >= 3 ? leaders.slice(3) : leaders).map((row, i, arr) => (
                      <View
                        key={row.userId}
                        style={[s.leaderRow, i === arr.length - 1 && { borderBottomWidth: 0 }, row.userId === userId && s.leaderMe]}
                      >
                        <Text style={s.rank}>{row.rank}</Text>
                        <Avatar name={row.name} uri={row.avatarUrl || undefined} size={38} />
                        <View style={s.leaderInfo}>
                          <Text style={s.leaderName} numberOfLines={1}>
                            {row.name}{row.userId === userId ? " (you)" : ""}
                          </Text>
                          <Text style={s.leaderMeta}>
                            {row.lessonsCompleted} lessons · {row.streak}d streak
                          </Text>
                        </View>
                        <Text style={s.leaderPts}>{row.points} pts</Text>
                      </View>
                    ))}
                  </View>
                ) : null
              ) : (
                <Empty
                  title="Leaderboard warming up"
                  copy="Complete lessons to earn points and appear here."
                />
              )}
            </Section>
          )}
        </Animated.ScrollView>
      )}

      <GlassHeader
        title={title}
        back={!inTab}
        scrollY={scrollY}
        actions={<StreakPill streak={shown.streak} points={shown.points} />}
      />
    </View>
  );
}

/**
 * Number that counts up from where it last was to `value` (JS rAF, same
 * approach as ui/motion Counter, which only renders its own <Text> and so
 * can’t feed premium StatTile’s string value). Reduce-motion snaps.
 */
function useCountUp(value: number, duration = 700): number {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(reduceMotion ? value : 0);
  const from = useRef(reduceMotion ? value : 0);
  useEffect(() => {
    const start = from.current;
    const delta = value - start;
    if (reduceMotion || delta === 0) {
      from.current = value;
      setShown(value);
      return;
    }
    const t0 = Date.now();
    let raf: number | null = null;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / duration);
      setShown(Math.round(start + delta * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf != null) cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, duration, reduceMotion]);
  return shown;
}

/** Last streak this session has shown, so a rise can be celebrated once. */
let lastSeenStreak: number | null = null;

/** Duolingo-style streak pill living in the top bar. Pops when the streak rises. */
function StreakPill({ streak, points }: { streak: number; points: number }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(1);
  const glow = useSharedValue(0);
  const shownStreak = useCountUp(streak, 500);
  const shownPoints = useCountUp(points);
  useEffect(() => {
    const prev = lastSeenStreak;
    lastSeenStreak = streak;
    if (prev == null || streak <= prev) return;
    /* One haptic per rise; module-level memo means re-renders, refetches and
       remounts never re-buzz the same streak. */
    haptic("success");
    if (reduceMotion) return;
    pop.value = withSequence(withTiming(1.35, { duration: 160 }), withSpring(1, { damping: 9, stiffness: 200 }));
    glow.value = withSequence(withTiming(1, { duration: 180 }), withTiming(0, { duration: 900 }));
  }, [streak, reduceMotion, pop, glow]);
  const flameStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.value }, { rotate: `${(pop.value - 1) * 30}deg` }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: colors.card2,
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: 999,
      }}
      accessibilityLabel={`${streak} day streak, ${points} points`}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 999, borderWidth: 1.5, borderColor: colors.vividCoralEnd },
          glowStyle,
        ]}
      />
      <Animated.View style={flameStyle}>
        <Flame size={14} color={colors.orange} strokeWidth={2.2} />
      </Animated.View>
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
        {shownStreak}
      </Text>
      <Text style={{ color: colors.muted3, fontSize: 12, fontWeight: "700" }}>·</Text>
      <Zap size={13} color={colors.gold} strokeWidth={2.2} />
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
        {shownPoints >= 1000 ? `${(shownPoints / 1000).toFixed(1)}k` : shownPoints}
      </Text>
    </View>
  );
}

function Section({
  title,
  sub,
  actionLabel,
  onAction,
  index = 0,
  children,
}: {
  title: string;
  sub?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Staggered entrance order — Duolingo bounce, capped so long pages settle. */
  index?: number;
  children: ReactNode;
}) {
  const s = useStyles();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      style={s.section}
    >
      <View style={s.sectionHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {sub ? <Text style={s.sectionSub}>{sub}</Text> : null}
        </View>
        {actionLabel && onAction ? (
          <Touchable onPress={onAction} hitSlop={8}>
            <Text style={s.sectionAction}>{actionLabel}</Text>
          </Touchable>
        ) : null}
      </View>
      {children}
    </Animated.View>
  );
}

function ProgressCard({
  shown,
  onPress,
}: {
  shown: { streak: number; points: number; lessonsCompleted: number; coursesCompleted: number };
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  const streak = useCountUp(shown.streak, 500);
  const points = useCountUp(shown.points);
  const lessons = useCountUp(shown.lessonsCompleted, 600);
  const courses = useCountUp(shown.coursesCompleted, 500);
  return (
    <Animated.View entering={FadeIn.duration(160)} style={{ gap: 10 }}>
      <View style={s.progressHead}>
        <Text style={s.progressLabel}>YOUR PROGRESS</Text>
        <Touchable onPress={onPress} haptics="selection" hitSlop={8} accessibilityLabel="Open leaderboard" style={s.progressLink}>
          <Text style={s.progressLinkText}>Leaderboard</Text>
          <ChevronRight size={13} color={colors.blue} strokeWidth={2.2} />
        </Touchable>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <StatTile value={`${fmt(streak)}d`} label="Streak" tone="coral" onPress={onPress} />
        <StatTile value={fmt(points)} label="XP" tone="amber" onPress={onPress} />
        <StatTile value={fmt(lessons)} label="Lessons" tone="blue" onPress={onPress} />
        <StatTile value={fmt(courses)} label="Courses" tone="mint" onPress={onPress} />
      </View>
    </Animated.View>
  );
}

/** Percent badge for the continue hero — a glassy disc, identical on both OSes. */
function ProgressRing({ pct, size = 64 }: { pct: number; size?: number }) {
  const p = Math.min(100, Math.max(0, Math.round(pct)));
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: "rgba(255,255,255,0.9)", backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{p}%</Text>
    </View>
  );
}

/** "Continue learning" hero — the one lesson the learner should resume next. */
function ContinueHero({
  course,
  pct,
  progress,
  onPress,
}: {
  course: LmsCourseShell;
  pct: number;
  progress: CourseProgress | null;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(180)}>
      <Touchable onPress={onPress} haptics="light" scaleTo={0.98} accessibilityLabel={`Continue ${course.title}`}>
        <GradientHero tone="blue" radius={24} style={{ padding: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <ProgressRing pct={pct} />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text style={{ color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 }}>CONTINUE LEARNING</Text>
              <Text style={{ color: "#fff", fontSize: 18, fontWeight: "800", lineHeight: 23 }} numberOfLines={2}>{course.title}</Text>
              <Text style={{ color: "rgba(255,255,255,0.78)", fontSize: 12.5, fontWeight: "600" }} numberOfLines={1}>
                {progress ? `${progress.completed} of ${progress.total} lessons done` : course.mentorName}
              </Text>
            </View>
          </View>
          <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.22)", marginTop: 14, overflow: "hidden" }}>
            <View style={{ height: "100%", width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: "#fff", borderRadius: 999 }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, alignSelf: "flex-start", backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 }}>
            <Play size={14} color={colors.blue} strokeWidth={2.4} fill={colors.blue} />
            <Text style={{ color: colors.blue, fontSize: 14, fontWeight: "800" }}>Resume lesson</Text>
          </View>
        </GradientHero>
      </Touchable>
    </Animated.View>
  );
}

/**
 * OTT billboard: the top course as a full-bleed backdrop with a bottom scrim,
 * a white Play action and a wishlist button — the video-player promise the
 * page makes. Entering with a soft fade so the backdrop lands like a trailer.
 */
function FeaturedHero({
  course,
  enrolled,
  enrolling,
  pct,
  wishlisted,
  onOpen,
  onEnroll,
  onToggleWishlist,
}: {
  course: LmsCourseShell;
  enrolled: boolean;
  enrolling: boolean;
  pct: number;
  wishlisted: boolean;
  onOpen: () => void;
  onEnroll: () => void;
  onToggleWishlist: () => void;
}) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View entering={FadeIn.duration(180)}>
      <Touchable onPress={onOpen} style={s.billboard} accessibilityLabel={`Open ${course.title}`}>
        {course.coverUrl ? (
          <Image source={{ uri: course.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <LinearGradient
            colors={gradientFor(colors.blue)}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        {/* Bottom-heavy scrim — the title block sits on near-black, the art
            above it stays untouched. */}
        <LinearGradient
          colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.82)"]}
          locations={[0.25, 0.6, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={s.billboardTop}>
          <View style={s.billboardKicker}>
            <Zap size={11} color="#fff" strokeWidth={2.4} />
            <Text style={s.billboardKickerText}>Featured</Text>
          </View>
          <View style={s.billboardCat}>
            <Text style={s.billboardCatText} numberOfLines={1}>
              {course.category || course.level || "Course"}
            </Text>
          </View>
        </View>
        <View style={s.billboardBody}>
          <Text style={s.billboardTitle} numberOfLines={2}>
            {course.title}
          </Text>
          <Text style={s.billboardMeta} numberOfLines={1}>
            {course.mentorName}
            {course.duration ? ` · ${course.duration}` : ""}
            {course.learnerCount ? ` · ${(course.learnerCount || 0).toLocaleString("en-IN")} learners` : ""}
          </Text>
          {enrolled && pct > 0 ? (
            <View style={s.billboardProgress}>
              <View style={s.billboardTrack}>
                <View style={[s.billboardFill, { width: `${Math.min(100, Math.max(0, pct))}%` }]} />
              </View>
              <Text style={s.billboardPct}>{pct}% watched</Text>
            </View>
          ) : null}
          <View style={s.billboardActions}>
            <View style={s.billboardPlay}>
              <Play size={16} color="#0B1B33" strokeWidth={2.4} fill="#0B1B33" />
              <Text style={s.billboardPlayText}>
                {enrolled ? (pct >= 100 ? "Watch again" : pct > 0 ? "Resume" : "Start watching") : "Preview"}
              </Text>
            </View>
            {!enrolled ? (
              <Touchable onPress={onEnroll} style={s.billboardGhost} disabled={enrolling} accessibilityLabel={course.isFree || !course.price ? "Enrol in bonus course" : "Enrol in course"}>
                <Text style={s.billboardGhostText}>{enrolling ? "…" : `Enrol · ${formatPrice(course)}`}</Text>
              </Touchable>
            ) : null}
            <Touchable
              onPress={onToggleWishlist}
              style={s.billboardHeart}
              hitSlop={8}
              accessibilityLabel={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
            >
              {wishlisted ? (
                <Check size={18} color="#fff" strokeWidth={2.6} />
              ) : (
                <Plus size={18} color="#fff" strokeWidth={2.4} />
              )}
            </Touchable>
          </View>
        </View>
      </Touchable>
    </Animated.View>
  );
}

function ProgressBar({ pct }: { pct: number }) {
  const s = useStyles();
  return (
    <View style={s.progressTrack}>
      <View style={[s.progressFill, { width: `${Math.min(100, Math.max(0, pct))}%` }]} />
    </View>
  );
}

function ContinueCard({
  course,
  progress,
  onPress,
}: {
  course: LmsCourseShell;
  progress: CourseProgress | null;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const pct = progress?.pct ?? 0;
  const label =
    pct >= 100
      ? "Completed"
      : pct > 0
        ? `${pct}%${progress?.total ? ` · ${progress.completed}/${progress.total}` : ""}`
        : "Not started";

  return (
    <Touchable onPress={onPress} style={s.continueCard}>
      <View>
        {course.coverUrl ? (
          <Image source={{ uri: course.coverUrl }} style={s.continueCover} contentFit="cover" />
        ) : (
          <View style={[s.continueCover, s.continueFallback]}>
            <GraduationCap size={22} color={colors.blue} strokeWidth={2} />
          </View>
        )}
        <View style={s.continuePlay}>
          <Play size={14} color={colors.blue} strokeWidth={2} fill={colors.blue} />
        </View>
        {pct > 0 && (
          <View style={s.continuePct}>
            <Text style={s.continuePctText}>{pct}%</Text>
          </View>
        )}
      </View>
      <Text style={s.continueTitle} numberOfLines={2}>
        {course.title}
      </Text>
      <Text style={s.continueMeta} numberOfLines={1}>
        {course.mentorName}
      </Text>
      <View style={s.continueBar}>
        <ProgressBar pct={pct} />
      </View>
      <Text style={s.continueLabel}>{label}</Text>
    </Touchable>
  );
}

/**
 * OTT Top-10 cell: an oversized rank numeral beside a poster crop. The
 * numeral is the row's signature — no other rail in the app looks like it.
 */
function TopTenCard({
  course,
  rank,
  index,
  onPress,
}: {
  course: LmsCourseShell;
  rank: number;
  index: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const reduceMotion = useReducedMotion();
  return (
    <Touchable onPress={onPress} style={s.topTen} accessibilityLabel={`Number ${rank}: ${course.title}`}>
      <Text style={s.topTenRank}>{rank}</Text>
      <View style={{ width: 104 }}>
        <View>
          {course.coverUrl ? (
            <Image source={{ uri: course.coverUrl }} style={s.topTenPoster} contentFit="cover" />
          ) : (
            <LinearGradient colors={[colors.blueSoft, colors.card2]} style={[s.topTenPoster, s.topTenFallback]}>
              <GraduationCap size={24} color={colors.blue} strokeWidth={2} />
            </LinearGradient>
          )}
          <View style={s.topTenPlay}>
            <Play size={11} color="#fff" strokeWidth={2.4} fill="#fff" />
          </View>
        </View>
        <Text style={s.topTenTitle} numberOfLines={2}>
          {course.title}
        </Text>
      </View>
    </Touchable>
  );
}

function CourseCard({
  course,
  enrolled,
  enrolling,
  continueMode,
  progress,
  wishlisted,
  canWishlist,
  onOpen,
  onEnroll,
  onToggleWishlist,
}: {
  course: LmsCourseShell;
  enrolled: boolean;
  enrolling: boolean;
  continueMode?: boolean;
  progress: CourseProgress | null;
  wishlisted: boolean;
  canWishlist: boolean;
  onOpen: () => void;
  onEnroll: () => void;
  onToggleWishlist: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const pct = progress?.pct ?? 0;
  const showProgress = (continueMode || enrolled) && pct > 0;

  return (
    <Touchable onPress={onOpen} style={s.card}>
      <View>
        {course.coverUrl ? (
          <Image source={{ uri: course.coverUrl }} style={s.cardCover} contentFit="cover" />
        ) : (
          <LinearGradient colors={gradientFor(colors.blue)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[s.cardCover, s.cardCoverFallback]}>
            <GradientIcon name="school" tone="blue" size={48} />
          </LinearGradient>
        )}
        {enrolled && (
          <View style={s.enrolledBadge}>
            <CheckCircle2 size={12} color="#fff" strokeWidth={2.2} />
            <Text style={s.enrolledBadgeText}>Enrolled</Text>
          </View>
        )}
        {canWishlist && (
          <Touchable
            onPress={onToggleWishlist}
            hitSlop={8}
            style={[s.heart, wishlisted && s.heartOn]}
            accessibilityLabel={wishlisted ? "Remove from wishlist" : "Save to wishlist"}
          >
            {/* One heart shape for both states; only the fill changes. */}
            <Heart size={16} color="#fff" strokeWidth={2} weight={wishlisted ? "filled" : "outline"} />
          </Touchable>
        )}
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.55)"]}
          style={s.cardCoverScrim}
          pointerEvents="none"
        />
        <View style={s.cardCoverFoot} pointerEvents="none">
          {/* Both pills are Views wrapping Text. As padded Texts with
              overflow:hidden they clipped their own tails on Android — which on
              a price is not a cosmetic loss but a wrong number that still looks
              like a right one. */}
          <View style={s.cardCat}>
            <Text style={s.cardCatText} numberOfLines={1}>
              {course.category || course.level || "Course"}
            </Text>
          </View>
          <View style={s.cardPrice}>
            <Text style={s.cardPriceText}>{formatPrice(course)}</Text>
          </View>
        </View>
      </View>

      <View style={s.cardBody}>
        {course.level || pct >= 100 || course.audienceGroups?.length ? (
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {course.level ? <AccentChip label={course.level} tone="blue" icon="bar-chart" /> : null}
            {pct >= 100 ? <AccentChip label="Completed" tone="mint" icon="checkmark-circle" /> : null}
            {course.audienceGroups?.length ? <SpecialProgrammeBadge compact /> : null}
          </View>
        ) : null}
        <Text style={s.cardTitle} numberOfLines={2}>
          {course.title}
        </Text>
        <Text style={s.cardMentor} numberOfLines={1}>
          {course.mentorName}
          {course.duration ? ` · ${course.duration}` : ""}
        </Text>
        {!enrolled && course.description ? (
          <Text style={s.cardDesc} numberOfLines={2}>
            {course.description}
          </Text>
        ) : null}

        {showProgress && (
          <View style={s.cardProgress}>
            <View style={s.cardProgressHead}>
              <Text style={s.cardProgressLabel}>Progress</Text>
              <Text style={s.cardProgressPct}>{pct}%</Text>
            </View>
            <ProgressBar pct={pct} />
          </View>
        )}

        <View style={s.cardFooter}>
          <View style={s.cardStats}>
            <Text style={s.cardStat}>
              <Users size={12} color={colors.muted} strokeWidth={2} /> {course.learnerCount || 0}
            </Text>
          </View>
          {continueMode || enrolled ? (
            <View style={s.cardBtn}>
              <Play size={13} color="#fff" strokeWidth={2} fill="#fff" />
              <Text style={s.cardBtnText}>{pct >= 100 ? "Review" : pct > 0 ? "Continue" : "Start course"}</Text>
            </View>
          ) : (
            <Touchable
              onPress={onEnroll}
              style={[s.cardBtn, s.cardBtnOutline]}
              disabled={enrolling}
            >
              <Text style={[s.cardBtnText, { color: colors.blue }]}>
                {enrolling ? "…" : "Enrol"}
              </Text>
            </Touchable>
          )}
        </View>
      </View>
    </Touchable>
  );
}

function CertificateCard({
  cert,
  onOpen,
}: {
  cert: LmsCertificate;
  onOpen: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const issued = cert.issuedAt
    ? new Date(cert.issuedAt).toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

  async function copyCode() {
    await Clipboard.setStringAsync(cert.verifyCode);
    haptic("success");
    toastInfo("Credential ID copied");
  }
  function share() {
    haptic("selection");
    void Share.share({
      message: `I earned a certificate for "${cert.courseTitle}" on Uniklife. Credential ID: ${cert.verifyCode}`,
    }).catch(() => {});
  }

  return (
    <Touchable onPress={onOpen} style={s.cert} accessibilityLabel={`Certificate: ${cert.courseTitle}`}>
      {/* Certificate face: brand fill (or the course art under a deep scrim)
          with a fine inner frame, like a printed credential. */}
      <View style={s.certFace}>
        {cert.coverUrl ? (
          <>
            <Image source={{ uri: cert.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <LinearGradient colors={["rgba(8,20,40,0.55)", "rgba(8,20,40,0.88)"]} style={StyleSheet.absoluteFill} />
          </>
        ) : (
          <BrandFill radius={0} style={StyleSheet.absoluteFill} />
        )}
        <View style={s.certFrame} pointerEvents="none" />
        <View style={s.certSeal}>
          <Award size={18} color={colors.gold} strokeWidth={2} />
        </View>
        <Text style={s.certKicker}>CERTIFICATE OF COMPLETION</Text>
        <Text style={s.certTitle} numberOfLines={2}>
          {cert.courseTitle}
        </Text>
        {issued ? <Text style={s.certIssued}>Issued {issued}</Text> : null}
      </View>
      <View style={s.certFooter}>
        <Touchable onPress={copyCode} style={s.certCode} hitSlop={6} accessibilityLabel="Copy credential ID">
          <Copy size={12} color={colors.muted} strokeWidth={2} />
          <Text style={s.certCodeText} numberOfLines={1}>{cert.verifyCode}</Text>
        </Touchable>
        <Touchable onPress={share} style={s.certAction} hitSlop={6} accessibilityLabel="Share certificate">
          <Share2 size={15} color={colors.blue} strokeWidth={2} />
        </Touchable>
        <View style={s.certOpen}>
          <Text style={s.certOpenText}>View</Text>
          <ChevronRight size={13} color={colors.blue} strokeWidth={2.2} />
        </View>
      </View>
    </Touchable>
  );
}

/** A certificate still being earned: muted face, a lock and progress toward it. */
function LockedCertificate({ title, pct, onOpen }: { title: string; pct: number; onOpen: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const v = Math.round(Math.min(100, Math.max(0, pct)));
  return (
    <Touchable onPress={onOpen} style={s.certLocked} accessibilityLabel={`${title}, ${v}% toward certificate`}>
      <View style={s.certLockIcon}>
        <Lock size={16} color={colors.muted} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={s.certLockedTitle} numberOfLines={1}>{title}</Text>
        <View style={s.certTrack}>
          <View style={[s.certTrackFill, { width: `${v}%` }]} />
        </View>
        <Text style={s.certLockedMeta}>{v}% done · {100 - v}% to your certificate</Text>
      </View>
      <ChevronRight size={14} color={colors.muted} strokeWidth={2.2} />
    </Touchable>
  );
}

type BoardRow = Awaited<ReturnType<typeof fetchLearningLeaderboard>>[number];

/** Top three on a podium (2 · 1 · 3): leader raised on the brand fill, medals in muted metal tones. */
function Podium({ rows, meId }: { rows: BoardRow[]; meId?: string | null }) {
  const { colors } = useTheme();
  const s = useStyles();
  const order = [rows[1], rows[0], rows[2]];
  const medal = ["#A7B0BC", colors.gold, "#B98A62"];
  const heights = [64, 88, 52];
  return (
    <View style={s.podium}>
      {order.map((r, i) => (
        <View key={r.userId} style={s.podiumCol}>
          <View style={[s.podiumAvatar, { borderColor: medal[i] }]}>
            <Avatar name={r.name} uri={r.avatarUrl || undefined} size={i === 1 ? 58 : 48} />
          </View>
          <Text style={s.podiumName} numberOfLines={1}>{r.userId === meId ? "You" : r.name}</Text>
          <Text style={s.podiumPts}>{r.points} pts</Text>
          <View style={[s.podiumBlock, { height: heights[i] }]}>
            {i === 1 ? <BrandFill radius={0} style={StyleSheet.absoluteFill} /> : null}
            <Text style={[s.podiumRank, i === 1 && { color: "#fff" }]}>{r.rank}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Empty({
  error,
  title,
  copy,
  cta,
  onCta,
}: {
  /** A failed load, not an empty list — gets its own offline glyph so the
      two don't read as the same state. */
  error?: boolean;
  title: string;
  copy: string;
  cta?: string;
  onCta?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.empty}>
      {error ? (
        <AppIcon name="cloud-offline-outline" size={36} color={colors.muted} />
      ) : (
        <BookOpen size={36} color={colors.muted} strokeWidth={1.8} />
      )}
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {cta && onCta ? (
        <Touchable onPress={onCta} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{cta}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  statPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginRight: 4,
  },
  statPillText: { fontSize: 12, fontWeight: "800", color: colors.blue },
  statPillDot: { color: colors.border, fontWeight: "700" },

  searchBlock: { marginTop: 14, gap: 10 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "500" },
  catRow: { gap: 8, paddingVertical: 2 },
  cat: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  catOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  catText: { fontSize: 12, fontWeight: "700", color: colors.muted },
  catTextOn: { color: "#fff" },

  /* Section rail — the communities hub's chip language. */
  railChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: colors.card2,
  },
  railChipOn: { backgroundColor: colors.blue },
  railChipText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  railChipTextOn: { color: "#fff" },
  railChipCount: { fontSize: 12, fontWeight: "800", color: colors.muted3 },
  railChipCountOn: { color: "#fff", opacity: 0.85 },

  /* OTT billboard */
  billboard: {
    height: 400,
    borderRadius: 24,
    borderCurve: "continuous",
    overflow: "hidden",
    backgroundColor: colors.card2,
  },
  billboardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  billboardKicker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  billboardKickerText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  billboardCat: {
    backgroundColor: "rgba(0,0,0,0.35)",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: "45%",
    overflow: "hidden",
  },
  billboardCatText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  billboardBody: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, gap: 6 },
  billboardTitle: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "900",
    letterSpacing: -0.6,
    lineHeight: 31,
  },
  billboardMeta: { color: "rgba(255,255,255,0.85)", fontSize: 12.5, fontWeight: "600" },
  billboardProgress: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  billboardTrack: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.25)",
    overflow: "hidden",
  },
  billboardFill: { height: "100%", borderRadius: 999, backgroundColor: "#fff" },
  billboardPct: { color: "#fff", fontSize: 11, fontWeight: "800", fontVariant: ["tabular-nums"] },
  billboardActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  billboardPlay: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#fff",
    paddingVertical: 13,
    borderRadius: 14,
    borderCurve: "continuous",
  },
  billboardPlayText: { color: "#0B1B33", fontWeight: "800", fontSize: 15 },
  billboardGhost: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  billboardGhostText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  billboardHeart: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },

  /* Top-10 rail */
  topTen: { flexDirection: "row", alignItems: "flex-start", width: 158 },
  topTenRank: {
    fontSize: 58,
    fontWeight: "900",
    lineHeight: 60,
    letterSpacing: -4,
    marginRight: -8,
    marginTop: 52,
    color: colors.hairline,
    fontVariant: ["tabular-nums"],
  },
  topTenPoster: { width: 104, height: 136, borderRadius: 14, borderCurve: "continuous", backgroundColor: colors.blueSoft },
  topTenFallback: { alignItems: "center", justifyContent: "center" },
  topTenPlay: {
    position: "absolute",
    left: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  topTenTitle: {
    marginTop: 7,
    fontSize: 12.5,
    fontWeight: "700",
    color: colors.text,
    lineHeight: 16,
  },

  /* Your progress card */
  progressCard: {
    marginTop: 16,
    backgroundColor: colors.card,
    borderRadius: 18,
    borderCurve: "continuous",
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  progressHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
    color: colors.blue,
  },
  progressLink: { flexDirection: "row", alignItems: "center", gap: 2 },
  progressLinkText: { fontSize: 12, fontWeight: "800", color: colors.blue },
  progressRow: { flexDirection: "row", gap: 8 },
  progressStat: { flex: 1, alignItems: "center", gap: 4 },
  progressIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blueSoft,
  },
  progressValue: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
    fontVariant: ["tabular-nums"],
  },
  progressStatLabel: { fontSize: 11, fontWeight: "700", color: colors.muted },

  section: { marginTop: 18 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  sectionSub: { fontSize: 12, color: colors.muted, marginTop: 2, fontWeight: "500" },
  sectionAction: { fontSize: 14, fontWeight: "700", color: colors.blue, marginTop: 2 },

  hero: {
    marginTop: 16,
    borderRadius: 18,
    borderCurve: "continuous",
    overflow: "hidden",
    minHeight: 220,
    backgroundColor: colors.blue,
  },
  heroInner: { padding: 18 },
  heroChip: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  heroChipText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  heroTitle: {
    marginTop: 10,
    color: "#fff",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.5,
    lineHeight: 28,
  },
  heroDesc: {
    marginTop: 8,
    color: "rgba(255,255,255,0.82)",
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "500",
  },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", marginTop: 10 },
  heroMetaText: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
  heroPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderCurve: "continuous",
  },
  heroPrimaryText: { color: colors.blue, fontWeight: "800", fontSize: 14 },
  heroSecondary: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  heroSecondaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  /* Continue rail cards */
  continueCard: {
    width: 176,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    paddingBottom: 12,
  },
  continueCover: { height: 96, width: "100%", backgroundColor: colors.blueSoft },
  continueFallback: { alignItems: "center", justifyContent: "center" },
  continuePlay: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  continuePct: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  continuePctText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  continueTitle: {
    marginTop: 9,
    paddingHorizontal: 11,
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
    lineHeight: 17,
  },
  continueMeta: {
    marginTop: 3,
    paddingHorizontal: 11,
    fontSize: 12,
    color: colors.muted,
    fontWeight: "600",
  },
  continueBar: { paddingHorizontal: 11, marginTop: 9 },
  continueLabel: {
    marginTop: 6,
    paddingHorizontal: 11,
    fontSize: 11,
    fontWeight: "800",
    color: colors.blue,
  },

  /* Shared progress bar */
  progressTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: colors.hairline,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: colors.blue },

  /* Course cards */
  grid: { gap: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cardCover: { height: 128, width: "100%", backgroundColor: colors.blueSoft },
  cardCoverFallback: { alignItems: "center", justifyContent: "center" },
  cardCoverScrim: { position: "absolute", left: 0, right: 0, bottom: 0, height: 64 },
  cardCoverFoot: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardCat: {
    backgroundColor: "rgba(0,0,0,0.35)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    maxWidth: "62%",
  },
  cardCatText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  cardPrice: {
    backgroundColor: colors.card,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  cardPriceText: {
    fontSize: 12,
    fontWeight: "900",
    // Was hardcoded #fff, so in dark mode this put near-white ink on a white
    // pill. The other whites on this card sit on scrims and stay literal.
    color: colors.text,
  },
  enrolledBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: colors.green,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  enrolledBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  heart: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  heartOn: { backgroundColor: colors.gold },
  cardBody: { padding: 13 },
  cardTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
    lineHeight: 21,
  },
  cardMentor: { marginTop: 4, fontSize: 12, color: colors.muted, fontWeight: "600" },
  cardDesc: {
    marginTop: 7,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    fontWeight: "500",
  },
  cardProgress: { marginTop: 12, gap: 6 },
  cardProgressHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardProgressLabel: { fontSize: 11, fontWeight: "800", color: colors.muted },
  cardProgressPct: { fontSize: 11, fontWeight: "900", color: colors.blue },
  cardFooter: {
    marginTop: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardStats: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardStat: { fontSize: 12, fontWeight: "700", color: colors.muted },
  cardBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.blue,
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 11,
    borderCurve: "continuous",
  },
  cardBtnOutline: {
    backgroundColor: colors.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardBtnText: { color: "#fff", fontWeight: "800", fontSize: 12 },

  /* Certificate cards */
  cert: {
    backgroundColor: colors.card,
    borderRadius: 20,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  certFace: { minHeight: 150, padding: 20, justifyContent: "flex-end", overflow: "hidden" },
  certFrame: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  certSeal: {
    position: "absolute",
    top: 18,
    right: 18,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  certKicker: { color: "rgba(255,255,255,0.72)", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  certTitle: {
    marginTop: 6,
    fontSize: 18,
    fontWeight: "800",
    color: "#fff",
    letterSpacing: -0.3,
    lineHeight: 23,
  },
  certIssued: { marginTop: 4, fontSize: 12, color: "rgba(255,255,255,0.75)", fontWeight: "600" },
  certFooter: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  certCode: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  certCodeText: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.4,
  },
  certAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blueSoft,
  },
  certOpen: { flexDirection: "row", alignItems: "center", gap: 2 },
  certOpenText: { fontSize: 13, fontWeight: "800", color: colors.blue },
  certGroup: { marginTop: 6, fontSize: 12, fontWeight: "800", color: colors.muted, letterSpacing: 0.6, textTransform: "uppercase" },
  certLocked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  certLockIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card2,
  },
  certLockedTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  certTrack: { height: 5, borderRadius: 999, backgroundColor: colors.card2, overflow: "hidden" },
  certTrackFill: { height: "100%", borderRadius: 999, backgroundColor: colors.blue },
  certLockedMeta: { fontSize: 11.5, fontWeight: "600", color: colors.muted },

  /* Leaderboard */
  youCard: { padding: 16, gap: 10, marginBottom: 6 },
  youRank: {
    minWidth: 52,
    height: 52,
    paddingHorizontal: 8,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  youRankText: { color: "#fff", fontSize: 18, fontWeight: "900", fontVariant: ["tabular-nums"] },
  youLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  youScore: { marginTop: 2, fontSize: 20, fontWeight: "900", color: "#fff", letterSpacing: -0.3 },
  youStreak: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  youStreakText: { color: "#fff", fontSize: 12.5, fontWeight: "800" },
  youMetaText: { fontSize: 11.5, fontWeight: "600", color: "rgba(255,255,255,0.78)" },

  podium: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 8 },
  podiumCol: { flex: 1, alignItems: "center", minWidth: 0 },
  podiumAvatar: { borderWidth: 2.5, borderRadius: 999, padding: 2 },
  podiumName: { marginTop: 6, fontSize: 13, fontWeight: "800", color: colors.text, maxWidth: "100%" },
  podiumPts: { fontSize: 11.5, fontWeight: "700", color: colors.muted, marginBottom: 8 },
  podiumBlock: {
    width: "100%",
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    alignItems: "center",
    paddingTop: 8,
    overflow: "hidden",
    backgroundColor: colors.card2,
  },
  podiumRank: { fontSize: 20, fontWeight: "900", color: colors.muted },

  leaderList: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderCurve: "continuous",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  leaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  leaderMe: { backgroundColor: colors.blueSoft },
  rank: { width: 26, fontSize: 14, fontWeight: "800", color: colors.muted, textAlign: "center", fontVariant: ["tabular-nums"] },
  leaderInfo: { flex: 1, minWidth: 0 },
  leaderName: { fontSize: 14, fontWeight: "800", color: colors.text },
  leaderMeta: { fontSize: 12, fontWeight: "600", color: colors.muted, marginTop: 2 },
  leaderPts: { fontSize: 14, fontWeight: "800", color: colors.text, fontVariant: ["tabular-nums"] },

  empty: {
    alignItems: "center",
    paddingVertical: 36,
    paddingHorizontal: 24,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderCurve: "continuous",
  },
  emptyTitle: { marginTop: 10, fontSize: 16, fontWeight: "800", color: colors.text },
  emptyCopy: {
    marginTop: 6,
    fontSize: 14,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: "continuous",
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
}));
