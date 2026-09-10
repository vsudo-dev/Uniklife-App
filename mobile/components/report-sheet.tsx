import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { REPORT_REASONS, submitReport } from "@/lib/feed";
import { Flag, X } from "@/components/ui/app-icon";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type Props = {
  visible: boolean;
  onClose: () => void;
  subjectId: string;
  subjectLabel?: string;
  onSubmitted?: () => void;
};

export function ReportSheet({
  visible,
  onClose,
  subjectId,
  subjectLabel,
  onSubmitted,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();

  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [reason, setReason] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetAndClose() {
    setReason(null);
    setDetail("");
    setError(null);
    setSaving(false);
    onClose();
  }

  async function submit() {
    if (!reason) {
      setError("Choose a reason");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await submitReport({
      subjectType: "post",
      subjectId,
      reason,
      detail,
      subjectLabel,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSubmitted?.();
    resetAndClose();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={resetAndClose}>
      {/* Plain View, not KeyboardAvoidingView: the sheet is already lifted by
          useKeyboardInset(). Keeping both stacked the two corrections on iOS
          and pushed the sheet a whole keyboard too high. */}
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={resetAndClose} />
        <View style={[styles.sheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.flagIcon}>
              <Flag size={18} color={colors.danger} strokeWidth={2.2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Report post</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {subjectLabel ? `About ${subjectLabel}` : "Help us keep the network safe"}
              </Text>
            </View>
            <Touchable onPress={resetAndClose} hitSlop={10} style={styles.close}>
              <X size={20} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          </View>

          <ScrollView contentInsetAdjustmentBehavior="automatic" showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
            <Text style={styles.section}>Why are you reporting this?</Text>
            {REPORT_REASONS.map((r) => {
              const on = reason === r.id;
              return (
                <Touchable
                  key={r.id}
                  onPress={() => setReason(r.id)}
                  style={[styles.reason, on && styles.reasonOn]}
                >
                  <View style={[styles.radio, on && styles.radioOn]}>
                    {on ? <View style={styles.radioDot} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.reasonLabel, on && { color: colors.blue }]}>{r.label}</Text>
                    <Text style={styles.reasonHint}>{r.hint}</Text>
                  </View>
                </Touchable>
              );
            })}

            <Text style={[styles.section, { marginTop: 14 }]}>Details (optional)</Text>
            <TextInput
              value={detail}
              onChangeText={setDetail}
              placeholder="Anything else we should know?"
              placeholderTextColor={colors.muted}
              multiline
              style={styles.detail}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>

          <Touchable
            onPress={() => void submit()}
            disabled={saving || !reason}
            style={[styles.submit, (!reason || saving) && styles.submitOff]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>Submit report</Text>
            )}
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: "88%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 12,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  flagIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#F5EFE0",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.text, fontSize: 16, fontWeight: "800" },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2, fontWeight: "600" },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
  },
  section: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    backgroundColor: colors.card,
  },
  reasonOn: {
    borderColor: colors.blue,
    backgroundColor: colors.softBlue,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: colors.blue },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.blue,
  },
  reasonLabel: { color: colors.text, fontWeight: "800", fontSize: 14 },
  reasonHint: { color: colors.muted, fontSize: 12, marginTop: 2, lineHeight: 16 },
  detail: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    color: colors.text,
    fontSize: 14,
    textAlignVertical: "top",
    backgroundColor: colors.card,
  },
  error: { color: colors.danger, marginTop: 10, fontWeight: "700", fontSize: 14 },
  submit: {
    marginTop: 14,
    backgroundColor: colors.blue,
    borderRadius: 14,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  submitOff: { opacity: 0.45 },
  submitText: { color: "#fff", fontWeight: "800", fontSize: 14 },
}));
