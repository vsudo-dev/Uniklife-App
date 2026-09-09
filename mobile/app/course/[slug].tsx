import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { key, update } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shareUrls } from "@/lib/share-links";
import { Image } from "expo-image";
import {
  AppIcon,
  GraduationCap,
  Play,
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
  formatPrice,
  LEARN,
  lessonTypeIcon,
  markLessonComplete,
  recordLessonView,
  planMeetsCourse,
  coursePlanLabel,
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
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";

type ContentTab = "overview" | "curriculum" | "resources";

export default function CourseDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();

  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const userId = session?.user?.id ?? null;

  /* Same guard as the Learning hub — a course link outlives the switch. */
  const surfaces = useSurfaces();
  useEffect(() => {
    if (!surfaces.ready || surfaces.learning) return;
    if (router.canGoBack()) router.back();
    // Home, not /learning: this guard fires precisely when Learning is switched
    // off, so the hub is the one place that is certainly no better than here.
    else router.replace("/(tabs)/home" as never);
  }, [surfaces.ready, surfaces.learning]);

  /**
   * Course tree + my enrollment, completed lessons and points, in ONE wave.
   *
   * The old loader was three sequential waves: course, then enrollments+progress,
   * then stats. Only the enrollment membership check actually relates them, so all
   * four requests now go out together. A revisit paints from cache, not a spinner.
   */
  const {
    data: bundle,
    loading,
    refresh: load,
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
  const [enrolling, setEnrolling] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [stats, setStats] = useState<LearningStats | null>(null);
  const [pointsFlash, setPointsFlash] = useState<string | null>(null);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

  /**
   * Seed the interactive state from the cached payload.
   *
   * enrolled / done / stats stay local useState because completing a lesson mutates
   * them optimistically and awards points; this only supplies their server starting
   * point. activeLessonId keeps any existing selection, so a background
   * revalidation cannot yank the learner back to lesson one mid-course.
   */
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

  /* Plan gate — cumulative, so a Max member clears a Pro course. Locked never
     hides the page; preview lessons still play and Enrol becomes Upgrade. */
  const { plan } = useEntitlements(userId);
  const locked = !enrolled && !!tree && !planMeetsCourse(plan, tree.minPlan);
  const needPlan = tree ? coursePlanLabel(tree.minPlan) : "Pro";

  useEffect(() => {
    if (!active || !tree || !canPlay(active)) return;
    void recordLessonView({
      userId,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, tree?.id, enrolled]);

  async function onEnroll() {
    if (!userId || !tree) {
      toastInfo("Sign in required", "Sign in to enroll in this course.");
      return;
    }
    if (locked) {
      toastInfo(
        `This course needs ${needPlan}`,
        "Plans are managed on the web — opening unikbiz.com/pricing.",
      );
      void Linking.openURL("https://unikbiz.com/pricing");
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
      if (award.isNew && award.gained) {
        setPointsFlash(`+${award.gained} pts`);
        setTimeout(() => setPointsFlash(null), 2200);
      }
      setStats(award.stats);

      const nextDone = new Set([...done, active.id]);
      const allDone =
        lessonsFlat.length > 0 && lessonsFlat.every((l) => nextDone.has(l.id));
      if (allDone) {
        const courseAward = await awardCourseComplete(tree.id);
        if (courseAward.gained) {
          setPointsFlash(`Course complete · +${courseAward.gained} pts`);
          setStats(courseAward.stats);
        }
      }

      void recordLessonView({
        userId,
        lessonId: active.id,
        courseId: tree.id,
        completed: true,
      });
    } else {
      toastError("Could not save", "Progress was not saved. Try again.");
    }
    setCompleting(false);
  }

  async function selectLesson(l: LmsLesson) {
    if (!canPlay(l)) {
      const ok = await confirm({
        title: "Preview locked",
        message: "Enroll in this course to unlock the full curriculum.",
        confirmLabel: "Enroll",
        cancelLabel: "Cancel",
        tone: "brand",
      });
      if (ok) void onEnroll();
      return;
    }
    setActiveLessonId(l.id);
    setTab("curriculum");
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
          <ActivityIndicator color={LEARN.solid} size="large" />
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
          <GraduationCap size={40} color={colors.muted} strokeWidth={1.8} />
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

  return (
    <View style={s.page}>
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 100 + insets.bottom }}
        bounces={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        {/* Player stage — edge-to-edge cinema frame */}
        <View style={s.cinemaFrame}>
          {canWatch && active?.contentUrl ? (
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
                if (isPlaying && tree && active && Math.floor(currentTime) % 15 === 0) {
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
              <View style={s.posterPlay}>
                <Play size={32} color="#0F172A" strokeWidth={2} fill="#0F172A" style={{ marginLeft: 3 }} />
              </View>
              <Text style={s.posterHint}>
                {!enrolled && active && !active.isPreview
                  ? "Enroll free to unlock this lesson"
                  : active
                    ? active.title
                    : "Select a lesson"}
              </Text>
              {!enrolled && (
                <Touchable style={s.posterEnroll} onPress={() => void onEnroll()} disabled={enrolling}>
                  <Text style={s.posterEnrollText}>
                    {enrolling ? "Enrolling…" : locked ? `Upgrade to ${needPlan}` : `Enroll · ${formatPrice(tree)}`}
                  </Text>
                </Touchable>
              )}
            </View>
          )}
        </View>

        {/* Progress + lesson chrome */}
        <View style={s.lessonChrome}>
          <View style={s.progressRow}>
            <Text style={s.progressLabel}>
              {completed}/{total} lessons · {pct}% complete
            </Text>
            <View style={s.progressTrack}>
              <View style={[s.progressFill, { width: `${pct}%` }]} />
            </View>
          </View>

          {active ? (
            <>
              <View style={s.lessonBadgeRow}>
                {done.has(active.id) ? (
                  <View style={s.doneBadge}>
                    <CheckCircle2 size={13} color={LEARN.solid} strokeWidth={2.2} />
                    <Text style={s.doneBadgeText}>Completed</Text>
                  </View>
                ) : active.isPreview ? (
                  <View style={s.previewBadge}>
                    <Text style={s.previewBadgeText}>Preview</Text>
                  </View>
                ) : null}
                <Text style={s.lessonIndex}>
                  Lesson {Math.max(1, activeIndex + 1)} of {total || 1}
                </Text>
              </View>
              <Text style={s.activeTitle}>{active.title}</Text>
              {active.durationLabel ? (
                <Text style={s.activeMeta}>{active.durationLabel} · {tree.mentorName}</Text>
              ) : (
                <Text style={s.activeMeta}>{tree.mentorName}</Text>
              )}
              {active.description ? (
                <Text style={s.activeDesc}>{active.description}</Text>
              ) : null}
              {active.bodyMd && !active.contentUrl ? (
                <Text style={s.bodyMd}>{active.bodyMd}</Text>
              ) : null}
            </>
          ) : null}

          <View style={s.lessonActions}>
            <Touchable
              style={[s.navBtn, !prevLesson && s.navBtnDisabled]}
              disabled={!prevLesson}
              onPress={() => prevLesson && selectLesson(prevLesson)}
            >
              <ChevronLeft size={18} color={colors.text} strokeWidth={2.2} />
              <Text style={s.navBtnText}>Prev</Text>
            </Touchable>

            {canWatch ? (
              <Touchable
                style={[s.completeBtn, done.has(active!.id) && s.completeBtnDone]}
                onPress={() => void onCompleteLesson()}
                disabled={completing || done.has(active!.id)}
              >
                <CheckCircle2
                  size={18}
                  color="#fff"
                  strokeWidth={2.2}
                />
                <Text style={s.completeBtnText}>
                  {completing
                    ? "Saving…"
                    : done.has(active!.id)
                      ? "Completed"
                      : "Mark complete"}
                </Text>
              </Touchable>
            ) : (
              <Touchable
                style={s.completeBtn}
                onPress={() => void onEnroll()}
                disabled={enrolling}
              >
                <Text style={s.completeBtnText}>
                  {enrolling ? "Enrolling…" : "Enroll to learn"}
                </Text>
              </Touchable>
            )}

            <Touchable
              style={[s.navBtn, !nextLesson && s.navBtnDisabled]}
              disabled={!nextLesson}
              onPress={() => nextLesson && selectLesson(nextLesson)}
            >
              <Text style={s.navBtnText}>Next</Text>
              <ChevronRight size={18} color={colors.text} strokeWidth={2.2} />
            </Touchable>
          </View>

          {/* Up next strip */}
          {nextLesson ? (
            <Touchable style={s.upNext} onPress={() => selectLesson(nextLesson)}>
              <View style={s.upNextIcon}>
                <Play size={14} color={LEARN.solid} strokeWidth={2} fill={LEARN.solid} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.upNextKicker}>Up next</Text>
                <Text style={s.upNextTitle} numberOfLines={1}>
                  {nextLesson.title}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          ) : null}
        </View>

        {/* Content tabs */}
        <View style={s.tabs}>
          {(
            [
              { id: "curriculum" as const, label: "Curriculum" },
              { id: "overview" as const, label: "Overview" },
              { id: "resources" as const, label: "Resources" },
            ] as const
          ).map((t) => (
            <Touchable
              key={t.id}
              onPress={() => setTab(t.id)}
              style={[s.tab, tab === t.id && s.tabOn]}
            >
              <Text style={[s.tabText, tab === t.id && s.tabTextOn]}>{t.label}</Text>
            </Touchable>
          ))}
        </View>

        {tab === "overview" && (
          <View style={s.panel}>
            <Text style={s.panelTitle}>{tree.title}</Text>
            <Text style={s.panelMeta}>
              {tree.mentorName}
              {tree.level ? ` · ${tree.level}` : ""}
              {tree.duration ? ` · ${tree.duration}` : ""}
              {` · ${formatPrice(tree)}`}
            </Text>
            <Text style={s.panelBody}>
              {tree.description ||
                "Practical lessons for Indian businesses — watch, practice, and earn Learning points."}
            </Text>
            <View style={s.statGrid}>
              <MiniStat label="Lessons" value={String(total)} />
              <MiniStat label="Modules" value={String(tree.modules.length)} />
              <MiniStat label="Learners" value={String(tree.learnerCount || 0)} />
            </View>
            {!enrolled && (
              <Touchable
                style={s.enrollWide}
                onPress={() => void onEnroll()}
                disabled={enrolling}
              >
                <Text style={s.enrollWideText}>
                  {enrolling ? "Enrolling…" : locked ? `Upgrade to ${needPlan}` : `Enroll · ${formatPrice(tree)}`}
                </Text>
              </Touchable>
            )}
          </View>
        )}

        {tab === "curriculum" && (
          <View style={s.panel}>
            {tree.modules.length === 0 ? (
              <Text style={s.panelBody}>Curriculum is being prepared.</Text>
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

        {tab === "resources" && (
          <View style={s.panel}>
            {[
              ...tree.resources,
              ...(active?.resources ?? []),
            ].length === 0 ? (
              <Text style={s.panelBody}>No downloads yet for this course.</Text>
            ) : (
              [...tree.resources, ...(active?.resources ?? [])].map((r) => (
                <Touchable
                  key={r.id}
                  style={s.resourceRow}
                  onPress={() => r.url && void Linking.openURL(r.url)}
                >
                  <View style={s.resourceIcon}>
                    <FileText size={18} color={LEARN.solid} strokeWidth={2} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.resourceTitle}>{r.title || r.fileName || "Resource"}</Text>
                    <Text style={s.resourceMeta}>{r.kind}</Text>
                  </View>
                  <ExternalLink size={18} color={colors.muted} strokeWidth={2} />
                </Touchable>
              ))
            )}
          </View>
        )}
      </Animated.ScrollView>

      <GlassHeader
        title={tree.title}
        subtitle={tree.mentorName}
        scrollY={scrollY}
        actions={
          pointsFlash ? (
            <View style={s.flash}>
              <Text style={s.flashText}>{pointsFlash}</Text>
            </View>
          ) : (
            <View style={s.pctPill}>
              <Text style={s.pctPillText}>{pct}%</Text>
            </View>
          )
        }
      />
    </View>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const s = useStyles();

  return (
    <View style={s.miniStat}>
      <Text style={s.miniStatValue}>{value}</Text>
      <Text style={s.miniStatLabel}>{label}</Text>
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
            {modDone}/{module.lessons.length} lessons
          </Text>
        </View>
        {open ? (
          <ChevronUp size={18} color={colors.muted} strokeWidth={2.2} />
        ) : (
          <ChevronDown size={18} color={colors.muted} strokeWidth={2.2} />
        )}
      </Touchable>
      {open &&
        module.lessons.map((l) => {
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
                <CheckCircle2 size={20} color={LEARN.solid} strokeWidth={2.2} />
              ) : locked ? (
                <Lock size={20} color={colors.muted} strokeWidth={2} />
              ) : (
                <AppIcon
                  name={lessonTypeIcon(l.type)}
                  size={20}
                  color={isActive ? LEARN.solid : colors.text}
                  strokeWidth={2}
                />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[s.lessonTitle, isActive && { color: LEARN.solid }]}
                  numberOfLines={2}
                >
                  {l.title}
                </Text>
                <Text style={s.lessonMeta}>
                  {l.type}
                  {l.durationLabel ? ` · ${l.durationLabel}` : ""}
                  {l.isPreview ? " · Preview" : ""}
                </Text>
              </View>
              {!locked && (
                <Play
                  size={16}
                  color={isActive ? LEARN.solid : colors.muted}
                  strokeWidth={2}
                  fill={isActive ? LEARN.solid : colors.muted}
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

  flash: {
    backgroundColor: LEARN.soft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEARN.border,
  },
  flashText: { fontSize: 12, fontWeight: "800", color: LEARN.text },
  pctPill: {
    backgroundColor: LEARN.soft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LEARN.border,
  },
  pctPillText: { color: LEARN.text, fontSize: 12, fontWeight: "800" },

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
  posterPlay: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  posterHint: {
    marginTop: 14,
    color: "rgba(255,255,255,0.92)",
    fontWeight: "800",
    fontSize: 14,
    textAlign: "center",
    letterSpacing: -0.2,
  },
  posterEnroll: {
    marginTop: 14,
    backgroundColor: LEARN.solid,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  posterEnrollText: { color: "#fff", fontWeight: "900", fontSize: 14 },

  lessonChrome: {
    backgroundColor: colors.card,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  lessonBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  doneBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: LEARN.soft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  doneBadgeText: { fontSize: 11, fontWeight: "800", color: LEARN.text },
  previewBadge: {
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  previewBadgeText: { fontSize: 11, fontWeight: "800", color: colors.blue },
  lessonIndex: { fontSize: 12, fontWeight: "700", color: colors.muted },
  upNext: {
    marginTop: 14,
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
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: LEARN.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  upNextKicker: {
    fontSize: 11,
    fontWeight: "800",
    color: LEARN.solid,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  upNextTitle: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "800",
    color: colors.text,
  },
  progressRow: { marginBottom: 12 },
  progressLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    marginBottom: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bg,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: LEARN.solid,
    borderRadius: 3,
  },
  activeTitle: {
    fontSize: 18,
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
  activeDesc: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    fontWeight: "500",
  },
  bodyMd: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 22,
    color: colors.text,
  },
  lessonActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
  },
  navBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.bg,
  },
  navBtnDisabled: { opacity: 0.4 },
  navBtnText: { fontSize: 14, fontWeight: "700", color: colors.text },
  completeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: LEARN.solid,
    paddingVertical: 12,
    borderRadius: 12,
  },
  completeBtnDone: { backgroundColor: "#0F766E" },
  completeBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  tabs: {
    flexDirection: "row",
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
    marginTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairline,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
  },
  tabOn: { backgroundColor: LEARN.soft },
  tabText: { fontSize: 14, fontWeight: "700", color: colors.muted },
  tabTextOn: { color: LEARN.solid },

  panel: {
    backgroundColor: colors.card,
    padding: 14,
    marginTop: 0,
  },
  panelTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
    letterSpacing: -0.3,
  },
  panelMeta: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "600",
    color: colors.muted,
  },
  panelBody: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    fontWeight: "500",
  },
  statGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 16,
  },
  miniStat: {
    width: "47%",
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 12,
  },
  miniStatValue: {
    fontSize: 18,
    fontWeight: "900",
    color: colors.text,
  },
  miniStatLabel: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
  },
  enrollWide: {
    marginTop: 16,
    backgroundColor: LEARN.solid,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  enrollWideText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  primaryBtn: {
    marginTop: 8,
    backgroundColor: LEARN.solid,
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
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: LEARN.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  modBadgeText: { fontSize: 12, fontWeight: "800", color: LEARN.solid },
  modTitle: { fontSize: 14, fontWeight: "800", color: colors.text },
  modMeta: { fontSize: 12, fontWeight: "600", color: colors.muted, marginTop: 2 },
  lessonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingLeft: 8,
    paddingRight: 4,
    borderRadius: 10,
  },
  lessonRowActive: { backgroundColor: LEARN.soft },
  lessonTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  lessonMeta: {
    fontSize: 11,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 2,
    textTransform: "capitalize",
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
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: LEARN.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  resourceTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  resourceMeta: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 2,
    textTransform: "capitalize",
  },
}));
