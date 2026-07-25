import { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const AView = Animated.createAnimatedComponent(Pressable);

/** One selectable chip — springs on select, tints to brand, shows a check. */
function Chip({
  label,
  selected,
  onPress,
  index,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  index: number;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const on = useSharedValue(selected ? 1 : 0);
  const press = useSharedValue(0);

  useEffect(() => {
    on.value = withSpring(selected ? 1 : 0, { damping: 16, stiffness: 220 });
  }, [selected, on]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - press.value * 0.045 }],
    backgroundColor: on.value > 0.5 ? colors.blueSoft : colors.card2,
    borderColor: on.value > 0.5 ? colors.blue : colors.hairline,
  }));

  return (
    <AView
      entering={FadeIn.delay(Math.min(index, 12) * 22).duration(220)}
      onPress={() => {
        haptic("selection");
        onPress();
      }}
      onPressIn={() => {
        press.value = withTiming(1, { duration: 90 });
      }}
      onPressOut={() => {
        press.value = withTiming(0, { duration: 140 });
      }}
      style={[s.chip, style]}
    >
      {selected ? <Ionicons name="checkmark" size={14} color={colors.blue} /> : null}
      <Text style={[s.chipText, selected && { color: colors.blue }]} numberOfLines={1}>
        {label}
      </Text>
    </AView>
  );
}

/** A wrapping field of chips. `selected` is a predicate so the parent owns
 *  single vs multi logic (call onToggle and update state accordingly). */
export function Chips({
  options,
  isSelected,
  onToggle,
}: {
  options: readonly string[];
  isSelected: (o: string) => boolean;
  onToggle: (o: string) => void;
}) {
  const s = useStyles();
  return (
    <View style={s.wrap}>
      {options.map((o, i) => (
        <Chip key={o} label={o} index={i} selected={isSelected(o)} onPress={() => onToggle(o)} />
      ))}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.hairline,
    backgroundColor: c.card2,
  },
  chipText: { fontSize: 13.5, fontWeight: "700", color: c.text, letterSpacing: -0.1 },
}));
