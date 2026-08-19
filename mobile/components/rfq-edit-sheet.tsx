/**
 * Edit a requirement you posted — native.
 *
 * The same fields the web modal offers, and the same ones the server accepts:
 * `update_my_rfq` (migration 0123) has an explicit column whitelist, because
 * the RLS policy on `rfqs` is FOR ALL and a plain table update would let a
 * client rewrite admin_status, quote_count or awarded_quote_id.
 *
 * Only reachable while the requirement is open — once a supplier has won it,
 * the specification is what they agreed to.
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
import { updateMyRfq, type MyRfq } from "@/lib/rfq";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function RfqEditSheet({
  rfq,
  onClose,
  onSaved,
}: {
  rfq: MyRfq | null;
  onClose: () => void;
  onSaved: (patch: Partial<MyRfq>) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [budget, setBudget] = useState("");
  const [quantity, setQuantity] = useState("");
  const [saving, setSaving] = useState(false);

  /* Re-seed per requirement, so the form never shows the previous one's
     values for a frame. "—" is a display placeholder, not a value. */
  useEffect(() => {
    if (!rfq) return;
    const real = (v: string) => (v && v !== "—" ? v : "");
    setTitle(rfq.title ?? "");
    setCategory(real(rfq.category));
    setCity(real(rfq.city));
    setBudget(real(rfq.budget));
    setQuantity(real(rfq.quantity));
  }, [rfq]);

  async function save() {
    if (!rfq) return;
    const clean = title.trim();
    if (!clean) {
      toastError("Give the requirement a title");
      return;
    }
    setSaving(true);
    const res = await updateMyRfq(rfq.id, {
      title: clean,
      category: category.trim(),
      city: city.trim(),
      budget: budget.trim(),
      quantity: quantity.trim(),
    });
    setSaving(false);
    if (res.error) {
      toastError("Could not save", res.error);
      return;
    }
    haptic("success");
    onSaved({
      title: res.title || clean,
      category: category.trim() || rfq.category,
      city: city.trim() || rfq.city,
      budget: budget.trim() || rfq.budget,
      quantity: quantity.trim() || rfq.quantity,
    });
    toastSuccess("Requirement updated");
    onClose();
  }

  return (
    <Modal
      visible={!!rfq}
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
            <Text style={s.title}>Edit requirement</Text>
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
            <Field label="What you need">
              <TextInput
                style={s.input}
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. 500 galvanised mounting brackets"
                placeholderTextColor={colors.muted3 as string}
                multiline
              />
            </Field>
            <Field label="Category">
              <TextInput
                style={s.input}
                value={category}
                onChangeText={setCategory}
                placeholder="Manufacturing"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>
            <Field label="City">
              <TextInput
                style={s.input}
                value={city}
                onChangeText={setCity}
                placeholder="Hyderabad"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>
            <Field label="Quantity">
              <TextInput
                style={s.input}
                value={quantity}
                onChangeText={setQuantity}
                placeholder="500 pcs"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>
            <Field label="Budget">
              <TextInput
                style={s.input}
                value={budget}
                onChangeText={setBudget}
                placeholder="₹2,00,000"
                placeholderTextColor={colors.muted3 as string}
              />
            </Field>

            {/* Said once, plainly: the requirement is public and so is the edit. */}
            <Text style={s.note}>
              Suppliers see these changes straight away, and the post in the feed
              is updated to match.
            </Text>
          </ScrollView>

          <Touchable
            onPress={() => void save()}
            disabled={saving}
            scaleTo={0.97}
            haptics="medium"
            accessibilityLabel="Save changes"
            style={[s.saveBtn, saving && s.saveBtnBusy]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={s.saveText}>Save changes</Text>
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
    justifyContent: "space-between" as const,
    marginBottom: 6,
  },
  title: { fontSize: 17, fontWeight: "800" as const, color: c.text },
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
