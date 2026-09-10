/**
 * Communities are officially managed by platform admins.
 * Users can browse and join channels, but cannot create their own.
 */
import { View, Text, StyleSheet } from "react-native";
import { router } from "expo-router";
import { CreateSheetScreen } from "@/components/create-sheet";
import { ShieldCheck, ArrowRight } from "@/components/ui/app-icon";

export default function CommunityScreen() {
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
          <ShieldCheck size={28} color="#14406E" />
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

const s = StyleSheet.create({
  noticeCard: {
    alignItems: "center",
    padding: 24,
    borderRadius: 20,
    backgroundColor: "rgba(20, 64, 110,0.06)",
    borderWidth: 1,
    borderColor: "rgba(20, 64, 110,0.18)",
    marginVertical: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(20, 64, 110,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  noticeTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 8,
    textAlign: "center",
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 20,
    color: "#475569",
    textAlign: "center",
    marginBottom: 10,
  },
  noticeSubtext: {
    fontSize: 12,
    lineHeight: 18,
    color: "#14406E",
    fontWeight: "600",
    textAlign: "center",
  },
});

