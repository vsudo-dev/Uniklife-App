/**
 * A shared app.uniklife.com/enrol/... link that App Links opened in the app.
 *
 * Enrolment is paid on the website (Play billing policy), so this screen
 * reopens the same page in the browser with the app's return link, then goes
 * back. The enrol-return route picks up the result.
 */
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";

import { WEB_ORIGIN, enrolReturnUrl, openWebCheckout } from "@/lib/enrol";
import { useTheme } from "@/providers/theme-provider";

export default function EnrolLinkScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ path?: string | string[] }>();

  useEffect(() => {
    const { path, ...rest } = params;
    const segs = Array.isArray(path) ? path : path ? [path] : [];
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(rest)) {
      if (typeof v === "string" && k !== "return") query.set(k, v);
    }
    query.set("return", enrolReturnUrl());
    const url = `${WEB_ORIGIN}/enrol/${segs.map(encodeURIComponent).join("/")}?${query.toString()}`;
    void openWebCheckout(url).finally(() => {
      if (router.canGoBack()) router.back();
      else router.replace("/");
    });
    // Runs once for the link that opened this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.blue} />
    </View>
  );
}
