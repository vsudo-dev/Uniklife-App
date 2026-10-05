/**
 * Edit profile — full-screen sheet (2026-10 redesign after the 1.6.3 review).
 *
 * Laid out like LinkedIn / Threads / Airbnb editors: a live preview composed
 * exactly like the real profile (3:1 cover, avatar overlapping it, camera badge
 * never clipped), then grouped inset cards — Basics, Work, Location, About,
 * Contact & links, Skills & certifications — with labelled inputs, helper text
 * and character counts, a sticky Save with a spinner, and a discard guard when
 * there are unsaved edits.
 *
 * Every field, validation and write is the same as the old modal: photos save
 * immediately on upload; everything else saves on Save via updateMyProfile.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Camera, X } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { JourneyIcon } from "@/components/journey-rail";
import { JOURNEY_STAGES } from "@/lib/uniklife";
import { readableOn } from "@/lib/color";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { pickCropUpload, slotSizeHint, type ImageSlot } from "@/lib/image-upload";
import { updateMyProfile, type PublicProfile } from "@/lib/profiles";
import { haptic } from "@/lib/haptics";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { toastError, toastSuccess, toastWarn } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSession } from "@/providers/session-provider";
import {
  BrandSurface,
  ProfileAvatar,
  useCoverHeight,
} from "@/components/profile/profile-premium";

/** Fields the Save button writes — used for the unsaved-changes check. */
const SAVED_KEYS = [
  "name",
  "handle",
  "role",
  "company",
  "city",
  "headline",
  "about",
  "phone",
  "email",
  "website",
  "skills",
  "certifications",
  "availableForWork",
] as const;

function snapshot(p: PublicProfile): string {
  return JSON.stringify(SAVED_KEYS.map((k) => p[k] ?? null));
}

