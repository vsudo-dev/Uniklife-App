import { useCallback, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { LaunchSplash } from "@/components/launch-splash";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

/**
 * Native boot sequence: never expose a blank frame while auth restores.
 *
 * WHY THIS IS NOT JUST `<Redirect>`
 *
 * It used to be `return <Redirect href={...} />` and nothing else. A bare
 * Redirect renders NOTHING of its own — it asks the router to navigate and
 * leaves an empty screen behind it. If that navigation is slow, or does not
 * happen, what the user gets is the Stack's `contentStyle` background and no
 * content: a plain white screen after tapping Continue, with nothing to press.
 *
 * Two changes make that state unreachable:
 *
 *   1. The navigation is imperative, in an effect, so it is a side effect with a
 *      known moment rather than a render-time hand-off.
 *   2. Something is always painted underneath — the launch ground, so the
 *      hand-off from the splash is seamless instead of flashing white — and if
 *      the app is still sitting here after a few seconds, it says so and offers
 *      a way through instead of staying blank.
 *
 * The fallback is not decoration. A screen that cannot navigate is a bug either
 * way, but one that says "Taking longer than expected" with a button is a bug
 * that can be reported and worked around; a white rectangle is neither.
 */
export default function Index() {
  const { session, loading, me } = useSession();
  const { colors } = useTheme();
  const [splashComplete, setSplashComplete] = useState(false);
  const [stuck, setStuck] = useState(false);
  const completeSplash = useCallback(() => setSplashComplete(true), []);

  const target = session ? "/(tabs)/home" : "/(auth)/login";
  const ready = splashComplete && !loading;

  useEffect(() => {
    if (!ready) return;
    // replace, not push: the boot screen must not be a back destination.
    router.replace(target as never);
  }, [ready, target]);

  /* If this screen is still mounted well after the redirect was issued, the
     navigation did not take. Say so rather than showing an empty rectangle. */
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => setStuck(true), 4000);
    return () => clearTimeout(t);
  }, [ready]);

  if (!ready) {
    return (
      <LaunchSplash
        ready={!loading}
        userName={me?.name}
        onComplete={completeSplash}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.launch, alignItems: "center", justifyContent: "center", padding: 32 }}>
      {stuck ? (
        <>
          <Text style={{ color: colors.white, fontSize: 16, fontWeight: "700", textAlign: "center" }}>
            Taking longer than expected
          </Text>
          <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 8 }}>
            {session ? "Opening your feed…" : "Opening sign in…"}
          </Text>
          <Pressable
            onPress={() => router.replace(target as never)}
            style={{ marginTop: 20, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.blue }}
          >
            <Text style={{ color: colors.white, fontSize: 15, fontWeight: "700" }}>Try again</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}
