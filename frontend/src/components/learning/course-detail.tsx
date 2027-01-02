"use client";

import Link from "next/link";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTabUrl } from "@/components/ui/tabs";
import { readUrlParam, useUrlChoice, useUrlParam, writeUrlParam } from "@/lib/url-state";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Heart,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  Sparkles,
  Award,
  Volume2,
  HeartFilled,
  StarFilled,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import {
  enrollInCourseResult,
  ensureCertificate,
  extractYoutubeThumbnail,
  fetchCourseBySlug,
  fetchRestrictedCourseStub,
  isCourseWishlisted,
  markLessonComplete,
  recordLessonView,
  toggleCourseWishlist,
  courseAllowsLevel,
  courseAudienceLabel,
  type LmsCourse,
  type LmsLesson,
  type LmsModule,
  lessonLockCopy,
  cohortNotStarted,
  releaseLabel,
  watchRequirementMet,
} from "@/lib/lms";
import { useMemberLevel } from "@/lib/use-member-level";
import { useMyMembership } from "@/lib/my-membership";
import { AccessEndedNotice } from "./access-ended-notice";
import { ProgrammeAccessNotice } from "./programme-access-notice";
import { groupAccessFor, useMyGroups } from "@/lib/special-programmes";
import {
  clearWatchProgress,
  loadWatchProgress,
  markLessonDoneLocal,
  registerCourseCurriculum,
  resumeTimeFromProgress,
  saveWatchProgress,
} from "@/lib/lms-watch-progress";
import {
  awardCourseComplete,
  awardLessonComplete,
} from "@/lib/learning-gamification";
import {
  claimLearningXp,
  crossedLessonMilestones,
  mergeBursts,
  type LmsXpKind,
  type XpBurst,
} from "@/lib/lms-xp";
import { XpBurstOverlay } from "@/components/learning/xp-burst";
import { markEnrolled, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useLearningPlayer } from "./learning-player-context";
import { LessonPlayer } from "./lesson-player";
import { StreamLimitPanel, useStreamGate } from "./stream-gate";
import { supabase } from "@/lib/supabase/client";
import { cancelPurchase, myPurchases } from "@/lib/purchases";
import { enrolHref, fetchEnrolOffers } from "@/lib/enrol";
import { resolveDocumentPreview } from "@/lib/document-preview";

type StageMode = "video" | "listen" | "reader";

/* What the URL calls each stage mode. "watch" is the default and never appears.
   Internal names stay as they are — the player branches on them everywhere —
   so this is the only place the two spellings meet. */
const MODE_TO_URL: Record<StageMode, string> = {
  video: "watch",
  listen: "listen",
  reader: "read",
};
const URL_TO_MODE: Record<string, StageMode> = {
  watch: "video",
  listen: "listen",
  read: "reader",
};
const MODE_URL_IDS = Object.keys(URL_TO_MODE);
/* "curriculum" is deliberately absent: the chapter list is the rail beside the
   stage (and inline under the player on phones), not a tab competing with it. */
