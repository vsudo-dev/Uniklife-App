"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Fingerprint,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  MessageCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Panel, SectionHead } from "@/components/admin/widgets";
import {
  loadPlatformAuthConfig,
  savePlatformAuthConfig,
  subscribePlatformAuthConfig,
  type PlatformAuthConfig,
} from "@/lib/auth-security";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type MethodRow = {
  key: keyof PlatformAuthConfig;
  requiredKey?: keyof PlatformAuthConfig;
  label: string;
  description: string;
  icon: typeof Mail;
  canRequire?: boolean;
};

const METHODS: MethodRow[] = [
  {
    key: "emailPassword",
    label: "Email + password",
    description: "Classic sign-in and signup with email and password.",
    icon: Mail,
  },
  {
    key: "emailOtp",
    label: "Email OTP",
    description: "Passwordless magic code sent to email.",
    icon: Mail,
  },
  {
    key: "phoneOtp",
    label: "Mobile OTP (SMS)",
    description: "Sign up / sign in with SMS one-time code.",
    icon: Smartphone,
    requiredKey: "phoneRequired",
    canRequire: true,
  },
  {
    key: "whatsappOtp",
    label: "WhatsApp OTP",
    description: "OTP via WhatsApp (requires a WhatsApp channel).",
    icon: MessageCircle,
    requiredKey: "phoneRequired",
    canRequire: true,
  },
  {
    key: "googleOAuth",
    label: "Google",
    description: "Continue with Google OAuth.",
    icon: Globe,
  },
  {
    key: "passkeysEnabled",
    label: "Passkeys",
    description: "WebAuthn passkeys (Face ID, Touch ID, Windows Hello).",
    icon: Fingerprint,
    requiredKey: "passkeysRequired",
    canRequire: true,
  },
  {
    key: "totp2faEnabled",
    label: "Authenticator 2FA (TOTP)",
    description: "Google Authenticator, Authy, 1Password, etc.",
    icon: KeyRound,
    requiredKey: "totp2faRequired",
    canRequire: true,
  },
];

/**
 * Admin → Security — live platform auth policy (no mock rows).
 */
