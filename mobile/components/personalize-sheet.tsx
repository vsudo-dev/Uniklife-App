import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { supabase } from "@/lib/supabase";

/* In-app personalization — mirrors the web sheet.
   · Per-step skip advances only that section
   · Progress (answers + cursor) persists in AsyncStorage
   · Reopen resumes at the same step — never from zero */

const DRAFT_KEY = "ub-personalize-draft";
const CURSOR_KEY = "ub-personalize-cursor";

const ROLES = [
  "Founder", "Business Owner", "Co-Founder", "CEO", "Director",
  "Consultant", "Freelancer", "Investor", "Mentor", "Professional",
];
const GOALS = [
  "Find buyers", "Find suppliers", "Grow my network", "Raise funds",
  "Hire talent", "Learn & grow", "Sell products", "Partnerships",
];
const INDUSTRIES = [
  "Manufacturing", "Textiles & Apparel", "Food & FMCG", "IT & SaaS",
  "Logistics", "Healthcare", "Finance", "Home & Decor", "Trade", "Other",
];

const STEPS = [
  { key: "role", title: "Your business role", sub: "Pick one — shapes how Unikbiz introduces you.", phase: "You" },
  { key: "goals", title: "What are you here for?", sub: "Select all that apply — powers your feed & AI.", phase: "You" },
  { key: "industry", title: "Your primary industry", sub: "Filters communities, events and recommendations.", phase: "Ready" },
] as const;

const PHASES = ["You", "Goals", "Ready"] as const;

type Draft = {
  role: string | null;
  goals: string[];
  industry: string | null;
};

const emptyDraft = (): Draft => ({ role: null, goals: [], industry: null });

function inferStep(d: Draft): number {
  if (!d.role) return 0;
  if (!d.goals.length) return 1;
  if (!d.industry) return 2;
  return 2;
}

async function loadProgress(): Promise<{ draft: Draft; step: number }> {
  try {
    const [rawDraft, rawCursor] = await Promise.all([
      AsyncStorage.getItem(DRAFT_KEY),
      AsyncStorage.getItem(CURSOR_KEY),
    ]);
    const draft: Draft = rawDraft ? { ...emptyDraft(), ...JSON.parse(rawDraft) } : emptyDraft();
    if (rawCursor != null && rawCursor !== "") {
      const n = Number(rawCursor);
      if (Number.isFinite(n)) {
        return {
          draft,
          step: Math.max(0, Math.min(STEPS.length - 1, Math.floor(n))),
        };
      }
    }
    return { draft, step: inferStep(draft) };
  } catch {
    return { draft: emptyDraft(), step: 0 };
  }
}

async function saveDraft(d: Draft) {
  try {
    await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    /* ignore */
  }
}

async function saveCursor(step: number) {
  try {
    await AsyncStorage.setItem(
      CURSOR_KEY,
      String(Math.max(0, Math.min(STEPS.length - 1, step))),
    );
  } catch {
    /* ignore */
  }
}

async function clearProgress() {
  try {
    await AsyncStorage.multiRemove([DRAFT_KEY, CURSOR_KEY]);
  } catch {
    /* ignore */
  }
}

