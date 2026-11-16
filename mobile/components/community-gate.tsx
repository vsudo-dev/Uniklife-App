/**
 * Route gate for every Communities screen.
 *
 * `surface.communities` is OPT-IN (see lib/surfaces.ts): until the server has
 * positively said the section is on, nothing community-shaped renders and no
 * community query fires — the wrapped screen is not even mounted. When the
 * resolve lands and the section is off, the user is bounced back (or home).
 * While loading this renders a blank themed view, so there is no flash.
 */
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useSurfaces } from "@/lib/surfaces";
import { useTheme } from "@/providers/theme-provider";

export function CommunityGate({ children }: { children: ReactNode }) {
  const surfaces = useSurfaces();
  const { colors } = useTheme();
  const off = surfaces.ready && !surfaces.communities;
  useEffect(() => {
    if (!off) return;
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/home" as never);
  }, [off]);

  if (!surfaces.communities) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }
  return <>{children}</>;
}
