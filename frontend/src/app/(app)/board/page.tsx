import type { Metadata } from "next";
import { TrackerGate } from "@/lib/tracker/config";
import { TrackerTabs } from "@/components/tracker/tracker-tabs";
import { LeaderboardBoard } from "@uniklife/tracker-ui-web";

export const metadata: Metadata = { title: "Board" };

export default function BoardPage() {
  return (
    <TrackerGate>
      <TrackerTabs />
      <LeaderboardBoard />
    </TrackerGate>
  );
}