export function ProfileEditor({
  open,
  profile,
  userId,
  emailFallback,
  onClose,
  onSaved,
}: {
  open: boolean;
  profile: PublicProfile;
  userId: string;
  emailFallback: string;
  onClose: () => void;
  onSaved: (p: PublicProfile) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();
  const { patchMe } = useSession();

  const [form, setForm] = useState(profile);
  const [initial, setInitial] = useState(() => snapshot(profile));
  const [skillDraft, setSkillDraft] = useState("");
  const [certDraft, setCertDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [busySlot, setBusySlot] = useState<ImageSlot | null>(null);

  useEffect(() => {
    if (open) {
      const start = { ...profile, email: profile.email || emailFallback };
      setForm(start);
      setInitial(snapshot(start));
      setSkillDraft("");
      setCertDraft("");
    }
  }, [open, profile, emailFallback]);

  const dirty = useMemo(() => snapshot(form) !== initial, [form, initial]);

  function setField<K extends keyof PublicProfile>(key: K, value: PublicProfile[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addTag(kind: "skills" | "certifications", raw: string) {
    const t = raw.trim();
    if (!t) return;
    setForm((f) => {
      const list = f[kind];
      if (list.some((x) => x.toLowerCase() === t.toLowerCase())) return f;
      return { ...f, [kind]: [...list, t] };
    });
    if (kind === "skills") setSkillDraft("");
    else setCertDraft("");
  }

  function removeTag(kind: "skills" | "certifications", value: string) {
    setForm((f) => ({ ...f, [kind]: f[kind].filter((x) => x !== value) }));
  }

  /** Photos write immediately on upload, exactly as before. */
  async function pickPhoto(slot: "profile_cover" | "profile_avatar") {
    if (busySlot) return;
    haptic("selection");
    setBusySlot(slot);
    const res = await pickCropUpload(slot);
    setBusySlot(null);
    if (res.canceled) return;
    if (res.error || !res.url) {
      toastError("Couldn’t upload", res.error);
      return;
    }
    haptic("success");
    const url = res.url;
    if (slot === "profile_cover") {
      setField("coverUrl", url);
      void updateMyProfile(userId, { coverUrl: url });
    } else {
      setField("avatarUrl", url);
      patchMe({ avatarUrl: url });
      void updateMyProfile(userId, { avatarUrl: url });
    }
    toastSuccess("Photo updated");
  }

  function requestClose() {
    if (saving) return;
    if (!dirty) {
      onClose();
      return;
    }
    void confirmDialog({
      title: "Discard changes?",
      message: "Your edits to this profile haven’t been saved.",
      cancelLabel: "Keep editing",
      confirmLabel: "Discard",
      tone: "destructive",
    }).then((yes) => {
      if (yes) onClose();
    });
  }

  async function save() {
    if (!form.name.trim()) {
      toastWarn("Name required", "Enter your full name.");
      return;
    }
    setSaving(true);
    const res = await updateMyProfile(userId, {
      name: form.name,
      handle: form.handle,
      role: form.role,
      company: form.company,
      city: form.city,
      headline: form.headline,
      about: form.about,
      phone: form.phone,
      email: form.email,
      website: form.website,
      skills: form.skills,
      certifications: form.certifications,
      availableForWork: !!form.availableForWork,
      // Level fields are locked server-side (staff confirm a paid membership),
      // so the profile save never sends them.
    });
    setSaving(false);
    if (res.error) {
      toastError("Could not save", res.error);
      return;
    }
    haptic("success");
    // City feeds the communities Official slot (the member's district community),
    // so the app-wide `me` has to carry the new value the moment it is saved.
    patchMe({
      name: form.name.trim(),
      avatarUrl: form.avatarUrl || undefined,
      city: form.city.trim() || undefined,
    });
    onSaved({
      ...form,
      name: form.name.trim(),
      handle: form.handle.trim().replace(/^@+/, "").toLowerCase(),
    });
  }

  const coverH = useCoverHeight(0) - 32; // card is inset 16px each side → keep 3:1
  const stage =
    JOURNEY_STAGES.find((st) => st.key === (form.uniklifeJourney ?? "boss")) ?? JOURNEY_STAGES[0];
  const stageTone = readableOn(stage.color, colors.bg);

  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={requestClose}
    >
      {/* Android gets no avoidance from KeyboardAvoidingView inside a Modal, so
          the sheet is lifted by the measured keyboard height on both platforms. */}
      <View style={[s.root, { paddingBottom: kb }]}>
        {/* Top bar */}
        <View style={[s.top, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
          <Touchable
            onPress={requestClose}
            hitSlop={12}
            scaleTo={0.9}
            style={s.topIcon}
            accessibilityLabel="Cancel"
          >
            <X size={20} color={colors.text} strokeWidth={2.2} />
          </Touchable>
          <Text style={s.topTitle}>Edit profile</Text>
          <View style={s.topIcon}>
            {dirty ? <View style={s.dirtyDot} accessibilityLabel="Unsaved changes" /> : null}
          </View>
        </View>

        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ── Live preview: cover + overlapping avatar, like the profile ── */}
          <View style={s.previewCard}>
            <Touchable
              onPress={() => void pickPhoto("profile_cover")}
              disabled={!!busySlot}
              scaleTo={0.99}
              accessibilityLabel="Change cover photo"
              style={[s.cover, { height: coverH }]}
            >
              {form.coverUrl ? (
                <Image source={{ uri: form.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <BrandSurface style={StyleSheet.absoluteFill} />
              )}
              <View style={s.coverPill}>
                {busySlot === "profile_cover" ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Camera size={14} color="#FFFFFF" strokeWidth={2.2} />
                )}
                <Text style={s.coverPillText}>{form.coverUrl ? "Change cover" : "Add cover"}</Text>
              </View>
            </Touchable>
            <View style={s.previewBody}>
              <View style={s.previewAvatar}>
                <ProfileAvatar
                  name={form.name || "?"}
                  uri={form.avatarUrl}
                  size={80}
                  busy={busySlot === "profile_avatar"}
                  onPress={() => void pickPhoto("profile_avatar")}
                />
              </View>
              <Text style={s.previewName} numberOfLines={1}>
                {form.name.trim() || "Your name"}
              </Text>
              <Text style={s.previewSub} numberOfLines={2}>
                {[form.handle ? `@${form.handle.replace(/^@+/, "")}` : null, form.headline || null]
                  .filter(Boolean)
                  .join(" · ") || "Add a username and headline"}
              </Text>
              <Text style={s.hint}>
                {`Cover ${slotSizeHint("profile_cover")} · photo ${slotSizeHint("profile_avatar")} · saved as WebP. Photos save as soon as they upload.`}
              </Text>
            </View>
          </View>

          {/* ── Basics ── */}
          <Group title="Basics">
            <Input
              label="Full name"
              required
              value={form.name}
              onChangeText={(v) => setField("name", v)}
              autoComplete="name"
              textContentType="name"
            />
            <Input
              label="Username"
              prefix="@"
              value={form.handle}
              onChangeText={(v) => setField("handle", v.replace(/^@+/, ""))}
              placeholder="handle"
              autoCapitalize="none"
              autoCorrect={false}
              helper="Lowercase; used in your profile link."
            />
            <Input
              label="Headline"
              value={form.headline}
              onChangeText={(v) => setField("headline", v)}
              placeholder="What you help businesses with"
              count
              last
            />
          </Group>

          {/* ── Work ── */}
          <Group title="Work">
            <Input label="Role / title" value={form.role} onChangeText={(v) => setField("role", v)} />
            <Input label="Company" value={form.company} onChangeText={(v) => setField("company", v)} />
            <View style={s.switchRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.switchLabel}>Available for work / partnerships</Text>
                <Text style={s.helper}>Shows an “Open to work” badge on your profile.</Text>
              </View>
              <Switch
                value={!!form.availableForWork}
                onValueChange={(v) => {
                  haptic("selection");
                  setField("availableForWork", v);
                }}
                trackColor={{ true: colors.blue, false: colors.hairline }}
              />
            </View>
            {/* Member level — read-only; it changes only when our team confirms
                a paid membership. The upgrade path lives on /membership. */}
            <View style={[s.row, s.rowLast]}>
              <Text style={s.label}>Member level</Text>
              <View style={s.levelRow}>
                <View style={[s.journeyChip, { backgroundColor: stageTone, borderColor: stageTone }]}>
                  <JourneyIcon journey={stage.key} size={13} color="#FFFFFF" />
                  <Text style={[s.journeyChipText, { color: "#FFFFFF" }]}>{stage.code}</Text>
                </View>
                <Touchable
                  onPress={() => router.push("/membership" as never)}
                  hitSlop={8}
                  accessibilityLabel="How to upgrade your member level"
                >
                  <Text style={s.link}>How to upgrade →</Text>
                </Touchable>
              </View>
            </View>
          </Group>

          {/* ── Location ── */}
          <Group title="Location">
            <Input
              label="City"
              value={form.city}
              onChangeText={(v) => setField("city", v)}
              helper="Links you to your district community."
              last
            />
          </Group>

          {/* ── About ── */}
          <Group title="About">
            <Input
              label="About"
              value={form.about}
              onChangeText={(v) => setField("about", v)}
              multiline
              textAlignVertical="top"
              placeholder="A few lines on what you do and who you work with"
              helper="40+ characters makes your profile stronger."
              count
              last
            />
          </Group>

          {/* ── Contact & links ── */}
          <Group title="Contact & links">
            <Input
              label="Phone"
              value={form.phone}
              onChangeText={(v) => setField("phone", v)}
              keyboardType="phone-pad"
              autoComplete="tel"
            />
            <Input
              label="Email"
              value={form.email}
              onChangeText={(v) => setField("email", v)}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Input
              label="Website"
              value={form.website || ""}
              onChangeText={(v) => setField("website", v)}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              placeholder="example.com"
              last
            />
          </Group>

          {/* ── Skills & certifications ── */}
          <Group title="Skills & certifications">
            <TagEditor
              label="Skills"
              items={form.skills}
              draft={skillDraft}
              setDraft={setSkillDraft}
              placeholder="Add skill"
              onAdd={() => addTag("skills", skillDraft)}
              onRemove={(v) => removeTag("skills", v)}
              kind="skill"
            />
            <TagEditor
              label="Certifications"
              items={form.certifications}
              draft={certDraft}
              setDraft={setCertDraft}
              placeholder="Add certification"
              onAdd={() => addTag("certifications", certDraft)}
              onRemove={(v) => removeTag("certifications", v)}
              kind="certification"
              last
            />
          </Group>
        </ScrollView>

        {/* Sticky save */}
        <View style={[s.footer, { paddingBottom: kb > 0 ? 10 : Math.max(insets.bottom, 10) }]}>
          <Touchable
            onPress={save}
            disabled={saving}
            haptics={null}
            scaleTo={0.98}
            style={[s.saveWrap, saving && { opacity: 0.85 }]}
            accessibilityLabel="Save profile"
          >
            <BrandSurface style={s.saveBtn}>
              {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
              <Text style={s.saveText}>{saving ? "Saving…" : dirty ? "Save changes" : "Save"}</Text>
            </BrandSurface>
          </Touchable>
        </View>
      </View>
    </Modal>
  );
}

/* ─── Pieces ─────────────────────────────────────────────────────── */

function Group({ title, children }: { title: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.group}>
      <Text style={s.groupTitle}>{title}</Text>
      <View style={s.groupCard}>{children}</View>
    </View>
  );
}

function Input({
  label,
  helper,
  required,
  prefix,
  count,
  last,
  multiline,
  value,
  ...rest
}: TextInputProps & {
  label: string;
  helper?: string;
  required?: boolean;
  prefix?: string;
  count?: boolean;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [focus, setFocus] = useState(false);
  const len = (value ?? "").length;
  return (
    <View style={[s.row, last && s.rowLast]}>
      <View style={s.labelRow}>
        <Text style={s.label}>
          {label}
          {required ? <Text style={{ color: colors.danger }}> *</Text> : null}
        </Text>
        {count ? <Text style={s.count}>{len}</Text> : null}
      </View>
      <View style={[s.inputBox, multiline && s.inputBoxArea, focus && { borderColor: colors.blue }]}>
        {prefix ? <Text style={s.prefix}>{prefix}</Text> : null}
        <TextInput
          {...rest}
          value={value}
          multiline={multiline}
          placeholderTextColor={colors.muted as string}
          onFocus={(e) => {
            setFocus(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            rest.onBlur?.(e);
          }}
          style={[s.input, multiline && s.inputArea]}
        />
      </View>
      {helper ? <Text style={s.helper}>{helper}</Text> : null}
    </View>
  );
}

function TagEditor({
  label,
  items,
  draft,
  setDraft,
  placeholder,
  onAdd,
  onRemove,
  kind,
  last,
}: {
  label: string;
  items: string[];
  draft: string;
  setDraft: (v: string) => void;
  placeholder: string;
  onAdd: () => void;
  onRemove: (v: string) => void;
  kind: "skill" | "certification";
  last?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.row, last && s.rowLast]}>
      <View style={s.labelRow}>
        <Text style={s.label}>{label}</Text>
        <Text style={s.count}>{items.length}</Text>
      </View>
      {items.length > 0 ? (
        <View style={s.chipWrap}>
          {items.map((v) => (
            <Touchable
              key={v}
              onPress={() => onRemove(v)}
              style={s.tag}
              scaleTo={0.94}
              accessibilityLabel={`Remove ${kind} ${v}`}
            >
              <Text style={s.tagText}>{v}</Text>
              <X size={12} color={colors.muted} strokeWidth={2.4} />
            </Touchable>
          ))}
        </View>
      ) : null}
      <View style={s.tagAdd}>
        <View style={[s.inputBox, { flex: 1 }]}>
          <TextInput
            style={s.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={placeholder}
            placeholderTextColor={colors.muted as string}
            onSubmitEditing={onAdd}
            returnKeyType="done"
            blurOnSubmit={false}
          />
        </View>
        <Touchable
          style={[s.tagAddBtn, !draft.trim() && { opacity: 0.5 }]}
          onPress={onAdd}
          scaleTo={0.94}
          accessibilityLabel={`Add ${kind}`}
        >
          <Text style={s.tagAddBtnText}>Add</Text>
        </Touchable>
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  top: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: c.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
  },
  topIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topTitle: { fontSize: 17, fontWeight: "700" as const, color: c.text },
  dirtyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.blue },
  body: { padding: 16, paddingBottom: 32, gap: 20 },

  previewCard: {
    borderRadius: 20,
    overflow: "hidden" as const,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  cover: { width: "100%" as const, backgroundColor: c.blue, overflow: "hidden" as const },
  coverPill: {
    position: "absolute" as const,
    right: 10,
    bottom: 10,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  coverPillText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" as const },
  previewBody: { paddingHorizontal: 16, paddingBottom: 16 },
  previewAvatar: { marginTop: -44, alignSelf: "flex-start" as const },
  previewName: { marginTop: 8, fontSize: 18, fontWeight: "800" as const, color: c.text },
  previewSub: { marginTop: 2, fontSize: 13, fontWeight: "500" as const, color: c.muted },
  hint: { marginTop: 10, fontSize: 11, lineHeight: 15, fontWeight: "500" as const, color: c.muted },

  group: { gap: 8 },
  groupTitle: {
    marginLeft: 4,
    fontSize: 12,
    fontWeight: "700" as const,
    letterSpacing: 0.6,
    textTransform: "uppercase" as const,
    color: c.muted,
  },
  groupCard: {
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 14,
  },
  row: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
  },
  rowLast: { borderBottomWidth: 0 },
  labelRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: 6,
  },
  label: { fontSize: 13, fontWeight: "600" as const, color: c.text },
  count: { fontSize: 11, fontWeight: "600" as const, color: c.muted, fontVariant: ["tabular-nums" as const] },
  helper: { marginTop: 6, fontSize: 12, lineHeight: 16, color: c.muted },
  inputBox: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.hairline,
    backgroundColor: c.inputBg,
    paddingHorizontal: 12,
  },
  inputBoxArea: { alignItems: "flex-start" as const },
  prefix: { fontSize: 15, fontWeight: "600" as const, color: c.muted, marginRight: 2 },
  input: { flex: 1, fontSize: 15, color: c.text, paddingVertical: 10 },
  inputArea: { minHeight: 110, paddingTop: 12 },

  switchRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.hairline,
  },
  switchLabel: { fontSize: 14, fontWeight: "600" as const, color: c.text },
  levelRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 10,
  },
  journeyChip: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  journeyChipText: { fontSize: 11, fontWeight: "700" as const, letterSpacing: 1 },
  link: { fontSize: 13, fontWeight: "700" as const, color: c.blue },

  chipWrap: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 6, marginBottom: 8 },
  tag: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.blueSoft,
  },
  tagText: { fontSize: 13, fontWeight: "600" as const, color: c.text },
  tagAdd: { flexDirection: "row" as const, gap: 8, alignItems: "center" as const },
  tagAddBtn: {
    height: 46,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.blueSoft,
  },
  tagAddBtnText: { color: c.blue, fontWeight: "700" as const, fontSize: 14 },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: c.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
  },
  saveWrap: { borderRadius: 14, overflow: "hidden" as const },
  saveBtn: {
    height: 50,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
  },
  saveText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" as const },
}));
