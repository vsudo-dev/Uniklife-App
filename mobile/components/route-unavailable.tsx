/**
 * Honest fallback for a web URL the app has no screen for.
 *
 * The Android App Link intent filter claims every unikbiz.com path with no
 * pathPrefix, so the app is opened for URLs it may not implement. The dynamic
 * catch-all routes used to absorb those silently and render invented copy ("A
 * full native detail experience connected to the same Unikbiz profile, commerce
 * and community data") titled with the raw id from the URL — so a missing route
 * looked like a real but broken page, which is how the /post/<id> gap stayed
 * invisible.
 *
 * This says what happened and offers the page on the web instead, where every
 * route does exist.
 */
import { Linking, Text, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Compass from "reicon-react-native/icons/Compass";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Btn } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { webUrlForPath } from "@/lib/share-links";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError } from "@/lib/feedback";

export function RouteUnavailable({
  path,
  title = "Not in the app yet",
}: {
  /** In-app path that had no screen, e.g. "/analytics". Used to build the web URL. */
  path: string;
  title?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const H = glassHeaderHeight(insets.top);
  const webUrl = webUrlForPath(path);

  async function openOnWeb() {
    try {
      const ok = await Linking.canOpenURL(webUrl);
      if (!ok) throw new Error("no handler");
      await Linking.openURL(webUrl);
    } catch {
      toastError("Couldn’t open the browser", webUrl);
    }
  }

  return (
    <View style={s.page}>
      <View style={[s.body, { paddingTop: H + 40 }]}>
        <View style={[s.icon, { backgroundColor: alpha(colors.blue, 0.12) }]}>
          <Ionicons name="compass-outline" size={30} color={colors.blue} />
        </View>
        <Text style={s.title}>{title}</Text>
        <Text style={s.copy}>
          This page isn’t part of the mobile app yet. You can open it on the web,
          or head back to your feed.
        </Text>
        <Text style={s.path} numberOfLines={2}>
          {webUrl}
        </Text>
        <View style={s.actions}>
          <Btn label="Open on the web" size="lg" block onPress={openOnWeb} />
          <Btn
            label="Go to feed"
            size="lg"
            variant="tonal"
            block
            onPress={() => router.replace("/home" as never)}
          />
        </View>
      </View>
      <GlassHeader title="Unikbiz" back icon={Compass} tint="blue" />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: 26, alignItems: "center" },
  icon: {
    height: 62,
    width: 62,
    borderRadius: 20,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: colors.text,
    fontSize: 21,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 16,
    letterSpacing: -0.3,
  },
  copy: {
    color: colors.muted,
    textAlign: "center",
    lineHeight: 21,
    marginTop: 8,
  },
  path: {
    color: colors.blue,
    textAlign: "center",
    fontSize: 12,
    marginTop: 12,
  },
  actions: { alignSelf: "stretch", gap: 10, marginTop: 26 },
}));
