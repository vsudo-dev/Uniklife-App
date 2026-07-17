import { Image, StyleSheet, Text, View } from "react-native";
import { colors } from "@/lib/theme";

export function Avatar({
  name = "U",
  size = 42,
  uri,
}: {
  name?: string;
  size?: number;
  uri?: string | null;
}) {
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
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text style={[styles.letter, { fontSize: size * 0.42 }]}>
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1e4c86",
    borderWidth: 1,
    borderColor: "#3b82f6",
  },
  letter: { color: "#fff", fontWeight: "800" },
});
