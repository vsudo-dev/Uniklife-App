/**
 * Settings — redesigned control surface (Figma-grade).
 * Identity hero · accent segments · iOS density groups · live cloud sync.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { key, peek, put } from "@/lib/query-cache";
import { useCached } from "@/lib/use-cached";
import { shadow } from "@/lib/shadow";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { clearUserScopedData } from "@/lib/session-teardown";
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Settings2, Logout, SettingsGlyph } from "@/components/settings/icon-map";
import { Avatar } from "@/components/avatar";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import {
  ChoiceChip,
  EmptyInset,
  IdentityHero,
  SectionIntro,
  SegmentRail,
  SettingsGroup,
  SettingsInfoRow,
  SettingsNavRow,
  SettingsToggleRow,
  StatusChip,
  type SegmentItem,
  type SettingsAccent,
} from "@/components/settings/primitives";
import {
  CURRENCIES,
  LANGUAGES,
  NATIVE_LANGUAGES,
  TIMEZONES,
  langName,
  langTag,
  type LocaleId,
  type NativeLangId,
} from "@/lib/i18n";
import {
  formatInr,
  getPlan,
  normalizePlanId,
  priceFor,
  cyclesFor,
  fetchPlanCatalog,
  PLANS,
  type Plan,
  type BillingCycle,
  type PlanId,
} from "@/lib/plans";
import {
  changePassword,
  listAuthSessions,
  listMyPayments,
  loadAuthSessionInfo,
  loadUserSettings,
  loadUserSubscription,
  patchUserSettings,
  requestAccountDeletion,
  revokeOtherSessions,
  revokeSession,
  securityBand,
  securityScore,
  subscribeUserSettings,
  type AuthSessionInfo,
  type DeviceSession,
  type PaymentRow,
  type UserSettings,
} from "@/lib/user-settings";
import { fetchMyProfile } from "@/lib/profiles";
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

type TabId = "general" | "billing" | "security" | "language" | "sync";

const SEGMENTS: SegmentItem<TabId>[] = [
  { id: "general", label: "General", icon: "options-outline", accent: "brand" },
  { id: "billing", label: "Plan", icon: "diamond-outline", accent: "gold" },
  {
    id: "security",
    label: "Security",
    icon: "shield-checkmark-outline",
    accent: "green",
  },
  { id: "language", label: "Locale", icon: "globe-outline", accent: "learn" },
  { id: "sync", label: "Sync", icon: "cloud-outline", accent: "events" },
];

const TAB_META: Record<
  TabId,
  { eyebrow: string; title: string; body: string; accent: SettingsAccent }
> = {
  general: {
    eyebrow: "PREFERENCES",
    title: "How Unikbiz works for you",
    body: "Notifications, privacy, theme — everything that shapes daily use.",
    accent: "brand",
  },
  billing: {
    eyebrow: "SUBSCRIPTION",
    title: "Plan & usage",
    body: "Live from your account. Upgrade anytime on the web checkout.",
    accent: "gold",
  },
  security: {
    eyebrow: "PROTECTION",
    title: "Security & privacy",
    body: "Password, alerts, profile visibility and data consent.",
    accent: "green",
  },
  language: {
    eyebrow: "REGION",
    title: "Language & formats",
    body: "Saved to your account and synced across devices.",
    accent: "learn",
  },
  sync: {
    eyebrow: "CLOUD",
    title: "Sync & offline",
    body: "Connection health and how settings travel between devices.",
    accent: "events",
  },
};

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
  if (/unikbiz|expo|okhttp|cfnetwork|dart/.test(s)) app = "Unikbiz app";
  else if (/edg\//.test(s)) app = "Edge";
  else if (/chrome/.test(s)) app = "Chrome";
  else if (/firefox/.test(s)) app = "Firefox";
  else if (/safari/.test(s)) app = "Safari";
  return { label: app ? `${app} · ${os}` : os, mobile };
}

/**
 * Prefer stored device metadata (real model + OS version, captured at sign-in),
 * fall back to user-agent parsing for older sessions.
 * Returns a title ("iPhone 15 Pro") and an OS/client sub-line ("iOS 17.5 · Unikbiz app").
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

function tabFromParam(raw: string | string[] | undefined): TabId {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (v === "billing" || v === "security" || v === "language" || v === "sync")
    return v;
  return "general";
}

export default function SettingsScreen() {
  const { colors, isDark, mode, setMode } = useTheme();
  const t = useT();
  const {
    locale: appLocale,
    setLocale: applyLocale,
    setNativeLang: applyNativeLang,
    setCurrency: applyCurrency,
    setTimezone: applyTimezone,
    applyFromSettings,
  } = useLocale();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<TabId>(() => tabFromParam(params.tab));
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const headerH = glassHeaderHeight(insets.top);

  /**
   * Seeded from cache, not driven by useCached.
   *
   * Nine call sites mutate `settings` optimistically and a realtime subscription
   * feeds setSettings directly, so this screen keeps owning its state; the cache
   * only supplies an instant first paint. The fetch itself was already a single
   * parallel wave, so the win here is purely the removed spinner.
   */
  const SETTINGS_KEY = myId ? key("settings", myId) : null;
  const seed = SETTINGS_KEY
    ? peek<{
        settings: UserSettings | null;
        profileName: string;
        bizName: string;
        avatarUrl?: string;
        planLabel: string;
      }>(SETTINGS_KEY)
    : undefined;

  const [settings, setSettings] = useState<UserSettings | null>(seed?.settings ?? null);
  const [loading, setLoading] = useState(!seed);
  const hasContentRef = useRef(!!seed);
  const [saving, setSaving] = useState<string | null>(null);
  const [profileName, setProfileName] = useState(seed?.profileName ?? "");
  const [bizName, setBizName] = useState(seed?.bizName ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(seed?.avatarUrl);
  const [planLabel, setPlanLabel] = useState(seed?.planLabel ?? "Free");

  // Keep settings.locale in sync when app language changes elsewhere
  useEffect(() => {
    setSettings((prev) =>
      prev && prev.locale !== appLocale ? { ...prev, locale: appLocale } : prev,
    );
  }, [appLocale]);

  useEffect(() => {
    setTab(tabFromParam(params.tab));
  }, [params.tab]);

  const load = useCallback(async () => {
    if (!myId) {
      setSettings(null);
      setLoading(false);
      return;
    }
    // Never blank a screen that already has content.
    if (!hasContentRef.current) setLoading(true);
    const [st, prof, sub] = await Promise.all([
      loadUserSettings(myId),
      fetchMyProfile(myId),
      loadUserSubscription(),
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
    setAvatarUrl(prof?.avatarUrl || undefined);
    const plan = sub ? getPlan(sub.planKey).name : "Free";
    if (sub) setPlanLabel(plan);
    setLoading(false);
    hasContentRef.current = true;
    if (SETTINGS_KEY) {
      put(
        SETTINGS_KEY,
        {
          settings: st,
          profileName: prof?.name || "",
          bizName: prof?.company || "",
          avatarUrl: prof?.avatarUrl || undefined,
          planLabel: plan,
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

  async function toggle(key: keyof UserSettings, next: boolean) {
    if (!settings || !myId) return;
    const prev = settings;
    setSettings({ ...settings, [key]: next });
    setSaving(String(key));
    const res = await patchUserSettings({ [key]: next }, myId);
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

    // Apply language / region to live app chrome immediately
    if (patch.locale) {
      await applyLocale(patch.locale, { persistCloud: false });
    }
    if (patch.nativeLang) {
      await applyNativeLang(patch.nativeLang, { persistCloud: false });
    }
    if (patch.currency) {
      await applyCurrency(patch.currency, { persistCloud: false });
    }
    if (patch.timezone) {
      await applyTimezone(patch.timezone, { persistCloud: false });
    }

    const res = await patchUserSettings(patch, myId);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      // roll back locale if cloud failed
      if (patch.locale) await applyLocale(prev.locale, { persistCloud: false });
      toastError("Could not save", res.error || "Try again.");
      return;
    }
    if (res.settings) setSettings(res.settings);
    if (patch.locale) {
      toastSuccess(t("App language updated"), langName(patch.locale));
    }
  }

  const segments = useMemo(
    () =>
      SEGMENTS.map((seg) => ({
        ...seg,
        label: t(seg.label),
      })),
    [t],
  );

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
  const meta = TAB_META[tab];

  if (!myId) {
    return (
      <View style={s.page}>
        <View style={[s.centered, s.gate, { paddingTop: headerH + 40 }]}>
          <View style={s.gateIcon}>
            <SettingsGlyph icon="lock-closed" size={28} color={colors.blue as string} weight="Filled" />
          </View>
          <Text style={s.gateTitle}>Sign in to manage settings</Text>
          <Text style={s.gateCopy}>
            Preferences sync live to your Unikbiz account across devices.
          </Text>
          <Touchable
            style={s.cta}
            onPress={() => router.push("/(auth)/login" as never)}
          >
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
          planLabel={planLabel}
          score={score}
          scoreLabel={band.label}
          avatar={
            <Avatar name={displayName} uri={avatarUrl} size={58} />
          }
          onPressProfile={() => router.push("/(tabs)/profile" as never)}
        />

        <SegmentRail items={segments} value={tab} onChange={setTab} />

        <View style={s.content}>
          <SectionIntro
            eyebrow={t(meta.eyebrow)}
            title={t(meta.title)}
            body={meta.body}
            accent={meta.accent}
          />

          {loading || !settings ? (
            <View style={s.loadingBlock}>
              <ActivityIndicator color={colors.blue} size="large" />
              <Text style={s.loadingCopy}>{t("Loading your preferences…")}</Text>
            </View>
          ) : (
            <>
              {tab === "general" && (
                <GeneralPanel
                  settings={settings}
                  saving={saving}
                  profileName={displayName}
                  email={email}
                  bizName={bizName}
                  isDark={isDark}
                  mode={mode}
                  setMode={setMode}
                  onToggle={toggle}
                />
              )}
              {tab === "billing" && <BillingPanel />}
              {tab === "security" && (
                <SecurityPanel
                  settings={settings}
                  email={email}
                  saving={saving}
                  onToggle={toggle}
                  userId={myId}
                />
              )}
              {tab === "language" && (
                <LanguagePanel
                  settings={settings}
                  saving={saving}
                  onSave={savePatch}
                  onToggle={toggle}
                  activeLocale={appLocale}
                />
              )}
              {tab === "sync" && (
                <SyncPanel
                  settings={settings}
                  saving={saving}
                  onToggle={toggle}
                  onSave={savePatch}
                  onReload={load}
                />
              )}
            </>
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
            <StatusChip label={t("Synced")} tone="green" />
          ) : null
        }
      />
    </View>
  );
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
    <SettingsGroup title={t("App")} hint="In-app updates" accent="brand">
      <SettingsInfoRow
        icon="phone-portrait-outline"
        label={t("Version")}
        value={`v${current.versionName} (${current.versionCode})`}
        accent="brand"
      />
      <SettingsNavRow
        icon="cloud-download-outline"
        label={t("Check for updates")}
        description={checking ? "Checking…" : "Download the latest Unikbiz build"}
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
   GENERAL
═══════════════════════════════════════════════════════════════════════ */

function GeneralPanel({
  settings,
  saving,
  profileName,
  email,
  bizName,
  isDark,
  mode,
  setMode,
  onToggle,
}: {
  settings: UserSettings;
  saving: string | null;
  profileName: string;
  email: string;
  bizName: string;
  isDark: boolean;
  mode: "light" | "dark";
  setMode: (m: "light" | "dark") => void;
  onToggle: (key: keyof UserSettings, next: boolean) => void;
}) {
  const { colors } = useTheme();
  const t = useT();
  const s = useStyles();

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
    // local scope → sign out ONLY this device; other devices stay signed in.
    await supabase?.auth.signOut({ scope: "local" });
    clearUserScopedData();
    router.replace("/(auth)/login" as never);
  }

  return (
    <View style={s.stack}>
      <SettingsGroup title={t("Account")} accent="brand">
        <SettingsNavRow
          icon="person-outline"
          label={t("Profile details")}
          value={profileName}
          onPress={() => router.push("/(tabs)/profile" as never)}
        />
        <SettingsNavRow
          icon="business-outline"
          label={t("Business profiles")}
          value={bizName || "Manage"}
          accent="events"
          onPress={() => router.push("/businesses" as never)}
        />
        <SettingsNavRow
          icon="mail-outline"
          label="Email"
          value={email}
          accent="muted"
        />
        <SettingsNavRow
          icon="gift-outline"
          label={t("Invite members")}
          description={t("Share your link and earn rewards")}
          accent="gold"
          onPress={() => router.push("/refer" as never)}
          last
        />
      </SettingsGroup>

      <SettingsGroup title={t("Preferences")} accent="brand">
        <SettingsToggleRow
          icon="notifications-outline"
          label={t("Notifications")}
          description="Push, email and in-app alerts"
          on={settings.notificationsEnabled}
          busy={saving === "notificationsEnabled"}
          onToggle={() =>
            onToggle("notificationsEnabled", !settings.notificationsEnabled)
          }
        />
        <SettingsToggleRow
          icon="volume-medium-outline"
          label="Alert sound"
          description="Soft chime when toasts appear"
          on={settings.toastSound}
          busy={saving === "toastSound"}
          onToggle={() => onToggle("toastSound", !settings.toastSound)}
        />
        <SettingsToggleRow
          icon="lock-closed-outline"
          label={t("Private profile")}
          description="Only connections see your full profile"
          on={settings.privateProfile}
          busy={saving === "privateProfile"}
          accent="green"
          onToggle={() => onToggle("privateProfile", !settings.privateProfile)}
          last
        />
      </SettingsGroup>

      <SettingsGroup title={t("Appearance")} hint="Matches web tokens" accent="learn">
        <View style={s.themePick}>
          <ThemeCard
            mode="light"
            active={mode === "light"}
            label={t("Light")}
            onPress={() => setMode("light")}
          />
          <ThemeCard
            mode="dark"
            active={mode === "dark"}
            label={t("Dark")}
            onPress={() => setMode("dark")}
          />
        </View>
        <Text style={s.themeHint}>
          {isDark
            ? "OLED shell · pure black, #0C0C0E cards"
            : "Light product shell · #F5F5F7 wash, white cards"}
        </Text>
      </SettingsGroup>

      <SettingsGroup title={t("Discover")} accent="gold">
        <SettingsNavRow
          icon="trophy-outline"
          label={t("Leaderboard")}
          description={t("Reputation rankings and how points work")}
          accent="gold"
          onPress={() => router.push("/leaderboard" as never)}
        />
        <SettingsNavRow
          icon="help-circle-outline"
          label={t("Help Center")}
          onPress={() =>
            void Linking.openURL(
              "https://unikbiz.com/content/help/getting-started",
            )
          }
          last
        />
      </SettingsGroup>

      <AppUpdateGroup />

      <SettingsGroup title={t("About & legal")} accent="muted">
        <SettingsNavRow
          icon="help-circle-outline"
          label="FAQ"
          onPress={() => router.push("/legal/faq" as never)}
        />
        <SettingsNavRow
          icon="document-text-outline"
          label={t("Terms & Conditions")}
          onPress={() => router.push("/legal/terms" as never)}
        />
        <SettingsNavRow
          icon="shield-checkmark-outline"
          label={t("Privacy Policy")}
          onPress={() => router.push("/legal/privacy" as never)}
        />
        <SettingsNavRow
          icon="cash-outline"
          label={t("Cancellation & Refunds")}
          description={t("14-day refund window on paid plans")}
          onPress={() => router.push("/legal/refund" as never)}
        />
        <SettingsNavRow
          icon="scale-outline"
          label={t("All policies")}
          onPress={() => router.push("/legal" as never)}
          last
        />
      </SettingsGroup>

      <Touchable
        style={s.signOut}
        onPress={doSignOut}
      >
        <View style={s.signOutIcon}>
          <Logout size={18} color={colors.danger as string} weight="Outline" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.signOutLabel}>{t("Sign out")}</Text>
          <Text style={s.signOutSub}>Ends this session on this device</Text>
        </View>
      </Touchable>

      {settings.updatedAt ? (
        <Text style={s.footerMeta}>
          Last synced{" "}
          {new Date(settings.updatedAt).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </Text>
      ) : null}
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
      style={[
        s.themeCard,
        dark ? s.themeCardDark : s.themeCardLight,
        active && {
          borderColor: colors.blue,
          borderWidth: 2,
        },
      ]}
    >
      <View style={s.themeChrome}>
        <View
          style={[
            s.themeDot,
            { backgroundColor: dark ? "#3B82F6" : "#1D4ED8" },
          ]}
        />
        <View
          style={[
            s.themeBar,
            { backgroundColor: dark ? "#222228" : "#E8E8ED" },
          ]}
        />
      </View>
      <View
        style={[
          s.themeBody,
          { backgroundColor: dark ? "#0C0C0E" : "#FFFFFF" },
        ]}
      >
        <View
          style={[
            s.themeLine,
            { backgroundColor: dark ? "#FAFAFA" : "#0A0A0B", width: "55%" },
          ]}
        />
        <View
          style={[
            s.themeLine,
            {
              backgroundColor: dark ? "#63636B" : "#A1A1AA",
              width: "80%",
              marginTop: 6,
            },
          ]}
        />
      </View>
      <View style={s.themeFoot}>
        <Text style={[s.themeName, { color: dark ? "#FAFAFA" : "#0A0A0B" }]}>
          {label}
        </Text>
        {active ? (
          <Ionicons name="checkmark-circle" size={16} color={colors.blue} />
        ) : (
          <View style={[s.themeRadio, { borderColor: dark ? "#3A3A42" : "#D2D2D7" }]} />
        )}
      </View>
    </Touchable>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   BILLING
═══════════════════════════════════════════════════════════════════════ */

function BillingPanel() {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const [loading, setLoading] = useState(true);
  const [planId, setPlanId] = useState<PlanId>("free");
  /**
   * Opens on yearly, not monthly.
   *
   * Both paid plans have monthly switched off, so defaulting to monthly showed a
   * cycle the platform does not sell. Corrected from the live catalogue as soon
   * as it arrives, and overridden by the user's own subscription if they have one.
   */
  const [cycle, setCycle] = useState<BillingCycle>("yearly");
  /** The catalogue as admin currently has it; PLANS until the fetch lands. */
  const [catalog, setCatalog] = useState<Plan[]>(PLANS);
  const [status, setStatus] = useState("active");
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      const [sub, pays, live] = await Promise.all([
        loadUserSubscription(),
        listMyPayments(30),
        fetchPlanCatalog(),
      ]);
      if (!alive) return;
      setCatalog(live);
      if (sub) {
        setPlanId(normalizePlanId(sub.planKey));
        // Someone already billed monthly must keep seeing monthly, whatever the
        // catalogue now offers — their actual terms are not a display preference.
        setCycle(sub.cycle === "yearly" ? "yearly" : "monthly");
        setStatus(sub.status);
        setPeriodEnd(sub.periodEnd);
      }
      setPayments(pays);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // From the live catalogue, falling back to the bundled copy for an unknown key.
  const plan = catalog.find((p) => p.id === planId) ?? getPlan(planId);
  const price = priceFor(plan, cycle);
  const paid = (plan.monthly ?? 0) > 0;
  /** Which cycles this plan may actually be sold on right now. */
  const cycles = cyclesFor(plan);

  /**
   * Keep the shown cycle sellable.
   *
   * If the catalogue arrives saying monthly is off while monthly is on screen —
   * possible when the fallback was in use, or if an admin switches it off while
   * the screen is open — move to yearly rather than leave a dead option up.
   * Skipped for someone already billed monthly, whose terms are real.
   */
  useEffect(() => {
    if (cycle === "monthly" && !cycles.monthly && status !== "active") {
      setCycle("yearly");
    }
  }, [cycle, cycles.monthly, status]);

  if (loading) {
    return (
      <View style={s.loadingBlock}>
        <ActivityIndicator color={colors.gold} />
        <Text style={s.loadingCopy}>Loading plan…</Text>
      </View>
    );
  }

  return (
    <View style={s.stack}>
      <LinearGradient
        colors={
          isDark
            ? ["#2A1F0A", "#0C0C0E", "#1A1205"]
            : ["#FFFBEB", "#FFFFFF", "#FEF3C7"]
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={s.planHero}
      >
        <View style={s.planTop}>
          <View style={{ flex: 1 }}>
            <Text style={s.planEyebrow}>CURRENT PLAN</Text>
            <Text style={s.planName}>{plan.name}</Text>
            <Text style={s.planTag}>{plan.tagline}</Text>
            <View style={s.planPills}>
              <StatusChip label={cycle} tone="gold" />
              <StatusChip
                label={status}
                tone={
                  status === "active" || status === "comp" ? "green" : "gold"
                }
              />
            </View>
          </View>
          <View style={s.planPriceBlock}>
            <Text style={s.planPrice}>
              {price.amount === 0 || price.amount == null
                ? "Free"
                : formatInr(price.amount)}
            </Text>
            {price.amount != null && price.amount > 0 ? (
              <Text style={s.planPer}>{price.per}</Text>
            ) : null}
            {price.sub ? <Text style={s.planSub}>{price.sub}</Text> : null}
          </View>
        </View>
        {paid && periodEnd ? (
          <Text style={s.renews}>
            Renews {new Date(periodEnd).toLocaleDateString("en-IN")}
          </Text>
        ) : null}
        <View style={s.planActions}>
          <Touchable
            style={s.btnPrimary}
            onPress={() => void Linking.openURL("https://unikbiz.com/pricing")}
          >
            <Ionicons name="arrow-up-outline" size={15} color={onColor(colors.blue)} />
            <Text style={s.btnPrimaryText}>Change plan</Text>
          </Touchable>
          {/* Only when both cycles are genuinely on sale. Offering monthly when
              it is switched off led to a checkout the server would refuse. */}
          {cycles.monthly && cycles.yearly ? (
            <Touchable
              style={s.btnSoft}
              onPress={() =>
                setCycle((c) => (c === "yearly" ? "monthly" : "yearly"))
              }
            >
              <Text style={s.btnSoftText}>
                Prefer {cycle === "yearly" ? "monthly" : "yearly"}
              </Text>
            </Touchable>
          ) : null}
        </View>
      </LinearGradient>

      <View style={s.meterRow}>
        <UsageMeter
          label="AI"
          used={0}
          limit={planId === "max" ? 500 : 100}
          unit=""
          accent={colors.ai}
        />
        <UsageMeter
          label="Storage"
          used={0}
          limit={planId === "max" ? 20 : planId === "pro" ? 5 : 2}
          unit="GB"
          accent={colors.blue}
        />
        <UsageMeter
          label="Seats"
          used={1}
          limit={planId === "max" ? 3 : 1}
          unit=""
          accent={colors.events}
        />
      </View>

      <SettingsGroup title="Included" accent="gold">
        {plan.highlights.map((h, i) => (
          <View
            key={h}
            style={[
              s.highlight,
              i < plan.highlights.length - 1 && s.rowLine,
            ]}
          >
            <Ionicons name="checkmark-circle" size={16} color={colors.gold} />
            <Text style={s.highlightText}>{h}</Text>
          </View>
        ))}
      </SettingsGroup>

      <SettingsGroup title="Payment history" accent="gold">
        {payments.length === 0 ? (
          <EmptyInset
            icon="receipt-outline"
            title="No payments yet"
            body="Receipts appear here after a successful checkout."
          />
        ) : (
          payments.map((p, i) => (
            <View
              key={p.id}
              style={[
                s.payRow,
                i < payments.length - 1 && s.rowLine,
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={s.payTitle}>
                  {p.planKey} · {p.cycle}
                </Text>
                <Text style={s.payMeta}>
                  {p.createdAt
                    ? new Date(p.createdAt).toLocaleDateString("en-IN")
                    : "—"}{" "}
                  · {p.status}
                </Text>
              </View>
              <Text style={s.payAmt}>{formatInr(p.amountInr)}</Text>
            </View>
          ))
        )}
      </SettingsGroup>
    </View>
  );
}

function UsageMeter({
  label,
  used,
  limit,
  unit,
  accent,
}: {
  label: string;
  used: number;
  limit: number;
  unit: string;
  accent: string;
}) {
  const s = useStyles();
  const pct = Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
  return (
    <View style={s.meter}>
      <Text style={s.meterLabel}>{label}</Text>
      <Text style={s.meterVal}>
        {used}
        {unit ? ` ${unit}` : ""}
        <Text style={s.meterLim}>
          {" "}
          / {limit}
          {unit ? ` ${unit}` : ""}
        </Text>
      </Text>
      <View style={s.meterTrack}>
        <View
          style={[
            s.meterFill,
            { width: `${Math.max(pct, 4)}%`, backgroundColor: accent },
          ]}
        />
      </View>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   SECURITY
═══════════════════════════════════════════════════════════════════════ */

function SecurityPanel({
  settings,
  email,
  saving,
  onToggle,
  userId,
}: {
  settings: UserSettings;
  email: string;
  saving: string | null;
  onToggle: (key: keyof UserSettings, next: boolean) => void;
  userId: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [authInfo, setAuthInfo] = useState<AuthSessionInfo | null>(null);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function doDeleteAccount() {
    const ok = await confirm({
      title: "Delete your account?",
      message:
        "This permanently deletes your account and data within 30 days. It cannot be undone.",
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
    toastSuccess(
      "Deletion requested",
      "Your account will be removed within 30 days.",
    );
    // Account is being deleted → sign out every device, and leave nothing of
    // it behind on this one.
    await supabase?.auth.signOut({ scope: "global" });
    clearUserScopedData();
    router.replace("/(auth)/login" as never);
  }

  useEffect(() => {
    // Guarded because this keys on userId: without it, a request in flight for
    // the previous account could resolve after the new one and render that
    // account's email and device sessions.
    let alive = true;
    void (async () => {
      setLoading(true);
      const [a, sess] = await Promise.all([
        loadAuthSessionInfo(),
        listAuthSessions(),
      ]);
      if (!alive) return;
      setAuthInfo(a);
      setSessions(sess);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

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
    const res = await revokeOtherSessions();
    setSessionBusy(null);
    if (!res.ok) {
      toastError("Could not sign out other devices", res.error || "Try again.");
      return;
    }
    setSessions((prev) => prev.filter((x) => x.current));
    toastSuccess(
      res.count
        ? `Signed out ${res.count} other device${res.count === 1 ? "" : "s"}`
        : "Other devices signed out",
    );
  }

  const score = securityScore(settings, {
    hasTotp: settings.twofaEnabled,
    passkeyCount: settings.passkeyEnabled ? 1 : 0,
  });
  const band = securityBand(score);
  const bandColor =
    band.tone === "success"
      ? colors.green
      : band.tone === "warning"
        ? colors.gold
        : colors.blue;

  async function savePassword() {
    if (pw !== pw2) {
      toastWarn("Passwords do not match");
      return;
    }
    setPwBusy(true);
    const res = await changePassword(pw);
    setPwBusy(false);
    if (!res.ok) {
      toastError("Could not update password", res.error);
      return;
    }
    setPw("");
    setPw2("");
    toastSuccess("Password updated");
  }

  if (loading) {
    return (
      <View style={s.loadingBlock}>
        <ActivityIndicator color={colors.green} />
        <Text style={s.loadingCopy}>Loading security…</Text>
      </View>
    );
  }

  return (
    <View style={s.stack}>
      <View style={s.scoreCard}>
        <View style={[s.scoreRing, { borderColor: bandColor }]}>
          <Text style={[s.scoreNum, { color: bandColor }]}>{score}</Text>
          <Text style={s.scoreOf}>/100</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={s.scoreHead}>
            <Text style={s.scoreTitle}>Security score</Text>
            <StatusChip label={band.label} tone="green" />
          </View>
          <Text style={s.scoreDesc}>
            Based on 2FA, passkeys, login alerts and recovery — live from your
            account.
          </Text>
          <View style={s.scoreTrack}>
            <View
              style={[
                s.scoreFill,
                { width: `${score}%`, backgroundColor: bandColor },
              ]}
            />
          </View>
        </View>
      </View>

      <SettingsGroup title="Identity" accent="green">
        <SettingsInfoRow
          icon="mail-outline"
          label="Email"
          value={authInfo?.email || email || "—"}
          hint={authInfo?.emailConfirmed ? "Verified" : "Not verified"}
          accent="green"
        />
        <SettingsInfoRow
          icon="call-outline"
          label="Phone"
          value={
            authInfo?.phone || (settings.phoneLinked ? "Linked" : "Not linked")
          }
          hint={settings.phoneLinked ? "Linked" : "Optional"}
        />
        <SettingsInfoRow
          icon="time-outline"
          label="Last sign-in"
          value={
            authInfo?.lastSignIn
              ? new Date(authInfo.lastSignIn).toLocaleString("en-IN")
              : "—"
          }
          last
        />
      </SettingsGroup>

      <SettingsGroup title="Login & MFA" accent="green">
        <SettingsToggleRow
          icon="notifications-outline"
          label="Login alerts"
          description="Notify when a new device signs in"
          on={settings.loginAlerts}
          busy={saving === "loginAlerts"}
          accent="green"
          onToggle={() => onToggle("loginAlerts", !settings.loginAlerts)}
        />
        <SettingsToggleRow
          icon="shield-checkmark-outline"
          label="Authenticator 2FA"
          description="Flag 2FA (enroll QR on web)"
          on={settings.twofaEnabled}
          busy={saving === "twofaEnabled"}
          accent="green"
          onToggle={() => onToggle("twofaEnabled", !settings.twofaEnabled)}
        />
        <SettingsToggleRow
          icon="finger-print-outline"
          label="Passkey ready"
          description="Passkey enrollment on web"
          on={settings.passkeyEnabled}
          busy={saving === "passkeyEnabled"}
          onToggle={() => onToggle("passkeyEnabled", !settings.passkeyEnabled)}
        />
        <SettingsToggleRow
          icon="key-outline"
          label="Recovery codes saved"
          on={settings.recoverySaved}
          busy={saving === "recoverySaved"}
          onToggle={() => onToggle("recoverySaved", !settings.recoverySaved)}
          last
        />
      </SettingsGroup>

      <SettingsGroup title="Password" accent="green">
        <View style={s.pwBlock}>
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
            style={[s.btnPrimary, (!pw || pwBusy) && { opacity: 0.45 }]}
            disabled={!pw || pwBusy}
            onPress={() => void savePassword()}
          >
            {pwBusy ? (
              <ActivityIndicator color={onColor(colors.blue)} />
            ) : (
              <Text style={s.btnPrimaryText}>Update password</Text>
            )}
          </Touchable>
        </View>
      </SettingsGroup>

      <SettingsGroup title="Profile privacy" accent="green">
        <SettingsToggleRow
          icon="eye-outline"
          label="Show email"
          on={settings.showEmail}
          busy={saving === "showEmail"}
          onToggle={() => onToggle("showEmail", !settings.showEmail)}
        />
        <SettingsToggleRow
          icon="call-outline"
          label="Show phone"
          on={settings.showPhone}
          busy={saving === "showPhone"}
          onToggle={() => onToggle("showPhone", !settings.showPhone)}
        />
        <SettingsToggleRow
          icon="location-outline"
          label="Show location"
          on={settings.showLocation}
          busy={saving === "showLocation"}
          onToggle={() => onToggle("showLocation", !settings.showLocation)}
        />
        <SettingsToggleRow
          icon="search-outline"
          label="Searchable"
          description="Appear in directory and search"
          on={settings.searchable}
          busy={saving === "searchable"}
          onToggle={() => onToggle("searchable", !settings.searchable)}
        />
        <SettingsToggleRow
          icon="pulse-outline"
          label="Activity visible"
          on={settings.activityVisible}
          busy={saving === "activityVisible"}
          onToggle={() =>
            onToggle("activityVisible", !settings.activityVisible)
          }
        />
        <SettingsToggleRow
          icon="chatbubble-ellipses-outline"
          label="Read receipts"
          on={settings.readReceipts}
          busy={saving === "readReceipts"}
          onToggle={() => onToggle("readReceipts", !settings.readReceipts)}
          last
        />
      </SettingsGroup>

      <SettingsGroup title="Consent" accent="learn">
        <SettingsToggleRow
          icon="megaphone-outline"
          label="Marketing emails"
          accent="learn"
          on={settings.marketingConsent}
          busy={saving === "marketingConsent"}
          onToggle={() =>
            onToggle("marketingConsent", !settings.marketingConsent)
          }
        />
        <SettingsToggleRow
          icon="analytics-outline"
          label="Product analytics"
          accent="learn"
          on={settings.analyticsConsent}
          busy={saving === "analyticsConsent"}
          onToggle={() =>
            onToggle("analyticsConsent", !settings.analyticsConsent)
          }
        />
        <SettingsToggleRow
          icon="sparkles"
          label="AI training"
          description="Anonymized usage improves Unik AI"
          accent="learn"
          on={settings.aiTrainingConsent}
          busy={saving === "aiTrainingConsent"}
          onToggle={() =>
            onToggle("aiTrainingConsent", !settings.aiTrainingConsent)
          }
        />
        <SettingsToggleRow
          icon="hardware-chip-outline"
          label="AI history"
          accent="learn"
          on={settings.aiHistory}
          busy={saving === "aiHistory"}
          onToggle={() => onToggle("aiHistory", !settings.aiHistory)}
          last
        />
      </SettingsGroup>

      <SettingsGroup
        title={`Devices${sessions.length ? ` (${sessions.length})` : ""}`}
        hint="Where you're signed in"
        accent="green"
      >
        {sessions.map((sess, i) => {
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
            <View
              key={sess.id}
              style={[s.sessionRow, i < sessions.length - 1 && s.rowLine]}
            >
              <View style={s.sessionIcon}>
                <Ionicons
                  name={dev.mobile ? "phone-portrait-outline" : "desktop-outline"}
                  size={18}
                  color={colors.green}
                />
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
                  style={[
                    s.sessRevoke,
                    sessionBusy === sess.id && { opacity: 0.6 },
                  ]}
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
        {sessions.some((x) => !x.current) ? (
          <Touchable
            disabled={sessionBusy === "others"}
            onPress={endOtherDevices}
            haptics="warning"
            scaleTo={0.96}
            accessibilityLabel="Log out all other devices"
            style={[
              s.sessAllBtn,
              sessionBusy === "others" && { opacity: 0.7 },
            ]}
          >
            {sessionBusy === "others" ? (
              <ActivityIndicator size="small" color={colors.danger} />
            ) : (
              <Ionicons name="log-out-outline" size={16} color={colors.danger} />
            )}
            <Text style={s.sessAllText}>Log out all other devices</Text>
          </Touchable>
        ) : null}
        <Text style={s.sessHint}>
          You stay signed in until 30 days of inactivity. Signing out a device
          takes effect within about an hour.
        </Text>
      </SettingsGroup>

      <SettingsGroup title="Danger zone" accent="danger">
        <View style={s.pwBlock}>
          <Text style={s.dangerCopy}>
            Deleting your account removes your profile, content, and data
            within 30 days, as described in our Privacy Policy. This cannot be
            undone.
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
              <Ionicons name="trash-outline" size={16} color={colors.danger} />
            )}
            <Text style={s.deleteBtnText}>Delete my account</Text>
          </Touchable>
        </View>
      </SettingsGroup>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   LANGUAGE
═══════════════════════════════════════════════════════════════════════ */

function LanguagePanel({
  settings,
  saving,
  onSave,
  onToggle,
  activeLocale,
}: {
  settings: UserSettings;
  saving: string | null;
  onSave: (patch: Partial<UserSettings>) => void | Promise<void>;
  onToggle: (key: keyof UserSettings, next: boolean) => void;
  activeLocale: LocaleId;
}) {
  const s = useStyles();
  const t = useT();
  // Prefer live app locale so selection highlights immediately
  const locale = activeLocale || settings.locale;
  const nativeLang = settings.nativeLang;
  const currency = settings.currency;
  const tag = langTag(locale);
  const numLocale = settings.numberFormat === "intl" ? "en-US" : "en-IN";

  const money = useMemo(() => {
    try {
      return new Intl.NumberFormat(numLocale, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(123456);
    } catch {
      return "₹1,23,456";
    }
  }, [numLocale, currency]);

  const previewDate = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(tag, {
        dateStyle: "long",
        timeZone: settings.timezone,
      }).format(new Date());
    } catch {
      return new Date().toLocaleDateString("en-IN");
    }
  }, [tag, settings.timezone]);

  return (
    <View style={s.stack}>
      <SettingsGroup title={t("App language")} accent="learn">
        <View style={s.chipGrid}>
          {LANGUAGES.map((l) => (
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

      <SettingsGroup
        title={t("Translate into")}
        hint="Post translate target"
        accent="learn"
      >
        <View style={s.chipGrid}>
          {NATIVE_LANGUAGES.map((l) => (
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

      <SettingsGroup title={t("Currency")} accent="learn">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.hChips}
        >
          {CURRENCIES.map((c) => (
            <ChoiceChip
              key={c.code}
              label={c.code}
              sub={c.label.split(" ")[0]}
              selected={currency === c.code}
              accent="learn"
              onPress={() => onSave({ currency: c.code })}
            />
          ))}
        </ScrollView>
      </SettingsGroup>

      <SettingsGroup title={t("Timezone")} accent="learn">
        <View style={s.vChips}>
          {TIMEZONES.map((tz) => (
            <ChoiceChip
              key={tz.id}
              label={tz.label}
              selected={settings.timezone === tz.id}
              accent="learn"
              wide
              onPress={() => void onSave({ timezone: tz.id })}
            />
          ))}
        </View>
      </SettingsGroup>

      <SettingsGroup title={t("Formats")} accent="learn">
        <Text style={s.fieldLab}>Date</Text>
        <View style={s.hChipsWrap}>
          {["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].map((f) => (
            <ChoiceChip
              key={f}
              label={f}
              selected={settings.dateFormat === f}
              accent="learn"
              onPress={() => onSave({ dateFormat: f })}
            />
          ))}
        </View>
        <Text style={s.fieldLab}>Numbers</Text>
        <View style={s.hChipsWrap}>
          {(
            [
              { id: "in" as const, label: "Indian" },
              { id: "intl" as const, label: "International" },
            ] as const
          ).map((f) => (
            <ChoiceChip
              key={f.id}
              label={f.label}
              selected={settings.numberFormat === f.id}
              accent="learn"
              onPress={() => onSave({ numberFormat: f.id })}
            />
          ))}
        </View>
        <Text style={s.fieldLab}>Measurement</Text>
        <View style={s.hChipsWrap}>
          {["Metric", "Imperial"].map((m) => (
            <ChoiceChip
              key={m}
              label={m}
              selected={settings.measure === m}
              accent="learn"
              onPress={() => onSave({ measure: m })}
            />
          ))}
        </View>
        <SettingsToggleRow
          icon="text-outline"
          label="Show original after translate"
          accent="learn"
          on={settings.showOriginal}
          busy={saving === "showOriginal"}
          onToggle={() => onToggle("showOriginal", !settings.showOriginal)}
          last
        />
      </SettingsGroup>

      <View style={s.preview}>
        <Text style={s.previewEye}>LIVE PREVIEW</Text>
        <Text style={s.previewMain}>
          {langName(locale)} · {money}
        </Text>
        <Text style={s.previewSub}>
          {previewDate} · {settings.timezone}
        </Text>
      </View>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   SYNC
═══════════════════════════════════════════════════════════════════════ */

function SyncPanel({
  settings,
  saving,
  onToggle,
  onSave,
  onReload,
}: {
  settings: UserSettings;
  saving: string | null;
  onToggle: (key: keyof UserSettings, next: boolean) => void;
  onSave: (patch: Partial<UserSettings>) => void;
  onReload: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(
    settings.updatedAt ? new Date(settings.updatedAt) : new Date(),
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await supabase?.auth.getSession();
        if (alive) setOnline(true);
      } catch {
        if (alive) setOnline(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function syncNow() {
    setSyncing(true);
    try {
      await supabase?.auth.getSession();
      await onReload();
      setLastSync(new Date());
      setOnline(true);
    } catch {
      setOnline(false);
      toastError("Sync failed", "Check your connection and try again.");
    } finally {
      setSyncing(false);
    }
  }

  const strategies = [
    { id: "last_write", label: "Last write wins", sub: "Recommended" },
    { id: "server", label: "Prefer server", sub: "Cloud wins" },
    { id: "client", label: "Prefer this device", sub: "Local wins" },
  ];

  return (
    <View style={s.stack}>
      <View style={[s.syncCard, online ? s.syncOn : s.syncOff]}>
        <View
          style={[
            s.syncIcon,
            {
              backgroundColor: online
                ? colors.green + "22"
                : colors.card2,
            },
          ]}
        >
          <Ionicons
            name={online ? "wifi" : "cloud-offline-outline"}
            size={22}
            color={online ? colors.green : colors.muted}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.syncTitle}>{online ? "Online" : "Offline"}</Text>
          <Text style={s.syncSub}>
            {online
              ? "Cloud reachable · settings sync live"
              : "Changes save when you're back online"}
          </Text>
          <Text style={s.syncTime}>
            Last sync{" "}
            {lastSync
              ? lastSync.toLocaleString("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : "—"}
          </Text>
        </View>
        <Touchable
          style={[
            s.btnPrimary,
            s.btnCompact,
            (syncing || !online) && { opacity: 0.45 },
          ]}
          disabled={syncing || !online}
          onPress={() => void syncNow()}
        >
          {syncing ? (
            <ActivityIndicator color={onColor(colors.blue)} size="small" />
          ) : (
            <>
              <Ionicons name="refresh" size={14} color={onColor(colors.blue)} />
              <Text style={s.btnPrimaryText}>Sync</Text>
            </>
          )}
        </Touchable>
      </View>

      <SettingsGroup title="Preferences" accent="events">
        <SettingsToggleRow
          icon="sync-outline"
          label="Background sync"
          description="Keep profile & settings updated while open"
          accent="events"
          on={settings.backgroundSync}
          busy={saving === "backgroundSync"}
          onToggle={() =>
            onToggle("backgroundSync", !settings.backgroundSync)
          }
        />
        <SettingsToggleRow
          icon="wifi-outline"
          label="Wi‑Fi only"
          description="Prefer Wi‑Fi for larger media"
          accent="events"
          on={settings.wifiOnlySync}
          busy={saving === "wifiOnlySync"}
          onToggle={() => onToggle("wifiOnlySync", !settings.wifiOnlySync)}
        />
        <SettingsToggleRow
          icon="battery-half-outline"
          label="Low power mode"
          description="Reduce background refresh"
          accent="events"
          on={settings.lowPowerSync}
          busy={saving === "lowPowerSync"}
          onToggle={() => onToggle("lowPowerSync", !settings.lowPowerSync)}
        />
        <SettingsToggleRow
          icon="download-outline"
          label="Auto-download learning"
          description="Courses when on Wi‑Fi"
          accent="events"
          on={settings.autoDownload}
          busy={saving === "autoDownload"}
          onToggle={() => onToggle("autoDownload", !settings.autoDownload)}
          last
        />
      </SettingsGroup>

      <SettingsGroup
        title="Conflict strategy"
        hint="Multi-device"
        accent="events"
      >
        <Text style={s.conflictHint}>
          When the same setting changes on two devices, Unikbiz uses cloud
          last-write-wins by default.
        </Text>
        <View style={s.vChips}>
          {strategies.map((st) => (
            <ChoiceChip
              key={st.id}
              label={st.label}
              sub={st.sub}
              selected={settings.conflictStrategy === st.id}
              accent="events"
              wide
              onPress={() => onSave({ conflictStrategy: st.id })}
            />
          ))}
        </View>
      </SettingsGroup>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════════════════════════ */

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  centered: {
    alignItems: "center" as const,
    justifyContent: "center" as const,
    padding: 32,
    gap: 10,
  },
  gate: { flex: 1 },
  content: {
    paddingHorizontal: 14,
    paddingTop: 18,
    gap: 18,
  },
  stack: { gap: 18 },
  loadingBlock: {
    alignItems: "center" as const,
    paddingVertical: 48,
    gap: 10,
  },
  loadingCopy: {
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.muted,
  },
  gateIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
  gateTitle: {
    fontSize: 20,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.4,
    textAlign: "center" as const,
  },
  gateCopy: {
    fontSize: 14,
    color: c.muted,
    textAlign: "center" as const,
    lineHeight: 20,
    maxWidth: 280,
  },
  cta: {
    marginTop: 12,
    backgroundColor: c.blue,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 14,
  },
  ctaText: { color: onColor(c.blue), fontWeight: "800" as const, fontSize: 14 },

  themePick: {
    flexDirection: "row" as const,
    gap: 10,
    padding: 12,
  },
  themeCard: {
    flex: 1,
    borderRadius: 16,
    overflow: "hidden" as const,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  themeCardLight: { backgroundColor: "#F5F5F7" },
  themeCardDark: { backgroundColor: "#000000" },
  themeChrome: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 6,
    padding: 10,
  },
  themeDot: { width: 8, height: 8, borderRadius: 4 },
  themeBar: { flex: 1, height: 6, borderRadius: 3 },
  themeBody: { marginHorizontal: 8, borderRadius: 10, padding: 10 },
  themeLine: { height: 5, borderRadius: 2.5 },
  themeFoot: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    padding: 10,
  },
  themeName: { fontSize: 14, fontWeight: "800" as const },
  themeRadio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
  },
  themeHint: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted3,
  },

  signOut: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    padding: 14,
    borderRadius: 18,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.softRed,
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
  signOutLabel: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.danger,
  },
  signOutSub: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  footerMeta: {
    textAlign: "center" as const,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted3,
  },

  planHero: {
    borderRadius: 22,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    gap: 14,
    boxShadow: shadow(0, 4, 14, c.gold, 0.1),
  },
  planTop: { flexDirection: "row" as const, gap: 12 },
  planEyebrow: {
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.9,
    color: c.gold,
    marginBottom: 4,
  },
  planName: {
    fontSize: 26,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.6,
  },
  planTag: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 18,
  },
  planPills: {
    flexDirection: "row" as const,
    gap: 6,
    marginTop: 10,
  },
  planPriceBlock: { alignItems: "flex-end" as const },
  planPrice: {
    fontSize: 24,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.5,
  },
  planPer: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  planSub: {
    marginTop: 2,
    fontSize: 11,
    color: c.muted3,
    fontWeight: "500" as const,
    textAlign: "right" as const,
    maxWidth: 100,
  },
  renews: {
    fontSize: 12,
    fontWeight: "600" as const,
    color: c.muted,
  },
  planActions: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  },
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
  btnCompact: { paddingHorizontal: 12, paddingVertical: 10, minHeight: 40 },
  btnPrimaryText: {
    // Derived, not assumed white — an admin can publish a light brand colour,
    // and white-on-light is unreadable.
    color: onColor(c.blue),
    fontWeight: "800" as const,
    fontSize: 14,
  },
  btnSoft: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 13,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    justifyContent: "center" as const,
  },
  btnSoftText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.text,
  },

  meterRow: { flexDirection: "row" as const, gap: 8 },
  meter: {
    flex: 1,
    backgroundColor: c.card,
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  meterLabel: {
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.muted,
    letterSpacing: 0.3,
  },
  meterVal: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.text,
  },
  meterLim: {
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  meterTrack: {
    marginTop: 8,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
  },
  meterFill: { height: "100%", borderRadius: 3 },

  highlight: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  highlightText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600" as const,
    color: c.text,
  },
  rowLine: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  payRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  payTitle: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: c.text,
    textTransform: "capitalize" as const,
  },
  payMeta: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  payAmt: {
    fontSize: 14,
    fontWeight: "900" as const,
    color: c.text,
  },

  scoreCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 14,
    padding: 16,
    borderRadius: 20,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  scoreRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3.5,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
  },
  scoreNum: {
    fontSize: 22,
    fontWeight: "900" as const,
    letterSpacing: -0.5,
  },
  scoreOf: {
    fontSize: 9,
    fontWeight: "700" as const,
    color: c.muted3,
    marginTop: -2,
  },
  scoreHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    marginBottom: 4,
  },
  scoreTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  scoreDesc: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 16,
  },
  scoreTrack: {
    marginTop: 10,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.card2,
    overflow: "hidden" as const,
  },
  scoreFill: { height: "100%", borderRadius: 3 },

  pwBlock: { padding: 14, gap: 10 },
  dangerCopy: {
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 17,
  },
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
  deleteBtnText: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.danger,
  },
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
  sessionRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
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
  sessRevokeText: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.danger,
  },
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
  sessAllText: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.danger,
  },
  sessHint: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 2,
    fontSize: 11,
    fontWeight: "500" as const,
    color: c.muted3,
    lineHeight: 16,
  },

  chipGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    padding: 12,
  },
  hChips: { gap: 8, padding: 12 },
  hChipsWrap: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  vChips: { gap: 8, padding: 12 },
  fieldLab: {
    marginTop: 8,
    marginHorizontal: 14,
    marginBottom: 6,
    fontSize: 11,
    fontWeight: "800" as const,
    color: c.muted3,
    letterSpacing: 0.5,
    textTransform: "uppercase" as const,
  },
  preview: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: c.softPurple,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.learn + "33",
    gap: 4,
  },
  previewEye: {
    fontSize: 9.5,
    fontWeight: "800" as const,
    letterSpacing: 0.8,
    color: c.learn,
    marginBottom: 4,
  },
  previewMain: {
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  previewSub: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
  },

  syncCard: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  syncOn: {
    backgroundColor: c.softMint,
    borderColor: c.green + "33",
  },
  syncOff: {
    backgroundColor: c.card,
    borderColor: c.border,
  },
  syncIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  syncTitle: {
    fontSize: 16,
    fontWeight: "900" as const,
    color: c.text,
  },
  syncSub: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  syncTime: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "600" as const,
    color: c.muted3,
  },
  conflictHint: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 17,
  },

}));
