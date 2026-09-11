/**
 * The tracker on the phone: Today, the 90-day road, the coached program and
 * the cohort board behind one header.
 *
 * Four tabs rather than four routes, because the member moves between "what do
 * I do today", "how is the program going" and "where do I stand" constantly,
 * and a push each way would put a back stack between parts of the same thing.
 * Which tab is open lives in the URL, so a deep link or a restored session
 * reopens the one you were reading.
 */

import { useEffect, useState } from "react";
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

function tabFromParam(raw: string | undefined): TabId {
  if (raw === "program" || raw === "path" || raw === "board") return raw;
  return "habits";
}

export default function TrackerScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string; week?: string; day?: string }>();
  const [tab, setTab] = useState<TabId>(tabFromParam(params.tab));
  const week = Number(params.week);
  const [day, setDay] = useState<number | null>(() => {
    const n = Number(params.day);
    return Number.isFinite(n) && n >= 1 ? n : null;
  });

  useEffect(() => { setTab(tabFromParam(params.tab)); }, [params.tab]);
  useEffect(() => {
    const n = Number(params.day);
    setDay(Number.isInteger(n) && n >= 1 ? n : null);
  }, [params.day]);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingTop: glassHeaderHeight(insets.top, { tabs: true }) }}>
        <TrackerGate>
          {tab === "habits" ? (
            <HabitTrackerScreen day={day} onDayChange={(next) => {
              setDay(next);
              router.setParams({ day: next === null ? undefined : String(next) });
            }} />
          ) : tab === "path" ? (
            <PathScreen
              onPickDay={(d) => {
                setDay(d);
                setTab("habits");
                router.setParams({ tab: "habits", day: String(d) });
              }}
            />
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
        onTabChange={(id) => {
          setTab(id);
          router.setParams({ tab: id });
        }}
      />
    </View>
  );
}
