"use client";

/* The week is URL state, per the project's url-state rule: a shared /progress
   link opens the week the sender was reading. */

import { useSearchParams } from "next/navigation";
import { TrackerGate } from "@/lib/tracker/config";
import { TrackerTabs } from "@/components/tracker/tracker-tabs";
import { ProgressScreen } from "@uniklife/tracker-ui-web";

export function ProgressPageBody() {
  const params = useSearchParams();
  const raw = Number(params.get("week"));
  const week = Number.isFinite(raw) && raw >= 1 ? raw : undefined;
  return (
    <TrackerGate>
      <TrackerTabs />
      <ProgressScreen initialWeek={week} />
    </TrackerGate>
  );
}
