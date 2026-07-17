import type { Metadata } from "next";
import { AnalyticsScreen } from "@/components/analytics/analytics-screen";

export const metadata: Metadata = {
  title: "Analytics",
  description:
    "Live views, engagement, network and catalogue metrics for your Unikbiz account — real activity only.",
};

export default function AnalyticsPage() {
  return <AnalyticsScreen />;
}
