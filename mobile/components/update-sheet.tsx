import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Rocket, X, CheckCircle2, Download } from "@/components/ui/app-icon";
import { shadow } from "@/lib/shadow";
import { openStoreUpdate, type AndroidRelease, type CurrentVersion } from "@/lib/app-update";
import { toastError } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

/**
 * Update bottom sheet — shown when a newer release is published.
 *
 * It shows a progress bar because on the sideload build the APK really is
 * downloaded here, and it is ~160 MB: a bare spinner for that long reads as a
 * hang. On the Play build `openStoreUpdate` opens the listing and returns
 * immediately, so `pct` simply stays null and the spinner is the right
 * affordance. One component, both routes, decided by whether progress is
 * ever reported.
 */
export function UpdateSheet({
  visible,
  release,
  current,
  onClose,
}: {
  visible: boolean;
  release: AndroidRelease | null;
  current: CurrentVersion;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [launched, setLaunched] = useState(false);
  const [pct, setPct] = useState<number | null>(null);

  if (!release) return null;

  const notes = release.notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean);

  async function update() {
    setBusy(true);
    setPct(null);
    const res = await openStoreUpdate(release!, (f) => setPct(f));
    setBusy(false);
    setPct(null);
    if (!res.ok) {
      toastError("Couldn’t start the update", res.error || "Try again.");
      return;
    }
    setLaunched(true);
  }


  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={busy ? undefined : onClose}>
      <Pressable style={s.backdrop} onPress={busy ? undefined : onClose} />
      <View style={[s.sheet, { paddingBottom: 20 + insets.bottom }]}>
        <View style={s.grabber} />

        <View style={s.head}>
          <View style={s.iconWrap}>
            <Rocket size={22} color={colors.blue} strokeWidth={2} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Update available</Text>
            <Text style={s.sub}>
              v{current.versionName} → v{release.versionName}
              {release.sizeMb ? ` · ${release.sizeMb} MB` : ""}
            </Text>
          </View>
          {!busy ? (
            <Touchable onPress={onClose} hitSlop={8}>
              <X size={22} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          ) : null}
        </View>

        {notes.length > 0 ? (
          <ScrollView style={s.notes} contentContainerStyle={{ gap: 8 }}>
            <Text style={s.notesLabel}>What's new</Text>
            {notes.map((n, i) => (
              <View key={i} style={s.noteRow}>
                <View style={s.noteDot} />
                <Text style={s.noteText}>{n}</Text>
              </View>
            ))}
          </ScrollView>
        ) : null}

        {launched ? (
          <View style={s.launchedBlock}>
            <CheckCircle2 size={18} color={colors.green} fill={colors.green} />
            <Text style={s.launchedText}>
              Finish installing from your downloads, then reopen Uniklife.
            </Text>
          </View>
        ) : null}

        <View style={s.actions}>
          {!launched ? (
            <>
              {!release.mandatory ? (
                <Touchable style={s.later} onPress={onClose} disabled={busy}>
                  <Text style={s.laterText}>Later</Text>
                </Touchable>
              ) : null}
              <Touchable
                style={[s.update, { backgroundColor: colors.blue }, busy && { opacity: 0.7 }]}
                onPress={() => void update()}
                disabled={busy}
              >
                {busy ? (
                  pct === null ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={s.updateText}>{Math.round(pct * 100)}%</Text>
                  )
                ) : (
                  <>
                    <Download size={16} color="#fff" strokeWidth={2.2} />
                    <Text style={s.updateText}>Update now</Text>
                  </>
                )}
              </Touchable>
            </>
          ) : (
            <Touchable style={[s.update, { backgroundColor: colors.blue }]} onPress={onClose}>
              <Text style={s.updateText}>Done</Text>
            </Touchable>
          )}
        </View>

        {busy && pct !== null ? (
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>
        ) : null}

        {release.mandatory && !launched ? (
          <Text style={s.mandatory}>This is a required update.</Text>
        ) : null}
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    overflow: "hidden",
    marginTop: 12,
  },
  fill: { height: "100%", borderRadius: 2, backgroundColor: colors.blue },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    boxShadow: shadow(0, -4, 24, "#000", 0.2),
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 5,
    borderRadius: 999,
    backgroundColor: colors.border,
    marginBottom: 14,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.softBlue,
  },
  title: { color: colors.text, fontWeight: "800", fontSize: 16 },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  notes: { maxHeight: 200, marginTop: 16 },
  notesLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  noteRow: { flexDirection: "row", gap: 9, alignItems: "flex-start" },
  noteDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.blue, marginTop: 6 },
  noteText: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 19 },
  launchedBlock: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    marginTop: 16,
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 12,
  },
  launchedText: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: "row", gap: 10, marginTop: 20 },
  later: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  laterText: { color: colors.text, fontWeight: "800", fontSize: 14 },
  update: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 13,
    borderRadius: 14,
  },
  updateText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  mandatory: { color: colors.muted, fontSize: 12, textAlign: "center", marginTop: 12 },
}));
