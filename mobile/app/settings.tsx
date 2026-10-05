/**
 * Settings — one section.
 *
 * Groups, top to bottom (same order as the web page): Account · Security
 * (login alerts, password, devices) · Preferences (theme, language, updates) ·
 * Privacy & data (legal, delete account) · Sign out. Languages are English
 * and Telugu only; a password change needs an emailed code first, enforced by
 * auth-otp `change_password` on the server.
 *
 * This used to be split into a "General" tab and a "Security" tab, which
 * meant a password change and an app-language pick lived on different
 * screens for no reason a member could see. It is now one continuous list,
 * simplified to the controls people actually use: fewer privacy toggles
 * nobody understood the effect of, no currency picker (nothing here is
 * priced), no consent checkboxes duplicating what the Privacy Policy
 * already says. Login alerts, password, and devices stay — those are real
 * account safety, not preference clutter.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { key, peek, put } from "@/lib/query-cache";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
  ScrollView as RNScrollView,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { clearUserScopedData } from "@/lib/session-teardown";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { AppIcon, LogOut, Trash2, Smartphone, Laptop, Pencil, Check } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Logout, SettingsGlyph } from "@/components/settings/icon-map";
import { Avatar } from "@/components/avatar";
import { AccentChip, type Vivid } from "@/components/ui/premium";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import {
  ChoiceChip,
  IdentityHero,
  SettingsGroup,
  SettingsInfoRow,
  SettingsNavRow,
  SettingsToggleRow,
  StatusChip,
} from "@/components/settings/primitives";
import {
  APP_LANGUAGE_OPTIONS,
  NATIVE_LANGUAGE_OPTIONS,
  type LocaleId,
  type NativeLangId,
} from "@/lib/i18n";
import { changePasswordWithOtp, sendEmailOtp } from "@/lib/auth-otp";
import {
  listAuthSessions,
  loadAuthSessionInfo,
  loadUserSettings,
  patchUserSettings,
  requestAccountDeletion,
  revokeOtherSessions,
  revokeSession,
  securityBand,
  securityScore,
  subscribeUserSettings,
  type AuthSessionInfo,
  type DeviceSession,
  type UserSettings, loadMemberCode } from "@/lib/user-settings";
import { fetchMyProfile, updateMyProfile } from "@/lib/profiles";
import {
  checkForUpdate,
  getCurrentVersion,
  type AndroidRelease,
  type CurrentVersion,
} from "@/lib/app-update";
import { UpdateSheet } from "@/components/update-sheet";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { onColor } from "@/lib/color";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastSuccess, toastWarn } from "@/lib/feedback";
import { useLocale, useT } from "@/providers/locale-provider";
import { supabase } from "@/lib/supabase";
import { deviceSignOut, listMyDevices, type AccessDevice } from "@/lib/access-limits";
import { agoLabel, isMobilePlatform, platformLabel } from "@/components/device-limit-gate";

/* English and Telugu only — the app language and the Translate target alike. */
const APP_LANGUAGES = APP_LANGUAGE_OPTIONS;

