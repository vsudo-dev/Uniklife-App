import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";
import { SpringPress } from "@/components/ui/tint-icon";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";

export function AuthActionButton({
  label,
  onPress,
  disabled = false,
  icon = "arrow-forward",
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const { colors } = useTheme();

  return (
    <SpringPress
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.975}
      hapticKind="light"
      style={[styles.press, disabled && styles.disabled]}
      accessibilityLabel={label}
    >
      <LinearGradient
        colors={[colors.blue, "#1D4ED8"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.button}
      >
        <Text style={styles.label}>{label}</Text>
        <View style={styles.iconWell}>
          <Ionicons name={icon} color="#FFFFFF" size={17} />
        </View>
      </LinearGradient>
    </SpringPress>
  );
}

const styles = StyleSheet.create({
  press: {
    width: "100%",
    borderRadius: 17,
    boxShadow: shadow(0, 8, 18, "#1D4ED8", 0.28),
  },
  disabled: { opacity: 0.7 },
  button: {
    height: 54,
    borderRadius: 17,
    borderCurve: "continuous",
    paddingLeft: 20,
    paddingRight: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  label: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  iconWell: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
});
