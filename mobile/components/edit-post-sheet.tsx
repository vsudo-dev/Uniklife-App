import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Edit3, X } from "@/components/ui/app-icon";
import { editPostRemote } from "@/lib/feed";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const MAX = 5000;

type Props = {
  visible: boolean;
  onClose: () => void;
  postId: string;
  /** Raw post text (kept verbatim so structured RFQ/product lines survive the edit). */
  initialText: string;
  /** Whether media/poll lets the post be saved with empty text. */
  allowEmpty?: boolean;
  onSaved?: (next: { text: string; editedAt: string }) => void;
};

/** Author edit sheet — bottom slide, styled to match the report sheet. */
export function EditPostSheet({
  visible,
  onClose,
  postId,
  initialText,
  allowEmpty = false,
  onSaved,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  const [text, setText] = useState(initialText);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track keyboard height ourselves: inside a Modal (own window) with the app's
  // "pan" keyboard mode, KeyboardAvoidingView does nothing, so we lift the sheet.
  const [kbHeight, setKbHeight] = useState(0);

  useEffect(() => {
    if (visible) {
      setText(initialText);
      setError(null);
      setSaving(false);
    }
  }, [visible, initialText]);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = Keyboard.addListener(showEvt, (e) =>
      setKbHeight(e.endCoordinates?.height ?? 0),
    );
    const onHide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  const canSave = (text.trim().length > 0 || allowEmpty) && !saving;

  async function save() {
    if (!canSave) {
      if (!allowEmpty && !text.trim()) setError("Write something before saving");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await editPostRemote(postId, text);
    setSaving(false);
    if (res.error || !res.editedAt) {
      setError(res.error || "Could not save changes");
      return;
    }
    onSaved?.({ text: text.trim(), editedAt: res.editedAt });
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              marginBottom: kbHeight,
              paddingBottom: kbHeight > 0 ? 16 : Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.icon}>
              <Edit3 size={18} color={colors.blue} strokeWidth={2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Edit post</Text>
              <Text style={styles.sub} numberOfLines={1}>
                Your edit will show an “Edited” label
              </Text>
            </View>
            <Touchable onPress={onClose} hitSlop={10} style={styles.close}>
              <X size={20} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          </View>

          <TextInput
            value={text}
            onChangeText={(v) => setText(v.slice(0, MAX))}
            placeholder="What’s on your mind?"
            placeholderTextColor={colors.muted}
            multiline
            autoFocus
            style={styles.input}
          />
          <View style={styles.counterRow}>
            {error ? (
              <Text style={styles.error}>{error}</Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            <Text style={styles.counter}>
              {text.length.toLocaleString()} / {MAX.toLocaleString()}
            </Text>
          </View>

          <Touchable
            onPress={() => void save()}
            disabled={!canSave}
            style={[styles.submit, !canSave && styles.submitOff]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitText}>Save changes</Text>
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
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.blueSoft,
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
  input: {
    minHeight: 140,
    maxHeight: 320,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    color: colors.text,
    fontSize: 14,
    lineHeight: 22,
    textAlignVertical: "top",
    backgroundColor: colors.card,
  },
  counterRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 10,
  },
  counter: { color: colors.muted, fontSize: 11, fontWeight: "600" },
  error: { color: colors.danger, fontWeight: "700", fontSize: 14, flex: 1 },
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
