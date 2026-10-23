/**
 * Where an OAuth redirect lands if the system hands it to the app.
 *
 * WHY THIS SCREEN NEEDS TO EXIST
 *
 * The happy path never reaches here: openAuthSessionAsync intercepts
 * uniklife://auth-callback, returns the URL to lib/google-auth, and the session is
 * created there. But Android does not guarantee that. Depending on launch mode,
 * whether the Custom Tab ended up in its own task, and whether the app was killed
 * while the user sat on Google's consent screen, the OS can instead deliver the
 * redirect as an ordinary deep link.
 *
 * With no route at this path, expo-router matched nothing and showed the
 * unavailable-route screen: the user had signed in successfully at Google and the
 * app told them the page did not exist. That is the "it opens the browser and then
 * nothing happens" symptom.
 *
 * WHY THE FULL URL, NOT THE ROUTE PARAMS
 *
 * useLocalSearchParams only sees the query string. The implicit flow returns its
 * tokens in the URL FRAGMENT (#access_token=…), which never appears there — so a
 * params-only version of this screen would work for PKCE and silently fail for
 * implicit. Linking.useURL() gives the whole URL, and the same parsers the normal
 * path uses handle both halves, so there is one definition of "what came back"
 * rather than two that can drift.
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { router } from "expo-router";
import * as Linking from "expo-linking";
import { parseCallback, parseError } from "@/lib/google-auth";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/providers/theme-provider";
import { friendlyError } from "@/lib/friendly-error";

export default function AuthCallback() {
  const { colors } = useTheme();
  const url = Linking.useURL();
  const [failed, setFailed] = useState<string | null>(null);
  /** One attempt only — useURL can re-emit and the code is single-use. */
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !url) return;
    handled.current = true;

    const providerError = parseError(url);
    if (providerError) {
      setFailed(providerError);
      return;
    }

    void (async () => {
      if (!supabase) {
        setFailed("Cloud is offline");
        return;
      }
      const { code, access, refresh } = parseCallback(url);
      try {
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) return setFailed(friendlyError(error, "Sign-in did not complete"));
        } else if (access && refresh) {
          const { error } = await supabase.auth.setSession({
            access_token: access,
            refresh_token: refresh,
          });
          if (error) return setFailed(friendlyError(error, "Sign-in did not complete"));
        } else {
          setFailed("Sign-in did not complete");
          return;
        }
        // replace, not push: a spent callback must not sit in the back stack.
        router.replace("/(tabs)/home");
      } catch (e) {
        setFailed(e instanceof Error ? e.message : "Sign-in failed");
      }
    })();
  }, [url]);

  return (
    <View style={[styles.page, { backgroundColor: colors.bg }]}>
      {failed ? (
        <>
          <Text style={[styles.title, { color: colors.text }]}>Could not finish signing in</Text>
          <Text style={[styles.body, { color: colors.muted }]}>{failed}</Text>
          <Text
            style={[styles.link, { color: colors.blue }]}
            onPress={() => router.replace("/(auth)/login")}
          >
            Back to sign in
          </Text>
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.blue} size="large" />
          <Text style={[styles.body, { color: colors.muted }]}>Signing you in…</Text>
        </>
      )}
    </View>
  );
}

const styles = sheet({
  page: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  title: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  body: { fontSize: 14, textAlign: "center" },
  link: { fontSize: 14, fontWeight: "600", marginTop: 6 },
});
