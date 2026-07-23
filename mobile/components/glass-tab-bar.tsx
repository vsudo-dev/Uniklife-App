/**
 * Bottom nav — X frosted glass + brand create (stable runtime).
 */
import type { ComponentProps, ComponentType } from "react";
import { shadow } from "@/lib/shadow";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Plus from "reicon-react-native/icons/Plus";
import Home from "reicon-react-native/icons/Home";
import Compass from "reicon-react-native/icons/Compass";
import ChatRoundDots from "reicon-react-native/icons/ChatRoundDots";
import User from "reicon-react-native/icons/User";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useT } from "@/providers/locale-provider";
import { glassChrome } from "@/components/glass-chrome";
import type { ReiconProps } from "@/components/ui/tint-icon";

type BottomTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const ICONS: Record<
  string,
  { icon: ComponentType<ReiconProps>; labelKey: string }
> = {
  home: { icon: Home, labelKey: "Home" },
  explore: { icon: Compass, labelKey: "Explore" },
  create: { icon: Home, labelKey: "Create" },
  messages: { icon: ChatRoundDots, labelKey: "Messages" },
  profile: { icon: User, labelKey: "Profile" },
};

const SPRING = { damping: 18, stiffness: 320, mass: 0.5 };

/** Content height of the bar row (row minHeight 52 + paddingTop 6 + paddingBottom 4). */
const BAR_CONTENT_H = 62;

/**
 * Total height the floating bottom bar occupies, safe area included.
 * Use to keep full-bleed surfaces (e.g. the video reel strip) clear of it.
 */
export function glassTabBarHeight(bottomInset: number) {
  return BAR_CONTENT_H + Math.max(bottomInset, 8);
}

export function GlassTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);
  const { isDark, colors } = useTheme();
  const createFab = useMobileConfig().config.features.createFab;
  const t = useT();
  const g = glassChrome(isDark);

  const focusedRoute = state.routes[state.index]?.name;
  // Early return only after all hooks above (none conditional)
  if (focusedRoute === "create") {
    return null;
  }

  const activeColor = isDark ? "#E7E9EA" : colors.blue;
  const idleColor = isDark ? "#71767B" : "#536471";
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View
        style={[
          styles.shell,
          {
            paddingBottom: bottom,
            backgroundColor: g.solid,
            borderTopColor: g.edge,
          },
        ]}
      >
        <BlurView
          intensity={g.intensity}
          tint={g.tint}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: g.fill }]}
        />
        <View style={[styles.hairline, { backgroundColor: g.edge }]} />

        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const meta = ICONS[route.name] ?? { icon: Compass, labelKey: route.name };
            const isCreate = route.name === "create";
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

            if (isCreate) {
              // Admin "Create FAB" toggle hides the floating compose button
              // (the create screen stays reachable from the composer entry).
              if (!createFab) return null;
              return (
                <CreateTab key={route.key} onPress={onPress} isDark={isDark} />
              );
            }

            return (
              <TabItem
                key={route.key}
                label={label}
                icon={meta.icon}
                focused={focused}
                onPress={onPress}
                activeColor={activeColor}
                idleColor={idleColor}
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
}: {
  label: string;
  icon: ComponentType<ReiconProps>;
  focused: boolean;
  onPress: () => void;
  activeColor: string;
  idleColor: string;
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
        <View style={styles.iconFrame}>
          <Icon
            size={focused ? 24 : 23}
            weight={focused ? "Filled" : "Outline"}
            color={focused ? activeColor : idleColor}
          />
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
            styles.activeIndicator,
            { backgroundColor: focused ? activeColor : "transparent" },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

function CreateTab({
  onPress,
  isDark,
}: {
  onPress: () => void;
  isDark: boolean;
}) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const shadowStyle = {
    boxShadow: shadow(0, 4, 12, "#1D9BF0", isDark ? 0.45 : 0.35),
  };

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
      accessibilityLabel="Create"
      style={styles.createSlot}
    >
      <Animated.View style={[styles.createShadow, shadowStyle, anim]}>
        <LinearGradient
          colors={
            isDark
              ? (["#1D9BF0", "#1A8CD8", "#1D4ED8"] as const)
              : (["#1D9BF0", "#1D4ED8", "#2563EB"] as const)
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.createBtn}
        >
          <Plus size={28} color="#fff" strokeWidth={2.4} />
        </LinearGradient>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
    paddingHorizontal: 2,
    paddingTop: 6,
    paddingBottom: 4,
    minHeight: 52,
    zIndex: 1,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
  },
  itemInner: {
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    minWidth: 54,
  },
  iconFrame: {
    width: 34,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  labelOn: {
    fontWeight: "700",
  },
  activeIndicator: {
    width: 12,
    height: 2,
    borderRadius: 1,
    marginTop: 1,
  },
  createSlot: {
    width: 62,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -12,
  },
  createShadow: {
    borderRadius: 26,
  },
  createBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.25)",
  },
});