type DetailTab = "overview" | "resources" | "notes";
/** Declared once so the URL reader and the strip cannot disagree. */
const DETAIL_TAB_IDS = ["overview", "resources", "notes"] as const;

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const SLEEP_TIMER_OPTIONS = [
  { label: "Off", minutes: 0 },
  { label: "15 min", minutes: 15 },
  { label: "30 min", minutes: 30 },
  { label: "45 min", minutes: 45 },
  { label: "End of Lesson", minutes: -1 },
] as const;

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
    learners: string;
    grad?: string;
  };
}) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const enrolledMap = useStore((s) => s.enrolled);
  /* Read through a ref inside load(): having the map in load's deps re-ran the
     whole page load (spinner, enrolled reset to the stale store value) every
     time any enrolment flag in the store changed, including our own. */
  const enrolledMapRef = useRef(enrolledMap);
  enrolledMapRef.current = enrolledMap;
  const { session: miniSession, poppedOut, popOut, dock, close: closeMini } =
    useLearningPlayer();

  const [tree, setTree] = useState<LmsCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [enrolled, setEnrolled] = useState(false);
  const [pendingBuyId, setPendingBuyId] = useState<string | null>(null);
  const [buyBusy, setBuyBusy] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [openMods, setOpenMods] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<DetailTab>("overview");
  /* A course link can now point at its curriculum or resources. */
  const writeTabUrl = useTabUrl("tab", DETAIL_TAB_IDS, "overview", (id) => setTab(id as DetailTab));
  const [stageMode, setStageMode] = useState<StageMode>("video");
  /* Set when the mode came from the URL, so the "sync mode to lesson type"
     effect below does not immediately overwrite a ?mode=listen deep link on the
     first render — it runs on every change of active lesson, including the one
     that first resolves it. */
  const modeFromUrl = useRef(false);
  const writeModeUrl = useUrlChoice("mode", MODE_URL_IDS, "watch", (id) => {
    modeFromUrl.current = true;
    setStageMode(URL_TO_MODE[id]);
  });
  const writeLessonUrl = useUrlParam("lesson", (value) => {
    /* Only reached on popstate — the mount read is done inside the loader,
       where the curriculum is available to validate against. Back out of a
       lesson link closes the player rather than stranding the learner on a
       lesson the URL no longer names. */
    if (!value) {
      setWatchingRef.current?.(false);
      return;
    }
    selectFromUrlRef.current?.(value);
  });
  const [theaterMode, setTheaterMode] = useState(false);
  const [watching, setWatching] = useState(false);
  const setWatchingRef = useRef<((on: boolean) => void) | null>(null);
  const selectFromUrlRef = useRef<((value: string) => void) | null>(null);
  setWatchingRef.current = setWatching;
  const workspaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if(watching) workspaceRef.current?.scrollIntoView({ block: "start", behavior: "auto" }); }, [watching, activeLessonId]);

  // Audio / Listen Mode State
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [audioRate, setAudioRate] = useState<number>(1);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [sleepTimer, setSleepTimer] = useState<number>(0);

  // Notes state
  const [notesText, setNotesText] = useState("");

  // Playhead for local progress
  const [playhead, setPlayhead] = useState(0);
  const [resumeHint, setResumeHint] = useState(0);
  const [wishlisted, setWishlisted] = useState(false);
  const [, setHasCertificate] = useState(false);
  const lastCloudFlush = useRef(0);
  const autoCompleteGuard = useRef<Set<string>>(new Set());
  const watchPct = useRef(0);
  const xpClaimed = useRef(new Set<string>());
  const [xpBurst, setXpBurst] = useState<XpBurst | null>(null);
  const xpQueue = useRef<XpBurst[]>([]);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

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
      /* ?lesson= wins over "start at the beginning". Read here rather than in a
         hook because the ids only exist now: an unknown value falls back to the
         first lesson instead of showing an empty stage. A bare number is taken
         as a 1-based position, which is what someone typing "lesson 5" means. */
      const wantedId = readUrlParam("lesson");
      const wanted =
        (wantedId && flat.find((l) => l.id === wantedId)) ||
        (wantedId && /^\d+$/.test(wantedId) ? flat[Number(wantedId) - 1] : null) ||
        null;
      setActiveLessonId((wanted ?? first)?.id ?? null);
      /* A lesson link opens the player, not the overview. */
      if (wanted) setWatching(true);
      const openModule =
        (wanted && c.modules.find((m) => m.lessons.some((l) => l.id === wanted.id))) ||
        c.modules[0];
      setOpenMods(new Set(openModule ? [openModule.id] : []));
      setEnrolled(!!enrolledMapRef.current[c.id]);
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
      registerCourseCurriculum(
        authUser?.id,
        c.id,
        flat.map((l) => l.id),
        completedIds,
      );
    }
    setLoading(false);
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
  const watchBlocked =
    !!active && !watchRequirementMet(active.type, minWatchPct, watchMax);

  // Load saved notes for active lesson
  useEffect(() => {
    if (!active?.id) return;
    try {
      const saved = localStorage.getItem(`ub_lms_notes_${active.id}`);
      setNotesText(saved || "");
    } catch {
      setNotesText("");
    }
  }, [active?.id]);

  const handleSaveNotes = (val: string) => {
    setNotesText(val);
    if (!active?.id) return;
    try {
      localStorage.setItem(`ub_lms_notes_${active.id}`, val);
    } catch {
      /* ignore storage fail */
    }
  };

  // Sync mode to lesson type if changed
  useEffect(() => {
    if (!active) return;
    /* A lesson with no media can only be read, whatever the URL asked for —
       that is a fact about the lesson, not a preference. Otherwise a mode that
       came from the URL is left alone exactly once, because this effect also
       fires on the render that first resolves the active lesson and would
       otherwise turn every ?mode=listen link back into Watch. */
    if (active.type === "article" || !active.contentUrl?.trim()) {
      setStageMode("reader");
      modeFromUrl.current = false;
    } else if (modeFromUrl.current) {
      modeFromUrl.current = false;
    } else if (stageMode === "reader") {
      setStageMode("video");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  // Load resume point
  useEffect(() => {
    if (!active?.id) {
      setResumeHint(0);
      setPlayhead(0);
      setAudioCurrentTime(0);
      return;
    }
    if (poppedOut && miniSession?.lessonId === active.id) {
      setResumeHint(miniSession.startAt);
      setPlayhead(miniSession.startAt);
      setAudioCurrentTime(miniSession.startAt);
      return;
    }
    const saved = loadWatchProgress(authUser?.id, active.id);
    const t = resumeTimeFromProgress(saved);
    setResumeHint(t);
    setPlayhead(t);
    setAudioCurrentTime(t);
    watchPct.current = t > 0 && (saved?.d ?? 0) > 8 ? Math.min(99, (t / (saved?.d || t)) * 100) : 0;
  }, [active?.id, authUser?.id, poppedOut, miniSession?.lessonId, miniSession?.startAt]);

  const total = lessonsFlat.length;
  const completed = lessonsFlat.filter((l) => done.has(l.id)).length;
  const pct = total ? Math.round((completed / total) * 100) : 0;
  const activeIndex = active ? lessonsFlat.findIndex((l) => l.id === active.id) : -1;
  const nextLesson = activeIndex >= 0 ? lessonsFlat[activeIndex + 1] : null;
  const prevLesson = activeIndex > 0 ? lessonsFlat[activeIndex - 1] : null;

  /*
     Two locks, and they read differently to a learner.

     `!enrolled` means "this is not yours yet" — the answer is to enrol.
     `l.locked` is sequential unlock: it IS theirs, and the answer is to finish
     the lesson before it. `lockReason` carries that wording from the database,
     so what the row says and what the API would actually allow cannot differ.
  */
  const canPlay = (l: LmsLesson) => (enrolled || l.isPreview) && !l.locked;
  const lockNote = (l: LmsLesson) =>
    lessonLockCopy(l, {
      enrolled,
      lessons: tree?.modules.flatMap((m) => m.lessons),
      modules: tree?.modules,
      cohortStartAt: tree?.releaseMode === "cohort" ? tree.cohortStartAt : null,
    })?.label ?? "Locked";
  // Cohort course that has not started yet (0258): one clear banner.
  const cohortPending =
    tree?.releaseMode === "cohort" && cohortNotStarted(tree.cohortStartAt) ? tree.cohortStartAt : null;
  const cohortBanner = cohortPending ? (
    <div className="mt-3 rounded-xl border border-learn/25 bg-learn/10 px-3 py-2 text-xs font-bold text-learn">
      Course starts {releaseLabel(cohortPending)} — lessons open for everyone together.
    </div>
  ) : null;
  const resumed = useRef(false);
  useEffect(() => {
    if (loading || !enrolled || resumed.current || new URLSearchParams(window.location.search).get("watch") !== "1") return;
    const next = lessonsFlat.find(lesson => !done.has(lesson.id)) ?? lessonsFlat[0];
    if (next) {
      resumed.current = true;
      setActiveLessonId(next.id);
      setWatching(true);
      /* ?watch=1 resolves to a specific lesson, so say which one. Otherwise the
         address stays "resume wherever I was", and a reload a week later lands
         somewhere else — or hands someone else a different lesson entirely. */
      writeLessonUrl(next.id);
    }
  }, [loading, enrolled, lessonsFlat, done]);

  const memberLevel = useMemberLevel();
  const myMembership = useMyMembership();
  /* A course an admin has narrowed to particular member levels. The member can
     still read the page — the catalogue links to it and a shared link should
     not 404 — but enrolment is refused here and again by the database trigger.
     Nothing is sold, so the gate explains the level rather than offering an
     upgrade. Enrolled members are never locked out: staff can grant access to
     a course the member's level would not normally reach, and revoking it
     mid-course by a rule change would be worse than letting them finish. */
  const myGroups = useMyGroups();
  /* Special programme (0280): a member whose programme date has passed still sees the page (to be
     told it ended) but cannot enrol; the database refuses it too. */
  const groupExpired = !!tree && groupAccessFor(tree, myGroups)?.expired === true;
  const locked = !enrolled && !!tree && (!courseAllowsLevel(tree, memberLevel, myMembership) || myMembership?.expired === true || groupExpired);
  const isPaid = !!tree && !tree.isFree && tree.price > 0;
  const buyLabel = isPaid && tree ? `Enrol · ₹${tree.price.toLocaleString("en-IN")}` : "";
  /* The course's affiliate_offers slug — /enrol/<slug> is the online checkout. */
  const [enrolSlug, setEnrolSlug] = useState<string | null>(null);
  useEffect(() => {
    if (!isPaid || !tree?.id) return;
    let alive = true;
    void fetchEnrolOffers().then((list) => {
      if (alive) setEnrolSlug(list.find((o) => o.kind === "course" && o.courseId === tree.id)?.slug ?? null);
    });
    return () => {
      alive = false;
    };
  }, [isPaid, tree?.id]);

  /* A pending (offline) enrolment request for this course, so the CTA shows
     "Enrolment pending" (with Cancel) instead of offering to enrol twice. */
  useEffect(() => {
    if (!isPaid || enrolled || !authUser?.id || !tree?.id) return;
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
  }, [isPaid, enrolled, authUser?.id, tree?.id]);
  /* Naming the audience turns a dead end into something the member can act on —
     they can see it is a SIP course and ask about SIP, rather than wondering
     whether the button is broken. */
  const lockedMessage = myMembership?.expired
    ? "Your LMS access has ended — email info@uniklife.com to renew"
    : groupExpired
    ? "Your access to this programme has ended — email info@uniklife.com to renew"
    : tree
    ? `This course is for ${courseAudienceLabel(tree)} — email info@uniklife.com`
    : "This course isn't open to your account yet — email info@uniklife.com";

  function pushXpBurst(next: XpBurst) {
    if (xpBurst) {
      xpQueue.current.push(next);
      return;
    }
    setXpBurst(next);
  }

  async function claimXpKinds(
    kinds: LmsXpKind[],
    subjectId: string,
  ): Promise<void> {
    if (!authUser?.id || !subjectId || kinds.length === 0) return;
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
    /* Record the watch BEFORE claiming for it.
       0194 will only award XP for progress that already exists, and the regular
       lesson_views flush runs on a 90-second timer — so on a short lesson the
       25% claim would arrive before any row did, and be refused. One upsert per
       milestone (four at most per lesson) closes that race. */
    if (authUser?.id && tree) {
      await recordLessonView({
        userId: authUser.id,
        lessonId: lesson.id,
        courseId: tree.id,
        watchedSeconds: Math.floor(playhead),
        completed: done.has(lesson.id),
      });
    }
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

  function onBuy() {
    if (!tree) return;
    if (!enrolSlug) {
      toast("Online enrolment for this course is not open yet. Please contact our team.", "info");
      return;
    }
    router.push(enrolHref(enrolSlug));
  }

  async function onCancelBuy() {
    if (!pendingBuyId || buyBusy) return;
    setBuyBusy(true);
    try {
      const res = await cancelPurchase(pendingBuyId);
      if (!res.ok) throw new Error(res.error);
      setPendingBuyId(null);
      toast("Enrolment request cancelled", "info");
    } catch {
      toast("Could not cancel — try again", "danger");
    } finally {
      setBuyBusy(false);
    }
  }

  /* Enrol, then (optionally) open a lesson. Pressing Start / Play / a lesson
     while not enrolled comes through here with that lesson, so starting a free
     course enrols silently. Paid and level-gated courses never auto-enrol. */
  async function onEnroll(openLessonId?: string) {
    if (enrolling) return;
    if (!authUser?.id || !tree) {
      toast("Sign in to enroll", "danger");
      return;
    }
    if (locked) {
      toast(lockedMessage, "danger");
      return;
    }
    /* Paid courses cannot be self-enrolled (DB-enforced): the member pays at
       /enrol/<offer>, and the confirmed payment creates the enrolment. */
    if (isPaid) {
      if (pendingBuyId) toast("Enrolment pending — you'll get access once confirmed.", "info");
      else onBuy();
      return;
    }
    setEnrolling(true);
    try {
      const res = await enrollInCourseResult(authUser.id, tree.id);
      if (!res.ok) {
        toast(res.error, "danger");
        return;
      }
      setEnrolled(true);
      markEnrolled(tree.id);
      if (openLessonId) {
        openLessonAfterEnroll(openLessonId);
        if (!res.already) toast("Enrolled — enjoy the course!", "success");
      } else {
        toast(res.already ? "You're already enrolled" : "Enrolled successfully — welcome to the course!", "success");
      }
    } finally {
      setEnrolling(false);
    }
  }

  /* selectLesson's canPlay still sees the pre-enrol render, so open directly.
     Drip/sequence locks (lesson.locked) still apply. */
  function openLessonAfterEnroll(id: string) {
    const lesson = lessonsFlat.find((item) => item.id === id);
    if (!lesson || lesson.locked) return;
    setWatching(true);
    const module = tree?.modules.find((item) => item.lessons.some((l) => l.id === id));
    if (module) setOpenMods((previous) => new Set([...previous, module.id]));
    setActiveLessonId(id);
    setIsPlayingAudio(false);
    writeLessonUrl(id);
  }

  async function onToggleWishlist() {
    if (!authUser?.id || !tree) {
      toast("Sign in to save courses", "danger");
      return;
    }
    const next = await toggleCourseWishlist(authUser.id, tree.id);
    setWishlisted(next);
    toast(next ? "Added to your wishlist" : "Removed from wishlist", next ? "success" : "info");
  }

  async function onComplete(opts: { ended?: boolean; auto?: boolean } = {}) {
    if (!authUser?.id || !active || !tree) return;
    if (!enrolled && !active.isPreview) {
      toast("Enrol to track your progress", "info");
      return;
    }
    // Reaching the end counts as having watched all of it.
    if (opts.ended) bumpWatch(1);
    if (
      !done.has(active.id) &&
      !watchRequirementMet(active.type, tree.minWatchPct, opts.ended ? 1 : watchMaxRef.current)
    ) {
      if (opts.auto) autoCompleteGuard.current.delete(active.id);
      else toast(`Watch ${tree.minWatchPct}% to complete`, "info");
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
    await recordLessonView({
      userId: authUser.id,
      lessonId: active.id,
      courseId: tree.id,
      watchedSeconds: Math.floor(playhead),
      completed: true,
    });
    awardLessonComplete(active.id);
    await claimWatchPct(100, active);
    toast("Lesson completed", "success");

    const nextDone = new Set(done).add(active.id);
    const allDone = lessonsFlat.every((l) => nextDone.has(l.id));
    if (allDone && lessonsFlat.length > 0) {
      awardCourseComplete(tree.id);
      await claimXpKinds(["course_complete"], tree.id);
      const issued = await ensureCertificate(authUser.id, tree.id);
      if (issued) setHasCertificate(true);
      toast("Congratulations! You completed the course!", "success");
    }
    registerCourseCurriculum(
      authUser.id,
      tree.id,
      lessonsFlat.map((l) => l.id),
      Array.from(nextDone),
    );

    /*
       On a course with sequential unlock, finishing this lesson is what opens
       the next one — but only in the database. The tree in memory still has it
       locked, and `canPlay` would refuse to advance, leaving the learner on a
       finished lesson looking at a locked next one until they reloaded.

       So re-read the course when the lesson we just finished was holding
       something back. Only then: on an ordinary course nothing changed, and a
       refetch after every lesson would be a pointless round trip.
    */
    let advanceTo = nextLesson;
    if (tree.sequentialUnlock && nextLesson && !canPlay(nextLesson)) {
      const { fetchCourseById } = await import("@/lib/lms");
      const fresh = await fetchCourseById(tree.id);
      if (fresh) {
        setTree(fresh);
        advanceTo = fresh.modules.flatMap((m) => m.lessons).find((l) => l.id === nextLesson.id) ?? null;
      }
    }

    if (advanceTo && canPlay(advanceTo)) {
      selectLesson(advanceTo.id);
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
    const lesson = lessonsFlat.find(item => item.id === id);
    if (!lesson || !canPlay(lesson)) return;
    setWatching(true);
    const module = tree?.modules.find(item => item.lessons.some(lesson => lesson.id === id));
    if(module) setOpenMods(previous => new Set([...previous, module.id]));
    if (active?.id && playhead > 2) {
      saveWatchProgress(authUser?.id, active.id, playhead, 0, tree?.id, { force: true });
    }
    setActiveLessonId(id);
    setIsPlayingAudio(false);
    writeLessonUrl(id);
  }

  /* Applying a lesson id that arrived from the address bar (back/forward). Goes
     through the same guard as a click, so a link to a locked lesson is declined
     the same way. */
  selectFromUrlRef.current = (value: string) => {
    const lesson =
      lessonsFlat.find((l) => l.id === value) ||
      (/^\d+$/.test(value) ? lessonsFlat[Number(value) - 1] : undefined);
    if (!lesson || !canPlay(lesson)) return;
    setActiveLessonId(lesson.id);
    setWatching(true);
  };

  function handleLocalProgress(currentTime: number, duration: number) {
    setPlayhead(currentTime);
    setAudioCurrentTime(currentTime);
    if (duration > 0) setAudioDuration(duration);

    if (!active || !tree) return;
    if (duration > 0) bumpWatch(currentTime / duration);
    saveWatchProgress(authUser?.id, active.id, currentTime, duration, tree.id);
    if (authUser?.id && duration > 8) {
      const ratio = Math.min(100, (currentTime / duration) * 100);
      void claimWatchPct(ratio, active);
    }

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

    if (
      authUser?.id &&
      enrolled &&
      duration > 15 &&
      currentTime / duration >= 0.95 &&
      !done.has(active.id) &&
      !autoCompleteGuard.current.has(active.id)
    ) {
      autoCompleteGuard.current.add(active.id);
      void onComplete({ auto: true });
    }
  }

  function handlePopOut() {
    if (!active || !tree || !canPlay(active)) return;
    if (!(active.type === "video" || active.contentUrl?.trim())) {
      toast("This lesson has no media to pop out", "info");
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
    toast("Mini player active — feel free to explore", "success");
  }

  // Audio Mode Controls
  const toggleAudioPlay = () => {
    if (!audioElementRef.current) return;
    if (isPlayingAudio) {
      audioElementRef.current.pause();
      setIsPlayingAudio(false);
    } else {
      audioElementRef.current.play().catch(() => {});
      setIsPlayingAudio(true);
    }
  };

  const skipAudio = (seconds: number) => {
    if (!audioElementRef.current) return;
    const next = Math.max(0, Math.min(audioElementRef.current.currentTime + seconds, audioDuration || 9999));
    audioElementRef.current.currentTime = next;
    setAudioCurrentTime(next);
    setPlayhead(next);
  };

  const changeAudioSpeed = (rate: number) => {
    setAudioRate(rate);
    if (audioElementRef.current) {
      audioElementRef.current.playbackRate = rate;
    }
  };

  async function shareCourse() {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: tree?.title || "Course", url });
      } else {
        await navigator.clipboard.writeText(url);
        toast("Course link copied to clipboard", "success");
      }
    } catch {
      /* cancelled */
    }
  }

  /* Concurrent-stream limit (0259). Only signed-in members playing real media
     hold a lease — previews for visitors and article-only lessons never ask,
     and while the mini player owns this lesson it holds the lease instead. */
  const streamGate = useStreamGate(
    authUser?.id && active?.contentUrl && !(poppedOut && miniSession?.lessonId === active.id)
      ? active.id
      : null,
  );
  const streamGated = streamGate.gated;
  useEffect(() => {
    if (!streamGated) return;
    audioElementRef.current?.pause();
    setIsPlayingAudio(false);
  }, [streamGated]);
  const reportAudio = streamGate.report;
  useEffect(() => {
    if (!isPlayingAudio) {
      reportAudio(false);
      return;
    }
    reportAudio(true);
    const t = window.setInterval(() => reportAudio(true), 2000);
    return () => window.clearInterval(t);
  }, [isPlayingAudio, reportAudio]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-32 text-center">
        <Loader2 className="size-8 animate-spin text-brand" />
        <p className="mt-3 text-sm font-semibold text-ink-3">Loading classroom…</p>
      </div>
    );
  }

  if (!tree) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-24 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-surface-2 text-ink-3">
          <BookOpen className="size-8" />
        </div>
        <CourseMissingOrRestricted slug={slugOrId} />
        <button type="button" className={btn("primary", "md")} onClick={() => router.push("/learning")}>
          Back to Courses Hub
        </button>
      </div>
    );
  }

  const lessonResources = active?.resources ?? [];
  const allResources = [
    ...lessonResources,
    ...tree.resources.map((r) => ({ ...r, _course: true as const })),
  ];

  const miniOwnsActive = poppedOut && miniSession?.lessonId === active?.id && !!active;

  /* Which stages this lesson can actually be shown in. Offering "Listen" for a
     lesson with no media, or "Read" for one with no text, is an empty promise
     the learner has to click to discover. */
  const modes: { id: StageMode; label: string; icon: typeof Play }[] = [];
  if (active?.contentUrl) {
    modes.push({ id: "video", label: "Watch", icon: Play });
    if (active.videoProvider === "mp4" || /\.(mp3|m4a|wav|mp4|webm)(?:[?#]|$)/i.test(active.contentUrl)) {
      modes.push({ id: "listen", label: "Listen", icon: Volume2 });
    }
  }
  // A document lesson (type "article") is reader-only even with no typed body text yet —
  // without this, `modes` could come back empty and the fallback below would wrongly
  // default to "video" for a lesson that has no video at all.
  if (active?.bodyMd || active?.type === "article") {
    modes.push({ id: "reader", label: "Read", icon: FileText });
  }
  const mode: StageMode = modes.some((m) => m.id === stageMode)
    ? stageMode
    : (modes[0]?.id ?? "video");

  const rail = (
    <CurriculumRail
      modules={tree.modules}
      openMods={openMods}
      toggleMod={toggleMod}
      activeId={active?.id}
      done={done}
      canPlay={canPlay}
      onSelect={selectLesson}
      completed={completed}
      total={total}
      pct={pct}
      coverUrl={tree.coverUrl}
      allOpen={openMods.size === tree.modules.length}
      onToggleAll={() =>
        setOpenMods(
          openMods.size === tree.modules.length
            ? new Set()
            : new Set(tree.modules.map((m) => m.id)),
        )
      }
    />
  );

  if (!watching) {
    const resumeLesson = lessonsFlat.find((item) => !done.has(item.id)) ?? lessonsFlat[0];
    const previewLesson = lessonsFlat.find((l) => l.isPreview) ?? lessonsFlat[0];
    return (
      <>
      <XpBurstOverlay
        burst={xpBurst}
        onDone={() => {
          const next = xpQueue.current.shift();
          setXpBurst(next ?? null);
        }}
      />
      <div className="mx-auto max-w-[1240px] space-y-8 pb-16">
        {/* Breadcrumb Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link
            href="/learning"
            className="inline-flex items-center gap-1.5 font-bold text-ink-2 hover:text-ink transition"
          >
            <ArrowLeft className="size-4" /> Back to Course Library
          </Link>
          <div className="flex items-center gap-2 text-xs font-semibold text-ink-3">
            <span>Courses</span>
            <span>›</span>
            <span>{tree.category || "Masterclass"}</span>
            <span>›</span>
            <span className="max-w-[200px] truncate font-bold text-ink sm:max-w-none">
              {tree.title}
            </span>
          </div>
        </div>

        {/* Hero Banner Grid (Udemy + OTT Style) */}
        <div className="grid gap-8 lg:grid-cols-[1fr_390px] xl:grid-cols-[1fr_420px] items-start">
          {/* Left Column: Course Header, Metadata & Immediate Curriculum */}
          <div className="space-y-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-learn/15 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-learn">
                  {tree.category || "Masterclass"}
                </span>
                <span className="rounded-full bg-card-2 border border-line px-2.5 py-0.5 text-[11px] font-bold text-ink-2">
                  {tree.level || "All Levels"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11.5px] font-extrabold text-amber-600 dark:text-amber-400">
                  <StarFilled className="size-3.5" /> 4.9 Rating
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-ink leading-tight">
                {tree.title}
              </h1>
              {cohortBanner}

              {/* Compact Key Skill / Inclusions Chips (replaces long paragraphs) */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-semibold text-ink-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-learn/10 border border-learn/20 px-3 py-1 text-learn">
                  <Sparkles className="size-3.5" /> Full Video Course
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5" /> Practical Frameworks
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-card-2 border border-line px-3 py-1 text-ink-2">
                  <Award className="size-3.5 text-learn" /> Certificate Included
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-card-2 border border-line px-3 py-1 text-ink-2">
                  <Volume2 className="size-3.5 text-learn" /> Audio Mode
                </span>
              </div>
            </div>

            {/* Mentor & Quick Stats Bar (Compact & Sharp) */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-card p-3.5 shadow-xs">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={tree.mentorName} src={tree.instructorAvatarUrl} size={44} />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">
                    Instructor
                  </p>
                  <h3 className="text-sm font-black text-ink truncate">{tree.mentorName}</h3>
                  {tree.instructorTitle && (
                    <p className="text-xs text-ink-3 truncate">{tree.instructorTitle}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-bold text-ink-2 border-l border-line pl-4">
                <div>
                  <p className="font-bold text-ink tabular-nums text-sm">
                    {tree.learnerCount || 120}+
                  </p>
                  <p className="text-[10px] text-ink-3 font-medium">Learners</p>
                </div>
                <div>
                  <p className="font-bold text-ink tabular-nums text-sm">{total}</p>
                  <p className="text-[10px] text-ink-3 font-medium">Lessons</p>
                </div>
                {tree.duration && (
                  <div>
                    <p className="font-bold text-ink tabular-nums text-sm">{tree.duration}</p>
                    <p className="text-[10px] text-ink-3 font-medium">Duration</p>
                  </div>
                )}
              </div>
            </div>

            {/* Course Content / Syllabus Accordion (Front and Center) */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-lg font-black text-ink">Course Curriculum</h2>
                  <p className="text-xs text-ink-3 font-medium">
                    {tree.modules.length} sections · {total} lessons
                    {tree.duration ? ` · ${tree.duration} total length` : ""}
                  </p>
                </div>
                {tree.modules.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMods(
                        openMods.size === tree.modules.length
                          ? new Set()
                          : new Set(tree.modules.map((m) => m.id)),
                      )
                    }
                    className="text-xs font-bold text-learn hover:underline"
                  >
                    {openMods.size === tree.modules.length
                      ? "Collapse all sections"
                      : "Expand all sections"}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {tree.modules.map((mod, mi) => {
                  const isOpen = openMods.has(mod.id);
                  const modDone = mod.lessons.filter((l) => done.has(l.id)).length;
                  return (
                    <div
                      key={mod.id}
                      className="overflow-hidden rounded-2xl border border-line bg-card shadow-xs transition"
                    >
                      <button
                        type="button"
                        onClick={() => toggleMod(mod.id)}
                        className="flex w-full items-center justify-between gap-3 bg-card-2 p-4 text-left transition hover:bg-line/40"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-card text-ink font-extrabold text-xs">
                            {mi + 1}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm font-extrabold text-ink truncate">
                              {mod.title}
                            </h3>
                            <p className="text-[11px] text-ink-3">
                              {mod.lessons.length} lessons
                              {enrolled && modDone > 0
                                ? ` · ${modDone}/${mod.lessons.length} completed`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <span className="text-ink-3">
                          {isOpen ? (
                            <ChevronDown className="size-4" />
                          ) : (
                            <ChevronRight className="size-4" />
                          )}
                        </span>
                      </button>

                      {isOpen && (
                        <ul className="divide-y divide-line/60 border-t border-line bg-card">
                          {mod.lessons.map((l, li) => {
                            const isDone = done.has(l.id);
                            const allowed = canPlay(l);
                            const lessonThumb =
                              l.posterUrl?.trim() ||
                              (l.contentUrl ? extractYoutubeThumbnail(l.contentUrl) : null) ||
                              tree.coverUrl;
                            return (
                              <li key={l.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (allowed) selectLesson(l.id);
                                    else void onEnroll(l.id);
                                  }}
                                  className="group flex w-full items-center justify-between gap-3.5 p-3 sm:p-3.5 text-left transition hover:bg-card-2/80"
                                >
                                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                    {/* 16:9 Lesson Thumbnail */}
                                    <div className="relative aspect-video w-24 sm:w-28 shrink-0 overflow-hidden rounded-xl bg-card-2 border border-line/70 shadow-2xs">
                                      {lessonThumb ? (
                                        <img
                                          src={lessonThumb}
                                          alt={l.title}
                                          className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                                          loading="lazy"
                                        />
                                      ) : (
                                        <div className="flex size-full items-center justify-center bg-gradient-to-br from-[#0e2a47] via-[#14406E] to-[#1e3a5f] text-white/90">
                                          {/* A Document lesson has no video to take a poster from — a plain
                                              file icon, not a video play triangle, says so correctly. */}
                                          {l.type === "article" ? (
                                            <FileText className="size-4 text-white/75" />
                                          ) : (
                                            <Play className="size-4 fill-current text-white/75" />
                                          )}
                                        </div>
                                      )}

                                      {/* Thumbnail Scrim & Center Play/Done Glyph */}
                                      <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/45">
                                        <span
                                          className={cn(
                                            "grid size-6.5 place-items-center rounded-full shadow-sm transition-transform duration-200 group-hover:scale-110",
                                            isDone
                                              ? "bg-emerald-500 text-white"
                                              : "bg-black/60 text-white backdrop-blur-xs group-hover:bg-learn",
                                          )}
                                        >
                                          {isDone ? (
                                            <CheckCircle2 className="size-3.5" />
                                          ) : l.type === "article" ? (
                                            <FileText className="size-3" />
                                          ) : (
                                            <Play className="size-2.5 fill-current ml-0.5" />
                                          )}
                                        </span>
                                      </div>

                                      {/* Lesson Index Badge */}
                                      <span className="absolute top-1 left-1 rounded bg-black/75 px-1 py-0.2 text-[9px] font-black text-white tabular-nums">
                                        {li + 1}
                                      </span>

                                      {/* Duration Badge */}
                                      {l.durationLabel && (
                                        <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.2 text-[9px] font-bold text-white tabular-nums backdrop-blur-xs">
                                          {l.durationLabel}
                                        </span>
                                      )}
                                    </div>

                                    {/* Lesson Details */}
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <h4 className="text-sm font-bold text-ink transition-colors group-hover:text-learn line-clamp-1">
                                        {li + 1}. {l.title}
                                      </h4>
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        {l.isPreview && (
                                          <span className="rounded-full bg-learn/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-learn">
                                            Free Preview
                                          </span>
                                        )}
                                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-3">
                                          {l.type === "article" ? (
                                            <>
                                              <FileText className="size-3" /> Document
                                            </>
                                          ) : (
                                            <>
                                              <Play className="size-3 fill-current text-learn" /> Video
                                            </>
                                          )}
                                        </span>
                                        {isDone ? (
                                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                            <CheckCircle2 className="size-3" /> Completed
                                          </span>
                                        ) : !allowed ? (
                                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3">
                                            <Lock className="size-3" /> {lockNote(l)}
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Right Action Trigger */}
                                  <div className="flex items-center gap-2 shrink-0">
                                    {allowed ? (
                                      <span className="hidden sm:inline-flex items-center gap-1 rounded-xl bg-learn/10 border border-learn/20 px-2.5 py-1 text-xs font-bold text-learn opacity-0 transition group-hover:opacity-100">
                                        {isDone ? "Replay" : "Watch"}
                                      </span>
                                    ) : (
                                      <span className="rounded-lg bg-card-2 p-1.5 text-ink-3 border border-line">
                                        <Lock className="size-3.5" />
                                      </span>
                                    )}
                                  </div>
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
            </div>
          </div>

          {/* Right Column: Sticky Video Preview & Enrollment Card */}
          <div className="lg:sticky lg:top-[calc(var(--topbar-h,3.5rem)+1.5rem)] space-y-4">
            <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-lift">
              {/* Video Preview Stage with Play Button */}
              <div
                onClick={() => {
                  if (previewLesson && canPlay(previewLesson)) selectLesson(previewLesson.id);
                  else if (enrolled && resumeLesson) selectLesson(resumeLesson.id);
                  else void onEnroll(resumeLesson?.id);
                }}
                className="group relative aspect-video w-full cursor-pointer overflow-hidden bg-card-2"
                style={
                  tree.coverUrl
                    ? {
                        backgroundImage: `linear-gradient(to top, rgba(0,0,0,0.7) 0%, transparent 60%), url(${tree.coverUrl})`,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }
                    : undefined
                }
              >
                <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/40">
                  <span className="flex size-14 items-center justify-center rounded-full bg-learn text-white shadow-lift transition transform group-hover:scale-110">
                    <Play className="size-6 fill-current ml-1" />
                  </span>
                </div>
                <div className="absolute bottom-3 inset-x-3 flex items-center justify-between text-xs text-white">
                  <span className="rounded-full bg-black/60 px-2.5 py-1 font-bold backdrop-blur-md">
                    {previewLesson?.isPreview ? "Watch Free Preview" : "Course Teaser"}
                  </span>
                  <span className="font-bold drop-shadow-sm">{tree.duration || "Self-paced"}</span>
                </div>
              </div>

              {/* Pricing & CTA Panel */}
              <div className="p-6 space-y-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-ink">
                    {isPaid ? `₹${tree.price.toLocaleString("en-IN")}` : "Bonus"}
                  </span>
                  {!isPaid && (
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                      Bonus course · no charge
                    </span>
                  )}
                </div>

                {/* Progress bar if enrolled */}
                {enrolled && (
                  <div className="space-y-1.5 rounded-2xl border border-line bg-card-2 p-3">
                    <div className="flex justify-between text-xs font-bold text-ink">
                      <span>Your Progress</span>
                      <span className="tabular-nums text-learn">{pct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-learn transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-ink-3">
                      {completed} of {total} lessons completed
                    </p>
                  </div>
                )}

                {/* Main Action CTA */}
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={enrolling || !total || (isPaid && !enrolled && (buyBusy || !!pendingBuyId))}
                    onClick={() => {
                      if (enrolled) {
                        if (resumeLesson) selectLesson(resumeLesson.id);
                      } else if (locked) {
                        toast(lockedMessage, "danger");
                      } else {
                        void onEnroll(isPaid ? undefined : resumeLesson?.id);
                      }
                    }}
                    className={cn(btn("primary", "lg", "w-full"), "font-black text-sm shadow-soft")}
                  >
                    {!total
                      ? "Lessons Coming Soon"
                      : enrolling
                        ? "Enrolling…"
                      : enrolled
                        ? pct >= 100
                          ? "Review Course"
                          : pct > 0
                            ? "Continue Learning"
                            : "Start Course Now"
                        : locked
                          ? `For ${courseAudienceLabel(tree)}`
                          : isPaid
                            ? pendingBuyId
                              ? "Enrolment pending"
                              : buyLabel
                            : "Enrol in Bonus Course"}
                  </button>
                  {isPaid && !enrolled && pendingBuyId && (
                    <div className="rounded-2xl border border-line bg-card-2 p-3 text-[12px] text-ink-2">
                      <p>Enrolment pending — you&apos;ll get access once your payment is confirmed.</p>
                      <button
                        type="button"
                        disabled={buyBusy}
                        onClick={() => void onCancelBuy()}
                        className={cn(btn("outline", "sm"), "mt-2")}
                      >
                        Cancel request
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void onToggleWishlist()}
                      className={cn(
                        btn("outline", "md", "flex-1"),
                        wishlisted && "border-rose-500 text-rose-500",
                      )}
                    >
                      {wishlisted ? <HeartFilled className="size-4 mr-1.5" /> : <Heart className="size-4 mr-1.5" />}
                      {wishlisted ? "Saved" : "Save for Later"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void shareCourse()}
                      className={cn(btn("outline", "md"), "px-3")}
                      title="Share course"
                    >
                      <Share2 className="size-4" />
                    </button>
                  </div>
                </div>

                {/* Course Inclusions Checklist */}
                <div className="space-y-2.5 border-t border-line pt-4 text-xs text-ink-2 font-medium">
                  <p className="font-black text-ink uppercase tracking-wider text-[11px]">
                    This course includes:
                  </p>
                  <div className="flex items-center gap-2">
                    <Clock className="size-4 text-learn shrink-0" />
                    <span>{tree.duration || "Self-paced"} on-demand learning</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <BookOpen className="size-4 text-learn shrink-0" />
                    <span>{total} lessons in {tree.modules.length} curated sections</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Award className="size-4 text-learn shrink-0" />
                    <span>Verifiable certificate of completion</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2 className="size-4 text-learn shrink-0" />
                    <span>Audio listen mode with speed controls</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
    <XpBurstOverlay
      burst={xpBurst}
      onDone={() => {
        const next = xpQueue.current.shift();
        setXpBurst(next ?? null);
      }}
    />
    <div ref={workspaceRef} className="mx-auto w-full max-w-[1400px] scroll-mt-20 space-y-4">
      <AccessEndedNotice />
      {tree && <ProgrammeAccessNotice course={tree} />}
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header className="sticky top-[calc(var(--topbar-h,3.5rem)+0.25rem)] z-30 -mx-2 rounded-2xl border border-line bg-card/90 px-3 py-2.5 shadow-sm backdrop-blur-xl sm:px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (active && audioDuration > 8) {
                void claimWatchPct(
                  Math.min(99, (playhead / audioDuration) * 100),
                  active,
                );
              }
              setWatching(false);
              /* Back to the overview — the address should say so too, or a
                 reload would drop the learner straight back into the player. */
              writeLessonUrl(null);
              writeUrlParam("watch", null);
            }}
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-card-2 text-ink-2 transition hover:text-ink"
            aria-label="Back to course overview"
            title="Back to course overview"
          >
            <ArrowLeft className="size-4" />
          </button>

          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink-3">
              <BookOpen className="size-3 shrink-0 text-learn" />
              <span className="truncate">
                {activeIndex >= 0
                  ? "Lesson " + (activeIndex + 1) + " of " + total
                  : total + " lessons"}
              </span>
            </p>
            <h1 className="truncate text-sm font-extrabold text-ink sm:text-base">
              {tree.title}
            </h1>
          </div>

          {/* Progress reads as one number with a rail under it, rather than a
              meter competing with the buttons beside it. */}
          <div className="hidden shrink-0 sm:block">
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-black tabular-nums text-ink">{pct}%</span>
              <span className="text-[11px] text-ink-3">complete</span>
            </div>
            <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-learn transition-all duration-500"
                style={{ width: pct + "%" }}
              />
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => void onToggleWishlist()}
              className={cn(
                "grid size-9 place-items-center rounded-xl border transition",
                wishlisted
                  ? "border-learn/30 bg-learn/10 text-learn"
                  : "border-line bg-card-2 text-ink-3 hover:text-ink",
              )}
              aria-label={wishlisted ? "Saved" : "Save course"}
              title={wishlisted ? "Saved" : "Save course"}
            >
              {wishlisted ? <HeartFilled className="size-4" /> : <Heart className="size-4" />}
            </button>

            <button
              type="button"
              onClick={() => void shareCourse()}
              className="grid size-9 place-items-center rounded-xl border border-line bg-card-2 text-ink-3 transition hover:text-ink"
              aria-label="Share course"
              title="Share course"
            >
              <Share2 className="size-4" />
            </button>

            {!enrolled ? (
              <button
                type="button"
                className={btn("primary", "sm")}
                disabled={enrolling || (isPaid && (buyBusy || !!pendingBuyId))}
                onClick={() => void onEnroll()}
              >
                {enrolling ? "Enrolling…" : isPaid ? (pendingBuyId ? "Enrolment pending" : buyLabel) : "Enrol"}
              </button>
            ) : (
              <span
                className="hidden items-center gap-1 rounded-xl border border-success/25 bg-success/10 px-2.5 py-1.5 text-xs font-bold text-success sm:inline-flex"
                title="You are enrolled"
              >
                <CheckCircle2 className="size-3.5" /> Enrolled
              </span>
            )}
          </div>
        </div>
        {cohortBanner}

        {/* Phones get the progress rail full width instead of a cramped column. */}
        <div className="mt-2 flex items-center gap-2 sm:hidden">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-learn transition-all duration-500"
              style={{ width: pct + "%" }}
            />
          </div>
          <span className="text-[11px] font-bold tabular-nums text-ink-3">{pct}%</span>
        </div>
      </header>

      <div
        className={cn(
          "grid gap-4",
          theaterMode
            ? "grid-cols-1"
            : "grid-cols-1 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_26rem]",
        )}
      >
        <div className="min-w-0 space-y-4">
          {/* ── Stage ───────────────────────────────────────────────────────
              The stage opens directly onto the lesson. Controls sit underneath,
              where they do not compete with what you came to look at. */}
          <div className="overflow-hidden rounded-3xl border border-line bg-card shadow-sm">
            {active && canPlay(active) ? (
              <>
                {mode === "video" && (
                  <div className="relative aspect-video w-full bg-black">
                    {miniOwnsActive ? (
                      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
                        <span className="grid size-12 place-items-center rounded-2xl bg-white/10">
                          <PictureInPicture2 className="size-6" />
                        </span>
                        <p className="text-sm font-bold">Playing in the mini player</p>
                        <div className="flex gap-2">
                          <button type="button" className={btn("primary", "sm")} onClick={() => dock()}>
                            Bring it back
                          </button>
                          <button type="button" className={btn("soft", "sm")} onClick={() => closeMini()}>
                            Close
                          </button>
                        </div>
                      </div>
                    ) : streamGate.gated ? (
                      <StreamLimitPanel gate={streamGate} />
                    ) : (
                      <LessonPlayer
                        key={`${active.id}:${streamGate.playerKey}`}
                        autoplay={streamGate.autoplay || undefined}
                        url={active.contentUrl}
                        provider={active.videoProvider}
                        lessonId={active.id}
                        watermark={authUser?.email || undefined}
                        title={active.title}
                        posterUrl={active.posterUrl || tree.coverUrl}
                        startAt={resumeHint}
                        className="!rounded-none !shadow-none"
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
                          if (!done.has(active.id)) void onComplete({ ended: true });
                        }}
                        onProgress={({ currentTime, duration, playing }) => {
                          handleLocalProgress(currentTime, duration);
                          streamGate.report(playing);
                        }}
                      />
                    )}
                  </div>
                )}

                {/* Listen — a calm surface. Cover, scrubber, three transport
                    controls, speed, sleep timer. The pulse halo and the twelve
                    animated bars are gone: they moved whether or not the audio
                    had any amplitude, so they encoded nothing while being the
                    loudest thing on a screen meant for listening. */}
                {mode === "listen" && streamGate.gated && (
                  <div className="aspect-video w-full bg-black">
                    <StreamLimitPanel gate={streamGate} />
                  </div>
                )}
                {mode === "listen" && (
                  <div className={cn("bg-ink px-5 py-8 text-white sm:px-8 sm:py-10", streamGate.gated && "hidden")}>
                    {active.contentUrl && (
                      <audio
                        ref={audioElementRef}
                        src={active.contentUrl}
                        onTimeUpdate={(e) => {
                          const el = e.currentTarget;
                          handleLocalProgress(el.currentTime, el.duration || audioDuration);
                        }}
                        onLoadedMetadata={(e) => {
                          const dur = e.currentTarget.duration;
                          if (dur) setAudioDuration(dur);
                        }}
                        onEnded={() => {
                          setIsPlayingAudio(false);
                          if (!done.has(active.id)) void onComplete({ ended: true });
                        }}
                      />
                    )}

                    <div className="mx-auto flex max-w-md flex-col items-center gap-6 text-center">
                      <div className="size-28 overflow-hidden rounded-2xl bg-white/10 shadow-lg">
                        {(active.posterUrl || tree.coverUrl || tree.instructorAvatarUrl) && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={active.posterUrl || tree.coverUrl || tree.instructorAvatarUrl || ""}
                            alt=""
                            className="size-full object-cover"
                          />
                        )}
                      </div>

                      <div className="min-w-0">
                        <h2 className="text-balance text-base font-bold leading-snug">{active.title}</h2>
                        <p className="mt-1 text-xs text-white/60">{tree.mentorName}</p>
                      </div>

                      <div className="w-full">
                        <input
                          type="range"
                          min={0}
                          max={audioDuration || 100}
                          value={audioCurrentTime}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setAudioCurrentTime(val);
                            if (audioElementRef.current) audioElementRef.current.currentTime = val;
                          }}
                          className="h-1.5 w-full cursor-pointer rounded-lg bg-white/20 accent-[var(--color-learn)]"
                          aria-label="Seek"
                        />
                        <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-white/60">
                          <span>{fmtClock(audioCurrentTime)}</span>
                          <span>{fmtClock(audioDuration)}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-7">
                        <button
                          type="button"
                          onClick={() => skipAudio(-15)}
                          className="grid size-11 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
                          aria-label="Back 15 seconds"
                        >
                          <RotateCcw className="size-5" />
                        </button>
                        <button
                          type="button"
                          onClick={toggleAudioPlay}
                          className="grid size-16 place-items-center rounded-full bg-white text-ink shadow-xl transition active:scale-95"
                          aria-label={isPlayingAudio ? "Pause" : "Play"}
                        >
                          {isPlayingAudio ? (
                            <Pause className="size-6 fill-current" />
                          ) : (
                            <Play className="ml-0.5 size-6 fill-current" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => skipAudio(15)}
                          className="grid size-11 place-items-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
                          aria-label="Forward 15 seconds"
                        >
                          <RotateCw className="size-5" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                        <div className="flex items-center gap-0.5 rounded-xl bg-white/10 p-0.5">
                          {SPEED_OPTIONS.map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => changeAudioSpeed(rate)}
                              className={cn(
                                "rounded-lg px-2 py-1 font-bold tabular-nums transition",
                                audioRate === rate ? "bg-white text-ink" : "text-white/70 hover:text-white",
                              )}
                            >
                              {rate}&times;
                            </button>
                          ))}
                        </div>

                        <select
                          value={sleepTimer}
                          onChange={(e) => setSleepTimer(Number(e.target.value))}
                          className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                          aria-label="Sleep timer"
                        >
                          {SLEEP_TIMER_OPTIONS.map((opt) => (
                            <option key={opt.minutes} value={opt.minutes} className="bg-ink text-white">
                              {opt.minutes === 0 ? "No timer" : "Sleep: " + opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {mode === "reader" && (
                  <article className="mx-auto max-w-2xl space-y-4 p-6 sm:p-10">
                    <div className="border-b border-line pb-4">
                      <h2 className="text-xl font-black text-ink">{active.title}</h2>
                      {active.durationLabel && (
                        <p className="mt-1 flex items-center gap-1 text-xs text-ink-3">
                          <Clock className="size-3" /> {active.durationLabel}
                        </p>
                      )}
                    </div>
                    <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">
                      {active.bodyMd || active.description}
                    </div>
                    {/* A document lesson's actual content — surfaced here directly, not left
                        for the learner to go find under a separate "Resources" tab. The
                        primary file previews inline when we know how (Drive, PDF, Office);
                        "Open in new tab" always stays available too, never a dead end. */}
                    {active.resources && active.resources.length > 0 && (() => {
                      const [primary, ...rest] = active.resources;
                      const preview = primary ? resolveDocumentPreview(primary.url, primary.fileName) : null;
                      return (
                        <div className="space-y-3 pt-2">
                          {primary && preview && (
                            <div className="space-y-2">
                              {/* Taller than the 16:9 video box on purpose — a document page
                                  reads much better in a tall frame than a short, wide strip. */}
                              <div
                                className="relative w-full overflow-hidden rounded-2xl border border-line bg-card-2"
                                style={{ height: "min(75vh, 900px)", minHeight: 420 }}
                              >
                                <iframe
                                  src={preview.src}
                                  title={primary.title}
                                  className="size-full border-0"
                                  allowFullScreen
                                />
                              </div>
                              <a
                                href={primary.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-learn hover:underline"
                              >
                                <ExternalLink className="size-3.5" /> Open in new tab
                              </a>
                            </div>
                          )}
                          {(preview ? rest : active.resources).map((r) => (
                            <a
                              key={r.id}
                              href={r.url}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-3 rounded-2xl border border-line bg-card-2 p-4 transition hover:border-learn/40"
                            >
                              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-learn/10 text-learn">
                                <FileText className="size-5" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-bold text-ink">{r.title}</span>
                                <span className="text-[11px] text-ink-3">Tap to open</span>
                              </span>
                              <ExternalLink className="size-4 shrink-0 text-ink-3" />
                            </a>
                          ))}
                        </div>
                      );
                    })()}
                  </article>
                )}
              </>
            ) : active ? (
              <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
                <div className="grid size-14 place-items-center rounded-2xl bg-card-2 text-ink-3">
                  <Lock className="size-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">Enrol to open this lesson</h3>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-ink-3">
                    Enrolling costs nothing and keeps your progress across every chapter.
                  </p>
                </div>
                <button type="button" className={btn("primary", "md")} disabled={enrolling} onClick={() => void onEnroll(active.id)}>
                  {enrolling ? "Enrolling…" : "Enrol · Bonus"}
                </button>
              </div>
            ) : null}

            {/* ── One control bar, under the stage ─────────────────────────
                This used to be two stacked bars: modes and theater above the
                video, prev/next and complete below it. They are one row of
                decisions, so they are one row. */}
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-card-2 px-3 py-2.5">
              {modes.length > 1 && (
                <div className="flex items-center rounded-xl border border-line bg-card p-0.5">
                  {modes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (m.id === "listen" && playhead > 0 && audioElementRef.current) {
                          audioElementRef.current.currentTime = playhead;
                        }
                        setStageMode(m.id);
                        writeModeUrl(MODE_TO_URL[m.id]);
                      }}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                        mode === m.id ? "bg-learn/10 text-learn" : "text-ink-3 hover:text-ink",
                      )}
                    >
                      <m.icon className="size-3.5" />
                      <span className="hidden sm:inline">{m.label}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!prevLesson}
                  onClick={() => prevLesson && selectLesson(prevLesson.id)}
                  className="grid size-9 place-items-center rounded-xl border border-line bg-card text-ink-3 transition hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                  aria-label="Previous lesson"
                  title={prevLesson ? prevLesson.title : "This is the first lesson"}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={!nextLesson}
                  onClick={() => nextLesson && selectLesson(nextLesson.id)}
                  className="grid size-9 place-items-center rounded-xl border border-line bg-card text-ink-3 transition hover:text-ink disabled:pointer-events-none disabled:opacity-35"
                  aria-label="Next lesson"
                  title={nextLesson ? nextLesson.title : "This is the last lesson"}
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>

              {mode === "video" && (
                <button
                  type="button"
                  onClick={() => setTheaterMode(!theaterMode)}
                  className={cn(
                    "hidden size-9 place-items-center rounded-xl border border-line transition lg:grid",
                    theaterMode ? "bg-learn/10 text-learn" : "bg-card text-ink-3 hover:text-ink",
                  )}
                  aria-label={theaterMode ? "Exit wide mode" : "Wide mode"}
                  title={theaterMode ? "Exit wide mode" : "Wide mode"}
                >
                  {theaterMode ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </button>
              )}

              <div className="ml-auto">
                {active &&
                  (done.has(active.id) ? (
                    <button
                      type="button"
                      onClick={() => void onComplete()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-success/25 bg-success/10 px-3 py-2 text-xs font-bold text-success transition"
                    >
                      <Check className="size-3.5" /> Completed
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void onComplete()}
                      className={btn("primary", "sm")}
                    >
                      <CheckCircle2 className="size-3.5" /> Mark complete
                    </button>
                  ))}
                {active && !done.has(active.id) && watchBlocked && (
                  <p className="mt-1 text-right text-[11px] font-semibold text-ink-3">
                    Watch {minWatchPct}% to complete
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* On phones the curriculum belongs directly under the player, not
              below three tabs of supporting material. */}
          {!theaterMode && <div className="lg:hidden">{rail}</div>}

          {/* ── Supporting material ─────────────────────────────────────────
              Three tabs, not four. Curriculum is not a tab, because it is the
              rail — printing it in both places meant two things to keep in
              step and two places to look. */}
          <div className="rounded-3xl border border-line bg-card shadow-sm">
            <div className="scrollbar-none flex items-center gap-1 overflow-x-auto border-b border-line px-3">
              {(
                [
                  { id: "overview" as const, label: "About", count: 0 },
                  { id: "resources" as const, label: "Resources", count: allResources.length },
                  { id: "notes" as const, label: "Notes", count: 0 },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { setTab(t.id); writeTabUrl(t.id); }}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-bold transition",
                    tab === t.id
                      ? "border-learn text-learn"
                      : "border-transparent text-ink-3 hover:text-ink",
                  )}
                >
                  {t.label}
                  {t.count > 0 && (
                    <span className="rounded-full bg-card-2 px-1.5 py-0.5 text-[10px] font-black tabular-nums text-ink-3">
                      {t.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-6">
              {tab === "overview" && (
                <div className="space-y-6">
                  <p className="text-sm leading-relaxed text-ink-2">
                    {active?.description || tree.description || "No description for this lesson yet."}
                  </p>

                  {tree.learnPoints?.length > 0 && (
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-ink-3">
                        What you will learn
                      </h3>
                      <ul className="mt-3 grid gap-2.5 text-sm text-ink-2 sm:grid-cols-2">
                        {tree.learnPoints.map((pt, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <Check className="mt-0.5 size-4 shrink-0 text-learn" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex items-start gap-3 rounded-2xl border border-line bg-card-2 p-4">
                    <Avatar name={tree.mentorName} src={tree.instructorAvatarUrl} size={44} />
                    <div className="min-w-0">
                      <h4 className="text-sm font-black text-ink">{tree.mentorName}</h4>
                      {tree.instructorTitle && (
                        <p className="text-xs text-ink-3">{tree.instructorTitle}</p>
                      )}
                      {tree.instructorBio && (
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{tree.instructorBio}</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "resources" &&
                (allResources.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-10 text-center">
                    <Download className="size-6 text-ink-3" />
                    <p className="text-xs text-ink-3">No downloads attached to this course.</p>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {allResources.map((r, i) => (
                      <li key={i}>
                        <a
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-3 rounded-2xl border border-line bg-card-2 p-3 transition hover:border-learn/40"
                        >
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-learn/10 text-learn">
                            <FileText className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-ink">{r.title}</span>
                            {"_course" in r && (
                              <span className="text-[11px] text-ink-3">Course resource</span>
                            )}
                          </span>
                          <ExternalLink className="size-4 shrink-0 text-ink-3" />
                        </a>
                      </li>
                    ))}
                  </ul>
                ))}

              {tab === "notes" && (
                <div className="space-y-3">
                  <textarea
                    value={notesText}
                    onChange={(e) => handleSaveNotes(e.target.value)}
                    placeholder="Write a note for this lesson…"
                    rows={7}
                    className="w-full resize-y rounded-2xl border border-line bg-card-2 p-3.5 text-sm text-ink placeholder:text-ink-3 focus:border-learn focus:outline-none"
                  />
                  <p className="text-[11px] text-ink-3">Notes are kept on this device.</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {!theaterMode && <aside className="hidden lg:block">{rail}</aside>}
      </div>
    </div>
    </>
  );
}

function fmtClock(secs: number) {
  const v = Number.isFinite(secs) && secs > 0 ? secs : 0;
  const m = Math.floor(v / 60);
  const s = Math.floor(v % 60);
  return m + ":" + String(s).padStart(2, "0");
}

/* ── The curriculum, defined once ─────────────────────────────────────────
   Rendered in two places — inline under the player on phones, in the sticky
   rail on desktop — but from one component, so the two cannot drift apart the
   way the old tab and sidebar pair could. */
function CurriculumRail({
  modules,
  openMods,
  toggleMod,
  activeId,
  done,
  canPlay,
  onSelect,
  completed,
  total,
  pct,
  onToggleAll,
  allOpen,
  coverUrl,
}: {
  modules: LmsModule[];
  openMods: Set<string>;
  toggleMod: (id: string) => void;
  activeId?: string;
  done: Set<string>;
  canPlay: (l: LmsLesson) => boolean;
  onSelect: (id: string) => void;
  completed: number;
  total: number;
  pct: number;
  onToggleAll: () => void;
  allOpen: boolean;
  coverUrl?: string;
}) {
  return (
    <div className="rounded-3xl border border-line bg-card shadow-sm lg:sticky lg:top-[calc(var(--topbar-h,3.5rem)+5.5rem)]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-ink">Chapters</h3>
          <p className="text-[11px] text-ink-3">
            {completed} of {total} done · {pct}%
          </p>
        </div>
        {modules.length > 1 && (
          <button
            type="button"
            onClick={onToggleAll}
            className="shrink-0 text-[11px] font-bold text-learn transition hover:underline"
          >
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        )}
      </div>

      <div className="scrollbar-thin max-h-[min(65vh,38rem)] space-y-1.5 overflow-y-auto p-2.5">
        {modules.length === 0 ? (
          <p className="py-8 text-center text-xs text-ink-3">No chapters yet.</p>
        ) : (
          modules.map((mod, mi) => {
            const isOpen = openMods.has(mod.id);
            const modDone = mod.lessons.filter((l) => done.has(l.id)).length;
            const modComplete = mod.lessons.length > 0 && modDone === mod.lessons.length;

            return (
              <div key={mod.id} className="overflow-hidden rounded-2xl border border-line">
                <button
                  type="button"
                  onClick={() => toggleMod(mod.id)}
                  className="flex w-full items-center gap-2.5 bg-card-2 p-3 text-left transition hover:bg-line/40"
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-card text-ink-3">
                    {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-ink">
                      {mi + 1}. {mod.title}
                    </span>
                    <span className="text-[10px] text-ink-3">
                      {modDone}/{mod.lessons.length} lessons
                    </span>
                  </span>
                  {modComplete && (
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success/10 text-success">
                      <Check className="size-3" />
                    </span>
                  )}
                </button>

                {isOpen && (
                  <ul className="divide-y divide-line/50 border-t border-line bg-card">
                    {mod.lessons.map((lesson, li) => {
                      const isActive = lesson.id === activeId;
                      const isDone = done.has(lesson.id);
                      const isLocked = !canPlay(lesson);
                      const railThumb =
                        lesson.posterUrl?.trim() ||
                        (lesson.contentUrl ? extractYoutubeThumbnail(lesson.contentUrl) : null) ||
                        coverUrl;

                      return (
                        <li key={lesson.id}>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => onSelect(lesson.id)}
                            className={cn(
                              "flex w-full items-center gap-2.5 px-3 py-2 text-left transition",
                              isActive ? "bg-learn/10" : "hover:bg-card-2",
                              isLocked && "cursor-not-allowed opacity-45",
                            )}
                          >
                            {/* Miniature 16:9 Thumbnail */}
                            <div className="relative aspect-video w-12 shrink-0 overflow-hidden rounded-md bg-card-2 border border-line/60">
                              {railThumb ? (
                                <img
                                  src={railThumb}
                                  alt={lesson.title}
                                  className="size-full object-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="flex size-full items-center justify-center bg-gradient-to-br from-[#0e2a47] to-[#14406E] text-white/80">
                                  {lesson.type === "article" ? (
                                    <FileText className="size-2" />
                                  ) : (
                                    <Play className="size-2 fill-current" />
                                  )}
                                </div>
                              )}
                              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                {isDone ? (
                                  <CheckCircle2 className="size-3 text-emerald-400" />
                                ) : isLocked ? (
                                  <Lock className="size-2 text-white/80" />
                                ) : isActive ? (
                                  lesson.type === "article" ? (
                                    <FileText className="size-2 text-learn" />
                                  ) : (
                                    <Play className="size-2 fill-current text-learn" />
                                  )
                                ) : null}
                              </div>
                            </div>

                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "block truncate text-xs",
                                  isActive ? "font-bold text-learn" : "text-ink-2",
                                )}
                              >
                                {li + 1}. {lesson.title}
                              </span>
                            </span>

                            <span className="flex shrink-0 items-center gap-1.5">
                              {lesson.isPreview && !isDone && (
                                <span className="rounded bg-card-2 px-1.5 py-0.5 text-[9px] font-black uppercase text-ink-3">
                                  Preview
                                </span>
                              )}
                              {lesson.durationLabel && (
                                <span className="text-[10px] tabular-nums text-ink-3">
                                  {lesson.durationLabel}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/** Shared link to a course the reader may not open (0282): name it and say it is for selected
    members, instead of "not found". Falls back to the not-found copy. */
function CourseMissingOrRestricted({ slug }: { slug: string }) {
  const [stub, setStub] = useState<{ title: string } | null>(null);
  useEffect(() => {
    let live = true;
    void fetchRestrictedCourseStub(slug).then((r) => live && setStub(r));
    return () => {
      live = false;
    };
  }, [slug]);
  if (stub) {
    return (
      <>
        <h2 className="text-lg font-bold text-ink">{stub.title}</h2>
        <p className="text-xs text-ink-3">
          This course is only for selected members (a special programme or batch). If you should have access, email info@uniklife.com.
        </p>
      </>
    );
  }
  return (
    <>
      <h2 className="text-lg font-bold text-ink">Course Not Found</h2>
      <p className="text-xs text-ink-3">This course may be unpublished or the link may have expired.</p>
    </>
  );
}
