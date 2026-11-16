/* ---------------------------------------------------------------------------
   Stream-limit overlay (Netflix-style) for the lesson player.

   Reads the lease owned by PlayerProvider. Renders nothing while the stream
   is fine; when the account is already watching on its limit of devices it
   covers the video with the choice to stop one of them, and when another
   device took this stream over it offers "Watch here".

   The video area is always dark, so the overlay is a dark scrim in both
   themes; the accent comes from the theme.
--------------------------------------------------------------------------- */
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Touchable } from "@/components/ui/press";
import { AppIcon } from "@/components/ui/app-icon";
import { usePlayer } from "@/providers/player-provider";
import { useTheme } from "@/providers/theme-provider";
import { toastError } from "@/lib/feedback";

export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function StreamLimitOverlay() {
  const { stream } = usePlayer();
  const { colors } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);

  if (stream.state !== "blocked" && stream.state !== "ended") return null;

  const takeOver = async (leaseId: string) => {
    setBusy(leaseId);
    try {
      await stream.takeOverAndPlay(leaseId);
    } catch {
      toastError("Could not stop that stream", "Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  if (stream.state === "ended") {
    return (
      <View style={styles.scrim}>
        <AppIcon name="alert-circle-outline" size={28} color="#fff" strokeWidth={2} />
        <Text style={styles.title}>Playback stopped</Text>
        <Text style={styles.body}>This account started watching on another device.</Text>
        <Touchable
          onPress={stream.watchHere}
          style={[styles.primary, { backgroundColor: colors.blue }]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Watch here</Text>
        </Touchable>
      </View>
    );
  }

  const n = stream.active.length;
  return (
    <View style={styles.scrim}>
      <Text style={styles.title}>
        {`Watching on ${n} other device${n === 1 ? "" : "s"}`}
      </Text>
      <Text style={styles.body}>
        {`Your limit is ${n}. Stop one of them to watch here.`}
      </Text>
      <View style={styles.list}>
        {stream.active.map((a) => (
          <View key={a.lease_id} style={styles.row}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {a.device_name || "Another device"}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {`Playing · active ${ago(a.heartbeat_at)}`}
              </Text>
            </View>
            <Touchable
              onPress={() => void takeOver(a.lease_id)}
              disabled={!!busy}
              style={[styles.rowBtn, { backgroundColor: colors.blue }, busy && busy !== a.lease_id && { opacity: 0.5 }]}
              accessibilityLabel={`Stop ${a.device_name || "that device"} and watch here`}
            >
              {busy === a.lease_id ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.rowBtnText}>Stop it and watch here</Text>
              )}
            </Touchable>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(0,0,0,0.86)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    gap: 6,
    zIndex: 50,
    elevation: 50,
  },
  title: { color: "#fff", fontSize: 16, fontWeight: "800", textAlign: "center" },
  body: { color: "rgba(255,255,255,0.75)", fontSize: 13, textAlign: "center", lineHeight: 18 },
  primary: { marginTop: 8, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 9 },
  primaryText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  list: { alignSelf: "stretch", marginTop: 6, gap: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  rowTitle: { color: "#fff", fontSize: 13, fontWeight: "700" },
  rowMeta: { color: "rgba(255,255,255,0.6)", fontSize: 11 },
  rowBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minWidth: 60, alignItems: "center" },
  rowBtnText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
