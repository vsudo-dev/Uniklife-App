/**
 * The tracker on the phone: habits and the weekly program behind one header.
 *
 * Two tabs rather than two routes, because the member moves between "what do
 * I do today" and "how is the program going" constantly, and a push each way
 * would put a back stack between two halves of the same thing. Which tab is
 * open lives in the URL, so a deep link or a restored session reopens the one
 * you were reading.
 */

import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { TrackerGate } from "@/lib/tracker";
import { HabitTrackerScreen, ProgressScreen } from "@uniklife/tracker-ui-native";

const TABS = [
  { id: "habits", label: "Habits" },
  { id: "program", label: "Program" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function TrackerScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string; week?: string }>();
  const initial: TabId = params.tab === "program" ? "program" : "habits";
  const [tab, setTab] = useState<TabId>(initial);
  const week = Number(params.week);

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, paddingTop: glassHeaderHeight(insets.top, { tabs: true }) }}>
        <TrackerGate>
          {tab === "habits" ? (
            <HabitTrackerScreen />
          ) : (
            <ProgressScreen initialWeek={Number.isFinite(week) && week >= 1 ? week : undefined} />
          )}
        </TrackerGate>
      </View>

      <GlassHeader
        title="Tracker"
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
