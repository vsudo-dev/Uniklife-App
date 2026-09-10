/**
 * Joining the programme — the application.
 *
 * WHY THIS IS A FORM AND NOT A BUTTON
 *
 * The old screen joined you with one tap. That is the right amount of friction
 * for a newsletter and the wrong amount for a relationship that ends in a bank
 * transfer: staff were approving people they knew nothing about, and the payout
 * details were collected later, separately, from someone who had already lost
 * interest. So everything money needs is asked once, at the point of highest
 * intent — see supabase/migrations/0169_affiliate_application.sql.
 *
 * FIVE STEPS, NOT ONE WALL
 *
 * Fourteen fields in a single scroll on a phone is a form people abandon.
 * Split into five short screens with a progress bar, each one a single idea:
 * who you are · tax · where money goes · how you will promote · agree.
 *
 * VALIDATION
 *
 * `validateApplication` from the data layer is the only judge, and it returns
 * the FIRST problem in the same order the database checks them — so the message
 * a person sees here is the message they would have got from the server. This
 * file only decides which field that message belongs under, and refuses to
 * advance past a step that still owns it.
 */
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, ArrowRight, ChevronLeft, X } from "@/components/ui/app-icon";
import { Meter } from "@/components/ui/motion";
import { Touchable } from "@/components/ui/press";
import {
  CheckRow,
  ChipGroup,
  Choice,
  Field,
  Note,
} from "@/components/affiliate/kit";
import {
  PROMO_CHANNELS,
  applyToProgramme,
  validateApplication,
  type AffiliateApplication,
} from "@/lib/affiliates";
import { alpha } from "@/lib/color";
import { toastError } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type FieldId =
  | "fullName"
  | "phone"
  | "city"
  | "state"
  | "pan"
  | "gstin"
  | "payoutUpi"
  | "bankAcc"
  | "bankIfsc"
  | "bankName"
  | "beneficiary"
  | "audienceNote"
  | "agreedTerms";

const STEPS = [
  { title: "Who you are", hint: "The name a payout is made out to." },
  { title: "Tax details", hint: "So we deduct the right amount, not the punitive one." },
  { title: "Where the money goes", hint: "UPI is fastest. A bank account works too." },
  { title: "How you will promote", hint: "This is what the team reads when deciding." },
  { title: "Check and agree", hint: "One last look before it goes to the team." },
] as const;

const STEP_FIELDS: FieldId[][] = [
  ["fullName", "phone", "city", "state"],
  ["pan", "gstin"],
  ["payoutUpi", "bankAcc", "bankIfsc", "bankName", "beneficiary"],
  ["audienceNote"],
  ["agreedTerms"],
];

/**
 * Which field each of the data layer's messages belongs to.
 *
 * Keyed by the exact string `validateApplication` returns, so the mapping
 * cannot drift into a second opinion about what is valid — if a message is ever
 * reworded and falls out of this table, the error still shows (on the last
 * step, next to the submit button), it just loses its field anchor.
 */
const ERROR_AT: Record<string, { step: number; field: FieldId }> = {
  "Enter your full name": { step: 0, field: "fullName" },
  "Enter a valid 10-digit mobile number": { step: 0, field: "phone" },
  "Enter your city": { step: 0, field: "city" },
  "Enter a valid PAN (like ABCDE1234F)": { step: 1, field: "pan" },
  "A GSTIN is 15 characters, or leave it blank": { step: 1, field: "gstin" },
  "Enter a valid UPI ID (like name@bank)": { step: 2, field: "payoutUpi" },
  "Enter your bank account number": { step: 2, field: "bankAcc" },
  "Enter a valid IFSC (like HDFC0001234)": { step: 2, field: "bankIfsc" },
  "Accept the programme terms to continue": { step: 4, field: "agreedTerms" },
};

const EMPTY: AffiliateApplication = {
  fullName: "",
  phone: "",
  city: "",
  state: "",
  pan: "",
  gstin: "",
  payoutMethod: "upi",
  payoutUpi: "",
  bankAcc: "",
  bankIfsc: "",
  bankName: "",
  beneficiary: "",
  promoChannels: [],
  audienceNote: "",
  agreedTerms: false,
};

