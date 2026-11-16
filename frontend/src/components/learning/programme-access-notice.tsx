"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { groupAccessFor, useMyGroups } from "@/lib/special-programmes";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Special programme (migration 0280) notices on a course page.
    • A member: "Your access to <course> ends on …" within 30 days, "ended on …" after.
    • Staff: "Only visible to: <programmes>", since they see every course.
    Nothing for an ordinary course. The database already hides special courses from everyone else. */
export function ProgrammeAccessNotice({ course, className }: { course: { title: string; audienceGroups?: string[] }; className?: string }) {
  const mine = useMyGroups();
  const [staffNames, setStaffNames] = useState<string[] | null>(null);
  const special = (course.audienceGroups?.length ?? 0) > 0;
  const key = (course.audienceGroups ?? []).join(",");

  useEffect(() => {
    if (!special || !supabase) return;
    let live = true;
    void (async () => {
      const { data: staff } = await supabase!.rpc("is_platform_staff");
      if (staff !== true || !live) return;
      const { data } = await supabase!.from("access_groups").select("name").in("id", key.split(","));
      if (live) setStaffNames(((data ?? []) as { name: string }[]).map((g) => g.name));
    })();
    return () => {
      live = false;
    };
  }, [special, key]);

  if (!special) return null;

  if (staffNames) {
    return (
      <div role="note" className={`rounded-2xl border border-brand/30 bg-brand/5 px-4 py-2.5 text-[12.5px] text-ink-2 ${className ?? ""}`}>
        <b className="text-ink">Special programme.</b> Only visible to: {staffNames.length ? staffNames.join(", ") : "the selected programmes"} (and staff).
      </div>
    );
  }

  const access = groupAccessFor(course, mine);
  if (!access?.validUntil) return null;
  const ms = new Date(access.validUntil).getTime() - Date.now();
  if (!access.expired && ms > 30 * 864e5) return null;
  return (
    <div role="status" className={`rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 ${className ?? ""}`}>
      <p className="text-[13px] font-bold text-ink">
        Your access to {course.title} {access.expired ? "ended" : "ends"} on {day(access.validUntil)}
      </p>
      <p className="mt-0.5 text-[12px] text-ink-2">
        {access.expired ? "Its lessons are paused. " : ""}Email{" "}
        <a className="font-semibold text-brand underline" href="mailto:info@uniklife.com">
          info@uniklife.com
        </a>{" "}
        to renew or extend it.
      </p>
    </div>
  );
}

/** "Special programme" chip for course cards. */
export function SpecialProgrammeBadge({ course }: { course: { audienceGroups?: string[] } }) {
  if (!course.audienceGroups?.length) return null;
  return <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold text-brand">Special programme</span>;
}
