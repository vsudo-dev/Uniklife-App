/* Special programme (0280) UI for the app: the card/page badge, and the
   course-page notice ("ends on …" within 30 days, "ended on …" after; staff see
   "Only visible to: …"). Never a locked placeholder — the database already
   hides special courses from non-members. Mirrors
   frontend/src/components/learning/programme-access-notice.tsx. */
import { useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";

import { alpha } from "@/lib/color";
import { fetchStaffGroupNames, type CourseGroupAccess } from "@/lib/special-programmes";
import { useTheme } from "@/providers/theme-provider";

export { useCourseGroupAccess } from "@/lib/special-programmes";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function SpecialProgrammeBadge({ compact }: { compact?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        backgroundColor: alpha(colors.blue, 0.14),
        paddingHorizontal: compact ? 7 : 10,
        paddingVertical: compact ? 2 : 4,
      }}
    >
      <Text style={{ color: colors.blue, fontSize: compact ? 10 : 11, fontWeight: "800" }}>Special programme</Text>
    </View>
  );
}

export function ProgrammeAccessNotice({
  access,
  courseTitle,
  audienceGroups,
}: {
  access: CourseGroupAccess | null;
  courseTitle: string;
  audienceGroups?: string[];
}) {
  const { colors } = useTheme();
  const [staffNames, setStaffNames] = useState<string[] | null>(null);
  const key = (audienceGroups ?? []).join(",");

  useEffect(() => {
    if (!key) return;
    let live = true;
    void fetchStaffGroupNames(key.split(",")).then((n) => live && setStaffNames(n));
    return () => {
      live = false;
    };
  }, [key]);

  if (staffNames) {
    return (
      <View style={{ borderRadius: 12, borderWidth: 1, borderColor: alpha(colors.blue, 0.3), backgroundColor: alpha(colors.blue, 0.08), padding: 10 }}>
        <Text style={{ color: colors.text, fontSize: 12.5 }}>
          <Text style={{ fontWeight: "800" }}>Special programme.</Text> Only visible to:{" "}
          {staffNames.length ? staffNames.join(", ") : "the selected programmes"} (and staff).
        </Text>
      </View>
    );
  }

  if (!access?.validUntil) return null;
  const ms = new Date(access.validUntil).getTime() - Date.now();
  if (!access.expired && ms > 30 * 864e5) return null;
  return (
    <View style={{ borderRadius: 12, borderWidth: 1, borderColor: alpha(colors.orange, 0.3), backgroundColor: alpha(colors.orange, 0.1), padding: 12 }}>
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: "800" }}>
        Your access to {courseTitle} {access.expired ? "ended" : "ends"} on {day(access.validUntil)}
      </Text>
      <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }}>
        {access.expired ? "Its lessons are paused. " : ""}Email{" "}
        <Text style={{ color: colors.blue, fontWeight: "700" }} onPress={() => void Linking.openURL("mailto:info@uniklife.com")}>
          info@uniklife.com
        </Text>{" "}
        to renew or extend it.
      </Text>
    </View>
  );
}
