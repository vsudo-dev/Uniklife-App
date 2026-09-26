"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Fingerprint,
  Loader2,
  LogOut,
  Mail,
  MessageCircle,
  Monitor,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { Pill, type Tone } from "@/components/admin/widgets";
import {
  deletePasskey,
  linkPhoneOtp,
  listMfaFactors,
  listUserPasskeys,
  loadPlatformAuthConfig,
  mandatoryGaps,
  registerPasskey,
  requestAccountDeletion,
  sendEmailOtp,
  subscribePlatformAuthConfig,
  subscribeUserPasskeys,
  verifyEmailOtp,
  verifyPhoneOtp,
  type PlatformAuthConfig,
  type UserPasskey,
} from "@/lib/auth-security";
import {
  changePassword,
  listAuthSessions,
  loadAuthSessionInfo,
  loadUserSettings,
  loadMemberCode,
  patchUserSettings,
  revokeOtherSessions,
  revokeSession,
  subscribeUserSettings,
  type AuthSessionInfo,
  type DeviceSession,
  type UserSettings,
} from "@/lib/user-settings";
import { toast, useStore } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { deviceSignOut, listMyDevices, type AccessDevice } from "@/lib/access-limits";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

function scoreOf(s: UserSettings, passkeyCount: number, hasTotp: boolean) {
  let n = 35;
  if (s.loginAlerts) n += 10;
  if (hasTotp || s.twofaEnabled) n += 30;
  if (passkeyCount > 0 || s.passkeyEnabled) n += 15;
  if (s.recoverySaved) n += 10;
  return Math.min(100, n);
}

function band(score: number): { label: string; tone: Tone } {
  if (score < 60) return { label: "Fair", tone: "warning" };
  if (score < 80) return { label: "Good", tone: "info" };
  if (score < 95) return { label: "Strong", tone: "success" };
  return { label: "Excellent", tone: "success" };
}

