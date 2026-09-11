"use client";

/**
 * Admin → Tracker. The module supplies the page bodies; this file is the
 * chrome and the tab state, which lives in the query string like every other
 * admin view so a link to a queue opens on that queue.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { TrackerHost } from "@/lib/tracker/config";
import { ReviewQueue, ParticipantsList, ParticipantViewer, ProgramEditor } from "@uniklife/tracker-admin-web";

type Tab = "weekly" | "daily" | "exemptions" | "participants" | "program";

const TABS: Array<{ key: Tab; label: string }> = [
  { key: "weekly", label: "Weekly proofs" },
  { key: "daily", label: "Daily proofs" },
  { key: "exemptions", label: "Days off" },
  { key: "participants", label: "Participants" },
  { key: "program", label: "Programme" },
];

export function TrackerAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab: Tab = TABS.some((t) => t.key === raw) ? (raw as Tab) : "weekly";
  const user = params.get("user");

  function go(next: Tab) {
    const q = new URLSearchParams(params.toString());
    q.set("tab", next);
    q.delete("user");
    router.replace(`/admin/tracker?${q.toString()}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => go(t.key)}
            className={
              tab === t.key
                ? "rounded-full bg-brand px-3 py-1.5 text-sm font-medium text-white"
                : "rounded-full border border-line px-3 py-1.5 text-sm text-ink-2 hover:bg-card-2"
            }
          >
            {t.label}
          </button>
        ))}
      </div>

      <TrackerHost>
        {tab === "program" ? (
          <ProgramEditor />
        ) : tab === "participants" ? (
          user ? <ParticipantViewer userId={user} /> : <ParticipantsList />
        ) : (
          <ReviewQueue initialScope={tab} />
        )}
      </TrackerHost>
    </div>
  );
}
