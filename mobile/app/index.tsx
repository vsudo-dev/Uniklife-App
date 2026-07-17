import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useSession } from "@/providers/session-provider";
import { colors } from "@/lib/theme";

/** Never return null — blank white freezes feel like a crash. */
export default function Index() {
  const { session, loading } = useSession();

  if (loading) {
    return (
      <View style={styles.boot}>
        <Text style={styles.logo}>unikbiz</Text>
        <ActivityIndicator color={colors.blue} style={{ marginTop: 18 }} />
        <Text style={styles.hint}>Loading…</Text>
      </View>
    );
  }

  return <Redirect href={session ? "/(tabs)/home" : "/(auth)/login"} />;
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    fontSize: 32,
    fontWeight: "900",
    color: colors.blue,
    letterSpacing: -1,
  },
  hint: {
    marginTop: 12,
    color: colors.muted,
    fontWeight: "600",
    fontSize: 13,
  },
});
