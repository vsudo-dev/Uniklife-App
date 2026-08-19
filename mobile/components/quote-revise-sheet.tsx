/**
 * Revise a quotation you sent — native.
 *
 * Only reachable while the buyer has not decided. Once accepted, the quotation
 * is not an offer any more — it is what both sides agreed to — and the server
 * refuses the change (migration 0125).
 *
 * The fields are exactly the ones `revise_my_quote` whitelists. Who it is from,
 * which requirement it answers and its status are not the supplier's to move.
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { Ionicons } from "@expo/vector-icons";
import { Touchable } from "@/components/ui/press";
import { toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { reviseMyQuote, type MyQuote } from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function QuoteReviseSheet({
  quote,
  onClose,
  onSaved,
}: {
  quote: MyQuote | null;
  onClose: () => void;
  onSaved: (patch: Partial<MyQuote>) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  const [item, setItem] = useState("");
  const [total, setTotal] = useState("");
  const [leadTime, setLeadTime] = useState("");
  const [terms, setTerms] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!quote) return;
    setItem(quote.item ?? "");
    setTotal(quote.total ? String(quote.total) : "");
    setLeadTime(quote.leadTime ?? "");
    setTerms(quote.terms ?? "");
  }, [quote]);

  async function save() {
    if (!quote) return;
    const cleanItem = item.trim();
    if (!cleanItem) {
      toastError("Say what you are quoting for");
      return;
    }
    /* Parsed so a typo becomes a message rather than a silent zero — people
       type "12,000" and "₹12000" into a price box. */
    const parsed = Number(total.replace(/[^0-9.]/g, ""));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toastError("Enter the quoted amount");
      return;
    }

    setSaving(true);
    const { error } = await reviseMyQuote(quote.id, {
      item: cleanItem,
      total: parsed,
      leadTime: leadTime.trim(),
      terms: terms.trim(),
    });
    setSaving(false);
    if (error) {
      toastError("Could not save", error);
      return;
    }
    haptic("success");
    onSaved({
      item: cleanItem,
      total: parsed,
      leadTime: leadTime.trim() || quote.leadTime,
      terms: terms.trim() || quote.terms,
    });
    toastSuccess("Quotation revised", "The buyer sees the new terms");
    onClose();
  }

  return (
    <Modal
      visible={!!quote}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={s.backdrop} onPress={onClose} />
      {/* Plain View: the sheet below is already lifted by useKeyboardInset().
          Stacking both corrections pushed it a whole keyboard too high on iOS. */}
      <View style={s.wrap}>
        <View style={[s.sheet, { marginBottom: kb, paddingBottom: kb > 0 ? 12 + 8 : Math.max(insets.bottom, 12) + 8 }]}>
          <View style={s.grabber} />
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Revise quotation</Text>
              {quote?.rfq?.title ? (
                <Text style={s.sub} numberOfLines={1}>
                  For {quote.rfq.title}
                </Text>
              ) : null}
            </View>
            <Touchable
              onPress={onClose}
              hitSlop={10}
              scaleTo={0.9}
              accessibilityLabel="Close"
              style={s.closeBtn}
            >
              <Ionicons name="close" size={19} color={colors.muted as string} />
            </Touchable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={s.body}
          >
            <Field label="What you are quoting for">
              <TextInput
                style={s.input}
                value={item}
                onChangeText={setItem}
                placeholder="e.g. 500 galvanised brackets, delivered"
                placeholderTextColor={colors.muted3 as string}
                multiline
              />
            </Field>
            <Field label="Total (₹)">
              <TextInput
                style={s.input}
                value={total}
                onChangeText={setTotal}
                keyboardType="decimal-pad"
                placeholder="120000"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>
            <Field label="Lead time">
              <TextInput
                style={s.input}
                value={leadTime}
                onChangeText={setLeadTime}
                placeholder="10-14 days"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>
            <Field label="Terms">
              <TextInput
                style={[s.input, s.inputTall]}
                value={terms}
                onChangeText={setTerms}
                placeholder="50% advance, balance on delivery"
                placeholderTextColor={colors.muted3 as string}
                multiline
              />
            </Field>

            <Text style={s.note}>
              The buyer sees the revised quotation straight away, in the same
              place the original one landed.
            </Text>
          </ScrollView>

          <Touchable
            onPress={() => void save()}
            disabled={saving}
            scaleTo={0.97}
            haptics="medium"
            accessibilityLabel="Save revision"
            style={[s.saveBtn, saving && s.saveBtnBusy]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={s.saveText}>Save revision</Text>
            )}
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      {children}
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  wrap: { flex: 1, justifyContent: "flex-end" as const },
  sheet: {
    backgroundColor: c.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: "continuous" as const,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: "88%" as const,
  },
  grabber: {
    alignSelf: "center" as const,
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: c.border,
    marginBottom: 10,
  },
  head: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 6,
  },
  title: { fontSize: 17, fontWeight: "800" as const, color: c.text },
  sub: { fontSize: 12, color: c.muted, marginTop: 1 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  body: { paddingBottom: 12, gap: 12 },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: "700" as const, color: c.muted },
  input: {
    backgroundColor: c.card2,
    borderRadius: 12,
    borderCurve: "continuous" as const,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: c.text,
    minHeight: 44,
  },
  inputTall: { minHeight: 74, textAlignVertical: "top" as const },
  note: { fontSize: 12, lineHeight: 17, color: c.muted, marginTop: 2 },
  saveBtn: {
    marginTop: 4,
    minHeight: 48,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  saveBtnBusy: { opacity: 0.7 },
  saveText: { color: "#fff", fontSize: 15, fontWeight: "800" as const },
}));
