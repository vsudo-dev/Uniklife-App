import { Tabs } from "expo-router";
import { GlassTabBar } from "@/components/glass-tab-bar";
import { MOBILE_TABS, type MobileTab } from "@/lib/mobile-config";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useSurfaces } from "@/lib/surfaces";

export default function TabLayout() {
  const { config } = useMobileConfig();
  const screens = config.screens;
  /* The Learning kill-switch (surface.learning) hides the tab too, not just
     the screens behind it. surfacesOf reads it with "absent reads as on", so
     a loading or offline launch keeps the tab. */
  const surfaces = useSurfaces();

  // Hide any tab the admin disabled. `href: null` drops it from the bar and
  // from navigation. Guarantee at least one tab (fall back to home) and land on
  // the first enabled tab so a disabled `home` never leaves a blank shell.
  const isOn = (tab: MobileTab) =>
    screens[tab] !== false && (tab !== "learning" || surfaces.learning);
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
       * Learning should not quit.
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
      {/* "Feed", because that is what the screen shows — Explore is its other
          half, on the capsule at the top. */}
      <Tabs.Screen name="home" options={{ title: "Feed", href: href("home") }} />
      {/* Learning took the Clubs slot. Clubs keeps its own route at
          /communities, reached from Explore and from every link already
          pointing there. */}
      <Tabs.Screen name="learning" options={{ title: "Learning", href: href("learning") }} />
      {/* This slot held Communities; it now holds the Business Directory —
          Communities is surface-gated off for now (see communities-hub.tsx
          and lib/surfaces.ts), and re-enabling it later is a flag flip, not
          a tab change. Same "clubs" key on purpose: it is the admin's
          remote-config toggle for this slot, and renaming it would orphan
          whatever value is already published — see mobile-config.ts's own
          note on this exact pattern. */}
      <Tabs.Screen name="clubs" options={{ title: "Directory", href: href("clubs") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", href: href("profile") }} />
    </Tabs>
  );
}
