"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  Globe,
  Languages,
  Loader2,
  MapPin,
  Type,
} from "@/components/ui/icons";
import {
  APP_LANGUAGE_OPTIONS,
  NATIVE_LANGUAGE_OPTIONS,
  COUNTRIES,
  timezoneForCountry,
  toCountry,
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
import { setLocale, setNativeLang, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/* English and Telugu only — for the app language AND the Translate target.
   The wider tables in lib/i18n stay for code that imports them. */


export function LanguageScreen() {
  const authUser = useStore((s) => s.authUser);
  const storeLocale = useStore((s) => s.locale);
  const storeNative = useStore((s) => s.nativeLang);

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
    });
  }, [authUser?.id]);

  async function save(patch: Partial<UserSettings>, msg: string) {
    if (!authUser?.id || !settings) return;
    const prev = settings;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (patch.locale) setLocale(patch.locale);
    if (patch.nativeLang) setNativeLang(patch.nativeLang);
    setSaving(true);
    const res = await patchUserSettings(patch, authUser.id);
    setSaving(false);
    if (!res.ok) {
      setSettings(prev);
      if (prev.locale) setLocale(prev.locale);
      if (prev.nativeLang) setNativeLang(prev.nativeLang);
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

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3 px-1">
        <p className="text-[12px] font-semibold text-ink-2">Language & region</p>
        {saving && <Loader2 className="size-4 animate-spin text-ink-3" />}
      </div>

      <div className="card space-y-3 p-4">
        <p className="flex items-center gap-1.5 text-sm font-bold tracking-tight">
          <Languages className="size-4 text-analytics" /> App language
        </p>
        <div className="grid grid-cols-2 gap-2">
          {APP_LANGUAGE_OPTIONS.map((l) => {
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
        <div className="grid grid-cols-2 gap-2">
          {NATIVE_LANGUAGE_OPTIONS.map((l) => {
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
        <Field label="Country" icon={MapPin}>
          <select
            className="input"
            value={toCountry(settings.region)}
            onChange={(e) =>
              void save(
                { region: e.target.value, timezone: timezoneForCountry(e.target.value) },
                "Country updated",
              )
            }
          >
            {COUNTRIES.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-[11px] text-ink-3">
            Times are shown in {timezoneForCountry(settings.region).replace("_", " ")}.
          </span>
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

    </div>
  );
}

function Field({
  label,
  icon: Icon,
  children,
}: {
  label: string;
  icon: typeof Globe;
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
