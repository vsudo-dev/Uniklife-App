"use client";

/* "Login as (view only)" — the app as one member sees it (migration 0283).

   SAFETY MODEL
   • No session takeover. The admin stays signed in as themselves; the member's data comes from
     admin_view_as_member (users.view_as, audit-logged). There is no token for the member anywhere.
   • The member screens below are the real member components (CourseCard, JourneyRail, Avatar,
     trust badges) fed with the member's data. Every link and button inside them is disarmed by
     a capture-phase guard: a click never navigates and never runs an action, because any action
     would run as the ADMIN (enrol the admin, post as the admin…), not as the member.
   • Edit mode (users.edit_as) adds admin-only controls, marked data-viewas-allow. They call the
     ordinary staff paths (admin-ops), unchanged, so their own permission checks still apply,
     and each change is also logged with field and old → new via admin_view_as_log_edit.
     Posting, commenting, messaging, reacting and paying stay impossible in both modes. */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  CheckCircle2,
  Eye,
  GraduationCap,
  Link as LinkIcon,
  Loader2,
  Lock,
  MapPin,
  PenLine,
  Ticket,
  Trash2,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustBadge, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { JourneyRail, JourneyTag } from "@/components/profile/journey-rail";
import { CourseCard } from "@/components/learning/learning-screen";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import type { TrustLevel } from "@/lib/trust";
import { invokeAdminOps } from "@/lib/admin-ops";
import { bulkUpdateMembers } from "@/lib/admin-membership";
import {
  addGroupMembers,
  fetchAccessGroupNames,
  removeGroupMembers,
  setGroupValidity,
} from "@/lib/special-programmes";
import {
  ACCESS_SOURCE_LABEL,
  EDIT_AS_PERMISSION,
  blockCopy,
  fetchViewAs,
  fmtDate,
  grantCourseAccessNow,
  logViewAsEdit,
  revokeCourseAccessNow,
  type ViewAsCourse,
  type ViewAsData,
} from "@/lib/view-as";
import { useStaffAccess } from "../staff-access";
import { MemberMembershipPanel } from "../member-membership-panel";
import { EditMemberModal } from "../user-edit-modals";
import type { AdminUser } from "../data";

type TabId = "profile" | "learning" | "events" | "access";

