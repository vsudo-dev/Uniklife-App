/**
 * Bottom nav — X frosted glass.
 *
 * Four tabs, no centre button. The floating "+" was a fifth control that
 * duplicated the composer already sitting at the top of the feed, and it cost
 * the bar its symmetry to say the same thing twice.
 *
 * Messages is not here — it sits in the top bar beside notifications. A chat is
 * something you check; a club is somewhere you go.
 */
import { useEffect, useSyncExternalStore, type ComponentProps, type ComponentType } from "react";
import { useIsFocused } from "expo-router";
import { AppIcon, Home, Compass, GraduationCap, User } from "@/components/ui/app-icon";
import { ICON } from "@/lib/design";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { BlurView } from "expo-blur";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import { useT } from "@/providers/locale-provider";
import { Avatar } from "@/components/avatar";
import { glassChrome } from "@/components/glass-chrome";
import type { ReiconProps } from "@/components/ui/tint-icon";

type BottomTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

/* Directory is the storefront in the tab bar, the drawer and Explore alike —
   one object for one place. */
function StorefrontTabIcon({ size, color, weight }: ReiconProps) {
  return (
    <AppIcon
      name="storefront-outline"
      size={size}
      color={color}
      weight={weight === "Filled" ? "filled" : "outline"}
    />
  );
}

const ICONS: Record<
  string,
  { icon: ComponentType<ReiconProps>; labelKey: string }
> = {
  /* "Feed" rather than "Home": the screen is a feed with Explore beside it,
     and naming it for what it shows beats naming it for where it sits. */
  home: { icon: Home, labelKey: "Feed" },
  learning: { icon: GraduationCap, labelKey: "Learning" },
  clubs: { icon: StorefrontTabIcon, labelKey: "Directory" },
  profile: { icon: User, labelKey: "Profile" },
};

const SPRING = { damping: 18, stiffness: 320, mass: 0.5 };

/** Content height of the bar row (row minHeight 54 + paddingTop 8 + paddingBottom 5). */
const BAR_CONTENT_H = 67;

/**
 * Total height the floating bottom bar occupies, safe area included.
 * Use to keep full-bleed surfaces (e.g. the video reel strip) clear of it.
 */
export function glassTabBarHeight(bottomInset: number) {
  // The measured bar wins once known: the row's real height depends on icon,
  // label, font scale and the device's navigation bar, and 67 was a guess
  // that came out short on some phones — anything docked above it overlapped.
  return Math.max(BAR_CONTENT_H + Math.max(bottomInset, 8), barState.height);
}

/*
 * The bar reports what it actually is, so nothing has to infer it.
 *
 * The LMS mini player used to decide "am I above the tab bar?" from the router
 * segments and position itself on the computed height. On some devices the
 * segment check failed and the card sat at the non-tab offset — right on top
 * of Feed / Learning / Directory / Profile. Now the bar publishes whether it is
 * on screen (its navigator is focused, i.e. no pushed screen covers it) and
 * its measured height.
 */
type BarState = { visible: boolean; height: number };
let barState: BarState = { visible: false, height: 0 };
const barListeners = new Set<() => void>();
function setBarState(next: Partial<BarState>) {
  const merged = { ...barState, ...next };
  if (merged.visible === barState.visible && Math.abs(merged.height - barState.height) < 0.5) return;
  barState = merged;
  barListeners.forEach((l) => l());
}
const subscribeBar = (l: () => void) => {
  barListeners.add(l);
  return () => {
    barListeners.delete(l);
  };
};
const getBar = () => barState;

/** Whether the tab bar is on screen, and its measured height (0 until laid out). */
export function useGlassTabBarState(): BarState {
  return useSyncExternalStore(subscribeBar, getBar, getBar);
}

/**
 * Whether the navigator has been told to hide this tab.
 *
 * `href: null` in the layout is expo-router shorthand; it compiles down to
 * `tabBarItemStyle: { display: "none" }` plus a tabBarButton that renders null.
 * Both are instructions to the tab BAR, and this is a custom bar — it was reading
 * `state.routes` directly and honouring neither, so every tab an admin switched
 * off in Admin → Mobile app carried on showing. The route was unreachable by
 * navigation but still had a button in the bar.
 */
function isHiddenTab(options: BottomTabBarProps["descriptors"][string]["options"]): boolean {
  const style = StyleSheet.flatten(options.tabBarItemStyle);
  return style?.display === "none";
}

