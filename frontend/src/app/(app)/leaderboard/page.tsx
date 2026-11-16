import type { Metadata } from "next";
import { LeaderboardScreen } from "@/components/leaderboard/leaderboard-screen";

export const metadata: Metadata = {
  title: "Leaderboard",
  description:
    "Business reputation rankings — fans, trust and real contribution across the Uniklife ecosystem.",
};

export default function LeaderboardPage() {
  return <LeaderboardScreen />;
}
