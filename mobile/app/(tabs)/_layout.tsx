import { Tabs } from "expo-router";
import { GlassTabBar } from "@/components/glass-tab-bar";
import { MOBILE_TABS, type MobileTab } from "@/lib/mobile-config";
import { useMobileConfig } from "@/providers/mobile-config-provider";

export default function TabLayout() {
  const { config } = useMobileConfig();
  const screens = config.screens;

  // Hide any tab the admin disabled. `href: null` drops it from the bar and
  // from navigation. Guarantee at least one tab (fall back to home) and land on
  // the first enabled tab so a disabled `home` never leaves a blank shell.
  const isOn = (tab: MobileTab) => screens[tab] !== false;
  const anyOn = MOBILE_TABS.some(isOn);
  const enabled = (tab: MobileTab) => (anyOn ? isOn(tab) : tab === "home");
  const initial = MOBILE_TABS.find(enabled) ?? "home";

  const href = (tab: MobileTab) => (enabled(tab) ? undefined : null);

  return (
    <Tabs
      initialRouteName={initial}
      tabBar={(props) => <GlassTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        // content draws under floating glass bar
        tabBarStyle: { position: "absolute", backgroundColor: "transparent", borderTopWidth: 0, boxShadow: "none" },
        // Transparent scene so the themed Stack background shows through — no
        // white flash behind tab switches / swipe-paging in dark mode.
        sceneStyle: { backgroundColor: "transparent" },
        // labels still used by custom bar
        title: undefined,
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Home", href: href("home") }} />
      <Tabs.Screen name="explore" options={{ title: "Explore", href: href("explore") }} />
      <Tabs.Screen name="create" options={{ title: "Create", href: href("create") }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", href: href("messages") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", href: href("profile") }} />
    </Tabs>
  );
}
