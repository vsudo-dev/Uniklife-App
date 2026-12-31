import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gradientFor } from "@/lib/color";
import {
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Text,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import * as WebBrowser from "expo-web-browser";
import { Touchable } from "@/components/ui/press";
import { AccentChip, GradientIcon, StatTile } from "@/components/ui/premium";
import { storage } from "@/lib/storage";
import { key, update as updateCache } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shareUrls } from "@/lib/share-links";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Avatar } from "@/components/avatar";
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
  Star,
  Sparkles,
  Clock,
  BookOpen,
  Award,
  Users,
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
import { XpBurstOverlay } from "@/components/xp-burst";
import {
  enrollInCourseResult,
  fetchCompletedLessonIds,
  fetchCourseBySlug,
  fetchRestrictedCourseStub,
  lessonTypeIcon,
  markLessonComplete,
  recordLessonView,
  courseAllowsLevel,
  courseAudienceLabel,
  detectVideoProvider,
  resolvePlayback,
  lessonLockCopy,
  lessonArtwork,
  releaseLabel,
  cohortNotStarted,
  watchRequirementMet,
  type LmsCourse,
  type LmsLesson,
  type LmsModule,
} from "@/lib/lms";
import {
  claimLearningXp,
  crossedLessonMilestones,
  mergeBursts,
  type LmsXpKind,
  type XpBurst,
} from "@/lib/lms-xp";
import { useSession } from "@/providers/session-provider";
import { useSurfaces } from "@/lib/surfaces";
import { useMemberLevel } from "@/lib/use-member-level";
import { useMyMembership } from "@/lib/my-membership";
import { AccessEndedNotice } from "@/components/access-ended-notice";
import { alpha } from "@/lib/color";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { usePlayer } from "@/providers/player-provider";
import { haptic } from "@/lib/haptics";
import { cancelPurchase, myPurchases } from "@/lib/purchases";
import { findOfferSlug } from "@/lib/enrol";
import { useEnrolCheckout, useOnAppForeground } from "@/lib/use-enrol";
import { EnrolSheet, type EnrolOutcome } from "@/components/enrol/enrol-sheet";
import { ProgrammeAccessNotice, SpecialProgrammeBadge, useCourseGroupAccess } from "@/components/learning/programme-access";
import { toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";

type ContentTab = "curriculum" | "overview" | "resources";

/* Inline preview for a document resource — the app equivalent of document-preview.ts
   on web. A Drive link reuses Drive's own universal viewer (same URL shape already
   used for Drive videos in this app); a direct PDF renders as-is (every mobile
   WebView has a native PDF renderer); a direct Office file goes through Microsoft's
   Office Online viewer. Anything else returns null — the caller falls back to
   opening the link in the in-app browser sheet, never a dead end. */
function resolveDocPreview(url: string, fileName?: string | null): { src: string } | null {
  const raw = (url || "").trim();
  if (!raw) return null;
  if (raw.includes("drive.google.com") || raw.includes("docs.google.com")) {
    const id = raw.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] || raw.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1];
    if (id) return { src: `https://drive.google.com/file/d/${id}/preview` };
  }
  const name = fileName || raw;
  if (/\.pdf(?:[?#]|$)/i.test(name)) {
    // `navpanes=0` alone can leave an empty gray sidebar stub instead of closing it;
    // pairing it with `view=FitH` collapses the panel to a clean, full-width page
    // (confirmed by direct testing on web — harmless no-op where unsupported).
    const sep = raw.includes("#") ? "&" : "#";
    return { src: `${raw}${sep}view=FitH&navpanes=0&toolbar=0` };
  }
  if (/\.(ppt|pptx|doc|docx|xls|xlsx)(?:[?#]|$)/i.test(name)) {
    return { src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(raw)}` };
  }
  return null;
}

export default function CourseDetailScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const {
    activeLesson,
    player: contextPlayer,
    openLesson,
    minimize,
    updatePlayback,
    close: closePlayer,
  } = usePlayer();

  const { slug, watch, enrol: enrolParam } = useLocalSearchParams<{ slug: string; watch?: string; enrol?: string }>();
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
    refresh: refreshCourse,
  } = useCached(
    slug ? key("course", String(slug), userId) : null,
    async () => {
      const [c, enrolls, completed] = await Promise.all([
        fetchCourseBySlug(String(slug)),
        userId
          ? import("@/lib/lms").then((m) => m.fetchUserEnrollments(userId))
          : Promise.resolve([] as string[]),
        userId ? fetchCompletedLessonIds(userId) : Promise.resolve([] as string[]),
      ]);
      return {
        tree: c,
        enrolled: !!c && enrolls.includes(c.id),
        done: completed,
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
  const watchPct = useRef(0);
  const xpClaimed = useRef(new Set<string>());
  const [xpBurst, setXpBurst] = useState<XpBurst | null>(null);
  const xpQueue = useRef<XpBurst[]>([]);
  useEffect(() => { courseScroll.current?.scrollTo({y: 0, animated: false}); }, [watching, activeLessonId]);
  const [enrolling, setEnrolling] = useState(false);
  const [enrolSheet, setEnrolSheet] = useState(false);
  const [completing, setCompleting] = useState(false);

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
    const flat = bundle.tree?.modules.flatMap((m) => m.lessons) ?? [];
    setActiveLessonId((prev) => prev ?? flat[0]?.id ?? null);
    setOpenMods(new Set(bundle.tree?.modules[0] ? [bundle.tree.modules[0].id] : []));
  }, [bundle]);

  const lessonsFlat = useMemo(
    () => tree?.modules.flatMap((m) => m.lessons) ?? [],
    [tree],
  );
  const active: LmsLesson | null =
    lessonsFlat.find((l) => l.id === activeLessonId) ?? lessonsFlat[0] ?? null;

  // Minimum-watch rule (0258): furthest point reached in the active lesson (0..1).
  const [watchMax, setWatchMax] = useState(0);
  const watchMaxRef = useRef(0);
  useEffect(() => {
    watchMaxRef.current = 0;
    setWatchMax(0);
  }, [active?.id]);
  const bumpWatch = (ratio: number) => {
    if (!(ratio > watchMaxRef.current)) return;
    watchMaxRef.current = Math.min(1, ratio);
    setWatchMax(watchMaxRef.current);
  };
  const minWatchPct = tree?.minWatchPct ?? 0;
  const watchBlocked = !!active && !watchRequirementMet(active.type, minWatchPct, watchMax);
  const cohortStartAt = tree?.releaseMode === "cohort" ? tree.cohortStartAt : null;
  const cohortPending = cohortNotStarted(cohortStartAt) ? cohortStartAt : null;

  const total = lessonsFlat.length;
  const completed = lessonsFlat.filter((l) => done.has(l.id)).length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const activeIndex = active ? lessonsFlat.findIndex((l) => l.id === active.id) : -1;
  const nextLesson = activeIndex >= 0 ? lessonsFlat[activeIndex + 1] : null;
  const prevLesson = activeIndex > 0 ? lessonsFlat[activeIndex - 1] : null;

  const canPlay = (l: LmsLesson) => (enrolled || l.isPreview) && !l.locked;
  const canWatch = !!(active && canPlay(active));
  const isReader = !!active && (active.type === "article" || !active.contentUrl?.trim());

  /* Showing-state lives in a ref, not the xpBurst state: claims resolve
     asynchronously (lesson_complete then chapter_50 then course_complete), so
     the closure that pushes a burst often still sees xpBurst === null. It then
     replaced the card on screen instead of queueing — a second haptic on top
     of the first and the first award never seen. */
  const xpShowing = useRef(false);
  function pushXpBurst(next: XpBurst) {
    if (xpShowing.current) {
      xpQueue.current.push(next);
      return;
    }
    xpShowing.current = true;
    setXpBurst(next);
  }
  function onXpBurstDone() {
    const next = xpQueue.current.shift() ?? null;
    xpShowing.current = !!next;
    setXpBurst(next);
  }

  async function claimXpKinds(kinds: LmsXpKind[], subjectId: string) {
    if (!userId || !subjectId || kinds.length === 0) return;
    const hits: XpBurst[] = [];
    for (const kind of kinds) {
      const key = `${kind}:${subjectId}`;
      if (xpClaimed.current.has(key)) continue;
      xpClaimed.current.add(key);
      const hit = await claimLearningXp(kind, subjectId);
      if (hit) hits.push(hit);
    }
    const merged = mergeBursts(hits);
    if (merged) pushXpBurst(merged);
  }

  async function claimWatchPct(nextPct: number, lesson: LmsLesson) {
    const kinds = crossedLessonMilestones(watchPct.current, nextPct);
    watchPct.current = Math.max(watchPct.current, nextPct);
    if (!kinds.length) return;
    await claimXpKinds(kinds, lesson.id);
    if (kinds.includes("lesson_complete") && tree) {
      const mod = tree.modules.find((m) =>
        m.lessons.some((l) => l.id === lesson.id),
      );
      if (mod && mod.lessons.length > 0) {
        const finished = mod.lessons.filter(
          (l) => done.has(l.id) || l.id === lesson.id,
        ).length;
        if (finished / mod.lessons.length >= 0.5) {
          await claimXpKinds(["chapter_50"], mod.id);
        }
      }
    }
  }
  const advanceAfterRefresh = useRef<string | null>(null);
  useEffect(() => {
    const id = advanceAfterRefresh.current;
    if (!id) return;
    const fresh = lessonsFlat.find((l) => l.id === id);
    if (!fresh) return;
    advanceAfterRefresh.current = null;
    if (!fresh.locked) {
      watchPct.current = 0;
      setActiveLessonId(id);
    } else if (fresh.lockReason === "scheduled") {
      toastInfo("Next lesson is scheduled", lessonLockCopy(fresh, { enrolled: true, cohortStartAt })?.label ?? "");
    }
  }, [lessonsFlat]);

  const resumed = useRef(false);
  useEffect(() => {
    if (loading || !enrolled || watch !== "1" || resumed.current) return;
    if (activeLesson && (activeLesson.courseSlug === slug || activeLesson.courseId === tree?.id)) {
      resumed.current = true;
      setActiveLessonId(activeLesson.lessonId);
      setWatching(true);
      return;
    }
    const next = lessonsFlat.find((lesson) => !done.has(lesson.id)) ?? lessonsFlat[0];
    if (next) {
      resumed.current = true;
      setActiveLessonId(next.id);
      setWatching(true);
    }
  }, [loading, enrolled, watch, lessonsFlat, done, activeLesson, slug, tree?.id]);

  const resumeKey = active ? `lesson-resume:${userId || "guest"}:${active.id}` : "";
  const startAt = useMemo(() => {
    if (!resumeKey || done.has(activeLessonId || "")) return 0;
    try {
      const saved = storage.get<number>(resumeKey, 0);
      return Number.isFinite(saved) ? Math.max(0, saved) : 0;
    } catch {
      return 0;
    }
  }, [resumeKey, activeLessonId, done]);

  /*
   * A YouTube/Vimeo/gdrive URL is not a video file expo-video can decode —
   * it is a page. Passing every lesson to PlayerProvider as "native" (as
   * this once did) made the provider try to stand up a real decoder against
   * that URL regardless: the decoder went nowhere, and the mini player's
   * play/pause ended up wired to that dead decoder instead of the actual
   * embed on screen, which is why pressing it did nothing. Resolving the
   * same way `LessonPlayer` itself does keeps the two in agreement.
   */
  const playbackMode = useMemo(() => {
    if (!active?.contentUrl) return "native" as const;
    const resolved = resolvePlayback(
      active.contentUrl,
      active.videoProvider ?? detectVideoProvider(active.contentUrl),
    );
    return resolved.mode === "video" ? ("native" as const) : ("embed" as const);
  }, [active?.contentUrl, active?.videoProvider]);

  // Sync active lesson with PlayerProvider when watching
  useEffect(() => {
    if (!watching || !active || !tree || !canPlay(active) || isReader || !active.contentUrl) return;
    if (activeLesson?.lessonId === active.id) return;
    openLesson(
      {
        courseId: tree.id,
        courseSlug: tree.slug || tree.id,
        courseTitle: tree.title,
        lessonId: active.id,
        lessonTitle: active.title,
        videoUrl: active.contentUrl,
        posterUrl: lessonArtwork(active.contentUrl, active.posterUrl, tree.coverUrl),
        mentorName: tree.mentorName,
        lessonIndex: activeIndex + 1,
        totalLessons: total,
        mode: playbackMode,
        // Encrypted lesson: PlayerProvider asks the server for the stream.
        secure: active.videoProvider === "secure",
        // Drive video played by our own player: PlayerProvider asks the server for a fresh URL (and re-asks before it expires).
        driveStream: active.videoProvider === "drive_stream",
        shareUrl: shareUrls.course(tree.slug || tree.id),
      },
      startAt,
    );
  }, [
    watching,
    active?.id,
    tree?.id,
    enrolled,
    isReader,
    activeIndex,
    total,
    startAt,
    openLesson,
    activeLesson?.lessonId,
    playbackMode,
  ]);

  /* An article or an unplayable lesson has nothing to play: stop this
     course's video instead of letting it keep talking under the page. */
  useEffect(() => {
    if (!watching || !active || !tree) return;
    if ((isReader || !canPlay(active)) && activeLesson && activeLesson.courseId === tree.id) closePlayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching, active?.id, isReader, tree?.id]);

  const watchingRef = useRef(watching);
  const activeRef = useRef(active);
  const canWatchRef = useRef(canWatch);
  useEffect(() => {
    watchingRef.current = watching;
    activeRef.current = active;
    canWatchRef.current = canWatch;
  });

  const handleBack = useCallback(() => {
    if (watchingRef.current && activeRef.current && canWatchRef.current) {
      minimize();
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/learning" as never);
    }
  }, [minimize]);

  useEffect(() => {
    return () => {
      if (watchingRef.current && activeRef.current && canWatchRef.current) {
        minimize();
      }
    };
  }, [minimize]);

  const memberLevel = useMemberLevel();
  const myMembership = useMyMembership();
  /* A course narrowed to particular member levels. The page still reads —
     a shared link should not dead-end — but enrolment is refused here and
     again by the database trigger. Already-enrolled members are never locked
     out: that access was a deliberate staff grant. */
  const locked = !enrolled && !!tree && (!courseAllowsLevel(tree, memberLevel, myMembership) || myMembership?.expired === true);
  /* Paid courses cannot be self-enrolled (DB-enforced): "Enrol" opens web
     checkout in the system browser; the gateway confirmation creates the
     enrolment. An offline request awaiting staff ("pending") still blocks the
     CTA and can be cancelled. */
  const isPaid = !!tree && !tree.isFree && tree.price > 0;
  const buyLabel = isPaid && tree ? `Enrol · ₹${tree.price.toLocaleString("en-IN")}` : "";
  const [pendingBuyId, setPendingBuyId] = useState<string | null>(null);
  const [purchaseTick, setPurchaseTick] = useState(0);
  const groupAccess = useCourseGroupAccess(tree?.id, (tree?.audienceGroups?.length ?? 0) > 0);

  useEffect(() => {
    if (!isPaid || enrolled || !userId || !tree?.id) return;
    let alive = true;
    void myPurchases()
      .then(({ data: rows }) => {
        if (!alive) return;
        const hit = rows.find((row) => row.kind === "course" && row.courseId === tree.id && row.status === "pending");
        setPendingBuyId(hit ? hit.id : null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isPaid, enrolled, userId, tree?.id, purchaseTick]);

  const afterCheckout = useCallback(async () => {
    setPurchaseTick((n) => n + 1);
    await refreshCourse();
  }, [refreshCourse]);
  useOnAppForeground(() => {
    if (isPaid && !enrolled) void afterCheckout();
  });
  const { enrol: openCheckout } = useEnrolCheckout(afterCheckout);

  /* ?enrol=1 — sent by the Learning hub / cards for a course that needs the
     Enrol sheet (paid, or not yet enrolled). Opens it once the course loads. */
  const enrolParamHandled = useRef(false);
  useEffect(() => {
    if (enrolParam !== "1" || enrolParamHandled.current || !tree || !userId) return;
    enrolParamHandled.current = true;
    if (!enrolled) setEnrolSheet(true);
  }, [enrolParam, tree, userId, enrolled]);

  /* `quiet` = called from the enrol sheet, which shows the outcome itself
     instead of a toast. The rules and calls are identical either way. */
  async function onBuy(quiet = false): Promise<EnrolOutcome> {
    if (!tree || enrolling) return { kind: "handoff" };
    if (groupAccess?.expired) {
      if (!quiet) toastInfo("Access ended", "Your access to this special programme has ended.");
      return { kind: "error", message: "Your access to this special programme has ended." };
    }
    setEnrolling(true);
    try {
      const offerSlug = await findOfferSlug({ courseId: tree.id });
      if (!offerSlug) {
        if (!quiet) toastError("Not open for enrolment", "This course is not open for enrolment right now.");
        return { kind: "error", message: "This course is not open for enrolment right now." };
      }
      await openCheckout(offerSlug);
      return { kind: "handoff" };
    } finally {
      setEnrolling(false);
    }
  }

  async function onCancelBuy(): Promise<boolean> {
    if (!pendingBuyId || enrolling) return false;
    setEnrolling(true);
    try {
      const res = await cancelPurchase(pendingBuyId);
      if (!res.ok) throw new Error(res.error);
      setPendingBuyId(null);
      toastInfo("Request cancelled", "You can ask again any time.");
      return true;
    } catch {
      toastError("Could not cancel", "Try again in a moment.");
      return false;
    } finally {
      setEnrolling(false);
    }
  }

  useEffect(() => {
    if (!watching || !active || !tree || !canPlay(active)) return;
    void recordLessonView({
      userId,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: 0,
    });
  }, [active, tree, enrolled, userId, watching]);

  /* Enrol, then (optionally) open a lesson. Starting a lesson on a free course
     comes through here with that lesson, so the member is enrolled silently.
     Paid and level-gated courses never auto-enrol. */
  async function onEnroll(openLesson?: LmsLesson, quiet = false): Promise<EnrolOutcome> {
    if (enrolling) return { kind: "handoff" };
    if (!userId || !tree) {
      if (!quiet) toastInfo("Sign in required", "Sign in to enrol in this course.");
      return { kind: "error", message: "Sign in to enrol in this course." };
    }
    if (locked) {
      if (!quiet)
        toastInfo(
          `This course is for ${courseAudienceLabel(tree)}`,
          "Ask your Uniklife mentor about joining that programme.",
        );
      return { kind: "error", message: `This course is for ${courseAudienceLabel(tree)}.` };
    }
    if (isPaid) {
      if (pendingBuyId) {
        if (!quiet) toastInfo("Enrolment pending","You'll get access once your payment is confirmed.");
        return { kind: "handoff" };
      }
      if (quiet) return onBuy(true);
      void onBuy();
      return { kind: "handoff" };
    }
    setEnrolling(true);
    try {
      const res = await enrollInCourseResult(userId, tree.id);
      if (!res.ok) {
        if (!quiet) toastError("Could not enrol", res.error);
        return { kind: "error", message: res.error || "Could not enrol. Please try again." };
      }
      setEnrolled(true);
      /* The course bundle and the hub are cached; without this a revalidation
         or a revisit within the TTL put "Enroll" back on screen. */
      const courseId = tree.id;
      updateCache<{ enrolled: boolean }>(key("course", String(slug), userId), (cur) =>
        cur ? { ...cur, enrolled: true } : cur,
      );
      updateCache<{ enrolledIds: string[] }>(key("learning-hub", userId), (cur) =>
        cur && !cur.enrolledIds.includes(courseId) ? { ...cur, enrolledIds: [...cur.enrolledIds, courseId] } : cur,
      );
      if (openLesson && !openLesson.locked) {
        openLessonNow(openLesson);
        if (!res.already) toastSuccess("Enrolled", "Enjoy the course.");
      } else if (!openLesson && !quiet) {
        toastSuccess(res.already ? "Already enrolled" : "Enrolled", "Start learning — pick a lesson below.");
      }
      return { kind: "done" };
    } finally {
      setEnrolling(false);
    }
  }

  async function onCompleteLesson(opts: { ended?: boolean } = {}) {
    if (!active || !userId || !tree) {
      if (!userId) toastInfo("Sign in required", "Sign in to track progress.");
      return;
    }
    if (!canPlay(active)) {
      toastWarn("Enrol first", "Enrol to complete lessons.");
      return;
    }
    // Reaching the end counts as having watched all of it.
    if (opts.ended) bumpWatch(1);
    if (
      !done.has(active.id) &&
      !watchRequirementMet(active.type, tree.minWatchPct, opts.ended ? 1 : watchMaxRef.current)
    ) {
      toastInfo(`Watch ${tree.minWatchPct}% to complete`, "Keep watching to finish this lesson.");
      return;
    }
    setCompleting(true);
    const ok = await markLessonComplete(userId, active.id);
    if (ok) {
      setDone((prev) => new Set([...prev, active.id]));
      await claimWatchPct(100, active);

      const nextDone = new Set([...done, active.id]);
      const allDone =
        lessonsFlat.length > 0 && lessonsFlat.every((l) => nextDone.has(l.id));
      if (allDone) {
        await claimXpKinds(["course_complete"], tree.id);
      }

      void recordLessonView({
        userId,
        lessonId: active.id,
        courseId: tree.id,
        completed: true,
      });
      toastSuccess("Lesson complete", "Great job! Keep progressing.");

      /* On a sequential course, finishing this lesson is what opens the next
         one — but only in the database. The cached tree still has it locked and
         `canPlay` would refuse to advance, stranding the learner on a finished
         lesson until they pulled to refresh. Re-read only when the next lesson
         is actually being held back; on an ordinary course nothing changed. */
      if (nextLesson && !canPlay(nextLesson) && tree.sequentialUnlock) {
        /* Re-read, then move on once the fresh tree has the next lesson open.
           Advancing by id is safe: the remount keys on it and canPlay reads
           the new tree on the next render. */
        advanceAfterRefresh.current = nextLesson.id;
        await refreshCourse();
      } else if (nextLesson && canPlay(nextLesson)) {
        setActiveLessonId(nextLesson.id);
      }
    } else {
      toastError("Could not save", "Progress was not saved. Try again.");
    }
    setCompleting(false);
  }

  async function selectLesson(l: LmsLesson) {
    if (!canPlay(l)) {
      const copy = lessonLockCopy(l, { enrolled, lessons: lessonsFlat, modules: tree?.modules, cohortStartAt });
      if (!enrolled || copy?.kind === "enroll") {
        /* Starting a lesson enrols (free courses) or explains why it can't. */
        void onEnroll(l);
        return;
      }
      haptic("warning");
      if (copy?.kind === "sequence" && l.blockedBy) {
        /* Take them to the lesson that is holding things up — the one action
           that actually opens this one. */
        const blocker = lessonsFlat.find((x) => x.id === l.blockedBy);
        toastInfo("Not yet", copy.label);
        if (blocker && canPlay(blocker)) void selectLesson(blocker);
        return;
      }
      toastInfo(copy?.kind === "scheduled" ? "Coming soon" : "Locked", copy?.label ?? "This lesson is not open yet.");
      return;
    }
    openLessonNow(l);
  }

  function openLessonNow(l: LmsLesson) {
    setWatching(true);
    const module = tree?.modules.find(item => item.lessons.some(lesson => lesson.id === l.id));
    if(module) setOpenMods(previous => new Set([...previous, module.id]));
    if (l.id !== activeLessonId) watchPct.current = 0;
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

  const lessonCount = lessonsFlat.length;
  const enrolSheetEl = (
    <EnrolSheet
      visible={enrolSheet && !enrolled}
      onClose={() => setEnrolSheet(false)}
      item={
        tree
          ? {
              title: tree.title,
              eyebrow: isPaid ? "Course" : "Bonus masterclass",
              coverUrl: tree.coverUrl || null,
              icon: "school",
              tone: "blue",
              priceLabel: isPaid ? `₹${tree.price.toLocaleString("en-IN")}` : "Free",
              meta: tree.instructorTitle || undefined,
              perks: [
                ...(lessonCount ? [{ icon: "play-circle" as const, label: `${lessonCount} lesson${lessonCount === 1 ? "" : "s"} across ${tree.modules.length} chapter${tree.modules.length === 1 ? "" : "s"}` }] : []),
                ...(tree.learnPoints ?? []).slice(0, 3).map((p) => ({ icon: "checkmark-circle" as const, label: p })),
                { icon: "trending-up" as const, label: "Progress tracking and XP as you learn" },
              ],
            }
          : null
      }
      ctaLabel={isPaid ? `Continue to payment · ₹${tree?.price.toLocaleString("en-IN") ?? ""}` : "Enrol for free"}
      paid={isPaid}
      run={() => onEnroll(undefined, true)}
      blocked={
        !tree || !userId
          ? { title: "Sign in required", body: "Sign in to enrol in this course.", icon: "person-circle" }
          : groupAccess?.expired
            ? { title: "Access ended", body: "Your access to this special programme has ended. Ask your Uniklife mentor to renew it.", icon: "hourglass" }
            : locked
              ? {
                  title: `For ${courseAudienceLabel(tree)}`,
                  body: myMembership?.expired
                    ? "Your membership has ended. Renew it from Membership to enrol."
                    : `This course is open to ${courseAudienceLabel(tree)}. Ask your Uniklife mentor about joining that programme.`,
                }
              : null
      }
      pending={isPaid && pendingBuyId ? { body: "You'll get access as soon as your payment is confirmed.", onCancel: onCancelBuy } : null}
      success={{
        title: "You're enrolled!",
        body: `${tree?.title ?? "The course"} is now in your library.`,
        ctaLabel: "Start learning",
        onCta: () => {
          const first = lessonsFlat.find((l) => !done.has(l.id)) ?? lessonsFlat[0];
          if (first) void selectLesson(first);
        },
      }}
    />
  );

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
          <CourseMissingOrRestricted slug={String(slug ?? "")} />
          <Touchable onPress={() => backOr("/learning")} style={s.primaryBtn}>
            <Text style={s.primaryBtnText}>Go back</Text>
          </Touchable>
        </View>
        <GlassHeader title="Course" />
      </View>
    );
  }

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

  if (!watching) {
    const resumeLesson = lessonsFlat.find((item) => !done.has(item.id)) ?? lessonsFlat[0];
    const previewLesson = lessonsFlat.find((l) => l.isPreview) ?? lessonsFlat[0];
    return (
      <View style={s.page}>
        <Animated.ScrollView
          ref={courseScroll}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{
            paddingTop: H,
            paddingBottom: insets.bottom + 100,
          }}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {/* 16:9 Cover Banner with Play Preview Overlay */}
          <Touchable
            onPress={() => {
              if (previewLesson && canPlay(previewLesson)) void selectLesson(previewLesson);
              else if (enrolled && resumeLesson) void selectLesson(resumeLesson);
              else setEnrolSheet(true);
            }}
            style={{
              width: "100%",
              aspectRatio: 16 / 9,
              backgroundColor: colors.card2,
              position: "relative",
            }}
          >
            {tree.coverUrl ? (
              <Image source={{ uri: tree.coverUrl }} contentFit="cover" style={StyleSheet.absoluteFill} />
            ) : (
              <LinearGradient
                colors={gradientFor(colors.blue)}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            )}
            <LinearGradient
              colors={["transparent", "rgba(0,0,0,0.7)"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  backgroundColor: colors.learn,
                  alignItems: "center",
                  justifyContent: "center",
                  elevation: 6,
                }}
              >
                <Play size={24} color="#fff" fill="#fff" style={{ marginLeft: 2 }} />
              </View>
            </View>
            <View
              style={{
                position: "absolute",
                bottom: 12,
                left: 16,
                right: 16,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <View
                style={{
                  backgroundColor: "rgba(0,0,0,0.65)",
                  paddingHorizontal: 9,
                  paddingVertical: 3.5,
                  borderRadius: 6,
                }}
              >
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>
                  {previewLesson?.isPreview ? "Watch Free Preview" : "Course Teaser"}
                </Text>
              </View>
              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "700" }}>
                {tree.duration || "Self-paced"}
              </Text>
            </View>
          </Touchable>

          <View style={{ padding: 18, gap: 16 }}>
            {/* Badges row */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <AccentChip label={(tree.category || "Masterclass").toUpperCase()} tone="blue" solid />
              <AccentChip label={tree.level || "All levels"} tone="blue" icon="bar-chart" />
              <AccentChip label="4.9" tone="amber" icon="star" />
              {enrolled ? <AccentChip label={completed >= total && total > 0 ? "Completed" : "Enrolled"} tone="mint" icon="checkmark-circle" /> : null}
              {tree.audienceGroups?.length ? <SpecialProgrammeBadge /> : null}
            </View>
            <ProgrammeAccessNotice access={groupAccess} courseTitle={tree.title} audienceGroups={tree.audienceGroups} />

            <View style={{ gap: 8 }}>
              <Text style={[s.activeTitle, { fontSize: 22, lineHeight: 28 }]}>{tree.title}</Text>
              {cohortPending ? (
                <View
                  style={{
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: alpha(colors.learn, 0.3),
                    backgroundColor: alpha(colors.learn, 0.12),
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                  }}
                >
                  <Text style={{ color: colors.learn, fontSize: 13, fontWeight: "800" }}>
                    Course starts {releaseLabel(cohortPending)}
                  </Text>
                  <Text style={{ color: colors.text, opacity: 0.7, fontSize: 12, marginTop: 2 }}>
                    Lessons open for everyone together.
                  </Text>
                </View>
              ) : null}

            </View>

            {/* At-a-glance stats */}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <StatTile value={total} label="Lessons" tone="blue" />
              <StatTile value={tree.duration || "Self-paced"} label="Duration" tone="blue" />
              {enrolled ? (
                <StatTile value={`${pct}%`} label="Progress" tone="mint" />
              ) : (
                <StatTile value={tree.modules.length} label="Sections" tone="amber" />
              )}
            </View>
            {enrolled && total > 0 ? (
              <View style={{ height: 8, borderRadius: 999, backgroundColor: colors.card2, overflow: "hidden" }}>
                <LinearGradient
                  colors={gradientFor(colors.blue)}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ height: "100%", width: `${Math.min(100, Math.max(0, pct))}%`, borderRadius: 999 }}
                />
              </View>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Award size={13} color={colors.learn} />
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.muted }}>Certificate of completion included</Text>
            </View>

            {/* Mentor Row */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                backgroundColor: colors.card,
                padding: 12,
                borderRadius: 14,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.hairline,
              }}
            >
              <Avatar name={tree.mentorName} uri={tree.instructorAvatarUrl} size={42} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 10, fontWeight: "700", color: colors.muted, textTransform: "uppercase" }}>
                  Instructor
                </Text>
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.text }} numberOfLines={1}>
                  {tree.mentorName}
                </Text>
                {tree.instructorTitle ? (
                  <Text style={{ fontSize: 11, color: colors.muted }} numberOfLines={1}>
                    {tree.instructorTitle}
                  </Text>
                ) : null}
              </View>
              <View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontSize: 13, fontWeight: "900", color: colors.text }}>
                  {tree.learnerCount || 120}+
                </Text>
                <Text style={{ fontSize: 10, fontWeight: "600", color: colors.muted }}>
                  Learners
                </Text>
              </View>
            </View>

            {/* Curriculum Header */}
            <View style={{ gap: 4, marginTop: 4 }}>
              <Text style={s.panelTitle}>Course Content</Text>
              <Text style={s.activeMeta}>
                {tree.modules.length} sections · {total} lessons{tree.duration ? ` · ${tree.duration}` : ""}
              </Text>
            </View>

            {/* Modules Accordion */}
            {tree.modules.map((mod, index) => (
              <ModuleBlock
                key={mod.id}
                module={mod}
                index={index}
                open={openMods.has(mod.id)}
                onToggle={() => toggleMod(mod.id)}
                activeId={null}
                done={done}
                enrolled={enrolled}
                onSelect={selectLesson}
                coverUrl={tree.coverUrl}
                allLessons={lessonsFlat}
                modules={tree.modules}
                cohortStartAt={cohortStartAt}
              />
            ))}
          </View>
        </Animated.ScrollView>

        {/* Floating Bottom Action Dock */}
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: colors.card,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: colors.hairline,
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: Math.max(16, insets.bottom),
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -3 },
            shadowOpacity: 0.08,
            shadowRadius: 8,
            elevation: 8,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted }}>
              {enrolled ? "In your library" : "Access"}
            </Text>
            <Text style={{ fontSize: 14, fontWeight: "900", color: colors.text }}>
              {enrolled
                ? `${completed} of ${total} done`
                : isPaid
                  ? pendingBuyId
                    ? "Enrolment pending — you'll get access once confirmed"
                    : `₹${tree.price.toLocaleString("en-IN")}`
                  : "Bonus Masterclass"}
            </Text>
            {!enrolled && isPaid && pendingBuyId ? (
              <Touchable onPress={() => void onCancelBuy()} disabled={enrolling} accessibilityLabel="Cancel enrolment request">
                <Text style={{ fontSize: 12, fontWeight: "700", color: colors.danger, marginTop: 2 }}>Cancel request</Text>
              </Touchable>
            ) : null}
          </View>

          <Touchable
            disabled={enrolling || !total}
            style={[s.dockCompleteBtn, { flex: 1.5, minHeight: 46 }]}
            onPress={() => {
              if (enrolled) {
                if (resumeLesson) void selectLesson(resumeLesson);
              } else {
                setEnrolSheet(true);
              }
            }}
          >
            <Text style={s.dockCompleteText}>
              {!total
                ? "Coming soon"
                : enrolling
                  ? "Enrolling…"
                  : enrolled
                    ? completed >= total
                      ? "Review course"
                      : completed > 0
                        ? "Continue learning"
                        : "Start masterclass"
                    : locked
                      ? `For ${courseAudienceLabel(tree)}`
                      : isPaid
                        ? pendingBuyId
                          ? "Enrolment pending"
                          : buyLabel
                        : "Enrol in course"}
            </Text>
          </Touchable>
        </View>

        <GlassHeader title="Course overview" back scrollY={scrollY} onBack={handleBack} />
        {enrolSheetEl}
        <XpBurstOverlay
          burst={xpBurst}
          onDone={onXpBurstDone}
        />
      </View>
    );
  }

  return (
    <View style={s.page}>
      {enrolSheetEl}
      <Animated.ScrollView
        ref={courseScroll}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: H, paddingBottom: 120 + insets.bottom }}
        bounces={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <AccessEndedNotice style={{ marginHorizontal: 14 }} />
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
              {/* A document lesson's actual content — shown here directly, not left for
                  the member to go find under the separate "Files" tab below. The primary
                  file previews inline when we know how (Drive / PDF / Office), right in
                  the app — never kicked out to the phone's external browser, the same
                  in-app WebView already used for Drive/YouTube videos in this app. An
                  "Open" button stays available too, never a dead end. */}
              {(active?.resources?.length ?? 0) > 0 && (() => {
                const resources = active!.resources;
                const [primary, ...rest] = resources;
                const preview = primary ? resolveDocPreview(primary.url, primary.fileName) : null;
                return (
                  <View style={{ marginTop: 12, gap: 8 }}>
                    {primary && preview && (
                      <View style={s.docPreviewBox}>
                        <WebView
                          source={{ uri: preview.src }}
                          style={{ flex: 1, backgroundColor: colors.card }}
                          startInLoadingState
                          renderLoading={() => (
                            <View style={[StyleSheet.absoluteFill, s.docPreviewLoading]}>
                              <ActivityIndicator size="large" color={colors.learn} />
                            </View>
                          )}
                        />
                        <Touchable
                          style={s.docPreviewOpenBar}
                          onPress={() => void WebBrowser.openBrowserAsync(primary.url)}
                        >
                          <ExternalLink size={14} color={colors.learn} strokeWidth={2} />
                          <Text style={s.docPreviewOpenText}>Open in browser</Text>
                        </Touchable>
                      </View>
                    )}
                    {(preview ? rest : resources).map((r) => (
                      <Touchable
                        key={r.id}
                        style={s.resourceRow}
                        onPress={() => r.url && void WebBrowser.openBrowserAsync(r.url)}
                      >
                        <View style={s.resourceIcon}>
                          <FileText size={17} color={colors.learn} strokeWidth={2} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={s.resourceTitle} numberOfLines={1}>
                            {r.title || r.fileName || "Document"}
                          </Text>
                          <Text style={s.resourceMeta}>Tap to open</Text>
                        </View>
                        <ExternalLink size={17} color={colors.muted} strokeWidth={2} />
                      </Touchable>
                    ))}
                  </View>
                );
              })()}
            </View>
          ) : canWatch && active?.contentUrl ? (
            <LessonPlayer
              key={active.id}
              player={contextPlayer}
              onMinimize={handleBack}
              url={active.contentUrl}
              provider={active.videoProvider}
              title={active.title}
              subtitle={`${tree.title}${active.durationLabel ? ` · ${active.durationLabel}` : ""}`}
              courseTitle={tree.title}
              lessonIndex={activeIndex + 1}
              totalLessons={total}
              posterUrl={lessonArtwork(active.contentUrl, active.posterUrl, tree.coverUrl) || undefined}
              startAt={startAt}
              shareUrl={shareUrls.course(tree.slug || tree.id)}
              nextTitle={nextLesson?.title}
              prevTitle={prevLesson?.title}
              onEnded={() => void onCompleteLesson({ ended: true })}
              onNext={nextLesson ? () => selectLesson(nextLesson) : undefined}
              onPrev={prevLesson ? () => selectLesson(prevLesson) : undefined}
              onProgress={({ currentTime, duration, playing: isPlaying }) => {
                updatePlayback(currentTime, duration, isPlaying);
                if (duration > 0) bumpWatch(currentTime / duration);
                const bucket = Math.floor(currentTime / 15);
                if (isPlaying && tree && active && bucket > 0 && (lastProgressBucket.current.lessonId !== active.id || lastProgressBucket.current.bucket !== bucket)) {
                  lastProgressBucket.current = {lessonId: active.id, bucket};
                  try { storage.set(resumeKey, currentTime); } catch { /* Resume storage must not interrupt playback. */ }
                  void recordLessonView({
                    userId,
                    lessonId: active.id,
                    courseId: tree.id,
                    watchedSeconds: currentTime,
                  });
                }
                if (userId && active && duration > 8) {
                  void claimWatchPct(Math.min(100, (currentTime / duration) * 100), active);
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
                <Touchable style={s.posterEnroll} onPress={() => setEnrolSheet(true)} disabled={enrolling}>
                  <Text style={s.posterEnrollText}>
                    {enrolling ? "Please wait…" : isPaid ? (pendingBuyId ? "Enrolment pending" : buyLabel) : "Enrol · Bonus"}
                  </Text>
                </Touchable>
              )}
            </View>
          )}
        </View>

        {/* ─── 2. Where you are ──────────────────────────────────── */}
        <View style={s.lessonInfoCard}>
          <Touchable
            onPress={() => {
              if (canWatch) minimize();
              setWatching(false);
            }}
            accessibilityLabel="Back to course overview"
          >
            <Text style={s.activeMeta}>‹ Course overview</Text>
          </Touchable>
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
            {cohortPending ? (
              <Text style={{ color: colors.learn, fontSize: 13, fontWeight: "800", marginBottom: 8 }}>
                Course starts {releaseLabel(cohortPending)}
              </Text>
            ) : null}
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
                  coverUrl={tree.coverUrl}
                  allLessons={lessonsFlat}
                modules={tree.modules}
                cohortStartAt={cohortStartAt}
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
                onPress={() => r.url && void WebBrowser.openBrowserAsync(r.url)}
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
              {completing
                ? "Saving…"
                : isDoneActive
                  ? "Completed"
                  : watchBlocked
                    ? `Watch ${minWatchPct}% to complete`
                    : "Mark complete"}
            </Text>
          </Touchable>
        ) : (
          <Touchable
            style={s.dockCompleteBtn}
            onPress={() => setEnrolSheet(true)}
            disabled={enrolling}
          >
            <Text style={s.dockCompleteText}>
              {enrolling ? "Please wait…" : isPaid ? (pendingBuyId ? "Enrolment pending" : buyLabel) : "Enrol · Bonus"}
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
        onBack={handleBack}
        actions={
          <View style={s.pctPill}>
            <Text style={s.pctPillText}>{pct}%</Text>
          </View>
        }
      />
      <XpBurstOverlay
        burst={xpBurst}
        onDone={onXpBurstDone}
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
  coverUrl,
  allLessons,
  modules,
  cohortStartAt,
}: {
  allLessons: LmsLesson[];
  modules?: LmsModule[];
  cohortStartAt?: string | null;
  module: LmsModule;
  index: number;
  open: boolean;
  onToggle: () => void;
  activeId: string | null;
  done: Set<string>;
  enrolled: boolean;
  onSelect: (l: LmsLesson) => void;
  coverUrl?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  const modDone = module.lessons.filter((l) => done.has(l.id)).length;
  const modPct = module.lessons.length ? modDone / module.lessons.length : 0;
  /* A whole chapter on a drip schedule reads as one date on its header,
     not the same padlock repeated on every row. */
  const modRelease =
    module.lessons.length > 0 &&
    module.lessons.every((l) => l.locked && l.lockReason === "scheduled" && l.availableAt)
      ? module.lessons.map((l) => l.availableAt as string).sort()[0]
      : null;

  return (
    <View style={s.mod}>
      <Touchable onPress={onToggle} style={s.modHead}>
        {module.lessons.length > 0 && modDone === module.lessons.length ? (
          <GradientIcon name="checkmark" tone="mint" size={30} />
        ) : (
          <View style={s.modBadge}>
            <Text style={s.modBadgeText}>{index + 1}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.modTitle} numberOfLines={2}>
            {module.title}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {modRelease ? <Clock size={11} color={colors.learn} strokeWidth={2.4} /> : null}
            <Text style={[s.modMeta, modRelease ? { color: colors.learn } : null]}>
              {modRelease
                ? `Opens ${releaseLabel(modRelease)}`
                : `${modDone}/${module.lessons.length} complete`}
            </Text>
          </View>
          {!modRelease && modDone > 0 ? (
            <View style={s.modTrack}>
              <View style={[s.modFill, { width: `${Math.round(modPct * 100)}%` }]} />
            </View>
          ) : null}
        </View>
        {open ? (
          <ChevronUp size={18} color={colors.muted} strokeWidth={2.2} />
        ) : (
          <ChevronDown size={18} color={colors.muted} strokeWidth={2.2} />
        )}
      </Touchable>
      {open &&
        module.lessons.map((l, li) => {
          // Two locks: not enrolled at all, or enrolled on a sequential course
          // with the previous lesson unfinished. `l.locked` comes from the
          // database, so it matches what the API would actually return.
          const locked = (!enrolled && !l.isPreview) || l.locked;
          const isActive = l.id === activeId;
          const isDone = done.has(l.id);
          const lockCopy = locked ? lessonLockCopy(l, { enrolled, lessons: allLessons, modules, cohortStartAt }) : null;
          // Same rule as the lock screen and mini player (lib/lms.ts lessonArtwork),
          // but here the video's own frame beats the course cover.
          const thumb =
            lessonArtwork(l.contentUrl, l.posterUrl, null) || coverUrl?.trim() || null;

          return (
            <Touchable
              key={l.id}
              onPress={() => onSelect(l)}
              style={[s.lessonRow, isActive && s.lessonRowActive, locked && !isActive && { opacity: 0.72 }]}
              accessibilityLabel={`${l.title}${lockCopy ? `, locked. ${lockCopy.label}` : isDone ? ", completed" : ""}`}
            >
              {/* 16:9 Lesson Thumbnail */}
              <View
                style={{
                  width: 68,
                  aspectRatio: 16 / 9,
                  borderRadius: 8,
                  overflow: "hidden",
                  backgroundColor: colors.card2,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.hairline,
                  position: "relative",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {thumb ? (
                  <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: colors.blue, alignItems: "center", justifyContent: "center" },
                    ]}
                  >
                    {/* A Document lesson has no video to take a poster from — a plain
                        file icon, not a video play triangle, says so correctly. */}
                    {l.type === "article" ? (
                      <FileText size={14} color="#fff" strokeWidth={2} />
                    ) : (
                      <Play size={12} color="#fff" fill="#fff" />
                    )}
                  </View>
                )}
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: "rgba(0,0,0,0.25)", alignItems: "center", justifyContent: "center" },
                  ]}
                >
                  {isDone ? (
                    <CheckCircle2 size={15} color={colors.green} strokeWidth={2.5} />
                  ) : locked ? (
                    <Lock size={12} color="#fff" strokeWidth={2} />
                  ) : l.type === "article" ? (
                    <FileText size={13} color="#fff" strokeWidth={2} />
                  ) : (
                    <Play size={10} color="#fff" fill="#fff" style={{ marginLeft: 1 }} />
                  )}
                </View>
                {l.durationLabel ? (
                  <View
                    style={{
                      position: "absolute",
                      bottom: 2,
                      right: 2,
                      backgroundColor: "rgba(0,0,0,0.75)",
                      paddingHorizontal: 3,
                      paddingVertical: 1,
                      borderRadius: 3,
                    }}
                  >
                    <Text style={{ color: "#fff", fontSize: 8, fontWeight: "700" }}>
                      {l.durationLabel}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[s.lessonTitle, isActive && { color: colors.learn }]}
                  numberOfLines={2}
                >
                  {li + 1}. {l.title}
                </Text>
                {lockCopy ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                    {lockCopy.kind === "scheduled" ? (
                      <Clock size={11} color={colors.learn} strokeWidth={2.4} />
                    ) : (
                      <Lock size={10} color={colors.muted} strokeWidth={2.4} />
                    )}
                    <Text
                      style={[s.lessonMeta, { marginTop: 0 }, lockCopy.kind === "scheduled" && { color: colors.learn, fontWeight: "700" }]}
                      numberOfLines={1}
                    >
                      {lockCopy.label}
                    </Text>
                  </View>
                ) : (
                  <Text style={[s.lessonMeta, isActive && { color: colors.learn, fontWeight: "700" }]}>
                    {isActive ? "Now playing · " : ""}
                    {l.type === "article" ? "Document" : "Video"}
                    {l.durationLabel ? ` · ${l.durationLabel}` : ""}
                    {l.isPreview ? " · Free Preview" : ""}
                  </Text>
                )}
              </View>
              {isDone ? (
                <CheckCircle2 size={18} color={colors.green} strokeWidth={2.4} />
              ) : locked ? (
                <Lock size={15} color={colors.muted} strokeWidth={2.2} />
              ) : (
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: isActive ? colors.learn : alpha(colors.learn, 0.12),
                  }}
                >
                  {l.type === "article" ? (
                    <FileText size={13} color={isActive ? "#fff" : colors.learn} strokeWidth={2} />
                  ) : (
                    <Play size={12} color={isActive ? "#fff" : colors.learn} strokeWidth={2} fill={isActive ? "#fff" : colors.learn} style={{ marginLeft: 1 }} />
                  )}
                </View>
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
  modTrack: { height: 3, borderRadius: 2, backgroundColor: alpha(colors.learn, 0.14), marginTop: 6, overflow: "hidden", maxWidth: 160 },
  modFill: { height: "100%", backgroundColor: colors.learn, borderRadius: 2 },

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

  // A document page reads far better tall than squeezed into the video's 16:9 shape.
  docPreviewBox: {
    height: 560,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  docPreviewLoading: { alignItems: "center", justifyContent: "center" },
  docPreviewOpenBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  docPreviewOpenText: { color: colors.learn, fontSize: 13, fontWeight: "700" },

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

/** Shared link to a course the reader may not open (0282): name it and say it is for selected
    members, instead of "not found". Mirrors the web course page. */
function CourseMissingOrRestricted({ slug }: { slug: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [stub, setStub] = useState<{ title: string } | null>(null);
  useEffect(() => {
    let live = true;
    void fetchRestrictedCourseStub(slug).then((r) => {
      if (live) setStub(r);
    });
    return () => {
      live = false;
    };
  }, [slug]);
  if (!stub) return <Text style={s.emptyTitle}>Course not found</Text>;
  return (
    <>
      <Text style={s.emptyTitle}>{stub.title}</Text>
      <Text style={{ color: colors.muted, textAlign: "center", marginTop: 6, marginBottom: 12, paddingHorizontal: 24 }}>
        This course is only for selected members (a special programme or batch). If you should have access, email info@uniklife.com.
      </Text>
    </>
  );
}
