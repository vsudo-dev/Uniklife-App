/**
 * Product / business "Get quote" enquiry — web EnquiryModal parity (mobile).
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import {
  createBusinessEnquiry,
  createProductEnquiry,
  isRealId,
} from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastSuccess, toastWarn } from "@/lib/feedback";

type Props = {
  visible: boolean;
  onClose: () => void;
  productId?: string;
  businessId?: string;
  productTitle?: string;
  sellerName?: string;
  onSent?: () => void;
};

export function EnquirySheet({
  visible,
  onClose,
  productId,
  businessId,
  productTitle,
  sellerName,
  onSent,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const [qty, setQty] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function handleClose() {
    if (busy) return;
    setQty("");
    setMessage("");
    onClose();
  }

  async function submit() {
    const hasProduct = !!(productId && isRealId(productId));
    const hasBusiness = !!(businessId && isRealId(businessId));
    if (!hasProduct && !hasBusiness) {
      return toastWarn(
        "Not linked yet",
        "This listing is not published to the marketplace yet. Message them instead.",
      );
    }
    if (!message.trim() && !qty.trim()) {
      return toastWarn("Add details", "Enter quantity or a short message for the seller.");
    }
    setBusy(true);
    const res = hasProduct
      ? await createProductEnquiry({
          productId: productId!,
          quantity: qty.trim(),
          message: message.trim(),
        })
      : await createBusinessEnquiry({
          businessId: businessId!,
          quantity: qty.trim(),
          message: message.trim(),
        });
    setBusy(false);
    if (res.error) {
      return toastError("Could not send enquiry", res.error);
    }
    toastSuccess("Enquiry sent", "The seller will see this in their business workspace.");
    onSent?.();
    setQty("");
    setMessage("");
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
              <Text style={styles.title}>Request a quote</Text>
              <Text style={styles.sub} numberOfLines={2}>
                {[productTitle, sellerName].filter(Boolean).join(" · ") || "Product enquiry"}
              </Text>
            </View>
            <Touchable onPress={handleClose} hitSlop={12} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.muted} />
            </Touchable>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>Quantity</Text>
            <TextInput
              value={qty}
              onChangeText={setQty}
              placeholder="e.g. 2,000 pcs"
              placeholderTextColor={colors.muted3}
              style={styles.input}
            />
            <Text style={styles.label}>Message</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Specs, delivery city, timeline…"
              placeholderTextColor={colors.muted3}
              style={[styles.input, styles.inputMulti]}
              multiline
              textAlignVertical="top"
            />
            <Touchable
              onPress={() => void submit()}
              disabled={busy}
              style={[styles.submit, busy && { opacity: 0.6 }]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.submitText}>Send enquiry</Text>
              )}
            </Touchable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  backdrop: { flex: 1, justifyContent: "flex-end" as const },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: c.overlay,
  },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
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
  form: { padding: 16, gap: 8 },
  label: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
    marginTop: 4,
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
  inputMulti: { minHeight: 88, paddingTop: 11 },
  submit: {
    marginTop: 12,
    backgroundColor: c.market,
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
