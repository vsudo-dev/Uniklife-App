"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  Eye,
  FilePlus,
  FileText,
  Flame,
  GraduationCap,
  Heart,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Trophy,
  Tv,
  Upload,
  UserMinus,
  Users,
  Video,
  X,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Field, Modal } from "@/components/ui/modal";
import { GoogleDriveDialog, DriveDocumentPickerDialog, type DriveChoice } from "./google-drive-dialog";
import { useStaffAccess } from "./staff-access";
import { DRIVE_BUSY_BADGE, driveFileIdFromUrl, lessonVideoPatch, mergeVideoPatch } from "@/lib/google-drive";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  VIDEO_PROVIDERS,
  secureContentUrl,
  addCourseResource,
  addLesson,
  addLessonResource,
  addModule,
  adminFetchCourseCertificates,
  adminFetchCourseStudents,
  adminFetchWishlistCounts,
  adminIssueCertificate,
  adminRemoveEnrollment,
  adminRevokeCertificate,
  autoDetectVideoDuration,
  detectVideoMeta,
  calculateCurriculumDuration,
  courseAudienceLabel,
  createCourse,
  deleteCourse,
  deleteCourseResource,
  deleteLesson,
  deleteLessonResource,
  deleteModule,
  detectVideoProvider,
  extractYoutubeThumbnail,
  fetchAdminLmsAnalytics,
  fetchAllCoursesAdmin,
  fetchCourseById,
  fetchPlatformMediaLibrary,
  formatSecondsToDurationLabel,
  getLessonResources,
  probeDirectVideoDuration,
  reorderLessons,
  reorderModules,
  resolveImageUrl,
  resolvePlayback,
  updateCourse,
  updateLesson,
  updateModule,
  uploadCourseFile,
  type AdminCourseCertificate,
  type AdminCourseStudent,
  type AdminLmsAnalytics,
  type CourseStatus,
  type LessonType,
  type LmsCourse,
  type LmsLesson,
  type LmsModule,
  type PlatformMediaItem,
  type VideoProvider,
} from "@/lib/lms";
import { AudiencePicker } from "@/components/admin/audience-picker";
import { CourseAccessSummary, CourseMembershipAudience, CourseProgrammeAudience } from "@/components/admin/course-membership-audience";
import { AccessDripPanel } from "@/components/admin/lms/access-drip-panel";
import { readUrlParam, writeUrlParam } from "@/lib/url-state";
import type { Audience } from "@/lib/uniklife";
import {
  formatAssessmentToMarkdown,
  generateLmsAssessment,
  generateLmsDescription,
  getSuggestedAssessmentPrompts,
  getSuggestedDescriptionPrompts,
  type AssessmentQuestion,
} from "@/lib/lms-ai";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { SecureVideoPanel } from "./secure-video-panel";
import { DriveStreamPanel } from "./drive-stream-panel";
import { LessonPlayer } from "@/components/learning/lesson-player";
import { HlsPreviewVideo } from "./hls-preview-video";
import { PreviewAsMemberPicker } from "./view-as/preview-as-member-picker";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";
import { resolveDocumentPreview } from "@/lib/document-preview";

/* Display label only — the stored value stays "article" (no schema change). A lesson with
   no video is just a document/reading entry; "article" was never shown to admins as a human
   word before today (no existing lesson used any non-video type), so relabelling it here is
   safe everywhere at once. */
const LESSON_TYPE_LABELS: Record<LessonType, string> = {
  video: "Video",
  article: "Document",
  quiz: "Quiz",
  worksheet: "Worksheet",
  assignment: "Assignment",
  certificate: "Certificate",
};

/**
 * Full LMS admin — analytics (enrollments, trending, top videos, learning LB)
 * + modern visual course studio (1-click episode setup, drag-and-drop thumbnails,
 * AI descriptions, relatable file attachments, AI assessment generation & Live Learner Preview).
 */
