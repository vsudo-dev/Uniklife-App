/**
 * The app's system-UI contract: one place that decides how the status bar and the
 * area behind it behave, for every screen.
 *
 * WHAT WAS WRONG
 *
 * A component called GlassStatusCap was mounted at the root: a blurred slab
 * exactly `insets.top` tall, filled with rgba(255,255,255,0.55) in light mode and
 * rgba(0,0,0,0.45) in dark, with a hard bottom edge. Content did scroll beneath
 * it — the feed's header was already absolutely positioned — but it scrolled
 * beneath something opaque, so the top of the screen read as a separate white
 * container bolted above the feed rather than as the feed continuing to the top
 * of the display. That is the difference between this app and X.
 *
 * Android was already edge-to-edge (the generated theme sets both statusBarColor
 * and navigationBarColor to transparent), so nothing native needed changing. The
 * fake container was entirely a JS-layer decision.
 *
 * WHAT REPLACES IT
 *
 * A gradient scrim that is nearly invisible at rest and exists only so the clock
 * and signal icons stay legible when a photo scrolls under them. It fades to fully
 * transparent, so there is no edge to see.
 *
 * WHY THE SCROLL POSITION LIVES HERE
 *
 * The scrim needs to know how far the active screen has scrolled — at the top of a
 * feed almost no scrim is wanted, and once content is moving under the bar a
 * little more helps. Passing that down through every screen would mean threading a
 * prop through unrelated components, and re-rendering the root on every frame
 * would be worse. A Reanimated shared value is written by whichever screen is
 * scrolling and read on the UI thread by the scrim, so the animation costs no
 * React renders at all.
 */
import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { useTheme } from "@/providers/theme-provider";

export type SystemUIMode = "immersive" | "standard";

type Ctx = {
  /**
   * Vertical offset of the screen the user is currently looking at.
   *
   * Screens that opt into immersive mode write to this from their scroll handler.
   * Anything decorating the top of the display reads it. Written on the UI thread,
   * so it never causes a re-render.
   */
  scrollY: SharedValue<number>;
  /**
   * Which status-bar icon colour the current surface needs.
   *
   * Derived from the theme rather than hardcoded, so switching to dark mode — or
   * following the system at sunset — flips the icons without any screen knowing
   * it happened.
   */
  barStyle: "light" | "dark";
};

const Context = createContext<Ctx | null>(null);

export function SystemUIProvider({ children }: { children: ReactNode }) {
  const { isDark } = useTheme();
  const scrollY = useSharedValue(0);

  const value = useMemo<Ctx>(
    () => ({
      scrollY,
      // Light icons on a dark surface and vice versa. The one rule that must
      // never be inverted, which is why it is computed once here.
      barStyle: isDark ? "light" : "dark",
    }),
    [scrollY, isDark],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/**
 * Access to the shared system-UI state.
 *
 * Throws rather than returning a default: a screen that reaches for this outside
 * the provider would silently animate a scroll value nobody reads, which is the
 * kind of bug that survives review because nothing crashes.
 */
export function useSystemUI(): Ctx {
  const ctx = useContext(Context);
  if (!ctx) {
    throw new Error("useSystemUI must be used inside SystemUIProvider");
  }
  return ctx;
}
