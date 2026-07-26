"use client";

/**
 * Android hardware back: the app-level policy, plus the hook screens use to claim
 * a press before navigation sees it.
 *
 * Before this, nothing in the app registered a BackHandler at all, so back was
 * whatever React Navigation did by default. On the Home tab that meant the app
 * closed instantly on a single press — no warning, no confirmation — which is how
 * a mis-aimed thumb loses a half-written reply.
 *
 * ── Ordering, which is the whole design ──────────────────────────────────────
 *
 * RN dispatches hardwareBackPress to subscribers in REVERSE registration order:
 * the most recently added handler runs first, and returning true stops the chain.
 * React Navigation registers its own handler when the navigator mounts, and the
 * navigator mounts *below* this provider — so React Navigation always runs before
 * anything registered here.
 *
 * That gives two distinct slots, and the two exports below deliberately sit in
 * different ones:
 *
 *   useBackIntercept  registers on the SCREEN's mount, which is later than the
 *                     navigator, so it runs BEFORE navigation and can stop a pop.
 *                     This is what lets back close a panel or clear a search query
 *                     instead of leaving the screen.
 *
 *   BackProvider      registers once at app mount, which is earlier than the
 *                     navigator, so it runs LAST — only reached when React
 *                     Navigation has declined the press because there is nothing
 *                     left to pop. That is exactly the "would have quit the app"
 *                     moment, and the only place the exit prompt belongs.
 *
 * An earlier version of this file routed interceptors through a context registry
 * owned by the provider. That was wrong: it put them in the provider's late slot,
 * so React Navigation had already popped the screen by the time they ran.
 *
 * iOS has no hardware back button, so none of this fires there.
 */

import { useCallback, useEffect, useMemo, useRef } from "react";
import { BackHandler, Platform, ToastAndroid } from "react-native";
import { router, usePathname } from "expo-router";
import { haptic } from "@/lib/haptics";
import { goBackFrom, isTabPath, tabHref, type BackOutcome } from "@/lib/navigation";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { MOBILE_TABS, type MobileTab } from "@/lib/mobile-config";

/** Return true to consume the press and stop the chain. */
export type BackInterceptor = () => boolean;

/** Window in which a second press exits. Matches the platform's own toast timing. */
const EXIT_WINDOW_MS = 2000;

/**
 * Last-resort back policy: the exit prompt.
 *
 * Only runs when React Navigation has nothing to pop. Steps 1 and 2 below are
 * safety nets — in normal operation the navigator handles both — kept so that a
 * navigator misconfiguration degrades to "goes Home" rather than "quits the app".
 */
export function BackProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { config } = useMobileConfig();

  // Live values for a handler that is installed once and never re-bound.
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  // The first tab the admin left enabled — home can be switched off remotely, and
  // "exit from Home" has to mean "exit from whichever tab is actually first".
  const primaryTab = useMemo<MobileTab>(() => {
    const screens = config.screens;
    return MOBILE_TABS.find((t) => screens[t] !== false) ?? "home";
  }, [config.screens]);
  const primaryRef = useRef(primaryTab);
  primaryRef.current = primaryTab;

  const lastPress = useRef(0);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const onBack = (): boolean => {
      // 1. Safety net: something to pop that the navigator did not take.
      if (router.canGoBack()) {
        router.back();
        return true;
      }

      // 2. Safety net: on a tab that is not the primary one, go there.
      const path = pathRef.current || "/";
      if (isTabPath(path) && path !== `/${primaryRef.current}`) {
        // navigate, not replace: replace rebuilds the route and discards that tab's
        // state (scroll position, loaded feed), the opposite of switching tabs.
        router.navigate(tabHref(primaryRef.current) as never);
        return true;
      }

      // 3. Double-tap to exit.
      const now = Date.now();
      if (now - lastPress.current < EXIT_WINDOW_MS) {
        lastPress.current = 0;
        BackHandler.exitApp();
        return true;
      }
      lastPress.current = now;
      haptic("selection");
      // Native toast rather than the in-app one: it outlives the app going away,
      // needs no layout work to clear the floating tab bar, and is the exact
      // affordance Android users already know from other apps.
      ToastAndroid.show("Press back again to exit", ToastAndroid.SHORT);
      return true;
    };

    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, []);

  return <>{children}</>;
}

/**
 * The primary tab, honouring remotely disabled tabs.
 *
 * Shared by the exit policy and by useGoBack so "up" and "exit" agree on which tab
 * is first — the admin can switch home off, and falling back to a hidden tab lands
 * the user on a blank shell.
 */
function usePrimaryTab(): MobileTab {
  const { config } = useMobileConfig();
  return useMemo(() => {
    const screens = config.screens;
    return MOBILE_TABS.find((t) => screens[t] !== false) ?? "home";
  }, [config.screens]);
}

/**
 * Bound back handler for the screen that calls it — the on-screen chevron.
 *
 * Pops history when there is any, otherwise goes to the route's declared parent.
 * Never a no-op, which is the whole point: the previous
 * `if (canGoBack()) router.back()` did nothing on every deep link.
 */
export function useGoBack(fallback?: string): () => BackOutcome {
  const pathname = usePathname();
  const primaryTab = usePrimaryTab();
  return useCallback(
    () => goBackFrom(pathname, { fallback, primaryTab: `/${primaryTab}` }),
    [pathname, fallback, primaryTab],
  );
}

/**
 * Claim the next back press while `enabled`, ahead of navigation.
 *
 * For anything dismissable that is not an RN Modal — an expanded filter row, a live
 * search query, an unsaved step in a wizard. Return true when the press was
 * consumed, false to let it fall through to navigation.
 *
 *   useBackIntercept(() => {
 *     if (!panelOpen) return false;
 *     setPanelOpen(false);
 *     return true;
 *   }, panelOpen);
 *
 * RN Modal already routes Android back to its own onRequestClose (the press goes to
 * the Dialog, not the Activity, so BackHandler never sees it) — the sheets in this
 * app get that for free and do not need this hook.
 */
export function useBackIntercept(handler: BackInterceptor, enabled = true): void {
  // Held in a ref so an inline arrow does not re-subscribe every render, which
  // would keep re-ordering this handler within the chain.
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    if (Platform.OS !== "android" || !enabled) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => ref.current());
    return () => sub.remove();
  }, [enabled]);
}
