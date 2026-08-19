/**
 * Long-press reaction picker — LinkedIn / Facebook tray with X-like punch.
 *
 * Each emoji springs in with a stagger, lifts on press, and fires a heavier
 * haptic than a normal tap so choosing a reaction feels like a distinct act
 * from scrolling the feed.
 */
import { useEffect } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  ZoomIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { Touchable } from "@/components/ui/press";
import { haptic } from "@/lib/haptics";
import { shadow } from "@/lib/shadow";
import { REACTION_UI } from "@/lib/reactions";
import type { ReactionKind } from "@/lib/types";
import { useTheme } from "@/providers/theme-provider";

type Props = {
  selected: ReactionKind | null;
  onPick: (kind: ReactionKind) => void;
  style?: StyleProp<ViewStyle>;
};

const POP = { damping: 11, stiffness: 320, mass: 0.42 };

export function ReactionTray({ selected, onPick, style }: Props) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();

  return (
    <Animated.View
      entering={
        reduce
          ? FadeIn.duration(80)
          : ZoomIn.springify().damping(14).stiffness(260).mass(0.55)
      }
      exiting={FadeOut.duration(90)}
      style={[styles.wrap, style]}
    >
      <View
        style={[
          styles.inner,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {REACTION_UI.map((r, i) => (
          <TrayEmoji
            key={r.id}
            emoji={r.emoji}
            label={r.label}
            color={r.color}
            selected={selected === r.id}
            delay={reduce ? 0 : 18 + i * 28}
            reduce={!!reduce}
            onPick={() => onPick(r.id)}
          />
        ))}
      </View>
    </Animated.View>
  );
}

function TrayEmoji({
  emoji,
  label,
  color,
  selected,
  delay,
  reduce,
  onPick,
}: {
  emoji: string;
  label: string;
  color: string;
  selected: boolean;
  delay: number;
  reduce: boolean;
  onPick: () => void;
}) {
  const lift = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    lift.value = withSpring(selected ? 1 : 0, POP);
  }, [selected, lift]);

  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateY: -10 * lift.value },
      { scale: 1 + 0.28 * lift.value },
    ],
  }));

  return (
    <Animated.View
      entering={
        reduce
          ? undefined
          : ZoomIn.delay(delay).springify().damping(10).stiffness(300).mass(0.4)
      }
    >
      <Touchable
        onPress={() => {
          haptic("success");
          onPick();
        }}
        haptics={null}
        scaleTo={0.88}
        style={[styles.item, selected && { backgroundColor: `${color}24` }]}
        selected={selected}
        accessibilityLabel={label}
      >
        <Animated.View style={motion}>
          <Text style={styles.emoji}>{emoji}</Text>
        </Animated.View>
      </Touchable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    bottom: 38,
    left: 0,
    zIndex: 40,
  },
  inner: {
    flexDirection: "row",
    alignItems: "flex-end",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 2,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: shadow(0, 8, 20, "#000", 0.2),
  },
  item: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  emoji: {
    fontSize: 26,
  },
});