/** Fallback friendly label from a raw user-agent string. */
function describeMobileDevice(ua: string | null): { label: string; mobile: boolean } {
  if (!ua) return { label: "Unknown device", mobile: false };
  const s = ua.toLowerCase();
  const mobile = /iphone|android|ipad|mobile|okhttp|expo|dart|cfnetwork/.test(s);
  let os = "Device";
  if (/iphone|ios|cfnetwork/.test(s)) os = "iPhone";
  else if (/ipad/.test(s)) os = "iPad";
  else if (/android/.test(s)) os = "Android";
  else if (/windows/.test(s)) os = "Windows";
  else if (/mac os|macintosh/.test(s)) os = "Mac";
  else if (/linux/.test(s)) os = "Linux";
  let app = "";
  if (/unikbiz|expo|okhttp|cfnetwork|dart/.test(s)) app = "Uniklife app";
  else if (/edg\//.test(s)) app = "Edge";
  else if (/chrome/.test(s)) app = "Chrome";
  else if (/firefox/.test(s)) app = "Firefox";
  else if (/safari/.test(s)) app = "Safari";
  return { label: app ? `${app} · ${os}` : os, mobile };
}

/**
 * Prefer stored device metadata (real model + OS version, captured at sign-in),
 * fall back to user-agent parsing for older sessions.
 */
function mobileDeviceLabel(sess: DeviceSession): {
  title: string;
  osLine: string;
  mobile: boolean;
} {
  if (sess.deviceName || sess.osName) {
    const mobile = sess.platform === "ios" || sess.platform === "android";
    const osLine = [
      [sess.osName, sess.osVersion].filter(Boolean).join(" "),
      sess.client,
      sess.appVersion ? `v${sess.appVersion}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      title: sess.deviceName || sess.osName || "Device",
      osLine,
      mobile,
    };
  }
  const d = describeMobileDevice(sess.userAgent);
  return { title: d.label, osLine: "", mobile: d.mobile };
}

export default function SettingsScreen() {
  const { colors, isDark, mode, setMode } = useTheme();
  const t = useT();
  const {
    locale: appLocale,
    nativeLang: appNative,
    setLocale: applyLocale,
    setNativeLang: applyNative,
    applyFromSettings,
  } = useLocale();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const scrollY = useSharedValue(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scrollRef = useRef<any>(null);
  const contentY = useRef(0);
  const sectionY = useRef<Record<string, number>>({});
  const jumpTo = (key: string) => {
      const y = sectionY.current[key];
      if (y == null) return;
      scrollRef.current?.scrollTo?.({ y: Math.max(0, contentY.current + y - headerH - 8), animated: true });
  };
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const headerH = glassHeaderHeight(insets.top);

  /**
   * Seeded from cache, not driven by useCached.
   *
   * Several call sites mutate `settings` optimistically and a realtime
   * subscription feeds setSettings directly, so this screen keeps owning its
   * state; the cache only supplies an instant first paint.
   */
  const SETTINGS_KEY = myId ? key("settings", myId) : null;
  const seed = SETTINGS_KEY
    ? peek<{
        settings: UserSettings | null;
        profileName: string;
        bizName: string;
        phone: string;
        avatarUrl?: string;
      }>(SETTINGS_KEY)
    : undefined;

  const [settings, setSettings] = useState<UserSettings | null>(seed?.settings ?? null);
  const [loading, setLoading] = useState(!seed);
  const hasContentRef = useRef(!!seed);
  const [saving, setSaving] = useState<string | null>(null);
  const [profileName, setProfileName] = useState(seed?.profileName ?? "");
  const [bizName, setBizName] = useState(seed?.bizName ?? "");
  const [phone, setPhone] = useState(seed?.phone ?? "");
  const [memberCode, setMemberCode] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(seed?.avatarUrl);

  useEffect(() => {
    setSettings((prev) =>
      prev && prev.locale !== appLocale ? { ...prev, locale: appLocale } : prev,
    );
  }, [appLocale]);

  const load = useCallback(async () => {
    if (!myId) {
      setSettings(null);
      setLoading(false);
      return;
    }
    if (!hasContentRef.current) setLoading(true);
    const [st, prof, code] = await Promise.all([
      loadUserSettings(myId),
      fetchMyProfile(myId),
      loadMemberCode(myId),
    ]);
    setSettings(st);
    applyFromSettings({
      locale: st.locale,
      nativeLang: st.nativeLang,
      currency: st.currency,
      timezone: st.timezone,
    });
    setProfileName(prof?.name || "");
    setBizName(prof?.company || "");
    setPhone(prof?.phone || "");
    setAvatarUrl(prof?.avatarUrl || undefined);
    setMemberCode(code);
    setLoading(false);
    hasContentRef.current = true;
    if (SETTINGS_KEY) {
      put(
        SETTINGS_KEY,
        {
          settings: st,
          profileName: prof?.name || "",
          bizName: prof?.company || "",
          phone: prof?.phone || "",
          avatarUrl: prof?.avatarUrl || undefined,
        },
        { persist: true },
      );
    }
  }, [myId, applyFromSettings]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!myId) return;
    return subscribeUserSettings(myId, setSettings);
  }, [myId]);

  async function toggle(k: keyof UserSettings, next: boolean) {
    if (!settings || !myId) return;
    const prev = settings;
    setSettings({ ...settings, [k]: next });
    setSaving(String(k));
    const res = await patchUserSettings({ [k]: next }, myId);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      toastError("Could not save", res.error || "Try again.");
      return;
    }
    if (res.settings) setSettings(res.settings);
  }

  async function savePatch(patch: Partial<UserSettings>) {
    if (!settings || !myId) return;
    const prev = settings;
    setSettings({ ...settings, ...patch });
    setSaving("patch");
    if (patch.locale) await applyLocale(patch.locale, { persistCloud: false });
    if (patch.nativeLang) await applyNative(patch.nativeLang, { persistCloud: false });
    const res = await patchUserSettings(patch, myId);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      if (patch.locale) await applyLocale(prev.locale, { persistCloud: false });
      if (patch.nativeLang) await applyNative(prev.nativeLang, { persistCloud: false });
      toastError("Could not save", res.error || "Try again.");
      return;
    }
    if (res.settings) setSettings(res.settings);
    if (patch.locale) toastSuccess(t("App language updated"), langLabel(patch.locale));
    if (patch.nativeLang) toastSuccess("Translate language updated", langLabel(patch.nativeLang));
  }

  async function savePhone(next: string) {
    if (!myId) return;
    const prevPhone = phone;
    const trimmed = next.trim();
    setPhone(trimmed);
    setSaving("phone");
    const { error } = await updateMyProfile(myId, { phone: trimmed });
    setSaving(null);
    if (error) {
      setPhone(prevPhone);
      toastError("Could not update phone", error);
      return;
    }
    toastSuccess(trimmed ? "Phone updated" : "Phone removed");
  }

  const displayName =
    profileName ||
    (session?.user?.user_metadata?.name as string | undefined) ||
    session?.user?.email?.split("@")[0] ||
    "Member";
  const email = session?.user?.email || "—";

  const score = settings
    ? securityScore(settings, {
        hasTotp: settings.twofaEnabled,
        passkeyCount: settings.passkeyEnabled ? 1 : 0,
      })
    : 0;
  const band = securityBand(score);

  if (!myId) {
    return (
      <View style={s.page}>
        <View style={[s.centered, s.gate, { paddingTop: headerH + 40 }]}>
          <View style={s.gateIcon}>
            <SettingsGlyph icon="lock-closed" size={28} color={colors.blue as string} weight="Filled" />
          </View>
          <Text style={s.gateTitle}>Sign in to manage settings</Text>
          <Text style={s.gateCopy}>
            Your preferences are saved to your Uniklife account.
          </Text>
          <Touchable style={s.cta} onPress={() => router.push("/(auth)/login" as never)}>
            <Text style={s.ctaText}>Sign in</Text>
          </Touchable>
        </View>
        <GlassHeader title={t("Settings")} />
      </View>
    );
  }

  return (
    <View style={s.page}>
      <Animated.ScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: headerH,
          paddingBottom: 48 + insets.bottom,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <IdentityHero
          name={displayName}
          email={email}
          score={score}
          scoreLabel={band.label}
          avatar={<Avatar name={displayName} uri={avatarUrl} size={58} />}
          onPressProfile={() => router.push("/(tabs)/profile" as never)}
        />

        {settings && !loading ? (
          <RNScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.jumpRow}
          >
            {JUMPS.map((j) => (
              <Touchable
                key={j.key}
                onPress={() => jumpTo(j.key)}
                haptics="selection"
                scaleTo={0.94}
                accessibilityLabel={`Jump to ${j.label}`}
              >
                <AccentChip label={j.label} tone={j.tone} icon={j.icon} />
              </Touchable>
            ))}
          </RNScrollView>
        ) : null}

        <View style={s.content} onLayout={(e) => { contentY.current = e.nativeEvent.layout.y; }}>
          {loading || !settings ? (
            <View style={s.loadingBlock}>
              <ActivityIndicator color={colors.blue} size="large" />
              <Text style={s.loadingCopy}>{t("Loading your preferences…")}</Text>
            </View>
          ) : (
            <SettingsPanel
              settings={settings}
              saving={saving}
              displayName={displayName}
              email={email}
              memberCode={memberCode}
              bizName={bizName}
              phone={phone}
              isDark={isDark}
              mode={mode}
              setMode={setMode}
              onToggle={toggle}
              onSave={savePatch}
              onSavePhone={savePhone}
              activeLocale={appLocale}
              activeNative={appNative}
              userId={myId}
              onSectionLayout={(k, y) => { sectionY.current[k] = y; }}
            />
          )}
        </View>
      </Animated.ScrollView>

      <GlassHeader
        title={t("Settings")}
        scrollY={scrollY}
        actions={
          saving ? (
            <StatusChip label={t("Saving…")} tone="brand" />
          ) : settings?.updatedAt ? (
            <StatusChip label="Saved" tone="green" />
          ) : null
        }
      />
    </View>
  );
}

/* Quick-jump chips under the hero: one tap scrolls to a section. */
const JUMPS: { key: string; label: string; tone: Vivid; icon: "person" | "shield-checkmark" | "phone-portrait" | "color-palette" | "language" | "cloud-download" | "document-text" | "warning" }[] = [
  { key: "account", label: "Account", tone: "blue", icon: "person" },
  { key: "security", label: "Security", tone: "mint", icon: "shield-checkmark" },
  { key: "devices", label: "Devices", tone: "mint", icon: "phone-portrait" },
  { key: "appearance", label: "Appearance", tone: "violet", icon: "color-palette" },
  { key: "language", label: "Language", tone: "violet", icon: "language" },
  { key: "updates", label: "Updates", tone: "blue", icon: "cloud-download" },
  { key: "legal", label: "Help & legal", tone: "amber", icon: "document-text" },
  { key: "danger", label: "Sign out", tone: "coral", icon: "warning" },
];

function langLabel(id: LocaleId | NativeLangId): string {
  return APP_LANGUAGES.find((l) => l.id === id)?.en ?? "English";
}

/* ═══════════════════════════════════════════════════════════════════════
   APP UPDATES (in-app APK — Android)
═══════════════════════════════════════════════════════════════════════ */

function AppUpdateGroup() {
  const t = useT();
  const [current] = useState<CurrentVersion>(() => getCurrentVersion());
  const [status, setStatus] = useState<string>("");
  const [checking, setChecking] = useState(false);
  const [release, setRelease] = useState<AndroidRelease | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  async function check() {
    setChecking(true);
    setStatus("Checking…");
    const res = await checkForUpdate();
    setChecking(false);
    if (res.status === "available") {
      setRelease(res.release);
      setStatus(`v${res.release.versionName} ready`);
      setSheetOpen(true);
    } else if (res.status === "current") {
      setStatus("Up to date");
      toastSuccess("You're on the latest version", `v${current.versionName}`);
    } else if (res.status === "unsupported") {
      setStatus("Use the App Store");
      toastWarn("Updates are managed by the store on this platform");
    } else {
      setStatus("Check failed");
      toastError("Could not check for updates", res.error);
    }
  }

  return (
    <SettingsGroup title={t("App & Updates")} hint="In-app delivery" accent="brand">
      <SettingsInfoRow
        icon="phone-portrait-outline"
        label={t("Installed Version")}
        value={`v${current.versionName} (${current.versionCode})`}
        accent="brand"
      />
      <SettingsNavRow
        icon="cloud-download-outline"
        label={t("Check for updates")}
        description={checking ? "Checking…" : "Download the latest Uniklife release"}
        value={status || undefined}
        accent="brand"
        onPress={checking ? undefined : () => void check()}
        last
      />
      <UpdateSheet
        visible={sheetOpen}
        release={release}
        current={current}
        onClose={() => setSheetOpen(false)}
      />
    </SettingsGroup>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   PHONE — an inline editable row, not a read-only fact
═══════════════════════════════════════════════════════════════════════ */

function PhoneRow({
  phone,
  busy,
  onSave,
}: {
  phone: string;
  busy: boolean;
  onSave: (next: string) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(phone);

  useEffect(() => {
    if (!editing) setDraft(phone);
  }, [phone, editing]);

  if (editing) {
    return (
      <View style={s.phoneEditRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="e.g. +91 98765 43210"
          placeholderTextColor={colors.muted3}
          keyboardType="phone-pad"
          autoFocus
          style={s.phoneInput}
        />
        <Touchable
          style={s.phoneSaveBtn}
          disabled={busy}
          onPress={() => {
            setEditing(false);
            onSave(draft);
          }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={onColor(colors.blue)} />
          ) : (
            <Check size={16} color={onColor(colors.blue)} strokeWidth={2.6} />
          )}
        </Touchable>
      </View>
    );
  }

  return (
    <Touchable style={s.phoneRow} onPress={() => setEditing(true)}>
      <View style={s.phoneIconWrap}>
        <SettingsGlyph icon="call-outline" size={18} color={colors.blue as string} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.phoneLabel}>Phone</Text>
        <Text style={s.phoneValue}>{phone || "Add your phone number"}</Text>
      </View>
      <Pencil size={15} color={colors.muted3} strokeWidth={2.2} />
    </Touchable>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   ONE SETTINGS SECTION
═══════════════════════════════════════════════════════════════════════ */

function SettingsPanel({
  settings,
  saving,
  displayName,
  email,
  memberCode,
  bizName,
  phone,
  isDark,
  mode,
  setMode,
  onToggle,
  onSave,
  onSavePhone,
  activeLocale,
  activeNative,
  userId,
  onSectionLayout,
}: {
  settings: UserSettings;
  saving: string | null;
  displayName: string;
  email: string;
  memberCode: string;
  bizName: string;
  phone: string;
  isDark: boolean;
  mode: "light" | "dark";
  setMode: (m: "light" | "dark") => void;
  onToggle: (k: keyof UserSettings, next: boolean) => void;
  onSave: (patch: Partial<UserSettings>) => void | Promise<void>;
  onSavePhone: (next: string) => void | Promise<void>;
  activeLocale: LocaleId;
  activeNative: NativeLangId;
  userId: string;
  onSectionLayout?: (key: string, y: number) => void;
}) {
  const { colors } = useTheme();
  const mark = (key: string) => (e: { nativeEvent: { layout: { y: number } } }) =>
    onSectionLayout?.(key, e.nativeEvent.layout.y);
  const t = useT();
  const s = useStyles();
  const locale = activeLocale || settings.locale;
  const nativeLang = activeNative || settings.nativeLang;

  const [authInfo, setAuthInfo] = useState<AuthSessionInfo | null>(null);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  /* Devices that count toward the device limit (0259). When present they ARE
     the list; the raw auth-session list is only the fallback for accounts with
     no registered device yet. */
  const [devices, setDevices] = useState<AccessDevice[]>([]);
  const [delBusy, setDelBusy] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setAuthLoading(true);
      const [a, sess, devs] = await Promise.all([
        loadAuthSessionInfo(),
        listAuthSessions(),
        listMyDevices().catch(() => [] as AccessDevice[]),
      ]);
      if (!alive) return;
      setDevices(devs);
      setAuthInfo(a);
      setSessions(sess);
      setAuthLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  async function doSignOut() {
    const ok = await confirm({
      title: t("Sign out?"),
      message: "You can sign back in anytime with the same account.",
      confirmLabel: t("Sign out"),
      cancelLabel: t("Stay"),
      tone: "danger",
      icon: "log-out-outline",
    });
    if (!ok) return;
    await supabase?.auth.signOut({ scope: "local" });
    clearUserScopedData();
    router.replace("/(auth)/login" as never);
  }

  async function doDeleteAccount() {
    const ok = await confirm({
      title: "Delete your account?",
      message: "This permanently deletes your account and data within 30 days. It cannot be undone.",
      confirmLabel: "Delete account",
      cancelLabel: "Keep account",
      tone: "danger",
      icon: "trash-outline",
    });
    if (!ok) return;
    setDelBusy(true);
    const res = await requestAccountDeletion();
    setDelBusy(false);
    if (!res.ok) {
      toastError("Could not request deletion", res.error || "Try again.");
      return;
    }
    toastSuccess("Deletion requested", "Your account will be removed within 30 days.");
    await supabase?.auth.signOut({ scope: "global" });
    clearUserScopedData();
    router.replace("/(auth)/login" as never);
  }

  async function endOneDevice(sessionId: string) {
    const ok = await confirm({
      title: "Sign out this device?",
      message: "That device will be signed out the next time it reconnects.",
      confirmLabel: "Sign out device",
      cancelLabel: "Cancel",
      tone: "danger",
      icon: "log-out-outline",
    });
    if (!ok) return;
    setSessionBusy(sessionId);
    const res = await revokeSession(sessionId);
    setSessionBusy(null);
    if (!res.ok) {
      toastError("Could not sign out that device", res.error || "Try again.");
      return;
    }
    setSessions((prev) => prev.filter((x) => x.id !== sessionId));
    toastSuccess("Device signed out");
  }

  async function endAccessDevice(d: AccessDevice) {
    const ok = await confirm({
      title: "Sign out this device?",
      message: "It frees a device slot now; that device is logged out within about an hour.",
      confirmLabel: "Sign out device",
      cancelLabel: "Cancel",
      tone: "danger",
      icon: "log-out-outline",
    });
    if (!ok) return;
    setSessionBusy(d.device_id);
    try {
      await deviceSignOut(d.device_id);
      setDevices((prev) => prev.filter((x) => x.device_id !== d.device_id));
      toastSuccess("Device signed out");
    } catch {
      toastError("Could not sign out that device", "Try again.");
    } finally {
      setSessionBusy(null);
    }
  }

  async function endOtherDevices() {
    const ok = await confirm({
      title: "Log out all other devices?",
      message: "You will stay signed in here. Every other device is signed out.",
      confirmLabel: "Log out others",
      cancelLabel: "Cancel",
      tone: "danger",
      icon: "log-out-outline",
    });
    if (!ok) return;
    setSessionBusy("others");
    await Promise.all(
      devices.filter((d) => !d.current).map((d) => deviceSignOut(d.device_id).catch(() => null)),
    );
    setDevices((prev) => prev.filter((d) => d.current));
    const res = await revokeOtherSessions();
    setSessionBusy(null);
    if (!res.ok) {
      toastError("Could not sign out other devices", res.error || "Try again.");
      return;
    }
    setSessions((prev) => prev.filter((x) => x.current));
    toastSuccess(
      res.count ? `Signed out ${res.count} other device${res.count === 1 ? "" : "s"}` : "Other devices signed out",
    );
  }

  return (
    <View style={s.stack}>
      {/* ── ACCOUNT ── */}
      <View onLayout={mark("account")}>
      <SettingsGroup title={t("Account")} accent="brand">
        <SettingsNavRow
          icon="person-outline"
          label={t("Profile details")}
          value={displayName}
          onPress={() => router.push("/(tabs)/profile" as never)}
        />
        <SettingsNavRow
          icon="business-outline"
          label={t("Your businesses")}
          value={bizName || "Manage"}
          accent="events"
          onPress={() => router.push("/businesses" as never)}
        />
        {/* Above Email deliberately: this is the one value that identifies an
            account to support without exposing an email, and unlike the
            @handle it never changes. */}
        <SettingsInfoRow
          icon="finger-print-outline"
          label="Member ID"
          value={memberCode || "—"}
          accent="muted"
        />
        <SettingsInfoRow icon="mail-outline" label="Email" value={email} accent="muted" />
        <PhoneRow phone={phone} busy={saving === "phone"} onSave={(next) => void onSavePhone(next)} />
        <SettingsNavRow
          icon="gift-outline"
          label={t("Apply")}
          description={t("Share your link and earn rewards")}
          accent="gold"
          onPress={() => router.push("/refer" as never)}
          last
        />
      </SettingsGroup>
      </View>

      {/* ── SECURITY ── */}
      <View onLayout={mark("security")}>
      <SettingsGroup title="Security" hint="Login & password" accent="green">
        <SettingsToggleRow
          icon="notifications-outline"
          label="Login alerts"
          description="Notify when a new device signs in"
          on={settings.loginAlerts}
          busy={saving === "loginAlerts"}
          accent="green"
          onToggle={() => onToggle("loginAlerts", !settings.loginAlerts)}
        />
        <PasswordChange email={email} />
      </SettingsGroup>
      </View>

      {/* Devices */}
      <View onLayout={mark("devices")}>
      {authLoading ? (
        <View style={s.loadingBlock}>
          <ActivityIndicator color={colors.green} />
          <Text style={s.loadingCopy}>Loading devices…</Text>
        </View>
      ) : (
        <SettingsGroup
          title={`Devices${(devices.length || sessions.length) ? ` (${devices.length || sessions.length})` : ""}`}
          hint="Where you're signed in"
          accent="green"
        >
          {authInfo?.lastSignIn ? (
            <SettingsInfoRow
              icon="time-outline"
              label="Last sign-in"
              value={new Date(authInfo.lastSignIn).toLocaleString("en-IN")}
              accent="green"
            />
          ) : null}
          {devices.map((d, i) => (
            <View key={d.device_id} style={[s.sessionRow, i < devices.length - 1 && s.rowLine]}>
              <View style={s.sessionIcon}>
                {isMobilePlatform(d.platform) ? (
                  <Smartphone size={18} color={colors.green} strokeWidth={2} />
                ) : (
                  <Laptop size={18} color={colors.green} strokeWidth={2} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.payTitle}>{d.name || platformLabel(d.platform)}</Text>
                <Text style={s.payMeta} numberOfLines={2}>
                  {`${platformLabel(d.platform)} · ${d.current ? "Active now" : agoLabel(d.last_seen_at)}`}
                </Text>
              </View>
              {d.current ? (
                <StatusChip label="This device" tone="green" />
              ) : (
                <Touchable
                  hitSlop={8}
                  disabled={sessionBusy === d.device_id}
                  onPress={() => endAccessDevice(d)}
                  haptics="warning"
                  scaleTo={0.94}
                  accessibilityLabel={`Sign out ${d.name ?? "that device"}`}
                  style={[s.sessRevoke, sessionBusy === d.device_id && { opacity: 0.6 }]}
                >
                  {sessionBusy === d.device_id ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Text style={s.sessRevokeText}>Sign out</Text>
                  )}
                </Touchable>
              )}
            </View>
          ))}
          {(devices.length ? [] : sessions).map((sess, i) => {
            const dev = mobileDeviceLabel(sess);
            const meta = [
              dev.osLine,
              sess.current
                ? "Active now"
                : sess.lastSeen
                  ? `Active ${new Date(sess.lastSeen).toLocaleDateString("en-IN")}`
                  : "Signed in",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <View key={sess.id} style={[s.sessionRow, i < sessions.length - 1 && s.rowLine]}>
                <View style={s.sessionIcon}>
                  {dev.mobile ? (
                    <Smartphone size={18} color={colors.green} strokeWidth={2} />
                  ) : (
                    <Laptop size={18} color={colors.green} strokeWidth={2} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.payTitle}>{dev.title}</Text>
                  <Text style={s.payMeta} numberOfLines={2}>
                    {meta}
                  </Text>
                </View>
                {sess.current ? (
                  <StatusChip label="This device" tone="green" />
                ) : (
                  <Touchable
                    hitSlop={8}
                    disabled={sessionBusy === sess.id}
                    onPress={() => endOneDevice(sess.id)}
                    haptics="warning"
                    scaleTo={0.94}
                    accessibilityLabel={`Sign out ${sess.deviceName ?? "this device"}`}
                    style={[s.sessRevoke, sessionBusy === sess.id && { opacity: 0.6 }]}
                  >
                    {sessionBusy === sess.id ? (
                      <ActivityIndicator size="small" color={colors.danger} />
                    ) : (
                      <Text style={s.sessRevokeText}>Sign out</Text>
                    )}
                  </Touchable>
                )}
              </View>
            );
          })}
          {(devices.length ? devices.some((x) => !x.current) : sessions.some((x) => !x.current)) ? (
            <Touchable
              disabled={sessionBusy === "others"}
              onPress={endOtherDevices}
              haptics="warning"
              scaleTo={0.96}
              accessibilityLabel="Log out all other devices"
              style={[s.sessAllBtn, sessionBusy === "others" && { opacity: 0.7 }]}
            >
              {sessionBusy === "others" ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : (
                <LogOut size={16} color={colors.danger} strokeWidth={2} />
              )}
              <Text style={s.sessAllText}>Log out all other devices</Text>
            </Touchable>
          ) : null}
          <Text style={s.sessHint}>
            You stay signed in until 30 days of inactivity. Signing out a device takes effect within about an hour.
          </Text>
        </SettingsGroup>
      )}
      </View>

      {/* ── PREFERENCES ── */}
      <View onLayout={mark("appearance")}>
      <SettingsGroup title={t("Appearance & Theme")} hint="Instant switch" accent="brand">
        <View style={s.themePick}>
          <ThemeCard mode="light" active={mode === "light"} label={t("Light")} onPress={() => setMode("light")} />
          <ThemeCard mode="dark" active={mode === "dark"} label={t("Dark")} onPress={() => setMode("dark")} />
        </View>
        <Text style={s.themeHint}>
          {isDark
            ? "OLED Deep Space · Midnight navy surfaces with high contrast"
            : "Porcelain Slate · Clean light wash with royal blue accents"}
        </Text>
      </SettingsGroup>
      </View>

      {/* Language */}
      <View onLayout={mark("language")}>
      <SettingsGroup title={t("App Language")} hint="English · తెలుగు" accent="learn">
        <View style={s.chipGrid}>
          {APP_LANGUAGES.map((l) => (
            <ChoiceChip
              key={l.id}
              label={l.native}
              sub={l.en}
              selected={locale === l.id}
              accent="learn"
              onPress={() => void onSave({ locale: l.id as LocaleId })}
            />
          ))}
        </View>
      </SettingsGroup>
      </View>

      {/* Translate target — the language the Translate button on posts turns text into. */}
      <SettingsGroup title="Translate posts into" accent="learn">
        <View style={s.chipGrid}>
          {NATIVE_LANGUAGE_OPTIONS.map((l) => (
            <ChoiceChip
              key={l.id}
              label={l.native}
              sub={l.en}
              selected={nativeLang === l.id}
              accent="learn"
              onPress={() => void onSave({ nativeLang: l.id as NativeLangId })}
            />
          ))}
        </View>
      </SettingsGroup>

      {/* App & Updates */}
      <View onLayout={mark("updates")}>
      <AppUpdateGroup />
      </View>

      {/* ── PRIVACY & DATA ── */}
      <View onLayout={mark("legal")}>
      <SettingsGroup title="Privacy & data" hint={t("Legal & Policies")} accent="muted">
        <SettingsNavRow icon="help-circle-outline" label="FAQ & Help" onPress={() => router.push("/legal/faq" as never)} />
        <SettingsNavRow icon="document-text-outline" label={t("Terms of Service")} onPress={() => router.push("/legal/terms" as never)} />
        <SettingsNavRow icon="shield-checkmark-outline" label={t("Privacy Policy")} onPress={() => router.push("/legal/privacy" as never)} />
        <SettingsNavRow icon="cash-outline" label={t("Refund Policy")} onPress={() => router.push("/legal/refund" as never)} last />
      </SettingsGroup>
      </View>

      {/* ── DANGER ZONE — session + account removal, kept apart at the bottom ── */}
      <View onLayout={mark("danger")}>
      <SettingsGroup title="Danger zone" hint="Careful" accent="danger">
      {/* Sign Out */}
      <Touchable
        style={s.signOut}
        onPress={doSignOut}
        haptics="warning"
        scaleTo={1}
        dimTo={0.6}
        accessibilityLabel={t("Sign out")}
      >
        <View style={s.signOutIcon}>
          <Logout size={18} color={colors.danger as string} weight="Outline" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.signOutLabel}>{t("Sign out")}</Text>
          <Text style={s.signOutSub}>Ends your active session on this device</Text>
        </View>
      </Touchable>
        <View style={s.pwBlock}>
          <Text style={s.dangerCopy}>
            Deleting your account removes your profile, content, and data within 30 days, as described in our
            Privacy Policy. This cannot be undone.
          </Text>
          <Touchable
            style={[s.deleteBtn, delBusy && { opacity: 0.7 }]}
            disabled={delBusy}
            onPress={doDeleteAccount}
            haptics="warning"
            scaleTo={0.96}
            accessibilityLabel="Delete my account"
          >
            {delBusy ? (
              <ActivityIndicator color={colors.danger} size="small" />
            ) : (
              <Trash2 size={16} color={colors.danger} strokeWidth={2} />
            )}
            <Text style={s.deleteBtnText}>Delete my account</Text>
          </Touchable>
        </View>
      </SettingsGroup>
      </View>

      {settings.updatedAt ? (
        <Text style={s.footerMeta}>
          Last saved ·{" "}
          {new Date(settings.updatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </Text>
      ) : null}
    </View>
  );
}

/* ───────────────────────────────────────────────────────────────────────────
   PASSWORD — emailed code first, then the new password.
   The code and password are sent together to auth-otp `change_password`,
   which checks the code was issued to this signed-in account's own email, so
   the gate is enforced by the server, not by hiding fields here.
─────────────────────────────────────────────────────────────────────────── */
const RESEND_SECONDS = 45; // auth-otp's per-address send throttle

function PasswordChange({ email }: { email: string }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [step, setStep] = useState<"idle" | "code" | "password">("idle");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function reset() {
    setStep("idle");
    setCode("");
    setPw("");
    setPw2("");
    setError(null);
  }

  async function send() {
    if (!email) {
      setError("No email on this account");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await sendEmailOtp(email, "reset");
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Could not send the code");
      return;
    }
    setCooldown(RESEND_SECONDS);
    setStep((cur) => (cur === "idle" ? "code" : cur));
    toastSuccess("Code sent", email);
  }

  async function save() {
    if (pw.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (pw !== pw2) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await changePasswordWithOtp(email, code, pw);
    setBusy(false);
    if (!res.ok) {
      const msg = res.error || "Could not update password";
      setError(msg);
      // A wrong or expired code has to be re-entered, not the password.
      if (/code|otp|attempt|expired/i.test(msg)) setStep("code");
      return;
    }
    reset();
    toastSuccess("Password updated");
  }

  return (
    <View style={s.pwBlock}>
      <Text style={s.payTitle}>Change password</Text>
      <Text style={s.dangerCopy}>
        {step === "idle"
          ? "We'll email you a 6-digit code to confirm it's you."
          : step === "code"
            ? `Enter the code sent to ${email}`
            : "Code verified — choose a new password."}
      </Text>

      {step === "idle" ? (
        <Touchable
          style={[s.btnPrimary, busy && { opacity: 0.45 }]}
          disabled={busy}
          onPress={() => void send()}
        >
          {busy ? (
            <ActivityIndicator color={onColor(colors.blue)} />
          ) : (
            <Text style={s.btnPrimaryText}>Send code</Text>
          )}
        </Touchable>
      ) : null}

      {step === "code" ? (
        <>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            placeholder="6-digit code"
            placeholderTextColor={colors.muted3}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            style={[s.input, { letterSpacing: 4 }]}
          />
          <Touchable
            style={[s.btnPrimary, code.length !== 6 && { opacity: 0.45 }]}
            disabled={code.length !== 6}
            onPress={() => {
              setError(null);
              setStep("password");
            }}
          >
            <Text style={s.btnPrimaryText}>Continue</Text>
          </Touchable>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Touchable disabled={busy || cooldown > 0} onPress={() => void send()} hitSlop={8}>
              <Text style={[s.pwLink, (busy || cooldown > 0) && { color: colors.muted3 }]}>
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
              </Text>
            </Touchable>
            <Touchable onPress={reset} hitSlop={8}>
              <Text style={[s.pwLink, { color: colors.muted }]}>Cancel</Text>
            </Touchable>
          </View>
        </>
      ) : null}

      {step === "password" ? (
        <>
          <TextInput
            value={pw}
            onChangeText={setPw}
            placeholder="New password (min 8)"
            placeholderTextColor={colors.muted3}
            secureTextEntry
            style={s.input}
          />
          <TextInput
            value={pw2}
            onChangeText={setPw2}
            placeholder="Confirm password"
            placeholderTextColor={colors.muted3}
            secureTextEntry
            style={s.input}
          />
          <Touchable
            style={[s.btnPrimary, (pw.length < 8 || busy) && { opacity: 0.45 }]}
            disabled={pw.length < 8 || busy}
            onPress={() => void save()}
          >
            {busy ? (
              <ActivityIndicator color={onColor(colors.blue)} />
            ) : (
              <Text style={s.btnPrimaryText}>Update password</Text>
            )}
          </Touchable>
          <Touchable onPress={reset} hitSlop={8} style={{ alignSelf: "center" }}>
            <Text style={[s.pwLink, { color: colors.muted }]}>Cancel</Text>
          </Touchable>
        </>
      ) : null}

      {error ? <Text style={s.pwError}>{error}</Text> : null}
    </View>
  );
}

function ThemeCard({
  mode,
  active,
  label,
  onPress,
}: {
  mode: "light" | "dark";
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const dark = mode === "dark";
  return (
    <Touchable
      onPress={onPress}
      style={[s.themeCard, dark ? s.themeCardDark : s.themeCardLight, active && { borderColor: colors.blue, borderWidth: 2 }]}
    >
      <View style={s.themeChrome}>
        <View style={[s.themeDot, { backgroundColor: colors.blue }]} />
        <View style={[s.themeBar, { backgroundColor: dark ? "#2F3336" : "#E8E8ED" }]} />
      </View>
      <View style={[s.themeBody, { backgroundColor: dark ? "#16181C" : "#FFFFFF" }]}>
        <View style={[s.themeLine, { backgroundColor: dark ? "#FAFAFA" : "#0A0A0B", width: "55%" }]} />
        <View style={[s.themeLine, { backgroundColor: dark ? "#63636B" : "#A1A1AA", width: "80%", marginTop: 6 }]} />
      </View>
      <View style={s.themeFoot}>
        <Text style={[s.themeName, { color: dark ? "#FAFAFA" : "#0A0A0B" }]}>{label}</Text>
        {active ? (
          <AppIcon name="checkmark-circle" size={16} color={colors.blue} weight="Filled" />
        ) : (
          <View style={[s.themeRadio, { borderColor: dark ? "#3A3A42" : "#D2D2D7" }]} />
        )}
      </View>
    </Touchable>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════════════════════════ */

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: { alignItems: "center" as const, justifyContent: "center" as const, padding: 32, gap: 10 },
  gate: { flex: 1 },
  content: { paddingHorizontal: 14, paddingTop: 14, gap: 22 },
  stack: { gap: 22 },
  jumpRow: { gap: 8, paddingHorizontal: 14, paddingTop: 14 },
  loadingBlock: { alignItems: "center" as const, paddingVertical: 48, gap: 10 },
  loadingCopy: { fontSize: 14, fontWeight: "600" as const, color: c.muted },
  gateIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  gateTitle: { fontSize: 20, fontWeight: "900" as const, color: c.text, letterSpacing: -0.4, textAlign: "center" as const },
  gateCopy: { fontSize: 14, color: c.muted, textAlign: "center" as const, lineHeight: 20, maxWidth: 280 },
  cta: { marginTop: 12, backgroundColor: c.blue, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 14 },
  ctaText: { color: onColor(c.blue), fontWeight: "800" as const, fontSize: 14 },

  themePick: { flexDirection: "row" as const, gap: 10, padding: 12 },
  themeCard: { flex: 1, borderRadius: 16, overflow: "hidden" as const, borderWidth: 1.5, borderColor: c.border },
  themeCardLight: { backgroundColor: "#F5F5F7" },
  themeCardDark: { backgroundColor: "#000000" },
  themeChrome: { flexDirection: "row" as const, alignItems: "center" as const, gap: 6, padding: 10 },
  themeDot: { width: 8, height: 8, borderRadius: 4 },
  themeBar: { flex: 1, height: 6, borderRadius: 3 },
  themeBody: { marginHorizontal: 8, borderRadius: 10, padding: 10 },
  themeLine: { height: 5, borderRadius: 2.5 },
  themeFoot: { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, padding: 10 },
  themeName: { fontSize: 14, fontWeight: "800" as const },
  themeRadio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5 },
  themeHint: { paddingHorizontal: 14, paddingBottom: 12, fontSize: 12, fontWeight: "500" as const, color: c.muted3 },

  phoneRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  phoneIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  phoneLabel: { fontSize: 12, fontWeight: "600" as const, color: c.muted },
  phoneValue: { marginTop: 1, fontSize: 14, fontWeight: "700" as const, color: c.text },
  phoneEditRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  phoneInput: {
    flex: 1,
    backgroundColor: c.inputBg,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.text,
  },
  phoneSaveBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: c.blue,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  signOut: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  signOutIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    borderCurve: "continuous" as const,
    backgroundColor: c.softRed,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  signOutLabel: { fontSize: 14, fontWeight: "700" as const, color: c.danger },
  signOutSub: { marginTop: 2, fontSize: 12, fontWeight: "500" as const, color: c.muted },
  footerMeta: { textAlign: "center" as const, fontSize: 11, fontWeight: "500" as const, color: c.muted3 },

  btnPrimary: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    backgroundColor: c.blue,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 13,
    minHeight: 44,
  },
  btnPrimaryText: { color: onColor(c.blue), fontWeight: "800" as const, fontSize: 14 },

  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  payTitle: { fontSize: 14, fontWeight: "700" as const, color: c.text, textTransform: "capitalize" as const },
  payMeta: { marginTop: 2, fontSize: 12, fontWeight: "500" as const, color: c.muted },

  pwBlock: { padding: 14, gap: 10 },
  pwLink: { fontSize: 12, fontWeight: "700" as const, color: c.blue },
  pwError: { fontSize: 12, fontWeight: "700" as const, color: c.danger },
  dangerCopy: { fontSize: 12, fontWeight: "500" as const, color: c.muted, lineHeight: 17 },
  deleteBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
    paddingVertical: 12,
    borderRadius: 13,
    backgroundColor: c.softRed,
    minHeight: 44,
  },
  deleteBtnText: { fontSize: 14, fontWeight: "800" as const, color: c.danger },
  input: {
    backgroundColor: c.inputBg,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.text,
  },
  sessionRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  sessionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sessRevoke: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: c.softRed,
    minWidth: 72,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sessRevokeText: { fontSize: 12, fontWeight: "800" as const, color: c.danger },
  sessAllBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 7,
    marginHorizontal: 14,
    marginTop: 10,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: c.softRed,
  },
  sessAllText: { fontSize: 14, fontWeight: "800" as const, color: c.danger },
  sessHint: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2, fontSize: 11, fontWeight: "500" as const, color: c.muted3, lineHeight: 16 },

  chipGrid: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8, padding: 12 },
}));
