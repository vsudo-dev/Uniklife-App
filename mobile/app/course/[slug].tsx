import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { key } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shareUrls } from "@/lib/share-links";
import { Image } from "expo-image";
import {
  AppIcon,
  Play,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  ExternalLink,
  ChevronUp,
  ChevronDown,
  Lock,
} from "@/components/ui/app-icon";
import { router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { LessonPlayer } from "@/components/lesson-player";
import {
  enrollInCourse,
  fetchCompletedLessonIds,
  fetchCourseBySlug,
  lessonTypeIcon,
  markLessonComplete,
  recordLessonView,
  planMeetsCourse,
  type LmsCourse,
  type LmsLesson,
  type LmsModule,
} from "@/lib/lms";
import {
  awardCourseComplete,
  awardLessonComplete,
  loadLearningStats,
  type LearningStats,
} from "@/lib/lms-gamify";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useEntitlements } from "@/lib/entitlements";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";

type ContentTab = "curriculum" | "overview" | "resources";

export default function CourseDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.learning) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home" as never);
  }, [surfaces.ready, surfaces.learning]);

  const {
    data: bundle,
    loading,
  } = useCached(
    slug ? key("course", String(slug), userId) : null,
    async () => {
      const [c, enrolls, completed, st] = await Promise.all([
        fetchCourseBySlug(String(slug)),
        userId
          ? import("@/lib/lms").then((m) => m.fetchUserEnrollments(userId))
          : Promise.resolve([] as string[]),
        userId ? fetchCompletedLessonIds(userId) : Promise.resolve([] as string[]),
        loadLearningStats(),
      ]);
      return {
        tree: c,
        enrolled: !!c && enrolls.includes(c.id),
        done: completed,
        stats: st,
      };
    },
    { ttl: 60_000 },
  );

  const tree = bundle?.tree ?? null;
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [enrolled, setEnrolled] = useState(false);
  const [openMods, setOpenMods] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<ContentTab>("curriculum");
  const [watching, setWatching] = useState(false);
  const courseScroll = useRef<ScrollView>(null);
  const lastProgressBucket = useRef({lessonId: "", bucket: -1});
  useEffect(() => { courseScroll.current?.scrollTo({y: 0, animated: false}); }, [watching, activeLessonId]);
  const [enrolling, setEnrolling] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [, setStats] = useState<LearningStats | null>(null);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  useEffect(() => {
    if (!bundle) return;
    setEnrolled(bundle.enrolled);
    setDone(new Set(bundle.done));
    setStats(bundle.stats);
    const flat = bundle.tree?.modules.flatMap((m) => m.lessons) ?? [];
    setActiveLessonId((prev) => prev ?? flat[0]?.id ?? null);
    setOpenMods(new Set(bundle.tree?.modules.map((m) => m.id) ?? []));
  }, [bundle]);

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
  const prevLesson = activeIndex > 0 ? lessonsFlat[activeIndex - 1] : null;

  const canPlay = (l: LmsLesson) => enrolled || l.isPreview;

  const { plan } = useEntitlements(userId);
  const locked = !enrolled && !!tree && !planMeetsCourse(plan, tree.minPlan);

  useEffect(() => {
    if (!watching || !active || !tree || !canPlay(active)) return;
    void recordLessonView({
      userId,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: 0,
    });
  }, [active, tree, enrolled, userId, watching]);

  async function onEnroll() {
    if (!userId || !tree) {
      toastInfo("Sign in required", "Sign in to enroll in this course.");
      return;
    }
    setEnrolling(true);
    const ok = await enrollInCourse(userId, tree.id);
    setEnrolling(false);
    if (ok) {
      setEnrolled(true);
      toastSuccess("Enrolled", "Start learning — pick a lesson below.");
    } else {
      toastError("Enrollment failed", "Check your connection and try again.");
    }
  }

  async function onCompleteLesson() {
    if (!active || !userId || !tree) {
      if (!userId) toastInfo("Sign in required", "Sign in to track progress.");
      return;
    }
    if (!canPlay(active)) {
      toastWarn("Enroll first", "Enroll to complete lessons.");
      return;
    }
    setCompleting(true);
    const ok = await markLessonComplete(userId, active.id);
    if (ok) {
      setDone((prev) => new Set([...prev, active.id]));
      const award = await awardLessonComplete(active.id);
      setStats(award.stats);

      const nextDone = new Set([...done, active.id]);
      const allDone =
        lessonsFlat.length > 0 && lessonsFlat.every((l) => nextDone.has(l.id));
      if (allDone) {
        const courseAward = await awardCourseComplete(tree.id);
        if (courseAward.gained) {
          setStats(courseAward.stats);
        }
      }

      void recordLessonView({
        userId,
        lessonId: active.id,
        courseId: tree.id,
        completed: true,
      });
      toastSuccess("Lesson complete", "Great job! Keep progressing.");

      if (nextLesson && canPlay(nextLesson)) {
        setActiveLessonId(nextLesson.id);
      }
    } else {
      toastError("Could not save", "Progress was not saved. Try again.");
    }
    setCompleting(false);
  }

  async function selectLesson(l: LmsLesson) {
    if (!canPlay(l)) {
      const ok = await confirm({
        title: "Lesson Locked",
        message: "Enroll in this course to unlock all lessons and chapters.",
        confirmLabel: "Enroll",
        cancelLabel: "Cancel",
        tone: "brand",
      });
      if (ok) void onEnroll();
      return;
    }
    setWatching(true);
    setActiveLessonId(l.id);
  }

  function toggleMod(id: string) {
    setOpenMods((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (loading) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <ActivityIndicator color={colors.learn} size="large" />
          <Text style={s.loadingText}>Loading course…</Text>
        </View>
        <GlassHeader title="Course" />
      </View>
    );
  }

  if (!tree) {
    return (
      <View style={s.page}>
        <View style={[s.centered, { flex: 1, paddingTop: H }]}>
          <Text style={s.emptyTitle}>Course not found</Text>
          <Touchable onPress={() => backOr("/learning")} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Go back</Text>
          </Touchable>
        </View>
        <GlassHeader title="Course" />
      </View>
    );
  }

  const canWatch = !!(active && canPlay(active));
  const isReader = !!active && (active.type === "article" || !active.contentUrl?.trim());
  const isDoneActive = done.has(active?.id ?? "");
  const allResources = [...tree.resources, ...(active?.resources ?? [])];

  /* Files earns its tab only when there are files behind it. */
  const tabsToShow: { id: ContentTab; label: string }[] = [
    { id: "curriculum", label: `Chapters · ${total}` },
    { id: "overview", label: "About" },
  ];
  if (allResources.length > 0) {
    tabsToShow.push({ id: "resources", label: `Files · ${allResources.length}` });
  }

  if (!watching) return <View style={s.page}>
    <Animated.ScrollView ref={courseScroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={{paddingTop: H, paddingBottom: insets.bottom + 32}} onScroll={onScroll} scrollEventThrottle={16}>
      {tree.coverUrl ? <Image source={{uri: tree.coverUrl}} contentFit="cover" style={{width: "100%", aspectRatio: 16 / 9, backgroundColor: colors.card2}} /> : null}
      <View style={{padding: 20, gap: 14}}>
        <Text style={s.activeTitle}>{tree.title}</Text>
        <Text style={s.activeMeta}>With {tree.mentorName} · {total} lessons{tree.duration ? ` · ${tree.duration}` : ""}</Text>
        <Text style={s.panelBody}>{tree.description || "Explore the lessons in this course."}</Text>
        <Touchable disabled={enrolling || !total} style={[s.dockCompleteBtn, {minHeight: 50}]} onPress={() => { if(enrolled) { const next = lessonsFlat.find(item => !done.has(item.id)) ?? lessonsFlat[0]; if(next) void selectLesson(next); } else if(locked) router.push("/pricing" as never); else void onEnroll(); }}><Text style={s.dockCompleteText}>{!total ? "Lessons coming soon" : enrolling ? "Enrolling…" : enrolled ? (completed ? "Continue learning" : "Start course") : locked ? "View access options" : "Enroll in course"}</Text></Touchable>
        {enrolled && <Text style={s.progressLabel}>{completed} of {total} lessons completed</Text>}
        <Text style={s.readerTitle}>Course content</Text>
        <Text style={s.activeMeta}>{tree.modules.length} sections · {total} lessons</Text>
        {tree.modules.map((mod,index) => <ModuleBlock key={mod.id} module={mod} index={index} open={openMods.has(mod.id)} onToggle={() => toggleMod(mod.id)} activeId={null} done={done} enrolled={enrolled} onSelect={selectLesson} />)}
      </View>
    </Animated.ScrollView>
    <GlassHeader title="Course overview" back scrollY={scrollY} />
  </View>;

  return (
    <View style={s.page}>
      <Animated.ScrollView
        ref={courseScroll}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 120 + insets.bottom }}
        bounces={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {/* ─── 1. Stage ────────────────────────────────────────────
            One stage, and it is the real player.

            There used to be a three-way Video / Listen / Read switcher above
            this. Listen was a mockup: its rewind and forward buttons called
            toastInfo("Rewind", "15s back"), its play button flipped an icon,
            its speed pills set a value nothing read, and no audio player was
            ever constructed — so tapping play produced silence. A control that
            lies is worse than no control.

            The real player already does everything Listen promised, including
            `staysActiveInBackground`, so audio keeps going with the screen off.
            Text lessons still get the reader below, chosen automatically from
            the lesson rather than by asking the learner to pick a mode. */}
        <View style={s.cinemaFrame}>
          {canWatch && isReader ? (
            <View style={s.readerStage}>
              <Text style={s.readerTitle}>{active?.title}</Text>
              <Text style={s.readerBody}>
                {active?.bodyMd || active?.description || "No notes for this lesson yet."}
              </Text>
            </View>
          ) : canWatch && active?.contentUrl ? (
            <LessonPlayer
              key={active.id}
              url={active.contentUrl}
              provider={active.videoProvider}
              title={active.title}
              subtitle={`${tree.title}${active.durationLabel ? ` · ${active.durationLabel}` : ""}`}
              courseTitle={tree.title}
              lessonIndex={activeIndex + 1}
              totalLessons={total}
              posterUrl={active.posterUrl || tree.coverUrl}
              shareUrl={shareUrls.course(tree.slug || tree.id)}
              nextTitle={nextLesson?.title}
              prevTitle={prevLesson?.title}
              onEnded={() => void onCompleteLesson()}
              onNext={nextLesson ? () => selectLesson(nextLesson) : undefined}
              onPrev={prevLesson ? () => selectLesson(prevLesson) : undefined}
              onProgress={({ currentTime, playing: isPlaying }) => {
                const bucket = Math.floor(currentTime / 15);
                if (isPlaying && tree && active && bucket > 0 && (lastProgressBucket.current.lessonId !== active.id || lastProgressBucket.current.bucket !== bucket)) {
                  lastProgressBucket.current = {lessonId: active.id, bucket};
                  void recordLessonView({
                    userId,
                    lessonId: active.id,
                    courseId: tree.id,
                    watchedSeconds: currentTime,
                  });
                }
              }}
            />
          ) : (
            <View style={s.posterStage}>
              {tree.coverUrl ? (
                <Image
                  source={{ uri: tree.coverUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : null}
              <View style={s.posterScrim} />
              <View style={s.posterLock}>
                <Lock size={22} color="#fff" strokeWidth={2} />
              </View>
              <Text style={s.posterHint} numberOfLines={2}>
                {active ? active.title : "Select a lesson"}
              </Text>
              {!enrolled && (
                <Touchable style={s.posterEnroll} onPress={() => void onEnroll()} disabled={enrolling}>
                  <Text style={s.posterEnrollText}>
                    {enrolling ? "Enrolling…" : "Enroll free"}
                  </Text>
                </Touchable>
              )}
            </View>
          )}
        </View>

        {/* ─── 2. Where you are ──────────────────────────────────── */}
        <View style={s.lessonInfoCard}>
          <Touchable onPress={() => setWatching(false)} accessibilityLabel="Back to course overview"><Text style={s.activeMeta}>‹ Course overview</Text></Touchable>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${pct}%` }]} />
          </View>
          <Text style={s.progressLabel}>
            {total ? `Lesson ${Math.max(1, activeIndex + 1)} of ${total}` : "No lessons yet"} · {pct}% complete
          </Text>
          <Text style={s.activeTitle} numberOfLines={3}>
            {active?.title}
          </Text>
          <Text style={s.activeMeta}>
            {tree.mentorName}
            {active?.durationLabel ? ` · ${active.durationLabel}` : ""}
          </Text>
        </View>

        {/* ─── 3. Tabs ───────────────────────────────────────────────
            Files only appears when there are files. An always-present tab that
            is usually empty teaches people to stop tapping tabs. */}
        <View style={s.tabs}>
          {tabsToShow.map((t) => (
            <Touchable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[s.tab, tab === t.id && s.tabOn]}
            >
              <Text style={[s.tabText, tab === t.id && s.tabTextOn]} numberOfLines={1}>
                {t.label}
              </Text>
            </Touchable>
          ))}
        </View>

        {tab === "curriculum" && (
          <View style={s.panel}>
            {tree.modules.length === 0 ? (
              <Text style={s.panelBody}>Chapters are being prepared.</Text>
            ) : (
              tree.modules.map((mod, mi) => (
                <ModuleBlock
                  key={mod.id}
                  module={mod}
                  index={mi}
                  open={openMods.has(mod.id)}
                  onToggle={() => toggleMod(mod.id)}
                  activeId={active?.id ?? null}
                  done={done}
                  enrolled={enrolled}
                  onSelect={selectLesson}
                />
              ))
            )}
          </View>
        )}

        {tab === "overview" && (
          <View style={s.panel}>
            <Text style={s.panelBody}>
              {active?.description || tree.description || "No description for this lesson yet."}
            </Text>

            {nextLesson && (
              <Touchable style={s.upNext} onPress={() => selectLesson(nextLesson)}>
                <View style={s.upNextIcon}>
                  <Play size={13} color={colors.learn} strokeWidth={2} fill={colors.learn} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.upNextKicker}>Up next</Text>
                  <Text style={s.upNextTitle} numberOfLines={1}>
                    {nextLesson.title}
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
              </Touchable>
            )}
          </View>
        )}

        {tab === "resources" && (
          <View style={s.panel}>
            {allResources.map((r) => (
              <Touchable
                key={r.id}
                style={s.resourceRow}
                onPress={() => r.url && void Linking.openURL(r.url)}
              >
                <View style={s.resourceIcon}>
                  <FileText size={17} color={colors.learn} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.resourceTitle} numberOfLines={1}>
                    {r.title || r.fileName || "Resource"}
                  </Text>
                  <Text style={s.resourceMeta}>{r.kind}</Text>
                </View>
                <ExternalLink size={17} color={colors.muted} strokeWidth={2} />
              </Touchable>
            ))}
          </View>
        )}
      </Animated.ScrollView>

      {/* ─── 4. The dock ─────────────────────────────────────────────
          Three controls, in the order they are used: where I was, what I am
          doing, where I am going. */}
      <View style={[s.bottomDock, { paddingBottom: Math.max(12, insets.bottom) }]}>
        <Touchable
          style={[s.dockNavBtn, !prevLesson && s.dockBtnDisabled]}
          disabled={!prevLesson}
          onPress={() => prevLesson && selectLesson(prevLesson)}
          accessibilityLabel="Previous lesson"
        >
          <ChevronLeft size={18} color={colors.text} strokeWidth={2.2} />
        </Touchable>

        {canWatch ? (
          <Touchable
            style={[s.dockCompleteBtn, isDoneActive && s.dockCompleteBtnDone]}
            onPress={() => void onCompleteLesson()}
            disabled={completing}
          >
            {isDoneActive ? (
              <Check size={16} color={colors.white} strokeWidth={2.5} />
            ) : (
              <CheckCircle2 size={16} color={colors.white} strokeWidth={2.2} />
            )}
            <Text style={s.dockCompleteText}>
              {completing ? "Saving…" : isDoneActive ? "Completed" : "Mark complete"}
            </Text>
          </Touchable>
        ) : (
          <Touchable
            style={s.dockCompleteBtn}
            onPress={() => void onEnroll()}
            disabled={enrolling}
          >
            <Text style={s.dockCompleteText}>
              {enrolling ? "Enrolling…" : "Enroll free"}
            </Text>
          </Touchable>
        )}

        <Touchable
          style={[s.dockNavBtn, !nextLesson && s.dockBtnDisabled]}
          disabled={!nextLesson}
          onPress={() => nextLesson && selectLesson(nextLesson)}
          accessibilityLabel="Next lesson"
        >
          <ChevronRight size={18} color={colors.text} strokeWidth={2.2} />
        </Touchable>
      </View>

      <GlassHeader
        title={tree.title}
        subtitle={tree.mentorName}
        scrollY={scrollY}
        actions={
          <View style={s.pctPill}>
            <Text style={s.pctPillText}>{pct}%</Text>
          </View>
        }
      />
    </View>
  );
}

function ModuleBlock({
  module,
  index,
  open,
  onToggle,
  activeId,
  done,
  enrolled,
  onSelect,
}: {
  module: LmsModule;
  index: number;
  open: boolean;
  onToggle: () => void;
  activeId: string | null;
  done: Set<string>;
  enrolled: boolean;
  onSelect: (l: LmsLesson) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const modDone = module.lessons.filter((l) => done.has(l.id)).length;

  return (
    <View style={s.mod}>
      <Touchable onPress={onToggle} style={s.modHead}>
        <View style={s.modBadge}>
          <Text style={s.modBadgeText}>{index + 1}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.modTitle} numberOfLines={2}>
            {module.title}
          </Text>
          <Text style={s.modMeta}>
            {modDone}/{module.lessons.length} complete
          </Text>
        </View>
        {open ? (
          <ChevronUp size={18} color={colors.muted} strokeWidth={2.2} />
        ) : (
          <ChevronDown size={18} color={colors.muted} strokeWidth={2.2} />
        )}
      </Touchable>
      {open &&
        module.lessons.map((l, li) => {
          const locked = !enrolled && !l.isPreview;
          const isActive = l.id === activeId;
          const isDone = done.has(l.id);
          return (
            <Touchable
              key={l.id}
              onPress={() => onSelect(l)}
              style={[s.lessonRow, isActive && s.lessonRowActive]}
            >
              {isDone ? (
                <CheckCircle2 size={18} color={colors.learn} strokeWidth={2.2} />
              ) : locked ? (
                <Lock size={18} color={colors.muted} strokeWidth={2} />
              ) : (
                <AppIcon
                  name={lessonTypeIcon(l.type)}
                  size={18}
                  color={isActive ? colors.learn : colors.text}
                  strokeWidth={2}
                />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[s.lessonTitle, isActive && { color: colors.learn }]}
                  numberOfLines={2}
                >
                  {li + 1}. {l.title}
                </Text>
                <Text style={s.lessonMeta}>
                  {l.type}
                  {l.durationLabel ? ` · ${l.durationLabel}` : ""}
                  {l.isPreview ? " · Free Preview" : ""}
                </Text>
              </View>
              {!locked && (
                <Play
                  size={14}
                  color={isActive ? colors.learn : colors.muted}
                  strokeWidth={2}
                  fill={isActive ? colors.learn : colors.muted}
                />
              )}
            </Touchable>
          );
        })}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  centered: { alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  loadingText: { color: colors.muted, fontWeight: "600", marginTop: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: colors.text },

  pctPill: {
    backgroundColor: alpha(colors.learn, 0.12),
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: alpha(colors.learn, 0.28),
  },
  pctPillText: { color: colors.learn, fontSize: 12, fontWeight: "800" },

  cinemaFrame: {
    backgroundColor: "#000",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  posterStage: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#0A0A0B",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  posterScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  posterLock: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  posterHint: {
    marginTop: 12,
    color: "rgba(255,255,255,0.92)",
    fontWeight: "800",
    fontSize: 14,
    textAlign: "center",
  },
  posterEnroll: {
    marginTop: 12,
    backgroundColor: colors.learn,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  posterEnrollText: { color: "#fff", fontWeight: "900", fontSize: 13 },

  readerStage: {
    padding: 20,
    backgroundColor: colors.card,
  },
  readerTitle: { fontSize: 18, fontWeight: "900", color: colors.text, marginTop: 4 },
  readerBody: { fontSize: 14, lineHeight: 22, color: colors.text, marginTop: 10 },

  lessonInfoCard: {
    backgroundColor: colors.card,
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  progressRow: { marginBottom: 10 },
  progressLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
    marginBottom: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: colors.learn,
    borderRadius: 2,
  },
  activeTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  activeMeta: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },

  tabs: {
    flexDirection: "row",
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    marginTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  tabOn: { backgroundColor: alpha(colors.learn, 0.12) },
  tabText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: colors.learn },

  panel: {
    backgroundColor: colors.card,
    padding: 16,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.2,
  },
  panelBody: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  learnBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  learnBoxTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: colors.learn,
    textTransform: "uppercase",
    marginBottom: 10,
  },
  learnPointRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  learnPointText: { fontSize: 13, color: colors.text, flex: 1 },

  upNext: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.bg,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  upNextIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: alpha(colors.learn, 0.12),
    alignItems: "center",
    justifyContent: "center",
  },
  upNextKicker: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.learn,
    textTransform: "uppercase",
  },
  upNextTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: colors.text,
  },

  resourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  resourceIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: alpha(colors.learn, 0.12),
    alignItems: "center",
    justifyContent: "center",
  },
  resourceTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  resourceMeta: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 2,
    textTransform: "capitalize",
  },

  primaryBtn: {
    marginTop: 8,
    backgroundColor: colors.learn,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800" },

  mod: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
    marginBottom: 4,
  },
  modHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
  },
  modBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: alpha(colors.learn, 0.12),
    alignItems: "center",
    justifyContent: "center",
  },
  modBadgeText: { fontSize: 11, fontWeight: "800", color: colors.learn },
  modTitle: { fontSize: 13, fontWeight: "800", color: colors.text },
  modMeta: { fontSize: 11, fontWeight: "600", color: colors.muted, marginTop: 2 },
  lessonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 8,
    paddingRight: 4,
    borderRadius: 8,
  },
  lessonRowActive: { backgroundColor: alpha(colors.learn, 0.12) },
  lessonTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  lessonMeta: {
    fontSize: 11,
    fontWeight: "500",
    color: colors.muted,
    marginTop: 2,
    textTransform: "capitalize",
  },

  bottomDock: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 8,
  },
  dockNavBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.bg,
  },
  dockBtnDisabled: { opacity: 0.4 },
  dockNavText: { fontSize: 13, fontWeight: "700", color: colors.text },
  dockCompleteBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.learn,
    paddingVertical: 11,
    borderRadius: 10,
  },
  // Completed reads in the brand gold. It was teal — the last of the old
  // section colours on this screen.
  dockCompleteBtnDone: { backgroundColor: colors.gold },
  dockCompleteText: { color: "#fff", fontWeight: "800", fontSize: 13 },
}));
