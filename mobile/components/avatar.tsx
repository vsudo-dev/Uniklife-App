import { Text, View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/providers/theme-provider";

export function Avatar({
  name = "U",
  size = 42,
  uri,
  rounded = false,
}: {
  name?: string;
  size?: number;
  uri?: string | null;
  /**
   * Squircle instead of a circle — for a business logo rather than a person.
   *
   * A circle reads as a person everywhere in this app, so a company byline drawn
   * as a circle is ambiguous at a glance. The rounded-rect is the same convention
   * LinkedIn uses to separate a company page from a member, and it also stops
   * logos with square artwork being cropped into a disc.
   */
  rounded?: boolean;
}) {
  const { colors, isDark } = useTheme();
  const radius = rounded ? Math.round(size * 0.28) : size / 2;

  if (uri) {
    return (
      <Image
        source={uri}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={uri}
        transition={0}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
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
        borderRadius: radius,
        borderCurve: "continuous",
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
