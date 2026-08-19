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
      /**
       * Back from a secondary tab returns to the primary tab instead of leaving
       * the app — the behaviour every Android user expects and the reason back on
       * Clubs should not quit.
       *
       * "initialRoute" rather than the bottom-tab default of "firstRoute": the
       * admin can disable tabs remotely, so the first DECLARED route may be hidden
       * while `initial` is the first ENABLED one. firstRoute would send back to a
       * tab with href:null and land on a blank shell.
       */
      backBehavior="initialRoute"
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
      {/* Clubs sits where Explore used to. Explore is now the left half of the
          Home capsule; communities earned the permanent slot. */}
      <Tabs.Screen name="clubs" options={{ title: "Clubs", href: href("clubs") }} />
      <Tabs.Screen name="create" options={{ title: "Create", href: href("create") }} />
      <Tabs.Screen name="messages" options={{ title: "Messages", href: href("messages") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", href: href("profile") }} />
    </Tabs>
  );
}
