import { Image, Text, View } from "react-native";
import { useTheme } from "@/providers/theme-provider";

export function Avatar({
  name = "U",
  size = 42,
  uri,
}: {
  name?: string;
  size?: number;
  uri?: string | null;
}) {
  const { colors, isDark } = useTheme();

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.border,
        }}
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: isDark ? "#1E3A5F" : "#1e4c86",
        borderWidth: 1,
        borderColor: colors.blue,
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.42 }}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}
