/**
 * The two ways a screen can meet the system bars.
 *
 *   immersive  content runs to the very top of the display and passes under the
 *              status bar. Feeds, profiles, media, video. The screen is
 *              responsible for clearing its own floating header, which it does
 *              with contentContainerStyle padding — NOT with a wrapper that
 *              pushes the whole screen down, because that reintroduces exactly
 *              the dead band this replaces.
 *
 *   standard   content begins below the status bar. Settings, forms, admin —
 *              screens made of rows and inputs, where nothing wants to be half
 *              hidden behind the clock and an immersive top edge would just make
 *              the first row hard to read.
 *
 * WHY A COMPONENT RATHER THAN A CONVENTION
 *
 * Written out by hand, "immersive" is an absence — no SafeAreaView, no padding —
 * and absences do not survive. Someone adds a SafeAreaView to fix a different
 * problem and the top band silently returns. Naming both modes makes the choice
 * explicit and reviewable, and gives one place to change if the rule changes.
 *
 * The bottom is handled separately from the top on purpose: even an immersive
 * screen usually wants its scrollable content to clear the tab bar, and that is a
 * padding concern for the list, not a reason to inset the whole screen.
 */
import type { ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/providers/theme-provider";
import type { SystemUIMode } from "@/providers/system-ui-provider";

export function EdgeToEdgeScreen({
  children,
  mode = "immersive",
  style,
  /** Set false on screens that draw their own background (media viewers). */
  background = true,
}: {
  children: ReactNode;
  mode?: SystemUIMode;
  style?: ViewStyle;
  background?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  return (
    <View
      style={[
        { flex: 1 },
        background && { backgroundColor: colors.bg },
        // Standard screens get the inset as real padding. Immersive screens get
        // nothing here — that is the whole point.
        mode === "standard" && { paddingTop: insets.top },
        style,
      ]}
    >
      {children}
    </View>
  );
}
