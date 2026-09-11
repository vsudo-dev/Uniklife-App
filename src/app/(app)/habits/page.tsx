import type { Metadata } from "next";
import { TrackerGate } from "@/lib/tracker/config";
import { HabitTrackerScreen } from "@uniklife/tracker-ui-web";

export const metadata: Metadata = { title: "Tracker" };

export default function HabitsPage() {
  return (
    <TrackerGate>
      <HabitTrackerScreen />
    </TrackerGate>
  );
}
