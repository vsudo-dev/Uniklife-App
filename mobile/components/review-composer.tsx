/**
 * Write / edit a business review.
 *
 * The Reviews tab was read-only and entirely fabricated, so there was no way for
 * a real review to ever exist on mobile. One review per person per business:
 * reopening this pre-fills the existing rating so it reads as an edit, not a
 * second review, matching what submitBusinessReview does on the server.
 *
 * Follows the app's established sheet pattern (native slide, scrim and panel as
 * siblings, KeyboardAvoidingView) rather than inventing a new one.
 */
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { X, Star } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import {
  fetchMyBusinessReview,
  submitBusinessReview,
} from "@/lib/business-reviews";
import { onColor } from "@/lib/color";
import { toastError, toastSuccess } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function ReviewComposer({
  visible,
  business,
  onClose,
  onSaved,
}: {
  visible: boolean;
  business: { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  // Pre-fill from any existing review so a repeat visit edits rather than
  // appearing to add a second one.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void fetchMyBusinessReview(business.id).then((mine) => {
      if (!alive || !mine) return;
      setRating(mine.rating);
      setBody(mine.body);
      setEditing(true);
    });
    return () => {
      alive = false;
    };
  }, [visible, business.id]);

  function reset() {
    setRating(0);
    setBody("");
    setEditing(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function submit() {
    if (rating < 1) {
      toastError("Pick a rating", "Tap a star from 1 to 5.");
      return;
    }
    setBusy(true);
    const res = await submitBusinessReview({
      businessId: business.id,
      rating,
      body,
    });
    setBusy(false);
    if (res.error) {
      toastError("Couldn’t save your review", res.error);
      return;
    }
    haptic("success");
    toastSuccess(editing ? "Review updated" : "Review posted", business.name);
    reset();
    onSaved();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={handleClose}>
      {/* Plain View, not KeyboardAvoidingView: the sheet is already lifted by
          useKeyboardInset(). Keeping both stacked the two corrections on iOS
          and pushed the sheet a whole keyboard too high. */}
      <View style={s.backdrop}>
        <Pressable style={s.scrim} onPress={handleClose} />
        <View style={[s.sheet, { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) }]}>
          <View style={s.handle} />
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>{editing ? "Edit your review" : "Write a review"}</Text>
              <Text style={s.sub} numberOfLines={2}>
                {business.name}
              </Text>
            </View>
            <Touchable
              onPress={handleClose}
              hitSlop={12}
              style={s.close}
              accessibilityLabel="Close"
            >
              <X size={22} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          </View>

          <Text style={s.label}>Your rating</Text>
          <View style={s.starRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Touchable
                key={n}
                onPress={() => {
                  haptic("selection");
                  setRating(n);
                }}
                hitSlop={6}
                style={s.starBtn}
                scaleTo={0.88}
                accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`}
                selected={rating === n}
              >
                <Star
                  size={32}
                  color={n <= rating ? colors.gold : colors.muted3}
                  fill={n <= rating ? colors.gold : "none"}
                  strokeWidth={1.8}
                />
              </Touchable>
            ))}
          </View>

          <Text style={s.label}>Comments (optional)</Text>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Quality, communication, delivery…"
            placeholderTextColor={colors.muted3}
            style={[s.input, s.inputMulti]}
            multiline
            textAlignVertical="top"
            maxLength={1000}
          />

          <Touchable
            onPress={() => void submit()}
            disabled={busy || rating < 1}
            style={[s.submit, (busy || rating < 1) && { opacity: 0.5 }]}
            scaleTo={0.97}
            haptics="medium"
            accessibilityLabel={editing ? "Update review" : "Post review"}
          >
            {busy ? (
              <ActivityIndicator color={onColor(colors.blue)} />
            ) : (
              <Text style={s.submitText}>{editing ? "Update review" : "Post review"}</Text>
            )}
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  scrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: "continuous",
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 10,
  },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 6 },
  title: { color: colors.text, fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
  sub: { color: colors.muted, fontSize: 14, marginTop: 2 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
    marginTop: 14,
  },
  starRow: { flexDirection: "row", gap: 6, marginTop: 8 },
  starBtn: { padding: 4 },
  input: {
    marginTop: 8,
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 14,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.text,
    fontSize: 14,
  },
  inputMulti: { minHeight: 96 },
  submit: {
    marginTop: 18,
    height: 50,
    borderRadius: 16,
    borderCurve: "continuous",
    backgroundColor: colors.blue,
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: { color: onColor(colors.blue), fontSize: 16, fontWeight: "800" },
}));