export function ViewAsScreen({
  userId,
  courseId,
  adminUser,
  onClose,
}: {
  userId: string;
  /** Open on Learning, showing only this course with its lessons (course editor). */
  courseId?: string | null;
  /** When opened from Users: lets edit mode reuse the staff Edit-member form. */
  adminUser?: AdminUser | null;
  onClose: () => void;
}) {
  const canEdit = useViewAsCan(EDIT_AS_PERMISSION);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<TabId>(courseId ? "learning" : "profile");
  const [data, setData] = useState<ViewAsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchViewAs(userId, courseId).then(({ data: d, error: e }) => {
      if (cancelled) return;
      setData(d ?? null);
      setError(e ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, courseId, tick]);

  // Escape exits; the page underneath does not scroll while the preview is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  /* The guard. Anything clickable inside the member screens is disarmed unless it sits in an
     admin control (data-viewas-allow). DOM containment, so portalled modals are not caught. */
  const guard = (e: React.SyntheticEvent) => {
    const root = rootRef.current;
    const t = e.target as HTMLElement | null;
    if (!root || !t || !root.contains(t)) return;
    if (t.closest("[data-viewas-allow]")) return;
    const hit = t.closest("a, button, input, select, textarea, label, [role=button]");
    if (!hit || !root.contains(hit)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "click") toast("Read-only preview — nothing here acts as the member", "info");
  };

  const name = data?.member.name || adminUser?.name || "member";
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  /* Portalled to <body>: rendered in place (inside a table row) the fixed overlay was
     trapped by an ancestor containing block and the table painted over it. z-[93] sits
     above the admin drawers (90/91) and below Modal (95) and toasts (110), so the Edit
     member modal and toasts still open on top of the preview. */
  return createPortal(
    <div
      ref={rootRef}
      className="fixed inset-0 z-[93] isolate flex h-dvh w-screen flex-col overflow-hidden bg-bg text-ink"
      role="region"
      aria-label={`Viewing as ${name}`}
      onClickCapture={guard}
      onSubmitCapture={guard}
      onChangeCapture={guard}
    >
      {/* Banner — always visible */}
      <div
        data-viewas-allow
        className={cn(
          "sticky top-0 z-10 flex w-full shrink-0 flex-wrap items-center gap-2 px-4 py-2.5 text-white shadow-lift",
          editing ? "bg-amber-600" : "bg-ink",
        )}
      >
        {editing ? <PenLine className="size-4 shrink-0" /> : <Eye className="size-4 shrink-0" />}
        <p className="min-w-0 flex-1 text-[13px] font-bold">
          {editing ? (
            <>Editing as {name} — changes are logged under your name</>
          ) : (
            <>Viewing as {name} — read-only preview</>
          )}
          {data?.member.isStaff && (
            <span className="ml-2 rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-bold uppercase">
              Staff account — in the app they also get staff access
            </span>
          )}
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="rounded-lg bg-white/15 px-3 py-1.5 text-[12px] font-bold hover:bg-white/25"
            aria-pressed={editing}
          >
            {editing ? "Done editing" : "Edit"}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-ink hover:bg-white/90"
        >
          <X className="size-3.5" /> Exit
        </button>
      </div>

      {/* Tabs */}
      <div data-viewas-allow className="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-card px-4">
        {(
          [
            ["profile", "Profile"],
            ["learning", courseId ? "This course" : "Learning"],
            ["events", "Events"],
            ["access", "Access"],
          ] as [TabId, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "border-b-2 px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap",
              tab === id ? "border-brand text-brand" : "border-transparent text-ink-3 hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-4 py-5">
          {loading && !data ? (
            <p className="flex items-center justify-center gap-2 py-16 text-sm text-ink-3">
              <Loader2 className="size-4 animate-spin" /> Loading what {name} sees…
            </p>
          ) : error ? (
            <div className="card p-6 text-center text-sm text-danger">{error}</div>
          ) : data ? (
            <>
              {tab === "profile" && (
                <ProfileView data={data} editing={editing} adminUser={adminUser ?? null} onChanged={reload} />
              )}
              {tab === "learning" && (
                <LearningView data={data} editing={editing} single={!!courseId} onChanged={reload} />
              )}
              {tab === "events" && <EventsView data={data} />}
              {tab === "access" && <AccessView data={data} editing={editing} onChanged={reload} />}
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ profile */

function ProfileView({
  data,
  editing,
  adminUser,
  onChanged,
}: {
  data: ViewAsData;
  editing: boolean;
  adminUser: AdminUser | null;
  onChanged: () => void;
}) {
  const p = data.member;
  const biz = data.businesses[0];
  const [editOpen, setEditOpen] = useState(false);
  const enrolled = data.courses.filter((c) => c.enrolled);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Same hero as the member's own Profile screen, without its edit controls. */}
      <div className="card overflow-hidden p-0">
        <div className="relative h-[7.5rem] sm:h-40">
          {/* Same default cover as the member Profile screen. */}
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(120% 140% at 85% 0%, rgba(217,119,6,0.55) 0%, rgba(217,119,6,0) 55%), linear-gradient(135deg, #0B1B3F 0%, #13295C 55%, #1E3A8A 100%)",
            }}
          />
          {p.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
        </div>
        <div className="relative px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="flex items-end justify-between gap-3">
            <div className="relative -mt-11 sm:-mt-12">
              <Avatar name={p.name} src={p.avatarUrl} size={88} className="shadow-lift ring-[3px] ring-card" />
            </div>
            <div className="mb-0.5 flex shrink-0 gap-1.5 pt-2">
              {editing && (
                <span data-viewas-allow>
                  <button
                    type="button"
                    className={btn("primary", "sm")}
                    disabled={!adminUser}
                    title={adminUser ? "Edit this member's profile" : "Open Login as from Users to edit the profile"}
                    onClick={() => setEditOpen(true)}
                  >
                    <PenLine className="size-3.5" /> Edit profile
                  </button>
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[1.35rem] leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">
              <span className="min-w-0 break-words">{p.name}</span>
              {p.verified && <Verified className="size-[18px] shrink-0" />}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              {p.handle && <span className="text-[13px] font-semibold text-brand">@{p.handle}</span>}
              <TrustScore score={p.trustScore} />
              <TrustBadge level={p.trustLevel as TrustLevel} />
              {p.available && (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-bold text-success">
                  <CheckCircle2 className="size-3" /> Available
                </span>
              )}
            </div>
            {[p.role, p.headline].some(Boolean) && (
              <p className="mt-1.5 text-[13px] leading-snug text-ink-2 sm:text-sm">
                {[p.role, p.headline].filter(Boolean).join(" · ")}
              </p>
            )}
            {biz && (
              <span className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-line/80 bg-card-2/50 py-1 pr-2.5 pl-1.5 text-[12px] font-bold text-ink">
                <Avatar name={biz.name} src={biz.logoUrl} size={22} shape="squircle" />
                <span className="min-w-0 truncate">{biz.name}</span>
                <Chip className="!px-1.5 !py-0 bg-brand/10 text-[10px] font-semibold text-brand">Primary</Chip>
                {biz.gst && <Verified className="size-3" />}
              </span>
            )}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {p.city && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                  <MapPin className="size-3 shrink-0 text-ink-3" /> {p.city}
                </span>
              )}
              {data.businesses.length > 1 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                  <Building2 className="size-3 shrink-0 text-ink-3" /> +{data.businesses.length - 1} more
                </span>
              )}
              {p.website && (
                <span className="inline-flex max-w-[12rem] items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
                  <LinkIcon className="size-3 shrink-0" />
                  <span className="truncate">{p.website}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <JourneyRail journey={data.access.level} enrolled={p.uniklifeEnrolled} self />

      {p.bio && (
        <div className="card p-4">
          <h3 className="text-sm font-bold">About</h3>
          <p className="mt-1.5 text-[13px] whitespace-pre-line text-ink-2">{p.bio}</p>
        </div>
      )}

      <div className="card p-4">
        <h3 className="text-sm font-bold">Learning</h3>
        {enrolled.length === 0 ? (
          <p className="mt-2 text-[12px] text-ink-3">Not enrolled in any course.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {enrolled.map((c) => (
              <div key={c.course.id} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-bold">{c.course.title}</span>
                  <span className="text-[11px] text-ink-3">
                    Enrolled · {c.progressPct}% · {c.lessonsDone}/{c.lessonsTotal} lessons
                  </span>
                </span>
                {!c.visible && <Pill tone="warn">Hidden from them now</Pill>}
              </div>
            ))}
          </div>
        )}
      </div>

      {adminUser && (
        <EditMemberModal
          user={adminUser}
          open={editOpen}
          onClose={() => setEditOpen(false)}
          onSaved={(patch) => {
            const before: Record<string, unknown> = {};
            for (const k of Object.keys(patch)) before[k] = (adminUser as unknown as Record<string, unknown>)[k] ?? null;
            void logViewAsEdit(p.id, "profile", before, patch);
            setEditOpen(false);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- learning */

function LearningView({
  data,
  editing,
  single,
  onChanged,
}: {
  data: ViewAsData;
  editing: boolean;
  single: boolean;
  onChanged: () => void;
}) {
  const groups = useMemo(() => {
    const has: ViewAsCourse[] = [];
    const locked: ViewAsCourse[] = [];
    const hidden: ViewAsCourse[] = [];
    for (const c of data.courses) {
      if (!c.visible) hidden.push(c);
      else if (c.enrolled || c.block === null) has.push(c);
      else locked.push(c);
    }
    return { has, locked, hidden };
  }, [data.courses]);

  if (data.courses.length === 0) {
    return <div className="card p-8 text-center text-sm text-ink-3">No published courses.</div>;
  }

  return (
    <div className="space-y-6">
      {data.access.lmsAccessExpired && (
        <div className="card border-danger/30 bg-danger/5 p-3 text-[13px] font-semibold text-danger">
          Their LMS access ended on {fmtDate(data.access.lmsValidUntil)} — they cannot enrol or open lessons.
        </div>
      )}
      <CourseGroup title="Has access" sub="They can open these (enrolled, or free to enrol)." items={groups.has} editing={editing} single={single} memberId={data.member.id} onChanged={onChanged} />
      <CourseGroup title="Visible but locked" sub="They see these in the catalogue but cannot enrol — the reason is what blocks them." items={groups.locked} editing={editing} single={single} memberId={data.member.id} onChanged={onChanged} />
      <CourseGroup title="Hidden from them" sub="Not listed for them anywhere: catalogue, search, feed or course page." items={groups.hidden} editing={editing} single={single} memberId={data.member.id} onChanged={onChanged} />
    </div>
  );
}

function CourseGroup({
  title,
  sub,
  items,
  editing,
  single,
  memberId,
  onChanged,
}: {
  title: string;
  sub: string;
  items: ViewAsCourse[];
  editing: boolean;
  single: boolean;
  memberId: string;
  onChanged: () => void;
}) {
  if (items.length === 0 && !single) {
    return (
      <section>
        <h2 className="text-sm font-bold">{title} <span className="text-ink-3">· 0</span></h2>
        <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>
      </section>
    );
  }
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="text-sm font-bold">
        {title} <span className="text-ink-3">· {items.length}</span>
      </h2>
      <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((c) => (
          <div key={c.course.id} className="flex flex-col gap-2">
            <CourseCard
              course={c.course}
              enrolled={c.enrolled}
              progress={{
                courseId: c.course.id,
                totalLessons: c.lessonsTotal,
                lessonIds: [],
                lessons: {},
                pct: c.progressPct,
                completedCount: c.lessonsDone,
                updatedAt: 0,
              }}
              wishlisted={false}
              onEnroll={() => undefined}
              onToggleWishlist={() => undefined}
              courseLocked={() => !c.canEnrol}
            />
            <AccessNote c={c} />
            {editing && <EnrolControl c={c} memberId={memberId} onChanged={onChanged} />}
            {single && c.lessons && <LessonList lessons={c.lessons} />}
          </div>
        ))}
      </div>
    </section>
  );
}

function AccessNote({ c }: { c: ViewAsCourse }) {
  const reasons = Object.entries(c.lockReasons).filter(([r]) => r !== "open" && r !== "preview");
  return (
    <div className="rounded-xl border border-line bg-card-2/50 p-2.5 text-[11.5px] leading-snug">
      {c.block ? (
        <p className="flex items-start gap-1.5 font-semibold text-warning">
          <Lock className="mt-0.5 size-3 shrink-0" /> {blockCopy(c.block)}
          {c.enrolled && " (already enrolled)"}
        </p>
      ) : c.accessSource.length > 0 ? (
        <p className="font-semibold text-success">
          Access via {c.accessSource.map((x) => ACCESS_SOURCE_LABEL[x] ?? x).join(" + ")}
          {" · "}valid till {fmtDate(c.validUntil)}
        </p>
      ) : null}
      {c.course.status !== "published" && <p className="text-ink-3">Course status: {c.course.status}</p>}
      <p className="mt-0.5 text-ink-3">
        Lessons: {c.lessonsUnlocked}/{c.lessonsTotal} open to them
        {reasons.length > 0 && ` · locked: ${reasons.map(([r, n]) => `${n} ${r}`).join(", ")}`}
      </p>
    </div>
  );
}

function LessonList({ lessons }: { lessons: NonNullable<ViewAsCourse["lessons"]> }) {
  if (lessons.length === 0) return <p className="text-[11px] text-ink-3">No lessons yet.</p>;
  return (
    <ol className="card divide-y divide-line p-0 text-[12px]">
      {lessons.map((l) => (
        <li key={l.lessonId} className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{l.title}</span>
            <span className="text-[10.5px] text-ink-3">{l.moduleTitle}</span>
          </span>
          <span className={cn("shrink-0 text-[10.5px] font-bold", l.unlocked ? "text-success" : "text-warning")}>
            {l.completedAt ? "Done" : l.unlocked ? (l.isPreview ? "Preview" : "Open") : l.reason}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* Edit-mode controls on one course card. No dead buttons:
   - blocked (hidden or locked) -> "Give access now" (direct grant, 0284; enrols too)
   - open to them, not enrolled -> "Grant enrolment"; enrolled -> "Remove enrolment"
   - direct grant present -> chip + "Remove access" */
function EnrolControl({ c, memberId, onChanged }: { c: ViewAsCourse; memberId: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [giving, setGiving] = useState(false);
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const blocked = c.block !== null;

  async function enrolToggle() {
    setBusy(true);
    const grant = !c.enrolled;
    const { error } = await invokeAdminOps({
      action: grant ? "lms_grant_enrollment" : "lms_remove_enrollment",
      user_ids: [memberId],
      course_ids: [c.course.id],
      reason: grant ? "[Login as] Enrolment granted" : "[Login as] Enrolment removed",
    });
    setBusy(false);
    if (error) return toast(error, "danger");
    void logViewAsEdit(memberId, `enrolment:${c.course.id}`, { enrolled: c.enrolled, course: c.course.title }, { enrolled: grant, course: c.course.title });
    toast(grant ? `Enrolled in ${c.course.title}` : `Removed from ${c.course.title}`, "success");
    onChanged();
  }

  async function giveAccess() {
    setBusy(true);
    const { error } = await grantCourseAccessNow({
      userId: memberId, courseId: c.course.id, validUntil: until || null, reason: reason || null, enrol: true,
    });
    setBusy(false);
    if (error) return toast(error, "danger");
    toast(`Access given to ${c.course.title}${until ? ` till ${fmtDate(until)}` : ""}`, "success");
    setGiving(false);
    setUntil("");
    setReason("");
    onChanged();
  }

  return (
    <div data-viewas-allow className="space-y-1.5">
      {c.directGrant && <DirectGrantChip c={c} memberId={memberId} onChanged={onChanged} />}

      {blocked ? (
        giving ? (
          <div className="space-y-1.5 rounded-xl border border-line bg-card p-2.5">
            <div className="text-[11px] font-semibold text-ink-3">Valid till</div>
            <div className="flex gap-1.5">
              <button type="button" className={btn(until ? "soft" : "primary", "sm")} onClick={() => setUntil("")}>
                Never
              </button>
              <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="input h-8 flex-1 text-[12px]" aria-label="Valid till" />
            </div>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="Reason (optional)" className="input h-8 w-full text-[12px]" />
            <div className="flex gap-1.5">
              <button type="button" className={cn(btn("primary", "sm"), "flex-1")} disabled={busy} onClick={() => void giveAccess()}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Give access
              </button>
              <button type="button" className={btn("ghost", "sm")} disabled={busy} onClick={() => setGiving(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={cn(btn("primary", "sm"), "w-full")} onClick={() => setGiving(true)}>
            <GraduationCap className="size-3.5" /> Give access now
          </button>
        )
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void enrolToggle()}
          className={cn(btn(c.enrolled ? "outline" : "primary", "sm"), "w-full")}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : c.enrolled ? <Trash2 className="size-3.5" /> : <GraduationCap className="size-3.5" />}
          {c.enrolled ? "Remove enrolment" : "Grant enrolment"}
        </button>
      )}
    </div>
  );
}

function DirectGrantChip({ c, memberId, onChanged }: { c: ViewAsCourse; memberId: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const g = c.directGrant;
  if (!g) return null;
  async function remove() {
    setBusy(true);
    const { error } = await revokeCourseAccessNow(memberId, c.course.id);
    setBusy(false);
    if (error) return toast(error, "danger");
    toast(`Direct access to ${c.course.title} removed`, "success");
    onChanged();
  }
  return (
    <div data-viewas-allow className="flex items-center justify-between gap-2 rounded-lg bg-brand/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-brand">
      <span className="min-w-0 truncate">
        Direct access · {g.validUntil ? `till ${fmtDate(g.validUntil)}` : "no end date"}
        {g.state === "expired" ? " (ended)" : ""}
      </span>
      <button type="button" disabled={busy} onClick={() => void remove()} className="shrink-0 underline-offset-2 hover:underline">
        Remove access
      </button>
    </div>
  );
}

function DirectGrantsCard({ data, editing, onChanged }: { data: ViewAsData; editing: boolean; onChanged: () => void }) {
  const rows = data.courses.filter((c) => c.directGrant);
  return (
    <div className="card p-4">
      <h3 className="text-sm font-bold">Direct course access</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-[12px] text-ink-3">None. Use “Give access now” on a course in Learning while editing.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {rows.map((c) => (
            <li key={c.course.id} className="space-y-1.5 rounded-xl border border-line p-2.5 text-[12.5px]">
              <span className="block font-bold">{c.course.title}</span>
              {c.directGrant?.reason && <span className="block text-[11px] text-ink-3">{c.directGrant.reason}</span>}
              {editing ? (
                <DirectGrantChip c={c} memberId={data.member.id} onChanged={onChanged} />
              ) : (
                <span className={cn("block text-[11px]", c.directGrant?.state === "expired" ? "text-danger" : "text-ink-3")}>
                  Valid till {fmtDate(c.directGrant?.validUntil)}
                  {c.directGrant?.state === "expired" ? " — ended" : ""}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- events */

function EventsView({ data }: { data: ViewAsData }) {
  if (data.events.length === 0) {
    return (
      <div className="card p-8 text-center">
        <Ticket className="mx-auto size-8 text-ink-3" />
        <p className="mt-2 text-sm font-semibold">No event registrations</p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-2">
      {data.events.map((e) => (
        <div key={e.orderId} className="card flex items-center gap-3 p-3">
          <div
            className="size-14 shrink-0 rounded-xl bg-card-2 bg-cover bg-center"
            style={e.coverUrl ? { backgroundImage: `url(${e.coverUrl})` } : undefined}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold">{e.title}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
              <span className="inline-flex items-center gap-1"><CalendarDays className="size-3" /> {e.startsAt ? new Date(e.startsAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Date to be announced"}</span>
              {e.city && <span className="inline-flex items-center gap-1"><MapPin className="size-3" /> {e.city}</span>}
              {e.mode && <span>{e.mode}</span>}
            </p>
          </div>
          <Pill tone={e.state === "confirmed" || e.state === "paid" ? "ok" : "muted"}>
            {e.state}{e.quantity > 1 ? ` ×${e.quantity}` : ""}
          </Pill>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------- access */

function AccessView({ data, editing, onChanged }: { data: ViewAsData; editing: boolean; onChanged: () => void }) {
  const a = data.access;
  const id = data.member.id;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="card p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Level</h3>
          <JourneyTag journey={a.level} />
        </div>
        {editing && <LevelEditor memberId={id} current={a.level} onChanged={onChanged} />}
      </div>

      <div className="card p-4">
        <h3 className="text-sm font-bold">Membership &amp; batch</h3>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-[12.5px]">
          <dt className="text-ink-3">Membership</dt>
          <dd className="font-semibold">{a.membershipName}</dd>
          <dt className="text-ink-3">Batch</dt>
          <dd className="font-semibold">
            {a.batch ? `${a.batch.code}${a.batch.name ? ` — ${a.batch.name}` : ""}` : "None"}
          </dd>
          <dt className="text-ink-3">LMS access valid till</dt>
          <dd className={cn("font-semibold", a.lmsAccessExpired && "text-danger")}>
            {fmtDate(a.lmsValidUntil)}{a.lmsAccessExpired ? " (ended)" : ""}
          </dd>
          {a.validitySource && (
            <>
              <dt className="text-ink-3">Date set from</dt>
              <dd className="font-semibold">{a.validitySource}</dd>
            </>
          )}
        </dl>
        {editing && (
          <div data-viewas-allow className="mt-3">
            <MemberMembershipPanel
              userId={id}
              onChanged={() => {
                void logViewAsEdit(id, "membership", {
                  tier: a.membershipTier,
                  batch: a.batch?.code ?? null,
                  lms_valid_until: a.lmsValidUntil,
                }, { changed_in: "membership panel — see the membership audit row for the new values" });
                onChanged();
              }}
            />
          </div>
        )}
      </div>

      <ProgrammesCard data={data} editing={editing} onChanged={onChanged} />
      <DirectGrantsCard data={data} editing={editing} onChanged={onChanged} />
    </div>
  );
}

function LevelEditor({ memberId, current, onChanged }: { memberId: string; current: JourneyKey; onChanged: () => void }) {
  const [target, setTarget] = useState<JourneyKey>(current);
  const [busy, setBusy] = useState(false);
  useEffect(() => setTarget(current), [current]);
  async function save() {
    setBusy(true);
    const r = await bulkUpdateMembers([memberId], { level: target }, { reason: "[Login as] Level changed" });
    setBusy(false);
    if (r.error) return toast(r.error, "danger");
    void logViewAsEdit(memberId, "level", { level: current }, { level: target });
    toast("Level updated", "success");
    onChanged();
  }
  return (
    <div data-viewas-allow className="mt-3 flex flex-wrap items-center gap-2">
      <select
        value={target}
        onChange={(e) => setTarget(e.target.value as JourneyKey)}
        className="input h-9 w-auto text-[13px]"
        aria-label="Level"
      >
        {JOURNEY_STAGES.map((s) => (
          <option key={s.key} value={s.key}>{s.code}</option>
        ))}
      </select>
      <button type="button" className={btn("primary", "sm")} disabled={busy || target === current} onClick={() => void save()}>
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Save level
      </button>
    </div>
  );
}

function ProgrammesCard({ data, editing, onChanged }: { data: ViewAsData; editing: boolean; onChanged: () => void }) {
  const id = data.member.id;
  const progs = data.access.programmes;
  const [all, setAll] = useState<{ id: string; name: string; active: boolean }[]>([]);
  const [pick, setPick] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) return;
    void fetchAccessGroupNames().then(setAll);
  }, [editing]);

  async function act(fn: () => Promise<{ error?: string }>, field: string, from: unknown, to: unknown, ok: string) {
    setBusy(true);
    const r = await fn();
    setBusy(false);
    if (r.error) return toast(r.error, "danger");
    void logViewAsEdit(id, field, from, to);
    toast(ok, "success");
    onChanged();
  }

  const available = all.filter((g) => g.active && !progs.some((p) => p.groupId === g.id));

  return (
    <div className="card p-4">
      <h3 className="text-sm font-bold">Special programmes</h3>
      {progs.length === 0 ? (
        <p className="mt-2 text-[12px] text-ink-3">Not in any programme.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {progs.map((p) => (
            <li key={p.groupId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-2.5 text-[12.5px]">
              <span className="min-w-0">
                <span className="font-bold">{p.name}</span>
                {!p.active && <span className="ml-1 text-[11px] text-ink-3">(programme switched off)</span>}
                <span className={cn("block text-[11px]", p.expired ? "text-danger" : "text-ink-3")}>
                  Valid till {fmtDate(p.validUntil)}{p.expired ? " — ended" : ""}
                </span>
              </span>
              {editing && (
                <span data-viewas-allow className="flex items-center gap-1.5">
                  <ProgrammeDate
                    disabled={busy}
                    onSet={(d) =>
                      void act(
                        () => setGroupValidity(p.groupId, [id], d ? { validUntil: d } : { clearValidity: true }),
                        `programme:${p.name}:valid_until`,
                        { valid_until: p.validUntil },
                        { valid_until: d || null },
                        "Programme date updated",
                      )
                    }
                  />
                  <button
                    type="button"
                    className={btn("outline", "sm")}
                    disabled={busy}
                    onClick={() =>
                      void act(
                        () => removeGroupMembers(p.groupId, [id]),
                        `programme:${p.name}`,
                        { member: true, valid_until: p.validUntil },
                        { member: false },
                        `Removed from ${p.name}`,
                      )
                    }
                  >
                    <Trash2 className="size-3.5" /> Remove
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <div data-viewas-allow className="mt-3 flex flex-wrap items-center gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className="input h-9 w-auto text-[13px]" aria-label="Programme">
            <option value="">Add to a programme…</option>
            {available.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="input h-9 w-auto text-[13px]" aria-label="Valid till (blank = programme default)" />
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !pick}
            onClick={() => {
              const g = all.find((x) => x.id === pick);
              void act(
                () => addGroupMembers(pick, [id], until ? { validUntil: until } : {}),
                `programme:${g?.name ?? pick}`,
                { member: false },
                { member: true, valid_until: until || "programme default" },
                `Added to ${g?.name ?? "programme"}`,
              ).then(() => {
                setPick("");
                setUntil("");
              });
            }}
          >
            Add
          </button>
        </div>
      )}
    </div>
  );
}

function ProgrammeDate({ disabled, onSet }: { disabled: boolean; onSet: (iso: string) => void }) {
  const [v, setV] = useState("");
  return (
    <>
      <input type="date" value={v} onChange={(e) => setV(e.target.value)} className="input h-8 w-auto text-[12px]" aria-label="New end date" />
      <button type="button" className={btn("soft", "sm")} disabled={disabled} onClick={() => onSet(v)} title={v ? "Set this end date" : "No end date"}>
        {v ? "Set date" : "No limit"}
      </button>
    </>
  );
}

/* ------------------------------------------------------------------- bits */

function Pill({ tone, children }: { tone: "ok" | "warn" | "muted"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold",
        tone === "ok" && "bg-success/10 text-success",
        tone === "warn" && "bg-warning/10 text-warning",
        tone === "muted" && "bg-card-2 text-ink-3",
      )}
    >
      {tone === "ok" && <BadgeCheck className="size-3" />}
      {children}
    </span>
  );
}

/* ----------------------------------------------------------- launcher button */

/** "Login as (view only)" — renders nothing unless the viewer holds users.view_as. */
export function ViewAsButton({
  userId,
  adminUser,
  courseId,
  className,
  label = "Login as (view only)",
  labelClassName,
  variant = "outline",
}: {
  labelClassName?: string;
  userId?: string | null;
  adminUser?: AdminUser | null;
  courseId?: string | null;
  className?: string;
  label?: string;
  variant?: "outline" | "soft" | "primary";
}) {
  const allowed = useViewAsCan("users.view_as");
  const [open, setOpen] = useState(false);
  if (!userId || !allowed) return null;
  return (
    <>
      <button
        type="button"
        className={cn(btn(variant, "sm"), "shrink-0 whitespace-nowrap", className)}
        onClick={() => setOpen(true)}
        title="View the app as this member (read-only)"
        aria-label="Login as — view the app as this member (read-only)"
      >
        <Eye className="size-3.5 shrink-0" />
        <span className={labelClassName}>{label}</span>
      </button>
      {open && <ViewAsScreen userId={userId} courseId={courseId} adminUser={adminUser} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Owner and super admin hold every permission (has_platform_permission short-circuits), so they
    pass here regardless of the cached permission list — which may predate the 0283 keys. Everyone
    else needs the key itself; the server checks again on every call. */
export function useViewAsCan(key: string): boolean {
  const { can, role } = useStaffAccess();
  if (role && (role.key === "platform_owner" || role.key === "super_admin")) return true;
  return can(key);
}
