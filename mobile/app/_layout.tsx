import "react-native-gesture-handler";
import { useEffect } from "react";
import { Stack } from "expo-router";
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
import { AppGate } from "@/components/app-gate";
import { GlassStatusCap } from "@/components/glass-status-cap";

function ThemedShell() {
  const { colors, isDark } = useTheme();
  const chrome = isDark ? THEME_CHROME.dark : THEME_CHROME.light;

  return (
    <>
      {/* Match web status-bar / theme-color meta */}
      <StatusBar style={isDark ? "light" : "dark"} />
      <AppGate>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "fade",
            contentStyle: { backgroundColor: chrome.background },
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        />
      </AppGate>
      {/* Always-on frosted safe area — content scrolls under it app-wide. */}
      <GlassStatusCap />
    </>
  );
}

export default function RootLayout() {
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
                    <ThemedShell />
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
