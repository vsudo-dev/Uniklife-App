import type { Metadata } from "next";
import { GrowthScreen } from "@/components/growth/growth-screen";

/* The old title promised gifts and an invite leaderboard, neither of which this
   page has ever shown since the affiliate programme replaced it. */
export const metadata: Metadata = {
  title: "Partner programme",
  description:
    "Promote courses, events, cohorts and memberships — see what each offer pays, share your link, and track earnings and payouts.",
};

export default function ReferPage() {
  return <GrowthScreen />;
}
