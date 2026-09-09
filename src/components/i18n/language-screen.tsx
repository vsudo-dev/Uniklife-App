"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  Coins,
  Globe,
  Languages,
  Loader2,
  MapPin,
  Type,
} from "@/components/ui/icons";
import {
  CURRENCIES,
  LANGUAGES,
  NATIVE_LANGUAGES,
  TIMEZONES,
  langName,
  langTag,
  nativeLangNative,
  type LocaleId,
  type NativeLangId,
} from "@/lib/i18n";
import {
  loadUserSettings,
  patchUserSettings,
  subscribeUserSettings,
  type UserSettings,
} from "@/lib/user-settings";
import { setCurrency, setLocale, setNativeLang, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const INSTANT = new Date();

export function LanguageScreen() {
  const authUser = useStore((s) => s.authUser);
  const storeLocale = useStore((s) => s.locale);
  const storeNative = useStore((s) => s.nativeLang);
  const storeCurrency = useStore((s) => s.currency);

  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    if (!authUser?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const s = await loadUserSettings(authUser.id);
    setSettings(s);
    // Sync UI store from cloud (source of truth)
    setLocale(s.locale);
    setNativeLang(s.nativeLang);
    setCurrency(s.currency);
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!authUser?.id) return;
    return subscribeUserSettings(authUser.id, (s) => {
      setSettings(s);
      setLocale(s.locale);
      setNativeLang(s.nativeLang);
      setCurrency(s.currency);
    });
  }, [authUser?.id]);

  async function save(patch: Partial<UserSettings>, msg: string) {
    if (!authUser?.id || !settings) return;
    const prev = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.locale) setLocale(patch.locale);
    if (patch.nativeLang) setNativeLang(patch.nativeLang);
    if (patch.currency) setCurrency(patch.currency);
    setSaving(true);
    const res = await patchUserSettings(patch, authUser.id);
    setSaving(false);
    if (!res.ok) {
      setSettings(prev);
      if (prev.locale) setLocale(prev.locale);
      if (prev.nativeLang) setNativeLang(prev.nativeLang);
      if (prev.currency) setCurrency(prev.currency);
      toast(res.error || "Could not save language settings", "danger");
      return;
    }
    if (res.settings) setSettings(res.settings);
    toast(msg, "success");
  }

  if (!authUser) {
    return (
      <div className="card p-6 text-center text-[13px] text-ink-3">
        Sign in to save language preferences.
      </div>
    );
  }

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading preferences…
      </div>
    );
  }

  const locale = settings.locale || storeLocale;
  const nativeLang = settings.nativeLang || storeNative;
  const currency = settings.currency || storeCurrency;
  const tag = langTag(locale);
  const numLocale = settings.numberFormat === "intl" ? "en-US" : "en-IN";
  const money = new Intl.NumberFormat(numLocale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(123456);
  const longDate = new Intl.DateTimeFormat(tag, {
    dateStyle: "long",
    timeZone: settings.timezone,
  }).format(INSTANT);
  const shortTime = new Intl.DateTimeFormat(tag, {
    timeStyle: "short",
    timeZone: settings.timezone,
  }).format(INSTANT);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="page-title text-xl">Language & region</h2>
          <p className="page-sub">Saved to your account · syncs across devices.</p>
        </div>
        {saving && <Loader2 className="size-4 animate-spin text-ink-3" />}
      </div>

      <div className="card space-y-3 p-4">
        <p className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
          <Languages className="size-4 text-analytics" /> App language
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {LANGUAGES.map((l) => {
            const on = locale === l.id;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => void save({ locale: l.id as LocaleId }, `App language · ${l.en}`)}
                className={cn(
                  "rounded-[12px] border px-3 py-2.5 text-left text-[13px] font-semibold transition",
                  on
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-line bg-card-2/50 hover:border-line-strong",
                )}
              >
                <span className="block">{l.native}</span>
                <span className="block text-[10px] font-medium text-ink-3">{l.en}</span>
                {on && <Check className="mt-1 size-3.5" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="card space-y-3 p-4">
        <p className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
          <Type className="size-4 text-brand" /> Primary language (translate)
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {NATIVE_LANGUAGES.map((l) => {
            const on = nativeLang === l.id;
            return (
              <button
                key={l.id}
                type="button"
                onClick={() =>
                  void save(
                    { nativeLang: l.id as NativeLangId },
                    `Primary language · ${nativeLangNative(l.id as NativeLangId)}`,
                  )
                }
                className={cn(
                  "rounded-[12px] border px-3 py-2.5 text-left text-[13px] font-semibold transition",
                  on
                    ? "border-brand bg-brand/10 text-brand"
                    : "border-line bg-card-2/50 hover:border-line-strong",
                )}
              >
                <span className="block">{l.native}</span>
                <span className="block text-[10px] font-medium text-ink-3">{l.en}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Currency" icon={Coins}>
          <select
            className="input"
            value={currency}
            onChange={(e) => void save({ currency: e.target.value }, `Currency · ${e.target.value}`)}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Timezone" icon={Globe}>
          <select
            className="input"
            value={settings.timezone}
            onChange={(e) => void save({ timezone: e.target.value }, "Timezone updated")}
          >
            {TIMEZONES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Region" icon={MapPin}>
          <input
            className="input"
            value={settings.region}
            onChange={(e) => setSettings({ ...settings, region: e.target.value })}
            onBlur={(e) => {
              const v = e.target.value.trim() || "India";
              if (v !== (settings.region || "").trim()) {
                void save({ region: v }, "Region updated");
              }
            }}
          />
        </Field>
        <Field label="Date format" icon={CalendarDays}>
          <select
            className="input"
            value={settings.dateFormat}
            onChange={(e) => void save({ dateFormat: e.target.value }, "Date format updated")}
          >
            {["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Number format" icon={Type}>
          <select
            className="input"
            value={settings.numberFormat}
            onChange={(e) =>
              void save(
                { numberFormat: e.target.value === "intl" ? "intl" : "in" },
                "Number format updated",
              )
            }
          >
            <option value="in">Indian (12,34,567)</option>
            <option value="intl">International (1,234,567)</option>
          </select>
        </Field>
        <Field label="Measurement" icon={Globe}>
          <select
            className="input"
            value={settings.measure}
            onChange={(e) => void save({ measure: e.target.value }, "Measurement updated")}
          >
            <option value="Metric">Metric</option>
            <option value="Imperial">Imperial</option>
          </select>
        </Field>
      </div>

      <div className="card space-y-2 p-4 text-[12px] text-ink-2">
        <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Live preview</p>
        <p>
          <strong className="text-ink">{langName(locale)}</strong> · {money}
        </p>
        <p>
          {longDate} · {shortTime} ({settings.timezone})
        </p>
      </div>
    </div>
  );
}

function Field({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: typeof Coins;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-ink-3">
        <Icon className="size-3.5" /> {label}
      </span>
      {children}
    </label>
  );
}
