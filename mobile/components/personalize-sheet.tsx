import { useState } from "react";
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
  FadeIn,
  FadeInRight,
  FadeOutLeft,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { supabase } from "@/lib/supabase";

/* In-app personalization — mirrors the web sheet. Three quick steps write to the
   same profiles columns (business_role, looking_for, industry) and stamp
   onboarding_completed_at so the prompt never comes back. Reanimated drives the
   progress bar (spring) and per-step enter/exit (slide + fade). */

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
  { key: "role", title: "Your business role", sub: "Pick one — shapes how Unikbiz introduces you." },
  { key: "goals", title: "What are you here for?", sub: "Select all that apply — powers your feed & AI." },
  { key: "industry", title: "Your primary industry", sub: "Filters communities, events and recommendations." },
] as const;

export function PersonalizeSheet({
  visible,
  userId,
  onDone,
}: {
  visible: boolean;
  userId: string | null;
  onDone: () => void;
}) {
  const [step, setStep] = useState(0);
  const [role, setRole] = useState<string | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [industry, setIndustry] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dir, setDir] = useState<1 | -1>(1);

  const progress = useSharedValue(1 / STEPS.length);
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  function goTo(next: number) {
    setDir(next >= step ? 1 : -1);
    setStep(next);
    progress.value = withSpring((next + 1) / STEPS.length, { damping: 18, stiffness: 140 });
  }

  const canNext = step === 0 ? !!role : step === 1 ? goals.length > 0 : !!industry;

  async function finish() {
    if (!userId || !supabase) {
      onDone();
      return;
    }
    setSaving(true);
    try {
      await supabase
        .from("profiles")
        .update({
          business_role: role,
          looking_for: goals,
          industry,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq("id", userId);
    } catch {
      /* non-blocking — let them into the app regardless */
    }
    setSaving(false);
    onDone();
  }

  async function skip() {
    // Stamp so we don't nag again this session; they can edit later in profile.
    if (userId && supabase) {
      try {
        await supabase
          .from("profiles")
          .update({ onboarding_completed_at: new Date().toISOString() })
          .eq("id", userId);
      } catch {
        /* ignore */
      }
    }
    onDone();
  }

  const s = STEPS[step];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={skip}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={skip} />
        <Animated.View entering={FadeIn.duration(220)} style={styles.sheet}>
          {/* Gradient-ish header band */}
          <View style={styles.header}>
            <View style={styles.headerRow}>
              <View style={styles.sparkBadge}>
                <Ionicons name="sparkles" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.eyebrow}>PERSONALIZE</Text>
                <Text style={styles.headerTitle}>Tune Unikbiz to your business</Text>
              </View>
              <Pressable onPress={skip} hitSlop={10}>
                <Text style={styles.skipTop}>Skip</Text>
              </Pressable>
            </View>
            {/* Progress */}
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressFill, barStyle]} />
            </View>
            <Text style={styles.stepLabel}>
              Step {step + 1} of {STEPS.length}
            </Text>
          </View>

          {/* Step body */}
          <ScrollView
            style={{ maxHeight: 380 }}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              key={s.key}
              entering={dir === 1 ? FadeInRight.duration(240) : FadeOutLeft.duration(1)}
            >
              <Text style={styles.title}>{s.title}</Text>
              <Text style={styles.sub}>{s.sub}</Text>
              <View style={styles.chips}>
                {(step === 0 ? ROLES : step === 1 ? GOALS : INDUSTRIES).map((opt) => {
                  const on =
                    step === 0 ? role === opt : step === 1 ? goals.includes(opt) : industry === opt;
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => {
                        if (step === 0) setRole(opt);
                        else if (step === 2) setIndustry(opt);
                        else
                          setGoals((g) =>
                            g.includes(opt) ? g.filter((x) => x !== opt) : [...g, opt],
                          );
                      }}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      {on && <Ionicons name="checkmark" size={14} color="#fff" style={{ marginRight: 4 }} />}
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{opt}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          </ScrollView>

          {/* Footer nav */}
          <View style={styles.footer}>
            {step > 0 ? (
              <Pressable onPress={() => goTo(step - 1)} style={styles.backBtn}>
                <Ionicons name="chevron-back" size={18} color={colors.text} />
                <Text style={styles.backText}>Back</Text>
              </Pressable>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            <Pressable
              disabled={!canNext || saving}
              onPress={() => (step < STEPS.length - 1 ? goTo(step + 1) : void finish())}
              style={[styles.nextBtn, (!canNext || saving) && styles.nextBtnOff]}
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

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(3,10,20,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: "hidden",
    paddingBottom: 24,
  },
  header: { backgroundColor: colors.blue, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sparkBadge: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center",
  },
  eyebrow: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  headerTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  skipTop: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "700" },
  progressTrack: {
    height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)", marginTop: 16, overflow: "hidden",
  },
  progressFill: { height: 5, borderRadius: 3, backgroundColor: "#fff" },
  stepLabel: { color: "rgba(255,255,255,0.85)", fontSize: 11, fontWeight: "700", marginTop: 8 },
  body: { paddingHorizontal: 20, paddingTop: 18 },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.muted, marginTop: 4, marginBottom: 16, lineHeight: 19 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row", alignItems: "center",
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg,
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9,
  },
  chipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  chipTextOn: { color: "#fff", fontWeight: "700" },
  footer: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingTop: 16, gap: 12,
  },
  backBtn: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 6 },
  backText: { fontSize: 14, fontWeight: "700", color: colors.text },
  nextBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    backgroundColor: colors.blue, borderRadius: 14, height: 50, paddingHorizontal: 26, minWidth: 150,
  },
  nextBtnOff: { opacity: 0.45 },
  nextText: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
