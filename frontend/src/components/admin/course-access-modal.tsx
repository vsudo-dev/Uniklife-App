"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  Layers,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  type AdminCourseAccessItem,
  fetchAdminCoursesCatalogue,
  grantCourseAccess,
  revokeCourseAccess,
} from "@/lib/lms-access";
import type { AdminUser } from "./data";
import {
  JOURNEY_STAGES,
  describeAudience,
  journeyStage,
  type JourneyKey,
} from "@/lib/uniklife";

export interface CourseAccessModalProps {
  open: boolean;
  onClose: () => void;
  targetUsers: AdminUser[];
  onDone?: () => void;
}

export function CourseAccessModal({
  open,
  onClose,
  targetUsers,
  onDone,
}: CourseAccessModalProps) {
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<AdminCourseAccessItem[]>([]);
  const [enrolledMap, setEnrolledMap] = useState<Map<string, string>>(new Map());

  // Search & filter state
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<"all" | JourneyKey>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusTab, setStatusTab] = useState<"all" | "enrolled" | "available">("all");

  // Selection states
  // In single user mode: selectedIds tracks the desired active course IDs for this user
  // In bulk mode: selectedIds tracks which courses to grant or revoke across the selected members
  const [selectedCourseIds, setSelectedCourseIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const isSingle = targetUsers.length === 1;
  const singleUser = isSingle ? targetUsers[0] : null;

  // Load course catalogue and initial enrollments
  const loadData = useCallback(async () => {
    if (!open || targetUsers.length === 0) return;
    setLoading(true);
    try {
      const uid = isSingle ? singleUser?.id : undefined;
      const { courses: cList, enrolledMap: eMap } = await fetchAdminCoursesCatalogue(uid);
      setCourses(cList);
      setEnrolledMap(eMap);

      if (isSingle) {
        // Pre-select all courses currently enrolled
        setSelectedCourseIds(new Set(eMap.keys()));
      } else {
        // In bulk mode, start with an empty selection
        setSelectedCourseIds(new Set());
      }
    } catch (e) {
      toast((e as Error).message || "Failed to load courses", "danger");
    } finally {
      setLoading(false);
    }
  }, [open, targetUsers.length, isSingle, singleUser?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Unique categories for filter dropdown
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.category) set.add(c.category);
    }
    return Array.from(set).sort();
  }, [courses]);

  // Filtered course list
  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      if (q) {
        const matches =
          c.title.toLowerCase().includes(q) ||
          c.mentorName.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q);
        if (!matches) return false;
      }
      /* "Which courses would a SIP member see?" is the question an admin
         granting access actually has, so the filter matches the audience
         rather than comparing a single stored value. An open course matches
         every level, because it genuinely is open to every level. */
      if (levelFilter !== "all" && !(c.audience.all || c.audience.levels.includes(levelFilter))) {
        return false;
      }
      if (categoryFilter !== "all" && c.category !== categoryFilter) {
        return false;
      }
      if (isSingle) {
        const isEnrolled = enrolledMap.has(c.id);
        if (statusTab === "enrolled" && !isEnrolled) return false;
        if (statusTab === "available" && isEnrolled) return false;
      }
      return true;
    });
  }, [courses, search, levelFilter, categoryFilter, statusTab, isSingle, enrolledMap]);

  // Toggle selection for a single course
  const toggleCourse = (courseId: string) => {
    setSelectedCourseIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  };

  // Select / Deselect all visible
  const selectAllFiltered = () => {
    setSelectedCourseIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredCourses) {
        next.add(c.id);
      }
      return next;
    });
  };

  const deselectAllFiltered = () => {
    setSelectedCourseIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredCourses) {
        next.delete(c.id);
      }
      return next;
    });
  };

  // 1-Click single user actions
  const handleSingleSave = async () => {
    if (!singleUser?.id) return;
    setSaving(true);
    try {
      const currentEnrolled = new Set(enrolledMap.keys());
      const desired = selectedCourseIds;

      // To grant: in desired but not in currentEnrolled
      const toGrant = Array.from(desired).filter((id) => !currentEnrolled.has(id));
      // To revoke: in currentEnrolled but not in desired
      const toRevoke = Array.from(currentEnrolled).filter((id) => !desired.has(id));

      if (toGrant.length === 0 && toRevoke.length === 0) {
        toast("No changes to apply", "info");
        onClose();
        return;
      }

      if (toGrant.length > 0) {
        const res = await grantCourseAccess([singleUser.id], toGrant, "Admin single grant");
        if (!res.ok) throw new Error(res.error || "Failed to grant course access");
      }

      if (toRevoke.length > 0) {
        const res = await revokeCourseAccess([singleUser.id], toRevoke, "Admin single revoke");
        if (!res.ok) throw new Error(res.error || "Failed to revoke course access");
      }

      toast(
        `Updated course access: +${toGrant.length} granted, -${toRevoke.length} revoked`,
        "success",
      );
      onDone?.();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Failed to update access", "danger");
    } finally {
      setSaving(false);
    }
  };

  // Bulk Grant Action
  const handleBulkGrant = async () => {
    const uids = targetUsers.map((u) => u.id).filter((id): id is string => Boolean(id));
    const cids = Array.from(selectedCourseIds);

    if (uids.length === 0 || cids.length === 0) {
      toast("Select at least one course to grant", "danger");
      return;
    }

    setSaving(true);
    try {
      const res = await grantCourseAccess(
        uids,
        cids,
        `Bulk grant to ${uids.length} users across ${cids.length} courses`,
      );
      if (!res.ok) throw new Error(res.error || "Bulk grant failed");

      toast(
        `Successfully granted ${cids.length} course(s) to ${uids.length} member(s)`,
        "success",
      );
      onDone?.();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Bulk grant failed", "danger");
    } finally {
      setSaving(false);
    }
  };

  // Bulk Revoke Action
  const handleBulkRevoke = async () => {
    const uids = targetUsers.map((u) => u.id).filter((id): id is string => Boolean(id));
    const cids = Array.from(selectedCourseIds);

    if (uids.length === 0 || cids.length === 0) {
      toast("Select at least one course to revoke", "danger");
      return;
    }

    setSaving(true);
    try {
      const res = await revokeCourseAccess(
        uids,
        cids,
        `Bulk revoke from ${uids.length} users across ${cids.length} courses`,
      );
      if (!res.ok) throw new Error(res.error || "Bulk revoke failed");

      toast(
        `Revoked access to ${cids.length} course(s) for ${uids.length} member(s)`,
        "success",
      );
      onDone?.();
      onClose();
    } catch (e) {
      toast((e as Error).message || "Bulk revoke failed", "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="max-w-3xl overflow-hidden p-0"
    >
      {/* Header */}
      <div className="border-b border-line bg-card-2/40 px-6 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand dark:bg-brand/20">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] font-bold tracking-tight text-ink">
                  {isSingle ? "LMS Course Access" : "Bulk LMS Course Access"}
                </h2>
                <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-bold text-brand">
                  {isSingle ? "Individual Override" : `${targetUsers.length} Members`}
                </span>
              </div>
              <p className="text-[12px] text-ink-3">
                {isSingle
                  ? `Assign or remove course enrollments for ${singleUser?.name || "this user"}`
                  : `Assign or remove course enrollments in batch across ${targetUsers.length} selected members`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-ink-3 hover:bg-card hover:text-ink"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Member Preview Banner */}
        {isSingle && singleUser ? (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-card px-3.5 py-2">
            <Avatar name={singleUser.name} src={singleUser.avatarUrl} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-ink">
                {singleUser.name}{" "}
                <span className="font-normal text-ink-3">({singleUser.email || "No email"})</span>
              </p>
              <div className="flex items-center gap-2 text-[11px] text-ink-3">
                <span>
                  Level:{" "}
                  <b className="text-ink-2">
                    {journeyStage(singleUser.uniklifeJourney ?? null)?.code ?? "BOSS"}
                  </b>
                </span>
                <span>·</span>
                <span>District: <b className="text-ink-2">{singleUser.district || singleUser.city || "—"}</b></span>
                <span>·</span>
                <span>Current Courses: <b className="text-brand">{enrolledMap.size}</b></span>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3 rounded-xl border border-line bg-card p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-ink-3">Selected members:</span>
              {targetUsers.slice(0, 6).map((u) => (
                <span
                  key={u.id || u.email}
                  className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-0.5 text-[11px] font-medium text-ink-2"
                >
                  <Avatar name={u.name} src={u.avatarUrl} size={14} />
                  {u.name}
                </span>
              ))}
              {targetUsers.length > 6 && (
                <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10.5px] font-bold text-brand">
                  +{targetUsers.length - 6} more
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="space-y-2 border-b border-line bg-card px-6 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
            <input
              className="input input-search-sm w-full pl-8.5 text-[12.5px]"
              placeholder="Search courses by title, instructor, category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3 hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Category Dropdown */}
          {categories.length > 0 && (
            <select
              className="input text-[12px] sm:w-44"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All Categories ({categories.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 font-bold text-ink-3">Level:</span>
            {(["all", ...JOURNEY_STAGES.map((st) => st.key)] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevelFilter(lv as "all" | JourneyKey)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-bold transition",
                  levelFilter === lv
                    ? "bg-ink text-card"
                    : "bg-card-2 text-ink-3 hover:bg-card-2/80 hover:text-ink",
                )}
              >
                {lv === "all" ? "Any level" : journeyStage(lv as JourneyKey)?.code}
              </button>
            ))}
          </div>

          {isSingle && (
            <div className="flex items-center gap-1">
              <span className="mr-1 font-bold text-ink-3">Status:</span>
              <button
                type="button"
                onClick={() => setStatusTab("all")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-bold transition",
                  statusTab === "all"
                    ? "bg-brand text-white"
                    : "bg-card-2 text-ink-3 hover:text-ink",
                )}
              >
                All ({courses.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusTab("enrolled")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-bold transition",
                  statusTab === "enrolled"
                    ? "bg-success text-white"
                    : "bg-card-2 text-ink-3 hover:text-ink",
                )}
              >
                Enrolled ({enrolledMap.size})
              </button>
              <button
                type="button"
                onClick={() => setStatusTab("available")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 font-bold transition",
                  statusTab === "available"
                    ? "bg-ink text-card"
                    : "bg-card-2 text-ink-3 hover:text-ink",
                )}
              >
                Available ({courses.length - enrolledMap.size})
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Select All Quick Controls Bar */}
      <div className="flex items-center justify-between border-b border-line bg-card-2/20 px-6 py-2 text-[11.5px]">
        <div className="flex items-center gap-2 text-ink-3">
          <span>
            Showing <b className="text-ink">{filteredCourses.length}</b> of {courses.length} courses
          </span>
          <span>·</span>
          <span>
            Selected: <b className="text-brand">{selectedCourseIds.size}</b>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={selectAllFiltered}
            className="font-bold text-brand hover:underline"
          >
            Select All Shown
          </button>
          <span className="text-line">|</span>
          <button
            type="button"
            onClick={deselectAllFiltered}
            className="font-medium text-ink-3 hover:text-ink"
          >
            Clear Selection
          </button>
        </div>
      </div>

      {/* Course List Scroll Area */}
      <div className="max-h-[380px] overflow-y-auto px-6 py-3 divide-y divide-line/60">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Loader2 className="size-6 animate-spin text-brand" />
            <p className="mt-2 text-[13px] text-ink-3">Loading LMS curriculum catalogue…</p>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-ink-3">
            No courses match the selected filters or search criteria.
          </div>
        ) : (
          filteredCourses.map((c) => {
            const isChecked = selectedCourseIds.has(c.id);
            const isEnrolledAlready = enrolledMap.has(c.id);
            const enrolledAt = enrolledMap.get(c.id);

            return (
              <label
                key={c.id}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3.5 py-3 transition hover:bg-card-2/50 rounded-xl px-2.5 -mx-2.5",
                  isChecked && "bg-brand/5 dark:bg-brand/10",
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCourse(c.id)}
                    className="size-4.5 rounded border-line text-brand focus:ring-brand"
                  />
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-card-2 border border-line text-ink-2">
                    <BookOpen className="size-5 text-brand" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="truncate text-[13px] font-bold text-ink">{c.title}</p>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.2 text-[9.5px] font-extrabold uppercase",
                          c.audience.all
                            ? "bg-ink-3/15 text-ink-3"
                            : c.audience.levels.length === 0
                              ? "bg-danger/15 text-danger"
                              : "bg-blue-500/15 text-blue-600 dark:text-blue-400",
                        )}
                      >
                        {describeAudience(c.audience)}
                      </span>
                      {c.status === "draft" && (
                        <span className="rounded bg-warning/15 px-1 py-0.2 text-[9px] font-bold text-warning">
                          Draft
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-ink-3 mt-0.5">
                      <span>{c.mentorName}</span>
                      <span>·</span>
                      <span className="rounded bg-card-2 px-1.5 py-0.2 text-[10px] font-semibold text-ink-2">
                        {c.category}
                      </span>
                      {c.duration && (
                        <>
                          <span>·</span>
                          <span className="flex items-center gap-0.5">
                            <Clock className="size-3 text-ink-3" />
                            {c.duration}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right badge / indicator */}
                <div className="shrink-0 text-right">
                  {isSingle && isEnrolledAlready ? (
                    <div className="flex flex-col items-end">
                      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-bold text-success">
                        <CheckCircle2 className="size-3" />
                        Enrolled
                      </span>
                      {enrolledAt && (
                        <span className="text-[10px] text-ink-3 mt-0.5">
                          Since {new Date(enrolledAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                      )}
                    </div>
                  ) : isChecked ? (
                    <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                      Selected
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-ink-3">Not selected</span>
                  )}
                </div>
              </label>
            );
          })
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between border-t border-line bg-card-2/40 px-6 py-4">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={btn("ghost", "md")}
        >
          Cancel
        </button>

        <div className="flex items-center gap-2">
          {isSingle ? (
            <button
              type="button"
              onClick={handleSingleSave}
              disabled={saving}
              className={cn(btn("primary", "md"), "font-bold shadow-soft")}
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Save Access Permissions
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleBulkRevoke}
                disabled={saving || selectedCourseIds.size === 0}
                className={cn(btn("soft", "md"), "text-danger hover:bg-danger/10 font-bold")}
              >
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Ban className="size-4" />}
                Revoke Selected ({selectedCourseIds.size})
              </button>
              <button
                type="button"
                onClick={handleBulkGrant}
                disabled={saving || selectedCourseIds.size === 0}
                className={cn(btn("primary", "md"), "font-bold shadow-soft")}
              >
                {saving ? <Loader2 className="size-4 animate-spin" /> : <UserCheck className="size-4" />}
                Grant Selected ({selectedCourseIds.size})
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
