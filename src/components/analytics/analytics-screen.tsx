"use client";

import { UserAnalyticsDashboard } from "@/components/analytics/user-analytics-dashboard";

/**
 * Full-page analytics — real traffic, engagement, network stats, and analyst notes.
 * Profile → Analytics uses the compact version of the same engine.
 * No mock or sample metrics.
 */
export function AnalyticsScreen() {
  return (
    <div className="mx-auto max-w-5xl space-y-1">
      <UserAnalyticsDashboard />
    </div>
  );
}
