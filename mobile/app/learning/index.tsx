import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/components/avatar";
import {
  enrollInCourse,
  fetchLearningLeaderboard,
  fetchPublishedCourses,
  fetchUserEnrollments,
  formatPrice,
  LEARN,
  type LearningLeaderEntry,
  type LmsCourseShell,
} from "@/lib/lms";
import {
  loadLearningStats,
  pushLocalScoreToLeaderboard,
  type LearningStats,
} from "@/lib/lms-gamify";
import { useSession } from "@/providers/session-provider";
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type HubTab = "home" | "catalog" | "mine" | "board";

const TABS: { id: HubTab; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "catalog", label: "Courses" },
  { id: "mine", label: "My learning" },
  { id: "board", label: "Leaders" },
];

export default function LearningScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const [courses, setCourses] = useState<LmsCourseShell[]>([]);
  const [enrolledIds, setEnrolledIds] = useState<string[]>([]);
  const [leaders, setLeaders] = useState<LearningLeaderEntry[]>([]);
  const [stats, setStats] = useState<LearningStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<HubTab>("home");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [enrolling, setEnrolling] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, st] = await Promise.all([
      fetchPublishedCourses(),
      loadLearningStats(),
    ]);
    setCourses(list);
    setStats(st);
    void pushLocalScoreToLeaderboard(st);

    if (userId) {
      const ids = await fetchUserEnrollments(userId);
      setEnrolledIds(ids);
    } else {
      setEnrolledIds([]);
    }

    const board = await fetchLearningLeaderboard(25);
    setLeaders(board);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const enrolledSet = useMemo(() => new Set(enrolledIds), [enrolledIds]);

  const mine = useMemo(
    () => courses.filter((c) => enrolledSet.has(c.id)),
    [courses, enrolledSet],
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
    list.sort(
      (a, b) =>
        (b.learnerCount || 0) - (a.learnerCount || 0) || (b.rating || 0) - (a.rating || 0),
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
    setEnrolling(courseId);
    const ok = await enrollInCourse(userId, courseId);
    setEnrolling(null);
    if (ok) {
      setEnrolledIds((ids) => (ids.includes(courseId) ? ids : [...ids, courseId]));
    }
  }

  function openCourse(c: LmsCourseShell) {
    router.push(`/course/${c.slug || c.id}` as never);
  }

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={s.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={s.backBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <View style={s.headerTitleWrap}>
          <View style={s.headerIcon}>
            <Ionicons name="school" size={18} color={LEARN.solid} />
          </View>
          <View>
            <Text style={s.headerTitle}>Learning</Text>
            <Text style={s.headerSub}>Courses · streaks · certificates</Text>
          </View>
        </View>
        {stats ? (
          <View style={s.statPill}>
            <Ionicons name="flame" size={13} color={LEARN.solid} />
            <Text style={s.statPillText}>{stats.streak}d</Text>
            <Text style={s.statPillDot}>·</Text>
            <Ionicons name="flash" size={13} color={LEARN.solid} />
            <Text style={s.statPillText}>{stats.points}</Text>
          </View>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Subnav tabs */}
      <View style={s.tabs}>
        {TABS.map((t) => {
          const on = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[s.tab, on && s.tabOn]}
            >
              <Text style={[s.tabText, on && s.tabTextOn]}>
                {t.label}
                {t.id === "mine" && mine.length > 0 ? ` ${mine.length}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator color={LEARN.solid} style={{ marginTop: 48 }} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingBottom: 40 + insets.bottom,
            paddingHorizontal: 14,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refresh()}
              tintColor={LEARN.solid}
            />
          }
        >
          {/* Search + categories (home/catalog) */}
          {(tab === "home" || tab === "catalog") && (
            <View style={s.searchBlock}>
              <View style={s.search}>
                <Ionicons name="search" size={18} color={colors.muted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search courses, mentors, skills…"
                  placeholderTextColor={colors.muted}
                  style={s.searchInput}
                />
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={s.catRow}
              >
                {categories.map((cat) => {
                  const on = category === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => {
                        setCategory(cat);
                        if (tab === "home") setTab("catalog");
                      }}
                      style={[s.cat, on && s.catOn]}
                    >
                      <Text style={[s.catText, on && s.catTextOn]}>{cat}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {/* HOME */}
          {tab === "home" && (
            <>
              {mine.length > 0 && (
                <Section
                  title="Continue learning"
                  sub="Pick up where you left off"
                  actionLabel="See all"
                  onAction={() => setTab("mine")}
                >
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 10 }}
                  >
                    {mine.slice(0, 6).map((c) => (
                      <ContinueCard key={c.id} course={c} onPress={() => openCourse(c)} />
                    ))}
                  </ScrollView>
                </Section>
              )}

              {featured && (
                <FeaturedHero
                  course={featured}
                  enrolled={enrolledSet.has(featured.id)}
                  enrolling={enrolling === featured.id}
                  onOpen={() => openCourse(featured)}
                  onEnroll={() => void enroll(featured.id)}
                />
              )}

              <Section
                title="Popular courses"
                sub={`${courses.length} published on Unikbiz`}
                actionLabel="Browse all"
                onAction={() => setTab("catalog")}
              >
                <View style={s.grid}>
                  {(popular.length ? popular : filtered).map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      enrolled={enrolledSet.has(c.id)}
                      enrolling={enrolling === c.id}
                      onOpen={() => openCourse(c)}
                      onEnroll={() => void enroll(c.id)}
                    />
                  ))}
                </View>
                {!courses.length && (
                  <Empty
                    title="No courses yet"
                    copy="Published courses from the web LMS will appear here."
                  />
                )}
              </Section>
            </>
          )}

          {/* CATALOG */}
          {tab === "catalog" && (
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
                  <CourseCard
                    key={c.id}
                    course={c}
                    enrolled={enrolledSet.has(c.id)}
                    enrolling={enrolling === c.id}
                    onOpen={() => openCourse(c)}
                    onEnroll={() => void enroll(c.id)}
                  />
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
                  ? `${mine.length} enrolled · keep your streak alive`
                  : "Enroll to build your library"
              }
            >
              {mine.length === 0 ? (
                <Empty
                  title="No enrollments yet"
                  copy="Browse the catalog and enroll — your streak starts with the first completed lesson."
                  cta="Browse courses"
                  onCta={() => setTab("catalog")}
                />
              ) : (
                <View style={s.grid}>
                  {mine.map((c) => (
                    <CourseCard
                      key={c.id}
                      course={c}
                      enrolled
                      continueMode
                      enrolling={false}
                      onOpen={() => openCourse(c)}
                      onEnroll={() => {}}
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
              {stats && (
                <View style={s.youCard}>
                  <Text style={s.youLabel}>You</Text>
                  <Text style={s.youScore}>
                    {leaders.find((r) => r.userId === userId)
                      ? `#${leaders.find((r) => r.userId === userId)!.rank}`
                      : "—"}{" "}
                    · {stats.points} pts
                  </Text>
                  <View style={s.youMeta}>
                    <Ionicons name="flame" size={14} color={LEARN.solid} />
                    <Text style={s.youMetaText}>{stats.streak}d streak</Text>
                    <Text style={s.youMetaDot}>·</Text>
                    <Text style={s.youMetaText}>
                      {stats.lessonsCompleted} lessons · {stats.coursesCompleted} courses
                    </Text>
                  </View>
                  <Text style={s.ptsHint}>+4 pts / lesson · +30 pts / course</Text>
                </View>
              )}
              {leaders.map((row) => (
                <View
                  key={row.userId}
                  style={[s.leaderRow, row.userId === userId && s.leaderMe]}
                >
                  <Text style={s.rank}>#{row.rank}</Text>
                  <Avatar name={row.name} uri={row.avatarUrl || undefined} size={40} />
                  <View style={s.leaderInfo}>
                    <Text style={s.leaderName} numberOfLines={1}>
                      {row.name}
                    </Text>
                    <Text style={s.leaderMeta}>
                      {row.lessonsCompleted} lessons · {row.streak}d streak
                    </Text>
                  </View>
                  <Text style={s.leaderPts}>{row.points} pts</Text>
                </View>
              ))}
              {!leaders.length && (
                <Empty
                  title="Leaderboard warming up"
                  copy="Complete lessons to earn points and appear here."
                />
              )}
            </Section>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Section({
  title,
  sub,
  actionLabel,
  onAction,
  children,
}: {
  title: string;
  sub?: string;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {sub ? <Text style={s.sectionSub}>{sub}</Text> : null}
        </View>
        {actionLabel && onAction ? (
          <Pressable onPress={onAction} hitSlop={8}>
            <Text style={s.sectionAction}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function FeaturedHero({
  course,
  enrolled,
  enrolling,
  onOpen,
  onEnroll,
}: {
  course: LmsCourseShell;
  enrolled: boolean;
  enrolling: boolean;
  onOpen: () => void;
  onEnroll: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Pressable onPress={onOpen} style={s.hero}>
      {course.coverUrl ? (
        <Image source={{ uri: course.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <LinearGradient
        colors={
          course.coverUrl
            ? ["rgba(15,23,42,0.92)", "rgba(15,23,42,0.55)", "rgba(15,23,42,0.3)"]
            : [LEARN.solid, "#1D4ED8", "#7C3AED"]
        }
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={s.heroInner}>
        <View style={s.heroChip}>
          <Text style={s.heroChipText}>Featured course</Text>
        </View>
        <Text style={s.heroTitle}>{course.title}</Text>
        <Text style={s.heroDesc} numberOfLines={3}>
          {course.description ||
            "A practical course for Unikbiz operators and founders — watch, practice, earn points."}
        </Text>
        <View style={s.heroMeta}>
          <Text style={s.heroMetaText}>{course.mentorName}</Text>
          {course.duration ? (
            <Text style={s.heroMetaText}> · {course.duration}</Text>
          ) : null}
          {course.rating > 0 ? (
            <Text style={s.heroMetaText}> · ★ {course.rating.toFixed(1)}</Text>
          ) : null}
          <Text style={s.heroMetaText}> · {formatPrice(course)}</Text>
        </View>
        <View style={s.heroActions}>
          <Pressable onPress={onOpen} style={s.heroPrimary}>
            <Ionicons name="play" size={16} color={LEARN.solid} />
            <Text style={s.heroPrimaryText}>
              {enrolled ? "Continue course" : "Start learning"}
            </Text>
          </Pressable>
          {!enrolled && (
            <Pressable onPress={onEnroll} style={s.heroSecondary} disabled={enrolling}>
              <Text style={s.heroSecondaryText}>
                {enrolling ? "Enrolling…" : "Enroll free access"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function ContinueCard({
  course,
  onPress,
}: {
  course: LmsCourseShell;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Pressable onPress={onPress} style={s.continueCard}>
      {course.coverUrl ? (
        <Image source={{ uri: course.coverUrl }} style={s.continueCover} contentFit="cover" />
      ) : (
        <View style={[s.continueCover, s.continueFallback]}>
          <Ionicons name="school" size={22} color={LEARN.solid} />
        </View>
      )}
      <Text style={s.continueTitle} numberOfLines={2}>
        {course.title}
      </Text>
      <Text style={s.continueMeta} numberOfLines={1}>
        {course.mentorName}
      </Text>
      <View style={s.continueCta}>
        <Ionicons name="play-circle" size={16} color={LEARN.solid} />
        <Text style={s.continueCtaText}>Continue</Text>
      </View>
    </Pressable>
  );
}

function CourseCard({
  course,
  enrolled,
  enrolling,
  continueMode,
  onOpen,
  onEnroll,
}: {
  course: LmsCourseShell;
  enrolled: boolean;
  enrolling: boolean;
  continueMode?: boolean;
  onOpen: () => void;
  onEnroll: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <Pressable onPress={onOpen} style={s.card}>
      {course.coverUrl ? (
        <Image source={{ uri: course.coverUrl }} style={s.cardCover} contentFit="cover" />
      ) : (
        <LinearGradient
          colors={[LEARN.soft, "#DBEAFE"]}
          style={[s.cardCover, s.cardCoverFallback]}
        >
          <Ionicons name="school" size={28} color={LEARN.solid} />
        </LinearGradient>
      )}
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <Text style={s.cardPrice}>{formatPrice(course)}</Text>
          {course.level ? (
            <Text style={s.cardLevel} numberOfLines={1}>
              {course.level}
            </Text>
          ) : null}
        </View>
        <Text style={s.cardTitle} numberOfLines={2}>
          {course.title}
        </Text>
        <Text style={s.cardMentor} numberOfLines={1}>
          {course.mentorName}
          {course.duration ? ` · ${course.duration}` : ""}
        </Text>
        <View style={s.cardFooter}>
          {course.rating > 0 ? (
            <Text style={s.cardRating}>★ {course.rating.toFixed(1)}</Text>
          ) : (
            <Text style={s.cardRating}>{course.learnerCount || 0} learners</Text>
          )}
          {continueMode || enrolled ? (
            <View style={s.cardBtn}>
              <Text style={s.cardBtnText}>Open</Text>
            </View>
          ) : (
            <Pressable
              onPress={onEnroll}
              style={[s.cardBtn, s.cardBtnOutline]}
              disabled={enrolling}
            >
              <Text style={[s.cardBtnText, { color: LEARN.solid }]}>
                {enrolling ? "…" : "Enroll"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}

function Empty({
  title,
  copy,
  cta,
  onCta,
}: {
  title: string;
  copy: string;
  cta?: string;
  onCta?: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.empty}>
      <Ionicons name="book-outline" size={36} color={colors.muted} />
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyCopy}>{copy}</Text>
      {cta && onCta ? (
        <Pressable onPress={onCta} style={s.emptyBtn}>
          <Text style={s.emptyBtnText}>{cta}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: LEARN.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  headerSub: { fontSize: 11, fontWeight: "600", color: colors.muted, marginTop: 1 },
  statPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: LEARN.soft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEARN.border,
  },
  statPillText: { fontSize: 12, fontWeight: "800", color: LEARN.text },
  statPillDot: { color: LEARN.border, fontWeight: "700" },

  tabs: {
    flexDirection: "row",
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  tabOn: { backgroundColor: LEARN.solid },
  tabText: { fontSize: 12.5, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: "#fff" },

  searchBlock: { marginTop: 14, gap: 10 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14.5, fontWeight: "500" },
  catRow: { gap: 8, paddingVertical: 2 },
  cat: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  catOn: { backgroundColor: LEARN.solid, borderColor: LEARN.solid },
  catText: { fontSize: 12.5, fontWeight: "700", color: colors.muted },
  catTextOn: { color: "#fff" },

  section: { marginTop: 18 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.3,
  },
  sectionSub: { fontSize: 12.5, color: colors.muted, marginTop: 2, fontWeight: "500" },
  sectionAction: { fontSize: 13, fontWeight: "700", color: LEARN.solid, marginTop: 2 },

  hero: {
    marginTop: 16,
    borderRadius: 18,
    overflow: "hidden",
    minHeight: 220,
    backgroundColor: LEARN.solid,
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
    fontSize: 13.5,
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
  },
  heroPrimaryText: { color: LEARN.solid, fontWeight: "800", fontSize: 13.5 },
  heroSecondary: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  heroSecondaryText: { color: "#fff", fontWeight: "800", fontSize: 13.5 },

  continueCard: {
    width: 168,
    backgroundColor: colors.card,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    paddingBottom: 10,
  },
  continueCover: { height: 88, width: "100%", backgroundColor: LEARN.soft },
  continueFallback: { alignItems: "center", justifyContent: "center" },
  continueTitle: {
    marginTop: 8,
    paddingHorizontal: 10,
    fontSize: 13.5,
    fontWeight: "800",
    color: colors.text,
    lineHeight: 17,
  },
  continueMeta: {
    marginTop: 3,
    paddingHorizontal: 10,
    fontSize: 11.5,
    color: colors.muted,
    fontWeight: "600",
  },
  continueCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 10,
  },
  continueCtaText: { fontSize: 12, fontWeight: "800", color: LEARN.solid },

  grid: { gap: 12 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  cardCover: { height: 140, width: "100%", backgroundColor: LEARN.soft },
  cardCoverFallback: { alignItems: "center", justifyContent: "center" },
  cardBody: { padding: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardPrice: {
    fontSize: 12,
    fontWeight: "800",
    color: LEARN.solid,
    backgroundColor: LEARN.soft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
  },
  cardLevel: { fontSize: 11, fontWeight: "600", color: colors.muted, maxWidth: "50%" },
  cardTitle: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
    letterSpacing: -0.2,
    lineHeight: 21,
  },
  cardMentor: { marginTop: 4, fontSize: 12.5, color: colors.muted, fontWeight: "600" },
  cardFooter: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardRating: { fontSize: 12.5, fontWeight: "700", color: colors.muted },
  cardBtn: {
    backgroundColor: LEARN.solid,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  cardBtnOutline: {
    backgroundColor: LEARN.soft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEARN.border,
  },
  cardBtnText: { color: "#fff", fontWeight: "800", fontSize: 12.5 },

  youCard: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEARN.border,
  },
  youLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.muted,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  youScore: {
    marginTop: 4,
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  youMeta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  youMetaText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  youMetaDot: { color: colors.hairline },
  ptsHint: { marginTop: 8, fontSize: 11, fontWeight: "600", color: LEARN.text },

  leaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  leaderMe: { backgroundColor: LEARN.soft },
  rank: {
    width: 32,
    fontSize: 13,
    fontWeight: "800",
    color: colors.muted,
  },
  leaderInfo: { flex: 1, minWidth: 0 },
  leaderName: { fontSize: 14.5, fontWeight: "800", color: colors.text },
  leaderMeta: { fontSize: 11.5, fontWeight: "600", color: colors.muted, marginTop: 2 },
  leaderPts: { fontSize: 13, fontWeight: "800", color: LEARN.solid },

  empty: {
    alignItems: "center",
    paddingVertical: 36,
    paddingHorizontal: 24,
    backgroundColor: colors.card,
    borderRadius: 16,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  emptyCopy: {
    marginTop: 6,
    fontSize: 13.5,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 19,
  },
  emptyBtn: {
    marginTop: 14,
    backgroundColor: LEARN.solid,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyBtnText: { color: "#fff", fontWeight: "800", fontSize: 13.5 },
}));
