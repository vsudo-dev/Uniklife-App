"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CloudUpload,
  FilePlus,
  GraduationCap,
  Loader2,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  VIDEO_PROVIDERS,
  addCourseResource,
  addLesson,
  addLessonResource,
  addModule,
  createCourse,
  deleteCourse,
  deleteCourseResource,
  deleteLesson,
  deleteLessonResource,
  deleteModule,
  detectVideoProvider,
  fetchAllCoursesAdmin,
  fetchCourseById,
  updateCourse,
  updateLesson,
  updateModule,
  uploadCourseFile,
  type CourseStatus,
  type LessonType,
  type LmsCourse,
  type LmsLesson,
  type VideoProvider,
} from "@/lib/lms";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

/**
 * Full LMS admin — create/edit courses, chapters (modules), lessons,
 * multi-source video, and resources. Data lives in Supabase.
 */
export function LmsAdmin() {
  const authUser = useStore((s) => s.authUser);
  const [courses, setCourses] = useState<Omit<LmsCourse, "modules" | "resources">[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    const rows = await fetchAllCoursesAdmin();
    setCourses(rows);
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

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
      toast("Could not create course — check Supabase / RLS", "danger");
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
        }}
      />
    );
  }

  const published = courses.filter((c) => c.status === "published").length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Learning management"
        sub="Architect-level LMS — courses, chapters, lessons, multi-source video & resources"
        actions={
          <button type="button" className={btn("primary", "sm")} onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" /> New course
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Courses" value={String(courses.length)} icon={GraduationCap} tone="info" />
        <Kpi label="Published" value={String(published)} icon={Check} tone="success" />
        <Kpi label="Drafts" value={String(courses.length - published)} icon={BookOpen} tone="warning" />
        <Kpi label="Source" value="Supabase" icon={CloudUpload} tone="brand" />
      </div>

      {loading ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-8 animate-spin" />
        </div>
      ) : courses.length === 0 ? (
        <div className="card p-10 text-center">
          <GraduationCap className="mx-auto size-10 text-ink-3" />
          <p className="mt-3 text-sm font-bold">No courses yet</p>
          <p className="mt-1 text-xs text-ink-3">
            Create your first course, add chapters and lessons, attach YouTube / Vimeo / Drive / MP4 or uploads.
          </p>
          <button type="button" className={btn("primary", "sm", "mt-4")} onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" /> Create course
          </button>
        </div>
      ) : (
        <Table head={["Course", "Status", "Mentor", "Level", "Price", ""]}>
          {courses.map((c) => (
            <tr key={c.id} className="hover:bg-card-2/40">
              <td className="px-4 py-2.5 font-semibold">{c.title}</td>
              <td className="px-4 py-2.5">
                <Pill tone={c.status === "published" ? "success" : c.status === "archived" ? "muted" : "warning"}>
                  {c.status}
                </Pill>
              </td>
              <td className="px-4 py-2.5 text-ink-2">{c.mentorName}</td>
              <td className="px-4 py-2.5 text-ink-2">{c.level}</td>
              <td className="px-4 py-2.5">{c.isFree ? "Free" : `₹${c.price}`}</td>
              <td className="px-4 py-2.5 text-right">
                <button type="button" className={btn("soft", "sm")} onClick={() => setEditingId(c.id)}>
                  Edit LMS
                </button>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New course"
        sub="Starts as a draft — publish when the curriculum is ready"
        footer={
          <div className="flex gap-2">
            <button type="button" className={btn("soft", "md", "flex-1")} onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className={btn("primary", "md", "flex-1")} onClick={() => void onCreate()}>
              Create
            </button>
          </div>
        }
      >
        <Field label="Course title">
          <input
            className="input w-full"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g. Export Documentation Masterclass"
            autoFocus
          />
        </Field>
      </Modal>
    </div>
  );
}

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

  const reload = useCallback(async () => {
    setLoading(true);
    const c = await fetchCourseById(courseId);
    setCourse(c);
    setLoading(false);
  }, [courseId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading || !course) {
    return (
      <div className="flex justify-center py-20 text-ink-3">
        <Loader2 className="size-8 animate-spin" />
      </div>
    );
  }

  async function saveMeta(patch: Parameters<typeof updateCourse>[1]) {
    setSaving(true);
    const ok = await updateCourse(courseId, patch);
    setSaving(false);
    if (!ok) toast("Save failed", "danger");
    else {
      toast("Course saved", "success");
      await reload();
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
      await reload();
    }
  }

  async function onAddLesson(moduleId: string) {
    const c = course;
    if (!c) return;
    const mod = c.modules.find((m) => m.id === moduleId);
    const pos = mod?.lessons.length ?? 0;
    const id = await addLesson(moduleId, {
      title: `Lesson ${pos + 1}`,
      type: "video",
      position: pos,
      videoProvider: "youtube",
    });
    if (!id) toast("Could not add lesson", "danger");
    else {
      toast("Lesson added", "success");
      await reload();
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
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-4" /> All courses
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight">{course.title}</h2>
          <p className="text-[12px] text-ink-3">
            {course.modules.length} chapters ·{" "}
            {course.modules.reduce((n, m) => n + m.lessons.length, 0)} lessons ·{" "}
            <Pill tone={course.status === "published" ? "success" : "warning"}>{course.status}</Pill>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("soft", "sm")} disabled={saving} onClick={() => void onPublishToggle()}>
            {course.status === "published" ? "Unpublish" : "Publish"}
          </button>
          <button type="button" className={btn("ghost", "sm")} onClick={() => void onDeleteCourse()}>
            <Trash2 className="size-3.5 text-danger" /> Delete
          </button>
        </div>
      </div>

      <Tabs
        items={[
          {
            id: "details",
            label: "Details",
            content: (
              <CourseDetailsForm
                course={course}
                saving={saving}
                onSave={(p) => void saveMeta(p)}
                authorId={authorId}
                onCoverUploaded={async (url) => {
                  await saveMeta({ coverUrl: url });
                }}
              />
            ),
          },
          {
            id: "curriculum",
            label: "Curriculum",
            content: (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <button type="button" className={btn("primary", "sm")} onClick={() => void onAddChapter()}>
                    <Plus className="size-3.5" /> Add chapter
                  </button>
                </div>
                {course.modules.length === 0 && (
                  <p className="py-8 text-center text-sm text-ink-3">Add a chapter, then lessons inside it.</p>
                )}
                {course.modules.map((mod) => (
                  <Panel
                    key={mod.id}
                    title={mod.title}
                    sub={`${mod.lessons.length} lessons`}
                    action={
                      <div className="flex gap-1">
                        <button type="button" className={btn("soft", "sm")} onClick={() => void onAddLesson(mod.id)}>
                          <Plus className="size-3.5" /> Lesson
                        </button>
                        <button
                          type="button"
                          className={btn("ghost", "sm")}
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: "Delete chapter?",
                              description: "Lessons inside this chapter will also be removed.",
                              confirmLabel: "Delete chapter",
                              tone: "danger",
                            });
                            if (!ok) return;
                            await deleteModule(mod.id);
                            await reload();
                          }}
                        >
                          <Trash2 className="size-3.5 text-danger" />
                        </button>
                      </div>
                    }
                  >
                    <input
                      className="input mb-2 h-9 w-full text-[13px]"
                      defaultValue={mod.title}
                      onBlur={(e) => {
                        if (e.target.value !== mod.title) void updateModule(mod.id, { title: e.target.value }).then(reload);
                      }}
                    />
                    <div className="space-y-1.5">
                      {mod.lessons.map((les) => (
                        <button
                          key={les.id}
                          type="button"
                          onClick={() => setActiveLesson(les)}
                          className="flex w-full items-center gap-2 rounded-xl border border-line bg-card-2/50 px-3 py-2 text-left text-[13px] transition hover:border-brand/30"
                        >
                          <Video className="size-3.5 shrink-0 text-learn" />
                          <span className="min-w-0 flex-1 truncate font-semibold">{les.title}</span>
                          <span className="text-[11px] text-ink-3">{les.type}</span>
                          {les.videoProvider && (
                            <Pill tone="muted">{les.videoProvider}</Pill>
                          )}
                        </button>
                      ))}
                    </div>
                  </Panel>
                ))}
              </div>
            ),
          },
          {
            id: "resources",
            label: "Course resources",
            content: (
              <CourseResourcesPanel
                course={course}
                authorId={authorId}
                onChanged={() => void reload()}
              />
            ),
          },
        ]}
      />

      {activeLesson && (
        <LessonEditorModal
          lesson={activeLesson}
          authorId={authorId}
          onClose={() => setActiveLesson(null)}
          onSaved={async () => {
            setActiveLesson(null);
            await reload();
          }}
          onDelete={async () => {
            await deleteLesson(activeLesson.id);
            setActiveLesson(null);
            await reload();
          }}
        />
      )}
    </div>
  );
}