export function LmsAdmin() {
  const authUser = useStore((s) => s.authUser);
  const [courses, setCourses] = useState<Omit<LmsCourse, "modules" | "resources">[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [analytics, setAnalytics] = useState<AdminLmsAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [wishlistCounts, setWishlistCounts] = useState<Record<string, number>>({});

  const reload = useCallback(async () => {
    setLoading(true);
    const [rows, wl] = await Promise.all([fetchAllCoursesAdmin(), adminFetchWishlistCounts()]);
    setCourses(rows);
    setWishlistCounts(wl);
    setLoading(false);
  }, []);

  const reloadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    const a = await fetchAdminLmsAnalytics();
    setAnalytics(a);
    setAnalyticsLoading(false);
  }, []);

  useEffect(() => {
    void reload();
    void reloadAnalytics();
  }, [reload, reloadAnalytics]);

  async function onCreate() {
    if (!authUser?.id) {
      toast("Sign in as admin to create courses", "danger");
      return;
    }
    if (!newTitle.trim()) return;
    const row = await createCourse({
      title: newTitle.trim(),
      authorId: authUser.id,
      isFree: true,
    });
    if (!row) {
      toast("Could not create course — check permissions", "danger");
      return;
    }
    toast("Course created as draft", "success");
    setCreateOpen(false);
    setNewTitle("");
    await reload();
    setEditingId(row.id);
  }

  if (editingId) {
    return (
      <CourseEditor
        courseId={editingId}
        authorId={authUser?.id ?? ""}
        onBack={() => {
          setEditingId(null);
          void reload();
          void reloadAnalytics();
        }}
      />
    );
  }

  const published = courses.filter((c) => c.status === "published").length;
  const a = analytics;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Learning management"
        sub="Analytics, enrollments, trending courses & full LMS builder"
        actions={
          <button type="button" className={btn("primary", "sm")} onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" /> New course
          </button>
        }
      />

      <Tabs
        urlKey="tab"
        defaultId="courses"
        items={[
          {
            id: "courses",
            label: "Courses",
            content: (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Kpi label="Total courses" value={String(courses.length)} icon={BookOpen} tone="brand" />
                  <Kpi label="Published" value={String(published)} icon={Check} tone="success" />
                  <Kpi label="Draft / private" value={String(courses.length - published)} icon={Video} tone="muted" />
                </div>

                <div className="card overflow-hidden">
                  <Table head={["Course", "Instructor", "Level", "Price · Who can enrol", "Status", "Actions"]}>
                    {courses.map((c) => (
                      <tr
                        key={c.id}
                        className="cursor-pointer transition hover:bg-card-2/50"
                        onClick={() => setEditingId(c.id)}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {c.coverUrl ? (
                              <div className="relative h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-black/10">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={resolveImageUrl(c.coverUrl)}
                                  alt=""
                                  className="size-full object-cover"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLElement).style.display = "none";
                                  }}
                                />
                              </div>
                            ) : (
                              <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-lg bg-learn/10 text-learn">
                                <BookOpen className="size-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-bold text-ink">{c.title}</p>
                              <p className="text-[11px] text-ink-3">
                                {c.category || "General"} · {c.duration || "Self-paced"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-2">
                          {c.mentorName}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-3">
                          {c.level}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs">
                          <span className="font-semibold text-ink">
                            {c.isFree ? "Bonus" : `₹${c.price.toLocaleString("en-IN")}`}
                          </span>
                          <span
                            className={cn("ml-1 text-[11px]", courseAudienceLabel(c).startsWith("No one") ? "font-semibold text-danger" : "text-ink-3")}
                            title={courseAudienceLabel(c).startsWith("No one") ? "Nobody can enrol: this course is restricted to no level. Open it in Studio and pick who it is for." : undefined}
                          >
                            ({courseAudienceLabel(c)})
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Pill tone={c.status === "published" ? "success" : "warning"}>
                            {c.status}
                          </Pill>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={btn("soft", "sm")}
                            onClick={() => setEditingId(c.id)}
                          >
                            Studio
                          </button>
                        </td>
                      </tr>
                    ))}
                  </Table>
                  {courses.length === 0 && !loading && (
                    <div className="p-8 text-center text-sm text-ink-3">
                      No courses yet. Click &quot;New course&quot; to build your first curriculum.
                    </div>
                  )}
                </div>
              </div>
            ),
          },
          {
            id: "analytics",
            label: "Analytics",
            content: analyticsLoading || !a ? (
              <div className="flex justify-center py-16 text-ink-3">
                <Loader2 className="size-8 animate-spin text-learn" />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Kpi label="Enrolments" value={String(a.totalEnrollments)} icon={Users} tone="brand" />
                  <Kpi label="Lesson completions" value={String(a.totalLessonCompletions)} icon={Check} tone="success" />
                  <Kpi label="Video plays" value={String(a.totalViews)} icon={Play} tone="warning" />
                  <Kpi
                    label="Watch time"
                    value={`${Math.round((a.totalWatchSeconds / 3600) * 10) / 10}h`}
                    icon={TrendingUp}
                    tone="brand"
                  />
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="Moving fast (7 days)" sub="Courses with the highest recent enrollment velocity">
                    {a.movingFast.length === 0 ? (
                      <EmptyMini text="No recent enrollment activity in the last 7 days." />
                    ) : (
                      <ul className="divide-y divide-line/70">
                        {a.movingFast.map((c) => (
                          <li key={c.courseId} className="flex items-center gap-3 py-2.5">
                            <span className="flex size-8 items-center justify-center rounded-lg bg-learn/10 text-learn">
                              <TrendingUp className="size-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-bold text-ink">{c.title}</p>
                              <p className="text-[11px] text-ink-3">{c.totalEnrollments} total enrolled</p>
                            </div>
                            <span className="text-[13px] font-extrabold tabular-nums text-learn">
                              +{c.enrollments7d}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>

                  <Panel title="Heavy viewing" sub="Courses with the most lesson views & watch time">
                    {a.heavyViewing.length === 0 ? (
                      <EmptyMini text="No view data yet — plays record as learners watch." />
                    ) : (
                      <ul className="divide-y divide-line/70">
                        {a.heavyViewing.map((c) => (
                          <li key={c.courseId} className="flex items-center gap-3 py-2.5">
                            <span className="flex size-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                              <Eye className="size-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-bold text-ink">{c.title}</p>
                              <p className="text-[11px] text-ink-3">{c.watchHours}h watched</p>
                            </div>
                            <span className="text-[13px] font-extrabold tabular-nums text-ink">{c.views}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>

                  <Panel title="Top videos" sub="Lessons with the most plays">
                    {a.topVideos.length === 0 ? (
                      <EmptyMini text="No video plays recorded yet." />
                    ) : (
                      <ul className="divide-y divide-line/70">
                        {a.topVideos.map((v, i) => (
                          <li key={v.lessonId} className="flex items-center gap-3 py-2.5">
                            <span className="w-5 text-center text-[11px] font-bold text-ink-3">{i + 1}</span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-bold text-ink">{v.title}</p>
                              <p className="truncate text-[11px] text-ink-3">{v.courseTitle}</p>
                            </div>
                            <div className="text-right text-[11px] font-semibold text-ink-2">
                              <p className="tabular-nums text-ink">{v.views} views</p>
                              <p className="text-ink-3">{v.completions} done</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>

                  <Panel title="Trending courses" sub="Weighted score: recent enrollments + views">
                    {a.trendingCourses.length === 0 ? (
                      <EmptyMini text="Trend data appears after enrollments and views." />
                    ) : (
                      <ul className="divide-y divide-line/70">
                        {a.trendingCourses.map((c) => (
                          <li key={c.courseId} className="flex items-center gap-3 py-2.5">
                            <span className="flex size-8 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600">
                              <Flame className="size-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-bold text-ink">{c.title}</p>
                              <p className="text-[11px] text-ink-3">
                                {c.enrollments} enrolled · {c.views} views
                              </p>
                            </div>
                            <span className="text-[12px] font-extrabold tabular-nums text-orange-600">
                              {c.score}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                </div>
              </div>
            ),
          },
        ]}
      />

      {createOpen && (
        <Modal
          open
          onClose={() => setCreateOpen(false)}
          title="Create New Course"
          sub="Add title to launch your curriculum studio"
          size="sm"
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className={btn("ghost", "sm")} onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button type="button" className={btn("primary", "sm")} onClick={() => void onCreate()}>
                Create & Open Studio
              </button>
            </div>
          }
        >
          <Field label="Course title">
            <input
              className="input w-full"
              placeholder="e.g. B2B Export Mastery: From Factory to Global Ports"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void onCreate();
                }
              }}
              autoFocus
            />
          </Field>
        </Modal>
      )}
    </div>
  );
}

const NL = "\n";

function EmptyMini({ text }: { text: string }) {
  return <p className="py-6 text-center text-[12px] text-ink-3">{text}</p>;
}

/* ===========================================================================
   CourseEditor: The Modern Curriculum & Episode Studio with Live Preview
=========================================================================== */

function CourseEditor({
  courseId,
  authorId,
  onBack,
}: {
  courseId: string;
  authorId: string;
  onBack: () => void;
}) {
  const [course, setCourse] = useState<LmsCourse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeLesson, setActiveLesson] = useState<LmsLesson | null>(null);
  const [editingChapter, setEditingChapter] = useState<LmsModule | null>(null);
  const [expandedChapterPreviewId, setExpandedChapterPreviewId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("curriculum");

  /* Old deep links: ?studio=details and ?studio=resources both live under
     Settings now. Map them once on mount so shared links keep working. */
  useEffect(() => {
    const legacy = readUrlParam("studio");
    if (legacy === "details" || legacy === "resources") {
      setActiveTab("settings");
      writeUrlParam("studio", "settings", "curriculum");
    }
  }, []);

  // Live Learner Preview Modal State
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLessonId, setPreviewLessonId] = useState<string | undefined>(undefined);

  // Quick-add "Pick from Google Drive" — lets a brand-new episode go straight to
  // Google's picker and (if chosen) "Stream from Drive", instead of always landing
  // as the plain gdrive iframe first and needing a second Edit Lesson trip to fix.
  const staffAccess = useStaffAccess();
  const canDrive = staffAccess.can("drive.manage") || staffAccess.role?.key === "platform_owner" || staffAccess.role?.key === "super_admin";
  const [quickDriveModuleId, setQuickDriveModuleId] = useState<string | null>(null);

  async function applyQuickDriveChoice(moduleId: string, c: DriveChoice): Promise<boolean> {
    if (!course) return false;
    const mod = course.modules.find((m) => m.id === moduleId);
    const pos = mod?.lessons.length ?? 0;
    const patch = lessonVideoPatch(c, { title: `Episode ${pos + 1}: Overview` });
    const id = await addLesson(moduleId, {
      title: patch.title || `Episode ${pos + 1}: Overview`,
      type: "video",
      position: pos,
      contentUrl: patch.contentUrl,
      videoProvider: patch.videoProvider,
      durationLabel: patch.durationLabel,
    });
    if (!id) {
      toast("Couldn't add this episode — you may not have permission to edit this course.", "danger");
      return false;
    }
    toast(
      patch.durationLabel
        ? `⚡ Episode created (${patch.durationLabel}) via Google Drive!`
        : "Episode created from Google Drive!",
      "success",
    );
    await reload(true);
    return true;
  }

  // Quick-add "Add Document" — a standalone chapter entry (type "article", shown to
  // admins as "Document") whose content is a file/link, not a video. No drive.manage
  // gate: unlike Drive video picking, this never touches Google — any staff who can
  // edit the course can use it, same as "1-Click Add".
  const [addDocModuleId, setAddDocModuleId] = useState<string | null>(null);

  async function applyAddDocument(
    moduleId: string,
    input: { title: string; url: string; fileName?: string },
  ): Promise<boolean> {
    if (!course) return false;
    const mod = course.modules.find((m) => m.id === moduleId);
    const pos = mod?.lessons.length ?? 0;
    const lessonTitle = input.title.trim() || input.fileName || `Document ${pos + 1}`;
    const id = await addLesson(moduleId, { title: lessonTitle, type: "article", position: pos });
    if (!id) {
      toast("Couldn't add this document — you may not have permission to edit this course.", "danger");
      return false;
    }
    const resId = await addLessonResource(id, {
      title: lessonTitle,
      url: input.url,
      fileName: input.fileName,
      kind: input.fileName ? "download" : "link",
    });
    if (!resId) {
      toast("Document entry created, but the file link couldn't be saved — open it and add the file again.", "danger");
    } else {
      toast("Document added!", "success");
    }
    await reload(true);
    return true;
  }

  // AI Modal states
  const [aiDescTarget, setAiDescTarget] = useState<{
    kind: "course" | "module" | "lesson";
    id: string;
    title: string;
    currentDesc?: string;
  } | null>(null);

  const [aiAssessmentTarget, setAiAssessmentTarget] = useState<{
    lessonId: string;
    title: string;
    description?: string;
  } | null>(null);

  const reload = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const c = await fetchCourseById(courseId);
    setCourse(c);
    if (!silent) setLoading(false);
  }, [courseId]);

  useEffect(() => {
    void reload(false);
  }, [reload]);

  if (loading || !course) {
    return (
      <div className="flex justify-center py-20 text-ink-3">
        <Loader2 className="size-8 animate-spin text-learn" />
      </div>
    );
  }

  const allCourseLessons = course.modules.flatMap((m) => m.lessons);
  const courseTotalRuntime = calculateCurriculumDuration(allCourseLessons);

  async function saveMeta(patch: Parameters<typeof updateCourse>[1]) {
    setSaving(true);
    const ok = await updateCourse(courseId, patch);
    setSaving(false);
    if (!ok) toast("Save failed", "danger");
    else {
      toast("Course saved", "success");
      await reload(true);
    }
  }

  async function onAddChapter() {
    const c = course;
    if (!c) return;
    const pos = c.modules.length;
    const id = await addModule(courseId, `Chapter ${pos + 1}`, pos);
    if (!id) toast("Could not add chapter", "danger");
    else {
      toast("Chapter added", "success");
      await reload(true);
    }
  }

  async function onMoveChapter(index: number, direction: "up" | "down") {
    if (!course) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= course.modules.length) return;

    const nextModules = [...course.modules];
    const temp = nextModules[index];
    nextModules[index] = nextModules[targetIndex];
    nextModules[targetIndex] = temp;

    setCourse({ ...course, modules: nextModules });

    const ok = await reorderModules(courseId, nextModules.map((m) => m.id));
    if (!ok) {
      toast("Could not save chapter order", "danger");
      await reload(true);
    } else {
      toast("Chapter reordered", "success");
      await reload(true);
    }
  }

  // 1-Click Quick Episode Setup
  async function onQuickSetupEpisode(moduleId: string, inputRaw: string) {
    const val = inputRaw.trim();
    if (!val || !course) return;

    const mod = course.modules.find((m) => m.id === moduleId);
    const pos = mod?.lessons.length ?? 0;

    const isUrl = /^(https?:\/\/|www\.)/i.test(val) || val.includes("youtube.com") || val.includes("youtu.be");

    // A Drive link pasted here (instead of using "Pick from Drive") used to be created
    // straight away as the plain Google-iframe format ("gdrive") — playable, but never
    // our own better player, and easy to miss since nothing said so at the time. Now it
    // redirects into the same "Pick from Drive" flow a deliberate click would reach, so
    // the only way to get the plain iframe is to genuinely choose it there — never by
    // accident. Only when the signed-in staff member actually has that picker available;
    // for anyone without drive.manage, the old direct-create behaviour still applies,
    // since redirecting them to a dialog they cannot use would be a dead end.
    if (isUrl && canDrive && detectVideoProvider(val) === "gdrive") {
      setQuickDriveModuleId(moduleId);
      toast("That's a Google Drive link — pick the same file here for the better player.", "info");
      return;
    }

    let contentUrl = "";
    let provider: VideoProvider | null = null;
    let posterUrl = "";
    let title = "";

    // Empty, not a guess: "10 min" used to be the fallback here whether or not
    // detection actually worked, so a failed detection silently saved a specific,
    // plausible-looking number — indistinguishable from a real one, and nothing
    // ever corrected it afterwards for providers (Drive, most HLS links) whose
    // player can't expose `onLoadedMetadata` to the editor. An empty label reads
    // honestly in the episode list ("· set duration") instead of lying with a
    // number, and the toast below says plainly when detection didn't happen.
    let durationLabel = "";
    if (isUrl) {
      contentUrl = val;
      provider = detectVideoProvider(val);
      const ytThumb = extractYoutubeThumbnail(val);
      if (ytThumb) posterUrl = ytThumb;
      title = `Episode ${pos + 1}: ${provider === "youtube" ? "Video Lesson" : "Overview"}`;
      const autoDur = await autoDetectVideoDuration(val);
      if (autoDur) durationLabel = autoDur;
    } else {
      title = val;
    }

    const id = await addLesson(moduleId, {
      title,
      type: "video",
      position: pos,
      contentUrl: contentUrl || undefined,
      videoProvider: provider,
      durationLabel,
    });

    if (id) {
      if (posterUrl) {
        await updateLesson(id, { posterUrl });
      }
      toast(
        isUrl
          ? durationLabel
            ? `⚡ Episode created (${durationLabel}) with auto-detected ${provider || "video"} stream!`
            : `Episode created — couldn't auto-detect the length for this ${provider || "video"} link. Set it in Edit Lesson.`
          : "Episode created!",
        isUrl && !durationLabel ? "info" : "success",
      );
      await reload(true);
    } else {
      toast("Could not create episode", "danger");
    }
  }

  async function onMoveLesson(moduleId: string, lessonIndex: number, direction: "up" | "down") {
    if (!course) return;
    const modIndex = course.modules.findIndex((m) => m.id === moduleId);
    if (modIndex === -1) return;
    const mod = course.modules[modIndex];
    const targetIndex = direction === "up" ? lessonIndex - 1 : lessonIndex + 1;
    if (targetIndex < 0 || targetIndex >= mod.lessons.length) return;

    const nextLessons = [...mod.lessons];
    const temp = nextLessons[lessonIndex];
    nextLessons[lessonIndex] = nextLessons[targetIndex];
    nextLessons[targetIndex] = temp;

    const nextModules = [...course.modules];
    nextModules[modIndex] = { ...mod, lessons: nextLessons };

    setCourse({ ...course, modules: nextModules });

    const ok = await reorderLessons(moduleId, nextLessons.map((l) => l.id));
    if (!ok) {
      toast("Could not save lesson order", "danger");
      await reload(true);
    } else {
      toast("Lesson reordered", "success");
      await reload(true);
    }
  }

  async function onPublishToggle() {
    const c = course;
    if (!c) return;
    const next: CourseStatus = c.status === "published" ? "draft" : "published";
    await saveMeta({ status: next });
  }

  async function onDeleteCourse() {
    const confirmed = await confirmDialog({
      title: "Delete this course?",
      description: "All chapters, lessons, and resources will be removed. Enrolled learners will lose access.",
      confirmLabel: "Delete course",
      tone: "danger",
    });
    if (!confirmed) return;
    const ok = await deleteCourse(courseId);
    if (ok) {
      toast("Course deleted", "info");
      onBack();
    } else toast("Delete failed", "danger");
  }

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All courses
      </button>

      {/* Studio Header Card */}
      <div className="rounded-2xl border border-line bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {course.coverUrl ? (
              <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-xl bg-black/10 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveImageUrl(course.coverUrl)}
                  alt=""
                  className="size-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = "none";
                  }}
                />
              </div>
            ) : (
              <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded-xl bg-learn/10 text-learn">
                <BookOpen className="size-6" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold tracking-tight">{course.title}</h2>
                <Pill tone={course.status === "published" ? "success" : "warning"}>{course.status}</Pill>
              </div>
              <p className="text-[12px] text-ink-3">
                {course.modules.length} chapters · {allCourseLessons.length} episodes ·{" "}
                <span className="inline-flex items-center gap-1 font-semibold text-brand">
                  <Clock className="size-3 text-brand" /> {courseTotalRuntime.formatted} total runtime
                </span> · Instructor:{" "}
                <span className="font-semibold text-ink-2">{course.mentorName}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* LIVE PREVIEW ACTION BUTTON */}
            <button
              type="button"
              className={cn(btn("soft", "sm"), "border border-brand/30 bg-brand/10 font-bold text-brand hover:bg-brand/20")}
              onClick={() => {
                setPreviewLessonId(undefined);
                setPreviewOpen(true);
              }}
            >
              <Eye className="size-3.5" /> Preview as learner
            </button>

            <button
              type="button"
              className={cn(
                btn(course.status === "published" ? "outline" : "primary", "sm"),
                course.status === "published" && "hover:border-warning hover:text-warning",
              )}
              disabled={saving}
              onClick={() => void onPublishToggle()}
            >
              {course.status === "published" ? "Unpublish" : "Publish to LMS"}
            </button>
            <button type="button" className={btn("ghost", "sm")} onClick={() => void onDeleteCourse()}>
              <Trash2 className="size-3.5 text-danger" /> Delete
            </button>
          </div>
        </div>
      </div>

      {/* Its own key, not "tab".
          The outer strip above already owns "tab"; two strips writing the same
          parameter would overwrite each other on every switch, so the inner one
          would appear to work until you used both. */}
      <Tabs
        urlKey="studio"
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          {
            id: "curriculum",
            label: "1 · Curriculum",
            content: (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-card-2/40 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <Sparkles className="size-4 text-brand" />
                    <span>
                      <strong className="text-ink">Step 1 · Curriculum.</strong> Add chapters, paste a video link to create a lesson, then open a lesson to edit it. Release timing lives in Access &amp; drip.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" className={btn("primary", "sm")} onClick={() => void onAddChapter()}>
                      <Plus className="size-3.5" /> Add chapter
                    </button>
                  </div>
                </div>

                {course.modules.length === 0 && (
                  <div className="rounded-2xl border-2 border-dashed border-line p-12 text-center">
                    <BookOpen className="mx-auto size-10 text-ink-3/60" />
                    <h3 className="mt-3 text-sm font-bold text-ink">No curriculum chapters yet</h3>
                    <p className="mt-1 text-xs text-ink-3">
                      Start building your course by adding your first chapter.
                    </p>
                    <button type="button" className={cn(btn("primary", "sm"), "mt-4")} onClick={() => void onAddChapter()}>
                      <Plus className="size-3.5" /> Add Chapter 1
                    </button>
                  </div>
                )}

                {course.modules.map((mod, modIdx) => (
                  <div key={mod.id} className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
                    {/* Chapter Header */}
                    <div className="border-b border-line/70 bg-card-2/60 px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-learn/10 font-mono text-xs font-extrabold text-learn">
                            {modIdx + 1}
                          </span>
                          <input
                            className="input h-8 flex-1 font-bold text-ink"
                            defaultValue={mod.title}
                            onBlur={(e) => {
                              if (e.target.value !== mod.title) {
                                void updateModule(mod.id, { title: e.target.value }).then(() => reload(true));
                              }
                            }}
                            placeholder="Chapter title..."
                          />
                          <span className="shrink-0 rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold text-ink-3">
                            {mod.lessons.length} {mod.lessons.length === 1 ? "episode" : "episodes"} · {calculateCurriculumDuration(mod.lessons).formatted}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className={cn(btn("soft", "sm"), "h-8 px-2.5 text-[11px] font-bold text-ink hover:bg-card-2")}
                            title="Edit chapter title, summary, and preview video stream"
                            onClick={() => setEditingChapter(mod)}
                          >
                            <Pencil className="size-3 text-brand" /> Edit Chapter
                          </button>
                          <button
                            type="button"
                            className={cn(
                              btn(expandedChapterPreviewId === mod.id ? "primary" : "soft", "sm"),
                              "h-8 px-2 text-[11px] font-semibold",
                            )}
                            title="Toggle inline video stream preview for this chapter"
                            onClick={() =>
                              setExpandedChapterPreviewId((curr) => (curr === mod.id ? null : mod.id))
                            }
                          >
                            <Play className="size-3" /> {expandedChapterPreviewId === mod.id ? "Hide Video" : "Preview Video"}
                          </button>
                          <button
                            type="button"
                            className={cn(btn("soft", "sm"), "h-8 px-2 text-[11px]")}
                            title="AI Chapter Description"
                            onClick={() =>
                              setAiDescTarget({
                                kind: "module",
                                id: mod.id,
                                title: mod.title,
                                currentDesc: mod.description,
                              })
                            }
                          >
                            <Sparkles className="size-3 text-brand" /> AI Summary
                          </button>
                          <div className="flex items-center rounded-lg border border-line bg-card p-0.5 shadow-xs">
                            <button
                              type="button"
                              disabled={modIdx === 0}
                              title="Move chapter up"
                              className="flex size-7 items-center justify-center rounded-md text-ink-2 transition hover:bg-card-2 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                              onClick={() => void onMoveChapter(modIdx, "up")}
                            >
                              <ChevronUp className="size-4" />
                            </button>
                            <button
                              type="button"
                              disabled={modIdx === course.modules.length - 1}
                              title="Move chapter down"
                              className="flex size-7 items-center justify-center rounded-md text-ink-2 transition hover:bg-card-2 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                              onClick={() => void onMoveChapter(modIdx, "down")}
                            >
                              <ChevronDown className="size-4" />
                            </button>
                          </div>
                          <button
                            type="button"
                            className="flex size-8 items-center justify-center rounded-lg text-ink-3 transition hover:bg-danger/10 hover:text-danger"
                            onClick={async () => {
                              const ok = await confirmDialog({
                                title: `Delete "${mod.title}"?`,
                                description: "All lessons inside this chapter will also be removed.",
                                confirmLabel: "Delete chapter",
                                tone: "danger",
                              });
                              if (!ok) return;
                              await deleteModule(mod.id);
                              await reload(true);
                            }}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* 1-Click Quick Episode Bar */}
                      <div className="mt-3">
                        <QuickEpisodeBar
                          onAdd={(text) => void onQuickSetupEpisode(mod.id, text)}
                          onPickDrive={canDrive ? () => setQuickDriveModuleId(mod.id) : undefined}
                          onAddDocument={() => setAddDocModuleId(mod.id)}
                        />
                      </div>

                      {/* Inline Live Video Preview for Chapter */}
                      {expandedChapterPreviewId === mod.id && (
                        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-black p-2.5 shadow-inner">
                          <div className="mb-2 flex items-center justify-between text-xs text-white">
                            <div className="flex items-center gap-1.5 font-bold">
                              <Tv className="size-3.5 text-brand" />
                              <span>
                                Chapter {modIdx + 1} Video Preview: {mod.lessons.find((l) => l.contentUrl)?.title || mod.title}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setExpandedChapterPreviewId(null)}
                              className="text-white/70 hover:text-white"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
                            {(() => {
                              const firstVid = mod.lessons.find((l) => l.contentUrl);
                              if (!firstVid?.contentUrl) {
                                return (
                                  <div className="flex size-full flex-col items-center justify-center p-4 text-center text-white/60">
                                    <Video className="size-6 text-white/40" />
                                    <p className="mt-1 text-xs font-bold text-white">No video in this chapter yet</p>
                                    <p className="text-[10px] text-white/60">
                                      Add an episode with a video link to watch preview right here.
                                    </p>
                                  </div>
                                );
                              }
                              const pb = resolvePlayback(firstVid.contentUrl, firstVid.videoProvider);
                              return pb.mode === "iframe" ? (
                                <iframe
                                  key={pb.src}
                                  src={pb.src}
                                  title={firstVid.title}
                                  className="size-full border-0"
                                  allowFullScreen
                                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                />
                              ) : (
                                <HlsPreviewVideo
                                  key={pb.src}
                                  src={pb.src}
                                  controls
                                  className="size-full object-contain"
                                  poster={firstVid.posterUrl ? resolveImageUrl(firstVid.posterUrl) : undefined}
                                />
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Episodes List */}
                    <div className="divide-y divide-line/60 p-2 sm:p-3">
                      {mod.lessons.length === 0 ? (
                        <p className="py-6 text-center text-xs text-ink-3">
                          No episodes in this chapter. Paste a YouTube or video URL in the quick bar above!
                        </p>
                      ) : (
                        mod.lessons.map((les, lesIdx) => (
                          <EpisodeStudioCard
                            key={les.id}
                            lesson={les}
                            index={lesIdx}
                            total={mod.lessons.length}
                            authorId={authorId}
                            courseTitle={course.title}
                            onEdit={() => setActiveLesson(les)}
                            onPreview={() => {
                              setPreviewLessonId(les.id);
                              setPreviewOpen(true);
                            }}
                            onMoveUp={() => void onMoveLesson(mod.id, lesIdx, "up")}
                            onMoveDown={() => void onMoveLesson(mod.id, lesIdx, "down")}
                            onDelete={async () => {
                              const ok = await confirmDialog({
                                title: `Delete episode "${les.title}"?`,
                                description: "This video episode will be permanently removed.",
                                confirmLabel: "Delete episode",
                                tone: "danger",
                              });
                              if (!ok) return;
                              await deleteLesson(les.id);
                              await reload(true);
                            }}
                            onOpenAiDesc={() =>
                              setAiDescTarget({
                                kind: "lesson",
                                id: les.id,
                                title: les.title,
                                currentDesc: les.description,
                              })
                            }
                            onOpenAiAssessment={() =>
                              setAiAssessmentTarget({
                                lessonId: les.id,
                                title: les.title,
                                description: les.description,
                              })
                            }
                            onReload={() => reload(true)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ),
          },
          {
            id: "settings",
            label: "2 · Settings",
            content: (
              <div className="space-y-4">
              <CourseDetailsForm
                course={course}
                saving={saving}
                onSave={(p) => void saveMeta(p)}
                authorId={authorId}
                onCoverUploaded={async (url) => {
                  await saveMeta({ coverUrl: url });
                }}
                onOpenAiDesc={() =>
                  setAiDescTarget({
                    kind: "course",
                    id: course.id,
                    title: course.title,
                    currentDesc: course.description,
                  })
                }
              />
              <CourseResourcesPanel
                course={course}
                authorId={authorId}
                onChanged={() => void reload(true)}
              />
              </div>
            ),
          },
          {
            id: "access",
            label: "3 · Access & drip",
            content: <AccessDripPanel course={course} onSaved={() => reload(true)} />,
          },
          {
            id: "students",
            label: "4 · Students",
            content: <CourseStudentsPanel course={course} />,
          },
          {
            id: "certificates",
            label: "5 · Certificates",
            content: <CourseCertificatesPanel course={course} />,
          },
        ]}
      />

      {/* LIVE LEARNER PREVIEW MODAL */}
      {previewOpen && (
        <LearnerPreviewModal
          course={course}
          initialLessonId={previewLessonId}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {/* Quick-add "Pick from Google Drive" — creates a brand-new episode directly
          from a Drive pick, so it can start as "Stream from Drive" instead of the
          plain gdrive link format the paste-a-URL box always produces. */}
      {canDrive && (
        <GoogleDriveDialog
          open={!!quickDriveModuleId}
          onClose={() => setQuickDriveModuleId(null)}
          onUse={(c) => applyQuickDriveChoice(quickDriveModuleId as string, c)}
        />
      )}

      {/* Quick-add "Add Document" — a standalone chapter entry whose content is a
          PDF/Slides/Word file, sitting beside the video episodes, not inside one. */}
      <AddDocumentDialog
        open={!!addDocModuleId}
        authorId={authorId}
        canDrive={canDrive}
        onClose={() => setAddDocModuleId(null)}
        onSubmit={(input) => applyAddDocument(addDocModuleId as string, input)}
      />

      {/* Chapter Editor Modal with Direct Video Preview */}
      {editingChapter && (
        <ChapterEditorModal
          chapter={editingChapter}
          course={course}
          authorId={authorId}
          onClose={() => setEditingChapter(null)}
          onSaved={async () => {
            await reload(true);
          }}
          onOpenAiDesc={() =>
            setAiDescTarget({
              kind: "module",
              id: editingChapter.id,
              title: editingChapter.title,
              currentDesc: editingChapter.description,
            })
          }
          onEditLesson={(les) => {
            setEditingChapter(null);
            setActiveLesson(les);
          }}
        />
      )}

      {/* Lesson Full Editor Modal */}
      {activeLesson && (
        <LessonEditorModal
          lesson={activeLesson}
          authorId={authorId}
          courseTitle={course.title}
          onClose={() => setActiveLesson(null)}
          onSaved={async () => {
            setActiveLesson(null);
            await reload(true);
          }}
          onVideoSaved={() => void reload(true)}
          onDelete={async () => {
            await deleteLesson(activeLesson.id);
            setActiveLesson(null);
            await reload(true);
          }}
          onPreview={() => {
            setPreviewLessonId(activeLesson.id);
            setPreviewOpen(true);
          }}
          onOpenAiDesc={() =>
            setAiDescTarget({
              kind: "lesson",
              id: activeLesson.id,
              title: activeLesson.title,
              currentDesc: activeLesson.description,
            })
          }
          onOpenAiAssessment={() =>
            setAiAssessmentTarget({
              lessonId: activeLesson.id,
              title: activeLesson.title,
              description: activeLesson.description,
            })
          }
        />
      )}

      {/* AI Description Generator Modal */}
      {aiDescTarget && (
        <AiDescriptionModal
          target={aiDescTarget}
          courseTitle={course.title}
          onClose={() => setAiDescTarget(null)}
          onApply={async (newDesc) => {
            if (aiDescTarget.kind === "course") {
              await saveMeta({ description: newDesc });
            } else if (aiDescTarget.kind === "module") {
              await updateModule(aiDescTarget.id, { description: newDesc });
              await reload(true);
            } else if (aiDescTarget.kind === "lesson") {
              await updateLesson(aiDescTarget.id, { description: newDesc });
              await reload(true);
            }
            setAiDescTarget(null);
          }}
        />
      )}

      {/* AI Assessment Studio Modal */}
      {aiAssessmentTarget && (
        <AiAssessmentStudioModal
          target={aiAssessmentTarget}
          courseTitle={course.title}
          onClose={() => setAiAssessmentTarget(null)}
          onSaved={async () => {
            setAiAssessmentTarget(null);
            await reload(true);
          }}
        />
      )}
    </div>
  );
}

/* ===========================================================================
   QuickEpisodeBar: 1-Click Fast Episode Creation
=========================================================================== */

function QuickEpisodeBar({
  onAdd,
  onPickDrive,
  onAddDocument,
}: {
  onAdd: (input: string) => void;
  /** Owner / super admin only. Skips the plain-link gdrive step: opens the Drive
      picker directly so a new episode can be created already set to "Stream from
      Drive" (or Google's player / R2), instead of needing an Edit Lesson trip after. */
  onPickDrive?: () => void;
  /** Opens the Add Document dialog — a standalone chapter entry (not a video,
      not a resource tucked under one) whose content is a PDF/Slides/Word file. */
  onAddDocument?: () => void;
}) {
  const [val, setVal] = useState("");

  function submit() {
    if (!val.trim()) return;
    onAdd(val.trim());
    setVal("");
  }

  return (
    <div className="space-y-1">
    <div className="flex items-center gap-2 rounded-xl border border-line bg-card p-1.5 shadow-2xs">
      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-learn/10 text-learn">
        <Play className="size-3.5 fill-learn" />
      </div>
      <input
        className="input h-8 flex-1 border-0 bg-transparent text-xs placeholder:text-ink-3 focus:ring-0"
        placeholder="Paste YouTube, Vimeo, or MP4 URL — or type episode title..."
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />
      {onPickDrive && (
        <button
          type="button"
          className={cn(btn("soft", "sm"), "h-7 shrink-0 px-3 text-[11px]")}
          onClick={onPickDrive}
          title="Pick a video from Google Drive and choose how members watch it (e.g. Stream from Drive), instead of the plain Drive link format"
        >
          <Cloud className="size-3" /> Pick from Drive
        </button>
      )}
      {onAddDocument && (
        <button
          type="button"
          className={cn(btn("soft", "sm"), "h-7 shrink-0 px-3 text-[11px]")}
          onClick={onAddDocument}
          title="Add a PDF, Slides, or Word file as its own entry in this chapter — not a video, not a resource tucked under one"
        >
          <FileText className="size-3" /> Add Document
        </button>
      )}
      <button
        type="button"
        className={cn(btn("primary", "sm"), "h-7 shrink-0 px-3 text-[11px]")}
        onClick={submit}
        disabled={!val.trim()}
      >
        <Plus className="size-3" /> 1-Click Add
      </button>
    </div>
      <p className="px-1 text-[10px] text-ink-3">
        Video → paste a link or <b className="font-semibold text-ink-2">Pick from Drive</b>. Document (PDF/Slides/Word) →{" "}
        <b className="font-semibold text-ink-2">Add Document</b>.
      </p>
    </div>
  );
}

/* ===========================================================================
   AddDocumentDialog: Standalone Document Chapter Entry (PDF / Slides / Word)

   Creates a new lesson of type "article" — shown to admins as "Document" — and
   attaches the given file or link to it as its content, via the same upload +
   lesson-resource plumbing already proven today for episode "Add files". The
   result is a standalone entry in the chapter's episode list, at the same level
   as a video episode — not a resource hanging off one.

   Deliberately does NOT reuse GoogleDriveDialog's own picker here: that dialog's
   choices ("Stream from Drive", "Import to R2") are video-streaming strategies
   that do not apply to a plain document, and picking the wrong one would save a
   broken `drive://` marker as a resource URL instead of an openable link. A
   pasted Drive share link (the same thing members have always pasted for Drive
   videos) already covers "use a Drive file" correctly and safely here.
=========================================================================== */

function AddDocumentDialog({
  open,
  authorId,
  canDrive,
  onClose,
  onSubmit,
}: {
  open: boolean;
  authorId: string;
  /** Owner / super admin only (drive.manage) — same gate as the video "Pick from Drive",
      since both open the same Google connection. */
  canDrive?: boolean;
  onClose: () => void;
  onSubmit: (input: { title: string; url: string; fileName?: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setUrl("");
      setDragOver(false);
      setDriveOpen(false);
    }
  }, [open]);

  async function submitFile(f: File) {
    setBusy(true);
    const pub = await uploadCourseFile(authorId, f, "resources");
    if (!pub) {
      toast("Upload failed", "danger");
      setBusy(false);
      return;
    }
    const ok = await onSubmit({ title: title.trim(), url: pub, fileName: f.name });
    setBusy(false);
    if (ok) onClose();
  }

  async function submitUrl() {
    if (!url.trim()) return;
    setBusy(true);
    const ok = await onSubmit({ title: title.trim(), url: url.trim() });
    setBusy(false);
    if (ok) onClose();
  }

  if (!open) return null;

  return (
    <Modal
      open
      onClose={onClose}
      title="Add Document"
      sub="PDF, Slides, Word, or any file/link — shown as its own entry in this chapter, not a video"
      size="md"
    >
      <div className="space-y-3">
        <Field label="Title">
          <input
            className="input h-9 w-full"
            placeholder="e.g. Day 3 Workbook"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={busy}
          />
        </Field>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) await submitFile(f);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line/80 bg-card-2/30 p-6 text-center transition",
            dragOver && "border-brand bg-brand/10 ring-2 ring-brand/30",
          )}
        >
          {busy ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Loader2 className="size-4 animate-spin text-brand" /> Adding…
            </div>
          ) : (
            <>
              <FileText className="size-6 text-ink-3" />
              <span className="text-xs text-ink-2">
                Drag &amp; drop a PDF, Slides, Word file, or ZIP here, or
              </span>
              <span className="flex items-center gap-2 text-xs font-bold">
                <label className="cursor-pointer text-brand hover:underline">
                  browse files
                  <input
                    type="file"
                    className="hidden"
                    disabled={busy}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) await submitFile(f);
                    }}
                  />
                </label>
                {canDrive && (
                  <>
                    <span className="font-normal text-ink-3">or</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-brand hover:underline"
                      disabled={busy}
                      onClick={() => setDriveOpen(true)}
                    >
                      <Cloud className="size-3" /> Pick from Drive
                    </button>
                  </>
                )}
              </span>
            </>
          )}
        </div>

        {canDrive && (
          <DriveDocumentPickerDialog
            open={driveOpen}
            onClose={() => setDriveOpen(false)}
            onUse={(picked) => {
              setUrl(picked.url);
              if (!title.trim()) setTitle(picked.name);
            }}
          />
        )}

        <div className="flex items-center gap-2 text-[11px] font-semibold text-ink-3">
          <div className="h-px flex-1 bg-line" /> or paste a link{" "}
          <div className="h-px flex-1 bg-line" />
        </div>

        <div className="flex gap-2">
          <input
            className="input h-9 flex-1 font-mono text-xs"
            placeholder="https://… (Drive share link, or any direct file URL)"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
          />
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={!url.trim() || busy}
            onClick={() => void submitUrl()}
          >
            Add
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ===========================================================================
   EpisodeStudioCard: Visual Card with Drag-and-Drop Thumbnails & Quick Resources
=========================================================================== */

function EpisodeStudioCard({
  lesson,
  index,
  total,
  authorId,
  courseTitle,
  onEdit,
  onPreview,
  onMoveUp,
  onMoveDown,
  onDelete,
  onOpenAiDesc,
  onOpenAiAssessment,
  onReload,
}: {
  lesson: LmsLesson;
  index: number;
  total: number;
  authorId: string;
  courseTitle: string;
  onEdit: () => void;
  onPreview: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onOpenAiDesc: () => void;
  onOpenAiAssessment: () => void;
  onReload: () => Promise<void>;
}) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(lesson.title);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [inlineVideoOpen, setInlineVideoOpen] = useState(false);
  const [isDraggingThumb, setIsDraggingThumb] = useState(false);
  const [thumbUploading, setThumbUploading] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  // Handle Drag & Drop Thumbnail Upload
  async function handleThumbnailDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDraggingThumb(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith("image/")) {
      toast("Please drop an image file (WebP, PNG, JPG)", "info");
      return;
    }
    setThumbUploading(true);
    toast("Uploading thumbnail…", "info");
    const url = await uploadCourseFile(authorId, file, "lessons");
    setThumbUploading(false);
    if (url) {
      await updateLesson(lesson.id, { posterUrl: url });
      toast("Thumbnail updated!", "success");
      await onReload();
    } else {
      toast("Upload failed", "danger");
    }
  }

  // Quick 1-click YouTube thumbnail fetcher
  const ytThumb = useMemo(
    () => (lesson.contentUrl ? extractYoutubeThumbnail(lesson.contentUrl) : null),
    [lesson.contentUrl],
  );

  async function applyYoutubeThumbnail() {
    if (!ytThumb) return;
    await updateLesson(lesson.id, { posterUrl: ytThumb });
    toast("YouTube thumbnail applied!", "success");
    await onReload();
  }

  async function saveTitle() {
    const next = titleDraft.trim();
    if (!next || next === lesson.title) {
      setIsEditingTitle(false);
      return;
    }
    /* The result was being thrown away: a rejected write closed the input and
       put the old title back, looking exactly like a save that had worked. */
    const ok = await updateLesson(lesson.id, { title: next });
    if (!ok) {
      toast("Could not rename the episode", "danger");
      return;
    }
    await onReload();
    toast("Episode renamed", "success");
    setIsEditingTitle(false);
  }

  const resolvedThumb = lesson.posterUrl ? resolveImageUrl(lesson.posterUrl) : "";

  return (
    <div className="group relative rounded-xl p-2.5 transition hover:bg-card-2/40">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {/* Thumbnail Box with Drag & Drop */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingThumb(true);
          }}
          onDragLeave={() => setIsDraggingThumb(false)}
          onDrop={handleThumbnailDrop}
          className={cn(
            "relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-line bg-black/5 transition duration-200 sm:w-44",
            isDraggingThumb && "border-2 border-dashed border-brand bg-brand/10 ring-2 ring-brand/30",
          )}
        >
          {thumbUploading ? (
            <div className="flex size-full items-center justify-center bg-black/40 text-white">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : resolvedThumb ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resolvedThumb}
                alt={lesson.title}
                className="size-full object-cover transition duration-300 group-hover:scale-105"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = "none";
                }}
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition duration-150 group-hover:opacity-100">
                <div className="flex flex-wrap items-center justify-center gap-1 px-1">
                  <button
                    type="button"
                    onClick={onPreview}
                    className="flex items-center gap-1 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs hover:bg-brand/90"
                  >
                    <Play className="size-2.5 fill-white" /> Preview
                  </button>
                  <label className="cursor-pointer rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-ink hover:bg-white">
                    Replace
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setThumbUploading(true);
                        const url = await uploadCourseFile(authorId, f, "lessons");
                        setThumbUploading(false);
                        if (url) {
                          await updateLesson(lesson.id, { posterUrl: url });
                          toast("Thumbnail updated", "success");
                          await onReload();
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setLibraryOpen(true)}
                    className="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-ink hover:bg-white"
                  >
                    Library
                  </button>
                </div>
              </div>
            </>
          ) : lesson.type === "article" ? (
            // A document entry has no video to take a poster from, and doesn't need one —
            // a plain file icon, no upload prompt, one less thing to fill in every time.
            <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center text-ink-3">
              <FileText className="size-6 text-ink-3/70" />
              <span className="text-[10px] font-medium leading-tight">Document</span>
            </div>
          ) : (
            <div className="flex size-full flex-col items-center justify-center p-2 text-center text-ink-3">
              <ImageIcon className="size-5 text-ink-3/70" />
              <span className="mt-1 text-[10px] font-medium leading-tight">
                {isDraggingThumb ? "Drop image here!" : "Drag image here or click"}
              </span>
              <div className="mt-1 flex gap-1">
                <label className="cursor-pointer text-[10px] font-bold text-brand hover:underline">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setThumbUploading(true);
                      const url = await uploadCourseFile(authorId, f, "lessons");
                      setThumbUploading(false);
                      if (url) {
                        await updateLesson(lesson.id, { posterUrl: url });
                        toast("Thumbnail set", "success");
                        await onReload();
                      }
                    }}
                  />
                </label>
                {ytThumb && (
                  <button
                    type="button"
                    onClick={applyYoutubeThumbnail}
                    className="text-[10px] font-bold text-red-500 hover:underline"
                  >
                    · YouTube
                  </button>
                )}
              </div>
            </div>
          )}
          {lesson.videoProvider && (
            <span className="absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white backdrop-blur-xs">
              {lesson.videoProvider}
            </span>
          )}
        </div>

        {/* Episode Content Info */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-ink-3">#{index + 1}</span>

            {isEditingTitle ? (
              <input
                className="input h-7 flex-1 text-[13px] font-bold"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void saveTitle();
                  if (e.key === "Escape") {
                    setTitleDraft(lesson.title);
                    setIsEditingTitle(false);
                  }
                }}
                autoFocus
              />
            ) : (
              <h4
                className="cursor-pointer truncate text-[13.5px] font-bold text-ink hover:text-brand"
                onClick={() => setIsEditingTitle(true)}
                title="Click to edit title"
              >
                {lesson.title}
              </h4>
            )}

            <Pill tone={lesson.type === "quiz" ? "ai" : "muted"}>{LESSON_TYPE_LABELS[lesson.type]}</Pill>
            {lesson.durationLabel && (
              <span className="inline-flex items-center gap-1 rounded-md bg-card-2 px-1.5 py-0.5 text-[11px] font-semibold text-ink-3">
                <Clock className="size-2.5 text-brand" /> {lesson.durationLabel}
              </span>
            )}
            {lesson.isPreview && (
              <span className="rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">
                Free preview
              </span>
            )}
          </div>

          <p className="line-clamp-2 text-xs text-ink-2">
            {lesson.description || (
              <span className="italic text-ink-3">
                No description. Click &quot;✨ AI Description&quot; to auto-generate one.
              </span>
            )}
          </p>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px] font-semibold text-brand hover:bg-brand/10")}
              onClick={onPreview}
            >
              <Eye className="size-3" /> Preview
            </button>

            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
              onClick={onOpenAiDesc}
            >
              <Sparkles className="size-3 text-brand" /> AI Description
            </button>

            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
              onClick={onOpenAiAssessment}
            >
              <Award className="size-3 text-amber-500" /> AI Assessment
            </button>

            <button
              type="button"
              className={cn(
                btn(lesson.resources.length > 0 ? "soft" : "ghost", "sm"),
                "h-7 px-2 text-[11px]",
              )}
              onClick={() => setResourcesOpen((v) => !v)}
            >
              <Paperclip className="size-3" />
              {lesson.resources.length > 0 ? `${lesson.resources.length} files` : "Add files"}
            </button>

            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2.5 text-[11px] font-bold text-ink hover:bg-card-2")}
              onClick={onEdit}
              title="Edit episode elements & video preview"
            >
              <Pencil className="size-3 text-brand" /> Edit Lesson
            </button>

            {lesson.contentUrl && (
              <button
                type="button"
                className={cn(
                  btn(inlineVideoOpen ? "primary" : "soft", "sm"),
                  "h-7 px-2 text-[11px] font-semibold",
                )}
                onClick={() => setInlineVideoOpen((v) => !v)}
                title="Toggle inline video stream preview"
              >
                <Play className="size-3" /> {inlineVideoOpen ? "Hide Video" : "Preview Video"}
              </button>
            )}

            <div className="ml-auto flex items-center gap-0.5">
              <button
                type="button"
                disabled={index === 0}
                onClick={onMoveUp}
                className="flex size-7 items-center justify-center rounded-md text-ink-3 transition hover:bg-card-2 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                title="Move episode up"
              >
                <ChevronUp className="size-3.5" />
              </button>
              <button
                type="button"
                disabled={index === total - 1}
                onClick={onMoveDown}
                className="flex size-7 items-center justify-center rounded-md text-ink-3 transition hover:bg-card-2 hover:text-ink disabled:pointer-events-none disabled:opacity-25"
                title="Move episode down"
              >
                <ChevronDown className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="flex size-7 items-center justify-center rounded-md text-ink-3 transition hover:bg-danger/10 hover:text-danger"
                title="Delete episode"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Live Video Player Preview for Episode */}
      {inlineVideoOpen && lesson.contentUrl && (
        <div className="mt-3 overflow-hidden rounded-xl border border-line bg-black shadow-inner">
          <div className="flex items-center justify-between bg-black/80 px-3 py-1.5 text-xs text-white">
            <span className="font-semibold truncate">
              {lesson.title} ({lesson.videoProvider || "video"})
            </span>
            <button
              type="button"
              onClick={() => setInlineVideoOpen(false)}
              className="text-white/70 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="relative aspect-video w-full">
            {lesson.videoProvider === "drive_stream" ? (
              <LessonPlayer
                key={lesson.id}
                url={lesson.contentUrl}
                provider="drive_stream"
                lessonId={lesson.id}
                title={lesson.title}
                className="!rounded-none"
              />
            ) : (() => {
              const pb = resolvePlayback(lesson.contentUrl, lesson.videoProvider);
              return pb.mode === "iframe" ? (
                <iframe
                  key={pb.src}
                  src={pb.src}
                  title={lesson.title}
                  className="size-full border-0"
                  allowFullScreen
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                />
              ) : (
                <HlsPreviewVideo
                  key={pb.src}
                  src={pb.src}
                  controls
                  className="size-full object-contain"
                  poster={lesson.posterUrl ? resolveImageUrl(lesson.posterUrl) : undefined}
                />
              );
            })()}
          </div>
        </div>
      )}

      {/* Relatable Files Drawer with Drag-and-Drop */}
      {resourcesOpen && (
        <div className="mt-3 rounded-xl border border-line bg-card p-3 shadow-xs">
          <RelatableFilesDropzone
            lessonId={lesson.id}
            authorId={authorId}
            resources={lesson.resources}
            onUpdated={onReload}
          />
        </div>
      )}

      {libraryOpen && (
        <PlatformMediaLibraryModal
          onSelect={async (url) => {
            await updateLesson(lesson.id, { posterUrl: url });
            setLibraryOpen(false);
            toast("Thumbnail updated from library", "success");
            await onReload();
          }}
          onClose={() => setLibraryOpen(false)}
        />
      )}
    </div>
  );
}

