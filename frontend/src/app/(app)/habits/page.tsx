import type { Metadata } from "next";
import { TrackerGate } from "@/lib/tracker/config";
import { TrackerTabs } from "@/components/tracker/tracker-tabs";
import { HabitTrackerScreen } from "@uniklife/tracker-ui-web";

export const metadata: Metadata = { title: "Tracker" };

export default function HabitsPage() {
  return (
    <TrackerGate>
      <TrackerTabs />
      <HabitTrackerScreen />
    </TrackerGate>
  );
}