function CourseDetailsForm({
  course,
  saving,
  onSave,
  authorId,
  onCoverUploaded,
}: {
  course: LmsCourse;
  saving: boolean;
  onSave: (p: Parameters<typeof updateCourse>[1]) => void;
  authorId: string;
  onCoverUploaded: (url: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(course.title);
  const [mentor, setMentor] = useState(course.mentorName);
  const [description, setDescription] = useState(course.description);
  const [level, setLevel] = useState(course.level);
  const [category, setCategory] = useState(course.category);
  const [duration, setDuration] = useState(course.duration);
  const [price, setPrice] = useState(String(course.price || 0));
  const [isFree, setIsFree] = useState(course.isFree);

  useEffect(() => {
    setTitle(course.title);
    setMentor(course.mentorName);
    setDescription(course.description);
    setLevel(course.level);
    setCategory(course.category);
    setDuration(course.duration);
    setPrice(String(course.price || 0));
    setIsFree(course.isFree);
  }, [course]);

  return (
    <div className="card space-y-3 p-4">
      <Field label="Title">
        <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Instructor">
          <input className="input w-full" value={mentor} onChange={(e) => setMentor(e.target.value)} />
        </Field>
        <Field label="Category">
          <input className="input w-full" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Exports · Sales · …" />
        </Field>
        <Field label="Level">
          <input className="input w-full" value={level} onChange={(e) => setLevel(e.target.value)} />
        </Field>
        <Field label="Duration label">
          <input className="input w-full" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="6 weeks · 14 lessons" />
        </Field>
      </div>
      <Field label="Description">
        <textarea className="input min-h-24 w-full resize-y" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <Switch on={isFree} onToggle={() => setIsFree((v) => !v)} label="Free course" />
          Free course
        </label>
        {!isFree && (
          <Field label="Price (INR)">
            <input className="input h-9 w-32" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
        )}
      </div>
      <Field label="Cover image">
        <input
          type="file"
          accept="image/*"
          className="text-[12px]"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f || !authorId) return;
            const url = await uploadCourseFile(authorId, f, "covers");
            if (url) await onCoverUploaded(url);
            else toast("Upload failed", "danger");
          }}
        />
        {course.coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={course.coverUrl} alt="" className="mt-2 h-28 rounded-xl object-cover" />
        )}
      </Field>
      <button
        type="button"
        disabled={saving}
        className={btn("primary", "md")}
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
          })
        }
      >
        {saving ? <Loader2 className="size-4 animate-spin" /> : null}
        Save details
      </button>
    </div>
  );
}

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
              await addCourseResource(course.id, { title: title.trim(), url: url.trim() });
              setTitle("");
              setUrl("");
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
                await addCourseResource(course.id, {
                  title: title.trim() || f.name,
                  url: pub,
                  fileName: f.name,
                  kind: "download",
                });
                setTitle("");
                onChanged();
                toast("Resource uploaded", "success");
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

