/**
 * Communities are officially managed by platform admins.
 * Users can browse and join channels, but cannot create their own.
 */
import { View, Text } from "react-native";
import { CommunityGate } from "@/components/community-gate";
import { router } from "expo-router";
import { CreateSheetScreen } from "@/components/create-sheet";
import { ShieldCheck } from "@/components/ui/app-icon";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export default function CommunityScreenGated() {
  return (
    <CommunityGate>
      <CommunityScreen />
    </CommunityGate>
  );
}

function CommunityScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <CreateSheetScreen
      title="Official Communities"
      subtitle="Curated by Uniklife platform administrators"
      actionLabel="Explore Communities"
      actionIcon="arrow-forward"
      canSubmit={true}
      submitting={false}
      onSubmit={() => {
        router.replace("/(tabs)/clubs" as never);
      }}
    >
      <View style={s.noticeCard}>
        <View style={s.iconCircle}>
          <ShieldCheck size={28} color={colors.blue} />
        </View>
        <Text style={s.noticeTitle}>Admin-Curated Channels</Text>
        <Text style={s.noticeText}>
          To maintain high trust, verified directory quality, and fraud prevention across Indian business clusters, community channels are exclusively created and verified by Uniklife administrators.
        </Text>
        <Text style={s.noticeSubtext}>
          You can freely browse, search, and 1-tap join any official district or industry channel.
        </Text>
      </View>
    </CreateSheetScreen>
  );
}

const useStyles = createThemedStyles((c) => ({
  noticeCard: {
    alignItems: "center" as const,
    padding: 24,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    borderWidth: 1,
    borderColor: c.border,
    marginVertical: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: c.softBlue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 16,
  },
  noticeTitle: {
    fontSize: 17,
    fontWeight: "800" as const,
    color: c.text,
    marginBottom: 8,
    textAlign: "center" as const,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 20,
    color: c.muted,
    textAlign: "center" as const,
    marginBottom: 10,
  },
  noticeSubtext: {
    fontSize: 12,
    lineHeight: 18,
    color: c.blue,
    fontWeight: "600" as const,
    textAlign: "center" as const,
  },
}));

