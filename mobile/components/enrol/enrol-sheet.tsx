/**
 * The one enrol experience — courses, event registration and membership
 * levels all confirm through this sheet.
 *
 * It is presentation only: the screen keeps every rule (sign-in, level gate,
 * paid → web checkout, pending request) and hands the sheet a `run` that
 * performs the exact same call it always did, reporting back an outcome.
 * The sheet turns that into one calm flow:
 *
 *   summary (cover, title, price, what you get) → button spinner →
 *   success moment (check + haptic + next step) | inline error with retry
 *
 * Blocked (level / access ended) and pending states replace the CTA with an
 * explanation instead of a toast that disappears. A paid hand-off to the
 * browser simply closes the sheet; /enrol-return takes it from there.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, FadeInDown, ZoomIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, Touchable } from "@/components/ui/press";
import { useVivid, type Vivid } from "@/components/ui/premium";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/providers/theme-provider";

export type EnrolOutcome =
  /** Enrolled / registered right here — show the success moment. */
  | { kind: "done" }
  /** Went to web checkout (or anything else that owns the next step) — close. */
  | { kind: "handoff" }
  /** Something went wrong — keep the sheet open with a retry. */
  | { kind: "error"; message: string };

export type EnrolSheetItem = {
  title: string;
  /** e.g. "Course", "Event ticket", "Membership level". */
  eyebrow: string;
  coverUrl?: string | null;
  icon: keyof typeof Ionicons.glyphMap;
  tone: Vivid;
  /** "Free", "₹4,999", "2 × General · ₹998". */
  priceLabel: string;
  /** Small line under the price, e.g. a date or "Bonus masterclass". */
  meta?: string;
  perks: { icon: keyof typeof Ionicons.glyphMap; label: string }[];
};

export type EnrolSheetProps = {
  visible: boolean;
  onClose: () => void;
  item: EnrolSheetItem | null;
  /** Primary CTA label in the ready state. */
  ctaLabel: string;
  /** Paid → shows the secure-payment footnote under the button. */
  paid?: boolean;
  run: () => Promise<EnrolOutcome>;
  /** Replaces the CTA with an explanation (level gate, access ended…). */
  blocked?: { title: string; body: string; icon?: keyof typeof Ionicons.glyphMap } | null;
  /** An earlier request is waiting on staff / payment. */
  pending?: { body: string; onCancel?: () => Promise<boolean> } | null;
  success: { title: string; body: string; ctaLabel: string; onCta: () => void };
};

type Phase = "idle" | "working" | "error" | "success";

