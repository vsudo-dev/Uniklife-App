"use client";

import { useMyMembership } from "@/lib/my-membership";

/** Shown only to a member whose LMS access window has closed. Their lessons are hidden by the
    database (row-level rules), so without this the course just looks empty. */
export function AccessEndedNotice({ className }: { className?: string }) {
  const mine = useMyMembership();
  if (!mine?.expired || !mine.validUntil) return null;
  const day = new Date(mine.validUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <div role="status" className={`rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 ${className ?? ""}`}>
      <p className="text-[13px] font-bold text-ink">Your LMS access ended on {day}</p>
      <p className="mt-0.5 text-[12px] text-ink-2">
        Your lessons are paused. Email{" "}
        <a className="font-semibold text-brand underline" href="mailto:info@uniklife.com">
          info@uniklife.com
        </a>{" "}
        to renew or extend your access.
      </p>
    </div>
  );
}