export function PersonalizeSheet({
  visible,
  userId,
  onDone,
}: {
  visible: boolean;
  userId: string | null;
  onDone: () => void;
}) {
  const styles = useStyles();

  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<string | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [industry, setIndustry] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dir, setDir] = useState<1 | -1>(1);

  const progress = useSharedValue(1 / STEPS.length);
  const heroIn = useSharedValue(0);
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: heroIn.value,
    transform: [{ scale: interpolate(heroIn.value, [0, 1], [0.72, 1]) }],
  }));

  // Load saved draft + cursor every time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setReady(false);
    void loadProgress().then(({ draft, step: resume }) => {
      if (!active) return;
      setRole(draft.role);
      setGoals(draft.goals);
      setIndustry(draft.industry);
      setStep(resume);
      progress.value = (resume + 1) / STEPS.length;
      setReady(true);
      heroIn.value = withDelay(40, withSpring(1, { damping: 14, stiffness: 160 }));
    });
    return () => {
      active = false;
    };
  }, [visible, progress, heroIn]);

  // Persist answers while editing.
  useEffect(() => {
    if (!ready || !visible) return;
    void saveDraft({ role, goals, industry });
  }, [role, goals, industry, ready, visible]);

  // Persist cursor while navigating.
  useEffect(() => {
    if (!ready || !visible) return;
    void saveCursor(step);
  }, [step, ready, visible]);

  function goTo(next: number) {
    const clamped = Math.max(0, Math.min(STEPS.length - 1, next));
    setDir(clamped >= step ? 1 : -1);
    setStep(clamped);
    progress.value = withSpring((clamped + 1) / STEPS.length, { damping: 18, stiffness: 140 });
    void saveCursor(clamped);
  }

  /** Skip only this section → next step (answers on this step stay empty). */
  function skipThisStep() {
    if (step < STEPS.length - 1) {
      goTo(step + 1);
      return;
    }
    // Last step skip = finish with whatever we have
    void finish();
  }

  /** Close and keep progress so reopen resumes here. */
  async function pauseAndClose() {
    await saveDraft({ role, goals, industry });
    await saveCursor(step);
    onDone();
  }

  const canNext = step === 0 ? !!role : step === 1 ? goals.length > 0 : !!industry;
  const pct = Math.round(((step + 1) / STEPS.length) * 100);

  async function finish() {
    if (!userId || !supabase) {
      await clearProgress();
      onDone();
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          business_role: role,
          looking_for: goals,
          industry,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq("id", userId);
      // Only clear the saved draft when the write actually succeeded — Supabase
      // returns { error } rather than throwing, so the old catch never fired and
      // a failed save still wiped the user's answers.
      if (!error) await clearProgress();
    } catch {
      /* non-blocking — keep the draft, let them into the app regardless */
    }
    setSaving(false);
    onDone();
  }

  const s = STEPS[step];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={pauseAndClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={pauseAndClose} />
        <Animated.View entering={FadeIn.duration(220)} style={styles.sheet}>
          <View style={styles.handleWrap} accessibilityElementsHidden>
            <View style={styles.handle} />
          </View>

          <View style={styles.header}>
            <View style={styles.orbA} />
            <View style={styles.orbB} />
            <View style={styles.headerRow}>
              <Animated.View style={[styles.sparkBadge, badgeStyle]}>
                <Ionicons name="sparkles" size={18} color="#fff" />
              </Animated.View>
              <View style={{ flex: 1 }}>
                <Text style={styles.eyebrow}>PERSONALIZE</Text>
                <Animated.Text
                  key={`title-${step}`}
                  entering={FadeInDown.duration(240).easing(Easing.out(Easing.cubic))}
                  style={styles.headerTitle}
                >
                  {step === 0 && !role
                    ? "Tune Unikbiz to your business"
                    : s.title}
                </Animated.Text>
                <Text style={styles.headerSub} numberOfLines={1}>
                  {step === 0 && !role
                    ? "Role, goals & industry · progress is saved"
                    : "Continue where you left off"}
                </Text>
              </View>
              <Pressable onPress={pauseAndClose} hitSlop={12} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color="#fff" />
              </Pressable>
            </View>

            <View style={styles.phaseRail}>
              {PHASES.map((label, i) => {
                const state = i < step ? "done" : i === step ? "active" : "todo";
                return (
                  <View key={label} style={styles.phaseItem}>
                    <View
                      style={[
                        styles.phaseDot,
                        state === "done" && styles.phaseDotDone,
                        state === "active" && styles.phaseDotActive,
                      ]}
                    />
                    <Text
                      style={[
                        styles.phaseLabel,
                        state === "active" && styles.phaseLabelActive,
                        state === "done" && styles.phaseLabelDone,
                      ]}
                    >
                      {label}
                    </Text>
                  </View>
                );
              })}
            </View>

            <View style={styles.progressMeta}>
              <Text style={styles.stepLabel}>
                Step {step + 1} of {STEPS.length}
              </Text>
              <Text style={styles.pctLabel}>{pct}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressFill, barStyle]} />
            </View>
          </View>

          {!ready ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={colors.blue} />
            </View>
          ) : (
            <ScrollView
              style={{ maxHeight: 380 }}
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Animated.View
                key={s.key}
                entering={
                  dir === 1
                    ? FadeInRight.duration(280).easing(Easing.out(Easing.cubic))
                    : FadeIn.duration(220)
                }
                exiting={FadeOutLeft.duration(160)}
              >
                <Text style={styles.title}>{s.title}</Text>
                <Text style={styles.sub}>{s.sub}</Text>
                <View style={styles.chips}>
                  {(step === 0 ? ROLES : step === 1 ? GOALS : INDUSTRIES).map((opt) => {
                    const on =
                      step === 0
                        ? role === opt
                        : step === 1
                          ? goals.includes(opt)
                          : industry === opt;
                    return (
                      <Chip
                        key={opt}
                        label={opt}
                        selected={on}
                        onPress={() => {
                          if (step === 0) setRole(opt);
                          else if (step === 2) setIndustry(opt);
                          else
                            setGoals((g) =>
                              g.includes(opt) ? g.filter((x) => x !== opt) : [...g, opt],
                            );
                        }}
                      />
                    );
                  })}
                </View>
              </Animated.View>
            </ScrollView>
          )}

          <View style={styles.footer}>
            <View style={styles.footerLeft}>
              {step > 0 ? (
                <Pressable onPress={() => goTo(step - 1)} style={styles.backBtn}>
                  <Ionicons name="chevron-back" size={18} color={colors.text} />
                  <Text style={styles.backText}>Back</Text>
                </Pressable>
              ) : null}
              <Pressable onPress={skipThisStep} style={styles.skipStepBtn} hitSlop={8}>
                <Text style={styles.skipStepText}>
                  {step < STEPS.length - 1 ? "Skip this step" : "Skip & finish"}
                </Text>
              </Pressable>
            </View>
            <Pressable
              disabled={!canNext || saving || !ready}
              onPress={() => (step < STEPS.length - 1 ? goTo(step + 1) : void finish())}
              style={[styles.nextBtn, (!canNext || saving || !ready) && styles.nextBtnOff]}
            >
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Text style={styles.nextText}>
                    {step < STEPS.length - 1 ? "Continue" : "Finish"}
                  </Text>
                  <Ionicons name="arrow-forward" size={18} color="#fff" />
                </>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={() => {
        scale.value = withSequence(
          withTiming(0.96, { duration: 60 }),
          withSpring(1.04, { damping: 12, stiffness: 220 }),
          withSpring(1, { damping: 14, stiffness: 180 }),
        );
        onPress();
      }}
    >
      <Animated.View style={[styles.chip, selected && styles.chipOn, anim]}>
        {selected && (
          <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(80)}>
            <Ionicons name="checkmark" size={14} color="#fff" style={{ marginRight: 4 }} />
          </Animated.View>
        )}
        <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(3,10,20,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden",
    paddingBottom: 28,
  },
  handleWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 2, backgroundColor: colors.blue },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)" },
  header: {
    backgroundColor: colors.blue,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
    overflow: "hidden",
  },
  orbA: {
    position: "absolute",
    top: -28,
    right: -20,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  orbB: {
    position: "absolute",
    bottom: -36,
    left: 40,
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(124,58,237,0.35)",
  },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  sparkBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { color: "rgba(255,255,255,0.78)", fontSize: 10.5, fontWeight: "800", letterSpacing: 1.1 },
  headerTitle: { color: "#fff", fontSize: 15.5, fontWeight: "800", marginTop: 2 },
  headerSub: { color: "rgba(255,255,255,0.72)", fontSize: 12, fontWeight: "600", marginTop: 3 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  phaseRail: { flexDirection: "row", gap: 8, marginTop: 16 },
  phaseItem: { flex: 1, alignItems: "center", gap: 6 },
  phaseDot: {
    width: "100%",
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  phaseDotDone: { backgroundColor: "rgba(255,255,255,0.72)" },
  phaseDotActive: {
    backgroundColor: "#fff",
    height: 4,
    shadowColor: "#fff",
    shadowOpacity: 0.45,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  phaseLabel: { fontSize: 10.5, fontWeight: "600", color: "rgba(255,255,255,0.5)" },
  phaseLabelActive: { color: "#fff", fontWeight: "800" },
  phaseLabelDone: { color: "rgba(255,255,255,0.82)", fontWeight: "700" },
  progressMeta: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  stepLabel: { color: "rgba(255,255,255,0.8)", fontSize: 11.5, fontWeight: "700" },
  pctLabel: { color: "#fff", fontSize: 12, fontWeight: "800" },
  progressTrack: {
    height: 4,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.22)",
    marginTop: 6,
    overflow: "hidden",
  },
  progressFill: { height: 4, borderRadius: 3, backgroundColor: "#fff" },
  loadingBox: { paddingVertical: 48, alignItems: "center" },
  body: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 },
  title: { fontSize: 20, fontWeight: "800", color: colors.text, letterSpacing: -0.3 },
  sub: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16, lineHeight: 19 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chipOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
    shadowColor: colors.blue,
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  chipTextOn: { color: "#fff", fontWeight: "700" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 12,
  },
  footerLeft: { flex: 1, gap: 4 },
  backBtn: { flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingHorizontal: 2 },
  backText: { fontSize: 14, fontWeight: "700", color: colors.text },
  skipStepBtn: { paddingVertical: 4, paddingHorizontal: 2 },
  skipStepText: { fontSize: 13, fontWeight: "700", color: colors.muted },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.blue,
    borderRadius: 14,
    height: 50,
    paddingHorizontal: 26,
    minWidth: 150,
    shadowColor: colors.blue,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  nextBtnOff: { opacity: 0.45, shadowOpacity: 0, elevation: 0 },
  nextText: { color: "#fff", fontSize: 15, fontWeight: "800" },
}));