export function ApplySheet({
  visible,
  onClose,
  onApplied,
  prefill,
  reapply,
}: {
  visible: boolean;
  onClose: () => void;
  /** Called after the database accepted the application. */
  onApplied: () => void;
  /** Name, phone and city the member already gave us — nobody retypes those. */
  prefill?: { fullName?: string; phone?: string; city?: string };
  /** True when a previously rejected partner is trying again. */
  reapply?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<AffiliateApplication>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<FieldId, boolean>>>({});
  const [saving, setSaving] = useState(false);

  // Reset and re-seed each time the sheet opens, so a cancelled application
  // does not come back half-filled with yesterday's typing.
  useEffect(() => {
    if (!visible) return;
    setStep(0);
    setTouched({});
    setSaving(false);
    setForm({
      ...EMPTY,
      fullName: prefill?.fullName?.trim() || "",
      phone: (prefill?.phone ?? "").replace(/[^0-9]/g, "").slice(-10),
      city: prefill?.city?.trim() || "",
    });
  }, [visible, prefill?.fullName, prefill?.phone, prefill?.city]);

  const set = (patch: Partial<AffiliateApplication>, field?: FieldId) => {
    setForm((f) => ({ ...f, ...patch }));
    if (field) setTouched((t) => (t[field] ? t : { ...t, [field]: true }));
  };

  /* The single source of truth for whether this form is good. */
  const problem = useMemo(() => validateApplication(form), [form]);
  const at = problem ? (ERROR_AT[problem] ?? null) : null;
  /** Unmapped messages surface on the final step rather than vanishing. */
  const problemStep = problem ? (at?.step ?? STEPS.length - 1) : null;

  /** The message, if it belongs to this field and the person has been here. */
  const errFor = (field: FieldId): string | null =>
    problem && at?.field === field && touched[field] ? problem : null;

  /** What is stopping this step. Null means the step is complete. */
  const blocking = problemStep != null && problemStep <= step ? problem : null;

  const last = step === STEPS.length - 1;

  function next() {
    if (blocking) {
      // Reveal every field on this step so the anchored message is visible.
      setTouched((t) => {
        const copy = { ...t };
        for (const f of STEP_FIELDS[step]) copy[f] = true;
        return copy;
      });
      return;
    }
    setStep((n) => Math.min(STEPS.length - 1, n + 1));
  }

  async function submit() {
    if (blocking) {
      setTouched((t) => ({ ...t, agreedTerms: true }));
      return;
    }
    setSaving(true);
    const res = await applyToProgramme(form);
    setSaving(false);
    if (!res.ok) {
      toastError("Application not sent", res.error);
      return;
    }
    onApplied();
  }

  const toggleChannel = (id: string) =>
    setForm((f) => ({
      ...f,
      promoChannels: f.promoChannels.includes(id)
        ? f.promoChannels.filter((x) => x !== id)
        : [...f.promoChannels, id],
    }));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <View style={s.bar}>
          <Touchable
            style={s.barBtn}
            onPress={() => (step === 0 ? onClose() : setStep((n) => n - 1))}
            haptics="light"
            accessibilityLabel={step === 0 ? "Close" : "Back a step"}
          >
            {step === 0 ? (
              <X size={20} color={colors.text} strokeWidth={2.2} />
            ) : (
              <ChevronLeft size={22} color={colors.text} strokeWidth={2.2} />
            )}
          </Touchable>
          <View style={{ flex: 1 }}>
            <Text style={s.barTitle}>
              {reapply ? "Apply again" : "Join the programme"}
            </Text>
            <Text style={s.barStep}>
              Step {step + 1} of {STEPS.length}
            </Text>
          </View>
        </View>
        <Meter
          pct={((step + 1) / STEPS.length) * 100}
          height={3}
          color={colors.blue}
          trackColor={colors.border}
        />

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            <Text style={s.stepTitle}>{STEPS[step].title}</Text>
            <Text style={s.stepHint}>{STEPS[step].hint}</Text>

            {step === 0 ? (
              <>
                <Field
                  label="Full name"
                  value={form.fullName}
                  onChangeText={(v) => set({ fullName: v }, "fullName")}
                  onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
                  placeholder="As it appears on your PAN"
                  autoCapitalize="words"
                  error={errFor("fullName")}
                />
                <Field
                  label="Mobile number"
                  value={form.phone}
                  onChangeText={(v) =>
                    set({ phone: v.replace(/[^0-9]/g, "").slice(0, 10) }, "phone")
                  }
                  onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                  placeholder="10 digits"
                  keyboardType="phone-pad"
                  maxLength={10}
                  error={errFor("phone")}
                />
                <Field
                  label="City"
                  value={form.city}
                  onChangeText={(v) => set({ city: v }, "city")}
                  onBlur={() => setTouched((t) => ({ ...t, city: true }))}
                  placeholder="Where you are based"
                  autoCapitalize="words"
                  error={errFor("city")}
                />
                <Field
                  label="State"
                  optional
                  value={form.state ?? ""}
                  onChangeText={(v) => set({ state: v }, "state")}
                  placeholder="Telangana, Karnataka…"
                  autoCapitalize="words"
                />
              </>
            ) : null}

            {step === 1 ? (
              <>
                <Note icon="information-circle-outline" tone={colors.orange}>
                  Commission is a brokerage payment, so tax is deducted at source
                  before you are paid. With a PAN on file that is 2%. Without one
                  the law requires 20% — ten times as much, out of your money.
                </Note>
                <View style={{ height: 16 }} />
                <Field
                  label="PAN"
                  hint="Ten characters, like ABCDE1234F."
                  value={form.pan}
                  onChangeText={(v) =>
                    set({ pan: v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) }, "pan")
                  }
                  onBlur={() => setTouched((t) => ({ ...t, pan: true }))}
                  placeholder="ABCDE1234F"
                  autoCapitalize="characters"
                  maxLength={10}
                  error={errFor("pan")}
                />
                <Field
                  label="GSTIN"
                  optional
                  hint="Only if you are registered. Fifteen characters, or leave it blank."
                  value={form.gstin ?? ""}
                  onChangeText={(v) =>
                    set(
                      { gstin: v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15) },
                      "gstin",
                    )
                  }
                  onBlur={() => setTouched((t) => ({ ...t, gstin: true }))}
                  placeholder="22AAAAA0000A1Z5"
                  autoCapitalize="characters"
                  maxLength={15}
                  error={errFor("gstin")}
                />
              </>
            ) : null}

            {step === 2 ? (
              <>
                <Choice
                  options={[
                    { id: "upi" as const, label: "UPI", icon: "flash-outline" },
                    { id: "bank" as const, label: "Bank account", icon: "business-outline" },
                  ]}
                  value={form.payoutMethod}
                  onChange={(id) => set({ payoutMethod: id })}
                />
                <View style={{ height: 16 }} />
                {form.payoutMethod === "upi" ? (
                  <Field
                    label="UPI ID"
                    value={form.payoutUpi ?? ""}
                    onChangeText={(v) => set({ payoutUpi: v.trim() }, "payoutUpi")}
                    onBlur={() => setTouched((t) => ({ ...t, payoutUpi: true }))}
                    placeholder="name@bank"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    error={errFor("payoutUpi")}
                  />
                ) : (
                  <>
                    <Field
                      label="Account number"
                      value={form.bankAcc ?? ""}
                      onChangeText={(v) =>
                        set({ bankAcc: v.replace(/[^0-9]/g, "").slice(0, 20) }, "bankAcc")
                      }
                      onBlur={() => setTouched((t) => ({ ...t, bankAcc: true }))}
                      placeholder="Your account number"
                      keyboardType="number-pad"
                      error={errFor("bankAcc")}
                    />
                    <Field
                      label="IFSC"
                      hint="Eleven characters, like HDFC0001234."
                      value={form.bankIfsc ?? ""}
                      onChangeText={(v) =>
                        set(
                          { bankIfsc: v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11) },
                          "bankIfsc",
                        )
                      }
                      onBlur={() => setTouched((t) => ({ ...t, bankIfsc: true }))}
                      placeholder="HDFC0001234"
                      autoCapitalize="characters"
                      maxLength={11}
                      error={errFor("bankIfsc")}
                    />
                    <Field
                      label="Bank name"
                      optional
                      value={form.bankName ?? ""}
                      onChangeText={(v) => set({ bankName: v }, "bankName")}
                      placeholder="HDFC Bank"
                      autoCapitalize="words"
                    />
                    <Field
                      label="Account holder"
                      optional
                      hint="Leave blank and we use your full name."
                      value={form.beneficiary ?? ""}
                      onChangeText={(v) => set({ beneficiary: v }, "beneficiary")}
                      placeholder={form.fullName || "Name on the account"}
                      autoCapitalize="words"
                    />
                  </>
                )}
                <Note icon="lock-closed-outline" tone={colors.green}>
                  Only you and the team settling payouts can read these details.
                </Note>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <Text style={s.groupLabel}>Where will you promote?</Text>
                <Text style={s.groupHint}>Pick every one that applies.</Text>
                <View style={{ height: 10 }} />
                <ChipGroup
                  options={PROMO_CHANNELS}
                  selected={form.promoChannels}
                  onToggle={toggleChannel}
                />
                <View style={{ height: 20 }} />
                <Field
                  label="Tell us about your audience"
                  optional
                  hint="Who they are and roughly how many. Two lines is plenty."
                  value={form.audienceNote ?? ""}
                  onChangeText={(v) => set({ audienceNote: v }, "audienceNote")}
                  placeholder="I run a 400-member WhatsApp group of shop owners in Warangal…"
                  multiline
                  maxLength={500}
                />
              </>
            ) : null}

            {step === 4 ? (
              <>
                <View style={s.review}>
                  <ReviewRow label="Name" value={form.fullName} />
                  <ReviewRow label="Mobile" value={form.phone} />
                  <ReviewRow
                    label="Where"
                    value={[form.city, form.state].filter(Boolean).join(", ")}
                  />
                  <ReviewRow label="PAN" value={form.pan} />
                  {form.gstin ? <ReviewRow label="GSTIN" value={form.gstin} /> : null}
                  <ReviewRow
                    label="Paid to"
                    value={
                      form.payoutMethod === "upi"
                        ? (form.payoutUpi ?? "")
                        : `${form.bankAcc ?? ""} · ${form.bankIfsc ?? ""}`
                    }
                  />
                  <ReviewRow
                    label="Promoting on"
                    value={
                      form.promoChannels.length
                        ? PROMO_CHANNELS.filter((c) => form.promoChannels.includes(c.id))
                            .map((c) => c.label)
                            .join(", ")
                        : "Not said"
                    }
                  />
                </View>

                <View style={{ height: 16 }} />
                <CheckRow
                  checked={form.agreedTerms}
                  onToggle={() => set({ agreedTerms: !form.agreedTerms }, "agreedTerms")}
                  title="I accept the programme terms"
                  body="Commission is credited on a completed sale, held until the refund window closes, and paid after tax is deducted. Self-referrals and paid ads on our brand name are not credited."
                />
                {errFor("agreedTerms") ? (
                  <View style={s.blockRow}>
                    <AppIcon name="alert-circle-outline" size={14} color={colors.danger} />
                    <Text style={s.blockText}>{errFor("agreedTerms")}</Text>
                  </View>
                ) : null}

                <View style={{ height: 14 }} />
                <Note icon="time-outline" tone={colors.blue}>
                  The team reviews applications by hand. You will see the decision
                  on this screen — nothing else is needed from you.
                </Note>
              </>
            ) : null}

            <View style={{ height: 24 }} />
          </ScrollView>

          <View
            style={[
              s.footer,
              { paddingBottom: Math.max(insets.bottom, 12) + 8, borderTopColor: colors.border },
            ]}
          >
            {/* The reason the button will not move, stated where the thumb is
                — not only up beside the field, which may be scrolled away. */}
            {blocking && (!at || touched[at.field]) ? (
              <Text style={s.footerProblem}>{blocking}</Text>
            ) : null}
            <View style={s.footerRow}>
              {step > 0 ? (
                <Touchable
                  style={s.back}
                  onPress={() => setStep((n) => n - 1)}
                  haptics="light"
                  accessibilityLabel="Back a step"
                >
                  <Text style={s.backText}>Back</Text>
                </Touchable>
              ) : null}
              <Touchable
                style={[
                  s.cta,
                  { backgroundColor: blocking ? alpha(colors.blue, 0.4) : colors.blue },
                ]}
                onPress={last ? submit : next}
                disabled={saving}
                haptics="medium"
                accessibilityLabel={last ? "Send my application" : "Continue"}
              >
                <Text style={s.ctaText}>
                  {saving ? "Sending…" : last ? "Send my application" : "Continue"}
                </Text>
                {!last && !saving ? (
                  <ArrowRight size={17} color={colors.white} strokeWidth={2.4} />
                ) : null}
              </Touchable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  const s = useStyles();
  return (
    <View style={s.reviewRow}>
      <Text style={s.reviewLabel}>{label}</Text>
      <Text style={s.reviewValue} numberOfLines={2}>
        {value || "—"}
      </Text>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  barBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barTitle: { color: c.text, fontSize: 16, fontWeight: "800", letterSpacing: -0.2 },
  barStep: { color: c.muted, fontSize: 12, marginTop: 1 },

  body: { paddingHorizontal: 18, paddingTop: 18 },
  stepTitle: { color: c.text, fontSize: 24, fontWeight: "800", letterSpacing: -0.6 },
  stepHint: { color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 20 },

  groupLabel: { color: c.text, fontSize: 13.5, fontWeight: "800" },
  groupHint: { color: c.muted, fontSize: 12, marginTop: 3 },

  review: {
    backgroundColor: c.card,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 14,
  },
  reviewRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  reviewLabel: { color: c.muted, fontSize: 12.5, fontWeight: "700", width: 96 },
  reviewValue: { flex: 1, color: c.text, fontSize: 13.5, fontWeight: "700" },

  blockRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  blockText: { color: c.danger, fontSize: 12.5, fontWeight: "700", flex: 1 },

  footer: {
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    backgroundColor: c.surface,
  },
  footerProblem: { color: c.danger, fontSize: 12.5, fontWeight: "700", marginBottom: 10 },
  footerRow: { flexDirection: "row", gap: 10 },
  back: {
    minHeight: 52,
    paddingHorizontal: 22,
    borderRadius: 16,
    backgroundColor: c.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  backText: { color: c.text, fontSize: 15, fontWeight: "800" },
  cta: {
    flex: 1,
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: c.white, fontSize: 15.5, fontWeight: "800" },
}));
