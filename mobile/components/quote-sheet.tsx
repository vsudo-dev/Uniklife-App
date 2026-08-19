/**
 * Send quotation on an RFQ — web QuoteModal parity.
 */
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
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { sendQuote } from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastSuccess, toastWarn } from "@/lib/feedback";

type Props = {
  visible: boolean;
  onClose: () => void;
  rfqId: string;
  rfqTitle?: string;
  buyerName?: string;
  defaultItem?: string;
  onSent?: (ref?: string) => void;
};

export function QuoteSheet({
  visible,
  onClose,
  rfqId,
  rfqTitle,
  buyerName,
  defaultItem = "",
  onSent,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  const [item, setItem] = useState(defaultItem);
  const [total, setTotal] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [terms, setTerms] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setItem(defaultItem);
    setTotal("");
    setLeadTime("");
    setTerms("");
    setMessage("");
    setBusy(false);
  }

  function handleClose() {
    if (busy) return;
    reset();
    onClose();
  }

  async function submit() {
    const amount = Number(total.replace(/[^0-9.]/g, ""));
    if (!item.trim()) {
      return toastWarn("Missing item", "Describe what you're quoting for.");
    }
    if (!amount || amount <= 0) {
      return toastWarn("Missing price", "Enter your quoted amount in ₹.");
    }
    setBusy(true);
    const res = await sendQuote({
      rfqId,
      item: item.trim(),
      total: amount,
      leadTime: leadTime.trim(),
      terms: terms.trim(),
      message: message.trim(),
    });
    setBusy(false);
    if (res.error) {
      return toastError("Could not send quote", res.error);
    }
    toastSuccess(
      "Quotation sent",
      res.ref
        ? `Quote ${res.ref} is in the buyer's Messages.`
        : "Your quote is in the buyer's Messages.",
    );
    onSent?.(res.ref);
    reset();
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={handleClose}>
      {/* Plain View, not KeyboardAvoidingView: the sheet is already lifted by
          useKeyboardInset(). Keeping both stacked the two corrections on iOS
          and pushed the sheet a whole keyboard too high. */}
      <View style={styles.backdrop}>
        <Pressable style={styles.scrim} onPress={handleClose} />
        <View style={[styles.sheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) }]}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Send a quotation</Text>
              {(rfqTitle || buyerName) && (
                <Text style={styles.sub} numberOfLines={2}>
                  {rfqTitle ? `For “${rfqTitle}”` : ""}
                  {rfqTitle && buyerName ? " · " : ""}
                  {buyerName || ""}
                </Text>
              )}
            </View>
            <Touchable onPress={handleClose} hitSlop={12} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Touchable>
          </View>

          <ScrollView contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.form}
          >
            <Field
              label="What are you quoting? *"
              value={item}
              onChangeText={setItem}
              placeholder="e.g. 5,000 cotton tote bags, 12oz"
            />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Your price (₹) *"
                  value={total}
                  onChangeText={setTotal}
                  placeholder="185000"
                  keyboardType="numeric"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Lead time"
                  value={leadTime}
                  onChangeText={setLeadTime}
                  placeholder="12 days"
                />
              </View>
            </View>
            <Field
              label="Payment / terms"
              value={terms}
              onChangeText={setTerms}
              placeholder="50% advance, balance on delivery"
            />
            <Field
              label="Note to buyer"
              value={message}
              onChangeText={setMessage}
              placeholder="Samples, capacity, certifications…"
              multiline
            />

            <View style={styles.hint}>
              <Ionicons name="document-text-outline" size={14} color={colors.orange} />
              <Text style={styles.hintText}>
                Your quotation goes to the buyer&apos;s Messages. If they accept it, the
                requirement is awarded to you.
              </Text>
            </View>

            <Touchable
              onPress={() => void submit()}
              disabled={busy}
              style={[styles.submit, busy && { opacity: 0.6 }]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitText}>Send quotation</Text>
              )}
            </Touchable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "numeric";
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3}
        style={[styles.input, multiline && styles.inputMulti]}
        multiline={multiline}
        keyboardType={keyboardType}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end" as const,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
  },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "92%",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  handle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginTop: 10,
    marginBottom: 4,
  },
  head: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  title: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.3,
  },
  sub: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  form: {
    padding: 16,
    gap: 12,
    paddingBottom: 24,
  },
  field: { gap: 6 },
  label: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.inputBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.text,
  },
  inputMulti: {
    minHeight: 80,
    paddingTop: 11,
  },
  row: {
    flexDirection: "row" as const,
    gap: 10,
  },
  hint: {
    flexDirection: "row" as const,
    gap: 8,
    backgroundColor: c.softOrange,
    borderRadius: 12,
    padding: 12,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500" as const,
    color: c.muted,
  },
  submit: {
    marginTop: 4,
    backgroundColor: c.orange,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    minHeight: 48,
  },
  submitText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
}));
