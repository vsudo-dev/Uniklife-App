/**
 * Bottom nav — X frosted glass + brand create (stable runtime).
 */
import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useTheme } from "@/providers/theme-provider";
import { useT } from "@/providers/locale-provider";
import { glassChrome } from "@/components/glass-chrome";

type BottomTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const ICONS: Record<
  string,
  {
    active: keyof typeof Ionicons.glyphMap;
    idle: keyof typeof Ionicons.glyphMap;
    labelKey: string;
  }
> = {
  home: { active: "home", idle: "home-outline", labelKey: "Home" },
  explore: { active: "compass", idle: "compass-outline", labelKey: "Explore" },
  create: { active: "add", idle: "add", labelKey: "Create" },
  messages: {
    active: "chatbubbles",
    idle: "chatbubbles-outline",
    labelKey: "Messages",
  },
  profile: { active: "person", idle: "person-outline", labelKey: "Profile" },
};

const SPRING = { damping: 18, stiffness: 320, mass: 0.5 };

export function GlassTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);
  const { isDark, colors } = useTheme();
  const t = useT();
  const g = glassChrome(isDark);

  const focusedRoute = state.routes[state.index]?.name;
  // Early return only after all hooks above (none conditional)
  if (focusedRoute === "create") {
    return null;
  }

  const activeColor = isDark ? "#E7E9EA" : colors.blue;
  const idleColor = isDark ? "#71767B" : "#536471";
  const activeWell = isDark ? "rgba(239,243,244,0.1)" : "rgba(29,78,216,0.1)";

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
            const meta = ICONS[route.name] ?? {
              active: "ellipse" as const,
              idle: "ellipse-outline" as const,
              labelKey: route.name,
            };
            const isCreate = route.name === "create";
            const label = t(meta.labelKey);

            const onPress = () => {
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
              return (
                <CreateTab key={route.key} onPress={onPress} isDark={isDark} />
              );
            }

            return (
              <TabItem
                key={route.key}
                label={label}
                icon={focused ? meta.active : meta.idle}
                focused={focused}
                onPress={onPress}
                activeColor={activeColor}
                idleColor={idleColor}
                activeWell={activeWell}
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
  icon,
  focused,
  onPress,
  activeColor,
  idleColor,
  activeWell,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  focused: boolean;
  onPress: () => void;
  activeColor: string;
  idleColor: string;
  activeWell: string;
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
        <View
          style={[
            styles.iconWell,
            focused ? { backgroundColor: activeWell } : null,
          ]}
        >
          <Ionicons
            name={icon}
            size={23}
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

  const shadowStyle = Platform.select({
    ios: {
      shadowColor: "#1D9BF0",
      shadowOpacity: isDark ? 0.45 : 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
    },
    android: { elevation: 8 },
    default: {},
  });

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
          <Ionicons name="add" size={28} color="#fff" />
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
    gap: 2,
    minWidth: 54,
  },
  iconWell: {
    width: 48,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  labelOn: {
    fontWeight: "800",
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
