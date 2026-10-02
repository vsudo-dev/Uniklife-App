import { Linking, Text, View } from "react-native";
import { useMyMembership } from "@/lib/my-membership";
import { useTheme } from "@/providers/theme-provider";

/** Shown only to a member whose LMS access window has closed. Their lessons are hidden by the
    database, so without this a course just looks empty. Mirrors the web notice. */
export function AccessEndedNotice({ style }: { style?: object }) {
  const { colors } = useTheme();
  const mine = useMyMembership();
  if (!mine?.expired || !mine.validUntil) return null;
  const day = new Date(mine.validUntil).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  return (
    <View
      accessibilityRole="alert"
      style={[
        { borderRadius: 16, borderWidth: 1, borderColor: `${colors.orange}55`, backgroundColor: `${colors.orange}1F`, padding: 14, marginTop: 12 },
        style,
      ]}
    >
      <Text style={{ color: colors.text, fontSize: 14, fontWeight: "800" }}>Your LMS access ended on {day}</Text>
      <Text style={{ color: colors.text, opacity: 0.75, fontSize: 12.5, marginTop: 3 }}>
        Your lessons are paused.{" "}
        <Text style={{ fontWeight: "700", textDecorationLine: "underline" }} onPress={() => void Linking.openURL("mailto:info@uniklife.com")}>
          Email info@uniklife.com
        </Text>{" "}
        to renew or extend your access.
      </Text>
    </View>
  );
}
