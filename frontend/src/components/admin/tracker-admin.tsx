"use client";

/**
 * Admin → Tracker.
 *
 * One tab bar. The queue used to draw Weekly / Daily / Days off again inside
 * the page that had just drawn those same three tabs, so the control you had
 * pressed and the control that looked selected could disagree. The shell owns
 * the tab. The queue owns the cards.
 *
 * The tracker itself is a VKM member tool. This screen is the staff side of
 * that same programme: review, follow the cohort, edit the plan.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TrackerHost } from "@/lib/tracker/config";
import { ReviewQueue, ParticipantsList, ParticipantViewer, ProgramEditor } from "@uniklife/tracker-admin-web";

type Tab = "weekly" | "daily" | "exemptions" | "participants" | "program";

const TABS: Array<{ key: Tab; label: string; hint: string }> = [
  { key: "weekly", label: "Weekly proofs", hint: "Coached weeks waiting on you" },
  { key: "daily", label: "Daily proofs", hint: "Habit and day proof" },
  { key: "exemptions", label: "Days off", hint: "Streak protection requests" },
  { key: "participants", label: "Members", hint: "Who has started" },
  { key: "program", label: "Programme", hint: "Length, targets and the week plan" },
];

export function TrackerAdmin() {
  const router = useRouter();
  // Relative to wherever the tracker is mounted (Learning & Events → Tracker),
  // so switching its tabs does not bounce through the old /admin/tracker redirect.
  const pathname = usePathname();
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : "weekly";
  const user = params.get("user");
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];

  function go(next: Tab) {
    const q = new URLSearchParams(params.toString());
    q.set("tab", next);
    q.delete("user");
    router.replace(`${pathname}?${q.toString()}`);
  }

  function clearMember() {
    const q = new URLSearchParams(params.toString());
    q.delete("user");
    router.replace(`${pathname}?${q.toString()}`);
  }

  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-[13px] leading-5 text-ink-2">
        The VKM tracker. Members below VKM never see it. Here you review what they send, follow who has started, and edit the programme they are on.
      </p>

      <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Tracker admin">
        {TABS.map((t) => {
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => go(t.key)}
              className={
                on
                  ? "shrink-0 border-b-2 border-brand px-3 py-2 text-[13px] font-semibold text-brand"
                  : "shrink-0 border-b-2 border-transparent px-3 py-2 text-[13px] font-medium text-ink-2 hover:text-ink"
              }
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <p className="text-[12px] text-ink-3">{current.hint}</p>

      <TrackerHost>
        {tab === "program" ? (
          <ProgramEditor />
        ) : tab === "participants" ? (
          user ? (
            <div className="space-y-3">
              <button type="button" onClick={clearMember} className="text-[13px] font-semibold text-brand">
                ← All members
              </button>
              <ParticipantViewer userId={user} />
            </div>
          ) : (
            <ParticipantsList />
          )
        ) : (
          <ReviewQueue key={tab} scope={tab} />
        )}
      </TrackerHost>
    </div>
  );
}