export function SecurityAdmin() {
  const [config, setConfig] = useState<PlatformAuthConfig | null>(null);
  const [draft, setDraft] = useState<PlatformAuthConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const c = await loadPlatformAuthConfig();
    setConfig(c);
    setDraft(c);
    setDirty(false);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    return subscribePlatformAuthConfig((c) => {
      setConfig(c);
      if (!dirty) setDraft(c);
    });
  }, [dirty]);

  function setField<K extends keyof PlatformAuthConfig>(key: K, value: PlatformAuthConfig[K]) {
    setDraft((d) => {
      if (!d) return d;
      const next = { ...d, [key]: value };
      // Required only valid when enabled
      if (key === "passkeysEnabled" && !value) next.passkeysRequired = false;
      if (key === "totp2faEnabled" && !value) next.totp2faRequired = false;
      if ((key === "phoneOtp" || key === "whatsappOtp") && !next.phoneOtp && !next.whatsappOtp) {
        next.phoneRequired = false;
      }
      return next;
    });
    setDirty(true);
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    const res = await savePlatformAuthConfig(draft);
    setSaving(false);
    if (!res.ok) {
      toast(res.error || "Could not save auth policy", "danger");
      return;
    }
    if (res.config) {
      setConfig(res.config);
      setDraft(res.config);
    }
    setDirty(false);
    toast("Auth security policy saved — applies platform-wide", "success");
  }

  if (loading || !draft) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
        <Loader2 className="size-5 animate-spin" />
        Loading security policy…
      </div>
    );
  }

  const enabledCount = [
    draft.emailPassword,
    draft.emailOtp,
    draft.phoneOtp,
    draft.whatsappOtp,
    draft.googleOAuth,
    draft.passkeysEnabled,
    draft.totp2faEnabled,
  ].filter(Boolean).length;

  const requiredCount = [
    draft.passkeysRequired,
    draft.totp2faRequired,
    draft.phoneRequired,
  ].filter(Boolean).length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Security"
        sub="Sign-in methods, OTP, passkeys and 2FA — live policy for every member"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("soft", "sm")} onClick={() => void refresh()}>
              <RefreshCw className="size-3.5" />
              Refresh
            </button>
            <button
              type="button"
              disabled={!dirty || saving}
              className={cn(btn("primary", "sm"), "disabled:opacity-40")}
              onClick={() => void save()}
            >
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save policy
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Methods enabled" value={String(enabledCount)} />
        <Stat label="Mandatory factors" value={String(requiredCount)} />
        <Stat
          label="2FA"
          value={draft.totp2faEnabled ? (draft.totp2faRequired ? "Required" : "Optional") : "Off"}
        />
        <Stat
          label="Passkeys"
          value={draft.passkeysEnabled ? (draft.passkeysRequired ? "Required" : "Optional") : "Off"}
        />
      </div>

      <Panel
        title="Member authentication methods"
        sub="Enable methods members can use. Mark Required so every account must enroll when the method is on."
      >
        <div className="divide-y divide-line">
          {METHODS.map((m) => {
            const Icon = m.icon;
            const on = !!draft[m.key];
            const reqKey = m.requiredKey;
            // phone required is shared by SMS + WhatsApp
            const reqOn = reqKey ? !!draft[reqKey] : false;
            return (
              <div
                key={String(m.key)}
                className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-brand/10 text-brand">
                    <Icon className="size-4" strokeWidth={2} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold tracking-tight text-ink">{m.label}</p>
                    <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{m.description}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                  <label className="flex items-center gap-2 text-[12px] font-semibold text-ink-2">
                    <span>Enabled</span>
                    <Switch
                      on={on}
                      onToggle={() => setField(m.key, !on as never)}
                      label={`${m.label} enabled`}
                    />
                  </label>
                  {m.canRequire && reqKey && (
                    <label
                      className={cn(
                        "flex items-center gap-2 text-[12px] font-semibold",
                        on ? "text-ink-2" : "text-ink-3 opacity-50",
                      )}
                    >
                      <span>Required</span>
                      <Switch
                        on={reqOn && on}
                        onToggle={() => {
                          if (!on) return;
                          setField(reqKey, !reqOn as never);
                        }}
                        label={`${m.label} required`}
                      />
                    </label>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-start gap-2 rounded-[12px] border border-line bg-card-2/50 px-3.5 py-3">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" />
          <p className="text-[12px] leading-relaxed text-ink-3">
            <span className="font-semibold text-ink-2">How mandatory works. </span>
            When a method is <b>Enabled</b> and <b>Required</b>, every member must complete it in
            Settings → Security. When only Enabled, it stays optional. Disabled methods are hidden
            from login and settings.
          </p>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={!dirty || saving}
            className={cn(btn("primary", "sm"), "disabled:opacity-40")}
            onClick={() => void save()}
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
            Save auth policy
          </button>
        </div>
      </Panel>

      <Panel title="Provider checklist" sub="Configure these in the auth provider dashboard so methods actually deliver">
        <ul className="space-y-2 text-[12.5px] text-ink-2">
          <li className="flex gap-2">
            <span className="font-semibold text-ink">Email / password · Email OTP</span>
            <span className="text-ink-3">— Auth → Providers → Email</span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-ink">Mobile OTP</span>
            <span className="text-ink-3">— Auth → Providers → Phone (SMS)</span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-ink">WhatsApp OTP</span>
            <span className="text-ink-3">— Phone provider with WhatsApp channel</span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-ink">Google</span>
            <span className="text-ink-3">— Auth → Providers → Google (client ID/secret)</span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-ink">Authenticator 2FA</span>
            <span className="text-ink-3">— Auth → Multi-Factor → TOTP enabled</span>
          </li>
          <li className="flex gap-2">
            <span className="font-semibold text-ink">Passkeys</span>
            <span className="text-ink-3">— Browser WebAuthn · credentials stored in user_passkeys</span>
          </li>
        </ul>
      </Panel>

      {config?.updatedAt && (
        <p className="text-[11px] text-ink-3">
          Last saved {new Date(config.updatedAt).toLocaleString()}
        </p>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] border border-line bg-card px-3.5 py-3 shadow-soft">
      <p className="text-[10px] font-medium text-ink-3">{label}</p>
      <p className="mt-1 text-[18px] font-extrabold tabular-nums tracking-tight text-ink">{value}</p>
    </div>
  );
}
