import "react-native-gesture-handler";
import { useEffect } from "react";
import { Stack } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import * as ScreenOrientation from "expo-screen-orientation";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { FeedbackProvider } from "@/providers/feedback-provider";
import { LocaleProvider } from "@/providers/locale-provider";
import { MobileConfigProvider } from "@/providers/mobile-config-provider";
import { NotificationsProvider } from "@/providers/notifications-provider";
import { SessionProvider } from "@/providers/session-provider";
import { ThemeProvider, useTheme } from "@/providers/theme-provider";
import { THEME_CHROME } from "@/lib/theme";
import { BackProvider } from "@/providers/back-provider";
import { SearchProvider } from "@/providers/search-provider";
import { AppGate } from "@/components/app-gate";
import { DeviceLimitGate } from "@/components/device-limit-gate";
import { FirstPasswordGate } from "@/components/first-password-gate";
import { StatusBarOverlay } from "@/components/system/status-bar-overlay";
import { SystemUIProvider, useSystemUI } from "@/providers/system-ui-provider";
import { PlayerProvider } from "@/providers/player-provider";
import { RootOverlayHost } from "@/components/ui/root-overlay";
import { LmsMiniPlayer } from "@/components/lms-mini-player";

function ThemedShell() {
  const { colors, isDark } = useTheme();
  const chrome = isDark ? THEME_CHROME.dark : THEME_CHROME.light;
  // Icon colour comes from the provider so there is exactly one rule for it.
  const { barStyle } = useSystemUI();

  return (
    <>
      {/**
       * Transparent, and nothing else.
       *
       * No backgroundColor: under edge-to-edge (the Android theme already sets
       * statusBarColor and navigationBarColor to transparent) a background here
       * would paint the very band this work removes. `style` is the icon colour
       * only, and it follows the theme rather than being hardcoded, so a switch
       * to dark mode flips the icons with it.
       *
       * No `translucent` prop either: expo-status-bar dropped it in SDK 54 when
       * edge-to-edge became the Android default, so translucency is now implied
       * and passing it is a type error.
       */}
      <StatusBar style={barStyle} />
      <AppGate>
        <DeviceLimitGate>
        <FirstPasswordGate>
        <Stack
          screenOptions={{
            headerShown: false,
            /**
             * Directional, not "fade".
             *
             * A cross-fade gives no sense of direction, so forward and back look
             * identical and the app reads as a set of unrelated screens. Sliding in
             * from the right on push and back out to the right on pop is the cue
             * that makes back feel like back — and it is what makes the edge swipe
             * below legible, because the gesture now moves the screen the same way
             * the animation does.
             */
            animation: "slide_from_right",
            /**
             * Swipe from the left edge to go back, on Android too.
             *
             * Cheapest big win here: it is the gesture people already use, and it
             * means back does not depend on aiming at a 24px chevron or on the
             * system nav bar being visible.
             */
            gestureEnabled: true,
            gestureDirection: "horizontal",
            contentStyle: { backgroundColor: chrome.background },
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
        </FirstPasswordGate>
        </DeviceLimitGate>
      </AppGate>
      <LmsMiniPlayer />
      {/* A transparent gradient over the status bar — nothing more. The chrome
          itself is back to the version that looked right; this only keeps the
          clock legible when a photo scrolls under it. */}
      <StatusBarOverlay />
    </>
  );
}

/**
 * Shown instead of a blank screen when something below throws.
 *
 * Expo Router renders this in place of the segment that failed. At the root it
 * covers the whole app, which is the point: without it, a throw anywhere unwinds
 * the tree and leaves only the root background — a plain white or black
 * rectangle with no indication that anything went wrong, let alone what.
 *
 * Uses nothing but React Native primitives and literal colours on purpose. A
 * boundary built from the app's theme, icons or stylesheet helpers can fail for
 * the very reason it is being rendered, and then there is nothing to report with.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  return (
    <View style={eb.root}>
      <Text style={eb.title}>Something went wrong</Text>
      <Text style={eb.message} selectable>
        {__DEV__
          ? error?.message || "An unexpected error occurred."
          : "This screen hit a problem. Try again — if it keeps happening, restart the app."}
      </Text>
      {__DEV__ && error?.stack ? (
        <ScrollView style={eb.stackBox} contentContainerStyle={{ padding: 12 }}>
          <Text style={eb.stack} selectable>
            {error.stack}
          </Text>
        </ScrollView>
      ) : null}
      <Pressable onPress={() => void retry()} style={eb.button}>
        <Text style={eb.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const eb = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000", padding: 24, justifyContent: "center" },
  title: { color: "#E7E9EA", fontSize: 20, fontWeight: "700", marginBottom: 8 },
  message: { color: "#8B98A5", fontSize: 14, lineHeight: 20, marginBottom: 16 },
  stackBox: {
    maxHeight: 260,
    backgroundColor: "#16181C",
    borderRadius: 12,
    marginBottom: 20,
  },
  stack: { color: "#868B90", fontSize: 11, lineHeight: 16, fontFamily: "monospace" },
  button: {
    alignSelf: "flex-start",
    backgroundColor: "#1D9BF0",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});

export default function RootLayout() {
  /**
   * The four faces the type system is built on: Regular and Medium for body and
   * rows, SemiBold for titles, Bold for display figures and primary CTAs. Real
   * files rather than synthesised weights — see fontFor in lib/design.
   *
   * Deliberately not gated behind a loading screen. useFonts reports false on the
   * first frame, and blocking on it would trade a font swap for a blank app on
   * every cold start. Text paints in the system font for that frame and settles
   * into Inter — Inter's metrics are close enough to Roboto and SF that the
   * reflow is not noticeable, and the app stays instant.
   */
  useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  // App stays portrait; lesson full-view temporarily locks landscape.
  useEffect(() => {
    void ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP,
    ).catch(() => {
      /* web / unsupported */
    });
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#000" }}>
      <SafeAreaProvider>
        <MobileConfigProvider>
          <ThemeProvider>
            <SessionProvider>
              <LocaleProvider>
                <FeedbackProvider>
                  {/* Inside FeedbackProvider — it raises a toast on each
                      incoming notification. Needs the session, so it sits under
                      SessionProvider. */}
                  <NotificationsProvider>
                    {/* Outermost back owner: RN runs hardwareBackPress handlers most-
                        recent-first, so registering here (before any screen mounts)
                        makes this the LAST resort rather than the first. */}
                    <BackProvider>
                      {/* Inside BackProvider so the overlay is reachable from every
                          screen, and so its Modal onRequestClose still handles back. */}
                      <SearchProvider>
                        {/* Owns the shared scroll value the status-bar scrim and
                            floating headers read on the UI thread. */}
                        <SystemUIProvider>
                          <PlayerProvider>
                            <RootOverlayHost>
                              <ThemedShell />
                            </RootOverlayHost>
                          </PlayerProvider>
                        </SystemUIProvider>
                      </SearchProvider>
                    </BackProvider>
                  </NotificationsProvider>
                </FeedbackProvider>
              </LocaleProvider>
            </SessionProvider>
          </ThemeProvider>
        </MobileConfigProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