export function EnrolSheet(props: EnrolSheetProps) {
  const { visible, onClose, item, ctaLabel, paid, run, blocked, pending, success } = props;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [c0, c1] = useVivid(item?.tone ?? "blue");
  const [mint0, mint1] = useVivid("mint");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (visible) {
      setPhase("idle");
      setError("");
      setCancelling(false);
    }
  }, [visible]);

  const close = () => {
    if (phase === "working") return;
    onClose();
  };

  async function go() {
    if (phase === "working") return;
    setPhase("working");
    setError("");
    let out: EnrolOutcome;
    try {
      out = await run();
    } catch (e) {
      out = { kind: "error", message: e instanceof Error ? e.message : "Something went wrong." };
    }
    if (out.kind === "done") {
      haptic("success");
      setPhase("success");
    } else if (out.kind === "error") {
      haptic("error");
      setError(out.message || "Something went wrong. Please try again.");
      setPhase("error");
    } else {
      setPhase("idle");
      onClose();
    }
  }

  async function cancelPending() {
    if (!pending?.onCancel || cancelling) return;
    setCancelling(true);
    const ok = await pending.onCancel().catch(() => false);
    setCancelling(false);
    if (ok) onClose();
  }

  const enter = (d = 0) => (reduce ? undefined : FadeInDown.delay(d).duration(240));

  let body: ReactNode = null;
  if (!item) body = null;
  else if (phase === "success") {
    body = (
      <View style={{ alignItems: "center", paddingVertical: 18, gap: 10 }}>
        <Animated.View entering={reduce ? undefined : ZoomIn.springify().damping(12)}>
          <LinearGradient colors={[mint0, mint1]} style={st.successDot}>
            <Ionicons name="checkmark" size={40} color="#FFFFFF" />
          </LinearGradient>
        </Animated.View>
        <Animated.Text entering={enter(120)} style={[st.successTitle, { color: colors.text }]}>
          {success.title}
        </Animated.Text>
        <Animated.Text entering={enter(180)} style={[st.successBody, { color: colors.muted }]}>
          {success.body}
        </Animated.Text>
        <Animated.View entering={enter(240)} style={{ alignSelf: "stretch", marginTop: 8, gap: 8 }}>
          <Btn
            label={success.ctaLabel}
            size="lg"
            block
            haptics="medium"
            icon={(c, sz) => <Ionicons name="arrow-forward" size={sz} color={c} />}
            onPress={() => {
              onClose();
              success.onCta();
            }}
          />
          <Btn label="Done" variant="ghost" block onPress={onClose} />
        </Animated.View>
      </View>
    );
  } else {
    body = (
      <>
        {/* Summary */}
        <Animated.View entering={enter(0)} style={[st.summary, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={st.cover}>
            {item.coverUrl ? (
              <Image source={{ uri: item.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <LinearGradient colors={[c0, c1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, st.center]}>
                <Ionicons name={item.icon} size={30} color="#FFFFFF" />
              </LinearGradient>
            )}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={[st.eyebrow, { color: c0 }]}>{item.eyebrow.toUpperCase()}</Text>
            <Text style={[st.title, { color: colors.text }]} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={[st.price, { color: colors.text }]}>{item.priceLabel}</Text>
            {item.meta ? (
              <Text style={[st.meta, { color: colors.muted }]} numberOfLines={1}>
                {item.meta}
              </Text>
            ) : null}
          </View>
        </Animated.View>

        {/* What you get */}
        {item.perks.length ? (
          <Animated.View entering={enter(60)} style={{ marginTop: 16, gap: 10 }}>
            <Text style={[st.section, { color: colors.muted }]}>WHAT YOU GET</Text>
            {item.perks.map((p) => (
              <View key={p.label} style={st.perk}>
                <View style={[st.perkIcon, { backgroundColor: `${c0}1F` }]}>
                  <Ionicons name={p.icon} size={15} color={c0} />
                </View>
                <Text style={[st.perkText, { color: colors.text }]}>{p.label}</Text>
              </View>
            ))}
          </Animated.View>
        ) : null}

        {/* State + action */}
        <Animated.View entering={enter(120)} style={{ marginTop: 18, gap: 10 }}>
          {blocked ? (
            <Notice tone="amber" icon={blocked.icon ?? "lock-closed"} title={blocked.title} body={blocked.body} />
          ) : pending ? (
            <>
              <Notice tone="amber" icon="time" title="Enrolment pending" body={pending.body} />
              {pending.onCancel ? (
                <Btn label="Cancel request" variant="neutral" block loading={cancelling} onPress={() => void cancelPending()} />
              ) : null}
            </>
          ) : (
            <>
              {phase === "error" ? (
                <Animated.View entering={reduce ? undefined : FadeIn.duration(180)}>
                  <Notice tone="coral" icon="alert-circle" title="That didn't work" body={error} />
                </Animated.View>
              ) : null}
              <Btn
                label={phase === "error" ? "Try again" : ctaLabel}
                size="lg"
                block
                haptics="medium"
                loading={phase === "working"}
                disabled={phase === "working"}
                icon={(c, sz) => (
                  <Ionicons name={phase === "error" ? "refresh" : paid ? "lock-closed" : "checkmark-circle"} size={sz} color={c} />
                )}
                onPress={() => void go()}
              />
              {paid ? (
                <Text style={[st.foot, { color: colors.muted }]}>
                  You&apos;ll finish payment securely in your browser, then come straight back here.
                </Text>
              ) : null}
            </>
          )}
          {blocked || pending ? <Btn label="Close" variant="ghost" block onPress={close} /> : null}
        </Animated.View>
      </>
    );
  }

  return (
    <Modal
      visible={visible && !!item}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={[st.backdrop, { backgroundColor: colors.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View style={[st.sheet, { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[st.handle, { backgroundColor: colors.border }]} />
          {phase !== "success" ? (
            <View style={st.head}>
              <Text style={[st.headTitle, { color: colors.text }]}>
                {blocked ? "Not available yet" : pending ? "Request in progress" : "Confirm enrolment"}
              </Text>
              <Touchable onPress={close} hitSlop={8} accessibilityLabel="Close" style={[st.x, { backgroundColor: colors.card }]}>
                <Ionicons name="close" size={18} color={colors.muted} />
              </Touchable>
            </View>
          ) : null}
          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {body}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Notice({ tone, icon, title, body }: { tone: Vivid; icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  const { colors } = useTheme();
  const [c] = useVivid(tone);
  return (
    <View style={[st.notice, { backgroundColor: `${c}14`, borderColor: `${c}40` }]} accessibilityRole="alert">
      <Ionicons name={icon} size={18} color={c} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[st.noticeTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[st.noticeBody, { color: colors.muted }]}>{body}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 18, paddingTop: 10, maxHeight: "90%" },
  handle: { alignSelf: "center", width: 40, height: 5, borderRadius: 3, marginBottom: 10 },
  head: { flexDirection: "row", alignItems: "center", marginBottom: 14 },
  headTitle: { flex: 1, fontSize: 17, fontWeight: "800" },
  x: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  summary: { flexDirection: "row", gap: 14, padding: 12, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, alignItems: "center" },
  cover: { width: 84, height: 84, borderRadius: 16, overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center" },
  eyebrow: { fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  title: { fontSize: 16, fontWeight: "800", lineHeight: 21 },
  price: { fontSize: 18, fontWeight: "900", marginTop: 2 },
  meta: { fontSize: 12, fontWeight: "600" },
  section: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  perk: { flexDirection: "row", alignItems: "center", gap: 10 },
  perkIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  perkText: { flex: 1, fontSize: 14, fontWeight: "600" },
  notice: { flexDirection: "row", gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  noticeTitle: { fontSize: 14, fontWeight: "800" },
  noticeBody: { fontSize: 13, lineHeight: 18 },
  foot: { fontSize: 12, textAlign: "center", lineHeight: 17 },
  successDot: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  successTitle: { fontSize: 22, fontWeight: "900", textAlign: "center" },
  successBody: { fontSize: 14, lineHeight: 20, textAlign: "center", paddingHorizontal: 12 },
});
