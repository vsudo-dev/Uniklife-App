import { Tabs } from "expo-router";
import { GlassTabBar } from "@/components/glass-tab-bar";

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // content draws under floating glass bar
        tabBarStyle: { position: "absolute", backgroundColor: "transparent", borderTopWidth: 0, boxShadow: "none" },
        // labels still used by custom bar
        title: undefined,
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Home" }} />
      <Tabs.Screen name="explore" options={{ title: "Explore" }} />
      <Tabs.Screen name="create" options={{ title: "Create" }} />
      <Tabs.Screen name="messages" options={{ title: "Messages" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}
