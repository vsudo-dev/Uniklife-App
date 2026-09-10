/**
 * "Complete your business profile" — native.
 *
 * Shown the moment someone tries to post without a finished profile. Same
 * brief as the web dialog: an interruption has to be worth it, so this names
 * every missing field, shows how far along they are, and opens the form. Being
 * told "profile incomplete" and left to hunt for the fields is the version
 * nobody finishes.
 */
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Building2, ArrowRight } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { Touchable } from "@/components/ui/press";
import {
  GATE_LABELS,
  GATE_ORDER,
  gateFixRoute,
  type PostGate,
} from "@/lib/post-gate";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

export function CompleteProfileSheet({
  visible,
  gate,
  onClose,
}: {
  visible: boolean;
  gate: PostGate;
  onClose: () => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const missing = GATE_ORDER.filter((f) => gate.missing.includes(f));
  const done = Math.max(0, gate.total - missing.length);
  const pct = gate.total ? Math.round((done / gate.total) * 100) : 0;

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}>
        <View style={s.handle} />

        <View style={s.head}>
          <View style={s.headIcon}>
            <Building2 size={20} color={colors.blue} strokeWidth={2} />
          </View>
          <View style={s.headText}>
            <Text style={s.title}>Complete your business profile</Text>
            <Text style={s.sub}>
              {gate.hasBusiness
                ? "Posts are published as your business, so buyers need to know who you are."
                : "Posts are published as a business — create yours and you're ready to post."}
            </Text>
          </View>
        </View>

        {/* Progress pill */}
        <View style={s.meter}>
          <View style={s.meterTrack}>
            <View style={[s.meterFill, { width: `${pct}%`, backgroundColor: colors.blue }]} />
          </View>
          <Text style={s.meterText}>
            {done} of {gate.total} done ({pct}%)
          </Text>
        </View>

        {/* Missing checklist */}
        <ScrollView style={s.missingList} showsVerticalScrollIndicator={false}>
          {missing.map((f) => (
            <View key={f} style={s.missingRow}>
              <View style={s.missingDot} />
              <Text style={s.missingLabel}>{GATE_LABELS[f]?.label ?? f}</Text>
            </View>
          ))}
        </ScrollView>

        <View style={s.actions}>
          <Touchable style={[s.btn, s.btnSoft]} onPress={onClose} accessibilityRole="button">
            <Text style={s.btnSoftText}>Not now</Text>
          </Touchable>
          <Touchable
            style={[s.btn, s.btnPrimary, { backgroundColor: colors.blue }]}
            accessibilityRole="button"
            onPress={() => {
              onClose();
              router.push(gateFixRoute(gate) as never);
            }}
          >
            <Text style={s.btnPrimaryText}>
              {gate.hasBusiness ? "Complete profile" : "Create business"}
            </Text>
            <ArrowRight size={15} color="#fff" strokeWidth={2.4} />
          </Touchable>
        </View>

        <Text style={s.footnote}>
          Takes a minute. Once it&apos;s done you can post, list products and raise
          requirements.
        </Text>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
    marginBottom: 14,
  },
  head: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.softBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 17, fontWeight: "900", letterSpacing: -0.3 },
  sub: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 3 },
  progressWrap: { marginTop: 16 },
  progressHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  bizName: { color: colors.text, fontSize: 12.5, fontWeight: "800", flex: 1 },
  progressCount: { color: colors.muted3, fontSize: 11.5, fontWeight: "800" },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.card2, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3 },
  meter: { marginTop: 14, gap: 6 },
  meterTrack: { height: 6, borderRadius: 3, backgroundColor: colors.card2, overflow: "hidden" },
  meterFill: { height: "100%", borderRadius: 3 },
  meterText: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  missingList: { marginTop: 14, maxHeight: 220 },
  missingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  missingDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.orange },
  missingLabel: { color: colors.text, fontSize: 13, fontWeight: "600" },
  list: { marginTop: 14, maxHeight: 300 },
  listInner: { gap: 8, paddingBottom: 4 },
  row: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 11,
  },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dotText: { fontSize: 12, fontWeight: "900" },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.text, fontSize: 13.5, fontWeight: "800" },
  rowHelp: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  actions: { flexDirection: "row", gap: 8, marginTop: 16 },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 14,
    paddingVertical: 13,
  },
  btnSoft: { flex: 1, backgroundColor: colors.card2 },
  btnSoftText: { color: colors.text, fontSize: 14, fontWeight: "800" },
  btnPrimary: { flex: 1.4 },
  btnPrimaryText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  footnote: {
    color: colors.muted3,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 10,
  },
}));