/* ===========================================================================
   RelatableFilesDropzone: Drag-and-Drop File Upload & Link Manager for Episode
=========================================================================== */

function RelatableFilesDropzone({
  lessonId,
  authorId,
  resources,
  onUpdated,
}: {
  lessonId: string;
  authorId: string;
  resources: LmsLesson["resources"];
  onUpdated: () => Promise<void>;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);

  // Uploads one file and saves it as a resource; returns whether the SAVE (not just the
  // upload) actually succeeded — the caller must check this, not assume it.
  async function uploadAndSaveOne(f: File): Promise<boolean> {
    const url = await uploadCourseFile(authorId, f, "resources");
    if (!url) return false;
    const id = await addLessonResource(lessonId, {
      title: f.name,
      url,
      fileName: f.name,
      kind: "download",
    });
    return !!id;
  }

  async function uploadFiles(files: File[]) {
    if (!files.length) return;
    setUploading(true);
    toast(`Uploading ${files.length} relatable file${files.length > 1 ? "s" : ""}…`, "info");
    let ok = 0;
    for (const f of files) {
      if (await uploadAndSaveOne(f)) ok++;
    }
    setUploading(false);
    if (ok === files.length) {
      toast("Files attached to episode!", "success");
    } else if (ok > 0) {
      toast(`${ok} of ${files.length} files attached — the rest failed to save. You may not have permission to edit this course.`, "danger");
    } else {
      toast("Couldn't attach these files — you may not have permission to edit this course.", "danger");
    }
    await onUpdated();
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    await uploadFiles(Array.from(e.dataTransfer.files));
  }

  async function addLink() {
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    const id = await addLessonResource(lessonId, {
      title: linkTitle.trim(),
      url: linkUrl.trim(),
      kind: "link",
    });
    if (!id) {
      toast("Couldn't add this link — you may not have permission to edit this course.", "danger");
      return;
    }
    setLinkTitle("");
    setLinkUrl("");
    setLinkOpen(false);
    toast("Link added", "success");
    await onUpdated();
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-ink">📎 Relatable Files & Downloadable Resources</span>
        <button
          type="button"
          className="text-[11px] font-semibold text-brand hover:underline"
          onClick={() => setLinkOpen((v) => !v)}
        >
          {linkOpen ? "Close URL input" : "+ Add web link"}
        </button>
      </div>

      {/* File Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-line/80 bg-card-2/30 p-3 text-center transition",
          dragOver && "border-brand bg-brand/10 ring-2 ring-brand/30",
        )}
      >
        {uploading ? (
          <div className="flex items-center gap-2 py-2 text-xs font-semibold text-ink">
            <Loader2 className="size-4 animate-spin text-brand" /> Uploading resources to cloud…
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <CloudUpload className="size-4 text-ink-3" />
            <span className="text-ink-2">Drag & drop files here (PDF, Sheets, Docs, ZIP) or</span>
            <label className="cursor-pointer font-bold text-brand hover:underline">
              browse files
              <input
                type="file"
                multiple
                className="hidden"
                onChange={async (e) => {
                  await uploadFiles(Array.from(e.target.files ?? []));
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
      </div>

      {/* Link add form */}
      {linkOpen && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            className="input h-8 flex-1 text-xs"
            placeholder="Resource Title (e.g. Google Sheet Template)"
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
          />
          <input
            className="input h-8 flex-1 font-mono text-xs"
            placeholder="URL (https://...)"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
          />
          <button type="button" className={btn("primary", "sm")} onClick={addLink}>
            Add Link
          </button>
        </div>
      )}

      {/* List of resources */}
      {resources.length > 0 && (
        <div className="grid gap-1.5 sm:grid-cols-2 pt-1">
          {resources.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-2 rounded-lg border border-line bg-card-2/50 px-2.5 py-1.5 text-xs"
            >
              <FileText className="size-3.5 shrink-0 text-brand" />
              <span className="min-w-0 flex-1 truncate font-medium text-ink" title={r.title}>
                {r.title}
              </span>
              <a
                href={r.url}
                target="_blank"
                rel="noreferrer"
                className="text-ink-3 transition hover:text-ink"
                title="Open resource"
              >
                <ExternalLink className="size-3" />
              </a>
              <button
                type="button"
                className="text-ink-3 transition hover:text-danger"
                onClick={async () => {
                  await deleteLessonResource(r.id);
                  toast("Resource removed", "info");
                  await onUpdated();
                }}
                title="Delete resource"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ===========================================================================
   LearnerPreviewModal: Live Interactive Learner Experience Simulation
=========================================================================== */

function LearnerPreviewModal({
  course,
  initialLessonId,
  onClose,
}: {
  course: LmsCourse;
  initialLessonId?: string;
  onClose: () => void;
}) {
  const allLessons = useMemo(() => course.modules.flatMap((m) => m.lessons), [course]);

  const [activeLessonId, setActiveLessonId] = useState<string>(() => {
    if (initialLessonId && allLessons.some((l) => l.id === initialLessonId)) return initialLessonId;
    return allLessons[0]?.id || "";
  });

  const [activeTab, setActiveTab] = useState<"overview" | "quiz" | "resources">("overview");
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});

  const activeLesson = useMemo(
    () => allLessons.find((l) => l.id === activeLessonId) || allLessons[0],
    [allLessons, activeLessonId],
  );

  const playback = useMemo(
    () => (activeLesson ? resolvePlayback(activeLesson.contentUrl, activeLesson.videoProvider) : null),
    [activeLesson],
  );

  // Extract quiz questions from bodyMd if present
  const quizQuestions = useMemo(() => {
    if (!activeLesson?.bodyMd) return [];
    return parseQuizFromMarkdown(activeLesson.bodyMd);
  }, [activeLesson?.bodyMd]);

  return (
    <Modal
      open
      onClose={onClose}
      title="👁️ Live Learner Preview"
      sub={`Previewing "${course.title}" exactly as your enrolled members see it`}
      size="xl"
    >
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Main Cinema Player & Tab Stage */}
          <div className="space-y-3 lg:col-span-2">
            {/* Video Player Box — a document gets a taller box than the 16:9 video
                shape, since a document page reads far better tall than short-and-wide. */}
            <div
              className={cn(
                "relative w-full overflow-hidden rounded-2xl border border-line bg-black shadow-lg",
                activeLesson?.type === "article" ? "" : "aspect-video",
              )}
              style={activeLesson?.type === "article" ? { height: "min(70vh, 820px)", minHeight: 420 } : undefined}
            >
              {activeLesson?.type === "article" ? (
                // A document lesson has no video to resolve at all — show its real
                // content here directly, the same way the real member page does,
                // instead of falling through to "paste a video link" (misleading:
                // this lesson was never meant to have one). The primary file previews
                // inline when we know how (Drive / PDF / Office); "Open in new tab"
                // always stays available too.
                (() => {
                  const resources = activeLesson?.resources ?? [];
                  const [primary, ...rest] = resources;
                  const preview = primary ? resolveDocumentPreview(primary.url, primary.fileName) : null;
                  if (primary && preview) {
                    return (
                      <div className="flex size-full flex-col bg-card">
                        <iframe src={preview.src} title={primary.title} className="min-h-0 w-full flex-1 border-0" allowFullScreen />
                        <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
                          <span className="truncate text-xs font-bold text-ink">{activeLesson?.title}</span>
                          <a
                            href={primary.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-learn hover:underline"
                          >
                            <ExternalLink className="size-3" /> Open in new tab
                          </a>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div className="flex size-full flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
                      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-learn/10 text-learn">
                        <FileText className="size-7" />
                      </span>
                      <p className="text-sm font-bold text-ink">{activeLesson?.title}</p>
                      {(activeLesson?.bodyMd || activeLesson?.description) && (
                        <p className="max-w-md whitespace-pre-wrap text-xs leading-relaxed text-ink-2">
                          {activeLesson?.bodyMd || activeLesson?.description}
                        </p>
                      )}
                      <div className="w-full max-w-sm space-y-2">
                        {(preview ? rest : resources).map((r) => (
                          <a
                            key={r.id}
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 rounded-xl border border-line bg-card-2 px-3 py-2 text-left text-xs font-semibold text-ink hover:border-learn/40"
                          >
                            <FileText className="size-3.5 shrink-0 text-learn" />
                            <span className="min-w-0 flex-1 truncate">{r.title}</span>
                            <ExternalLink className="size-3 shrink-0 text-ink-3" />
                          </a>
                        ))}
                      </div>
                    </div>
                  );
                })()
              ) : activeLesson?.videoProvider === "drive_stream" ? (
                <LessonPlayer
                  key={activeLesson.id}
                  url={activeLesson.contentUrl}
                  provider="drive_stream"
                  lessonId={activeLesson.id}
                  title={activeLesson.title}
                  posterUrl={activeLesson.posterUrl ? resolveImageUrl(activeLesson.posterUrl) : undefined}
                  className="!rounded-none"
                />
              ) : playback?.src ? (
                playback.mode === "iframe" ? (
                  <iframe
                    src={playback.src}
                    title={activeLesson?.title || "Video Lesson"}
                    className="size-full border-0"
                    allowFullScreen
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  />
                ) : (
                  <HlsPreviewVideo
                    src={playback.src}
                    controls
                    className="size-full object-contain"
                    poster={activeLesson?.posterUrl ? resolveImageUrl(activeLesson.posterUrl) : undefined}
                  />
                )
              ) : activeLesson?.posterUrl ? (
                <div className="relative size-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveImageUrl(activeLesson.posterUrl)}
                    alt=""
                    className="size-full object-cover"
                  />
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 p-4 text-center text-white">
                    <span className="flex size-14 items-center justify-center rounded-full bg-brand shadow-lg">
                      <Play className="size-6 fill-white" />
                    </span>
                    <p className="mt-3 text-sm font-bold">{activeLesson.title}</p>
                    <p className="mt-0.5 text-xs text-white/70">
                      No live video URL attached yet. Showing high-res poster preview.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex size-full flex-col items-center justify-center bg-black/80 p-6 text-center text-white">
                  <Video className="size-10 text-white/40" />
                  <p className="mt-3 text-sm font-bold">{activeLesson?.title || "No Episode Selected"}</p>
                  <p className="mt-1 text-xs text-white/60">
                    Paste a YouTube, Vimeo, Drive, or MP4 link in the studio to preview playback.
                  </p>
                </div>
              )}
            </div>

            {/* Episode Title & Metadata Header */}
            {activeLesson && (
              <div className="rounded-xl border border-line bg-card p-3.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold text-brand uppercase tracking-wider">
                      Now Playing
                    </span>
                    <h3 className="text-base font-extrabold text-ink">{activeLesson.title}</h3>
                    <p className="text-xs text-ink-3">
                      Instructor: <span className="font-semibold text-ink-2">{course.mentorName}</span> ·{" "}
                      {activeLesson.durationLabel || "Self-paced"}
                      {activeLesson.isPreview && (
                        <span className="ml-2 rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">
                          Free Preview
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Interactive Tabs: Overview, Quiz, Resources */}
            <div className="rounded-2xl border border-line bg-card shadow-soft">
              <div className="flex border-b border-line px-3 pt-2">
                {[
                  { id: "overview" as const, label: "Overview & Notes" },
                  {
                    id: "quiz" as const,
                    label: "Assessment / Quiz",
                    badge: quizQuestions.length > 0 ? `${quizQuestions.length} Qs` : undefined,
                  },
                  {
                    id: "resources" as const,
                    label: "Resources & Files",
                    // Same pattern as the Qs badge above: 0 is falsy but a valid React child,
                    // so `0 && <span>…</span>` was rendering a bare "0" with no badge pill.
                    badge: (() => {
                      const n = (activeLesson?.resources.length || 0) + (course.resources.length || 0);
                      return n > 0 ? n : undefined;
                    })(),
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-bold transition",
                      activeTab === t.id
                        ? "border-brand text-brand"
                        : "border-transparent text-ink-3 hover:text-ink",
                    )}
                  >
                    {t.label}
                    {t.badge && (
                      <span className="rounded-full bg-card-2 px-1.5 py-0.5 text-[10px] tabular-nums text-ink-3">
                        {t.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <div className="p-4">
                {activeTab === "overview" && (
                  <div className="space-y-3">
                    {activeLesson?.description ? (
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink-2">
                        {activeLesson.description}
                      </p>
                    ) : (
                      <p className="italic text-xs text-ink-3">
                        No description entered for this episode yet.
                      </p>
                    )}

                    {activeLesson?.bodyMd && !activeLesson.bodyMd.includes("### 📝") && (
                      <div className="rounded-xl border border-line bg-bg/50 p-3 text-xs leading-relaxed text-ink-2">
                        <pre className="whitespace-pre-wrap font-sans">{activeLesson.bodyMd}</pre>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "quiz" && (
                  <div className="space-y-4">
                    {quizQuestions.length === 0 ? (
                      <div className="py-8 text-center">
                        <Award className="mx-auto size-8 text-ink-3/60" />
                        <p className="mt-2 text-xs font-bold text-ink">No assessment created for this episode</p>
                        <p className="text-[11px] text-ink-3">
                          Click &quot;✨ AI Assessment&quot; on this episode card to generate a quiz in 1 click!
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-ink">
                            Interactive Quiz Simulation ({quizQuestions.length} Questions)
                          </span>
                          <button
                            type="button"
                            className="text-[11px] font-semibold text-brand hover:underline"
                            onClick={() => setUserAnswers({})}
                          >
                            Reset Answers
                          </button>
                        </div>

                        {quizQuestions.map((q, idx) => {
                          const selected = userAnswers[idx];
                          return (
                            <div key={idx} className="rounded-xl border border-line bg-card p-3 shadow-2xs">
                              <h5 className="text-xs font-bold text-ink">
                                <span className="text-brand">Q{idx + 1}:</span> {q.question}
                              </h5>
                              <div className="mt-2 space-y-1.5">
                                {q.options.map((opt, optIdx) => {
                                  const isSelected = selected === optIdx;
                                  const isCorrect = optIdx === q.correctIndex;
                                  return (
                                    <button
                                      key={optIdx}
                                      type="button"
                                      onClick={() =>
                                        setUserAnswers((prev) => ({ ...prev, [idx]: optIdx }))
                                      }
                                      className={cn(
                                        "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition",
                                        isSelected
                                          ? isCorrect
                                            ? "border-emerald-500 bg-emerald-50/50 font-bold text-emerald-900"
                                            : "border-rose-500 bg-rose-50/50 text-rose-900"
                                          : "border-line bg-card-2/40 hover:bg-card-2",
                                      )}
                                    >
                                      <span className="font-mono text-[11px] font-bold">
                                        {String.fromCharCode(65 + optIdx)})
                                      </span>
                                      <span className="flex-1">{opt}</span>
                                      {isSelected && (
                                        <span className="text-[10px] font-bold">
                                          {isCorrect ? "✓ Correct" : "✕ Incorrect"}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                              {selected !== undefined && q.explanation && (
                                <p className="mt-2 rounded-md bg-bg/80 p-2 text-[11px] text-ink-2">
                                  <strong>Explanation:</strong> {q.explanation}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "resources" && (
                  <div className="space-y-2">
                    {(!activeLesson?.resources.length && !course.resources.length) ? (
                      <p className="py-8 text-center text-xs text-ink-3">
                        No downloadable files or worksheets attached to this episode.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {activeLesson?.resources.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center gap-2 rounded-xl border border-line bg-card-2/50 px-3 py-2 text-xs"
                          >
                            <FileText className="size-4 shrink-0 text-brand" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">{r.title}</p>
                              <p className="text-[10px] text-ink-3">Episode Resource</p>
                            </div>
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(btn("soft", "sm"), "h-7 text-[11px]")}
                            >
                              <Download className="size-3" /> Download
                            </a>
                          </div>
                        ))}

                        {course.resources.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center gap-2 rounded-xl border border-line bg-card-2/50 px-3 py-2 text-xs"
                          >
                            <FileText className="size-4 shrink-0 text-learn" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">{r.title}</p>
                              <p className="text-[10px] text-ink-3">Course-wide Resource</p>
                            </div>
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(btn("soft", "sm"), "h-7 text-[11px]")}
                            >
                              <Download className="size-3" /> Download
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar Playlist */}
          <div className="space-y-3">
            <div className="rounded-2xl border border-line bg-card p-3 shadow-soft">
              <h4 className="border-b border-line/70 pb-2 text-xs font-bold text-ink">
                Curriculum Playlist ({allLessons.length} Episodes)
              </h4>

              <div className="mt-2 max-h-[65vh] space-y-3 overflow-y-auto pr-1">
                {course.modules.map((mod, mIdx) => (
                  <div key={mod.id} className="space-y-1">
                    <p className="text-[11px] font-bold text-ink-3 uppercase tracking-wider">
                      Ch {mIdx + 1}: {mod.title}
                    </p>
                    <div className="space-y-1">
                      {mod.lessons.map((les) => {
                        const isActive = les.id === activeLesson?.id;
                        return (
                          <button
                            key={les.id}
                            type="button"
                            onClick={() => {
                              setActiveLessonId(les.id);
                              setUserAnswers({});
                            }}
                            className={cn(
                              "flex w-full items-center gap-2.5 rounded-xl border p-2 text-left text-xs transition",
                              isActive
                                ? "border-brand bg-brand/10 font-bold text-brand shadow-xs"
                                : "border-line/70 bg-card-2/40 hover:bg-card-2 text-ink",
                            )}
                          >
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-card text-[11px]">
                              {les.type === "article" ? (
                                <FileText className={cn("size-3", isActive ? "text-brand" : "text-ink-3")} />
                              ) : isActive ? (
                                <Play className="size-3 fill-brand text-brand" />
                              ) : (
                                <Video className="size-3 text-ink-3" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs">{les.title}</p>
                              <p className="text-[10px] text-ink-3">
                                {les.durationLabel || "Set duration"} {les.videoProvider ? `· ${les.videoProvider}` : ""}
                              </p>
                            </div>
                            {les.isPreview && (
                              <span className="shrink-0 rounded-full bg-learn/10 px-1.5 py-0.5 text-[9px] font-bold text-learn">
                                Preview
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Helper to parse markdown quiz into structured questions for preview */
function parseQuizFromMarkdown(md: string): AssessmentQuestion[] {
  if (!md || !md.includes("Question")) return [];
  const list: AssessmentQuestion[] = [];
  const blocks = md.split(/(?:#### Question|\*\*Q)\s*(\d+)/i);

  for (let i = 1; i < blocks.length; i += 2) {
    const block = blocks[i + 1] || "";
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const qLine = lines[0]?.replace(/^[:\.\s]+/, "") || "Question";
    const optLines = lines.filter((l) => l.startsWith("- ["));
    let correctIndex = 0;
    const options: string[] = [];

    optLines.forEach((l, idx) => {
      if (l.includes("- [x]") || l.includes("*(Correct") || l.includes("(Correct")) {
        correctIndex = idx;
      }
      const optText = l.replace(/^-\s*\[[ xX]\]\s*(?:[A-D]\)?\s*)?/, "").replace(/\s*\*(?:Correct Answer)?\*/i, "").trim();
      options.push(optText);
    });

    const expLine = lines.find((l) => l.startsWith(">") || l.toLowerCase().includes("explanation"));
    const explanation = expLine ? expLine.replace(/^[>\s\*]+(?:Explanation:)?[\s\*]*/i, "").trim() : "";

    if (options.length >= 2) {
      list.push({
        id: `prev_${i}`,
        question: qLine,
        options,
        correctIndex,
        explanation,
      });
    }
  }

  return list;
}

/* ===========================================================================
   AiDescriptionModal: 1-Click AI Description Generator
=========================================================================== */

function AiDescriptionModal({
  target,
  courseTitle,
  onClose,
  onApply,
}: {
  target: {
    kind: "course" | "module" | "lesson";
    id: string;
    title: string;
    currentDesc?: string;
  };
  courseTitle?: string;
  onClose: () => void;
  onApply: (desc: string) => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [userPrompt, setUserPrompt] = useState("");
  const [tone, setTone] = useState<"practical" | "step-by-step" | "inspiring" | "executive">("practical");
  const [notes, setNotes] = useState(target.currentDesc || "");
  const [generated, setGenerated] = useState("");
  const [saving, setSaving] = useState(false);

  const suggestedPrompts = useMemo(
    () => getSuggestedDescriptionPrompts(target.title, target.kind, courseTitle),
    [target.title, target.kind, courseTitle],
  );

  async function generate(promptOverride?: string) {
    setLoading(true);
    const activePrompt = promptOverride !== undefined ? promptOverride : userPrompt;
    const res = await generateLmsDescription({
      title: target.title,
      kind: target.kind,
      courseTitle,
      context: notes,
      userPrompt: activePrompt,
      tone,
    });
    setGenerated(res.text);
    setLoading(false);
  }

  useEffect(() => {
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal
      open
      onClose={onClose}
      title="✨ AI Description Generator"
      sub={`Generate an engaging, high-retention summary for "${target.title}"`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={loading}
            onClick={() => void generate()}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Re-generate
          </button>
          <div className="flex gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={btn("primary", "sm")}
              disabled={!generated || saving}
              onClick={async () => {
                setSaving(true);
                await onApply(generated);
                setSaving(false);
                toast("AI description applied!", "success");
              }}
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null} Apply to {target.kind}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3.5">
        {/* AI Prompt Generator Directive Composer */}
        <div className="space-y-2 rounded-2xl border border-brand/25 bg-gradient-to-br from-brand/5 via-card to-card p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Sparkles className="size-4 text-brand" />
              <span>AI Prompt Directives ("Like any AI generator")</span>
            </div>
            <span className="text-[11px] text-ink-3">Direct AI on specific takeaways, angles, or business focus</span>
          </div>

          <textarea
            className="input min-h-16 w-full resize-y text-xs leading-relaxed placeholder:text-ink-3 focus:border-brand"
            placeholder="Type custom AI instructions... e.g. Focus on practical GST invoice reconciliation, avoid jargon, include 3 real-world MSME cashflow traps"
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
          />

          {/* Related Prompts Pills */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
              <span>💡 Related Prompts (click to apply & generate):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestedPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setUserPrompt(p);
                    void generate(p);
                  }}
                  className="rounded-lg border border-line/80 bg-card px-2.5 py-1 text-left text-[11px] font-medium text-ink-2 transition hover:border-brand hover:bg-brand/5 hover:text-brand"
                >
                  ✨ {p}
                </button>
              ))}
            </div>
          </div>

          {/* Tone & Style Selector */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line/60">
            <span className="text-[11px] font-semibold text-ink-3">Tone:</span>
            {[
              { id: "practical", label: "Direct & Practical" },
              { id: "step-by-step", label: "Step-by-Step Blueprint" },
              { id: "inspiring", label: "Inspiring & Bold" },
              { id: "executive", label: "Executive Brief" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={cn(
                  "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                  tone === t.id
                    ? "bg-brand text-white shadow-xs"
                    : "bg-card text-ink-3 hover:text-ink border border-line/70",
                )}
                onClick={() => setTone(t.id as typeof tone)}
              >
                {t.label}
              </button>
            ))}

            <button
              type="button"
              className={cn(btn("primary", "sm"), "ml-auto h-7 text-xs")}
              disabled={loading}
              onClick={() => void generate()}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              Generate with AI
            </button>
          </div>
        </div>

        {/* Existing notes / context */}
        <Field label="Additional context or notes (optional)">
          <input
            className="input w-full text-xs"
            placeholder="e.g. Existing outline or notes you want blended in"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        {/* Generated output */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink">Generated Description</span>
            {loading ? (
              <span className="flex items-center gap-1 text-[11px] font-semibold text-brand">
                <Loader2 className="size-3 animate-spin" /> Drafting with AI…
              </span>
            ) : generated ? (
              <span className="text-[11px] text-ink-3">
                {generated.split(/\s+/).filter(Boolean).length} words · ready to publish
              </span>
            ) : null}
          </div>
          <textarea
            className="input min-h-60 w-full resize-y font-sans text-xs leading-relaxed"
            value={generated}
            onChange={(e) => setGenerated(e.target.value)}
            placeholder={loading ? "AI is generating description..." : "Generated description will appear here..."}
          />
        </div>
      </div>
    </Modal>
  );
}

/* ===========================================================================
   AiAssessmentStudioModal: 1-Click Interactive Assessment Generator
=========================================================================== */

function AiAssessmentStudioModal({
  target,
  courseTitle,
  onClose,
  onSaved,
}: {
  target: {
    lessonId: string;
    title: string;
    description?: string;
  };
  courseTitle?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [userPrompt, setUserPrompt] = useState("");
  const [questionCount, setQuestionCount] = useState(3);
  const [difficulty, setDifficulty] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);

  const suggestedPrompts = useMemo(
    () => getSuggestedAssessmentPrompts(target.title, courseTitle),
    [target.title, courseTitle],
  );

  async function generate(promptOverride?: string) {
    setLoading(true);
    const activePrompt = promptOverride !== undefined ? promptOverride : userPrompt;
    const res = await generateLmsAssessment({
      title: target.title,
      description: target.description,
      courseTitle,
      questionCount,
      difficulty,
      userPrompt: activePrompt,
    });
    setQuestions(res.questions);
    setUserAnswers({});
    setLoading(false);
  }

  useEffect(() => {
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveToLesson(asQuizType: boolean) {
    if (!questions.length) return;
    setSaving(true);
    const md = formatAssessmentToMarkdown(questions);
    await updateLesson(target.lessonId, {
      bodyMd: md,
      type: asQuizType ? "quiz" : undefined,
    });
    setSaving(false);
    toast("Assessment saved to episode!", "success");
    await onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="📝 AI Assessment Studio"
      sub={`Create interactive multiple-choice quiz questions for "${target.title}"`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={loading}
            onClick={() => void generate()}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Re-generate
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={btn("soft", "sm")}
              disabled={!questions.length || saving}
              onClick={() => void saveToLesson(false)}
              title="Saves quiz markdown into lesson overview so learners watch video and take quiz below it"
            >
              Save as Video Assessment
            </button>
            <button
              type="button"
              className={btn("primary", "sm")}
              disabled={!questions.length || saving}
              onClick={() => void saveToLesson(true)}
              title="Sets lesson type to Quiz"
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : null} Save as Dedicated Quiz
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* AI Prompt Generator Assessment Directive Composer */}
        <div className="space-y-2 rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-50/40 via-card to-card p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Award className="size-4 text-amber-600" />
              <span>Assessment Focus & Quiz Directives ("Like any AI generator")</span>
            </div>
            <span className="text-[11px] text-ink-3">Instruct AI on testing criteria, trap scenarios, or calculations</span>
          </div>

          <textarea
            className="input min-h-16 w-full resize-y text-xs leading-relaxed placeholder:text-ink-3 focus:border-amber-500"
            placeholder="Type custom assessment directives... e.g. Present high-pressure buyer negotiation scenarios where the buyer demands 40% discount; test margin protection strategies and counter-offers"
            value={userPrompt}
            onChange={(e) => setUserPrompt(e.target.value)}
          />

          {/* Related Assessment Prompts Pills */}
          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-2">
              <span>💡 Related Assessment Prompts (click to apply & generate):</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestedPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setUserPrompt(p);
                    void generate(p);
                  }}
                  className="rounded-lg border border-amber-200/80 bg-card px-2.5 py-1 text-left text-[11px] font-medium text-ink-2 transition hover:border-amber-500 hover:bg-amber-50 hover:text-amber-900"
                >
                  ⚡ {p}
                </button>
              ))}
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-amber-200/50">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink-2">Questions:</span>
              {[3, 5, 8, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                    questionCount === n ? "bg-amber-600 text-white" : "bg-card text-ink-3 hover:text-ink border border-line/80",
                  )}
                  onClick={() => setQuestionCount(n)}
                >
                  {n}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink-2">Difficulty:</span>
              {(["beginner", "intermediate", "advanced"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-bold capitalize transition",
                    difficulty === d ? "bg-amber-600 text-white" : "bg-card text-ink-3 hover:text-ink border border-line/80",
                  )}
                  onClick={() => setDifficulty(d)}
                >
                  {d}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={cn(btn("primary", "sm"), "ml-auto bg-amber-600 hover:bg-amber-700 h-8 text-xs")}
              disabled={loading}
              onClick={() => void generate()}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Award className="size-3.5" />}
              Generate Assessment
            </button>
          </div>
        </div>

        {/* Live Quiz Preview */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Loader2 className="size-8 animate-spin text-learn" />
            <p className="mt-3 text-xs font-bold text-ink">AI is writing assessment questions & answers…</p>
            <p className="text-[11px] text-ink-3">Verifying accurate options and educational explanations</p>
          </div>
        ) : (
          <div className="max-h-[50vh] space-y-4 overflow-y-auto pr-1">
            {questions.map((q, qIdx) => {
              const selected = userAnswers[qIdx];
              return (
                <div key={q.id} className="rounded-xl border border-line bg-card p-3.5 shadow-2xs">
                  <div className="flex items-start justify-between gap-2">
                    <h5 className="text-[13px] font-bold text-ink">
                      <span className="text-brand">Q{qIdx + 1}:</span> {q.question}
                    </h5>
                    <span className="shrink-0 rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">
                      Option {String.fromCharCode(65 + q.correctIndex)} is correct
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-1.5">
                    {q.options.map((opt, optIdx) => {
                      const isCorrect = optIdx === q.correctIndex;
                      const isChosen = selected === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => setUserAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition",
                            isChosen
                              ? isCorrect
                                ? "border-emerald-500 bg-emerald-50/50 font-bold text-emerald-900"
                                : "border-rose-500 bg-rose-50/50 text-rose-900"
                              : "border-line bg-card-2/40 hover:bg-card-2",
                          )}
                        >
                          <span
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold",
                              isChosen
                                ? isCorrect
                                  ? "bg-emerald-600 text-white"
                                  : "bg-rose-600 text-white"
                                : "bg-card text-ink-2",
                            )}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span className="flex-1">{opt}</span>
                          {isCorrect && (
                            <span className="text-[10px] font-bold text-emerald-600">✓ Correct</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {q.explanation && (
                    <div className="mt-2 rounded-lg bg-bg/80 p-2 text-[11px] leading-relaxed text-ink-2">
                      <strong className="text-ink">Explanation:</strong> {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ===========================================================================
   PlatformMediaLibraryModal
=========================================================================== */

function PlatformMediaLibraryModal({
  onSelect,
  onClose,
}: {
  onSelect: (url: string) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<PlatformMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    void (async () => {
      setLoading(true);
      const rows = await fetchPlatformMediaLibrary();
      setItems(rows);
      setLoading(false);
    })();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    const q = search.toLowerCase();
    return items.filter(
      (i) =>
        i.title?.toLowerCase().includes(q) ||
        i.source.toLowerCase().includes(q) ||
        i.url.toLowerCase().includes(q),
    );
  }, [items, search]);

  return (
    <Modal
      open
      onClose={onClose}
      title="Platform Media Library"
      sub="Choose from previously uploaded course covers, thumbnails and media"
      size="lg"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 size-4 text-ink-3" />
          <input
            className="input input-search-sm h-9 w-full pl-9 text-[13px]"
            placeholder="Search by title or source…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>

        {loading ? (
          <div className="flex justify-center py-16 text-ink-3">
            <Loader2 className="size-8 animate-spin text-learn" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-sm text-ink-3">
            <ImageIcon className="mx-auto mb-2 size-8 text-ink-3/60" />
            No images found matching your search.
          </div>
        ) : (
          <div className="grid max-h-[60vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3 md:grid-cols-4">
            {filtered.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => onSelect(item.url)}
                className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-card text-left transition hover:border-brand hover:shadow-md active:scale-[0.98]"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-black/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveImageUrl(item.url)}
                    alt={item.title || "Media"}
                    className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                  />
                  <span className="absolute bottom-1 right-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white backdrop-blur-xs">
                    {item.source}
                  </span>
                </div>
                {item.title && (
                  <div className="p-2">
                    <p className="truncate text-[11.5px] font-semibold text-ink">{item.title}</p>
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ===========================================================================
   ThumbnailPicker: Drag-and-Drop + Upload + Media Library + YouTube Thumb
=========================================================================== */

function ThumbnailPicker({
  value,
  onChange,
  label = "Thumbnail image",
  hint,
  authorId,
  folder = "covers",
  videoUrl,
  aspect = "video",
}: {
  value?: string | null;
  onChange: (url: string) => void;
  label?: string;
  hint?: React.ReactNode;
  authorId: string;
  folder?: string;
  videoUrl?: string;
  aspect?: "video" | "banner";
}) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [urlInputOpen, setUrlInputOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const resolved = useMemo(() => (value ? resolveImageUrl(value) : ""), [value]);
  const ytThumb = useMemo(() => (videoUrl ? extractYoutubeThumbnail(videoUrl) : null), [videoUrl]);

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith("image/")) {
      toast("Please drop an image file", "info");
      return;
    }
    setUploading(true);
    toast("Uploading image…", "info");
    const url = await uploadCourseFile(authorId, file, folder);
    setUploading(false);
    if (url) {
      onChange(url);
      toast("Image uploaded & set!", "success");
    } else {
      toast("Upload failed", "danger");
    }
  }

  function handleCustomUrlApply(raw: string) {
    const clean = resolveImageUrl(raw.trim());
    if (clean) {
      onChange(clean);
      setCustomUrl("");
      setUrlInputOpen(false);
      toast("Image URL applied", "success");
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">{label}</span>
        {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
      </div>

      {resolved ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "group relative overflow-hidden rounded-2xl border border-line bg-card-2 p-2 shadow-xs transition hover:border-brand/40",
            isDragging && "border-2 border-dashed border-brand bg-brand/10",
          )}
        >
          <div
            className={cn(
              "relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-black/5",
              aspect === "video" ? "aspect-video max-h-48" : "h-32",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolved}
              alt="Thumbnail preview"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = "none";
              }}
            />
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[11px] text-ink-3" title={resolved}>
                {resolved}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
                onClick={() => setLibraryOpen(true)}
                title="Select from platform library"
              >
                <Sparkles className="size-3 text-brand" /> Library
              </button>
              <label className={cn(btn("soft", "sm"), "h-7 cursor-pointer px-2 text-[11px]")}>
                <CloudUpload className="size-3" /> Replace
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f || !authorId) return;
                    setUploading(true);
                    toast("Uploading…", "info");
                    const url = await uploadCourseFile(authorId, f, folder);
                    setUploading(false);
                    if (url) {
                      onChange(url);
                      toast("Image updated", "success");
                    } else toast("Upload failed", "danger");
                  }}
                />
              </label>
              <button
                type="button"
                className={cn(btn("ghost", "sm"), "h-7 px-2 text-[11px] text-danger hover:bg-danger/10")}
                onClick={() => onChange("")}
                title="Remove image"
              >
                <Trash2 className="size-3" /> Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "rounded-2xl border-2 border-dashed border-line/80 bg-card-2/30 p-4 transition hover:border-brand/40",
            isDragging && "border-brand bg-brand/10 ring-2 ring-brand/30",
          )}
        >
          <div className="flex flex-col items-center justify-center text-center">
            <div className="flex size-10 items-center justify-center rounded-xl bg-learn/10 text-learn">
              <ImageIcon className="size-5" />
            </div>
            <p className="mt-2 text-[13px] font-bold text-ink">
              {isDragging ? "Drop image to upload!" : "Upload or drag & drop thumbnail"}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-3">
              Supports WebP, PNG, JPG, or pick from your platform media library.
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <label className={cn(btn("primary", "sm"), "cursor-pointer")}>
                {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <CloudUpload className="size-3.5" />}
                Upload image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={uploading}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f || !authorId) return;
                    setUploading(true);
                    toast("Uploading…", "info");
                    const url = await uploadCourseFile(authorId, f, folder);
                    setUploading(false);
                    if (url) {
                      onChange(url);
                      toast("Image uploaded", "success");
                    } else toast("Upload failed", "danger");
                  }}
                />
              </label>

              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => setLibraryOpen(true)}
              >
                <Sparkles className="size-3.5 text-brand" /> Media library
              </button>

              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => setUrlInputOpen((v) => !v)}
              >
                <Link2 className="size-3.5" /> URL link
              </button>

              {ytThumb && (
                <button
                  type="button"
                  className={cn(btn("soft", "sm"), "bg-red-500/10 text-red-600 hover:bg-red-500/20")}
                  onClick={() => {
                    onChange(ytThumb);
                    toast("YouTube thumbnail selected", "success");
                  }}
                >
                  <Play className="size-3 fill-red-600" /> Use YouTube thumb
                </button>
              )}
            </div>

            {urlInputOpen && (
              <div className="mt-3 flex w-full max-w-md items-center gap-2">
                <input
                  className="input h-9 flex-1 font-mono text-[12px]"
                  placeholder="https://drive.google.com/... or https://.../image.jpg"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCustomUrlApply(customUrl);
                    }
                  }}
                />
                <button
                  type="button"
                  className={btn("primary", "sm")}
                  onClick={() => handleCustomUrlApply(customUrl)}
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {libraryOpen && (
        <PlatformMediaLibraryModal
          onSelect={(url) => {
            onChange(url);
            setLibraryOpen(false);
            toast("Thumbnail selected from library", "success");
          }}
          onClose={() => setLibraryOpen(false)}
        />
      )}
    </div>
  );
}

/* ===========================================================================
   CourseDetailsForm: Enhanced with 1-Click AI Description
=========================================================================== */

function CourseDetailsForm({
  course,
  saving,
  onSave,
  authorId,
  onCoverUploaded,
  onOpenAiDesc,
  onPreviewCourse,
}: {
  course: LmsCourse;
  saving: boolean;
  onSave: (p: Parameters<typeof updateCourse>[1]) => void;
  authorId: string;
  onCoverUploaded: (url: string) => Promise<void>;
  onOpenAiDesc: () => void;
  onPreviewCourse?: () => void;
}) {
  const [title, setTitle] = useState(course.title);
  const [mentor, setMentor] = useState(course.mentorName);
  const [description, setDescription] = useState(course.description);
  const [level, setLevel] = useState(course.level);

  const allVideoLessons = useMemo(() => {
    const list: LmsLesson[] = [];
    for (const m of course.modules) {
      for (const l of m.lessons) {
        if (l.contentUrl) list.push(l);
      }
    }
    return list;
  }, [course.modules]);

  const [selectedPreviewLessonId, setSelectedPreviewLessonId] = useState<string>(() => {
    return allVideoLessons[0]?.id || "";
  });

  useEffect(() => {
    if (!selectedPreviewLessonId && allVideoLessons[0]?.id) {
      setSelectedPreviewLessonId(allVideoLessons[0].id);
    }
  }, [allVideoLessons, selectedPreviewLessonId]);

  const activePreviewLesson = useMemo(() => {
    return allVideoLessons.find((l) => l.id === selectedPreviewLessonId) || allVideoLessons[0] || null;
  }, [allVideoLessons, selectedPreviewLessonId]);

  const previewPlayback = useMemo(() => {
    if (!activePreviewLesson?.contentUrl) return null;
    return resolvePlayback(activePreviewLesson.contentUrl, activePreviewLesson.videoProvider);
  }, [activePreviewLesson]);

  const [category, setCategory] = useState(course.category);
  const [duration, setDuration] = useState(course.duration);
  const [price, setPrice] = useState(String(course.price || 0));
  const [isFree, setIsFree] = useState(course.isFree);
  const [audience, setAudience] = useState<Audience>(course.audience);
  const [audTiers, setAudTiers] = useState<string[]>(course.audienceTiers);
  const [audBatches, setAudBatches] = useState<string[]>(course.audienceBatches);
  const [audGroups, setAudGroups] = useState<string[]>(course.audienceGroups);
  const [audNone, setAudNone] = useState<string[]>(course.audienceNone ?? []);
  const toggleNone = (rule: "level" | "tier" | "batch", on: boolean) =>
    setAudNone((cur) => (on ? Array.from(new Set([...cur, rule])) : cur.filter((x) => x !== rule)));
  const [learnText, setLearnText] = useState(course.learnPoints.join("\n"));
  const [reqText, setReqText] = useState(course.requirements.join("\n"));
  const [audText, setAudText] = useState(course.targetAudience.join("\n"));
  const [instructorTitle, setInstructorTitle] = useState(course.instructorTitle);
  const [instructorBio, setInstructorBio] = useState(course.instructorBio);

  useEffect(() => {
    setTitle(course.title);
    setMentor(course.mentorName);
    setDescription(course.description);
    setLevel(course.level);
    setCategory(course.category);
    setDuration(course.duration);
    setPrice(String(course.price || 0));
    setIsFree(course.isFree);
    setAudience(course.audience);
    setAudTiers(course.audienceTiers);
    setAudBatches(course.audienceBatches);
    setAudGroups(course.audienceGroups);
    setAudNone(course.audienceNone ?? []);
    setLearnText(course.learnPoints.join("\n"));
    setReqText(course.requirements.join("\n"));
    setAudText(course.targetAudience.join("\n"));
    setInstructorTitle(course.instructorTitle);
    setInstructorBio(course.instructorBio);
  }, [course]);

  const detailsDirty =
    title !== course.title ||
    mentor !== course.mentorName ||
    description !== course.description ||
    level !== course.level ||
    category !== course.category ||
    duration !== course.duration ||
    isFree !== course.isFree ||
    price !== String(course.price || 0) ||
    JSON.stringify(audience) !== JSON.stringify(course.audience) ||
    JSON.stringify([...audTiers].sort()) !== JSON.stringify([...course.audienceTiers].sort()) ||
    JSON.stringify([...audBatches].sort()) !== JSON.stringify([...course.audienceBatches].sort()) ||
    JSON.stringify([...audGroups].sort()) !== JSON.stringify([...course.audienceGroups].sort()) ||
    JSON.stringify([...audNone].sort()) !== JSON.stringify([...(course.audienceNone ?? [])].sort()) ||
    learnText !== course.learnPoints.join(NL) ||
    reqText !== course.requirements.join(NL) ||
    audText !== course.targetAudience.join(NL) ||
    instructorTitle !== course.instructorTitle ||
    instructorBio !== course.instructorBio;

  function discardDetails() {
    setTitle(course.title);
    setMentor(course.mentorName);
    setDescription(course.description);
    setLevel(course.level);
    setCategory(course.category);
    setDuration(course.duration);
    setPrice(String(course.price || 0));
    setIsFree(course.isFree);
    setAudience(course.audience);
    setAudTiers(course.audienceTiers);
    setAudBatches(course.audienceBatches);
    setAudGroups(course.audienceGroups);
    setAudNone(course.audienceNone ?? []);
    setLearnText(course.learnPoints.join(NL));
    setReqText(course.requirements.join(NL));
    setAudText(course.targetAudience.join(NL));
    setInstructorTitle(course.instructorTitle);
    setInstructorBio(course.instructorBio);
  }

  const calculatedRuntime = useMemo(() => {
    const all = course.modules.flatMap((m) => m.lessons);
    return calculateCurriculumDuration(all).formatted;
  }, [course.modules]);

  return (
    <div className="card space-y-4 p-4">
      {/* Featured Video Stream & Complete Elements Live Preview Card */}
      <div className="space-y-2 rounded-2xl border border-line/80 bg-card-2/60 p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tv className="size-4 text-brand" />
            <div>
              <h4 className="text-xs font-bold text-ink">
                Course Video Preview & Complete Elements
              </h4>
              <p className="text-[11px] text-ink-3">
                Live stream preview of course elements & video episodes
              </p>
            </div>
          </div>
          {onPreviewCourse && (
            <button
              type="button"
              onClick={onPreviewCourse}
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px] font-bold text-brand")}
            >
              <Eye className="size-3" /> Full Cinema Preview
            </button>
          )}
        </div>

        {allVideoLessons.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-ink-3">Preview Video Episode:</span>
            <select
              className="input h-7 max-w-sm text-xs font-semibold"
              value={selectedPreviewLessonId}
              onChange={(e) => setSelectedPreviewLessonId(e.target.value)}
            >
              {allVideoLessons.map((les, idx) => (
                <option key={les.id} value={les.id}>
                  #{idx + 1} {les.title} ({les.videoProvider || "video"})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black shadow-inner">
          {activePreviewLesson?.videoProvider === "drive_stream" ? (
            <LessonPlayer
              key={activePreviewLesson.id}
              url={activePreviewLesson.contentUrl}
              provider="drive_stream"
              lessonId={activePreviewLesson.id}
              title={activePreviewLesson.title}
              className="!rounded-none"
            />
          ) : previewPlayback?.src ? (
            previewPlayback.mode === "iframe" ? (
              <iframe
                key={previewPlayback.src}
                src={previewPlayback.src}
                title="Course preview video"
                className="size-full border-0"
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            ) : (
              <HlsPreviewVideo
                key={previewPlayback.src}
                src={previewPlayback.src}
                controls
                className="size-full object-contain"
                poster={course.coverUrl ? resolveImageUrl(course.coverUrl) : undefined}
              />
            )
          ) : (
            <div className="flex size-full flex-col items-center justify-center p-6 text-center text-white/60">
              <Video className="size-8 text-white/40" />
              <p className="mt-2 text-xs font-bold text-white">No Video in Course Yet</p>
              <p className="mt-1 text-[11px] text-white/60">
                Add video episodes in the Curriculum Studio to watch live video preview right here.
              </p>
            </div>
          )}
        </div>
      </div>

      <Field label="Title">
        <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Instructor">
          <input className="input w-full" value={mentor} onChange={(e) => setMentor(e.target.value)} />
        </Field>
        <Field label="Category">
          <input className="input w-full" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Exports · Sales · Operations…" />
        </Field>
        <Field label="Level">
          <input className="input w-full" value={level} onChange={(e) => setLevel(e.target.value)} />
        </Field>
        <Field
          label="Duration label"
          hint={
            calculatedRuntime ? (
              <span className="inline-flex items-center gap-1 font-semibold text-brand">
                <Clock className="size-3" /> Auto-calculated from episodes: {calculatedRuntime}
              </span>
            ) : undefined
          }
        >
          <div className="flex gap-2">
            <input
              className="input w-full font-semibold"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g. 2 hrs 15 min or 6 weeks"
            />
            {calculatedRuntime && (
              <button
                type="button"
                className={cn(btn("soft", "sm"), "shrink-0 text-xs font-bold text-brand")}
                onClick={() => setDuration(calculatedRuntime)}
                title="Auto-fill with sum of all episode durations in course"
              >
                Sync {calculatedRuntime}
              </button>
            )}
          </div>
        </Field>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-ink-2">Course Description</span>
          <button
            type="button"
            className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
            onClick={onOpenAiDesc}
          >
            <Sparkles className="size-3 text-brand" /> 1-Click AI Description
          </button>
        </div>
        <textarea
          className="input min-h-24 w-full resize-y"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <Field label="What you'll learn (one per line)">
        <textarea
          className="input min-h-20 w-full resize-y"
          value={learnText}
          onChange={(e) => setLearnText(e.target.value)}
          placeholder={"Build a GST-ready invoice flow\nRun paid ads that convert\nNegotiate better supplier terms"}
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Requirements (one per line)">
          <textarea
            className="input min-h-20 w-full resize-y"
            value={reqText}
            onChange={(e) => setReqText(e.target.value)}
            placeholder={"A registered business\nBasic spreadsheet skills"}
          />
        </Field>
        <Field label="Who this is for (one per line)">
          <textarea
            className="input min-h-20 w-full resize-y"
            value={audText}
            onChange={(e) => setAudText(e.target.value)}
            placeholder={"Founders and operators\nSales & growth teams"}
          />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Instructor title">
          <input
            className="input w-full"
            value={instructorTitle}
            onChange={(e) => setInstructorTitle(e.target.value)}
            placeholder="Founder, Uniklife · 12 yrs in exports"
          />
        </Field>
      </div>
      <Field label="Instructor bio">
        <textarea
          className="input min-h-20 w-full resize-y"
          value={instructorBio}
          onChange={(e) => setInstructorBio(e.target.value)}
          placeholder="A short background that builds trust with learners."
        />
      </Field>

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <Switch on={isFree} onToggle={() => setIsFree((v) => !v)} label="Bonus course (no charge)" />
          Bonus course (no charge)
        </label>
        {!isFree && (
          <Field label="Price (INR)">
            <input className="input h-9 w-32" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
        )}
      </div>

      {/* Who gets this course (0282): the member must match levels, memberships AND batches —
          or be in a picked special programme. Plain words for non-technical staff. */}
      <section className="space-y-3 rounded-2xl border border-line bg-card-2/40 p-3">
        <div>
          <p className="text-[13px] font-bold text-ink">Who can see &amp; join this course?</p>
          <p className="text-[11px] text-ink-3">
            A member needs to match all three choices below.{" "}
            <span
              className="cursor-help underline decoration-dotted"
              title="Example: Level = Any level, Batch = BOSS 19 means only BOSS 19 members get it, whatever their level. Members who don't match never see the course, can't pay for it, and lose the lessons if they leave the batch. Staff always see every course."
            >
              ⓘ
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-ink-3">Common setups:</span>
          {(
            [
              ["Everyone", () => { setAudience({ all: true, levels: [] }); setAudTiers([]); setAudBatches([]); setAudGroups([]); setAudNone([]); }],
              ["Only certain batches", () => { setAudience({ all: true, levels: [] }); setAudTiers([]); setAudGroups([]); setAudNone([]); }],
              ["Only a special programme", () => { setAudTiers([]); setAudBatches([]); setAudNone(["level"]); }],
              ["Staff only (draft)", () => { setAudTiers([]); setAudBatches([]); setAudGroups([]); setAudNone(["level"]); }],
            ] as const
          ).map(([label, apply]) => (
            <button
              key={label}
              type="button"
              onClick={apply}
              title={
                label === "Only certain batches"
                  ? "Then tick the batches under “3. Which batches?”"
                  : label === "Only a special programme"
                    ? "Then pick the programme under “Also give it to a special programme?”"
                    : undefined
              }
              className="rounded-full border border-line bg-card px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:border-brand hover:text-ink"
            >
              {label}
            </button>
          ))}
        </div>
        <div>
          <p className="text-[12px] font-bold text-ink">1. Which levels?</p>
          <p className="mb-1.5 text-[11px] text-ink-3">Leave “Any level” unless the course is only for some levels.</p>
          <AudiencePicker
            value={audience}
            onChange={setAudience}
            noun="course"
            noOne={audNone.includes("level")}
            onNoOneChange={(on) => toggleNone("level", on)}
          />
        </div>
        <CourseMembershipAudience
          tiers={audTiers}
          batches={audBatches}
          tierNone={audNone.includes("tier")}
          batchNone={audNone.includes("batch")}
          onChange={(next) => {
            setAudTiers(next.tiers);
            setAudBatches(next.batches);
            toggleNone("tier", next.tierNone);
            toggleNone("batch", next.batchNone);
          }}
        />
        <div>
          <p className="text-[12px] font-bold text-ink">
            Also give it to a special programme?{" "}
            <span
              className="cursor-help font-normal text-ink-3"
              title="Programme members get the course even if they don't match the choices above. Manage programmes under People → Special programmes."
            >
              ⓘ
            </span>
          </p>
          <p className="mb-1.5 text-[11px] text-ink-3">Programme members get it even if they don&apos;t match the choices above.</p>
          <CourseProgrammeAudience
            groups={audGroups}
            exclusive={audNone.length > 0}
            onChange={(next) => {
              // First programme on a course open to everyone: make it programme-only, which is
              // what picking a programme almost always means. The admin can switch Level back.
              if (audGroups.length === 0 && next.length > 0 && audNone.length === 0 && audience.all !== false && !audTiers.length && !audBatches.length)
                toggleNone("level", true);
              setAudGroups(next);
            }}
          />
        </div>
        <CourseAccessSummary
          course={{ audience, audienceTiers: audTiers, audienceBatches: audBatches, audienceGroups: audGroups, audienceNone: audNone }}
        />
        <PreviewAsMemberPicker courseId={course.id} />
      </section>

      <ThumbnailPicker
        label="Course cover image / banner"
        hint="Main cover image shown across the learning screen"
        value={course.coverUrl}
        onChange={(url) => {
          void onCoverUploaded(url);
        }}
        authorId={authorId}
        folder="covers"
        aspect="banner"
      />

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-line bg-card/95 px-4 py-2.5 shadow-soft backdrop-blur">
        <span className="mr-auto text-[12px]">
          {detailsDirty ? <Pill tone="warning">Unsaved changes</Pill> : <span className="text-ink-3">All changes saved</span>}
        </span>
        <button type="button" className={btn("ghost", "sm")} disabled={!detailsDirty || saving} onClick={discardDetails}>
          Discard
        </button>
        <button
          type="button"
          disabled={saving || !detailsDirty}
          className={btn("primary", "sm")}
          onClick={() =>
            onSave({
              title,
              mentorName: mentor,
              description,
              level,
              category,
              duration,
              isFree,
              price: Number(price) || 0,
              audience,
              audienceTiers: audTiers,
              audienceBatches: audBatches,
              audienceGroups: audGroups,
              audienceNone: audNone,
              learnPoints: learnText.split("\n"),
              requirements: reqText.split("\n"),
              targetAudience: audText.split("\n"),
              instructorTitle,
              instructorBio,
            })
          }
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          Save settings
        </button>

        {onPreviewCourse && (
          <button
            type="button"
            className={cn(btn("soft", "md"), "font-bold text-brand")}
            onClick={onPreviewCourse}
          >
            <Eye className="size-3.5" /> 👁️ Preview Course Landing & Player
          </button>
        )}
      </div>
    </div>
  );
}

/* ===========================================================================
   CourseResourcesPanel: Course-wide Downloadable Resources
=========================================================================== */

function CourseResourcesPanel({
  course,
  authorId,
  onChanged,
}: {
  course: LmsCourse;
  authorId: string;
  onChanged: () => void;
}) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");

  return (
    <div className="space-y-3">
      <div className="card space-y-2 p-4">
        <p className="text-[13px] font-bold">Add course-wide resource</p>
        <input className="input h-9 w-full" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="input h-9 w-full" placeholder="URL or upload below" value={url} onChange={(e) => setUrl(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn("primary", "sm")}
            onClick={async () => {
              if (!title.trim() || !url.trim()) return;
              const id = await addCourseResource(course.id, { title: title.trim(), url: url.trim() });
              if (!id) {
                toast("Couldn't add this resource — you may not have permission to edit this course.", "danger");
                return;
              }
              setTitle("");
              setUrl("");
              toast("Resource added", "success");
              onChanged();
            }}
          >
            <FilePlus className="size-3.5" /> Add link
          </button>
          <label className={btn("soft", "sm")}>
            <CloudUpload className="size-3.5" /> Upload file
            <input
              type="file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f || !authorId) return;
                const pub = await uploadCourseFile(authorId, f, "resources");
                if (!pub) {
                  toast("Upload failed", "danger");
                  return;
                }
                const id = await addCourseResource(course.id, {
                  title: title.trim() || f.name,
                  url: pub,
                  fileName: f.name,
                  kind: "download",
                });
                if (!id) {
                  toast("File uploaded, but couldn't save it to this course — you may not have permission to edit this course.", "danger");
                  return;
                }
                setTitle("");
                onChanged();
                toast("Resource uploaded", "success");
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
      <div className="space-y-1.5">
        {course.resources.map((r) => (
          <div key={r.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate font-semibold">{r.title}</span>
            <a href={r.url} target="_blank" rel="noreferrer" className="text-brand text-[12px] font-semibold">
              Open
            </a>
            <button
              type="button"
              className="icon-btn-sm"
              onClick={async () => {
                await deleteCourseResource(r.id);
                onChanged();
              }}
            >
              <Trash2 className="size-3.5 text-danger" />
            </button>
          </div>
        ))}
        {course.resources.length === 0 && (
          <p className="py-6 text-center text-sm text-ink-3">No course resources yet.</p>
        )}
      </div>
    </div>
  );
}

/* ===========================================================================
   CourseStudentsPanel & CourseCertificatesPanel
=========================================================================== */

function AdminPanelSpinner() {
  return (
    <div className="flex justify-center py-10 text-ink-3">
      <Loader2 className="size-6 animate-spin text-learn" />
    </div>
  );
}

function CourseStudentsPanel({ course }: { course: LmsCourse }) {
  const [rows, setRows] = useState<AdminCourseStudent[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setRows(await adminFetchCourseStudents(course));
    setLoading(false);
  }, [course]);
  useEffect(() => {
    void load();
  }, [load]);

  async function issue(userId: string) {
    const ok = await adminIssueCertificate(userId, course.id);
    toast(ok ? "Certificate issued" : "Could not issue certificate", ok ? "success" : "danger");
    if (ok) await load();
  }
  async function remove(userId: string, name: string) {
    const ok = await confirmDialog({
      title: `Remove ${name}?`,
      description: "They lose access to this course. Their progress records remain.",
      confirmLabel: "Remove enrollment",
      tone: "danger",
    });
    if (!ok) return;
    const done = await adminRemoveEnrollment(userId, course.id);
    toast(done ? "Enrolment removed" : "Could not remove enrolment", done ? "info" : "danger");
    if (done) await load();
  }

  if (loading) return <AdminPanelSpinner />;
  const completed = rows.filter((r) => r.total > 0 && r.completed >= r.total).length;
  const certified = rows.filter((r) => r.hasCertificate).length;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Enrolled" value={String(rows.length)} icon={Users} tone="brand" />
        <Kpi label="Completed" value={String(completed)} icon={Check} tone="success" />
        <Kpi label="Certified" value={String(certified)} icon={Award} tone="warning" />
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-3">No enrolled learners yet.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div
              key={r.userId}
              className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-2.5"
            >
              <Avatar name={r.name} src={r.avatarUrl} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-ink">
                  {r.name}
                  {r.hasCertificate && <Award className="ml-1 inline size-3.5 text-amber-500" />}
                </p>
                <p className="text-[11px] text-ink-3">
                  {r.completed}/{r.total} lessons · {r.pct}%
                </p>
              </div>
              <div className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-line sm:block">
                <div className="h-full rounded-full bg-learn" style={{ width: `${r.pct}%` }} />
              </div>
              {!r.hasCertificate && r.total > 0 && r.completed >= r.total && (
                <button type="button" className={btn("soft", "sm")} onClick={() => void issue(r.userId)}>
                  <Award className="size-3.5" /> Issue cert
                </button>
              )}
              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => void remove(r.userId, r.name)}
                aria-label="Remove enrollment"
              >
                <UserMinus className="size-3.5 text-danger" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CourseCertificatesPanel({ course }: { course: LmsCourse }) {
  const [rows, setRows] = useState<AdminCourseCertificate[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setRows(await adminFetchCourseCertificates(course.id));
    setLoading(false);
  }, [course.id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(c: AdminCourseCertificate) {
    const ok = await confirmDialog({
      title: `Revoke ${c.name}'s certificate?`,
      description: `Certificate ${c.verifyCode} will be permanently removed.`,
      confirmLabel: "Revoke certificate",
      tone: "danger",
    });
    if (!ok) return;
    const done = await adminRevokeCertificate(c.id);
    toast(done ? "Certificate revoked" : "Could not revoke certificate", done ? "info" : "danger");
    if (done) await load();
  }

  if (loading) return <AdminPanelSpinner />;
  return (
    <div className="space-y-3">
      <Kpi label="Certificates issued" value={String(rows.length)} icon={Award} tone="warning" />
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-3">
          No certificates issued yet. Learners earn one at 100% completion; you can also issue
          manually from the Students tab.
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-3 rounded-xl border border-amber-200/60 bg-amber-50/40 px-3 py-2.5"
            >
              <Avatar name={c.name} src={c.avatarUrl} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold text-ink">{c.name}</p>
                <p className="text-[11px] text-ink-3">
                  {c.issuedAt ? new Date(c.issuedAt).toLocaleDateString() : ""} ·{" "}
                  <span className="font-mono">{c.verifyCode}</span>
                </p>
              </div>
              <button
                type="button"
                className={btn("ghost", "sm")}
                onClick={() => void revoke(c)}
                aria-label="Revoke certificate"
              >
                <Trash2 className="size-3.5 text-danger" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ===========================================================================
   ChapterEditorModal: Edit Chapter with Direct Live Video Player Preview
=========================================================================== */

function ChapterEditorModal({
  chapter,
  course,
  authorId,
  onClose,
  onSaved,
  onOpenAiDesc,
  onEditLesson,
}: {
  chapter: LmsModule;
  course: LmsCourse;
  authorId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onOpenAiDesc: () => void;
  onEditLesson: (lesson: LmsLesson) => void;
}) {
  const [title, setTitle] = useState(chapter.title);
  const [description, setDescription] = useState(chapter.description || "");
  const [saving, setSaving] = useState(false);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string>(() => {
    const withVid = chapter.lessons.find((l) => l.contentUrl);
    return withVid ? withVid.id : (chapter.lessons[0]?.id || "");
  });

  const activeEpisode = useMemo(
    () => chapter.lessons.find((l) => l.id === activeEpisodeId) || chapter.lessons[0] || null,
    [chapter.lessons, activeEpisodeId],
  );

  const playback = useMemo(() => {
    if (!activeEpisode?.contentUrl) return null;
    return resolvePlayback(activeEpisode.contentUrl, activeEpisode.videoProvider);
  }, [activeEpisode]);

  async function handleSave() {
    setSaving(true);
    const ok = await updateModule(chapter.id, {
      title: title.trim() || chapter.title,
      description: description.trim(),
    });
    setSaving(false);
    if (!ok) toast("Could not save chapter", "danger");
    else {
      toast("Chapter saved", "success");
      await onSaved();
      onClose();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit Chapter & Video Preview"
      sub={`Chapter ${course.modules.findIndex((m) => m.id === chapter.id) + 1} · ${chapter.lessons.length} episode${chapter.lessons.length === 1 ? "" : "s"} · ${calculateCurriculumDuration(chapter.lessons).formatted} runtime`}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          {activeEpisode && (
            <button
              type="button"
              className={cn(btn("soft", "sm"), "font-semibold text-brand")}
              onClick={() => {
                onClose();
                onEditLesson(activeEpisode);
              }}
            >
              <Pencil className="size-3 text-brand" /> Edit Active Lesson ({activeEpisode.title})
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className={btn("ghost", "md")} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={btn("primary", "md")}
              disabled={saving}
              onClick={() => void handleSave()}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              Save Chapter
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Direct Live Video Player Preview in Chapter Editor */}
        <div className="space-y-2 rounded-2xl border border-line/80 bg-card-2/60 p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tv className="size-4 text-brand" />
              <span className="text-xs font-bold text-ink">
                Chapter Video Stream Preview
              </span>
            </div>
            {activeEpisode && (
              <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand uppercase">
                {activeEpisode.videoProvider || "Active Video"}
              </span>
            )}
          </div>

          {/* Episode Switcher if multiple episodes in this chapter */}
          {chapter.lessons.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-card p-1.5 shadow-2xs">
              <span className="px-1 text-[11px] font-semibold text-ink-3">Play Episode:</span>
              {chapter.lessons.map((les, idx) => (
                <button
                  key={les.id}
                  type="button"
                  onClick={() => setActiveEpisodeId(les.id)}
                  className={cn(
                    "flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition",
                    activeEpisode?.id === les.id
                      ? "bg-brand text-white shadow-xs"
                      : "bg-card-2 text-ink-2 hover:bg-card hover:text-ink",
                  )}
                >
                  {les.type === "article" ? (
                    <FileText className={cn("size-2.5", activeEpisode?.id === les.id ? "text-white" : "text-ink-3")} />
                  ) : (
                    <Play className={cn("size-2.5", activeEpisode?.id === les.id ? "fill-white" : "fill-ink-3")} />
                  )}
                  <span className="truncate max-w-[140px]">#{idx + 1} {les.title}</span>
                </button>
              ))}
            </div>
          )}

          {/* 16:9 Cinema Player Container — a document gets a taller box instead, same
              reasoning as Live Learner Preview: a document page reads better tall. */}
          <div
            className={cn(
              "relative w-full overflow-hidden rounded-2xl border border-line bg-black shadow-inner",
              activeEpisode?.type === "article" ? "" : "aspect-video",
            )}
            style={activeEpisode?.type === "article" ? { height: "min(70vh, 820px)", minHeight: 420 } : undefined}
          >
            {activeEpisode?.type === "article" ? (
              // Same reasoning as Live Learner Preview: a document episode has no video
              // to resolve, so show its real content instead of a "paste a link" message.
              // The primary file previews inline when we know how; "Open in new tab"
              // always stays available too.
              (() => {
                const resources = activeEpisode.resources ?? [];
                const [primary, ...rest] = resources;
                const preview = primary ? resolveDocumentPreview(primary.url, primary.fileName) : null;
                if (primary && preview) {
                  return (
                    <div className="flex size-full flex-col">
                      <iframe src={preview.src} title={primary.title} className="min-h-0 w-full flex-1 border-0" allowFullScreen />
                      <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-black px-3 py-2">
                        <span className="truncate text-xs font-bold text-white">{activeEpisode.title}</span>
                        <a
                          href={primary.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-learn hover:underline"
                        >
                          <ExternalLink className="size-3" /> Open in new tab
                        </a>
                      </div>
                    </div>
                  );
                }
                return (
                  <div className="flex size-full flex-col items-center justify-center gap-3 overflow-y-auto p-6 text-center">
                    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-learn/10 text-learn">
                      <FileText className="size-7" />
                    </span>
                    <p className="text-sm font-bold text-white">{activeEpisode.title}</p>
                    {(activeEpisode.bodyMd || activeEpisode.description) && (
                      <p className="max-w-md whitespace-pre-wrap text-xs leading-relaxed text-white/70">
                        {activeEpisode.bodyMd || activeEpisode.description}
                      </p>
                    )}
                    <div className="w-full max-w-sm space-y-2">
                      {(preview ? rest : resources).map((r) => (
                        <a
                          key={r.id}
                          href={r.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-left text-xs font-semibold text-white hover:border-learn/40"
                        >
                          <FileText className="size-3.5 shrink-0 text-learn" />
                          <span className="min-w-0 flex-1 truncate">{r.title}</span>
                          <ExternalLink className="size-3 shrink-0 text-white/60" />
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })()
            ) : playback?.src ? (
              playback.mode === "iframe" ? (
                <iframe
                  key={playback.src}
                  src={playback.src}
                  title="Chapter video preview"
                  className="size-full border-0"
                  allowFullScreen
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                />
              ) : (
                <HlsPreviewVideo
                  key={playback.src}
                  src={playback.src}
                  controls
                  className="size-full object-contain"
                  poster={activeEpisode?.posterUrl ? resolveImageUrl(activeEpisode.posterUrl) : undefined}
                />
              )
            ) : activeEpisode?.posterUrl ? (
              <div className="relative size-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveImageUrl(activeEpisode.posterUrl)}
                  alt="Thumbnail preview"
                  className="size-full object-cover"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 p-4 text-center text-white">
                  <Play className="size-8 fill-white/80 text-white/80" />
                  <p className="mt-2 text-xs font-bold">{activeEpisode.title}</p>
                  <p className="text-[11px] text-white/70">No video stream link attached to this episode yet.</p>
                </div>
              </div>
            ) : (
              <div className="flex size-full flex-col items-center justify-center p-6 text-center text-white/60">
                <Video className="size-8 text-white/40" />
                <p className="mt-2 text-xs font-bold text-white">No Video in this Chapter</p>
                <p className="mt-1 text-[11px] text-white/60">
                  Paste a video link into an episode to preview and watch it right here.
                </p>
              </div>
            )}
          </div>

          {activeEpisode && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/60 bg-card-2/40 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-ink">Now Previewing:</span>
                <span className="font-semibold text-brand">{activeEpisode.title}</span>
                {activeEpisode.durationLabel && (
                  <span className="text-ink-3">· {activeEpisode.durationLabel}</span>
                )}
                {activeEpisode.isPreview && (
                  <span className="rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">
                    Free preview
                  </span>
                )}
              </div>
              <button
                type="button"
                className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
                onClick={() => {
                  onClose();
                  onEditLesson(activeEpisode);
                }}
              >
                <Pencil className="size-3 text-brand" /> Edit Episode Video & Resources
              </button>
            </div>
          )}
        </div>

        {/* Chapter Title */}
        <Field label="Chapter Title">
          <input
            className="input w-full font-bold"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Chapter 1: Foundation & Strategy"
          />
        </Field>

        {/* Chapter Description with 1-Click AI Description */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-2">Chapter Overview / Summary</span>
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
              onClick={onOpenAiDesc}
            >
              <Sparkles className="size-3 text-brand" /> 1-Click AI Summary
            </button>
          </div>
          <textarea
            className="input min-h-24 w-full resize-y text-xs leading-relaxed"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Key concepts, goals, and what learners master in this chapter..."
          />
        </div>
        <p className="rounded-xl border border-line p-3 text-[12px] text-ink-3">
          Release timing for this chapter is set on the <b className="text-ink-2">Access &amp; drip</b> tab.
        </p>
      </div>
    </Modal>
  );
}

/* ===========================================================================
   LessonEditorModal: Enhanced with AI Description & AI Assessment Shortcuts
=========================================================================== */

function LessonEditorModal({
  lesson,
  authorId,
  courseTitle,
  onClose,
  onSaved,
  onVideoSaved,
  onDelete,
  onPreview,
  onOpenAiDesc,
  onOpenAiAssessment,
}: {
  lesson: LmsLesson;
  authorId: string;
  courseTitle?: string;
  onClose: () => void;
  onSaved: () => void;
  /** The video was saved to the row from the Drive dialog; refresh the list behind the modal without closing it. */
  onVideoSaved: () => void;
  onDelete: () => void;
  onPreview: () => void;
  onOpenAiDesc: () => void;
  onOpenAiAssessment: () => void;
}) {
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState<LessonType>(lesson.type);
  const [description, setDescription] = useState(lesson.description);
  const [duration, setDuration] = useState(lesson.durationLabel);
  const [durHint, setDurHint] = useState<string | null>(null);
  const [contentUrl, setContentUrl] = useState(lesson.contentUrl);
  const [provider, setProvider] = useState<VideoProvider | "">(lesson.videoProvider || "");
  const [posterUrl, setPosterUrl] = useState(lesson.posterUrl || "");
  const [manualOverride, setManualOverride] = useState(false);
  const [bodyMd, setBodyMd] = useState(lesson.bodyMd);
  const [isPreview, setIsPreview] = useState(lesson.isPreview);
  const [saving, setSaving] = useState(false);
  const [driveOpen, setDriveOpen] = useState(false);
  // Kept in local state (not just read from `lesson.resources`) so adding/removing a
  // file via "Relatable Files" below updates both that list and the Document preview
  // box above immediately, instead of needing the modal closed and reopened.
  const [resources, setResources] = useState(lesson.resources);
  async function refreshResources() {
    setResources(await getLessonResources(lesson.id));
  }
  const primaryResource = resources[0];
  const documentPreview = primaryResource
    ? resolveDocumentPreview(primaryResource.url, primaryResource.fileName)
    : null;
  // Owner / super admin only (drive.manage). The google-drive function re-checks on every call.
  const staffAccess = useStaffAccess();
  const canDrive = staffAccess.can("drive.manage") || staffAccess.role?.key === "platform_owner" || staffAccess.role?.key === "super_admin";

  /* A Drive pick / finished R2 copy is saved to the lesson row IMMEDIATELY (not just into this modal's draft), so
     closing the modal can never lose it. Only the video columns are written, then the draft is merged, so the later
     "Save Episode" re-sends the same video and unsaved typing in other fields is neither lost nor clobbered. */
  async function applyDriveChoice(c: DriveChoice): Promise<boolean> {
    const patch = lessonVideoPatch(c, { title });
    const ok = await updateLesson(lesson.id, {
      type: patch.type, contentUrl: patch.contentUrl, videoProvider: patch.videoProvider, durationLabel: patch.durationLabel,
      ...(patch.title ? { title: patch.title } : {}),
    });
    if (!ok) {
      toast("Couldn't save the video to this lesson. You may not have permission to edit this course.", "danger");
      return false;
    }
    const m = mergeVideoPatch({ title, type: type as string, contentUrl, provider: provider as string, duration }, patch);
    setType(m.type as LessonType);
    setContentUrl(m.contentUrl);
    setProvider(m.provider as VideoProvider);
    setDuration(m.duration);
    setTitle(m.title);
    setManualOverride(true);
    setDurHint(null);
    toast("Video saved to lesson", "success");
    onVideoSaved();
    return true;
  }

  const detected = useMemo(() => {
    if (provider === "secure") return "secure";
    if (provider === "drive_stream") return "drive_stream";
    return contentUrl ? detectVideoProvider(contentUrl) : null;
  }, [contentUrl, provider]);

  const modalPlayback = useMemo(() => {
    if (!contentUrl) return null;
    const prov = (provider as VideoProvider) || detectVideoProvider(contentUrl);
    return resolvePlayback(contentUrl, prov);
  }, [contentUrl, provider]);

  async function onUrlChange(val: string) {
    setContentUrl(val);
    if (!manualOverride) {
      const auto = val ? detectVideoProvider(val) : "";
      setProvider(auto);
      // Automatically grab YouTube thumbnail if poster is empty
      if (!posterUrl) {
        const ytThumb = extractYoutubeThumbnail(val);
        if (ytThumb) setPosterUrl(ytThumb);
      }
    }
    // Auto-detect video duration from URL / metadata
    if (val.trim()) {
      const meta = await detectVideoMeta(val);
      if (meta.label) {
        setDurHint(null);
        setDuration(meta.label);
        if (meta.title && !title.trim()) setTitle(meta.title);
        toast(`Auto-detected video length: ${meta.label}`, "info");
      } else {
        setDurHint(meta.error);
      }
    } else {
      setDurHint(null);
    }
  }

  async function save() {
    setSaving(true);
    const prov =
      (provider as VideoProvider) ||
      (contentUrl ? detectVideoProvider(contentUrl) : null);
    const ok = await updateLesson(lesson.id, {
      title,
      type,
      description,
      durationLabel: duration,
      contentUrl,
      videoProvider: type === "video" ? prov : null,
      posterUrl,
      bodyMd,
      isPreview,
    });
    setSaving(false);
    if (!ok) toast("Could not save lesson — you may not have permission to edit this course.", "danger");
    else {
      toast("Lesson saved", "success");
      onSaved();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit Episode"
      sub="Video source, thumbnail, description, assessment & relatable files"
      size="lg"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn("ghost", "md")} onClick={onDelete}>
            <Trash2 className="size-3.5 text-danger" /> Delete
          </button>

          <button
            type="button"
            className={cn(btn("soft", "md"), "font-bold text-brand")}
            onClick={onPreview}
          >
            <Eye className="size-3.5" /> Preview Episode
          </button>

          <button type="button" className={btn("soft", "md", "ml-auto")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "md")} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save Episode
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {canDrive && <GoogleDriveDialog open={driveOpen} onClose={() => setDriveOpen(false)} onUse={applyDriveChoice} />}
        <Field label="Episode Title">
          <input className="input w-full font-bold" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        {/* Video Source & Direct Live Video Player Preview — or, for a Document
            lesson, its own Document Source & Preview box instead. A document has no
            video to resolve, so showing the video box here was always the wrong UI
            for it (same gap already fixed in Live Learner Preview & Edit Chapter). */}
        <div className="space-y-2.5 rounded-2xl border border-line/80 bg-card-2/50 p-3.5 shadow-xs">
          {type === "article" ? (
            <>
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-brand" />
                <span className="text-xs font-bold text-ink">Document Source & Preview</span>
              </div>
              {documentPreview ? (
                <div className="space-y-2">
                  <div
                    className="relative w-full overflow-hidden rounded-2xl border border-line bg-card"
                    style={{ height: "min(60vh, 640px)", minHeight: 360 }}
                  >
                    <iframe
                      key={documentPreview.src}
                      src={documentPreview.src}
                      title={primaryResource?.title || title}
                      className="size-full border-0"
                      allowFullScreen
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink-2" title={primaryResource?.title}>
                      {primaryResource?.title}
                    </span>
                    <a
                      href={primaryResource?.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-brand hover:underline"
                    >
                      <ExternalLink className="size-3" /> Open in new tab
                    </a>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line bg-card p-8 text-center">
                  <FileText className="size-8 text-ink-3" />
                  <p className="text-xs font-medium text-ink-3">
                    {primaryResource
                      ? "This file type can't preview inline — it still opens fine for members."
                      : 'No file yet — attach one below in "Relatable Files".'}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tv className="size-4 text-brand" />
              <span className="text-xs font-bold text-ink">Video Source & Live Stream Player Preview</span>
            </div>
            {detected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-0.5 text-[10px] font-bold text-brand uppercase tracking-wider">
                <Check className="size-3" /> {VIDEO_PROVIDERS.find((p) => p.id === detected)?.label || detected} Active
              </span>
            )}
          </div>

          {provider === "secure" ? (
            <SecureVideoPanel lessonId={lesson.id} />
          ) : provider === "drive_stream" ? (
            <DriveStreamPanel
              lessonId={lesson.id}
              contentUrl={contentUrl}
              title={title}
              canDrive={canDrive}
              onChange={() => setDriveOpen(true)}
            />
          ) : (
            <>
          <Field
            label="Video / content URL"
            hint={
              detected ? (
                <span className="inline-flex items-center gap-1 font-semibold text-learn">
                  <Check className="size-3" /> Auto-detected: {VIDEO_PROVIDERS.find((p) => p.id === detected)?.label || detected}
                </span>
              ) : (
                "Paste YouTube, Vimeo, Google Drive, Loom, MP4, or HLS stream link"
              )
            }
          >
            <input
              className="input w-full font-mono text-[12px]"
              value={contentUrl}
              onChange={(e) => onUrlChange(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=… or https://…/video.mp4"
            />
          </Field>

          {provider === "gdrive" && driveFileIdFromUrl(contentUrl) && (
            <p className="rounded-lg bg-card px-2.5 py-1.5 text-[11px] text-ink-3 ring-1 ring-line">
              <b className="text-ink-2">{DRIVE_BUSY_BADGE}.</b> Members need no Google login, but the file must be shared as
              &ldquo;anyone with the link&rdquo;. Linked file id: <code>{driveFileIdFromUrl(contentUrl)}</code>. This lesson uses Google&apos;s Drive player. For
              our own player (recommended), re-open &ldquo;Pick from Google Drive&rdquo; and choose &ldquo;Stream from Drive&rdquo; (or copy the video to R2).
            </p>
          )}

          {/* Direct Live Video Player Preview in Edit Modal */}
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line bg-black shadow-inner">
            {modalPlayback?.src ? (
              modalPlayback.mode === "iframe" ? (
                <iframe
                  key={modalPlayback.src}
                  src={modalPlayback.src}
                  title="Episode video preview"
                  className="size-full border-0"
                  allowFullScreen
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                />
              ) : (
                <HlsPreviewVideo
                  key={modalPlayback.src}
                  src={modalPlayback.src}
                  controls
                  className="size-full object-contain"
                  poster={posterUrl ? resolveImageUrl(posterUrl) : undefined}
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (d && isFinite(d) && d > 0) {
                      const formatted = formatSecondsToDurationLabel(d);
                      if (!duration || duration === "10 min") {
                        setDuration(formatted);
                        toast(`Auto-detected video length: ${formatted}`, "info");
                      }
                    }
                  }}
                />
              )
            ) : posterUrl ? (
              <div className="relative size-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveImageUrl(posterUrl)}
                  alt="Thumbnail preview"
                  className="size-full object-cover"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 p-4 text-center text-white">
                  <Play className="size-8 fill-white/80 text-white/80" />
                  <p className="mt-2 text-xs font-bold">Paste a video link above to play live preview</p>
                </div>
              </div>
            ) : (
              <div className="flex size-full flex-col items-center justify-center p-4 text-center text-white/60">
                <Video className="size-8 text-white/40" />
                <p className="mt-2 text-xs font-medium">Paste a video link above to see the live player preview here</p>
              </div>
            )}
          </div>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Video provider" hint="Auto-detected from URL or pick manually">
              <select
                className="input w-full"
                value={provider}
                onChange={(e) => {
                  const next = e.target.value as VideoProvider;
                  setProvider(next);
                  setManualOverride(true);
                  // "secure" has no URL — a marker keeps "has a video" checks true.
                  if (next === "secure") setContentUrl(secureContentUrl(lesson.id));
                  else if (contentUrl.startsWith("secure:") || contentUrl.startsWith("drive://")) setContentUrl("");
                }}
              >
                <option value="">Auto-detect from URL</option>
                {/* "Google Drive (streamed)" is only set by picking a file (it needs a registered file), never by hand. */}
                {VIDEO_PROVIDERS.filter((p) => p.id !== "drive_stream" || provider === "drive_stream").map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.hint}
                  </option>
                ))}
              </select>
            </Field>

            <div className="flex flex-col justify-end gap-2">
              {canDrive && (
                <button type="button" className={cn(btn("soft", "sm"), "h-10 justify-center")} onClick={() => setDriveOpen(true)}>
                  <Cloud className="size-3.5" /> Pick from Google Drive
                </button>
              )}
              <label className={cn(btn("soft", "sm"), "h-10 cursor-pointer justify-center")}>
                <CloudUpload className="size-3.5" /> Upload video file
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f || !authorId) return;
                    const probedSec = await probeDirectVideoDuration(f);
                    if (probedSec) {
                      const formatted = formatSecondsToDurationLabel(probedSec);
                      setDuration(formatted);
                      toast(`Detected video length: ${formatted}`, "info");
                    }
                    toast("Uploading video…", "info");
                    const url = await uploadCourseFile(authorId, f, "videos");
                    if (!url) {
                      toast("Upload failed", "danger");
                      return;
                    }
                    setContentUrl(url);
                    setProvider("upload");
                    setManualOverride(true);
                    toast("Video uploaded", "success");
                  }}
                />
              </label>
            </div>
          </div>

          <ThumbnailPicker
            label="Episode thumbnail / poster"
            hint="Displayed in cinema player & episode lists (supports drag & drop, upload, Drive & YouTube thumb)"
            value={posterUrl}
            onChange={setPosterUrl}
            authorId={authorId}
            folder="lessons"
            videoUrl={contentUrl}
            aspect="video"
          />
            </>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <select className="input w-full" value={type} onChange={(e) => setType(e.target.value as LessonType)}>
              {(["video", "article", "quiz", "worksheet", "assignment", "certificate"] as const).map((t) => (
                <option key={t} value={t}>
                  {LESSON_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Duration label"
            hint={
              duration ? (
                <span className="inline-flex items-center gap-1 font-semibold text-brand">
                  <Clock className="size-3" /> Auto-length: {duration}
                </span>
              ) : (
                "Auto-detected when pasting video link"
              )
            }
          >
            <div className="flex gap-2">
              <input
                className="input w-full font-semibold"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="e.g. 11 min, 12 min, 30 min"
              />
              {contentUrl && (
                <button
                  type="button"
                  className={cn(btn("soft", "sm"), "shrink-0 text-xs font-bold text-brand")}
                  onClick={async () => {
                    const meta = await detectVideoMeta(contentUrl);
                    if (meta.label) {
                      setDurHint(null);
                      setDuration(meta.label);
                      toast(`Video length detected: ${meta.label}`, "success");
                    } else {
                      setDurHint(meta.error);
                    }
                  }}
                  title="Auto-detect length from video link"
                >
                  Auto-detect
                </button>
              )}
            </div>
            {durHint && <p className="mt-1 text-[11px] text-ink-3">{durHint}</p>}
          </Field>
        </div>

        {/* Description Field with 1-Click AI Generator */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-2">Episode Description</span>
            <button
              type="button"
              className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
              onClick={onOpenAiDesc}
            >
              <Sparkles className="size-3 text-brand" /> 1-Click AI Description
            </button>
          </div>
          <textarea
            className="input min-h-20 w-full resize-y text-xs leading-relaxed"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Assessment & Quiz Generator Section */}
        <div className="rounded-xl border border-amber-200/60 bg-amber-50/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-bold text-ink">Lesson Assessment / Quiz</h5>
              <p className="text-[11px] text-ink-3">
                {bodyMd.includes("### 📝")
                  ? "Assessment is attached to this episode."
                  : "No quiz created yet. Use the AI button to create one in 1 click."}
              </p>
            </div>
            <button
              type="button"
              className={cn(btn("primary", "sm"), "bg-amber-600 hover:bg-amber-700")}
              onClick={onOpenAiAssessment}
            >
              <Award className="size-3.5" /> ✨ AI Generate Assessment
            </button>
          </div>
        </div>

        {/* Markdown body */}
        <Field label="Lesson Notes & Assessment Markdown">
          <textarea
            className="input min-h-28 w-full resize-y font-mono text-[12px]"
            value={bodyMd}
            onChange={(e) => setBodyMd(e.target.value)}
            placeholder="Markdown notes or assessment questions appear here..."
          />
        </Field>

        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <Switch on={isPreview} onToggle={() => setIsPreview((v) => !v)} label="Preview" />
          Free preview (available without course enrollment)
        </label>

        {!isPreview && (
          <p className="rounded-xl border border-line p-3 text-[12px] text-ink-3">
            Release timing for this lesson is set on the <b className="text-ink-2">Access &amp; drip</b> tab.
          </p>
        )}

        {/* Relatable Files & Resources */}
        <div className="border-t border-line pt-3">
          <RelatableFilesDropzone
            lessonId={lesson.id}
            authorId={authorId}
            resources={resources}
            onUpdated={refreshResources}
          />
        </div>
      </div>
    </Modal>
  );
}
