import { Text, View } from "react-native";
import { Image } from "expo-image";
import { useTheme } from "@/providers/theme-provider";
import { onColor } from "@/lib/color";
import { FONT } from "@/lib/design";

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
  const { colors } = useTheme();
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
        backgroundColor: colors.blue,
        borderWidth: 1,
        borderColor: colors.blue,
      }}
    >
      {/* fontFamily rather than fontWeight, because this style is inline and so
          never passes through applyInter — the initial was rendering in the
          system face on the feed, chat, member lists, the tab bar and the
          header, i.e. nearly every screen.

          And onColor rather than "#fff": the fill is colors.blue, which is the
          admin-published brand colour. White is readable on the default navy
          and unreadable on a light one, so it failed silently and only for
          some tenants. Btn already resolves ink this way. */}
      <Text
        style={{
          color: onColor(colors.blue),
          fontFamily: FONT.bold,
          fontSize: size * 0.42,
        }}
      >
        {name.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}
