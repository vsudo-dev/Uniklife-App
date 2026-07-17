import type { Metadata } from "next";
import { GrowthScreen } from "@/components/growth/growth-screen";

export const metadata: Metadata = {
  title: "Invite & earn",
  description:
    "Invite business owners — track signups, activations, cash & gifts, and climb the invite leaderboard.",
};

export default function ReferPage() {
  return <GrowthScreen />;
}
