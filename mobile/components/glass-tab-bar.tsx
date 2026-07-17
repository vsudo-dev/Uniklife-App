import type { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { BlurView } from "expo-blur";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";

/* SDK 57: expo-router vendors its own copy of the bottom-tabs types, so the
   props it hands `tabBar` are NOT @react-navigation/bottom-tabs'
   `BottomTabBarProps` (structurally similar, nominally different — importing
   that one fails to typecheck). Derive the exact type from expo-router's
   public `Tabs` component instead of deep-importing its internals. */
type BottomTabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const ICONS: Record<
  string,
  { active: keyof typeof Ionicons.glyphMap; idle: keyof typeof Ionicons.glyphMap }
> = {
  home: { active: "home", idle: "home-outline" },
  explore: { active: "compass", idle: "compass-outline" },
  create: { active: "add", idle: "add" },
  messages: { active: "chatbubble", idle: "chatbubble-outline" },
  profile: { active: "person", idle: "person-outline" },
};

/** Floating glass tab bar — solid frost base so it never blanks. */
export function GlassTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 10);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: bottom }]}>
      <View style={styles.shell}>
        <View style={[StyleSheet.absoluteFill, styles.androidGlass]} />
        {Platform.OS === "ios" ? (
          <BlurView intensity={55} tint="systemChromeMaterial" style={StyleSheet.absoluteFill} />
        ) : null}
        <View style={styles.glassEdge} />

        <View style={styles.row}>
          {state.routes.map((route, index) => {
            const focused = state.index === index;
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === "string"
                ? options.tabBarLabel
                : typeof options.title === "string"
                  ? options.title
                  : route.name;

            const icons = ICONS[route.name] ?? { active: "ellipse", idle: "ellipse-outline" };
            const isCreate = route.name === "create";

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
                <Pressable
                  key={route.key}
                  onPress={onPress}
                  accessibilityRole="button"
                  accessibilityState={focused ? { selected: true } : {}}
                  style={styles.createSlot}
                >
                  <View style={[styles.createBtn, focused && styles.createBtnOn]}>
                    <Ionicons name="add" size={28} color="#fff" />
                  </View>
                </Pressable>
              );
            }

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityState={focused ? { selected: true } : {}}
                style={styles.item}
              >
                <Ionicons
                  name={focused ? icons.active : icons.idle}
                  size={24}
                  color={focused ? colors.blue : colors.muted}
                />
                <Text style={[styles.label, focused && styles.labelOn]} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  shell: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 28,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.55)",
    ...Platform.select({
      ios: {
        shadowColor: "#0F172A",
        shadowOpacity: 0.14,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 10 },
      },
      android: { elevation: 12 },
    }),
  },
  androidGlass: {
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  glassEdge: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: "rgba(255,255,255,0.65)",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 8,
    minHeight: 62,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.muted,
    marginTop: 1,
  },
  labelOn: {
    color: colors.blue,
  },
  createSlot: {
    width: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  createBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -18,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.85)",
    ...Platform.select({
      ios: {
        shadowColor: colors.blue,
        shadowOpacity: 0.35,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 6 },
      },
      android: { elevation: 8 },
    }),
  },
  createBtnOn: {
    backgroundColor: "#1D4ED8",
  },
});