/** Fallback friendly label from a raw user-agent string. */
function describeUA(ua: string | null): { label: string; mobile: boolean } {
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
 * Prefer stored device metadata (real model + OS version captured at sign-in),
 * fall back to user-agent parsing for older sessions.
 */
function describeDevice(sess: DeviceSession): {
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
    return { title: sess.deviceName || sess.osName || "Device", osLine, mobile };
  }
  const d = describeUA(sess.userAgent);
  return { title: d.label, osLine: "", mobile: d.mobile };
}

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const mins = Math.round((Date.now() - then) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

export function SecurityScreen() {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [authInfo, setAuthInfo] = useState<AuthSessionInfo | null>(null);
  const [config, setConfig] = useState<PlatformAuthConfig | null>(null);
  const [passkeys, setPasskeys] = useState<UserPasskey[]>([]);
  const [factors, setFactors] = useState<
    { id: string; friendlyName?: string; status: string; factorType: string }[]
  >([]);
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [sessionBusy, setSessionBusy] = useState<string | null>(null);
  /* Devices that count toward the device limit (0259). When present they ARE
     the Devices list; raw auth sessions are only the fallback for an account
     with no registered device yet — never two lists side by side. */
  const [devices, setDevices] = useState<AccessDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [del, setDel] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);

  // Phone link
  const [phone, setPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneChannel, setPhoneChannel] = useState<"sms" | "whatsapp">("sms");
  const [phoneStep, setPhoneStep] = useState<"idle" | "sent">("idle");
  const [phoneBusy, setPhoneBusy] = useState(false);

  // Email OTP verify preference
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [memberCode, setMemberCode] = useState("");

  const refresh = useCallback(async () => {
    if (!authUser?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [s, a, sess, cfg, keys, mfa, code, devs] = await Promise.all([
      loadUserSettings(authUser.id),
      loadAuthSessionInfo(),
      listAuthSessions(),
      loadPlatformAuthConfig(),
      listUserPasskeys(authUser.id),
      listMfaFactors(),
      loadMemberCode(authUser.id),
      listMyDevices().catch(() => [] as AccessDevice[]),
    ]);
    setDevices(devs);
    setSettings(s);
    setAuthInfo(a);
    setSessions(sess);
    setConfig(cfg);
    setPasskeys(keys);
    setFactors(mfa.filter((f) => f.status === "verified" || f.factorType === "totp"));
    setMemberCode(code);
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function endOneDevice(sessionId: string) {
    setSessionBusy(sessionId);
    const res = await revokeSession(sessionId);
    setSessionBusy(null);
    if (!res.ok) {
      toast(res.error || "Could not sign out that device", "danger");
      return;
    }
    setSessions((prev) => prev.filter((x) => x.id !== sessionId));
    toast("Device signed out", "info");
  }

  async function endAccessDevice(deviceId: string) {
    setSessionBusy(deviceId);
    try {
      await deviceSignOut(deviceId);
      setDevices((prev) => prev.filter((x) => x.device_id !== deviceId));
      toast("Device signed out", "info");
    } catch {
      toast("Could not sign out that device", "danger");
    } finally {
      setSessionBusy(null);
    }
  }

  const rows = useMemo(
    () =>
      devices.length
        ? devices.map((d) => {
            const mobile = d.platform === "android" || d.platform === "ios";
            const where = mobile ? (d.platform === "ios" ? "iPhone app" : "Android app") : "Web browser";
            return {
              key: d.device_id,
              title: d.name || where,
              meta: [where, d.current ? "Active now" : `Last active ${timeAgo(d.last_seen_at)}`].join(" · "),
              mobile,
              current: d.current,
              end: () => endAccessDevice(d.device_id),
            };
          })
        : sessions.map((s) => {
            const d = describeDevice(s);
            return {
              key: s.id,
              title: d.title,
              meta: [d.osLine, s.current ? "Active now" : s.lastSeen ? `Active ${timeAgo(s.lastSeen)}` : "Signed in"]
                .filter(Boolean)
                .join(" · "),
              mobile: d.mobile,
              current: s.current,
              end: () => endOneDevice(s.id),
            };
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [devices, sessions],
  );

  async function endOtherDevices() {
    setSessionBusy("others");
    await Promise.all(
      devices.filter((d) => !d.current).map((d) => deviceSignOut(d.device_id).catch(() => null)),
    );
    setDevices((prev) => prev.filter((d) => d.current));
    const res = await revokeOtherSessions();
    setSessionBusy(null);
    if (!res.ok) {
      toast(res.error || "Could not sign out other devices", "danger");
      return;
    }
    setSessions((prev) => prev.filter((x) => x.current));
    toast(
      res.count ? `Signed out ${res.count} other device${res.count === 1 ? "" : "s"}` : "Other devices signed out",
      "info",
    );
  }

  useEffect(() => {
    if (!authUser?.id) return;
    const u1 = subscribeUserSettings(authUser.id, setSettings);
    const u2 = subscribeUserPasskeys(authUser.id, () => {
      void listUserPasskeys(authUser.id).then(setPasskeys);
    });
    const u3 = subscribePlatformAuthConfig(setConfig);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [authUser?.id]);

  const verifiedTotp = useMemo(
    () => factors.find((f) => f.factorType === "totp" && f.status === "verified"),
    [factors],
  );
  const hasTotp = !!verifiedTotp || !!settings?.twofaEnabled;
  const hasPhone = !!(authInfo?.phone || settings?.phoneLinked);

  const gaps = useMemo(() => {
    if (!config) return [];
    return mandatoryGaps(config, {
      twofaEnabled: hasTotp,
      passkeyCount: passkeys.length,
      hasPhone,
    });
  }, [config, hasTotp, passkeys.length, hasPhone]);

  async function toggle(key: keyof UserSettings, next: boolean, label: string) {
    if (!settings || !authUser?.id) return;
    // Block turning OFF required factors
    if (key === "twofaEnabled" && !next && config?.totp2faRequired && config.totp2faEnabled) {
      toast("Admin requires authenticator 2FA — it cannot be turned off", "info");
      return;
    }
    if (key === "passkeyEnabled" && !next && config?.passkeysRequired && config.passkeysEnabled) {
      toast("Admin requires a passkey — remove only if you add another", "info");
      return;
    }
    const prev = settings;
    setSettings({ ...settings, [key]: next });
    setSaving(String(key));
    const res = await patchUserSettings({ [key]: next }, authUser.id);
    setSaving(null);
    if (!res.ok) {
      setSettings(prev);
      toast(res.error || "Could not save", "danger");
      return;
    }
    if (res.settings) setSettings(res.settings);
    toast(`${label} ${next ? "on" : "off"}`, next ? "success" : "info");
  }

  async function savePassword() {
    if (pw !== pw2) {
      toast("Passwords do not match", "danger");
      return;
    }
    setPwBusy(true);
    const res = await changePassword(pw);
    setPwBusy(false);
    if (!res.ok) {
      toast(res.error || "Could not update password", "danger");
      return;
    }
    setPw("");
    setPw2("");
    toast("Password updated", "success");
  }

  async function addPasskey() {
    if (!config?.passkeysEnabled) {
      toast("Passkeys are disabled by admin", "info");
      return;
    }
    setSaving("passkey");
    const res = await registerPasskey(
      typeof navigator !== "undefined" ? navigator.platform || "Device" : "Device",
    );
    setSaving(null);
    if (!res.ok) {
      toast(res.error || "Passkey failed", "danger");
      return;
    }
    toast("Passkey added", "success");
    void refresh();
  }

  async function removePasskey(id: string) {
    if (!authUser?.id) return;
    if (config?.passkeysRequired && config.passkeysEnabled && passkeys.length <= 1) {
      toast("Admin requires at least one passkey", "info");
      return;
    }
    const res = await deletePasskey(id, authUser.id);
    if (!res.ok) {
      toast(res.error || "Could not remove passkey", "danger");
      return;
    }
    toast("Passkey removed", "info");
    void refresh();
  }

  async function sendPhone() {
    if (!phone.trim()) {
      toast("Enter a mobile number", "info");
      return;
    }
    setPhoneBusy(true);
    const err = await linkPhoneOtp(phone, phoneChannel);
    setPhoneBusy(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    setPhoneStep("sent");
    toast(`OTP sent via ${phoneChannel === "whatsapp" ? "WhatsApp" : "SMS"}`, "success");
  }

  async function confirmPhone() {
    setPhoneBusy(true);
    const err = await verifyPhoneOtp(phone, phoneCode);
    setPhoneBusy(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    if (authUser?.id) {
      await patchUserSettings({ phoneLinked: true } as Partial<UserSettings>, authUser.id);
    }
    setPhoneStep("idle");
    setPhoneCode("");
    toast("Mobile verified", "success");
    void refresh();
  }

  async function sendEmailCode() {
    const email = authInfo?.email || authUser?.email;
    if (!email) {
      toast("No email on account", "info");
      return;
    }
    setEmailBusy(true);
    const err = await sendEmailOtp(email);
    setEmailBusy(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    setEmailOtpSent(true);
    toast("Email OTP sent", "success");
  }

  async function confirmEmailCode() {
    const email = authInfo?.email || authUser?.email;
    if (!email) return;
    setEmailBusy(true);
    const err = await verifyEmailOtp(email, emailOtpCode);
    setEmailBusy(false);
    if (err) {
      toast(err, "danger");
      return;
    }
    toast("Email verified", "success");
    setEmailOtpSent(false);
    setEmailOtpCode("");
    void refresh();
  }

  if (!authUser) {
    return (
      <div className="card p-6 text-center text-[13px] text-ink-3">Sign in to manage security.</div>
    );
  }

  if (loading || !settings || !config) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading security…
      </div>
    );
  }

  const score = scoreOf(settings, passkeys.length, hasTotp);
  const b = band(score);

  return (
    <div className="space-y-4 text-left">
      <div>
        <h2 className="page-title text-xl">Security & privacy</h2>
        <p className="page-sub">
          Methods enabled by admin · required factors must stay enrolled
        </p>
      </div>

      {gaps.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-[14px] border border-warning/30 bg-warning/10 px-3.5 py-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-ink">Required by admin</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">
              Complete: {gaps.join(" · ")}
            </p>
          </div>
        </div>
      )}

      <div className="card flex flex-wrap items-center gap-4 bg-gradient-to-br from-brand/8 via-transparent to-success/5 p-5">
        <div className="flex size-16 items-center justify-center rounded-full bg-card text-xl font-extrabold tabular-nums shadow-soft">
          {score}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold tracking-tight">Security score</h2>
            <Pill tone={b.tone}>{b.label}</Pill>
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            Based on 2FA, passkeys, login alerts and recovery — live from your account.
          </p>
        </div>
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "login",
            label: "Login & MFA",
            content: (
              <div className="space-y-3">
                <div className="card divide-y divide-line overflow-hidden">
                  {/* First row on purpose: when somebody writes in, this is
                      the one value that identifies the account without
                      exposing an email, and unlike @handle it never changes. */}
                  <InfoRow
                    icon={Fingerprint}
                    label="Member ID"
                    value={memberCode || "—"}
                    hint="Quote this when you contact support"
                  />
                  <InfoRow
                    icon={Mail}
                    label="Email"
                    value={authInfo?.email || authUser.email || "—"}
                    hint={
                      authInfo?.emailConfirmed
                        ? "Verified"
                        : config.emailOtp
                          ? "Confirm with email OTP below"
                          : "Confirm via email link"
                    }
                  />
                  <InfoRow
                    icon={Smartphone}
                    label="Phone"
                    value={authInfo?.phone || (hasPhone ? "Linked" : "Not linked")}
                    hint={
                      config.phoneRequired
                        ? "Required by admin"
                        : config.phoneOtp || config.whatsappOtp
                          ? "Optional — link below"
                          : "Phone login disabled by admin"
                    }
                  />
                </div>

                {/* Email OTP verify */}
                {config.emailOtp && authInfo?.email && !authInfo.emailConfirmed && (
                  <div className="card space-y-2.5 p-4">
                    <p className="text-[13px] font-bold">Verify email with OTP</p>
                    {!emailOtpSent ? (
                      <button
                        type="button"
                        disabled={emailBusy}
                        className={btn("soft", "sm")}
                        onClick={() => void sendEmailCode()}
                      >
                        {emailBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Mail className="size-3.5" />}
                        Send email code
                      </button>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <input
                          className="input min-w-[8rem] flex-1"
                          placeholder="6-digit code"
                          value={emailOtpCode}
                          onChange={(e) => setEmailOtpCode(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={emailBusy}
                          className={btn("primary", "sm")}
                          onClick={() => void confirmEmailCode()}
                        >
                          Verify
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Phone link */}
                {(config.phoneOtp || config.whatsappOtp) && (
                  <div className="card space-y-2.5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-bold">
                        Mobile OTP
                        {config.phoneRequired && (
                          <Pill tone="warning" className="ml-2">
                            Required
                          </Pill>
                        )}
                      </p>
                      <div className="flex gap-1">
                        {config.phoneOtp && (
                          <button
                            type="button"
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                              phoneChannel === "sms" ? "bg-brand text-white" : "bg-card-2 text-ink-2",
                            )}
                            onClick={() => setPhoneChannel("sms")}
                          >
                            SMS
                          </button>
                        )}
                        {config.whatsappOtp && (
                          <button
                            type="button"
                            className={cn(
                              "rounded-full px-2.5 py-1 text-[11px] font-semibold",
                              phoneChannel === "whatsapp" ? "bg-community text-white" : "bg-card-2 text-ink-2",
                            )}
                            onClick={() => setPhoneChannel("whatsapp")}
                          >
                            <MessageCircle className="mr-0.5 inline size-3" />
                            WhatsApp
                          </button>
                        )}
                      </div>
                    </div>
                    {phoneStep === "idle" ? (
                      <div className="flex flex-wrap gap-2">
                        <input
                          className="input min-w-[10rem] flex-1"
                          placeholder="+91 98xxxxxxx"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={phoneBusy}
                          className={btn("soft", "sm")}
                          onClick={() => void sendPhone()}
                        >
                          {phoneBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Smartphone className="size-3.5" />}
                          Send OTP
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <input
                          className="input min-w-[8rem] flex-1"
                          placeholder="OTP code"
                          value={phoneCode}
                          onChange={(e) => setPhoneCode(e.target.value)}
                        />
                        <button
                          type="button"
                          disabled={phoneBusy}
                          className={btn("primary", "sm")}
                          onClick={() => void confirmPhone()}
                        >
                          Verify phone
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Passkeys */}
                {config.passkeysEnabled && (
                  <div className="card space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <span className="flex size-10 items-center justify-center rounded-[12px] bg-brand/10 text-brand">
                          <Fingerprint className="size-4" />
                        </span>
                        <div>
                          <p className="text-[13px] font-bold">
                            Passkeys
                            {config.passkeysRequired && (
                              <Pill tone="warning" className="ml-2">
                                Required
                              </Pill>
                            )}
                          </p>
                          <p className="mt-0.5 text-[11px] text-ink-3">
                            Face ID, Touch ID, Windows Hello — synced live
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={saving === "passkey"}
                        className={btn("primary", "sm")}
                        onClick={() => void addPasskey()}
                      >
                        {saving === "passkey" ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Plus className="size-3.5" />
                        )}
                        Add passkey
                      </button>
                    </div>
                    {passkeys.length === 0 ? (
                      <p className="text-[12px] text-ink-3">No passkeys yet.</p>
                    ) : (
                      <ul className="divide-y divide-line rounded-[12px] border border-line">
                        {passkeys.map((pk) => (
                          <li key={pk.id} className="flex items-center gap-3 px-3 py-2.5">
                            <Fingerprint className="size-4 text-ink-3" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] font-semibold">{pk.label}</p>
                              <p className="text-[11px] text-ink-3">
                                Added {new Date(pk.createdAt).toLocaleDateString()}
                              </p>
                            </div>
                            <button
                              type="button"
                              className={cn(btn("soft", "sm"), "text-danger")}
                              onClick={() => void removePasskey(pk.id)}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="card divide-y divide-line overflow-hidden">
                  <Toggle
                    icon={ShieldCheck}
                    label="Login alerts"
                    description="Notify on new sign-ins"
                    on={settings.loginAlerts}
                    busy={saving === "loginAlerts"}
                    onToggle={() => void toggle("loginAlerts", !settings.loginAlerts, "Login alerts")}
                  />
                </div>

                {config.emailPassword && (
                  <div className="card space-y-3 p-4">
                    <p className="text-[13px] font-bold">Change password</p>
                    <input
                      className="input"
                      type="password"
                      placeholder="New password (8+ characters)"
                      value={pw}
                      onChange={(e) => setPw(e.target.value)}
                      autoComplete="new-password"
                    />
                    <input
                      className="input"
                      type="password"
                      placeholder="Confirm new password"
                      value={pw2}
                      onChange={(e) => setPw2(e.target.value)}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      disabled={pwBusy || pw.length < 8}
                      className={cn(btn("primary", "sm"), "disabled:opacity-40")}
                      onClick={() => void savePassword()}
                    >
                      {pwBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      Update password
                    </button>
                  </div>
                )}
              </div>
            ),
          },
          {
            id: "devices",
            label: `Devices${rows.length ? ` (${rows.length})` : ""}`,
            content: (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <p className="text-[12px] text-ink-3">
                    {rows.length === 0
                      ? "No active devices."
                      : `${rows.length} device${rows.length === 1 ? "" : "s"} signed in to your account.`}
                  </p>
                  {rows.some((s) => !s.current) && (
                    <button
                      type="button"
                      disabled={sessionBusy === "others"}
                      className={cn(btn("soft", "sm"), "text-danger")}
                      onClick={() => void endOtherDevices()}
                    >
                      {sessionBusy === "others" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <LogOut className="size-3.5" />
                      )}
                      Log out all other devices
                    </button>
                  )}
                </div>

                <div className="card divide-y divide-line overflow-hidden">
                  {rows.length === 0 ? (
                    <p className="px-4 py-8 text-center text-[13px] text-ink-3">No active session.</p>
                  ) : (
                    rows.map((s) => {
                      const d = s;
                      const Icon = d.mobile ? Smartphone : Monitor;
                      const meta = s.meta;
                      return (
                        <div key={s.key} className="flex items-start gap-3 px-4 py-3.5">
                          <span className="flex size-10 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
                            <Icon className="size-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-bold">
                              {d.title} {s.current && <Pill tone="success">This device</Pill>}
                            </p>
                            <p className="mt-0.5 text-[11px] text-ink-3">{meta}</p>
                          </div>
                          {s.current ? (
                            <button
                              type="button"
                              className={cn(btn("soft", "sm"), "text-danger")}
                              onClick={() => {
                                void (async () => {
                                  await signOutUser("local");
                                  toast("Signed out", "info");
                                  router.replace("/login");
                                })();
                              }}
                            >
                              <LogOut className="size-3.5" /> Sign out
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={sessionBusy === s.key}
                              className={cn(btn("soft", "sm"), "text-danger")}
                              onClick={() => void s.end()}
                            >
                              {sessionBusy === s.key ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="size-3.5" />
                              )}
                              Sign out
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
                <p className="px-1 text-[11px] text-ink-3">
                  Signing out a device takes effect within about an hour, when that device next
                  refreshes. You stay signed in until 30 days of inactivity.
                </p>

                <button
                  type="button"
                  onClick={() => setDel(true)}
                  className="card flex w-full items-center gap-3 p-3.5 text-left hover:border-danger/30 hover:bg-danger/5"
                >
                  <span className="flex size-10 items-center justify-center rounded-[12px] bg-danger/10 text-danger">
                    <Trash2 className="size-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-danger">Delete account</span>
                    <span className="block text-[11px] text-ink-3">
                      Permanently delete your account and data (completes within 30 days)
                    </span>
                  </span>
                </button>
              </div>
            ),
          },
        ]}
      />

      <Modal
        open={del}
        onClose={() => setDel(false)}
        title="Delete your account?"
        sub="This starts permanent deletion of your account and data."
      >
        <p className="text-[13px] text-ink-2">
          Your account and personal data are deleted within 30 days, as described in our Privacy
          Policy. Records we must keep by law (for example tax invoices) are retained only as long
          as required. This cannot be undone.
        </p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={btn("soft", "md", "flex-1")} onClick={() => setDel(false)}>
            Cancel
          </button>
          <button
            type="button"
            disabled={delBusy}
            className={btn("danger", "md", "flex-1")}
            onClick={() => {
              void (async () => {
                setDelBusy(true);
                const res = await requestAccountDeletion();
                setDelBusy(false);
                if (!res.ok) {
                  toast(res.error || "Could not request deletion", "danger");
                  return;
                }
                setDel(false);
                toast("Deletion requested — completes within 30 days", "info");
                await signOutUser("global");
                router.replace("/login");
              })();
            }}
          >
            {delBusy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Delete my account
          </button>
        </div>
        <p className="mt-3 text-[11px] text-ink-3">
          Prefer email? Write to info@uniklife.com from your registered address with the subject
          &quot;Delete my account&quot;.
        </p>
      </Modal>
    </div>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="flex size-10 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">{label}</p>
        <p className="truncate text-[12px] text-ink-2">{value}</p>
        {hint && <p className="text-[11px] text-ink-3">{hint}</p>}
      </div>
    </div>
  );
}

function Toggle({
  icon: Icon,
  label,
  description,
  on,
  onToggle,
  busy,
}: {
  icon: typeof ShieldCheck;
  label: string;
  description?: string;
  on: boolean;
  onToggle: () => void;
  busy?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-2">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold tracking-tight">{label}</p>
        {description && <p className="text-[11px] text-ink-3">{description}</p>}
      </div>
      {busy ? (
        <Loader2 className="size-4 animate-spin text-ink-3" />
      ) : (
        <Switch on={on} onToggle={onToggle} label={label} />
      )}
    </div>
  );
}