export function GlassTabBar({ state, navigation, descriptors }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);
  const { isDark, colors } = useTheme();
  const { session, me } = useSession();
  const meName =
    me?.name ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "You";
  const t = useT();
  const g = glassChrome(isDark);

  // Selected tab is brand blue + a bar under the label, so Feed / Learning /
  // Communities / Profile are obvious at a glance. Ink-on-muted was too quiet.
  const activeColor = colors.blue;
  const idleColor = colors.muted;
  const blurOff = g.intensity === 0;

  // Report visibility: this navigator is focused only while no pushed screen
  // covers the tabs. Cleared on unmount (sign-out, auth screens).
  const focused = useIsFocused();
  useEffect(() => {
    setBarState({ visible: focused });
  }, [focused]);
  useEffect(() => () => setBarState({ visible: false }), []);

  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View
        onLayout={(e) => setBarState({ height: e.nativeEvent.layout.height })}
        style={[
          styles.shell,
          {
            paddingBottom: bottom,
            backgroundColor: blurOff ? g.solid : "transparent",
            borderTopColor: g.edge,
          },
        ]}
      >
        {!blurOff ? (
          <BlurView
            intensity={g.intensity}
            tint={g.tint}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: blurOff ? "transparent" : g.fill }]}
        />
        <View style={[styles.hairline, { backgroundColor: g.edge }]} />

        <View style={styles.row}>
          {state.routes.map((route, index) => {
            if (isHiddenTab(descriptors[route.key].options)) return null;
            const focused = state.index === index;
            const meta = ICONS[route.name] ?? { icon: Compass, labelKey: route.name };
            const label = t(meta.labelKey);

            const onPress = () => {
              if (!focused) haptic("page");
              else haptic("selection");
              const event = navigation.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name, route.params);
              }
            };

            return (
              <TabItem
                key={route.key}
                label={label}
                icon={meta.icon}
                focused={focused}
                onPress={onPress}
                activeColor={activeColor}
                idleColor={idleColor}
                // Profile shows the signed-in user's photo rather than a generic
                // person glyph, so the tab reads as "you".
                avatar={
                  route.name === "profile"
                    ? { name: meName, uri: me?.avatarUrl }
                    : undefined
                }
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

function TabItem({
  label,
  icon: Icon,
  focused,
  onPress,
  activeColor,
  idleColor,
  avatar,
}: {
  label: string;
  icon: ComponentType<ReiconProps>;
  focused: boolean;
  onPress: () => void;
  activeColor: string;
  idleColor: string;
  /** Profile tab: the signed-in user's photo replaces the glyph. */
  avatar?: { name: string; uri?: string };
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(0.9, SPRING);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING);
      }}
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      style={styles.item}
    >
      <Animated.View style={[styles.itemInner, anim]}>
        {/* No active pill: on the translucent bar it read as a grey box.
            Filled glyph + brand label + underline carry the selection. */}
        <View style={styles.iconFrame}>
          {avatar ? (
            /*
              The photo carries no filled/outline state, so selection is shown
              with a brand ring instead — the same signal the label and the
              underline already use.
            */
            <View
              style={[
                styles.avatarRing,
                focused
                  ? { borderColor: activeColor }
                  : { borderColor: "transparent" },
              ]}
            >
              {/* Fixed at the nav size like every other tab. It used to shrink by
                  1pt when focused, which is imperceptible as motion and visible as
                  a wobble against the neighbouring icons. */}
              <Avatar name={avatar.name} uri={avatar.uri} size={ICON.nav - 2} />
            </View>
          ) : (
            <Icon
              // One nav size, per the blueprint. The old focused ? 24 : 23 made the
              // row sit on two different baselines depending on where you were.
              size={ICON.nav}
              weight={focused ? "Filled" : "Outline"}
              color={focused ? activeColor : idleColor}
            />
          )}
        </View>
        <Text
          style={[
            styles.label,
            { color: focused ? activeColor : idleColor },
            focused ? styles.labelOn : null,
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <View
          style={[
            styles.indicator,
            { backgroundColor: focused ? activeColor : "transparent" },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = sheet({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  shell: {
    width: "100%",
    overflow: "hidden",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hairline: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingTop: 8,
    paddingBottom: 5,
    minHeight: 54,
    zIndex: 1,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  itemInner: {
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    minWidth: 56,
  },
  avatarRing: {
    borderWidth: 2,
    borderRadius: 999,
    padding: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  iconFrame: {
    width: 52,
    height: 30,
    borderRadius: 15,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: -0.15,
  },
  labelOn: {
    fontWeight: "700",
  },
  indicator: {
    position: "absolute",
    bottom: -2,
    width: 22,
    height: 3,
    borderRadius: 2,
  },
  createSlot: {
    width: 64,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -14,
  },
  createShadow: {
    borderRadius: 28,
  },
  createBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.25)",
  },
});
