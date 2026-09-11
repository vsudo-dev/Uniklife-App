/**
 * The tracker on the phone: Today, the 90-day road, the coached program and
 * the cohort board behind one header.
 *
 * Four tabs rather than four routes, because the member moves between "what do
 * I do today", "how is the program going" and "where do I stand" constantly,
 * and a push each way would put a back stack between parts of the same thing.
 * Which tab is open lives in the URL, so a deep link or a restored session
 * reopens the one you were reading.
 *
 * THE URL IS THE STATE, NOT A COPY OF IT
 *
 * The tab and the day used to be React state, written to the URL on change
 * and then read back from the URL by an effect. Two owners of one value is a
 * race: tap "90 days", the state says path, the params still say board for a
 * render, the effect runs and sets the state back to board — and the tracker
 * is "always showing the same ranks page". Now the params are the only source
 * and every tap is a `setParams`; the screen reads what it is told.
 */

import { useCallback } from "react";
import { View } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { TrackerGate } from "@/lib/tracker";
import { HabitTrackerScreen, LeaderboardScreen, PathScreen, ProgressScreen } from "@uniklife/tracker-ui-native";

const TABS = [
  { id: "habits", label: "Today" },
  { id: "path", label: "90 days" },
  { id: "program", label: "Program" },
  { id: "board", label: "Ranks" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const SUBTITLES: Record<TabId, string> = {
  habits: "Daily habits",
  path: "The 90-day road",
  program: "Weekly build tasks",
  board: "Cohort ranks",
};

/** expo-router hands back string | string[]; only a single known id counts. */
function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function tabFromParam(raw: string | string[] | undefined): TabId {
  const v = one(raw);
  if (v === "program" || v === "path" || v === "board") return v;
  return "habits";
}

function dayFromParam(raw: string | string[] | undefined): number | null {
  const n = Number(one(raw));
  return Number.isInteger(n) && n >= 1 ? n : null;
}

export default function TrackerScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string; week?: string; day?: string }>();
  const tab = tabFromParam(params.tab);
  const day = dayFromParam(params.day);
  const week = Number(one(params.week));

  const setDay = useCallback((next: number | null) => {
    router.setParams({ day: next === null ? undefined : String(next) });
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingTop: glassHeaderHeight(insets.top, { tabs: true }) }}>
        <TrackerGate>
          {tab === "habits" ? (
            <HabitTrackerScreen day={day} onDayChange={setDay} />
          ) : tab === "path" ? (
            <PathScreen onPickDay={(d) => router.setParams({ tab: "habits", day: String(d) })} />
          ) : tab === "board" ? (
            <LeaderboardScreen />
          ) : (
            <ProgressScreen initialWeek={Number.isFinite(week) && week >= 1 ? week : undefined} />
          )}
        </TrackerGate>
      </View>

      <GlassHeader
        title="Tracker"
        subtitle={SUBTITLES[tab]}
        back
        tabs={TABS}
        activeTab={tab}
        onTabChange={(id) => router.setParams({ tab: id })}
      />
    </View>
  );
}