function LessonEditorModal({
  lesson,
  authorId,
  onClose,
  onSaved,
  onDelete,
}: {
  lesson: LmsLesson;
  authorId: string;
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(lesson.title);
  const [type, setType] = useState<LessonType>(lesson.type);
  const [description, setDescription] = useState(lesson.description);
  const [duration, setDuration] = useState(lesson.durationLabel);
  const [contentUrl, setContentUrl] = useState(lesson.contentUrl);
  const [provider, setProvider] = useState<VideoProvider | "">(lesson.videoProvider || "");
  const [bodyMd, setBodyMd] = useState(lesson.bodyMd);
  const [isPreview, setIsPreview] = useState(lesson.isPreview);
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");
  const [saving, setSaving] = useState(false);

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
      bodyMd,
      isPreview,
    });
    setSaving(false);
    if (!ok) toast("Could not save lesson", "danger");
    else {
      toast("Lesson saved", "success");
      onSaved();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit lesson"
      sub="Video source, content & resources"
      size="lg"
      footer={
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("ghost", "md")} onClick={onDelete}>
            <Trash2 className="size-3.5 text-danger" /> Delete
          </button>
          <button type="button" className={btn("soft", "md", "ml-auto")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "md")} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save lesson
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Title">
          <input className="input w-full" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <select className="input w-full" value={type} onChange={(e) => setType(e.target.value as LessonType)}>
              {["video", "article", "quiz", "worksheet", "assignment", "certificate"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Duration label">
            <input className="input w-full" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="12 min" />
          </Field>
        </div>
        <Field label="Description">
          <textarea className="input min-h-16 w-full resize-y" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        {type === "video" && (
          <>
            <Field label="Video provider">
              <select
                className="input w-full"
                value={provider}
                onChange={(e) => setProvider(e.target.value as VideoProvider)}
              >
                <option value="">Auto-detect from URL</option>
                {VIDEO_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.hint}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Video / content URL">
              <input
                className="input w-full font-mono text-[12px]"
                value={contentUrl}
                onChange={(e) => {
                  setContentUrl(e.target.value);
                  if (!provider && e.target.value) setProvider(detectVideoProvider(e.target.value));
                }}
                placeholder="https://…"
              />
            </Field>
            <label className={btn("soft", "sm")}>
              <CloudUpload className="size-3.5" /> Upload video file
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f || !authorId) return;
                  toast("Uploading…", "info");
                  const url = await uploadCourseFile(authorId, f, "videos");
                  if (!url) {
                    toast("Upload failed", "danger");
                    return;
                  }
                  setContentUrl(url);
                  setProvider("upload");
                  toast("Video uploaded", "success");
                }}
              />
            </label>
          </>
        )}

        {(type === "article" || type === "worksheet") && (
          <Field label="Lesson body (markdown / text)">
            <textarea className="input min-h-32 w-full resize-y font-mono text-[12px]" value={bodyMd} onChange={(e) => setBodyMd(e.target.value)} />
          </Field>
        )}

        <label className="flex items-center gap-2 text-[13px] font-semibold">
          <Switch on={isPreview} onToggle={() => setIsPreview((v) => !v)} label="Preview" />
          Free preview (no enrollment)
        </label>

        <div className="border-t border-line pt-3">
          <p className="mb-2 text-[13px] font-bold">Lesson resources</p>
          <div className="mb-2 flex flex-col gap-2 sm:flex-row">
            <input className="input h-9 flex-1" placeholder="Title" value={resTitle} onChange={(e) => setResTitle(e.target.value)} />
            <input className="input h-9 flex-1" placeholder="URL" value={resUrl} onChange={(e) => setResUrl(e.target.value)} />
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={async () => {
                if (!resTitle.trim() || !resUrl.trim()) return;
                await addLessonResource(lesson.id, { title: resTitle.trim(), url: resUrl.trim() });
                setResTitle("");
                setResUrl("");
                toast("Resource added — re-open lesson to see list", "success");
              }}
            >
              Add
            </button>
          </div>
          <div className="space-y-1">
            {lesson.resources.map((r) => (
              <div key={r.id} className="flex items-center gap-2 text-[12px]">
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteLessonResource(r.id);
                    toast("Removed", "info");
                  }}
                >
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
